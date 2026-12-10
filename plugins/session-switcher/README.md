<!-- npm shows this file; the Paseo registry shows OVERVIEW.md. The sections after Install repeat
OVERVIEW.md, so change both together. -->

# Session switcher for Paseo

> **Deprecated.** Paseo 0.20 and later has its own switcher ([getpaseo/paseo#12116](https://github.com/getpaseo/paseo/pull/12116)), so this plugin will not be developed further.

A [Paseo](https://paseo.sh) plugin. Session switcher brings Cmd+Tab to agent sessions. Hold **Option** and press **Tab** to go back to the session you were just looking at; keep holding Option and press Tab again to reach older ones, then let go to open the one selected. In the Windows and Linux desktop app the shortcut is **Ctrl+Tab**.

Each row shows the session's title, its workspace, its status with the sidebar's colored dot, the project's icon, and when you last viewed it. Sessions you have not opened on this device follow the ones you have, most recently active first.

While the switcher is open:

- **Tab** or **↓** moves down, **Shift+Tab** or **↑** moves up.
- Releasing the modifier, **Enter** or a click opens the selected session; in the list, moving the pointer over a row selects it.
- **Escape** or a click outside closes it without switching.

A quick press and release switches straight to the previous session without drawing anything. **Switch session** in the Command Center opens the switcher without a shortcut; it then stays open until you pick a session.

Settings → Plugins → Session switcher has:

- **Shortcut**: Option/Alt+Tab or Ctrl+Tab.
- **Style**: a list, a wheel, or a focus or depth stack of cards. Scrolling turns the wheel and the stacks.
- **Order**: last viewed on this device, or last activity.
- **Sessions shown**: 2 to 15.

## Install

From the repository:

```bash
paseo plugin install git:961853266hyt/paseo-plugins:plugins/session-switcher
```

Update it later with `paseo plugin update session-switcher`. Plugins are trusted code: this one has only a client part, which runs inside the Paseo app.

## Requirements

Requires Paseo 0.15 or later, in the web app or the desktop app. Text follows the app's language, English or Simplified Chinese.

## What it reads and sends

The plugin reads your hosts' agent list through Paseo's plugin API, and the page to see which session is on screen. The sessions you viewed and your settings stay in the app's local storage on your device. It has no server part and sends nothing anywhere.

## Limits

- Web and desktop only. The iOS and Android apps do not run it.
- Paseo has no plugin API for keyboard shortcuts, overlays or navigation, so the plugin works with the app's page: the route, workspace tabs and sidebar rows. A Paseo update that changes them can break it until the plugin is updated.
- In a browser on Windows or Linux, the system or the browser takes Alt+Tab and Ctrl+Tab; use the Command Center entry there.
- Holding Alt also shows the sidebar's workspace numbers, as it does without the plugin.
