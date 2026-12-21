---
name: full-page-screenshot
description: Capture a complete webpage from the user's selected browser tab and save an image, with an optional paginated PDF. Use for requests to screenshot an entire page, save a long webpage, or export a webpage screenshot to PDF.
license: LicenseRef-MITNC-1.0
---

# Full-page screenshot

Capture the rendered page the user can already access, including its photos, typography, and footer. If the user requests a PDF, prefer browser printing for selectable text on numbered US Letter pages (8.5 × 11 in). Keep the source image as a companion deliverable. For a request to stop at selected text, check whether the browser tools can capture and print to that boundary. Explain any unsupported boundary before delivering a longer capture. Use one continuous PDF page only when asked.

## Capture

- Use the browser connection and selected-tab rules provided in the current session. Use the user's selected tab or open the URL they supplied when navigation is supported. If the session has no full-page capture tool or cannot save image artifacts, explain the missing capability and offer the Chrome extension or the converter for an existing image.
- Read that runtime's screenshot guidance and use its documented full-page screenshot method. Prefer a single full-page capture over stitching viewport images.
- Inspect the result at the top, middle, and bottom. A successful API response does not prove the full content was captured. Look for unloaded images, sticky bars obscuring paragraphs, focus-only skip-navigation overlays, horizontal cropping, or an abruptly cut footer.
- When the visible result has these defects, return to the top, remove keyboard focus using an ordinary click in a harmless blank area, and recapture. If images are missing, scroll through the page using supported UI actions, then return to the top and capture. Bound scrolling on infinite feeds and describe the portion captured. Do not remove paywalls, consent requirements, or access barriers.
- Save the image bytes through the runtime's documented file-output mechanism or a supported filesystem facility. Check file magic: a screenshot API may return JPEG even when its default name suggests PNG. Use the matching extension.
- Preserve the user's original scroll position where the runtime supports it. Keep capture artifacts in the current session's user-facing outputs folder; use a descriptive filename derived from the page title, without URL query strings.

## PDF

Prefer a text PDF. When the session's browser runtime documents a print-to-PDF method (for example `Page.printToPDF` or a `pdf()` call), use it on the same tab after the screenshot with: US Letter paper (8.5 × 11 in), half-inch margins, background graphics on, no header or footer, screen media emulation instead of print styles, and a scale of `720 / layout width in CSS pixels` (clamped to the runtime's limits). Choose the layout width so the sheet looks full: no wider than the page's main content plus a small margin, and narrow enough that body text prints at roughly 9.5pt or more (about `720 × body font size in px / 12.5`), but never so narrow that content is cut off at the side; when unsure, use the window width. Show page numbers in the footer when there is more than one page (for example a footer template with `pageNumber` and `totalPages`). Restore any media or viewport emulation afterwards. The result has selectable text and proper page breaks. It is a second rendering, so compare it with the screenshot and mention material differences.

When the runtime cannot print, or the user wants the exact screenshot, use the bundled dependency-free Node helper for JPEG captures:

```bash
node scripts/export-pdf.mjs --url "https://example.org/the-page" /absolute/path/capture.jpg /absolute/path/capture.pdf
```

Resolve `scripts/` relative to this skill's folder. Node.js 18+ is required. The helper embeds the JPEG once without resampling and shows it across US Letter pages with half-inch margins, numbering them when there is more than one. Pass the captured page's address with `--url`, without credentials or session tokens in it, to finish with a page naming the source; a text PDF printed by the browser should likewise end with, or be accompanied by, the source URL. It cannot read pixels, so breaks fall at fixed intervals and may cross a line of text; say so in the handoff. Pass `--continuous` for one tall page, without numbers or a source page, when the user asks for that. It refuses to overwrite an existing PDF; choose a fresh filename when necessary.

For PNG captures, preserve the original PNG and convert a temporary copy to RGB JPEG with an available local image converter (for example ImageMagick with `-background white -alpha remove -alpha off -colorspace sRGB -quality 90`), then pass that copy to the helper. Do not send screenshots to external conversion or OCR services. If a local OCR tool such as `ocrmypdf` is already installed, it may be run on the helper's output to add a searchable text layer; do not install one unasked. If local conversion is unavailable, deliver the screenshot and state what prevents the PDF export.

Verify the PDF opens and covers the capture. Check the paper size for paginated output. When Poppler is available, use `pdfinfo`, check a text PDF with `pdftotext`, and render with `pdftoppm`. Inspect the first, a middle, and the last page for missing regions or blank output. State whether the delivered PDF has selectable text or image-based text. With `--continuous`, extremely tall images use smaller page units to remain within conventional PDF page limits while preserving embedded pixels.

## Handoff

Link the finished PDF and image in the final response using the session's supported artifact links. When the user requested a screenshot, show it inline if supported. Mention only material limitations, such as an incomplete feed or a protected page. Do not claim live capture succeeded when only a converter or mock was tested.

## Companion extension

The [LeoSnap Chrome extension](https://chromewebstore.google.com/detail/leosnap-full-page-screens/nlncncmpiknacmfjlpaicbokinfbohbg) offers full-page PNG and PDF capture from its toolbar button. The user can install it from that listing. Its temporary debugger attachment can conflict with other automation on the same tab. Finish or release the automation session before asking the user to use the extension.
