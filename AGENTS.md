# AGENTS.md

## Changelogs

Each plugin keeps its own `plugins/<id>/CHANGELOG.md`, written to [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

- Newest first. Unreleased changes go under `## [Unreleased]` at the top.
- On release, rename `[Unreleased]` to `## [x.y.z] - YYYY-MM-DD` and start a new empty `## [Unreleased]`.
- Group entries under these headings, in this order, and leave out empty ones: `### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, `### Security`.
  - Added: new features.
  - Changed: changes to existing behavior or UI.
  - Deprecated: features that will be removed later.
  - Removed: features taken out.
  - Fixed: bug fixes.
  - Security: fixes for vulnerabilities.
- One line per entry, starting with a past-tense verb that matches the heading (Added…, Changed…, Moved…, Removed…, Fixed…).
- Write for users: what changed for them, not how the code changed. Leave out refactors, tests and internal changes.
- Link the issue or PR when there is one, e.g. `([getpaseo/paseo#9674](https://github.com/getpaseo/paseo/issues/9674))`.
- Keep link definitions at the bottom of the file, using the plugin's tags (`<id>-v<version>`):

  ```markdown
  [Unreleased]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.4.1...HEAD
  [0.4.1]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.4.0...design-canvas-v0.4.1
  ```

Entries written before this rule keep their old format; don't rewrite them unless asked.
