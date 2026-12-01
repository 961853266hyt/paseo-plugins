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

## Releases

- Each plugin is versioned on its own: `plugins/<id>/package.json`, its `CHANGELOG.md`, and a tag `<id>-v<version>`. The root `package.json` only sets up the workspace.
- To release: raise the version, rename `[Unreleased]`, run `npm run typecheck`, `npm test` and `npm publish --dry-run` in the plugin's directory, commit, tag, push the commit and the tag. Update `README.md` (npm shows it) and `OVERVIEW.md` (the registry shows it) when behaviour changes; install commands go in the README only, the registry rejects them in an overview.
- `npm publish` is run by the maintainer in a terminal: the account confirms writes with a passkey, and from a script npm fails with `EOTP`. A `404 Not Found - PUT` means the npm login expired (`npm login --auth-type=web`).
- The registry checks npm twice a day and opens an update for review on its own.
- Releases don't touch the root `package-lock.json`. When a plugin is added or its dependencies change, regenerate it from a clean checkout with `npm install --package-lock-only` so `npm ci` keeps working.

## Adding a plugin

Create `plugins/<id>/` with `paseo plugin init`, give it a `package.json` without `"private": true`, an `OVERVIEW.md`, a `README.md`, a `CHANGELOG.md` and a license, and add it to the table in the root README. Publish it to npm, then submit it through the registry form at https://github.com/getpaseo/plugins.
