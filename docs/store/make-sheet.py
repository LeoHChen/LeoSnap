#!/usr/bin/env python3
"""Builds dist/store-submission-sheet.html from listing.md and privacy-practices.md.

The sheet lists every Developer Dashboard field in order, with a Copy button for
each piece of text. Run from the repository root after building the release zip:

    python3 docs/store/make-sheet.py
"""
import html, json, os, re, sys

root = os.getcwd()
version = json.load(open('extension/manifest.json', encoding='utf-8'))['version']
tag = re.sub(r'\.0$', '', version)
listing = open('docs/store/listing.md', encoding='utf-8').read()
privacy = open('docs/store/privacy-practices.md', encoding='utf-8').read()


def section(text, heading, level='##'):
    match = re.search(r'^' + re.escape(level + ' ' + heading) + r'\n\n(.*?)(?=\n#{2,3} |\Z)', text, re.S | re.M)
    if not match:
        sys.exit(f'Section not found: {heading}')
    return match.group(1).strip()


description = section(listing, 'Detailed description')
single = section(privacy, 'Single purpose')
justifications = {name: section(privacy, name, '###') for name in ['activeTab', 'debugger', 'downloads', 'storage']}
reviewer = section(privacy, 'Notes for the reviewer (optional "additional information" field)')
for name, value in {'single purpose': single, **justifications}.items():
    if len(value) > 1000:
        sys.exit(f'{name} is {len(value)} characters; the limit is 1,000')

store = os.path.join(root, 'docs', 'store')
zip_path = os.path.join(root, 'dist', f'leosnap-v{tag}.zip')
if not os.path.exists(zip_path):
    sys.exit(f'Build {zip_path} first')
images = [('Screenshot 1', 'screenshot-1-preview.png'), ('Screenshot 2', 'screenshot-2-popup.png'), ('Screenshot 3', 'screenshot-3-pdf.png'),
          ('Screenshot 4', 'screenshot-4-settings.png'), ('Small promo tile (440 × 280)', 'promo-small-440x280.png'),
          ('Marquee promo tile, optional (1400 × 560)', 'promo-marquee-1400x560.png')]
e = html.escape


def field(label, value, note=''):
    note = f'<p class="note">{note}</p>' if note else ''
    return f'<div class="field"><div class="row"><h3>{e(label)}</h3><button type="button" data-copy>Copy</button></div>{note}<pre>{e(value)}</pre></div>'


def choice(label, value, note=''):
    note = f'<p class="note">{note}</p>' if note else ''
    return f'<div class="field"><h3>{e(label)}</h3><p class="pick">{value}</p>{note}</div>'


parts = [
    '<section><h2><span>1</span>Account</h2>'
    + choice('Developer registration', 'If the dashboard asks: accept the developer agreement and pay the one-time US$5 fee.')
    + choice('Publisher name', 'Your choice. It is shown publicly on the listing.')
    + choice('Contact email', 'Enter and verify it. Google will not let you submit until it is verified.')
    + choice('Trader declaration', 'Non-trader, if LeoSnap is a personal, free project.', 'Choose Trader instead if you publish it for a business or earn money from it; that requires a verified address and phone number, shown publicly.')
    + '</section>',
    '<section><h2><span>2</span>New item: upload the package</h2>'
    + field('File to upload', zip_path, f'Click “New item” and choose this file (version {e(version)}).') + '</section>',
    '<section><h2><span>3</span>Store listing</h2>'
    + field('Description', description)
    + choice('Category', 'Tools (in the Productivity group), or the closest match offered.')
    + choice('Language', 'English')
    + field('Folder with the images', store, 'Store icon: the 128 px icon is already in the package. Upload these from the folder:')
    + '<ul class="files">' + ''.join(f'<li><b>{e(label)}</b><code>{e(name)}</code></li>' for label, name in images) + '</ul>'
    + field('Homepage URL', 'https://github.com/LeoHChen/LeoSnap')
    + field('Support URL', 'https://github.com/LeoHChen/LeoSnap/issues')
    + choice('Mature content', 'No') + '</section>',
    '<section><h2><span>4</span>Privacy practices</h2>'
    + field('Single purpose', single)
    + ''.join(field(f'Justification: {name}', value) for name, value in justifications.items())
    + choice('Host permission justification', 'Not asked, or leave empty: the extension requests no host permissions.')
    + choice('Are you using remote code?', 'No, I am not using remote code.')
    + choice('Data usage: what user data do you collect?', 'Tick nothing: no data leaves the device.', 'The cautious alternative is to tick “Website content” only. Your declaration to make; read the wording on the form.')
    + choice('Certifications', 'Tick all three. They are true for LeoSnap: data is not sold, not used for unrelated purposes, and not used for creditworthiness or lending.')
    + field('Privacy policy URL', 'https://github.com/LeoHChen/LeoSnap/blob/main/PRIVACY.md') + '</section>',
    '<section><h2><span>5</span>Distribution</h2>'
    + choice('Payments', 'Free of charge')
    + choice('Visibility', 'Unlisted to begin with, so you can try the store install yourself. Switch to Public afterwards.')
    + choice('Distribution', 'All regions') + '</section>',
    '<section><h2><span>6</span>Submit</h2>'
    + field('Notes for the reviewer (optional field, if shown)', reviewer)
    + choice('Submit for review', 'Check each tab shows no errors, then press “Submit for review”.', 'Because of the debugger permission, expect a closer review: several days, possibly a few weeks.')
    + '</section>',
]
page = '''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>LeoSnap: Chrome Web Store submission sheet</title><style>
:root{--ink:#203c34;--green:#195747;--paper:#f5f5ee;--muted:#64716a;--line:#d9e0d8}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:860px;margin:0 auto;padding:36px 24px 80px}h1{font:400 32px/1.2 Georgia,serif;margin:0 0 8px}
.lead{color:var(--muted);margin:0 0 28px;max-width:640px}
section{background:#fff;border:1px solid var(--line);border-radius:12px;padding:8px 22px 18px;margin-bottom:22px}
h2{font:400 22px Georgia,serif;margin:16px 0 6px;display:flex;align-items:center;gap:12px}
h2 span{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--green);color:#fff;font:700 14px -apple-system,sans-serif}
.field{border-top:1px solid var(--line);padding:14px 0 4px}.field:first-of-type{border-top:0}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px}h3{font-size:14px;margin:0}
.note{color:var(--muted);font-size:13px;margin:6px 0 0}.pick{margin:6px 0 0}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:10px 0 8px;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;max-height:260px;overflow:auto}
button{font:600 13px -apple-system,sans-serif;cursor:pointer;border:1px solid var(--green);border-radius:8px;padding:7px 16px;background:var(--green);color:#fff;white-space:nowrap}
button:hover{background:#124236}button.done{background:#fff;color:var(--green)}button:focus-visible{outline:3px solid #c77b3a;outline-offset:3px}
.files{list-style:none;padding:0;margin:4px 0 10px}.files li{display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-top:1px dashed var(--line);font-size:14px}
code{font:13px ui-monospace,Menlo,monospace}
</style></head><body><main>
<h1>LeoSnap: Chrome Web Store submission sheet</h1>
<p class="lead">Work down the page alongside the Developer Dashboard. Each box has a Copy button; paste it into the field of the same name. Items without a button are choices to make in the dashboard.</p>
''' + '\n'.join(parts) + '''
</main><script>
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const text = button.closest('.field').querySelector('pre').textContent;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = document.createElement('textarea');
      area.value = text; document.body.append(area); area.select(); document.execCommand('copy'); area.remove();
    }
    button.textContent = 'Copied'; button.classList.add('done');
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
}
</script></body></html>'''
os.makedirs('dist', exist_ok=True)
with open('dist/store-submission-sheet.html', 'w', encoding='utf-8') as output:
    output.write(page)
print(f'Wrote dist/store-submission-sheet.html for version {version}')
