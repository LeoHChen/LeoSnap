# Full Page Capture

A focused Chrome extension and Codex skill for capturing an entire webpage, with PNG/image output and paginated, text-based PDF output. No account, server, analytics, remote libraries, or build step.

## Download

Download `full-page-capture-v0.4.zip` from the [v0.4 release](https://github.com/LeoHChen/full-page-capture/releases/tag/v0.4), unzip it, then load the resulting folder in Chrome as described below.

## Install the Chrome extension

1. Keep the `extension` folder somewhere permanent (moving it later breaks the unpacked install).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the `extension` folder (the one containing `manifest.json`).
5. Pin **Full Page Capture** from Chrome's Extensions menu.

The installed version is shown beside the name in the popup, the preview, and Download settings.

Open an ordinary webpage, click the extension, and choose **Capture full page**. A preview opens when capture finishes. Download **PNG** or **PDF**.

PDFs are paginated to US Letter (8.5 × 11 in) with half-inch margins. Choose the **PDF format** in **Download settings**:

- **Letter pages with selectable text** (default). While the page is captured, Chrome's own print engine lays it out on Letter sheets using the on-screen styles and layout width, not the site's print stylesheet. Text stays real text, so it is selectable and searchable, lines are not split across pages, and the file is typically a fraction of the screenshot's size. This is the page's actual text rather than OCR of the screenshot, so there are no recognition errors. Because it is a second rendering, it can differ slightly from the screenshot: full-viewport sections size to the sheet, and fixed headers are pinned so they appear once instead of on every page.
- **Letter pages cut from the screenshot**. The exact screenshot pixels, sliced into pages. Each break moves up to a blank row within the last fifth of the page when one exists, so lines of text are not cut in half; inside a tall photo or chart the cut is unavoidable. Text is part of the image.
- **One continuous screenshot page**. The whole screenshot on a single tall page for scrolling and zooming.

The text PDF is made during capture, so pick that format before capturing. If Chrome cannot print a page, or the format was changed afterwards, the preview falls back to Letter pages cut from the screenshot and says so.

PNG and PDF downloads default to `screenshots` inside Chrome's Downloads directory—normally `~/Downloads/screenshots`—without a save dialog. Existing filenames are automatically made unique instead of overwritten.

Open **Download settings** from the popup or preview to choose another subfolder, such as `work/articles`. Leave the folder blank to use the Downloads root, or enable **Ask where to save each file** to choose a location per download. Click **Save settings** to persist your choice on this device; it applies to downloads from already-open previews too. **Restore defaults** saves `screenshots` with the save dialog turned off and the text PDF format.

Chrome's [downloads API](https://developer.chrome.com/docs/extensions/reference/api/downloads#type-DownloadOptions) only accepts paths relative to its configured download directory. If you changed Chrome's download location, the subfolder goes there. For a location outside that directory, use the save dialog or change Chrome's own download location. Enter a relative folder, not an absolute path or `~/Downloads/...`.

**Scroll first to load more images** is enabled by default. It scrolls through the initially loaded document for up to about 18 seconds and waits briefly for images. The extension also asks native lazy-loaded images to load even when this option is off. Preloading can trigger normal website lazy loading and scroll listeners. The extension restores your original scroll position afterward. It does not expand collapsed content or nested scrolling panels.

**Hide bottom-fixed overlays** is also enabled by default. It temporarily hides fixed elements touching the bottom of the viewport, such as chat bars, then restores them after capture. Identifiable consent prompts and dialogs are preserved. Disable it when the fixed control is part of the content you want.

**Clean page: ads, floating items & footer** is optional and off by default. Turn it on to remove likely ad containers and ad frames, floating toolbars and images, and the site's regular footer from both PNG and PDF. Ads and site footers are collapsed before measuring the page, so their space can be removed too. Article and section footers, inline images, main content, dialogs, consent prompts, and large fixed content panels are preserved. Smart cleanup takes precedence over the simpler bottom-overlay setting while enabled.

The preview reports how many containers were removed. Detection uses local page structure and positioning, so unusual markup can be missed or misclassified; turn cleanup off and recapture if needed. It does not block network ads, bypass access barriers, inspect iframe contents or shadow DOM, or continually remove content inserted after preparation. Fixed minimum heights on a site can leave blank space. Original inline styles and scroll position are restored after capture, including screenshot failure. See [the feature plan](docs/smart-cleanup-plan.md) and [issue #1](https://github.com/LeoHChen/full-page-capture/issues/1).

The default keyboard shortcut is `Alt+Shift+P`. You can change it at `chrome://extensions/shortcuts`.

## Permissions and privacy

- `activeTab`: get the title and URL of the tab you invoked the extension on.
- `debugger`: temporarily attach to that tab and use Chrome's native full-page screenshot operation. Chrome displays a debugging banner and a broad permission warning because this API is powerful. This extension attaches only when you press Capture and detaches in cleanup, including failure paths.
- `downloads`: save PNG/PDF files to the chosen subfolder, or show a save dialog when requested.
- `storage`: remember your download folder and save-dialog preference locally on this device.

The extension makes no outbound requests. Capture pixels, page title, source URL, dimensions, and device pixel ratio are stored in extension-local IndexedDB. Captures older than 24 hours are removed on browser startup, preview load, or the next successful capture. The preview also provides **Delete capture** for immediate removal. Downloaded files remain where you save them. Removing the extension removes its local capture store.

Some pages, Chrome internal pages, built-in PDF viewers, enterprise-restricted tabs, and the Chrome Web Store can block capture. Close DevTools or stop other browser automation on the same tab if attachment fails. Infinite or virtualized feeds, nested scroll areas, moving video, and interactive canvas apps may not produce a complete static document.

Chrome's compositor cannot reliably read a screenshot dimension above 16,384 device pixels. The extension detects device pixel ratio and scales oversized captures so the complete page remains accurate instead of silently repeating or truncating pixels. The preview reports the CSS dimensions, DPR, output dimensions, and any resolution reduction. Captures are additionally limited to 60 million CSS pixels, 60,000 CSS pixels high, or 16,000 wide. Zooming out can help. Screenshot-based PDF formats may lower resolution further for Chrome's canvas limits and disclose this in the preview. Text PDFs are not affected by these image limits.

## Codex skill

The packaged skill is `skill/full-page-screenshot`. Copy it into your Codex skills directory if using it on another machine. For this build, it is also installed in `/Users/dayone/.codex/skills/full-page-screenshot`.

Start a new Codex session if necessary for discovery, then ask:

> Use $full-page-screenshot to capture this entire page and save a PDF.

The skill uses the browser tools available in that Codex session; the Chrome extension is not required. Its PDF converter needs only Node.js 18+. For an existing JPEG:

```sh
node skill/full-page-screenshot/scripts/export-pdf.mjs capture.jpg capture.pdf
```

This writes US Letter pages. Add `--continuous` before the paths for one tall page. The converter cannot read pixels, so its page breaks fall at fixed intervals; the skill prefers the browser's own print-to-PDF when the session offers it.

## Development and validation

The extension is plain Manifest V3 JavaScript with no build step. Unit tests run with Node.js 18+:

```sh
npm test
```

To build the same unpacked extension archive used by releases:

```sh
mkdir -p dist
(cd extension && zip -r ../dist/full-page-capture-v0.4.zip . -x '*.DS_Store')
```

The Chrome integration test uses a temporary profile and a local fixture. With Node 22+ and Chrome installed, run `npm run test:browser`. Set `CHROME_PATH` if Chrome is not at its standard macOS path. This test exercises actual page cleanup and screenshot pixels through a DevTools Protocol shim; it does not install the extension.

See `VERIFICATION.md` for what was checked and which live extension checks remain. No extension has been silently installed or submitted to the Chrome Web Store.

Chrome API references: [chrome.debugger](https://developer.chrome.com/docs/extensions/reference/api/debugger), [Page.captureScreenshot](https://chromedevtools.github.io/devtools-protocol/1-3/Page/#method-captureScreenshot), and [Page.printToPDF](https://chromedevtools.github.io/devtools-protocol/1-3/Page/#method-printToPDF).
