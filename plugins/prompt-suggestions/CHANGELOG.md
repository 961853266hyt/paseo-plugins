# Changelog

## [Unreleased]

### Added

- Added a choice of provider, model and reasoning level for predictions: Claude Code, Codex, OpenCode, custom providers built on them and, if allowed, any other provider through a helper agent.
- Added the `/suggest` command and a Command Center entry to ask for a suggestion at any time.
- Added settings for custom instructions, language, context size, timeout, hourly limit, automatic suggestions, subagents, excluded providers and directories, and keeping conversations on their own provider.

### Changed

- Raised the minimum Paseo version to 0.21.5.
- Changed the required Claude Code CLI to 2.1.47 or later; older versions fail every prediction.
- Changed predictions to pause while you are writing a message.

### Fixed

- Fixed predictions spending hundreds of thinking tokens on recent Haiku models ([#15](https://github.com/961853266hyt/paseo-plugins/pull/15), thanks [@chienandalu](https://github.com/chienandalu))

### Security

- Added masking of common credential formats before a conversation is sent.

## 0.3.0

- On Paseo 0.13 and later the plugin follows the app's language, in English or Simplified
  Chinese: the suggestion card, the settings, and the plugin's name, description and listing
  page. Earlier Paseo versions show English as before.

## 0.2.4

- Suggestions work again on Paseo 0.13. Since that release the turn-ended event no longer carries
  the conversation, so the plugin saw every turn as the first one and stayed silent. It now reads
  the agent's recent messages from Paseo after each turn, which works on every supported version.

## 0.2.3

- Copy on the suggestion card now confirms with a brief check mark on the button instead of a
  toast. Screen readers on iOS and Android announce the copy.

## 0.2.2

- Added a README, so the npm package page describes the plugin and how to install it.

## 0.2.1

- The plugin process no longer climbs past 1 GB of memory on Node 24. It turns off V8's Maglev
  compiler, which kept recompiling Paseo's 11 MB message validator; a 3-minute load now peaks at
  277 MB instead of 2.2 GB. Node 22, where Maglev is already off, is unaffected.

## 0.2.0

- Added settings, opened from the ⋯ menu of Prompt suggestions under Settings → Plugins: whether
  every agent or only Claude agents get suggestions, and which model predictions run on: the latest
  Haiku, Sonnet or Opus, or a specific Claude model. The defaults, every agent and the latest Haiku,
  keep the earlier behaviour. Changes apply without reloading the plugin.
- Predictions no longer load your CLAUDE.md, rules or memory files, so your personal
  `~/.claude/CLAUDE.md` stays out of them and they use fewer input tokens. Your Claude Code
  settings still apply, including the sign-in, gateway or proxy set up there.
- At most two predictions run at once across all agents; the rest wait their turn within the
  same time limit and are dropped when the agent's next turn starts first.

## 0.1.0

First release.

- After each completed agent turn from the second exchange on, predicts your next message with
  Claude Haiku through the Claude Code CLI on the daemon host.
- Web and desktop: shows the suggestion as the message box placeholder; Tab in the empty box
  accepts it, typing dismisses it.
- iOS, Android and phone-sized web: shows a card below the last reply with Send and Copy.
- The suggestion disappears when the agent's next turn starts, or when it is closed or archived.
- Logs every outcome, including the model's reply when no suggestion is shown, to the plugin log.

[Unreleased]: https://github.com/961853266hyt/paseo-plugins/compare/prompt-suggestions-v0.3.0...HEAD
