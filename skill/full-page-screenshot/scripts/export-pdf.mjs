#!/usr/bin/env node
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {jpegPagesToPdf, jpegToPdf, jpegSize, pageRows, planPages} from './pdf.mjs';
const args = process.argv.slice(2);
const continuous = args.includes('--continuous');
const [input, output, ...extra] = args.filter(arg => arg !== '--continuous');
if (!input || !output || extra.length || resolve(input) === resolve(output)) {
  console.error('Usage: node export-pdf.mjs [--continuous] INPUT.jpg OUTPUT.pdf (different paths)\n' +
    'Default: US Letter pages (8.5 x 11 in). --continuous: one tall page.');
  process.exitCode = 1;
} else {
  try {
    const jpeg = new Uint8Array(await readFile(input));
    const size = jpegSize(jpeg);
    // Pages share the single embedded JPEG, so pagination adds no image data.
    const slices = continuous ? [] : planPages(size.height, pageRows(size.width)).map(slice => ({jpeg, ...slice}));
    await writeFile(output, continuous ? jpegToPdf(jpeg) : jpegPagesToPdf(slices), {flag: 'wx'});
    const layout = continuous ? 'one-page PDF' : `${slices.length}-page Letter PDF`;
    console.log(`Saved ${layout}: ${output} (${size.width} × ${size.height} source pixels)`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
