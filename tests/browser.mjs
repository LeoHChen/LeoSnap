// Real Chrome/CDP integration, using an isolated temporary profile.
// Run with Node 22+ and CHROME_PATH when Chrome is installed elsewhere.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {capturePage} from '../extension/capture.mjs';
import {appendSourcePage, pdfPageCount} from '../extension/pdf.mjs';

const profile = await mkdtemp(join(tmpdir(), 'full-page-capture-test-'));
const fixture = await readFile(new URL('./fixtures/cleanup.html', import.meta.url));
const selectionFixture = await readFile(new URL('./fixtures/selection.html', import.meta.url));
const layoutFixture = await readFile(new URL('./fixtures/layout.html', import.meta.url));
const assets = new Map(await Promise.all([
  'options.html', 'options.mjs', 'settings.mjs', 'pdf.mjs', 'style.css',
  'preview.html', 'preview.mjs', 'store.mjs', 'paginate.mjs', 'version.mjs', 'popup.html', 'popup.mjs', 'bytes.mjs',
].map(async name => [`/${name}`, await readFile(new URL(`../extension/${name}`, import.meta.url))])));
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (assets.has(path)) {
    response.setHeader('Content-Type', path.endsWith('.mjs') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
    response.end(assets.get(path));
    return;
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(path === '/selection' ? selectionFixture : path === '/layout' ? layoutFixture : fixture);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const chrome = spawn(process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--force-device-scale-factor=1', '--window-size=800,600', 'about:blank',
], {stdio: ['ignore', 'ignore', 'pipe']});
let socket;
let session;
let counter = 0;
const pending = new Map();
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
    let output = '';
    chrome.on('error', error => { clearTimeout(timer); reject(error); });
    chrome.stderr.on('data', chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  };
  const send = (method, params = {}, sessionId = session) => new Promise((resolve, reject) => {
    const id = ++counter;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, {resolve, reject, timer});
    socket.send(JSON.stringify({id, method, params, sessionId}));
  });
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  session = (await send('Target.attachToTarget', {targetId, flatten: true})).sessionId;
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send('Page.navigate', {url});
  for (let count = 0; count < 100; count++) {
    if (await evaluate('document.readyState === "complete" && !!document.querySelector("#site-footer")')) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  let detached = 0;
  const api = {
    tabs: {get: async () => ({id: 7, url, title: 'Fixture', active: true})},
    debugger: {
      attach: async () => {},
      detach: async () => { detached++; },
      sendCommand: async (_target, method, params) => send(method, params),
    },
  };
  const sourceState = () => evaluate(`({
    styles: [...document.body.querySelectorAll('*')].map(element => [element.id, element.getAttribute('style')]),
    scroll: scrollY, height: document.documentElement.scrollHeight
  })`);
  await evaluate('scrollTo(0,280)');
  const before = await sourceState();
  const baseline = await capturePage(api, 7, {preload: false, hideFixedBottom: false});
  assert.deepEqual(await sourceState(), before, 'opt-out preserves page state');
  const cleaned = await capturePage(api, 7, {preload: false, hideFixedBottom: false, smartCleanup: true});
  assert.equal(cleaned.cleanup.ads, 2);
  assert.equal(cleaned.cleanup.footers, 1);
  assert.equal(cleaned.cleanup.floating, 3);
  assert.ok(cleaned.height < baseline.height - 400, 'collapsed ad/footer reduce screenshot bounds');
  assert.deepEqual(await sourceState(), before, 'success restores exact inline styles and scroll');

  const pixels = shot => evaluate(`(async () => {
    const image = new Image(); image.src = 'data:image/png;base64,${shot.data}'; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image,0,0);
    const bytes = context.getImageData(0,0,canvas.width,canvas.height).data;
    const counts = {red:0, blue:0, yellow:0, magenta:0, green:0, purple:0};
    for (let i=0;i<bytes.length;i+=4) {
      const rgb = bytes[i]+','+bytes[i+1]+','+bytes[i+2];
      const name = {'255,0,0':'red','0,0,255':'blue','255,255,0':'yellow','255,0,255':'magenta','0,128,0':'green','128,0,128':'purple'}[rgb];
      if(name) counts[name]++;
    }
    return counts;
  })()`);
  const originalPixels = await pixels(baseline);
  const cleanPixels = await pixels(cleaned);
  for (const color of ['red', 'blue', 'yellow', 'magenta']) {
    assert.ok(originalPixels[color] > 100, `${color} fixture visible before cleanup`);
    assert.equal(cleanPixels[color], 0, `${color} clutter absent from screenshot`);
  }
  assert.ok(cleanPixels.green > 100, 'article footer preserved');
  assert.ok(cleanPixels.purple > 100, 'inline image preserved');
  const realCommand = api.debugger.sendCommand;
  api.debugger.sendCommand = async (target, method, params) => {
    if (method === 'Page.captureScreenshot') {
      assert.equal(await evaluate('getComputedStyle(document.querySelector("#site-footer")).display'), 'none');
      assert.equal(await evaluate('getComputedStyle(document.querySelector("#cookie-consent")).visibility'), 'visible');
      assert.equal(await evaluate('getComputedStyle(document.querySelector("#large-panel")).visibility'), 'visible');
      throw new Error('Injected screenshot failure');
    }
    return realCommand(target, method, params);
  };
  await assert.rejects(capturePage(api, 7, {preload: false, smartCleanup: true}), /Injected screenshot failure/);
  assert.deepEqual(await sourceState(), before, 'failure restores exact inline styles and scroll');
  assert.equal(detached, 3);

  // Text PDF: printed by Chrome on Letter pages with screen styles, fixed elements
  // pinned so they are not repeated on every sheet, and the page restored afterwards.
  api.debugger.sendCommand = async (target, method, params) => {
    if (method === 'Page.printToPDF') {
      assert.equal(await evaluate('[...document.querySelectorAll("*")].filter(e => getComputedStyle(e).position === "fixed").length'), 0);
      assert.equal(await evaluate('matchMedia("screen").matches'), true);
      assert.equal(params.displayHeaderFooter, true, 'pages are numbered');
      assert.ok(await evaluate('innerWidth') < 800, 'printed while reflowed to the fitted width');
      assert.equal(await evaluate('getComputedStyle(document.querySelector("#site-footer")).display'), 'none', 'cleanup still applied while printing');
    }
    return realCommand(target, method, params);
  };
  const fixedBefore = await evaluate('[...document.querySelectorAll("*")].filter(e => getComputedStyle(e).position === "fixed").length');
  assert.ok(fixedBefore >= 4);
  const printed = await capturePage(api, 7, {preload: false, hideFixedBottom: false, smartCleanup: true, textPdf: true});
  assert.equal(printed.pdfError, undefined);
  const chromePdf = Buffer.from(printed.pdfData, 'base64');
  assert.equal(chromePdf.subarray(0, 5).toString('latin1'), '%PDF-');
  const textPdfPages = chromePdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length;
  assert.equal(pdfPageCount(chromePdf), textPdfPages, 'page count read from Chrome\'s page tree');
  assert.equal(printed.pdfPages, textPdfPages);
  // Zoomed to the content: narrower than the 800px window, and the window is put back.
  assert.ok(printed.pdfLayoutWidth >= 480 && printed.pdfLayoutWidth < 800, `layout width ${printed.pdfLayoutWidth}`);
  assert.equal(await evaluate('innerWidth'), 800);
  // The source page is appended to Chrome's own PDF, as the background worker does.
  const textPdf = Buffer.from(appendSourcePage(new Uint8Array(chromePdf), {url: printed.url, created: printed.created}));
  assert.equal(pdfPageCount(textPdf), textPdfPages + 1);
  assert.ok(textPdf.subarray(chromePdf.length).toString('latin1').includes(`/URI (${url})`));
  assert.ok(textPdfPages >= 2, 'the fixture spans several Letter pages');
  assert.match(textPdf.toString('latin1'), /\/MediaBox\s*\[\s*0 0 612 792\s*\]/);
  assert.deepEqual(await sourceState(), before, 'text PDF restores exact inline styles and scroll');
  assert.equal(await evaluate('[...document.querySelectorAll("*")].filter(e => getComputedStyle(e).position === "fixed").length'), fixedBefore);
  api.debugger.sendCommand = async (target, method, params) => {
    if (method === 'Page.printToPDF') throw new Error('Injected print failure');
    return realCommand(target, method, params);
  };
  const unprinted = await capturePage(api, 7, {preload: false, textPdf: true});
  assert.ok(unprinted.data.length > 100 && !unprinted.pdfData);
  assert.match(unprinted.pdfError, /Injected print failure/);
  assert.deepEqual(await sourceState(), before, 'print failure restores exact inline styles and scroll');
  assert.equal(detached, 5);

  // End at selected text: the screenshot stops there, the text PDF drops what
  // follows, the highlight is not captured, and the selection is given back.
  const select = id => evaluate(`getSelection().selectAllChildren(document.querySelector(${JSON.stringify(id)})), getSelection().toString()`);
  const displayOf = id => evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(id)})).display`);
  const footerBox = await evaluate(`(() => { const rect = document.querySelector('#article-footer').getBoundingClientRect(); return {top: rect.top + scrollY, bottom: rect.bottom + scrollY}; })()`);
  for (const [mode, height, footer] of [['after', Math.ceil(footerBox.bottom + 8), 'block'], ['before', Math.ceil(footerBox.top - 4), 'none']]) {
    assert.equal(await select('#article-footer'), 'Author and article sources');
    api.debugger.sendCommand = async (target, method, params) => {
      if (method === 'Page.captureScreenshot') assert.equal(await evaluate('getSelection().rangeCount'), 0, 'highlight cleared for the capture');
      if (method === 'Page.printToPDF') {
        assert.equal(await displayOf('#site-footer'), 'none', 'content below the selection is left out of the PDF');
        assert.equal(await displayOf('#network-slot'), 'none');
        assert.equal(await displayOf('#article-footer'), footer);
        assert.equal(await displayOf('#story'), 'block');
      }
      return realCommand(target, method, params);
    };
    const ended = await capturePage(api, 7, {preload: false, hideFixedBottom: false, textPdf: true, endAtSelection: mode});
    assert.equal(ended.height, height, `${mode} the selection`);
    assert.deepEqual(ended.endedAtSelection, {mode, text: 'Author and article sources'});
    assert.equal(ended.pdfError, undefined);
    assert.equal(await evaluate('getSelection().toString()'), 'Author and article sources', 'selection restored');
    assert.equal(await evaluate('innerWidth'), 800);
    await evaluate('getSelection().removeAllRanges()');
    assert.deepEqual(await sourceState(), before, 'ending at a selection restores exact inline styles and scroll');
  }
  api.debugger.sendCommand = realCommand;
  const whole = await capturePage(api, 7, {preload: false, hideFixedBottom: false, endAtSelection: 'after'});
  assert.equal(whole.height, baseline.height, 'nothing selected captures the whole page');
  assert.equal(whole.endedAtSelection, undefined);
  assert.equal(detached, 8);
  if (process.env.FPC_SAVE_PDF) await writeFile(process.env.FPC_SAVE_PDF, textPdf);

  // Containers that keep their height after the content below the selection is
  // removed (minimum heights, heights set by script, stretched columns) must not
  // leave blank pages at the end of the text PDF.
  await send('Page.navigate', {url: `${url}selection`});
  for (let count = 0; count < 100 && !(await evaluate('document.readyState === "complete" && !!document.querySelector("#stop")')); count++) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const selectionState = () => evaluate(`({
    styles: [...document.querySelectorAll('*')].map(element => element.getAttribute('style')),
    height: document.documentElement.scrollHeight, width: innerWidth, selected: getSelection().toString()
  })`);
  const untrimmed = await capturePage(api, 7, {preload: false, hideFixedBottom: false, textPdf: true, endAtSelection: 'off'});
  assert.ok(untrimmed.pdfPages >= 4, `whole fixture spans several pages (${untrimmed.pdfPages})`);
  const trimmed = {};
  for (const mode of ['before', 'after']) {
    await evaluate('getSelection().selectAllChildren(document.querySelector("#stop"))');
    const beforeCapture = await selectionState();
    const stopBox = await evaluate('(() => { const rect = document.querySelector("#stop").getBoundingClientRect(); return {top: rect.top + scrollY, bottom: rect.bottom + scrollY}; })()');
    const result = await capturePage(api, 7, {preload: false, hideFixedBottom: false, textPdf: true, endAtSelection: mode});
    assert.equal(result.pdfError, undefined);
    assert.equal(result.height, Math.ceil(mode === 'before' ? stopBox.top - 4 : stopBox.bottom + 8));
    assert.equal(result.pdfPages, 1, `text PDF ends ${mode} the selection without trailing blank pages (${result.pdfPages} pages)`);
    assert.deepEqual(await selectionState(), beforeCapture, 'heights, styles, window and selection restored');
    trimmed[mode] = result;
    if (process.env.FPC_SAVE_PDF) await writeFile(process.env.FPC_SAVE_PDF.replace(/\.pdf$/, `-selection-${mode}.pdf`), Buffer.from(result.pdfData, 'base64'));
  }
  await evaluate('getSelection().removeAllRanges()');

  // Zooming the layout must not leave text drawn over other text. In the fixture
  // the rail moves to the end of the article in narrow windows and relies on a
  // script to make room for it.
  const layoutPrint = async mode => {
    await send('Page.navigate', {url: `${url}layout?mode=${mode}`});
    for (let count = 0; count < 100 && !(await evaluate('document.readyState === "complete" && !!document.querySelector("#p80")')); count++) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const fixedBox = id => evaluate(`(() => { const rect = document.querySelector(${JSON.stringify(id)}).getBoundingClientRect(); return [rect.left, rect.top, rect.width, rect.height].map(Math.round); })()`);
    const onScreen = await fixedBox('#badge');
    const stateBefore = await evaluate(`JSON.stringify([...document.querySelectorAll('*')].map(element => element.getAttribute('style') || null))`);
    const prints = [];
    api.debugger.sendCommand = async (target, method, params) => {
      if (method === 'Page.printToPDF') {
        prints.push(await evaluate(`(() => {
          const box = id => document.querySelector(id).getBoundingClientRect();
          const rail = box('#rail'), last = box('#p80'), badge = box('#badge');
          return {width: innerWidth, railOverText: rail.top < last.bottom - 1 && rail.bottom > box('#p1').top && rail.left < last.right && rail.right > last.left,
            badge: [badge.left, badge.top, badge.width, badge.height].map(Math.round), badgePosition: getComputedStyle(document.querySelector('#badge')).position,
            drawer: getComputedStyle(document.querySelector('#drawer')).display};
        })()`));
      }
      return realCommand(target, method, params);
    };
    const result = await capturePage(api, 7, {preload: false, hideFixedBottom: false, textPdf: true});
    api.debugger.sendCommand = realCommand;
    assert.equal(result.pdfError, undefined);
    // Several layouts may be tried; check the one whose print was kept.
    const duringPrint = prints.find(print => print.width === result.pdfLayoutWidth);
    assert.ok(duringPrint, `${mode}: printed at the reported layout width`);
    assert.equal(duringPrint.railOverText, false, `${mode}: the rail is not printed over the article`);
    // The floating badge sits inside a positioned container; it must stay where it
    // is on screen in that layout, not jump to the container's bottom, and a
    // drawer parked off-screen is left out.
    assert.equal(duringPrint.badgePosition, 'absolute');
    assert.deepEqual(duringPrint.badge.slice(1), onScreen.slice(1), `${mode}: badge keeps its place on screen`);
    assert.equal(duringPrint.badge[0], 12);
    assert.equal(duringPrint.drawer, 'none');
    // The fixture's own delayed script clears its padding after the window returns to full width,
    // leaving an empty style attribute behind; that is the page's doing.
    const stylesNow = () => evaluate(`JSON.stringify([...document.querySelectorAll('*')].map(element => element.getAttribute('style') || null))`);
    for (let count = 0; count < 40 && await stylesNow() !== stateBefore; count++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(await stylesNow(), stateBefore, `${mode}: inline styles restored`);
    assert.deepEqual(await fixedBox('#badge'), onScreen);
    assert.equal(await evaluate('innerWidth'), 800);
    return result;
  };
  // A script that reacts to the new width after a delay is waited for: zoom kept.
  const lateLayout = await layoutPrint('late');
  assert.ok(lateLayout.pdfLayoutWidth < 720, `late script: zoomed layout kept (${lateLayout.pdfLayoutWidth})`);
  // A page that never follows the new width would overlap: fall back to the window.
  const staleLayout = await layoutPrint('stale');
  assert.equal(staleLayout.pdfLayoutWidth, staleLayout.width, 'stale layout: falls back to the window layout');
  assert.equal(staleLayout.width, 800);

  // Exercise the real settings page and preview with storage/downloads stubs.
  // Preferences survive reloads; downloads are recorded, not written to disk.
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `
    window.chrome ||= {};
    window.chrome.runtime = {getManifest: () => ({version: '9.8.7'})};
    window.chrome.storage = {local: {
      get: async () => JSON.parse(localStorage.getItem('test-settings') || '{}'),
      set: async value => {
        if (window.failStorageWrite) throw new Error('Simulated storage failure');
        localStorage.setItem('test-settings', JSON.stringify(value));
      }
    }};
    window.requestedDownloads = [];
    window.chrome.downloads = {download: async options => {
      window.requestedDownloads.push(options); return window.requestedDownloads.length;
    }};
  `});
  const waitFor = async expression => {
    for (let count = 0; count < 100; count++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`UI condition timed out: ${expression}\n${await evaluate('document.body?.innerText')}`);
  };
  await send('Page.navigate', {url: `${url}options.html`});
  await waitFor('!!document.querySelector("#save") && !document.querySelector("#save").disabled');
  assert.equal(await evaluate('document.querySelector("#folder").value'), 'screenshots');
  assert.equal(await evaluate('document.querySelector("#ask-where").checked'), false);
  assert.equal(await evaluate('document.querySelector("#pdf-format").value'), 'text');
  const shownVersion = () => evaluate('document.querySelector(".brand [data-version]").textContent');
  assert.equal(await shownVersion(), 'v9.8.7', 'settings page shows the manifest version');
  const shownName = () => evaluate('document.querySelector(".brand").textContent.replace(/[^A-Za-z]/g, "").replace(/v$/, "")');
  assert.equal(await shownName(), 'LEOSNAP');
  assert.equal(await evaluate('document.title'), 'Download settings — LeoSnap');
  const submit = async (folder, askWhere, pdfFormat = 'text') => {
    await evaluate(`(() => {
      document.querySelector('#folder').value = ${JSON.stringify(folder)};
      document.querySelector('#folder').dispatchEvent(new Event('input'));
      document.querySelector('#ask-where').checked = ${askWhere};
      document.querySelector('#pdf-format').value = ${JSON.stringify(pdfFormat)};
      document.querySelector('#save').click();
    })()`);
    await waitFor('!document.querySelector("#save").disabled');
  };
  await submit('Work/台湾 screenshots', true, 'image');
  assert.match(await evaluate('document.querySelector("#settings-status").textContent'), /^Saved/);
  await send('Page.reload');
  await waitFor('!!document.querySelector("#save") && !document.querySelector("#save").disabled');
  assert.equal(await evaluate('document.querySelector("#folder").value'), 'Work/台湾 screenshots');
  assert.equal(await evaluate('document.querySelector("#ask-where").checked'), true);
  assert.equal(await evaluate('document.querySelector("#pdf-format").value'), 'image');
  await submit('../escape', false);
  assert.match(await evaluate('document.querySelector("#settings-status").textContent'), /^Could not save/);
  assert.equal(await evaluate('(async () => (await chrome.storage.local.get()).downloadSettings.folder)()'), 'Work/台湾 screenshots');
  await evaluate('window.failStorageWrite = true');
  await submit('new-folder', false);
  assert.match(await evaluate('document.querySelector("#settings-status").textContent'), /Simulated storage failure/);
  assert.equal(await evaluate('(async () => (await chrome.storage.local.get()).downloadSettings.folder)()'), 'Work/台湾 screenshots');
  await evaluate('window.failStorageWrite = false; document.querySelector("#reset").click()');
  await waitFor('document.querySelector("#folder").value === "screenshots" && !document.querySelector("#save").disabled');
  assert.equal(await evaluate('document.querySelector("#pdf-format").value'), 'text');

  await evaluate(`(async () => {
    const {saveCapture} = await import('/store.mjs');
    const blob = new Blob([Uint8Array.fromBase64(${JSON.stringify(cleaned.data)})], {type: 'image/png'});
    const record = ${JSON.stringify({...cleaned, data: undefined})};
    await saveCapture({...record, id: 'download-test', blob, pdfPages: ${textPdfPages}, pdfLayoutWidth: ${printed.pdfLayoutWidth},
      endedAtSelection: {mode: 'after', text: 'Author and article sources'},
      pdf: new Blob([Uint8Array.fromBase64(${JSON.stringify(textPdf.toString('base64'))})], {type: 'application/pdf'})});
    await saveCapture({...record, id: 'fallback-test', blob, pdfError: 'Page.printToPDF timed out.'});
  })()`);
  await send('Page.navigate', {url: `${url}preview.html?id=download-test`});
  await waitFor('!!document.querySelector("#png") && !document.querySelector("#png").disabled');
  assert.match(await evaluate('document.querySelector("#status").textContent'), /Ended after your selected text “Author and article sources”\./);
  await evaluate('document.querySelector("#png").click()');
  await waitFor('window.requestedDownloads.length === 1');
  assert.equal(await shownVersion(), 'v9.8.7', 'preview shows the manifest version');
  assert.equal(await shownName(), 'LEOSNAP');
  const png = await evaluate('window.requestedDownloads[0]');
  assert.ok(png.filename.startsWith('screenshots/') && png.filename.endsWith('.png'));
  assert.equal(png.saveAs, false);
  assert.equal(png.conflictAction, 'uniquify');
  await evaluate(`(async () => {
    const {saveSettings} = await import('/settings.mjs');
    await saveSettings(chrome, {folder: 'Work/台湾 screenshots', askWhere: true});
    document.querySelector('#pdf').click();
  })()`);
  await waitFor('window.requestedDownloads.length === 2');
  const pdf = await evaluate('window.requestedDownloads[1]');
  assert.ok(pdf.filename.startsWith('Work/台湾 screenshots/') && pdf.filename.endsWith('.pdf'));
  assert.equal(pdf.saveAs, true);
  assert.equal(pdf.conflictAction, 'uniquify');
  // The PDF button follows the saved format: text pages from the capture, Letter
  // pages cut from the screenshot, or one continuous page.
  const downloaded = async index => {
    await waitFor(`window.requestedDownloads.length === ${index + 1}`);
    return Buffer.from(await evaluate(`(async () => new Uint8Array(await (await fetch(window.requestedDownloads[${index}].url)).arrayBuffer()).toBase64())()`), 'base64');
  };
  const status = () => evaluate('document.querySelector("#status").textContent');
  const choose = pdfFormat => evaluate(`(async () => {
    const {saveSettings} = await import('/settings.mjs');
    await saveSettings(chrome, {folder: 'screenshots', askWhere: false, pdfFormat: ${JSON.stringify(pdfFormat)}});
    document.querySelector('#pdf').click();
  })()`);
  const pageCount = bytes => Number(bytes.toString('latin1').match(/\/Count (\d+)/)[1]);
  assert.deepEqual(await downloaded(1), textPdf, 'text format downloads the PDF printed during capture');
  assert.match(await status(), new RegExp(`${textPdfPages} numbered Letter pages with selectable text, laid out ${printed.pdfLayoutWidth} px wide to fill the page, plus a source page\\.$`));
  assert.match(await evaluate('document.querySelector("#meta").textContent'), /text PDF/);
  await choose('image');
  const imagePdf = await downloaded(2);
  const expectedPages = Math.ceil(cleaned.height / Math.floor(cleaned.width * 720 / 540));
  // Screenshot pages are numbered and followed by one source page.
  const imagePages = pageCount(imagePdf) - 1;
  assert.ok(expectedPages >= 2 && imagePages >= expectedPages && imagePages <= expectedPages + 1);
  assert.equal(imagePdf.toString('latin1').match(/\/MediaBox \[0 0 612 792\]/g).length, imagePages + 1);
  assert.equal(imagePdf.toString('latin1').match(/\/Subtype \/Image/g).length, imagePages);
  assert.ok(imagePdf.toString('latin1').includes(`(1 / ${imagePages}) Tj`) && imagePdf.toString('latin1').includes(`/URI (${url})`));
  assert.match(await status(), /numbered Letter pages of screenshot, plus a source page\.$/);
  await choose('continuous');
  const continuousPdf = await downloaded(3);
  assert.equal(pageCount(continuousPdf), 1);
  assert.ok(!continuousPdf.toString('latin1').includes('/URI'), 'the continuous page stays a single page');
  assert.match(continuousPdf.toString('latin1'), new RegExp(`/MediaBox \\[0 0 ${cleaned.width * 0.75} ${cleaned.height * 0.75}\\]`));
  assert.match(await status(), /one continuous screenshot page\.$/);
  if (process.env.FPC_SAVE_PDF) await writeFile(process.env.FPC_SAVE_PDF.replace(/\.pdf$/, '-image.pdf'), imagePdf);

  // A capture without a text PDF falls back to Letter image pages and says why.
  await send('Page.navigate', {url: `${url}preview.html?id=fallback-test`});
  await waitFor('!!document.querySelector("#pdf") && !document.querySelector("#pdf").disabled');
  await choose('text');
  const fallbackPdf = await downloaded(0);
  assert.equal(pageCount(fallbackPdf), pageCount(imagePdf));
  assert.match(await status(), /Letter pages of screenshot, plus a source page\. A text PDF was not made for this capture \(Page\.printToPDF timed out\.\)/);
  await send('Page.navigate', {url: `${url}popup.html`});
  await waitFor('!!document.querySelector("#capture")');
  await waitFor('document.querySelector(".brand [data-version]").textContent === "v9.8.7"');
  assert.equal(await shownName(), 'LEOSNAP');
  assert.equal(await evaluate('document.title'), 'LeoSnap');
  console.log(JSON.stringify({passed: true, versionShown: 'popup, preview, settings', baselineHeight: baseline.height, cleanedHeight: cleaned.height,
    cleanup: cleaned.cleanup, originalPixels, cleanPixels, restoredOnSuccessAndFailure: true,
    endAtSelection: 'after and before a selection, whole page without one',
    layoutChecks: {lateScriptWidth: lateLayout.pdfLayoutWidth, staleLayoutWidth: staleLayout.pdfLayoutWidth},
    textPdf: {pages: textPdfPages, layoutWidth: printed.pdfLayoutWidth, bytes: textPdf.length, screenshotBytes: Buffer.from(printed.data, 'base64').length},
    imagePdf: {pages: pageCount(imagePdf), bytes: imagePdf.length}, continuousPdfBytes: continuousPdf.length,
    settingsUI: 'defaults, persistence, validation, write failure, reset, PDF format passed',
    downloadsUI: 'PNG default folder, PDF updated folder/save dialog, all three PDF formats and text fallback passed'}, null, 2));
} finally {
  for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Test finished')); }
  socket?.close();
  chrome.kill();
  await new Promise(resolve => chrome.exitCode !== null ? resolve() : chrome.once('exit', resolve));
  server.close();
  await rm(profile, {recursive: true, force: true});
}
