import {decodeBase64} from './bytes.mjs';
import {cleanupExpression} from './cleanup.mjs';
import {pdfPageCount} from './pdf.mjs';
import {selectionExpression} from './selection.mjs';

const MAX_DEVICE_DIMENSION = 16384;

// `endY` ends the capture early, at a CSS pixel offset from the top of the page.
export function captureBounds(metrics, dpr = 1, endY) {
  const size = metrics.cssContentSize;
  if (!size) throw new Error('Chrome did not return the page dimensions.');
  const width = Math.ceil(size.width);
  const height = Math.ceil(endY > 0 ? Math.min(size.height, endY) : size.height);
  if (!(width > 0 && height > 0) || !Number.isFinite(width * height)) {
    throw new Error('Invalid page dimensions.');
  }
  if (height > 60000 || width > 16000 || width * height > 60000000) {
    throw new Error('This page is too large for a single capture. Zoom out in Chrome and try again. Infinite feeds may need a shorter page.');
  }
  const pixelRatio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const scale = Math.min(
    1,
    MAX_DEVICE_DIMENSION / (width * pixelRatio),
    MAX_DEVICE_DIMENSION / (height * pixelRatio),
  );
  return {x: 0, y: 0, width, height, scale};
}

function withTimeout(promise, timeoutMs, method) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${method} timed out. Keep the source tab visible and try again.`)),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Runs only inside the tab explicitly selected by the user.
const preloadExpression = `(${async function () {
  const until = Date.now() + 18000;
  const initialHeight = document.documentElement.scrollHeight;
  let steps = 0;
  for (let y = 0; y < initialHeight && Date.now() < until && steps < 80; y += Math.max(200, innerHeight * 0.85)) {
    scrollTo({left: 0, top: y, behavior: 'instant'});
    await new Promise(resolve => setTimeout(resolve, 180));
    steps++;
  }
  scrollTo({left: 0, top: 0, behavior: 'instant'});
  await Promise.race([Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(r => {
    i.addEventListener('load', r, {once:true}); i.addEventListener('error', r, {once:true});
  }))), new Promise(r => setTimeout(r, 1500))]);
  return steps;
}})()`;

const eagerImagesExpression = `(${async function () {
  for (const image of document.images) image.loading = 'eager';
  await Promise.race([
    Promise.all([...document.images].filter(image => !image.complete).map(image => new Promise(resolve => {
      image.addEventListener('load', resolve, {once: true});
      image.addEventListener('error', resolve, {once: true});
    }))),
    new Promise(resolve => setTimeout(resolve, 1500)),
  ]);
}})()`;

// US Letter, in inches, with half-inch margins.
const PAPER = {width: 8.5, height: 11, margin: 0.5};

const PRINTABLE = (PAPER.width - 2 * PAPER.margin) * 96; // CSS px across the sheet at scale 1
const PAGE_NUMBER_FOOTER = '<div style="width:100%;text-align:center;font:8px Helvetica,Arial,sans-serif;color:#666"><span class="pageNumber"></span> / <span class="totalPages"></span></div>';

// Print scale that lays the page out `cssWidth` CSS px wide across the sheet.
// Chrome accepts 0.1 to 2.
export function printScale(cssWidth) {
  const scale = PRINTABLE / cssWidth;
  return Number.isFinite(scale) && scale > 0 ? +Math.min(2, Math.max(0.1, scale)).toFixed(4) : 1;
}

// Serialized into Chrome's isolated world. Reports where the bulk of the page's
// text and media sits horizontally and the most common text size, so the print
// can be zoomed to the content instead of the window.
export function measureContent() {
  const viewport = document.documentElement.clientWidth;
  if (!(viewport > 0) || !document.body) return null;
  const scrollWidth = document.documentElement.scrollWidth;
  const scrollHeight = document.documentElement.scrollHeight;
  const bucket = 8;
  const columns = new Float64Array(Math.ceil(viewport / bucket));
  const cover = rect => {
    const first = Math.max(0, Math.floor(rect.left / bucket));
    const last = Math.min(columns.length - 1, Math.floor((rect.right - 1) / bucket));
    for (let column = first; column <= last; column++) columns[column] += rect.height;
  };
  const visible = element => element.checkVisibility?.({checkOpacity: true, checkVisibilityCSS: true}) !== false;
  // A coarse map of which block's text occupies each 8px cell of the page, to
  // notice text drawn on top of other text: the sign of a layout that broke.
  const rows = Math.min(12000, Math.ceil(scrollHeight / bucket));
  const cells = new Int32Array(columns.length * rows);
  const owners = new Map();
  let covered = 0;
  let overlap = 0;
  const ownerOf = element => {
    let block = element;
    while (block.parentElement && block !== document.body && /^(inline|contents)$/.test(getComputedStyle(block).display)) block = block.parentElement;
    if (!owners.has(block)) owners.set(block, owners.size + 1);
    return owners.get(block);
  };
  const occupy = (rect, owner) => {
    const firstColumn = Math.max(0, Math.floor((rect.left + 2) / bucket));
    const lastColumn = Math.min(columns.length - 1, Math.floor((rect.right - 3) / bucket));
    const firstRow = Math.max(0, Math.floor((rect.top + scrollY + 2) / bucket));
    const lastRow = Math.min(rows - 1, Math.floor((rect.bottom + scrollY - 3) / bucket));
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        const index = row * columns.length + column;
        if (cells[index] === 0) {
          cells[index] = owner;
          covered++;
        } else if (cells[index] !== owner && cells[index] !== -1) {
          cells[index] = -1;
          overlap++;
        }
      }
    }
  };
  const sizes = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node, seen = 0; (node = walker.nextNode()) && seen < 20000;) {
    const length = node.nodeValue.trim().length;
    const parent = node.parentElement;
    if (length < 2 || !parent || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent.tagName) || !visible(parent)) continue;
    seen++;
    range.selectNodeContents(node);
    const owner = ownerOf(parent);
    let shown = false;
    for (const rect of range.getClientRects()) {
      if (rect.width < 1 || rect.height < 1) continue;
      cover(rect);
      occupy(rect, owner);
      shown = true;
    }
    if (shown) {
      const size = Math.round(parseFloat(getComputedStyle(parent).fontSize) * 2) / 2;
      if (size > 0) sizes.set(size, (sizes.get(size) || 0) + length);
    }
  }
  for (const element of document.querySelectorAll('img, picture, video, canvas, svg, iframe, table')) {
    const rect = element.getBoundingClientRect();
    if (rect.width >= 48 && rect.height >= 48 && visible(element)) cover(rect);
  }
  // Keep columns holding a meaningful share of the content; a logo or a few
  // navigation links at the window's edges do not count.
  const peak = Math.max(...columns);
  let left = columns.findIndex(height => height >= peak * 0.08);
  let right = columns.findLastIndex(height => height >= peak * 0.08);
  if (!(peak > 0) || left < 0) return {viewport, scrollWidth, scrollHeight, covered, overlap};
  const fontSize = [...sizes].sort((first, second) => second[1] - first[1])[0]?.[0];
  return {viewport, scrollWidth, scrollHeight, covered, overlap, left: left * bucket, right: Math.min(viewport, (right + 1) * bucket), fontSize};
}

// Layout width, in CSS px, to print at. Narrower than the window when the content
// is a column with empty space beside it or the text would come out too small, so
// pages look full and readable: the same reflow as zooming in on the page. Never
// wider than the window, and never so narrow that body text prints oversized.
export function fitLayoutWidth(measured) {
  const viewport = Number(measured?.viewport);
  if (!(viewport > 0)) return undefined;
  const fontSize = measured.fontSize > 0 ? measured.fontSize : 16;
  const fit = measured.right > measured.left ? measured.right - measured.left + 64 : viewport;
  const legible = PRINTABLE * fontSize / 12.5; // body text of at least about 9.5pt on paper
  const narrowest = Math.max(480, PRINTABLE * fontSize / 17.5); // and at most about 13pt
  return Math.round(Math.min(viewport, Math.max(narrowest, Math.min(fit, legible))));
}

// Resolves once the page has stopped changing size after a layout change, so
// scripts that react to a resize (often after a short delay) have run.
const SETTLE = `new Promise(resolve => {
  const start = Date.now();
  let last = '';
  let steady = 0;
  const check = () => {
    const now = document.documentElement.scrollHeight + 'x' + document.documentElement.scrollWidth;
    steady = now === last ? steady + 1 : 0;
    last = now;
    const waited = Date.now() - start;
    if ((steady >= 2 && waited >= 600) || waited > 2500) resolve();
    else setTimeout(check, 150);
  };
  setTimeout(check, 150);
})`;

// Serialized into Chrome's isolated world. Print repeats fixed-position elements
// on every sheet; pin each one to the spot it occupies on screen so it appears
// once, as in the screenshot. Repeatable: run it again whenever the layout width
// changes, because where a fixed element sits depends on the window.
export function pinFixedElements(key, restore = false) {
  const changes = globalThis[key] || [];
  // Puts back the inline styles this function changed, newest first.
  for (const {element, properties, originalStyle, appliedStyle} of changes.reverse()) {
    if (element.getAttribute('style') === appliedStyle) {
      if (originalStyle === null) element.removeAttribute('style');
      else element.setAttribute('style', originalStyle);
      continue;
    }
    // Preserve unrelated inline changes the website made while printing.
    for (const [name, value, priority] of properties) {
      if (value) element.style.setProperty(name, value, priority);
      else element.style.removeProperty(name);
    }
    if (originalStyle === null && !element.getAttribute('style')) element.removeAttribute('style');
  }
  changes.length = 0;
  if (restore) {
    delete globalThis[key];
    return 0;
  }
  // Register state before mutating: even partial failures can be restored.
  globalThis[key] = changes;
  const fixed = [...document.querySelectorAll('*')]
    .filter(element => getComputedStyle(element).position === 'fixed')
    .map(element => ({element, rect: element.getBoundingClientRect()}));
  for (const {element, rect} of fixed) {
    const entries = rect.width && rect.height && (rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth)
      // Parked outside the window (a closed drawer, a toast waiting to slide in).
      ? [['display', 'none']]
      // Absolute positioning is measured from the nearest positioned ancestor, not
      // the window, so place the element explicitly instead of keeping its offsets.
      : [['position', 'absolute'], ['top', '0px'], ['left', '0px'], ['right', 'auto'], ['bottom', 'auto'], ['margin', '0'],
        ['box-sizing', 'border-box'], ['width', `${rect.width}px`], ['height', `${rect.height}px`]];
    const record = {
      element,
      properties: [...entries, ['top'], ['left']].map(([name]) => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]),
      originalStyle: element.getAttribute('style'),
    };
    for (const [name, value] of entries) element.style.setProperty(name, value, 'important');
    if (entries.length > 1) {
      const origin = element.getBoundingClientRect();
      element.style.setProperty('top', `${rect.top - origin.top}px`, 'important');
      element.style.setProperty('left', `${rect.left - origin.left}px`, 'important');
    }
    record.appliedStyle = element.getAttribute('style');
    changes.push(record);
  }
  return changes.length;
}

export async function capturePage(api, tabId, {preload = true, hideFixedBottom = true, smartCleanup = false, textPdf = false, endAtSelection} = {}) {
  const target = {tabId};
  const hideToken = `fpc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let attached = false;
  let position;
  let cleanupContext;
  let cleanup;
  let isolatedContext;
  let printPrepared = false;
  let mediaEmulated = false;
  let widthEmulated = false;
  let selectionRead = false;
  const command = (method, params = {}, timeoutMs = 30000) => withTimeout(
    api.debugger.sendCommand(target, method, params),
    timeoutMs,
    method,
  );
  try {
    const tab = await api.tabs.get(tabId);
    if (!/^https?:\/\//.test(tab.url || '')) {
      throw new Error('Open a regular http or https webpage first. Chrome settings, Web Store pages, and PDFs may block capture.');
    }
    await api.debugger.attach(target, '1.3');
    attached = true;
    const saved = await command('Runtime.evaluate', {expression: '({x:scrollX,y:scrollY})', returnByValue: true});
    position = saved.result?.value;
    await command('Runtime.evaluate', {expression: "scrollTo({left:0,top:0,behavior:'instant'})"});
    await command('Runtime.evaluate', {
      expression: eagerImagesExpression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (preload) {
      const loaded = await command('Runtime.evaluate', {
        expression: preloadExpression,
        awaitPromise: true,
        returnByValue: true,
        timeout: 22000,
      }, 25000);
      if (loaded.exceptionDetails) throw new Error('Image preparation was interrupted. Try again with image loading unchecked.');
    }
    await command('Runtime.evaluate', {expression: "new Promise(r=>setTimeout(r,250))", awaitPromise: true, timeout: 2000});
    let currentTab = await api.tabs.get(tabId);
    if (currentTab.url !== tab.url) {
      throw new Error('The page navigated during capture. Try again when it has finished loading.');
    }
    if (currentTab.active === false) {
      await api.tabs.update(tabId, {active: true});
      currentTab = await api.tabs.get(tabId);
      if (currentTab.url !== tab.url) {
        throw new Error('The page navigated during capture. Try again when it has finished loading.');
      }
    }
    const isolatedWorld = async () => {
      if (isolatedContext === undefined) {
        const {frameTree} = await command('Page.getFrameTree');
        const {executionContextId} = await command('Page.createIsolatedWorld', {
          frameId: frameTree.frame.id,
          worldName: hideToken,
        });
        isolatedContext = executionContextId;
      }
      return isolatedContext;
    };
    if (hideFixedBottom || smartCleanup) {
      cleanupContext = await isolatedWorld();
      const result = await command('Runtime.evaluate', {
        expression: cleanupExpression(hideToken, {hideFixedBottom, smartCleanup}),
        contextId: cleanupContext,
        returnByValue: true,
        timeout: 5000,
      });
      if (result.exceptionDetails) throw new Error('Page cleanup was interrupted. Try again with cleanup disabled.');
      cleanup = result.result?.value;
    }
    // End at the reader's selected text, measured after cleanup has settled the layout.
    let ended;
    if (endAtSelection === 'after' || endAtSelection === 'before') {
      const contextId = await isolatedWorld();
      selectionRead = true;
      const found = await command('Runtime.evaluate', {
        expression: selectionExpression(`${hideToken}-end`, 'find', endAtSelection),
        contextId,
        returnByValue: true,
        timeout: 5000,
      });
      if (found.exceptionDetails) throw new Error('The selected text could not be located. Clear the selection and try again.');
      if (found.result?.value?.y > 0) ended = found.result.value;
    }
    const ratio = await command('Runtime.evaluate', {
      expression: 'devicePixelRatio',
      returnByValue: true,
    });
    const dpr = Number(ratio.result?.value) || 1;
    const clip = captureBounds(await command('Page.getLayoutMetrics'), dpr, ended?.y);
    const screenshot = await command('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
      clip,
    }, 90000);
    if (!screenshot?.data) throw new Error('Chrome returned an empty screenshot.');
    // Text PDF: Chrome's print engine lays the page out on Letter sheets with real,
    // selectable text. It is an extra; a failure here never fails the capture.
    let pdfData;
    let pdfError;
    let pdfLayoutWidth;
    let pdfPages;
    if (textPdf) {
      try {
        const contextId = await isolatedWorld();
        const run = async (expression, failure) => {
          const result = await command('Runtime.evaluate', {expression, contextId, returnByValue: true, timeout: 5000});
          if (result.exceptionDetails) throw new Error(failure);
          return result.result?.value;
        };
        // Both steps depend on the layout, so they are redone whenever its width
        // changes: fixed elements are pinned where they sit on screen (print would
        // repeat them on every sheet), and what is laid out below the selected
        // text is dropped (the print cannot be clipped like the screenshot).
        const prepare = async () => {
          printPrepared = true;
          await run(`(${pinFixedElements})(${JSON.stringify(`${hideToken}-print`)})`, 'The page could not be prepared for printing.');
          if (ended) await run(selectionExpression(`${hideToken}-end`, 'hide'), 'The page could not be shortened to the selected text.');
        };
        const measure = () => run(`(${measureContent})()`, 'The page could not be measured.');
        await prepare();
        const base = await measure().catch(() => undefined);
        const fitted = fitLayoutWidth(base);
        pdfLayoutWidth = clip.width;
        let layoutHeight = clip.height;
        const settle = () => command('Runtime.evaluate', {expression: SETTLE, awaitPromise: true, timeout: 4000}, 6000);
        const reflow = async width => {
          widthEmulated = true;
          await command('Emulation.setDeviceMetricsOverride', {width, height: 0, deviceScaleFactor: 0, mobile: false});
          await settle();
          await prepare();
          const state = await measure() || {};
          layoutHeight = Number(state.scrollHeight) || layoutHeight;
          return state;
        };
        const overflows = (state, width) => Number(state.scrollWidth) > width + 4;
        // Text drawn over other text that did not overlap in the window means the
        // page did not survive the reflow, typically because its scripts chose a
        // layout for the original window and did not follow the new width.
        const garbled = state => state.overlap > (base?.overlap || 0) * 1.5 + 60 && state.overlap > (state.covered || 0) * 0.005;
        const windowLayout = async () => {
          pdfLayoutWidth = clip.width;
          layoutHeight = clip.height;
          if (!widthEmulated) return;
          await command('Emulation.clearDeviceMetricsOverride');
          await settle();
          await prepare();
        };
        if (fitted && fitted < clip.width) {
          // Zoom in: reflow the page at the fitted width, as the print will, and
          // look again. Content pushed off the side means the page does not reflow
          // that far, so zoom back out until it fits; a column that still leaves
          // the sheet mostly empty gets one tighter attempt. A layout that comes
          // out garbled is retried at a desktop width, then left as in the window.
          const candidates = [fitted];
          if (fitted < 960 && clip.width > 1100) candidates.push(1024);
          let chosen;
          try {
            for (const width of candidates) {
              const state = await reflow(width);
              if (garbled(state)) continue;
              if (overflows(state, width)) {
                const needed = Math.min(clip.width, Math.ceil(state.scrollWidth));
                if (needed >= clip.width) break;
                if (garbled(await reflow(needed))) continue;
                chosen = needed;
                break;
              }
              chosen = width;
              const tighter = width === fitted ? fitLayoutWidth(state) : undefined;
              if (tighter && tighter < width * 0.8) {
                const narrow = await reflow(tighter);
                if (overflows(narrow, tighter) || garbled(narrow)) await reflow(width);
                else chosen = tighter;
              }
              break;
            }
            if (chosen) pdfLayoutWidth = chosen;
            else await windowLayout();
          } catch {
            await windowLayout().catch(() => {});
            pdfLayoutWidth = clip.width;
            layoutHeight = clip.height;
          }
        }
        mediaEmulated = true;
        await command('Emulation.setEmulatedMedia', {media: 'screen'});
        const print = (width, numbered) => command('Page.printToPDF', {
          paperWidth: PAPER.width,
          paperHeight: PAPER.height,
          marginTop: PAPER.margin,
          marginBottom: PAPER.margin,
          marginLeft: PAPER.margin,
          marginRight: PAPER.margin,
          scale: printScale(width),
          printBackground: true,
          displayHeaderFooter: numbered,
          ...(numbered ? {headerTemplate: '<span></span>', footerTemplate: PAGE_NUMBER_FOOTER} : {}),
          preferCSSPageSize: false,
        }, 90000);
        const pageCount = data => {
          try { return pdfPageCount(decodeBase64(data)); } catch { return undefined; }
        };
        let numbered = true;
        let printed = await print(pdfLayoutWidth, numbered);
        if (!printed?.data) throw new Error('Chrome returned an empty PDF.');
        pdfPages = pageCount(printed.data);
        // Zoom out: when only a sliver spills onto the last sheet, lay the page out
        // slightly wider and keep that version if it saves the sheet.
        const sheets = layoutHeight / (pdfLayoutWidth * (PAPER.height - 2 * PAPER.margin) / (PAPER.width - 2 * PAPER.margin));
        const spill = sheets - (pdfPages - 1);
        if (pdfPages > 1 && spill > 0 && spill <= 0.2) {
          const wider = Math.ceil(pdfLayoutWidth * Math.min(1.1, sheets / (pdfPages - 1) * 1.01));
          try {
            if (garbled(await reflow(wider))) throw new Error('The wider layout is not usable.');
            const retry = await print(wider, pdfPages > 2);
            const pages = retry?.data ? pageCount(retry.data) : undefined;
            if (pages < pdfPages) {
              printed = retry;
              numbered = pdfPages > 2;
              pdfPages = pages;
              pdfLayoutWidth = wider;
            }
          } catch {}
        }
        if (pdfPages === 1 && numbered) {
          // A single page needs no page number.
          const plain = await print(pdfLayoutWidth, false).catch(() => undefined);
          if (plain?.data && pageCount(plain.data) === 1) printed = plain;
        }
        pdfData = printed.data;
      } catch (error) {
        pdfError = String(error?.message || error).slice(0, 300);
      }
    }
    return {
      data: screenshot.data,
      pdfData,
      pdfError,
      pdfPages: pdfData ? pdfPages : undefined,
      pdfLayoutWidth: pdfData ? pdfLayoutWidth : undefined,
      endedAtSelection: ended ? {mode: endAtSelection, text: String(ended.text || '')} : undefined,
      title: tab.title || 'Full page',
      url: tab.url,
      width: clip.width,
      height: clip.height,
      dpr,
      scale: clip.scale,
      cleanup: smartCleanup ? cleanup : undefined,
      created: Date.now(),
    };
  } finally {
    if (attached) {
      if (mediaEmulated) await command('Emulation.setEmulatedMedia', {media: ''}, 3000).catch(() => {});
      if (widthEmulated) await command('Emulation.clearDeviceMetricsOverride', {}, 3000).catch(() => {});
      if (printPrepared) {
        await command('Runtime.evaluate', {
          expression: `(${pinFixedElements})(${JSON.stringify(`${hideToken}-print`)}, true)`,
          contextId: isolatedContext,
          timeout: 2000,
        }, 3000).catch(() => {});
      }
      if (selectionRead) {
        await command('Runtime.evaluate', {
          expression: selectionExpression(`${hideToken}-end`, 'restore'),
          contextId: isolatedContext,
          timeout: 2000,
        }, 3000).catch(() => {});
      }
      if (cleanupContext !== undefined) {
        await command('Runtime.evaluate', {
          expression: cleanupExpression(hideToken, {}, true),
          contextId: cleanupContext,
          timeout: 2000,
        }, 3000).catch(() => {});
      }
      if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
        await command('Runtime.evaluate', {expression: `scrollTo({left:${position.x},top:${position.y},behavior:'instant'})`}).catch(() => {});
      }
      await api.debugger.detach(target).catch(() => {});
    }
  }
}
