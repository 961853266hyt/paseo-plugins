# Changelog

## [Unreleased]

### Added

- Added a search field to the design menu: type to filter designs by name, Enter opens the first match

## [0.6.0] - 2026-12-22

### Added

- Added a phone view of the canvas on Paseo 0.20 and later: one artboard at a time, to click through a prototype, comment on its elements and send the comments to the agent; phone-sized browser windows use it too

### Changed

- Changed the canvas to open beside the agent's chat instead of in a tab behind it, on Paseo 0.19 and later; a canvas tab you moved stays where you put it ([#9](https://github.com/961853266hyt/paseo-plugins/issues/9))

### Fixed

- Fixed the Design pill making every client watch all agents, which sent each agent change to the app an extra time; on Paseo 0.20 and later it checks only the agent tabs on screen ([#12](https://github.com/961853266hyt/paseo-plugins/issues/12), thanks [@godigi](https://github.com/godigi))

## [0.5.0] - 2026-11-30

### Added

- Added a Properties panel with a tree of each artboard's named elements and the selected element's position, size, text and styles

### Changed

- Moved the Tweaks and Comments buttons from the toolbar into tabs along the top of the side panel, next to Properties
- Changed the toolbar to a single button that opens and closes the side panel

## [0.4.2] - 2026-11-27

### Added

- Added a close button to the side panel

### Changed

- Changed the Comment tool (C) to open the comments panel, and to restore the previous panel when you leave it
- Changed the Comments button to a comment icon with a badge counting open comments
- Moved side panel switching to the toolbar's Tweaks and Comments buttons
- Moved New design from the toolbar to the design menu

### Removed

- Removed the Comments and Tweaks tabs from the side panel

### Fixed

- Fixed middle-drag over an artboard not panning the canvas ([getpaseo/paseo#9674](https://github.com/getpaseo/paseo/issues/9674))

## 0.4.1

- Agents in a workspace that uses the canvas get a **Design** pill above the chat composer, which
  opens that agent's Design tab.

## 0.4.0

- A **Design** entry in the sidebar opens a home screen. The left side starts a new design: tabs
  for prototype or other, a wireframe or high-fidelity choice for prototypes, and a composer with
  the brief, a project chip and a round ↑ button that starts a new agent on it and opens its chat
  and canvas. The right side shows recent designs from every project as live thumbnails of their
  first artboard; opening one goes to the agent that drew it, or the latest one in that folder.
- design_create records the agent that made each design in design/canvas.json.
- In the design menu, a design's rename and delete moved into one ⋯ button, which also has
  **Export**: it downloads the design as `<name>.zip`, laid out as under `design/` (the design's
  folder, plus shared files its pages use, such as `systems/`). Unzipped into another workspace's
  `design/` folder it shows up on that canvas; its pages also open in a browser as they are.
- **Import design…** (in the design menu, on the empty canvas, and on the home screen under the
  composer's **+** or by dropping the zip anywhere on it) unpacks such a zip into the
  workspace's `design/` folder and opens it. A taken name gets `-2`, `-3`…;
  shared files the workspace lacks are added, and ones it has with other contents are kept and
  named in the notice. Entries that would leave the folder, links that lead out of `design/`, and
  zips over 50 MB unpacked are refused. Desktop and web apps only.

## 0.3.0

- Hovering a tweak shows what it drives: every element it reaches is outlined on all artboards,
  the rest fades, a tag names the CSS property, and each artboard's label counts its elements.
  Each tweak says how many elements on how many artboards it reaches (from the pages' own CSS,
  shorthands and variables built from other variables included). Hovering an element on an
  artboard lights up the tweaks that drive it.
- The design picker is a menu in Paseo's style. Hovering a design shows rename and delete, both
  done in the row: renaming edits the title in design.json, deleting asks in the row and moves the
  folder to design/.trash/, from where it can be moved back.
- The plugin page shows a 30-second demo video instead of three screenshots, and the overviews
  no longer repeat the screenshots the page already shows.

## 0.2.0

- **Move** (V) selects and drags named elements, with arrow-key nudges, and drags artboards by
  their title. Element moves are written to the element's inline style by its data-dc-id, and an
  artboard's position to design.json; Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes.
- **Hand** (H) pans anywhere, over the artboards too. **Browse** is now **Preview** (P).
- A move is refused, and the page reloaded, when the agent changed the page in the meantime.
- Double-click text in Move (or press Enter on a selection) to edit it in place. Only the changed
  characters are written back, so entities and whitespace around them stay; the edit is refused
  when the page's source doesn't have the text the canvas shows. Undo and redo cover it.
- **Tweaks**: agents declare controls in design.json (color, range, toggle, select), each driving
  a CSS variable. The Tweaks panel changes every artboard live and saves the values to tweaks.json
  and tweaks.css. Reset goes back to the defaults; Write into design and Ask the agent for tweaks
  hand the rest to the agent. New tool `design_set_tweaks`,
  and `design_read` lists the values.
- `design/README.md` is updated when it is an older copy of the guide.
- A local stylesheet that doesn't exist yet no longer shows a policy error, and the page reloads
  once the file appears.

## 0.1.1

- The overviews now say how a design's own code can still reach the network (by navigating its
  frame, or with markup before `<head>`), ask you to open only designs you trust, and describe
  more precisely which paths the plugin refuses.

## 0.1.0

First release.

- A **Design** tab for each agent shows a workspace's designs as HTML artboards, side by side,
  with zoom, pan, fit and a layout grid. It reloads an artboard when the agent changes its files.
- **Comment** mode picks an element and pins a numbered comment to it; **Send to the agent** hands
  every waiting comment over in one message, and the agent marks them resolved with a note.
- Start a design from the empty canvas, from `/canvas <brief>` in the chat, or open the canvas from
  the Command Center.
- Agents get `design_create`, `design_list`, `design_read` and `design_resolve_comments`.
- Web and desktop app, Paseo 0.14 or later, in English or Simplified Chinese.

[Unreleased]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.6.0...HEAD
[0.6.0]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.5.0...design-canvas-v0.6.0
[0.5.0]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.4.2...design-canvas-v0.5.0
[0.4.2]: https://github.com/961853266hyt/paseo-plugins/compare/design-canvas-v0.4.1...design-canvas-v0.4.2
