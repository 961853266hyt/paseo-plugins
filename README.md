# Paseo plugins

Plugins for [Paseo](https://paseo.sh), one per directory under `plugins/`.

| Plugin | What it does | Downloads |
| --- | --- | --- |
| [Prompt suggestions](plugins/prompt-suggestions) | Predicts your next prompt after each agent turn. Tab accepts it on web and desktop; phones get a tap-to-send card. Predicts with the provider and model you choose. | [![npm downloads](https://img.shields.io/npm/dt/paseo-prompt-suggestions)](https://www.npmjs.com/package/paseo-prompt-suggestions) |
| [Better btw](plugins/better-btw) | Claude Code's `/btw`: ask about an agent's conversation without interrupting it; the answer never enters its history. Needs the Claude Code CLI on the daemon host. | [![npm downloads](https://img.shields.io/npm/dt/paseo-better-btw)](https://www.npmjs.com/package/paseo-better-btw) |
| [Image markup](plugins/image-markup) | Annotate a chat image with pen, arrows, boxes, text, blur and crop, then add it to your message. Web and desktop app. | [![npm downloads](https://img.shields.io/npm/dt/paseo-image-markup)](https://www.npmjs.com/package/paseo-image-markup) |
| [Design canvas](plugins/design-canvas) | Type /canvas in any chat to design with your agent on a shared canvas. Web and desktop app, Paseo 0.14 or later. | [![npm downloads](https://img.shields.io/npm/dt/paseo-design-canvas)](https://www.npmjs.com/package/paseo-design-canvas) |
| [Session switcher](plugins/session-switcher) | **Deprecated:** Paseo 0.20 has its own switcher ([getpaseo/paseo#12116](https://github.com/getpaseo/paseo/pull/12116)). Option+Tab (Ctrl+Tab in the Windows and Linux desktop app) switches between recently viewed agent sessions, like Cmd+Tab. Web and desktop app, Paseo 0.15 or later. |  |

## Install

Install a plugin from the [plugin registry](https://paseo.sh/plugins) by its directory name. For
example, to install Design canvas:

```bash
paseo plugin add 961853266hyt/design-canvas
```

The registry installs the reviewed version. To get a release as soon as it is published, install
from npm instead, e.g. `paseo plugin install npm:paseo-design-canvas`.

Session switcher is deprecated and not on the registry or npm. Install it from this repository:

```bash
paseo plugin install git:961853266hyt/paseo-plugins:plugins/session-switcher
```

Update with `paseo plugin update <id>`, e.g. `paseo plugin update design-canvas`.

Plugins are trusted code: server code runs on the daemon host and client code runs inside the
Paseo app. Each plugin's README says what it reads, sends and needs.

## Contributing

Issues and pull requests are welcome.

```bash
npm install
npm run typecheck
npm test
```

Try a working copy with `paseo plugin install /absolute/path/to/plugins/<name>` and run
`paseo plugin reload <id>` after a change. Add changelog entries under `## [Unreleased]` in the
plugin's `CHANGELOG.md` and leave its version alone: it is set at release.
