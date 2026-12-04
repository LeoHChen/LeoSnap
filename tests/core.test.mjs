import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decodeBase64} from '../extension/bytes.mjs';
import {appendSourcePage, captureFilename, jpegPagesToPdf, jpegToPdf, jpegSize, pageRows, pdfPageCount, planPages, safeFilename} from '../extension/pdf.mjs';
import {captureBounds, capturePage, fitLayoutWidth, printScale} from '../extension/capture.mjs';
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
  // Pages are numbered in the bottom margin, centred on the sheet.
  for (const label of ['1 / 3', '2 / 3', '3 / 3']) assert.ok(text.includes(`/F1 8 Tf\n0.4 g\n298.216 15 Td\n(${label}) Tj`), label);
  assert.equal(text.match(/\/BaseFont \/Helvetica/g).length, 1);
  assert.equal(pdfPageCount(pdf), 3);
});
test('a single page is not numbered; a source page names the URL as a link without being numbered', () => {
  const jpeg = fixtureJpeg(1080, 1000);
  const single = Buffer.from(jpegPagesToPdf([{jpeg}])).toString('latin1');
  assert.ok(!single.includes('/Font') && !single.includes(' Tj'));
  const created = new Date(2026, 10, 30, 9, 5).getTime();
  const url = 'https://example.org/a (b)\\c?q=台湾&x=' + 'y'.repeat(100);
  const pdf = jpegPagesToPdf([{jpeg}, {jpeg}], {source: {url, created}});
  const text = checkXref(pdf);
  assert.equal(pdfPageCount(pdf), 3);
  assert.ok(text.includes('(1 / 2) Tj') && text.includes('(2 / 2) Tj') && !text.includes('/ 3) Tj'));
  assert.ok(text.includes('(Captured from) Tj'));
  assert.ok(text.includes('(Captured 2026-11-30 09:05 with LeoSnap) Tj'));
  // Courier lines of at most 78 characters, with PDF-special and non-ASCII characters made safe.
  const encoded = 'https://example.org/a%20\\(b\\)\\\\c?q=%E5%8F%B0%E6%B9%BE&x=' + 'y'.repeat(100);
  assert.ok(text.includes(`/URI (${encoded})`));
  const lines = [...text.matchAll(/^\((.*)\) Tj\nT\*$/gm)].map(match => match[1]);
  assert.equal(lines.join(''), encoded);
  assert.ok(lines.length === 2 && lines.every(line => line.replace(/\\(.)/g, '$1').length <= 78));
  assert.match(text, /\/Annots \[<< \/Type \/Annot \/Subtype \/Link \/Rect \[70 644 542 674\]/);
  const undated = Buffer.from(jpegPagesToPdf([{jpeg}], {source: {url: 'https://example.org/'}})).toString('latin1');
  assert.ok(undated.includes('(Captured with LeoSnap) Tj') && !undated.includes(' / '));
});
test('a source page is appended to an existing PDF as an incremental update', () => {
  const jpeg = fixtureJpeg(1080, 1000);
  const original = jpegPagesToPdf([{jpeg}, {jpeg}, {jpeg}], {title: 'Printed'});
  const updated = appendSourcePage(original, {url: 'https://example.org/story', created: Date.now()});
  assert.deepEqual(updated.slice(0, original.length), original, 'original bytes are untouched');
  assert.equal(pdfPageCount(updated), 4);
  const text = Buffer.from(updated).toString('latin1');
  const added = text.slice(original.length);
  // Every entry of the new cross-reference section points at its object.
  const xref = Number(added.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  const entries = [...text.slice(xref).matchAll(/^(\d+) 1\n(\d{10}) 00000 n $/gm)];
  assert.equal(entries.length, 7);
  for (const [, id, offset] of entries) assert.ok(text.slice(Number(offset)).startsWith(`${id} 0 obj\n`), `object ${id}`);
  const originalXref = Number(Buffer.from(original).toString('latin1').match(/startxref\n(\d+)/)[1]);
  assert.ok(added.includes(`/Prev ${originalXref} >>`) && added.includes('/Root 1 0 R'));
  assert.match(added, /1 0 obj\n<< \/Type \/Catalog \/Pages (\d+) 0 R >>/);
  assert.match(added, /2 0 obj\n<< \/Parent \d+ 0 R  ?\/Type \/Pages \/Kids \[3 0 R 4 0 R 5 0 R\] \/Count 3 >>/);
  assert.match(added, /\/Type \/Pages \/Kids \[2 0 R \d+ 0 R\] \/Count 4 >>/);
  assert.ok(added.includes('/URI (https://example.org/story)'));
  assert.equal(pdfPageCount(appendSourcePage(updated, {url: 'https://example.org/again'})), 5);
  assert.throws(() => appendSourcePage(new Uint8Array([37, 80, 68, 70, 45]), {url: 'https://example.org/'}), /Unsupported PDF/);
  assert.throws(() => pdfPageCount(new Uint8Array(0)), /Unsupported PDF/);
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
  // An early end shortens the capture, even on a page otherwise too tall, but never extends it.
  assert.equal(captureBounds({cssContentSize: {width: 1000, height: 90000}}, 1, 2500.2).height, 2501);
  assert.equal(captureBounds({cssContentSize: {width: 1000, height: 900}}, 1, 2500).height, 900);
  assert.equal(captureBounds({cssContentSize: {width: 1000, height: 900}}, 1, undefined).height, 900);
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
function mockApi(failAt, {measures = [], prints = [], selection} = {}) {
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
        if (method === 'Runtime.evaluate' && args.expression.endsWith('"find", "after")')) return {result: {value: selection}};
        if (method === 'Runtime.evaluate' && args.expression.endsWith('"find", "before")')) return {result: {value: selection}};
        if (method === 'Runtime.evaluate' && args.expression.includes('createTreeWalker')) return {result: {value: measures.shift()}};
        if (method === 'Page.printToPDF') return prints.length ? prints.shift() : {data: 'JVBERi0='};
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
    scale: printScale(1081), printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: calls[print].args.footerTemplate, preferCSSPageSize: false,
  });
  assert.match(calls[print].args.footerTemplate, /class="pageNumber"><\/span> \/ <span class="totalPages">/);
  assert.equal(result.pdfLayoutWidth, 1081);
  assert.ok(!calls.some(call => call.method === 'Emulation.setDeviceMetricsOverride'), 'no reflow without a measurement');
  assert.match(calls.at(-2).args.expression, /left:12,top:450/);
  assert.equal(calls.at(-1), 'detach');
  const plain = mockApi();
  const untouched = await capturePage(plain.api, 7);
  assert.equal(untouched.pdfData, undefined);
  assert.ok(!plain.calls.some(call => call.method === 'Page.printToPDF' || call.method === 'Emulation.setEmulatedMedia'));
});

test('layout width follows the content: zoom in on columns and small text, within readable limits', () => {
  assert.equal(fitLayoutWidth(undefined), undefined);
  assert.equal(fitLayoutWidth({viewport: 0}), undefined);
  // A 680px column centred in a wide window: just the column plus breathing room.
  assert.equal(fitLayoutWidth({viewport: 1440, left: 380, right: 1060, fontSize: 16}), 744);
  // Content across the whole window: narrow until 16px text prints at about 9.5pt.
  assert.equal(fitLayoutWidth({viewport: 1440, left: 16, right: 1424, fontSize: 16}), 922);
  assert.equal(fitLayoutWidth({viewport: 1440, left: 16, right: 1424, fontSize: 14}), 806);
  // A very narrow column is not blown up past about 13pt text.
  assert.equal(fitLayoutWidth({viewport: 1440, left: 500, right: 800, fontSize: 16}), 658);
  assert.equal(fitLayoutWidth({viewport: 1440, left: 0, right: 200, fontSize: 9}), 480);
  // Never wider than the window, and unmeasured content keeps the window width when it is narrow.
  assert.equal(fitLayoutWidth({viewport: 600, left: 0, right: 600, fontSize: 16}), 600);
  assert.equal(fitLayoutWidth({viewport: 900}), 900);
});

const pdfBase64 = pages => Buffer.from(jpegPagesToPdf(Array(pages).fill({jpeg: fixtureJpeg(1080, 1000)}))).toString('base64');
const widthsOf = calls => calls.filter(call => call.method === 'Emulation.setDeviceMetricsOverride').map(call => call.args.width);
const printsOf = calls => calls.filter(call => call.method === 'Page.printToPDF').map(call => [call.args.scale, call.args.displayHeaderFooter]);

test('text PDF reflows to the fitted width, zooms back out when content overflows, and restores the window', async () => {
  // Column centred in a 1081px window; the page reflows cleanly at the fitted width.
  let mock = mockApi(undefined, {measures: [
    {viewport: 1081, scrollWidth: 1081, scrollHeight: 7732, left: 200, right: 881, fontSize: 16},
    {viewport: 745, scrollWidth: 745, scrollHeight: 9000, left: 32, right: 713, fontSize: 16},
  ]});
  let result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfLayoutWidth, 745);
  assert.deepEqual(widthsOf(mock.calls), [745]);
  assert.deepEqual(printsOf(mock.calls), [[printScale(745), true]]);
  const clear = mock.calls.findIndex(call => call.method === 'Emulation.clearDeviceMetricsOverride');
  assert.ok(clear > mock.calls.findIndex(call => call.method === 'Page.printToPDF'), 'window width restored after printing');
  assert.equal(mock.calls.at(-1), 'detach');

  // A fixed 960px layout cannot reflow to 745: zoom out to what it needs.
  mock = mockApi(undefined, {measures: [
    {viewport: 1081, scrollWidth: 1081, scrollHeight: 7732, left: 200, right: 881, fontSize: 16},
    {viewport: 745, scrollWidth: 960, scrollHeight: 7732, left: 0, right: 745, fontSize: 16},
    {viewport: 960, scrollWidth: 960, scrollHeight: 7732, left: 140, right: 821, fontSize: 16},
  ]});
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfLayoutWidth, 960);
  assert.deepEqual(widthsOf(mock.calls), [745, 960]);
  assert.deepEqual(printsOf(mock.calls), [[printScale(960), true]]);

  // Content needing more than the window keeps the window layout.
  mock = mockApi(undefined, {measures: [
    {viewport: 1081, scrollWidth: 1081, scrollHeight: 7732, left: 200, right: 881, fontSize: 16},
    {viewport: 745, scrollWidth: 1300, scrollHeight: 7732, left: 0, right: 745, fontSize: 16},
  ]});
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfLayoutWidth, 1081);
  assert.deepEqual(printsOf(mock.calls), [[printScale(1081), true]]);

  // After reflowing, the content turns out to be a narrow column: one tighter attempt.
  mock = mockApi(undefined, {measures: [
    {viewport: 1081, scrollWidth: 1081, scrollHeight: 7732, left: 10, right: 1070, fontSize: 16},
    {viewport: 922, scrollWidth: 922, scrollHeight: 8000, left: 200, right: 700, fontSize: 16},
    {viewport: 658, scrollWidth: 658, scrollHeight: 9000, left: 30, right: 630, fontSize: 16},
  ]});
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfLayoutWidth, 658);
  assert.deepEqual(widthsOf(mock.calls), [922, 658]);

  // A failed reflow falls back to the window width instead of failing the PDF.
  mock = mockApi('Emulation.setDeviceMetricsOverride', {measures: [
    {viewport: 1081, scrollWidth: 1081, scrollHeight: 7732, left: 200, right: 881, fontSize: 16},
  ]});
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfError, undefined);
  assert.equal(result.pdfLayoutWidth, 1081);
});

test('a reflow that draws text over text is rejected: retry at a desktop width, then keep the window layout', async () => {
  const wide = () => ({cssContentSize: {width: 1440, height: 9000}});
  const capture = async measures => {
    const mock = mockApi(undefined, {measures});
    const original = mock.api.debugger.sendCommand;
    mock.api.debugger.sendCommand = async (target, method, args) => method === 'Page.getLayoutMetrics' ? wide() : original(target, method, args);
    return {result: await capturePage(mock.api, 7, {textPdf: true}), calls: mock.calls};
  };
  const base = {viewport: 1440, scrollWidth: 1440, scrollHeight: 9000, covered: 20000, overlap: 10, left: 400, right: 1040, fontSize: 16};
  const clean = width => ({viewport: width, scrollWidth: width, scrollHeight: 9500, covered: 20000, overlap: 12, left: 32, right: width - 32, fontSize: 16});
  const broken = width => ({...clean(width), overlap: 900});

  // The fitted width is garbled, the desktop width is fine.
  let {result, calls} = await capture([base, broken(704), clean(1024)]);
  assert.equal(result.pdfLayoutWidth, 1024);
  assert.deepEqual(widthsOf(calls), [704, 1024]);
  assert.deepEqual(printsOf(calls), [[printScale(1024), true]]);

  // Garbled at every narrower width: print the window layout, with the override cleared first.
  ({result, calls} = await capture([base, broken(704), broken(1024)]));
  assert.equal(result.pdfLayoutWidth, 1440);
  assert.deepEqual(widthsOf(calls), [704, 1024]);
  const cleared = calls.findIndex(call => call.method === 'Emulation.clearDeviceMetricsOverride');
  const printed = calls.findIndex(call => call.method === 'Page.printToPDF');
  const pinnedAgain = calls.findLastIndex(call => call.args?.expression?.endsWith('-print")'));
  assert.ok(cleared >= 0 && cleared < pinnedAgain && pinnedAgain < printed, 'fixed elements are pinned again in the window layout before printing');
  assert.deepEqual(printsOf(calls), [[printScale(1440), true]]);

  // A little overlap that was already there, or a small increase, is not a broken layout.
  ({result, calls} = await capture([{...base, overlap: 300}, {...clean(704), overlap: 400}]));
  assert.equal(result.pdfLayoutWidth, 704);
  ({result, calls} = await capture([base, {...clean(704), overlap: 60}]));
  assert.equal(result.pdfLayoutWidth, 704);

  // Fixed elements are pinned afresh after every change of width.
  ({result, calls} = await capture([base, clean(704)]));
  const pins = calls.filter(call => call.args?.expression?.endsWith('-print")')).length;
  assert.equal(pins, 2, 'once in the window layout and once after the reflow');
});

test('text PDF drops the page number on a single page and zooms out to absorb a nearly empty last page', async () => {
  // One page: reprinted without the footer.
  let mock = mockApi(undefined, {prints: [{data: pdfBase64(1)}, {data: pdfBase64(1)}]});
  let result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfPages, 1);
  assert.deepEqual(printsOf(mock.calls), [[printScale(1081), true], [printScale(1081), false]]);

  // 1081px wide sheets hold 1441.3px; 1500px of content spills 4% onto page 2.
  const short = () => ({cssContentSize: {width: 1081, height: 1500}});
  mock = mockApi(undefined, {prints: [{data: pdfBase64(2)}, {data: pdfBase64(1)}]});
  let original = mock.api.debugger.sendCommand;
  mock.api.debugger.sendCommand = async (target, method, args) => method === 'Page.getLayoutMetrics' ? short() : original(target, method, args);
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfPages, 1);
  assert.equal(result.pdfLayoutWidth, 1137);
  assert.deepEqual(widthsOf(mock.calls), [1137]);
  assert.deepEqual(printsOf(mock.calls), [[printScale(1081), true], [printScale(1137), false]]);
  assert.equal(result.pdfData, pdfBase64(1));

  // The wider attempt did not save a page: keep the first print.
  mock = mockApi(undefined, {prints: [{data: pdfBase64(2)}, {data: pdfBase64(2)}]});
  original = mock.api.debugger.sendCommand;
  mock.api.debugger.sendCommand = async (target, method, args) => method === 'Page.getLayoutMetrics' ? short() : original(target, method, args);
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfPages, 2);
  assert.equal(result.pdfLayoutWidth, 1081);
  assert.equal(printsOf(mock.calls).length, 2);

  // A last page that is properly used is left alone.
  mock = mockApi(undefined, {prints: [{data: pdfBase64(6)}]});
  result = await capturePage(mock.api, 7, {textPdf: true});
  assert.equal(result.pdfPages, 6);
  assert.equal(printsOf(mock.calls).length, 1);
});

test('capture ends at the selected text, shortens the text PDF to match, and restores the selection', async () => {
  for (const mode of ['after', 'before']) {
    const {api, calls} = mockApi(undefined, {selection: {y: 2408, text: 'Comments'}});
    const result = await capturePage(api, 7, {endAtSelection: mode, textPdf: true, hideFixedBottom: false});
    assert.equal(result.height, 2408);
    assert.deepEqual(result.endedAtSelection, {mode, text: 'Comments'});
    const index = predicate => calls.findIndex(call => typeof call === 'object' && predicate(call));
    const find = index(call => call.args?.contextId === 17 && call.args.expression.endsWith(`"find", "${mode}")`));
    const shot = index(call => call.method === 'Page.captureScreenshot');
    const hide = index(call => call.args?.contextId === 17 && call.args.expression.endsWith('"hide", undefined)'));
    const print = index(call => call.method === 'Page.printToPDF');
    const restore = index(call => call.args?.contextId === 17 && call.args.expression.endsWith('"restore", undefined)'));
    assert.ok(find >= 0 && find < shot && shot < hide && hide < print && print < restore);
    assert.equal(calls[shot].args.clip.height, 2408);
    assert.match(calls.at(-2).args.expression, /left:12,top:450/);
    assert.equal(calls.at(-1), 'detach');
  }
  // Nothing selected, or the option turned off: the whole page, and the page is not touched.
  let mock = mockApi(undefined, {selection: null});
  let result = await capturePage(mock.api, 7, {endAtSelection: 'after', hideFixedBottom: false});
  assert.equal(result.height, 7732);
  assert.equal(result.endedAtSelection, undefined);
  mock = mockApi(undefined, {selection: {y: 2408, text: 'Comments'}});
  result = await capturePage(mock.api, 7, {endAtSelection: 'off', hideFixedBottom: false});
  assert.equal(result.height, 7732);
  assert.ok(!mock.calls.some(call => call.args?.expression?.includes('selectionEnd')));
  // A failed screenshot still gives the selection back.
  mock = mockApi('Page.captureScreenshot', {selection: {y: 2408, text: 'Comments'}});
  await assert.rejects(capturePage(mock.api, 7, {endAtSelection: 'after'}), /capture failure/);
  assert.ok(mock.calls.some(call => call.args?.expression?.endsWith('"restore", undefined)')));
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
    readFile(new URL('../plugins/leosnap/skills/full-page-screenshot/scripts/pdf.mjs', import.meta.url)),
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
