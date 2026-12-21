# Distribute the LeoSnap agent skill

LeoSnap’s browser extension is live in the [Chrome Web Store](https://chromewebstore.google.com/detail/leosnap-full-page-screens/nlncncmpiknacmfjlpaicbokinfbohbg). The agent skill is the same source folder whether users install it directly, from the GitHub marketplace, or from a catalog. The agent plugin has its own version in the [portable manifest](../plugins/leosnap/plugin.json) and [Claude manifest](../plugins/leosnap/.claude-plugin/plugin.json).

## Build and verify

On a checkout of the intended release commit, run the following with Node.js 18 or newer and `zip` installed:

```sh
npm test
npm run package:agent
```

`dist/leosnap-agent-v<version>.zip` has the plugin manifests at the archive root. `dist/leosnap-skill-v<version>.zip` contains the `full-page-screenshot/` directory for tools that accept a skill ZIP. Both carry MITNC-1.0. Before releasing, install each relevant package in a clean profile and request an image and PDF of the [LeoSnap homepage](https://www.leochen.net/LeoSnap/). Confirm both files open, the image includes the footer, and the agent accurately reports whether the PDF has selectable text. To exercise the fallback independently, convert an existing JPEG without a browser. See the [converter command](../README.md#convert-an-existing-screenshot-to-pdf).

When releasing, keep the two manifest versions in sync, tag the release commit (for example, `agent-v0.1.0`), and attach both ZIPs to its GitHub release. Set `--latest=false` when creating the agent release with `gh release create` so the extension’s latest-release download link keeps working. Keep the skill folder name stable so existing install commands continue to work.

## Distribution channels

| Channel | What to publish or verify |
| --- | --- |
| GitHub and GitHub Pages | Publish the repo marketplace, verify the two CLI install routes against the public repo, then publish the updated website. Use the homepage to send Chrome users to the store and agent users to the install commands. |
| Skills.sh | Share `npx skills add LeoHChen/LeoSnap --skill full-page-screenshot`. Skills.sh uses installs reported by its CLI to rank public skills. Link to the catalog page after it appears. See [Skills.sh docs](https://www.skills.sh/docs). |
| Anthropic plugin directory | Validate with `claude plugin validate ./plugins/leosnap --profile directory --strict`. Submit the GitHub plugin with the install command, sample output, and a review walkthrough using a browser integration with full-page capture. See [Anthropic’s publishing guide](https://code.claude.com/docs/en/plugins/publish). |
| ChatGPT and Codex Plugins Directory | Upload the agent plugin ZIP as a skills-only plugin from the verified publisher account. Use the privacy policy and include a review walkthrough with the browser tools required to capture and save files. Submit for review and publish after approval. See [OpenAI’s submission guide](https://developers.openai.com/plugins/deploy/submission). |
| ClawHub | Run the capture smoke test with OpenClaw’s browser tools first. Publish `plugins/leosnap/skills/full-page-screenshot` using an authenticated publisher account, with a unique slug such as `leosnap-full-page-screenshot`, the GitHub source, and a release note. Verify the skill is available after its security review. See [ClawHub publishing](https://docs.openclaw.ai/clawhub/publishing). |

## Launch copy

**Short description** · Save an entire webpage as a screenshot or a paginated PDF. Free under MITNC-1.0.

**Demo** · Capture a long article. Show the first and last parts of the same PNG, then search for a phrase in the PDF. Use the existing [sample PNG](https://www.leochen.net/LeoSnap/sample/leosnap-sample.png) and [sample PDF](https://www.leochen.net/LeoSnap/sample/leosnap-sample.pdf) as evidence, and link directly to the [Chrome Web Store](https://chromewebstore.google.com/detail/leosnap-full-page-screens/nlncncmpiknacmfjlpaicbokinfbohbg) and [agent installs](../README.md#install-for-agents).

**Announcement** · I built LeoSnap to save long webpages without losing the footer or turning every PDF into an image. It’s free and licensed under MITNC-1.0. The Chrome extension saves full-page PNGs and searchable PDFs on your device. There’s also a companion skill for agents with browser capture tools. Try the sample PDF, or tell me which page you’d like it to handle better.

Use `chrome-extension`, `screenshot`, `full-page-screenshot`, `pdf`, and `agent-skills` as GitHub topics. Point the repository’s Website field to [the LeoSnap homepage](https://www.leochen.net/LeoSnap/) so visitors can try the sample and choose an install route.
