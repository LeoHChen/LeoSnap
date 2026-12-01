import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decodeBase64} from '../extension/bytes.mjs';
import {captureFilename, jpegPagesToPdf, jpegToPdf, jpegSize, pageRows, planPages, safeFilename} from '../extension/pdf.mjs';
import {captureBounds, capturePage, printScale} from '../extension/capture.mjs';
import {findBreakRow} from '../extension/paginate.mjs';

function fixtureJpeg(width, height) {
  return new Uint8Array([255,216,255,192,0,17,8,height>>8,height&255,width>>8,width&255,3,1,17,0,2,17,1,3,17,1,255,217]);
}
test('PDF byte offsets and stream lengths remain correct with binary JPEG data', () => {
  const jpeg = fixtureJpeg(1081, 7732), pdf = jpegToPdf(jpeg), text = Buffer.from(pdf).toString('latin1');
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  const rows = text.slice(xref).split('\n').slice(3,9);
  rows.forEach((row, i) => assert.ok(text.slice(Number(row.slice(0,10))).startsWith(`${i+1} 0 obj`)));
  assert.match(text, /\/Count 1/);
  assert.match(text, /\/MediaBox \[0 0 810\.75 5799\]/);
  assert.match(text, /\/Info 6 0 R/);
  const imageStart = text.indexOf('stream\n', text.indexOf('4 0 obj')) + 7;
  assert.deepEqual(pdf.slice(imageStart, imageStart + jpeg.length), jpeg);
});
function checkXref(pdf) {
  const text = Buffer.from(pdf).toString('latin1');
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  const count = Number(text.slice(xref).match(/^xref\n0 (\d+)/)[1]);
  const rows = text.slice(xref).split('\n').slice(3, 2 + count);
  assert.equal(rows.length, count - 1);
  rows.forEach((row, i) => assert.ok(text.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  assert.match(text, new RegExp(`/Size ${count} /Root 1 0 R /Info ${count - 1} 0 R`));
  return text;
}
test('paginated PDF uses Letter pages that share one embedded image', () => {
  const jpeg = fixtureJpeg(1080, 4000);
  assert.equal(pageRows(1080), 1440);
  const plan = planPages(4000, pageRows(1080));
  assert.deepEqual(plan, [{top: 0, rows: 1440}, {top: 1440, rows: 1440}, {top: 2880, rows: 1120}]);
  const pdf = jpegPagesToPdf(plan.map(slice => ({jpeg, ...slice})), {title: 'Pages'});
  const text = checkXref(pdf);
  assert.match(text, /\/Kids \[3 0 R 4 0 R 5 0 R\] \/Count 3/);
  assert.equal(text.match(/\/MediaBox \[0 0 612 792\]/g).length, 3);
  assert.equal(text.match(/\/Subtype \/Image/g).length, 1);
  assert.equal(text.match(/\/Im0 6 0 R/g).length, 3);
  // Every page clips to its own rows; the image is 540pt wide inside half-inch margins.
  assert.match(text, /36 36 540 720 re W n\n540 0 0 2000 36 -1244 cm/);
  assert.match(text, /36 36 540 720 re W n\n540 0 0 2000 36 -524 cm/);
  assert.match(text, /36 196 540 560 re W n\n540 0 0 2000 36 196 cm/);
});
test('per-page images are embedded separately and short or narrow pages stay inside the margins', () => {
  const first = fixtureJpeg(1080, 1440), last = fixtureJpeg(1080, 300), tall = fixtureJpeg(100, 1000);
  const text = checkXref(jpegPagesToPdf([{jpeg: first}, {jpeg: last}, {jpeg: tall}]));
  assert.match(text, /\/Count 3/);
  assert.equal(text.match(/\/Subtype \/Image/g).length, 3);
  assert.match(text, /36 606 540 150 re W n\n540 0 0 150 36 606 cm/);
  assert.match(text, /270 36 72 720 re W n\n72 0 0 720 270 36 cm/);
  assert.throws(() => jpegPagesToPdf([]), /nothing to paginate/);
  assert.throws(() => jpegPagesToPdf([{jpeg: first, top: 1440}]), /Invalid page slice/);
});
test('page planning accepts earlier breaks, ignores unusable ones, and never loses rows', () => {
  const plan = planPages(3000, 1000, (top, end) => top === 0 ? 900 : top === 900 ? 1200 : end + 50);
  assert.deepEqual(plan, [{top: 0, rows: 900}, {top: 900, rows: 1000}, {top: 1900, rows: 1000}, {top: 2900, rows: 100}]);
  assert.equal(plan.reduce((sum, slice) => sum + slice.rows, 0), 3000);
  assert.deepEqual(planPages(500, 1000, () => { throw new Error('not consulted'); }), [{top: 0, rows: 500}]);
  assert.throws(() => planPages(0, 1000), /Invalid/);
});
test('page breaks move to the nearest blank gap and give up inside busy regions', () => {
  const width = 200;
  const band = spec => {
    const data = new Uint8Array(width * spec.length * 4).fill(255);
    spec.forEach((kind, y) => {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (x < 4 || x >= width - 4) data[i] = data[i + 1] = data[i + 2] = 40; // column borders on every row
        else if (kind === 'text' && x % 6 < 3) data[i] = data[i + 1] = data[i + 2] = 0;
        else if (kind === 'photo') { data[i] = (x * 53 + y * 17) % 256; data[i + 1] = (x * 31) % 256; data[i + 2] = (x * 97 + y) % 256; }
      }
    });
    return data;
  };
  const rows = (...runs) => runs.flatMap(([kind, count]) => Array(count).fill(kind));
  let spec = rows(['text', 10], ['gap', 8], ['text', 10], ['gap', 6], ['text', 6]);
  assert.equal(findBreakRow(band(spec), width, spec.length, 3), 31, 'middle of the gap nearest the page end');
  spec = rows(['text', 10], ['gap', 8], ['text', 10], ['gap', 6]);
  assert.equal(findBreakRow(band(spec), width, spec.length, 3), spec.length, 'a page already ending in a gap is left alone');
  spec = rows(['text', 10], ['gap', 8], ['text', 10], ['gap', 1], ['text', 5]);
  assert.equal(findBreakRow(band(spec), width, spec.length, 3), 14, 'prefers a roomy gap over a hairline one');
  spec = rows(['text', 10], ['gap', 1], ['text', 5]);
  assert.equal(findBreakRow(band(spec), width, spec.length, 3), 11, 'uses a hairline gap when nothing better exists');
  spec = rows(['photo', 30]);
  assert.equal(findBreakRow(band(spec), width, spec.length, 3), -1);
  assert.equal(findBreakRow(new Uint8Array(4), width, 30), -1);
});
test('large PDF pages stay below the 14400 point compatibility limit', () => {
  const text = Buffer.from(jpegToPdf(fixtureJpeg(1081, 60000))).toString('latin1');
  assert.match(text, /\/MediaBox \[0 0 [\d.]+ 14000\]/);
});
test('PDF page units account for source device pixel ratio and include Unicode metadata', () => {
  const text = Buffer.from(jpegToPdf(fixtureJpeg(2000, 4000), {
    unitScale: 0.375,
    title: '台湾 capture',
  })).toString('latin1');
  assert.match(text, /\/MediaBox \[0 0 750 1500\]/);
  assert.match(text, /FEFF53F06E7E00200063006100700074007500720065/);
});
test('rejects malformed images and invalid or oversized bounds', () => {
  assert.throws(() => jpegSize(new Uint8Array([1,2,3])), /JPEG/);
  assert.throws(() => jpegSize(fixtureJpeg(10,20).slice(0, 14)), /Truncated/);
  assert.throws(() => captureBounds({cssContentSize: {width: 1000, height: 60001}}), /too large/);
  assert.throws(() => captureBounds({cssContentSize: {width: 0, height: 20}}), /Invalid/);
  assert.throws(() => captureBounds({}), /dimensions/);
  assert.equal(captureBounds({cssContentSize: {width: 1440, height: 8373}}, 2).scale, 16384 / 16746);
});
test('safe filenames preserve Chinese and strip path separators', () => {
  assert.equal(safeFilename('../台湾/庙宇:截图?'), '-台湾-庙宇-截图-');
  assert.equal(safeFilename('...'), 'full-page');
  assert.ok(Buffer.byteLength(safeFilename('台湾庙宇'.repeat(80))) <= 180);
  assert.equal(safeFilename('CON'), 'capture-CON');
  assert.match(captureFilename('Article', 'https://example.org/story', new Date(2026, 8, 8, 10, 48).getTime()), /^example.org — Article — 2026-09-08 10-48$/);
  assert.match(captureFilename('A'.repeat(300), 'https://example.org', new Date(2026, 8, 8, 10, 48).getTime()), /2026-09-08 10-48$/);
});
test('base64 decoding returns the original bytes', () => {
  assert.deepEqual(decodeBase64('AAEC/f7/'), new Uint8Array([0, 1, 2, 253, 254, 255]));
});
function mockApi(failAt) {
  const calls = [];
  const api = {
    tabs: {
      get: async () => ({id: 7, url: 'https://example.org/article', title: 'Article'}),
      update: async (tabId, options) => calls.push({tabId, options}),
    },
    debugger: {
      attach: async () => {calls.push('attach'); if (failAt === 'attach') throw new Error('busy');},
      detach: async () => {calls.push('detach');},
      sendCommand: async (target, method, args) => {
        calls.push({target, method, args});
        if (method === failAt) throw new Error('capture failure');
        if (method === 'Runtime.evaluate' && args.expression.includes('({x:scrollX')) return {result: {value: {x: 12, y: 450}}};
        if (method === 'Runtime.evaluate' && args.expression === 'devicePixelRatio') return {result: {value: 2}};
        if (method === 'Page.getFrameTree') return {frameTree: {frame: {id: 'main-frame'}}};
        if (method === 'Page.createIsolatedWorld') return {executionContextId: 17};
        if (method === 'Page.getLayoutMetrics') return {cssContentSize: {width: 1081, height: 7732}};
        if (method === 'Page.captureScreenshot') return {data: 'aGVsbG8='};
        if (method === 'Page.printToPDF') return {data: 'JVBERi0='};
        return {};
      }
    }
  };
  return {api, calls};
}
test('full capture uses selected tab, full bounds, restores scroll, and detaches', async () => {
  const {api, calls} = mockApi();
  const result = await capturePage(api, 7);
  assert.equal(result.height, 7732);
  assert.equal(result.dpr, 2);
  const shot = calls.find(c => c.method === 'Page.captureScreenshot');
  assert.equal(shot.target.tabId, 7); assert.equal(shot.args.captureBeyondViewport, true);
  assert.equal(shot.args.clip.height, 7732);
  assert.match(calls.at(-2).args.expression, /left:12,top:450/);
  assert.equal(calls.at(-1), 'detach');
});
test('reactivates a hidden source tab before taking the screenshot', async () => {
  const {api, calls} = mockApi();
  api.tabs.get = async () => ({id: 7, url: 'https://example.org/article', title: 'Article', active: false});
  await capturePage(api, 7);
  assert.deepEqual(calls.find(call => call.options), {tabId: 7, options: {active: true}});
});
test('failed screenshot still restores scroll and detaches', async () => {
  const {api, calls} = mockApi('Page.captureScreenshot');
  await assert.rejects(capturePage(api, 7), /capture failure/);
  assert.match(calls.at(-2).args.expression, /left:12,top:450/);
  assert.equal(calls.at(-1), 'detach');
});
test('failed attachment never detaches another debugger session', async () => {
  const {api, calls} = mockApi('attach');
  await assert.rejects(capturePage(api, 7), /busy/);
  assert.deepEqual(calls, ['attach']);
});
test('restricted URL fails before attaching', async () => {
  const {api, calls} = mockApi(); api.tabs.get = async () => ({url:'chrome://extensions'});
  await assert.rejects(capturePage(api,7), /regular/); assert.deepEqual(calls, []);
});
test('navigation during capture fails with cleanup', async () => {
  const {api, calls} = mockApi(); let reads = 0;
  api.tabs.get = async () => ({url: ++reads === 1 ? 'https://example.org/a' : 'https://example.org/b'});
  await assert.rejects(capturePage(api,7), /navigated/); assert.equal(calls.at(-1),'detach');
  assert.ok(!calls.some(c => c.method === 'Page.captureScreenshot'));
});
test('preload failures are surfaced and the debugger is detached', async () => {
  const {api, calls} = mockApi(); const original = api.debugger.sendCommand;
  api.debugger.sendCommand = async (target, method, args) => {
    if (method === 'Runtime.evaluate' && args.expression.includes('initialHeight')) return {exceptionDetails: {text: 'timeout'}};
    return original(target, method, args);
  };
  await assert.rejects(capturePage(api,7,{preload:true}), /preparation was interrupted/);
  assert.equal(calls.at(-1), 'detach');
});

test('text PDF prints Letter pages with screen styles after the screenshot, then restores the page', async () => {
  assert.equal(printScale(1440), 0.5);
  assert.equal(printScale(360), 2);
  assert.equal(printScale(20000), 0.1);
  assert.equal(printScale(NaN), 1);
  const {api, calls} = mockApi();
  const result = await capturePage(api, 7, {textPdf: true, hideFixedBottom: false});
  assert.equal(result.pdfData, 'JVBERi0=');
  assert.equal(result.pdfError, undefined);
  const index = predicate => calls.findIndex(call => typeof call === 'object' && predicate(call));
  const shot = index(call => call.method === 'Page.captureScreenshot');
  const pin = index(call => call.args?.contextId === 17 && /pinFixedElements[^]*-print"\)$/.test(call.args.expression));
  const screen = index(call => call.method === 'Emulation.setEmulatedMedia' && call.args.media === 'screen');
  const print = index(call => call.method === 'Page.printToPDF');
  const reset = index(call => call.method === 'Emulation.setEmulatedMedia' && call.args.media === '');
  const unpin = index(call => call.args?.contextId === 17 && /pinFixedElements[^]*-print", true\)$/.test(call.args.expression));
  assert.ok(shot >= 0 && shot < pin && pin < screen && screen < print && print < reset && reset < unpin);
  assert.deepEqual(calls[print].args, {
    paperWidth: 8.5, paperHeight: 11, marginTop: 0.5, marginBottom: 0.5, marginLeft: 0.5, marginRight: 0.5,
    scale: printScale(1081), printBackground: true, displayHeaderFooter: false, preferCSSPageSize: false,
  });
  assert.match(calls.at(-2).args.expression, /left:12,top:450/);
  assert.equal(calls.at(-1), 'detach');
  const plain = mockApi();
  const untouched = await capturePage(plain.api, 7);
  assert.equal(untouched.pdfData, undefined);
  assert.ok(!plain.calls.some(call => call.method === 'Page.printToPDF' || call.method === 'Emulation.setEmulatedMedia'));
});

test('a failed text PDF keeps the screenshot, reports why, and still restores the page', async () => {
  for (const failAt of ['Page.printToPDF', 'Emulation.setEmulatedMedia']) {
    const {api, calls} = mockApi(failAt);
    const result = await capturePage(api, 7, {textPdf: true, smartCleanup: true});
    assert.equal(result.data, 'aGVsbG8=');
    assert.equal(result.pdfData, undefined);
    assert.match(result.pdfError, /capture failure/);
    assert.ok(calls.some(call => call.args?.expression?.endsWith('-print", true)')));
    assert.ok(calls.some(call => call.args?.contextId === 17 && call.args.expression.endsWith('true)') && !call.args.expression.includes('-print')));
    assert.equal(calls.at(-1), 'detach');
  }
  const {api} = mockApi();
  const original = api.debugger.sendCommand;
  api.debugger.sendCommand = async (target, method, args) => method === 'Page.printToPDF' ? {} : original(target, method, args);
  assert.match((await capturePage(api, 7, {textPdf: true})).pdfError, /empty PDF/);
});

test('extension and skill PDF implementations stay byte-identical', async () => {
  const [extensionPdf, skillPdf] = await Promise.all([
    readFile(new URL('../extension/pdf.mjs', import.meta.url)),
    readFile(new URL('../skill/full-page-screenshot/scripts/pdf.mjs', import.meta.url)),
  ]);
  assert.deepEqual(extensionPdf, skillPdf);
});

test('cleanup is opt-in and runs before measuring the capture; restoration runs after failure', async () => {
  const plain = mockApi();
  await capturePage(plain.api, 7, {hideFixedBottom: false});
  assert.ok(!plain.calls.some(call => call.method === 'Page.createIsolatedWorld'));
  for (const failAt of [undefined, 'Page.captureScreenshot']) {
    const {api, calls} = mockApi(failAt);
    const pending = capturePage(api, 7, {smartCleanup: true, hideFixedBottom: false});
    if (failAt) await assert.rejects(pending, /capture failure/);
    else await pending;
    const clean = calls.findIndex(call => call.args?.contextId === 17 && call.args.expression.endsWith('false)'));
    const metrics = calls.findIndex(call => call.method === 'Page.getLayoutMetrics');
    const restore = calls.findIndex(call => call.args?.contextId === 17 && call.args.expression.endsWith('true)'));
    assert.ok(clean >= 0 && clean < metrics && restore > metrics);
    assert.match(calls.at(-2).args.expression, /left:12,top:450/);
    assert.equal(calls.at(-1), 'detach');
  }
});

test('partially failed page cleanup still runs restoration before detach', async () => {
  const {api, calls} = mockApi();
  const original = api.debugger.sendCommand;
  api.debugger.sendCommand = async (target, method, args) => {
    const result = await original(target, method, args);
    if (args?.contextId === 17 && args.expression.endsWith('false)')) return {exceptionDetails: {text: 'interrupted'}};
    return result;
  };
  await assert.rejects(capturePage(api, 7, {smartCleanup: true}), /cleanup was interrupted/);
  assert.ok(calls.some(call => call.args?.contextId === 17 && call.args.expression.endsWith('true)')));
  assert.ok(!calls.some(call => call.method === 'Page.captureScreenshot'));
  assert.equal(calls.at(-1), 'detach');
});
