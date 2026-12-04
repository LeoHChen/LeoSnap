# Verification

Checked on November 30, 2026.

## Completed for v0.6.1

- A reported PDF of a cn.wsj.com article had the site's “popular articles” block printed over the last part of the article. The live page could not be loaded for testing (the site shows a verification challenge to automated browsers), so the cause was reasoned from the PDF and an older capture of the same site: at the zoomed width the block is moved to the end of the article without room being made for it. The fix was verified on a fixture that does the same thing, not on the site itself.
- A third browser fixture moves a rail to the end of the article in narrow windows and relies on a script to reserve room. With a script that reacts 400 ms after a resize, the zoomed layout (658 px) is kept and nothing overlaps. With no script, the overlap is detected (268 overlapping cells against 0 in the window) and the print falls back to the 800 px window layout. In both cases a fixed badge inside a positioned container keeps its on-screen place while printing, an off-screen drawer is left out, and inline styles, fixed positions, and window width are restored.
- Wikipedia, MDN, and a fixed-width essay were captured again: overlap counts stay at or below their window values, and the chosen widths (922, 922, 600 px) are unchanged.
- 34 Node tests and the full Chrome integration test pass.

## Completed for v0.6

- The Chrome integration test has a second fixture whose containers keep their height when content is removed: a minimum height on the page shell and body, a column with its own minimum height stretched beside the article, and a block sized by script with absolutely positioned children. Before the fix, ending a capture at its “Comments” heading printed 6 pages; it now prints 1, ending before or after the heading as chosen, with the kept text present and the text below absent. Inline styles, document height, window width, and the selection are identical before and after.
- Live captures ending at a heading on Wikipedia and MDN still produce the same page counts as in v0.5. The site where blank pages were first seen was not available to test against, so that page is a manual check.
- The extension is renamed LeoSnap in the manifest, the popup, preview and settings pages, and the PDFs it writes; the capture store keeps its existing name so saved captures and preferences carry over. The Chrome test checks the name on all three pages.
- 33 Node tests and the full Chrome integration test pass.

## Completed for v0.5

- 33 Node tests pass. New ones cover page-number placement, the source page (line wrapping, escaping, link annotation, capture time), appending it to an existing PDF as an incremental update with valid cross-reference entries, reading the page count, the layout-width rules, the reflow, zoom-out, and nearly-empty-last-page paths, capture bounds with an early end, and the order and restoration of selection handling.
- `npm run test:browser` prints the fixture with numbered footers while the page is reflowed to the fitted width (658 px in an 800 px window), confirms the window width is back afterwards, appends the source page to Chrome's own PDF and reads the page count back, and checks the screenshot-page PDF for numbers, the link, and one image per page.
- The same test selects the article footer and captures with the end after and before it: the screenshot height matches the block's edge, content below is absent while printing, the highlight is cleared for the screenshot, and the selection and exact inline styles are restored. With nothing selected the whole page is captured.
- Live pages in a 1,440 px window at 2× were run through the same code and the PDFs rendered and inspected: Wikipedia and MDN articles laid out at 922 px, a fixed-width essay at 600 px after the overflow check, and a short page brought from two sheets to one. Poppler and macOS PDFKit both open the PDFs with the appended source page, extract its text, and report its link.
- On Wikipedia, selecting the “Technical details” heading ended the PNG and the text PDF immediately before it, or immediately after it, according to the popup choice.

Manual checks: as before, the harness reaches Chrome through a DevTools Protocol shim, not `chrome.debugger`. Load v0.5 unpacked, select a heading on an article, capture, and confirm the capture ends there, pages are numbered, the last page links to the URL, and the tab returns to its normal width. The fit is heuristic: sites that switch layout by script, or whose main content is a wide table or dashboard, may come out smaller or reflowed differently than expected; the screenshot formats are unaffected.

## Completed for v0.4

- 27 Node tests pass. New ones cover multi-page PDF structure and cross-reference offsets, Letter page boxes, shared and per-page images, page planning without lost rows, blank-row break detection, the print command order and parameters, restoration after print failures, and the PDF format setting.
- `npm run test:browser` runs the real `capturePage()` with the text PDF enabled in headless Chrome. While printing, no element is `position: fixed`, screen media is active, and cleanup is still applied. The result is a 2-page PDF with 612 × 792 pt page boxes. Exact inline styles, fixed positioning, and scroll position are restored after success and after an injected `Page.printToPDF` failure, which leaves the screenshot intact and records the reason.
- The real preview downloads the capture's text PDF byte-for-byte by default, Letter screenshot pages when that format is saved, and one continuous page when that is saved. A capture without a text PDF falls back to screenshot pages and shows why. The settings page loads, persists, and resets the PDF format.
- A live article (en.wikipedia.org/wiki/PDF, 1,440 CSS px wide at 2×) ran through the same capture and preview code: 12-page text PDF at 1.5 MB with text extractable by `pdftotext`; 11-page screenshot PDF at 4.1 MB; continuous PDF at 5.3 MB. Rendered pages were inspected: the text PDF keeps the desktop layout, and screenshot page breaks fall between lines.
- `Page.printToPDF` with screen media emulation was confirmed in a regular, non-headless Chrome 158 window with a temporary profile through the DevTools Protocol.
- `export-pdf.mjs` converted the 1,125 × 16,384 px article capture to 11 Letter pages and, with `--continuous`, to one page; Poppler opened both.

Manual checks: the harness reaches Chrome through a DevTools Protocol shim, not `chrome.debugger`, so load v0.4 unpacked, capture an article, and confirm the preview reports a text PDF and that the download opens as Letter pages with selectable text. The text PDF is Chrome's print rendering: pages with heavy scripting, full-viewport sections, or content in fixed containers can look different from the screenshot; use a screenshot format for those.

## Completed for v0.3

- 20 Node tests pass: existing capture/PDF tests plus download defaults for both formats, current saved preferences, nested and Unicode folders, Downloads root, reset, invalid paths, storage errors, invalid persisted settings, and download failures.
- The real settings page runs in the Chrome harness. Defaults load, a custom folder and save-dialog choice survive reload, invalid paths fail without changing stored preferences, simulated write failures surface inline, and restore-defaults persists the original values.
- The actual preview PNG button requests `screenshots/<name>.png` with `saveAs: false` and `conflictAction: uniquify`. Changing preferences while the preview is open makes its PDF button request the new folder with `saveAs: true`.
- Existing cleanup screenshot pixel and restoration checks still pass.
- UI tests stub `chrome.storage.local` using test-origin localStorage and record `chrome.downloads.download` calls. They do not verify native extension storage or write any downloads to the user's disk. Load the extension unpacked to confirm Chrome saves files into its configured Downloads subfolder and shows the native dialog when requested.

## Completed for v0.2

- 16 Node tests passed, including opt-out, cleanup before dimension measurement, isolated-world restoration after successful/failed screenshot, and partial cleanup failure.
- `npm run test:browser` executes the real `capturePage()` through a Chrome DevTools Protocol shim in a fresh headless Chrome profile against a local fixture. It does not install an extension or touch the user's browsing profile.
- The baseline screenshot is 1,765 px high; cleanup reduces it to 1,301 px. The cleanup counts are 2 ad containers, 3 floating items (sticky toolbar, fixed toolbar, fixed image), and 1 global footer.
- Screenshot pixel checks confirm the red ad, blue global footer, yellow floating toolbar, and magenta floating image are absent. The green article footer and purple inline image retain exactly the same colored pixel counts.
- Exact inline style attributes, `!important` priorities, page height, and scroll position are restored after success and an injected screenshot failure. Consent UI and a large fixed background panel remain visible during cleanup.
- The new popup option is off by default and adds no permissions. Both download formats consume the same cleaned PNG.

Manual checks: load v0.2 unpacked and try cleanup on/off on real articles. Detection is heuristic and does not inspect shadow DOM or iframe contents. An installed-extension click-through is not covered by the CDP shim.

## Completed for v0.1

- Node tests cover binary PDF offsets and embedded image bytes; one-page dimensions; DPR-aware PDF sizing; Unicode metadata; PDF size limits; invalid images and oversized bounds; the 16,384-device-pixel capture scale; dated host filenames; fast base64 decoding; source-tab activation; scroll restoration and detach on success; cleanup after screenshot failure; no detach after failed attachment; rejection of restricted schemes; navigation interruption; preload failure cleanup; and byte equality between the extension and skill PDF writers.
- Manifest `0.1.0` parses, all referenced extension files exist, JavaScript syntax checks pass, and the release ZIP contains `manifest.json` at its root with no `.DS_Store` files.
- The critical tall-page corruption path is prevented by setting `clip.scale` from the captured page dimensions and actual device pixel ratio. No output dimension can exceed Chrome's 16,384-device-pixel compositor boundary.
- Capture commands have extension-context watchdogs, the selected tab is reactivated immediately before the screenshot when needed, and cleanup still restores page state and detaches the debugger.
- Native lazy images are eagerly requested, optional scrolling is enabled by default, and bottom-fixed overlays can be temporarily hidden and restored.
- The preview reports CSS dimensions, DPR, output pixels, and scaling; PDF physical dimensions account for DPR; PDF metadata includes the page title; stale captures are swept on startup and preview; and the current capture can be deleted immediately.
- The skill passed the bundled skill-creator validator, both in the package and at its installed location.
- The skill converter exported the previous 1,081 × 7,732 pixel WSJ capture. Poppler opened it, reported one PDF page, and rendered it successfully for visual review.
- The extension popup and preview were opened and visually reviewed in the user's Chrome instance through a localhost test harness.
- The preview loaded the full-size PNG fixture from IndexedDB. Its PNG action produced an image/png payload, and its PDF action produced an application/pdf payload with a valid PDF header. Actual-size/fit preview controls were checked.
- Extension JavaScript syntax, manifest JSON, referenced files, and ZIP integrity were checked.

## Earlier end-to-end checks

The original review exercised the extension's capture, preview, PNG, and PDF code against Chrome 152 through a DevTools Protocol shim and analysed output pixels with ImageMagick. That review demonstrated the 16,384-device-pixel compositor defect and independently verified the scaling approach used in v0.1. The Chrome UI harness substitutes the downloads API, and automated orchestration tests substitute Chrome's debugger API. These checks do not establish that this packaged release has been installed successfully in the user's Chrome profile.

## First installed-extension check

1. Unzip the release and load its folder unpacked, then open a normal long article with DevTools closed and other browser automation stopped.
2. Scroll partway down, invoke LeoSnap, and confirm the capture preview opens with the article beginning and footer present. Check that the source tab returns to the original scroll position.
3. Download PNG and PDF. Confirm both files open, the default PDF has selectable text, and neither output is missing the bottom of the article.
4. Try the image-preloading option on a page with lazy-loaded photographs. Confirm the debugging banner disappears afterward.
5. If capture is blocked by Chrome, policy, or another attached debugger, confirm an explanation appears and the source page remains usable.

The [official Chrome Web Store listing](https://chromewebstore.google.com/detail/leosnap-full-page-screens/nlncncmpiknacmfjlpaicbokinfbohbg) also provides an install path for this smoke test.
