# Chrome Web Store privacy practices

Text for the Developer Dashboard's **Privacy practices** tab. Each justification field has a limit of 1,000 characters; all of these fit.

## Single purpose

LeoSnap has one purpose: to capture the full length of the webpage in the current tab and save it as an image (PNG) or a PDF. Every feature serves that capture: preparing the page so the capture is complete and clean, choosing where the capture ends, and choosing how and where the file is saved.

## Permission justifications

### activeTab

Used when the user clicks the extension to capture the page they are viewing. It gives temporary access to that one tab so the extension can read its title and URL (for the file name, the PDF title, and the source page at the end of the PDF) and confirm it is an ordinary http/https page before capturing. No other tabs are accessed, and nothing happens until the user clicks.

### debugger

Chrome's full-page capture functions are only exposed through the DevTools Protocol, which requires the debugger permission. LeoSnap uses Page.captureScreenshot with captureBeyondViewport to capture the whole page in one accurate image (tabs.captureVisibleTab only captures the visible area, and stitching scrolled images breaks on sticky headers and lazy content), and Page.printToPDF to produce a paginated PDF with real, selectable text. It also uses Runtime.evaluate and Emulation commands on that tab to prepare the page: scroll so lazy images load, apply the optional cleanup, set the print layout width, and end at the user's selection, then restore the page. The debugger is attached only when the user presses Capture, only to the active tab, and is detached when the capture finishes or fails. Nothing is read from or sent to any other tab or server.

### downloads

Used to save the PNG or PDF the user asks for from the preview page, into the Downloads subfolder they chose in settings, or through a save dialog if they enabled that. Files are only downloaded in response to the user clicking a download button. The extension does not read, list, or modify other downloads.

### storage

Used to remember three preferences on the user's device: the download subfolder, whether to show a save dialog, and the PDF format. Stored with chrome.storage.local; nothing is synced or transmitted.

### Host permissions

None requested.

### Remote code

No, the extension does not use remote code. All JavaScript is included in the package; there are no external scripts, no eval, and the content security policy sets connect-src to 'none'.

## Data usage

The form asks which kinds of user data the extension collects. LeoSnap does not transmit any data off the device, has no server, and makes no network requests. It processes the content of the page being captured, and that capture (image, PDF, page title and URL) is kept in the browser's local extension storage for up to 24 hours so the user can download it.

Recommended declaration: do not tick any data category, because nothing is collected by the developer or leaves the user's device. If you prefer the most conservative reading of "collect", tick **Website content** only; the privacy policy already describes this local handling. This is your declaration to make, so read the wording on the form itself before choosing.

The three certifications at the bottom of the form are all true for LeoSnap and must be ticked by you:

- data is not sold or transferred to third parties, outside the approved use cases;
- data is not used or transferred for purposes unrelated to the item's single purpose;
- data is not used or transferred to determine creditworthiness or for lending purposes.

## Privacy policy URL

https://github.com/LeoHChen/LeoSnap/blob/main/PRIVACY.md

This link works only after `PRIVACY.md` is committed and pushed.

## Notes for the reviewer (optional "additional information" field)

LeoSnap is open source (MIT licence) at https://github.com/LeoHChen/LeoSnap. To test: open any article page, click the extension, and click "Capture full page". Chrome shows its debugging banner for a few seconds, then a preview tab opens with PNG and PDF download buttons. The debugger is attached only for that capture. No account or sign-in is needed.
