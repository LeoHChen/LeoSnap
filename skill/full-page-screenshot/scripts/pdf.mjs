const encode = text => new TextEncoder().encode(text);

export function jpegSize(bytes) {
  if (bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Expected a JPEG image.');
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset++] !== 255) throw new Error('Invalid JPEG marker.');
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 217 || marker === 218) break;
    if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
    const length = bytes[offset] * 256 + bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) throw new Error('Truncated JPEG image.');
    if ([192,193,194].includes(marker)) {
      const height = bytes[offset+3] * 256 + bytes[offset+4], width = bytes[offset+5] * 256 + bytes[offset+6];
      const components = bytes[offset+7];
      if (!width || !height || bytes[offset+2] !== 8 || ![1,3].includes(components)) throw new Error('Use an 8-bit RGB or grayscale JPEG.');
      return {width, height, components};
    }
    offset += length;
  }
  throw new Error('JPEG dimensions could not be read.');
}

function pdfTextHex(value) {
  let hex = 'FEFF';
  for (let index = 0; index < value.length; index++) {
    hex += value.charCodeAt(index).toString(16).padStart(4, '0').toUpperCase();
  }
  return hex;
}

export const LETTER = Object.freeze({width: 612, height: 792, margin: 36});

const number = value => +value.toFixed(4);

const FONTS = [
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
];
const pdfString = value => `(${value.replace(/[\\()]/g, '\\$&')})`;
const asciiUrl = url => [...String(url)].map(character => /^[\x21-\x7e]$/.test(character) ? character : encodeURIComponent(character)).join('');

function localTime(created) {
  const date = new Date(created);
  if (created == null || !Number.isFinite(date.getTime())) return '';
  const two = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

// "3 / 12" centred in the bottom margin. Helvetica digits are 0.556 em wide,
// spaces and the slash 0.278 em.
function pageNumber(index, total, page) {
  const label = `${index + 1} / ${total}`;
  const size = 8;
  const width = [...label].reduce((sum, character) => sum + (/\d/.test(character) ? 0.556 : 0.278), 0) * size;
  return `BT\n/F1 ${size} Tf\n0.4 g\n${number((page.width - width) / 2)} ${number(page.margin / 2 - 3)} Td\n${pdfString(label)} Tj\nET\n`;
}

// A closing page naming where the capture came from, with the URL as a link.
function sourcePage({url, created}, page = LETTER) {
  const link = asciiUrl(url);
  const left = 72;
  const perLine = Math.floor((page.width - 2 * left) / 6); // Courier at 10pt is 6pt per character
  let lines = link.match(new RegExp(`.{1,${perLine}}`, 'g')) || [''];
  if (lines.length > 30) lines = [...lines.slice(0, 29), '...'];
  const top = page.height - 108;
  const when = localTime(created);
  let content = `BT\n/F1 10 Tf\n0.4 g\n${left} ${top} Td\n(Captured from) Tj\nET\nBT\n/F2 10 Tf\n0.1 0.25 0.6 rg\n14 TL\n${left} ${top - 22} Td\n`;
  for (const line of lines) content += `${pdfString(line)} Tj\nT*\n`;
  const bottom = top - 22 - 14 * (lines.length - 1);
  content += `ET\nBT\n/F1 10 Tf\n0.4 g\n${left} ${bottom - 30} Td\n${pdfString(`${when ? `Captured ${when} with` : 'Captured with'} Full Page Capture`)} Tj\nET\n`;
  return {
    width: page.width,
    height: page.height,
    content,
    annotation: `<< /Type /Annot /Subtype /Link /Rect [${left - 2} ${bottom - 4} ${page.width - left + 2} ${top - 10}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(link)} >> >>`,
  };
}

// Binary-safe, dependency-free PDF writer. Embeds JPEG bytes without resampling.
// Each page draws at most one image; several pages may share the same image object.
function writePdf(images, pages, title) {
  const parts = [encode('%PDF-1.4\n'), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  const offsets = [0];
  let length = parts.reduce((sum, part) => sum + part.length, 0);
  const add = bytes => {
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, body, stream) => {
    offsets[id] = length;
    add(encode(`${id} 0 obj\n${body}`));
    if (stream) {
      add(encode('\nstream\n'));
      add(stream);
      add(encode('\nendstream'));
    }
    add(encode('\nendobj\n'));
  };
  const fonts = pages.some(page => page.image === undefined || page.content.includes('/F1')) ? FONTS : [];
  const pageId = index => 3 + index;
  const imageId = index => 3 + pages.length + index;
  const contentId = index => 3 + pages.length + images.length + index;
  const fontId = index => 3 + 2 * pages.length + images.length + index;
  const infoId = 3 + 2 * pages.length + images.length + fonts.length;
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach((page, index) => {
    const resources = [
      page.image === undefined ? '' : `/XObject << /Im0 ${imageId(page.image)} 0 R >>`,
      fonts.length ? `/Font << ${fonts.map((_, font) => `/F${font + 1} ${fontId(font)} 0 R`).join(' ')} >>` : '',
    ].filter(Boolean).join(' ');
    object(pageId(index), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << ${resources} >> /Contents ${contentId(index)} 0 R${page.annotation ? ` /Annots [${page.annotation}]` : ''} >>`);
  });
  images.forEach(({bytes, width, height, components}, index) => object(imageId(index), `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${components === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>`, bytes));
  pages.forEach((page, index) => {
    const content = encode(page.content);
    object(contentId(index), `<< /Length ${content.length} >>`, content);
  });
  fonts.forEach((font, index) => object(fontId(index), font));
  object(infoId, `<< /Title <${pdfTextHex(String(title))}> /Producer <${pdfTextHex('Full Page Capture')}> >>`);
  const xref = length;
  add(encode(`xref\n0 ${infoId + 1}\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${infoId + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const pdf = new Uint8Array(length);
  let cursor = 0;
  for (const part of parts) {
    pdf.set(part, cursor);
    cursor += part.length;
  }
  return pdf;
}

// One continuous page sized to the image.
export function jpegToPdf(jpeg, {unitScale = 0.75, title = 'Full Page Capture'} = {}) {
  const size = jpegSize(jpeg);
  const requestedScale = Number.isFinite(unitScale) && unitScale > 0 ? unitScale : 0.75;
  const scale = Math.min(requestedScale, 14000 / size.width, 14000 / size.height);
  const w = number(size.width * scale);
  const h = number(size.height * scale);
  return writePdf([{bytes: jpeg, ...size}], [{width: w, height: h, image: 0, content: `q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`}], title);
}

// Image rows that fit on one page when the image is scaled to the printable width.
export function pageRows(imageWidth, page = LETTER) {
  return Math.max(1, Math.floor(imageWidth * (page.height - 2 * page.margin) / (page.width - 2 * page.margin)));
}

// Splits `height` image rows into pages of at most `rows`. `adjust(top, end)` may
// move a break earlier (for example to a blank row) but never past `end`.
export function planPages(height, rows, adjust) {
  if (!(height > 0 && rows > 0)) throw new Error('Invalid page dimensions.');
  const slices = [];
  for (let top = 0; top < height;) {
    let end = Math.min(height, top + rows);
    if (end < height && adjust) {
      const chosen = Math.floor(adjust(top, end));
      if (chosen > top + rows / 2 && chosen < end) end = chosen;
    }
    slices.push({top, rows: end - top});
    top = end;
  }
  return slices;
}

// Paginated PDF. Each slice becomes one page showing `rows` image rows starting at
// `top`, scaled to the printable width. Slices that pass the same JPEG share one
// embedded image; slices with their own JPEG embed only that page's pixels.
// Two or more pages are numbered. `source` ({url, created}) adds a closing page
// that names the captured URL.
export function jpegPagesToPdf(slices, {title = 'Full Page Capture', page = LETTER, source} = {}) {
  if (!slices?.length) throw new Error('There is nothing to paginate.');
  const boxWidth = page.width - 2 * page.margin;
  const boxHeight = page.height - 2 * page.margin;
  const images = [];
  const known = new Map();
  const pages = slices.map(({jpeg, top = 0, rows}, index) => {
    if (!known.has(jpeg)) {
      known.set(jpeg, images.length);
      images.push({bytes: jpeg, ...jpegSize(jpeg)});
    }
    const image = images[known.get(jpeg)];
    const visible = Math.min(rows ?? image.height, image.height - top);
    if (!(top >= 0 && visible > 0)) throw new Error('Invalid page slice.');
    const scale = Math.min(boxWidth / image.width, boxHeight / visible);
    const w = number(image.width * scale);
    const h = number(image.height * scale);
    const x = number((page.width - w) / 2);
    const shown = number(visible * scale);
    const clipBottom = number(page.height - page.margin - shown);
    const imageBottom = number(page.height - page.margin + top * scale - h);
    return {
      width: page.width,
      height: page.height,
      image: known.get(jpeg),
      content: `q\n${x} ${clipBottom} ${w} ${shown} re W n\n${w} 0 0 ${h} ${x} ${imageBottom} cm\n/Im0 Do\nQ\n${slices.length > 1 ? pageNumber(index, slices.length, page) : ''}`,
    };
  });
  if (source?.url) pages.push(sourcePage(source, page));
  return writePdf(images, pages, title);
}

const latin1 = bytes => {
  let text = '';
  for (let start = 0; start < bytes.length; start += 8192) text += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return text;
};

// Reads the catalog and page-tree root of a PDF with a classic cross-reference
// table, such as the ones Chrome prints. Throws on anything else.
function readPageTree(pdf) {
  const text = (start, end) => latin1(pdf.subarray(Math.max(0, start), Math.min(pdf.length, end)));
  const tail = text(pdf.length - 2048, pdf.length);
  const xrefAt = Number(tail.match(/startxref\s+(\d+)\s+%%EOF\s*$/)?.[1]);
  const trailerAt = xrefAt + text(xrefAt, pdf.length).indexOf('trailer');
  const table = text(xrefAt, trailerAt);
  if (!(xrefAt > 0) || trailerAt < xrefAt || !table.startsWith('xref')) throw new Error('Unsupported PDF structure.');
  const offsets = new Map();
  let next = 0;
  for (const line of table.split(/[\r\n]+/).slice(1)) {
    const section = line.match(/^(\d+) (\d+)\s*$/);
    const entry = line.match(/^(\d{10}) (\d{5}) ([nf])\s*$/);
    if (section) next = Number(section[1]);
    else if (entry) {
      if (entry[3] === 'n') offsets.set(next, Number(entry[1]));
      next++;
    }
  }
  const trailer = text(trailerAt, pdf.length);
  const size = Number(trailer.match(/\/Size\s+(\d+)/)?.[1]);
  const root = Number(trailer.match(/\/Root\s+(\d+)\s+0\s+R/)?.[1]);
  const info = Number(trailer.match(/\/Info\s+(\d+)\s+0\s+R/)?.[1]);
  const body = id => {
    const at = offsets.get(id);
    const chunk = at === undefined ? '' : text(at, at + 65536);
    const head = chunk.match(/^(\d+) 0 obj\s*/);
    const end = chunk.indexOf('endobj');
    if (!head || Number(head[1]) !== id || end < 0 || chunk.slice(0, end).includes('stream')) throw new Error('Unsupported PDF structure.');
    return chunk.slice(head[0].length, end).trim();
  };
  if (!(size > 0 && root > 0)) throw new Error('Unsupported PDF structure.');
  const catalog = body(root);
  const pagesId = Number(catalog.match(/\/Pages\s+(\d+)\s+0\s+R/)?.[1]);
  const tree = body(pagesId);
  const count = Number(tree.match(/\/Count\s+(\d+)/)?.[1]);
  if (!/\/Type\s*\/Pages\b/.test(tree) || /\/Parent\b/.test(tree) || !tree.startsWith('<<') || !(count > 0)) throw new Error('Unsupported PDF structure.');
  return {xrefAt, size, root, info, catalog, pagesId, tree, count};
}

export function pdfPageCount(pdf) {
  return readPageTree(pdf).count;
}

// Adds the source page to a PDF printed by Chrome, as an incremental update:
// the original bytes are kept and a new page-tree root holds the old one plus
// the extra page. Throws when the PDF is not laid out as expected.
export function appendSourcePage(pdf, source, page = LETTER) {
  const {xrefAt, size, root, info, catalog, pagesId, tree, count} = readPageTree(pdf);
  const added = sourcePage(source, page);
  const [newRoot, pageId, contentId, helvetica, courier] = [0, 1, 2, 3, 4].map(index => size + index);
  const bodies = new Map([
    [root, catalog.replace(/\/Pages\s+\d+\s+0\s+R/, `/Pages ${newRoot} 0 R`)],
    [pagesId, tree.replace(/^<</, `<< /Parent ${newRoot} 0 R `)],
    [newRoot, `<< /Type /Pages /Kids [${pagesId} 0 R ${pageId} 0 R] /Count ${count + 1} >>`],
    [pageId, `<< /Type /Page /Parent ${newRoot} 0 R /MediaBox [0 0 ${added.width} ${added.height}] /Resources << /Font << /F1 ${helvetica} 0 R /F2 ${courier} 0 R >> >> /Contents ${contentId} 0 R /Annots [${added.annotation}] >>`],
    [contentId, `<< /Length ${added.content.length} >>\nstream\n${added.content}\nendstream`],
    [helvetica, FONTS[0]],
    [courier, FONTS[1]],
  ]);
  let update = '\n';
  let table = '';
  for (const id of [...bodies.keys()].sort((first, second) => first - second)) {
    table += `${id} 1\n${String(pdf.length + update.length).padStart(10, '0')} 00000 n \n`;
    update += `${id} 0 obj\n${bodies.get(id)}\nendobj\n`;
  }
  const startxref = pdf.length + update.length;
  update += `xref\n${table}trailer\n<< /Size ${size + 5} /Root ${root} 0 R ${info > 0 ? `/Info ${info} 0 R ` : ''}/Prev ${xrefAt} >>\nstartxref\n${startxref}\n%%EOF\n`;
  const result = new Uint8Array(pdf.length + update.length);
  result.set(pdf);
  result.set(encode(update), pdf.length);
  return result;
}

export function safeFilename(title) {
  const cleaned = String(title).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  let name = '';
  for (const character of cleaned) {
    if (encode(name + character).length > 180) break;
    name += character;
  }
  name = name.replace(/[. ]+$/g, '') || 'full-page';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = `capture-${name}`;
  return name;
}

export function captureFilename(title, url, created) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {}
  const date = new Date(created);
  const timestamp = Number.isFinite(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}-${String(date.getMinutes()).padStart(2, '0')}`
    : '';
  let safeTitle = safeFilename(title);
  const compose = () => [host, safeTitle, timestamp].filter(Boolean).join(' — ');
  while (safeTitle && encode(compose()).length > 180) safeTitle = [...safeTitle].slice(0, -1).join('');
  return safeFilename(compose());
}
