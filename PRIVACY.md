# LeoSnap privacy policy

Effective 1 December 2026. Agent skill section added 3 December 2026.

LeoSnap is a Chrome extension that captures a full webpage as an image or a PDF. It is designed so that everything happens on your own device.

## Summary

- LeoSnap does not collect, transmit, sell, or share any data.
- It makes no network requests. There is no server, account, analytics, advertising, or remotely loaded code.
- Captures and preferences are stored only in your browser, on your device, and you can delete them at any time.

## What LeoSnap handles, and where it stays

When you press **Capture full page**, LeoSnap reads the page in the tab you are looking at in order to make the capture. This produces:

- a screenshot of the page;
- a PDF of the page, when the text PDF format is selected;
- the page's title and address (URL), used for the file name, the PDF's title, and the source page at the end of the PDF;
- the page's dimensions and your display's pixel density;
- if you selected text to end the capture early, the first 80 characters of that selection, shown back to you in the preview.

These are saved in the extension's own local storage in your browser (IndexedDB). They are never sent anywhere. Captures are removed automatically after 24 hours (on browser startup, when a preview opens, or after the next capture), and the preview has a **Delete capture** button for immediate removal.

Your preferences (download folder, whether to ask where to save, and PDF format) are saved with Chrome's local extension storage on your device. They are not synced.

Files you download are ordinary files in the folder you chose. LeoSnap does not track or access them afterwards.

A captured page contains whatever was on that page, which may include personal or sensitive information. That content stays on your device unless you share the downloaded file yourself.

## Permissions

- **activeTab**: read the title and address of the tab you start a capture from, and act on that tab only.
- **debugger**: Chrome's full-page screenshot and print-to-PDF functions are only available through its debugging interface. LeoSnap attaches to the current tab when you press Capture, prepares the page (for example scrolling so images load, or the optional cleanup), takes the capture, restores the page, and detaches. Chrome shows a banner while this is happening. LeoSnap does not attach to any other tab or at any other time.
- **downloads**: save the PNG or PDF you ask for.
- **storage**: remember your preferences on this device.

LeoSnap requests no access to websites in general ("host permissions") and does not run on pages until you start a capture.

## Removing your data

Delete a capture from its preview, or wait for the 24-hour cleanup. Removing the extension from Chrome deletes everything it stored.

## Agent skill and plugin

The companion skill and plugin use the browser and file tools available in your agent session. Those tools may process the captured page, its URL, and the resulting image or PDF under the host's privacy and retention policies. The bundled JPEG-to-PDF script reads the input file and writes the PDF locally without network requests. The skill and plugin provide no LeoSnap service that receives captures. Use your agent host's file and conversation controls to remove artifacts it stores.

## Changes

Changes to this policy will be published in this file in the project's repository, with a new effective date.

## Contact

Questions and requests: open an issue at https://github.com/LeoHChen/LeoSnap/issues.
