import {findBreakRow} from './paginate.mjs';
import {jpegPagesToPdf, jpegToPdf, pageRows, planPages} from './pdf.mjs';
import {downloadCapture, loadSettings} from './settings.mjs';
import {deleteCapture, deleteExpiredCaptures, getCapture} from './store.mjs';

const $ = selector => document.querySelector(selector);
let shot;
let pngUrl;
const pdfBlobs = {};
let reductionNoted = false;
const urls = [];

async function download(blob, extension) {
  const url = URL.createObjectURL(blob);
  urls.push(url);
  await downloadCapture(chrome, url, shot, extension);
}

async function initialize() {
  await deleteExpiredCaptures();
  const params = new URLSearchParams(location.search);
  if (params.has('error')) throw new Error(params.get('error'));
  shot = await getCapture(params.get('id'));
  if (!shot?.blob) throw new Error('This capture is no longer available. Open the source page and capture it again.');
  pngUrl = URL.createObjectURL(shot.blob);
  urls.push(pngUrl);
  const image = $('#image');
  image.src = pngUrl;
  await image.decode();
  image.hidden = false;
  $('#title').textContent = shot.title;
  const dpr = Number(shot.dpr) || 1;
  const scale = Number(shot.scale) || 1;
  const dimensions = `${shot.width.toLocaleString()} × ${shot.height.toLocaleString()} CSS px @${dpr.toLocaleString()}×`;
  const output = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} image px`;
  const reduced = scale < 0.9999 ? ` · resolution reduced to ${(scale * 100).toFixed(1)}% to keep the full page accurate` : '';
  const megabytes = bytes => `${(bytes / 1048576).toLocaleString(undefined, {maximumFractionDigits: 1})} MB`;
  const sizes = ` · PNG ${megabytes(shot.blob.size)}${shot.pdf ? `, text PDF ${megabytes(shot.pdf.size)}` : ''}`;
  $('#meta').textContent = `${dimensions} · ${output}${reduced}${sizes} · ${new Date(shot.created).toLocaleString()}`;
  $('#status').textContent = 'Your capture is ready.';
  if (shot.endedAtSelection) {
    const {mode, text} = shot.endedAtSelection;
    $('#status').textContent += ` Ended ${mode === 'before' ? 'before' : 'after'} your selected text${text ? ` “${text}”` : ''}.`;
  }
  if (shot.cleanup) {
    const {ads = 0, floating = 0, footers = 0} = shot.cleanup;
    $('#status').textContent += ` Cleanup: ${ads} ad containers, ${floating} floating items, ${footers} site footers removed. Missing content? Recapture with cleanup off.`;
  }
  for (const id of ['#png', '#pdf', '#zoom', '#delete']) $(id).disabled = false;
}

$('#png').onclick = async () => {
  try {
    await download(shot.blob, 'png');
    $('#status').textContent = 'PNG download requested.';
  } catch (error) {
    $('#status').textContent = error.message;
  }
};

const pixelLimit = 40000000;

async function jpegFromCanvas(canvas, quality) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  canvas.width = canvas.height = 1;
  if (!blob) throw new Error('This image is too large to convert in Chrome. Download the PNG instead.');
  return new Uint8Array(await blob.arrayBuffer());
}

function context(canvas, options) {
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('Chrome could not allocate the PDF image. Download the PNG instead.');
  return ctx;
}

// One tall page holding the whole screenshot.
async function continuousPdf(image) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 30000 / image.naturalHeight, 16000 / image.naturalWidth, Math.sqrt(pixelLimit / (image.naturalWidth * image.naturalHeight)));
  canvas.width = Math.max(1, Math.floor(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.floor(image.naturalHeight * scale));
  const ctx = context(canvas);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixelRatio = (Number(shot.dpr) || 1) * (Number(shot.scale) || 1) * scale;
  const pdf = jpegToPdf(await jpegFromCanvas(canvas, 0.96), {unitScale: 0.75 / pixelRatio, title: shot.title});
  return {pdf, reduced: scale < 1};
}

// Letter pages cut from the screenshot. Breaks move up to a blank row when one is
// near the bottom of the page, so lines of text are not sliced in half.
async function pagedImagePdf(image) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const rows = pageRows(width);
  const probe = document.createElement('canvas');
  const probeScale = Math.min(1, 4096 / width);
  const plan = planPages(height, rows, (top, end) => {
    const band = Math.floor((end - top) * 0.2);
    probe.width = Math.max(2, Math.round(width * probeScale));
    probe.height = Math.max(1, Math.round(band * probeScale));
    const ctx = context(probe, {willReadFrequently: true});
    ctx.drawImage(image, 0, end - band, width, band, 0, 0, probe.width, probe.height);
    const row = findBreakRow(ctx.getImageData(0, 0, probe.width, probe.height).data, probe.width, probe.height);
    return row < 0 ? end : end - band + Math.round(row / probeScale);
  });
  probe.width = probe.height = 1;
  const scale = Math.min(1, Math.sqrt(pixelLimit / (width * rows)));
  const slices = [];
  for (const {top, rows: visible} of plan) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(visible * scale));
    const ctx = context(canvas);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, top, width, visible, 0, 0, canvas.width, canvas.height);
    slices.push({jpeg: await jpegFromCanvas(canvas, 0.9)});
  }
  const source = {url: shot.url, created: shot.created};
  return {pdf: jpegPagesToPdf(slices, {title: shot.title, source}), pages: slices.length, reduced: scale < 1};
}

$('#pdf').onclick = async () => {
  $('#pdf').disabled = true;
  $('#status').textContent = 'Preparing your PDF…';
  try {
    const {pdfFormat} = await loadSettings(chrome);
    // A text PDF only exists when it was the chosen format at capture time and
    // Chrome could print the page; otherwise fall back to Letter image pages.
    const format = pdfFormat === 'text' && !shot.pdf ? 'image' : pdfFormat;
    if (!pdfBlobs[format]) {
      if (format === 'text') {
        const pages = shot.pdfPages > 1 ? `${shot.pdfPages.toLocaleString()} numbered Letter pages` : 'Letter pages';
        const zoom = shot.pdfLayoutWidth && shot.pdfLayoutWidth !== shot.width
          ? `, laid out ${Math.round(shot.pdfLayoutWidth).toLocaleString()} px wide to fill the page` : '';
        pdfBlobs.text = {blob: shot.pdf, note: `${pages} with selectable text${zoom}, plus a source page`};
      } else {
        const image = $('#image');
        const built = format === 'continuous' ? await continuousPdf(image) : await pagedImagePdf(image);
        pdfBlobs[format] = {
          blob: new Blob([built.pdf], {type: 'application/pdf'}),
          note: format === 'continuous' ? 'one continuous screenshot page'
            : `${built.pages.toLocaleString()} ${built.pages === 1 ? 'Letter page' : 'numbered Letter pages'} of screenshot, plus a source page`,
        };
        if (built.reduced && !reductionNoted) {
          reductionNoted = true;
          $('#meta').textContent += ' · PDF resolution reduced for Chrome’s image limits; PNG remains original.';
        }
      }
    }
    await download(pdfBlobs[format].blob, 'pdf');
    const fallback = format === pdfFormat ? ''
      : ` A text PDF was not made for this capture${shot.pdfError ? ` (${shot.pdfError})` : ''}; recapture to try again.`;
    $('#status').textContent = `PDF download requested: ${pdfBlobs[format].note}.${fallback}`;
  } catch (error) {
    $('#status').textContent = error.message;
  } finally {
    $('#pdf').disabled = false;
  }
};

$('#delete').onclick = async () => {
  $('#delete').disabled = true;
  try {
    await deleteCapture(shot.id);
    $('#image').removeAttribute('src');
    $('#image').hidden = true;
    for (const id of ['#png', '#pdf', '#zoom']) $(id).disabled = true;
    $('#status').textContent = 'Capture deleted from this device.';
  } catch (error) {
    $('#status').textContent = error.message;
    $('#delete').disabled = false;
  }
};

$('#zoom').onclick = () => {
  const actual = $('#frame').classList.toggle('actual');
  $('#zoom').textContent = actual ? 'Fit to width' : 'View actual size';
};

window.addEventListener('pagehide', () => urls.forEach(url => URL.revokeObjectURL(url)));
initialize().catch(error => {
  $('#title').textContent = 'Capture needs another try';
  $('#status').textContent = error.message;
  $('#meta').textContent = 'Close DevTools or other browser automation on the source tab, then try again. Some protected pages do not allow capture.';
});
