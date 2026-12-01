# Changelog

## v0.6.1 — 2026-12-01

- Fix text PDFs in which blocks of the page were printed on top of the article. After zooming the layout to fill the sheet, the capture now checks whether text is drawn over other text that did not overlap in the window; if so it retries at a desktop width of 1,024 px and otherwise prints the window's own layout.
- Wait for the page to stop changing size after the layout width changes, so scripts that react to a resize after a short delay have run before printing.
- Pin fixed-position elements at the spot they occupy on screen. Previously an element inside a positioned container could jump to that container's edge. Elements parked outside the window, such as closed drawers, are left out of the PDF.
- Say plainly that LeoSnap is free and open source, and invite feature requests: in the store description, the README, the settings page, and the preview.
- Add the MIT licence (`LICENSE`), so the code may be reused and adapted, not only read.

## v0.6 — 2026-12-01

- Rename the extension to **LeoSnap** (formerly Full Page Capture). The store name is “LeoSnap: Full Page Screenshot & PDF”. Saved captures and preferences carry over, and release archives are now named `leosnap-vX.Y.zip`.
- Fix blank pages at the end of a text PDF when the capture ends at selected text. Containers that kept their height after the content below the selection was removed (minimum heights, heights set by script, stretched columns) now end with the content. The cut is also located again after the page is reflowed to the print width.
- New icon: a long page running through a capture frame, showing that the capture goes beyond what is on screen. Its sources are `docs/icon.svg` and a simplified `docs/icon-small.svg` for the 16 px size.
- Reorganise the README around features, capture options, PDF formats, and limits.

## v0.5 — 2026-11-30

- Number the pages of paginated PDFs when a capture runs to more than one page.
- End every paginated PDF with a separate page giving the captured URL, as a link, and the capture time.
- Fill the sheet in text PDFs: measure where the page's content sits and its text size, reflow the page at a width that fits, zoom back out when content would be pushed off the side, and zoom out slightly when only a sliver would spill onto a last page.
- End a capture at selected text: select a heading or passage before capturing and the PNG and PDFs stop after it, or before it, as chosen in the popup. The selection is restored afterwards.
- The skill's converter numbers pages and accepts `--url` for the source page.

## v0.4.1 — 2026-11-30

- Show the installed extension version beside the name in the popup, the preview, and Download settings.

## v0.4 — 2026-11-30

- Paginate PDFs to US Letter (8.5 × 11 in) instead of one tall page.
- Default to a text PDF made by Chrome's print engine during capture: selectable, searchable text and a much smaller file than an embedded screenshot. On-screen styles and layout width are kept, and fixed-position elements are pinned so they are not repeated on every sheet.
- Add a **PDF format** choice in Download settings: Letter pages with text, Letter pages cut from the screenshot, or the previous single continuous page.
- Cut screenshot pages at blank rows near the bottom of each page so lines of text are not sliced. Each page embeds only its own pixels.
- Fall back to screenshot pages, with the reason shown in the preview, when a text PDF is unavailable. A print failure never fails the capture.
- The skill's converter writes Letter pages by default and keeps the single page behind `--continuous`.

## v0.3 — 2026-09-08

- Default PNG and PDF downloads to `screenshots/` inside Chrome's configured Downloads directory (normally `~/Downloads/screenshots`).
- Add a Download settings page, linked from popup and preview, with a persistent subfolder, optional save dialog, and restore-defaults button ([#2](https://github.com/LeoHChen/LeoSnap/issues/2)).
- Read current preferences for every download and automatically uniquify conflicting filenames.
- Validate paths and report storage/download errors. Add `storage` permission for local preferences.
- Verify defaults, custom paths, both formats, persistence, errors, and the actual settings/preview UI in Chrome with storage/download APIs stubbed.

## v0.2 — 2026-09-08

- Add optional **Clean page: ads, floating items & footer** capture cleanup ([#1](https://github.com/LeoHChen/LeoSnap/issues/1)).
- Detect common ad slots/frames, small fixed or sticky controls/images, and site-wide footers; preserve article/section footers and inline content.
- Collapse ads and site footers before measuring screenshot dimensions. Show removal counts in the preview for PNG and PDF captures.
- Apply cleanup in an isolated JavaScript world and restore original styles after success or failure, preserving unrelated style changes made by the page.
- Add real Chrome screenshot pixel tests and cleanup failure/opt-out regression tests.

Installation: unzip `full-page-capture-v0.2.zip`, open `chrome://extensions`, enable Developer mode, and load the extracted folder. To update an existing unpacked installation, replace its files with the new ZIP contents and click Reload. Enable the new cleanup checkbox in the popup before capturing.

Verification: 16 Node tests pass. The Chrome fixture removes 2 ads, 3 floating items, and 1 site footer; height drops from 1,765 to 1,301 pixels. Screenshot pixel checks preserve the article footer and inline image. Styles and scroll position are restored after success and simulated screenshot failure. An installed-extension test on real articles remains a manual check.

## v0.1 — 2026-09-08

- Prevent silent corruption above Chrome's 16,384-device-pixel compositor limit with DPR-aware capture scaling.
- Report CSS size, device pixel ratio, output size, and resolution reduction in the preview.
- Keep the source tab active during capture and bound DevTools Protocol operations with watchdogs.
- Load native lazy images eagerly and enable scroll preloading by default.
- Optionally hide bottom-fixed overlays during capture and restore them during cleanup.
- Validate unsupported pages in the popup before opening an error tab.
- Speed up base64 decoding with `Uint8Array.fromBase64` and a loop fallback.
- Correct PDF physical sizing for DPR, add Unicode title metadata, and keep PDF implementations in sync.
- Add dated, host-aware filenames, capture deletion, startup cleanup, a keyboard shortcut, package metadata, and release hygiene.
