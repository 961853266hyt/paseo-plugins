# Changelog

## [Unreleased]

## [0.3.1] - 2026-12-03

### Fixed

- Fixed pen strokes on the macOS desktop app getting a straight line from the image's top-left corner ([#11](https://github.com/961853266hyt/paseo-plugins/pull/11), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))

## [0.3.0] - 2026-12-01

### Added

- Added Circle (O) and Line (L) tools ([#7](https://github.com/961853266hyt/paseo-plugins/pull/7), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))
- Added zoom to the editor: scroll wheel, trackpad pinch, Ctrl/Cmd+plus, minus and 0, and zoom buttons; the middle mouse button moves the zoomed image ([#7](https://github.com/961853266hyt/paseo-plugins/pull/7), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))
- Added an Annotate images directly setting that opens the editor as soon as you click a chat image ([#7](https://github.com/961853266hyt/paseo-plugins/pull/7), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))

### Changed

- Changed the tool and brush size buttons to one button each showing the current choice, which opens the others

### Fixed

- Fixed the editor keeping the previous version's styles after a plugin update until the app was reloaded ([#7](https://github.com/961853266hyt/paseo-plugins/pull/7), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))
- Fixed images the viewer paints through a stylesheet not opening in the editor ([#7](https://github.com/961853266hyt/paseo-plugins/pull/7), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))

## [0.2.0] - 2026-12-01

### Added

- Added editor shortcuts: 1–6 pick a color, [ and ] change the size, Ctrl/Cmd+C copies and Ctrl/Cmd+S downloads; button tooltips show them

### Changed

- Changed the color buttons to one button showing the current color, which opens the other five
- Moved the editor toolbar and the Annotate button below the image, clear of the macOS window buttons ([#6](https://github.com/961853266hyt/paseo-plugins/issues/6), thanks [@benjaminfrombe](https://github.com/benjaminfrombe))

## 0.1.0

First release.

- An **Annotate** button on the app's image viewer opens any chat image, from the message box, a
  sent message or an agent's reply, in an editor with pen, arrow, rectangle, text, blur and crop
  tools, six colors, three sizes, undo and redo.
- **Add to message** puts the marked-up PNG into that chat's message box and, for an image from
  the message box, can replace the original. Copy and Download are there too.
- Web and desktop app, Paseo 0.12 or later, in English or Simplified Chinese on Paseo 0.13.

[Unreleased]: https://github.com/961853266hyt/paseo-plugins/compare/image-markup-v0.3.1...HEAD
[0.3.1]: https://github.com/961853266hyt/paseo-plugins/compare/image-markup-v0.3.0...image-markup-v0.3.1
[0.3.0]: https://github.com/961853266hyt/paseo-plugins/compare/image-markup-v0.2.0...image-markup-v0.3.0
[0.2.0]: https://github.com/961853266hyt/paseo-plugins/compare/image-markup-v0.1.0...image-markup-v0.2.0
