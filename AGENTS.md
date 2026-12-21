# LeoSnap

LeoSnap is a free Chrome extension and agent skill for full-page screenshots and PDFs under MITNC-1.0.

- **Install the skill.** See [agent installation](README.md#install-for-agents) for the Skills CLI and GitHub marketplace. If you already have this checkout, use the canonical [skill folder](plugins/leosnap/skills/full-page-screenshot) with all its files. Start with [SKILL.md](plugins/leosnap/skills/full-page-screenshot/SKILL.md).
- **Capture a page.** Use the browser tools in the current session and follow the skill. For an existing JPEG, the bundled [PDF converter](plugins/leosnap/skills/full-page-screenshot/scripts/export-pdf.mjs) runs locally with Node.js 18 or newer.
- **Install the Chrome extension.** Use the [Chrome Web Store listing](https://chromewebstore.google.com/detail/leosnap-full-page-screens/nlncncmpiknacmfjlpaicbokinfbohbg). The extension and the agent skill are separate installs.
- **Work on the project.** `extension/` holds the Manifest V3 extension, `plugins/leosnap/` holds the agent plugin and skill, and `site/` holds the static website. Run `npm test`. Use `npm run test:browser` for Chrome integration checks and see the [distribution guide](docs/agent-distribution.md) for packaging and catalog submissions.
