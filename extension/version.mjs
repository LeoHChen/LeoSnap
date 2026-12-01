// Shows the installed extension version wherever a page has [data-version].
const version = globalThis.chrome?.runtime?.getManifest?.().version;
if (version) {
  for (const element of document.querySelectorAll('[data-version]')) {
    element.textContent = `v${version}`;
    element.title = `Full Page Capture version ${version}`;
  }
}
