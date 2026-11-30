<!-- npm shows this file; the Paseo registry shows OVERVIEW.md. The sections after Install repeat
OVERVIEW.md, so change both together. -->

# Image markup for Paseo

A [Paseo](https://paseo.sh) plugin to annotate chat images. Image markup lets you mark up a screenshot before you send it to an agent, without leaving Paseo: draw on it, point at things, hide secrets, crop it, and the result lands in your message box.

Paste or attach an image, click its thumbnail in the message box to open it, and press **Annotate** just below the image. The same button appears on images in sent messages and in the agent's replies.

The editor has:

- **Pen** (P), **Arrow** (A), **Rectangle** (R), **Circle** (O), **Line** (L) and **Text** (T), picked from the tool button, in six colors, picked from the color button, and three sizes. Text goes where you click; Enter finishes it, Shift+Enter starts a new line.
- **Blur** (B) pixelates a region into coarse blocks, so passwords, tokens and names cannot be read back.
- **Crop** (C) keeps the region you drag; a click with the tool clears the crop.
- 1–6 pick a color and [ / ] change the size.
- Undo and redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z), Copy to the clipboard (Ctrl/Cmd+C), and Download as PNG (Ctrl/Cmd+S).
- Zoom with the scroll wheel, a trackpad pinch, Ctrl/Cmd+plus and minus or the zoom buttons; Ctrl/Cmd+0 fits the image again. Drag with the middle mouse button to move around.
- The toolbar sits below the image.
- **Annotate images directly** (Settings > Plugins > Image markup) opens the editor as soon as you click a chat image, skipping the viewer.

**Add to message** (Ctrl/Cmd+Enter) puts the marked-up PNG, at the image's full resolution, into the message box of the chat it came from. When you opened an image from the message box, **Replace the original** (on by default) also removes the unmarked one. Images from sent messages and replies are added as a new attachment. Escape closes the editor without changes.

![The editor with an arrow, a label, a box, a blurred line and a crop](https://raw.githubusercontent.com/961853266hyt/paseo-plugins/main/plugins/image-markup/assets/editor.png)

![The agent describing the annotated screenshot](https://raw.githubusercontent.com/961853266hyt/paseo-plugins/main/plugins/image-markup/assets/agent-reply.png)

## Install

From npm:

```bash
paseo plugin install npm:paseo-image-markup
```

Or straight from the repository:

```bash
paseo plugin install git:961853266hyt/paseo-plugins:plugins/image-markup
```

Update it later with `paseo plugin update image-markup`. Plugins are trusted code: this one runs inside the Paseo app, plus a small server part on the host that stores its setting.

## Requirements

Requires Paseo 0.12 or later, in the web app or the desktop app. On Paseo 0.13 or later the plugin shows its text in the app's language, English or Simplified Chinese; earlier versions show English.

## What it reads and sends

Everything runs in the app on your device. The plugin reads the image the viewer shows and hands the result to the message box as if you had pasted it, so the app stores and sends it like any pasted screenshot. Its small server part only stores the plugin's setting on the host; the plugin sends nothing anywhere itself.

## Limits

- Web and desktop only. The iOS and Android apps do not run it.
- Paseo has no plugin API for composer attachments, so the plugin works with the app's page: the image viewer, the message box and its image thumbnails. A Paseo update that changes them can break it until the plugin is updated.
- The message box takes the image only while the host is connected and voice input is off, as with a normal paste.
- An image hosted on another site opens only if that site allows it (CORS); attachments and pasted screenshots always do.
- Paseo shows images in sent messages only in the window that sent them, so after a reload only the agent's images and the message box can be annotated.
