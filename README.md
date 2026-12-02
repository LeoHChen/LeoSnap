# LeoSnap

<img src="extension/icons/128.png" alt="LeoSnap icon" width="96" align="right">

LeoSnap (formerly Full Page Capture) is a Chrome extension that captures an entire webpage, not just the part on screen, as a PNG image or a paginated PDF with real text. Everything happens on your device: no account, server, analytics, remote libraries, or build step. The repository also includes a Codex skill for the same job.

Website: **[www.leochen.net/LeoSnap](https://www.leochen.net/LeoSnap/)**, with a sample PDF you can open and a comparison with other capture tools.

Current version: **0.6.1**. See the [changelog](CHANGELOG.md) for what each version added.

LeoSnap is free and completely open source: all of its code is in this repository, under the [MIT licence](LICENSE). **Feature requests are welcome.** If there is something you would like it to do, or a page that did not capture well, [open an issue](https://github.com/LeoHChen/LeoSnap/issues).

## Features

- **Full-page PNG.** One image of the whole page, kept accurate on very long pages and high-density displays.
- **PDF with real text.** US Letter pages (8.5 × 11 in) laid out by Chrome's own print engine, so text is selectable and searchable and the file is typically a fraction of the screenshot's size.
- **Page numbers and a source page.** Multi-page PDFs are numbered, and every paginated PDF ends with a page giving the captured URL as a link and the capture time.
- **Pages that fill the sheet.** The text PDF is zoomed to the page's content instead of printing a wide window as small text between empty margins.
- **End the capture where you choose.** Select a heading or some text first, and the capture stops there.
- **Optional cleanup.** Remove ads, floating toolbars, and the site footer; hide bottom-fixed overlays; scroll first so lazy images load.
- **Your choice of PDF format and download folder**, remembered on your device.

## Install

Download `leosnap-vX.Y.zip` from the [latest release](https://github.com/LeoHChen/LeoSnap/releases/latest) and unzip it, or clone this repository and use its `extension` folder.

1. Keep the folder somewhere permanent (moving it later breaks the unpacked install).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin **LeoSnap** from Chrome's Extensions menu.

To update, replace the folder's files with the new ZIP contents and click **Reload** on `chrome://extensions`. The installed version is shown beside the name in the popup, the preview, and Download settings.

## Capture a page

Open an ordinary webpage, click the extension (or press `Alt+Shift+P`; change it at `chrome://extensions/shortcuts`), and choose **Capture full page**. Chrome briefly shows a debugging banner while the capture runs. A preview opens when it finishes, where you can download **PNG** or **PDF**, or delete the capture.

### Capture options

**Scroll first to load more images** is enabled by default. It scrolls through the initially loaded document for up to about 18 seconds and waits briefly for images. The extension also asks native lazy-loaded images to load even when this option is off. Preloading can trigger normal website lazy loading and scroll listeners. The extension restores your original scroll position afterward. It does not expand collapsed content or nested scrolling panels.

**Hide bottom-fixed overlays** is also enabled by default. It temporarily hides fixed elements touching the bottom of the viewport, such as chat bars, then restores them after capture. Identifiable consent prompts and dialogs are preserved. Disable it when the fixed control is part of the content you want.

**Clean page: ads, floating items & footer** is optional and off by default. Turn it on to remove likely ad containers and ad frames, floating toolbars and images, and the site's regular footer from both PNG and PDF. Ads and site footers are collapsed before measuring the page, so their space can be removed too. Article and section footers, inline images, main content, dialogs, consent prompts, and large fixed content panels are preserved. Smart cleanup takes precedence over the simpler bottom-overlay setting while enabled.

The preview reports how many containers were removed. Detection uses local page structure and positioning, so unusual markup can be missed or misclassified; turn cleanup off and recapture if needed. It does not block network ads, bypass access barriers, inspect iframe contents or shadow DOM, or continually remove content inserted after preparation. Fixed minimum heights on a site can leave blank space. Original inline styles and scroll position are restored after capture, including screenshot failure. See [the feature plan](docs/smart-cleanup-plan.md) and [issue #1](https://github.com/LeoHChen/LeoSnap/issues/1).

### Ending the capture early

Select a heading or some text on the page before capturing, and the capture ends there instead of at the bottom of the page. The popup's **If text is selected on the page** choice decides whether the capture ends after the selection (default), ends before it, or ignores it.

This applies to the PNG and every PDF format. The screenshot is cut at that point. The text PDF leaves out everything laid out below it and shrinks any container that would otherwise keep its old height, so the PDF ends with the content rather than with blank pages. The highlight itself is not captured, and your selection is restored afterwards. Selections inside frames or form fields are not seen, and with nothing selected the whole page is captured.

## PDF formats

PDFs are paginated to US Letter (8.5 × 11 in) with half-inch margins. When a capture runs to more than one page, each page is numbered at the bottom (“3 / 12”), and every paginated PDF ends with a separate page giving the captured URL as a link and the capture time. Choose the **PDF format** in **Download settings**:

- **Letter pages with selectable text** (default). While the page is captured, Chrome's own print engine lays it out on Letter sheets using the on-screen styles, not the site's print stylesheet. Text stays real text, so it is selectable and searchable, lines are not split across pages, and the file is typically a fraction of the screenshot's size. This is the page's actual text rather than OCR of the screenshot, so there are no recognition errors. The layout is zoomed to fill the sheet (see below). Because it is a second rendering, it can differ from the screenshot: full-viewport sections size to the sheet, and fixed headers are pinned where they sit on screen so they appear once instead of on every page.
- **Letter pages cut from the screenshot**. The exact screenshot pixels, sliced into pages. Each break moves up to a blank row within the last fifth of the page when one exists, so lines of text are not cut in half; inside a tall photo or chart the cut is unavoidable. Text is part of the image.
- **One continuous screenshot page**. The whole screenshot on a single tall page for scrolling and zooming, without page numbers or a source page.

The text PDF is made during capture, so pick that format before capturing. If Chrome cannot print a page, or the format was changed afterwards, the preview falls back to Letter pages cut from the screenshot and says so.

### Filling the page

A wide browser window printed as-is gives small text between empty side margins. For the text PDF, the extension measures where the bulk of the page's text and media sits and its most common text size, then lays the page out at a width that fills the sheet, as zooming the page in the browser would: no wider than the content needs, narrow enough that body text prints at about 9.5pt or more, and not so narrow that it exceeds about 13pt.

It reflows the page at that width first, waits for the page to settle, and checks the result. If content is pushed off the side because the site does not reflow that far, it zooms back out until everything fits. If text ends up drawn over other text, which happens on sites whose scripts chose a layout for the original window and do not follow the new width, it tries a desktop width of 1,024 px and otherwise prints the layout exactly as in your window. If only a sliver would spill onto a last sheet, it zooms out slightly to save that sheet. The window is put back afterwards, and the preview reports the layout width used. Sites may switch to their tablet or phone layout at the chosen width. The screenshot formats are not rescaled this way.

## Download settings

PNG and PDF downloads default to `screenshots` inside Chrome's Downloads directory—normally `~/Downloads/screenshots`—without a save dialog. Existing filenames are automatically made unique instead of overwritten.

Open **Download settings** from the popup or preview to choose another subfolder, such as `work/articles`, and the PDF format. Leave the folder blank to use the Downloads root, or enable **Ask where to save each file** to choose a location per download. Click **Save settings** to persist your choice on this device; the folder applies to downloads from already-open previews too. **Restore defaults** saves `screenshots` with the save dialog turned off and the text PDF format.

Chrome's [downloads API](https://developer.chrome.com/docs/extensions/reference/api/downloads#type-DownloadOptions) only accepts paths relative to its configured download directory. If you changed Chrome's download location, the subfolder goes there. For a location outside that directory, use the save dialog or change Chrome's own download location. Enter a relative folder, not an absolute path or `~/Downloads/...`.

## Permissions and privacy

- `activeTab`: get the title and URL of the tab you invoked the extension on.
- `debugger`: temporarily attach to that tab to use Chrome's native full-page screenshot and print-to-PDF operations, and to prepare the page for them (scrolling, cleanup, layout width, ending at a selection). Chrome displays a debugging banner and a broad permission warning because this API is powerful. This extension attaches only when you press Capture, restores the page, and detaches in cleanup, including failure paths.
- `downloads`: save PNG/PDF files to the chosen subfolder, or show a save dialog when requested.
- `storage`: remember your download folder, save-dialog preference, and PDF format locally on this device.

The extension makes no outbound requests. Capture pixels, the text PDF, page title, source URL, dimensions, and device pixel ratio are stored in extension-local IndexedDB. Captures older than 24 hours are removed on browser startup, preview load, or the next successful capture. The preview also provides **Delete capture** for immediate removal. Downloaded files remain where you save them. Removing the extension removes its local capture store.

## Limits

Some pages, Chrome internal pages, built-in PDF viewers, enterprise-restricted tabs, and the Chrome Web Store can block capture. Close DevTools or stop other browser automation on the same tab if attachment fails. Infinite or virtualized feeds, nested scroll areas, moving video, and interactive canvas apps may not produce a complete static document.

Chrome's compositor cannot reliably read a screenshot dimension above 16,384 device pixels. The extension detects device pixel ratio and scales oversized captures so the complete page remains accurate instead of silently repeating or truncating pixels. The preview reports the CSS dimensions, DPR, output dimensions, and any resolution reduction. Captures are additionally limited to 60 million CSS pixels, 60,000 CSS pixels high, or 16,000 wide. Zooming out, or ending the capture at a selection, can help. Screenshot-based PDF formats may lower resolution further for Chrome's canvas limits and disclose this in the preview. Text PDFs are not affected by these image limits.

## Codex skill

The packaged skill is `skill/full-page-screenshot`. Copy it into your Codex skills directory, normally `~/.codex/skills/full-page-screenshot`, and start a new Codex session so it is discovered. Then ask:

> Use $full-page-screenshot to capture this entire page and save a PDF.

The skill uses the browser tools available in that Codex session; the Chrome extension is not required. Its PDF converter needs only Node.js 18+. For an existing JPEG:

```sh
node skill/full-page-screenshot/scripts/export-pdf.mjs capture.jpg capture.pdf
```

This writes numbered US Letter pages. Add `--url https://example.org/page` to finish with a page naming the captured URL, or `--continuous` for one tall page. The converter cannot read pixels, so its page breaks fall at fixed intervals; the skill prefers the browser's own print-to-PDF when the session offers it.

## Development and validation

The extension is plain Manifest V3 JavaScript with no build step. Unit tests run with Node.js 18+:

```sh
npm test
```

The Chrome integration test uses a temporary profile and local fixtures. With Node 22+ and Chrome installed, run `npm run test:browser`. Set `CHROME_PATH` if Chrome is not at its standard macOS path. It runs the real capture code through a DevTools Protocol shim (cleanup, screenshot pixels, printing, layout fitting, ending at a selection) and drives the real settings and preview pages; it does not install the extension.

To build the unpacked extension archive used by releases, replacing `X.Y` with the version:

```sh
mkdir -p dist
(cd extension && zip -r ../dist/leosnap-vX.Y.zip . -x '*.DS_Store')
```

The website is the static page in `site/`, with no build step, no scripts and no external resources of its own. Preview it with `python3 -m http.server --directory site`. It is published from the `gh-pages` branch, which holds the contents of `site/`:

```sh
git subtree split --prefix site -b gh-pages
git push origin gh-pages --force
```

The comparison table on the site is dated; recheck the other products' pages before changing the date.

The icon's source is `docs/icon.svg`, with a simplified `docs/icon-small.svg` for the 16 px size; the PNGs in `extension/icons` are rendered from them.

See `VERIFICATION.md` for what was checked and which live extension checks remain. No extension has been silently installed or submitted to the Chrome Web Store.

Chrome API references: [chrome.debugger](https://developer.chrome.com/docs/extensions/reference/api/debugger), [Page.captureScreenshot](https://chromedevtools.github.io/devtools-protocol/1-3/Page/#method-captureScreenshot), and [Page.printToPDF](https://chromedevtools.github.io/devtools-protocol/1-3/Page/#method-printToPDF).

## Licence

LeoSnap is released under the [MIT licence](LICENSE): you may use, copy, change, and redistribute it, including commercially, as long as the copyright and licence notice stay with it.
