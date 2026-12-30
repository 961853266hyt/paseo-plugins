<!-- npm shows this file; the Paseo registry shows OVERVIEW.md. The sections after Install repeat
OVERVIEW.md, so change both together. -->

# Prompt suggestions for Paseo

A [Paseo](https://paseo.sh) plugin that predicts the message you are likely to send next when an agent finishes a turn, and puts it one keystroke away.

On web and desktop the suggestion appears as the greyed-out placeholder of the agent's message box. Press Tab in the empty box to fill it in, then edit it or press Enter to send. Typing anything else dismisses it, and it disappears as soon as the agent starts its next turn. Where there is no Tab key, in the iOS and Android apps and on phone-sized web (a mobile browser or the installed web app), the suggestion appears instead as a small card below the agent's last reply, with Send and Copy buttons. Nothing is ever sent by itself.

After each turn, suggestions start from the second exchange of a conversation and only follow turns that completed. Type `/suggest`, or run Suggest my next message from the Command Center, to ask for one at any time. Subagents get none unless you turn them on, and no prediction is made while you are writing.

![The suggestion as the message box placeholder on desktop](https://raw.githubusercontent.com/961853266hyt/paseo-plugins/main/plugins/prompt-suggestions/assets/desktop-placeholder.png)

![The suggestion as a card on a phone](https://raw.githubusercontent.com/961853266hyt/paseo-plugins/main/plugins/prompt-suggestions/assets/phone-card.png)

## Install

From the [Paseo plugin registry](https://paseo.sh/plugins), which installs the reviewed version:

```bash
paseo plugin add 961853266hyt/prompt-suggestions
```

Or this npm package directly:

```bash
paseo plugin install npm:paseo-prompt-suggestions
```

Update it later with `paseo plugin update prompt-suggestions`. Plugins are trusted code: the server part runs on the daemon host and the client part runs inside the Paseo app.

To run a working copy of this repository instead:

```bash
paseo plugin install /absolute/path/to/paseo-plugins/plugins/prompt-suggestions
```

## Requirements

Requires Paseo 0.21.5 or later and, on the daemon host, the CLI of the provider that writes the suggestions, installed and signed in as Paseo already uses it. Claude Code must be 2.1.47 or later.

By default that is Claude Haiku through Claude Code, whichever agent you are talking to. Choose another provider and model to spend fewer credits, or none of your Claude usage:

| Provider | How a prediction runs | Tokens |
| --- | --- | --- |
| Claude Code, and providers that extend it | one `claude -p` run without tools or saved session | about 700 to 1,200 input |
| Codex, and providers that extend it | one ephemeral `codex exec` run | about 4,000 input, which Codex adds by itself |
| OpenCode, and providers that extend it | one `opencode run` with every tool denied, its session deleted afterwards | a few hundred input |
| Any other provider (ACP, Pi, ...) | off unless you allow helper agents | tens of thousands of input, and an archived agent is left behind |

Free and local models work through any of these, for example an OpenCode model served by Ollama. Custom providers you defined in Paseo keep their command and environment. A free tier can be slow or run out of quota; the prediction is then dropped.

The plugin shows its text in the app's language, English or Simplified Chinese.

## Settings

In Settings → Plugins, open the ⋯ menu of Prompt suggestions and choose Settings. The settings are shared by every client of the host:

- **Source**: Auto (default) and Custom model both predict with the model below. Native only suggests nothing, because Paseo does not expose the providers' own suggestions yet. Disabled turns the plugin off.
- **Provider**, **Model** and **Reasoning**: who writes the suggestion. Reasoning defaults to the lowest level. There is no fallback: if the chosen model fails, nothing else is tried.
- **Suggest after each turn**: turn it off to predict only with `/suggest`.
- **Allow helper agents**: lets providers without a tool-less CLI run predict through a background Paseo agent.
- **Suggest for**, **Excluded providers**, **Excluded directories** and **Suggest for subagents**: which agents get suggestions.
- **Keep each conversation on its provider**: only agents of the selected provider get suggestions, so no conversation crosses to another company.
- **Custom instructions**, **Language**, **Conversation characters sent** (500 to 30,000, default 6,000), **Timeout in seconds** (5 to 25, default 20) and **Predictions per hour** (0 means no limit).

The selects and switches are saved as you choose them; text fields with Save. The last line of the screen shows the outcome of the latest prediction, with its provider, model, time and tokens, or why it failed.

## What it sends and where

After a turn, the plugin takes the most recent part of the conversation and sends it to the **provider you selected**, which may not be the one the agent runs on. Choose Claude, the default, and conversations of Codex, OpenCode and other agents go to Anthropic; choose an OpenCode model and they go to whoever serves that model.

- Sent: your messages, the agent's messages, one line per tool call with its name and status, errors, and your custom instructions.
- Not sent: the agent's reasoning, tool arguments and results, and your CLAUDE.md, AGENTS.md, rules, memory, skills or MCP servers.
- Private keys, common API key and token formats, passwords in URLs and `password=...` style assignments are masked first. Pattern matching cannot catch every secret: exclude the providers or directories that must not be sent.
- The conversation is given to the model as data it must not take instructions from, and the run cannot use tools or change your project. A helper agent runs in an empty directory with every tool denied.
- The plugin log records provider, model, time and token counts, never the conversation or the suggestion.

Claude Code and Codex still use your own settings for sign-in and gateways. A prediction counts toward the usage of the chosen provider like any other request. At most two predictions run at once across all agents; the rest wait their turn, and one still waiting when the agent starts its next turn never runs.

## Limits

The web and desktop placeholder relies on how the Paseo app currently renders its message box, not on a plugin API. If a Paseo update changes that, the plugin falls back to the card. Suggestions are kept in the daemon's memory and are gone after a daemon restart.

The Codex and OpenCode runs depend on options of their CLIs (tested with Codex 0.177.4 and OpenCode 2.5.1); an older version may suggest nothing. The iOS and Android apps have not been tested with this version, only phone-sized web.

## Changes and license

See the [changelog](https://github.com/961853266hyt/paseo-plugins/blob/main/plugins/prompt-suggestions/CHANGELOG.md). Source: [961853266hyt/paseo-plugins](https://github.com/961853266hyt/paseo-plugins/tree/main/plugins/prompt-suggestions). MIT license.
