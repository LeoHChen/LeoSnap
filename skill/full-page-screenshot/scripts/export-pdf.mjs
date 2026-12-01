#!/usr/bin/env node
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {jpegPagesToPdf, jpegToPdf, jpegSize, pageRows, planPages} from './pdf.mjs';
const args = process.argv.slice(2);
const continuous = args.includes('--continuous');
const urlAt = args.indexOf('--url');
const url = urlAt >= 0 ? args[urlAt + 1] : undefined;
const [input, output, ...extra] = args.filter((arg, index) => arg !== '--continuous' && index !== urlAt && (urlAt < 0 || index !== urlAt + 1));
if (!input || !output || extra.length || (urlAt >= 0 && !/^https?:\/\//.test(url || '')) || resolve(input) === resolve(output)) {
  console.error('Usage: node export-pdf.mjs [--continuous] [--url PAGE_URL] INPUT.jpg OUTPUT.pdf (different paths)\n' +
    'Default: numbered US Letter pages (8.5 x 11 in). --url adds a closing page naming the captured http(s) URL.\n' +
    '--continuous: one tall page, without page numbers or a source page.');
  process.exitCode = 1;
} else {
  try {
    const jpeg = new Uint8Array(await readFile(input));
    const size = jpegSize(jpeg);
    // Pages share the single embedded JPEG, so pagination adds no image data.
    const slices = continuous ? [] : planPages(size.height, pageRows(size.width)).map(slice => ({jpeg, ...slice}));
    const source = url ? {url, created: Date.now()} : undefined;
    await writeFile(output, continuous ? jpegToPdf(jpeg) : jpegPagesToPdf(slices, {source}), {flag: 'wx'});
    const layout = continuous ? 'one-page PDF' : `${slices.length}-page Letter PDF${source ? ' plus source page' : ''}`;
    console.log(`Saved ${layout}: ${output} (${size.width} × ${size.height} source pixels)`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
