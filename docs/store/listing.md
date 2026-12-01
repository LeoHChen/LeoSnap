# Chrome Web Store listing

Text to paste into the Developer Dashboard's **Store listing** tab. Run `python3 docs/store/make-sheet.py` to turn this file and `privacy-practices.md` into a paste sheet with a Copy button per field (`dist/store-submission-sheet.html`). The name and the short description come from `extension/manifest.json` and cannot be edited in the dashboard.

## Name (from the manifest)

LeoSnap: Full Page Screenshot & PDF

## Short description (from the manifest, 132 characters maximum)

Capture a whole webpage as a PNG or a PDF with real text. Runs on your device. Free and open source.

## Detailed description

LeoSnap captures an entire webpage, from the top to the very bottom, not just the part you can see. Save it as a sharp PNG image or as a PDF with real text. Everything happens on your own device.

FREE AND COMPLETELY OPEN SOURCE

LeoSnap is free, with no ads, no paid tier, and no tracking. All of its code is public under the MIT licence, so anyone can read exactly what it does, and reuse or adapt it:
https://github.com/LeoHChen/LeoSnap

Missing something? Feature requests are very welcome. Tell me what you would like it to do, or report a page that did not capture well:
https://github.com/LeoHChen/LeoSnap/issues

WHAT YOU GET

• Full-page PNG. One image of the whole page, kept accurate on very long pages and high-resolution displays.

• PDF with real text. US Letter pages (8.5 × 11 in) laid out by Chrome's own print engine. The text is selectable and searchable, lines are not cut in half between pages, and the file is usually a fraction of the size of a screenshot.

• Page numbers and a source page. Multi-page PDFs are numbered, and each PDF ends with a page that gives the address of the captured page as a link, with the date and time of capture.

• Pages that fill the sheet. LeoSnap looks at where the content sits on the page and how large its text is, then zooms the layout so the PDF is not small text between wide empty margins.

• Stop where you want. Select a heading or some text before you capture, and the capture ends there. Handy for leaving out comments, related links, and footers.

• Optional cleanup. Remove ads, floating toolbars, and the site footer; hide bars fixed to the bottom of the screen; scroll first so lazily loaded images appear.

• Your choice of PDF style. Pages with real text, pages cut from the exact screenshot, or one continuous page.

• Saved where you want. Choose a download folder once, or be asked each time.

HOW TO USE IT

1. Open the page you want to keep.
2. Click the LeoSnap button (or press Alt+Shift+P).
3. Click "Capture full page". A preview opens when it is done.
4. Download the PNG or the PDF.

PRIVATE BY DESIGN

LeoSnap makes no network requests. There is no account, no server, no analytics, and no remotely loaded code. Captures are kept in your browser for up to 24 hours so you can download them, then removed; you can also delete one immediately from its preview.

ABOUT THE DEBUGGING BANNER

Chrome only offers true full-page screenshots and print-quality PDFs through its debugging interface, so LeoSnap needs the "debugger" permission. It attaches to the current tab only when you press Capture, and detaches as soon as the capture is finished. Chrome shows a banner while this happens. That is expected.

GOOD TO KNOW

• Chrome's own pages, the Chrome Web Store, built-in PDF viewers, and some restricted pages cannot be captured.
• Endless feeds, areas that scroll inside the page, and playing video may not come out complete.
• The text PDF is a fresh print-style layout of the page, so it can look a little different from the screenshot. Choose "Letter pages cut from the screenshot" in Download settings when you need an exact copy.
• Close DevTools on the tab before capturing.

IDEAS AND PROBLEMS

LeoSnap is shaped by the people who use it. Request a feature or report a problem at https://github.com/LeoHChen/LeoSnap/issues. The full source code is at https://github.com/LeoHChen/LeoSnap.

## Category

Tools (in the Productivity group). Choose the closest match the dashboard offers.

## Language

English

## Graphics

All in `docs/store/`:

| Asset | File | Size |
|---|---|---|
| Store icon | `extension/icons/128.png` (already in the package) | 128 × 128 |
| Screenshot 1 | `screenshot-1-preview.png` | 1280 × 800 |
| Screenshot 2 | `screenshot-2-popup.png` | 1280 × 800 |
| Screenshot 3 | `screenshot-3-pdf.png` | 1280 × 800 |
| Screenshot 4 | `screenshot-4-settings.png` | 1280 × 800 |
| Small promo tile | `promo-small-440x280.png` | 440 × 280 |
| Marquee promo tile (optional) | `promo-marquee-1400x560.png` | 1400 × 560 |

## Additional fields

- Homepage URL: https://github.com/LeoHChen/LeoSnap
- Support URL: https://github.com/LeoHChen/LeoSnap/issues
- Mature content: No
- Visibility: start with **Unlisted** to try the store install yourself, then switch to **Public**.
- Regions: all regions
- Pricing: free, no in-app purchases
