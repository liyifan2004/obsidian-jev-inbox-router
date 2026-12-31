# JEV Inbox Router

**English** | [简体中文](README.md)

<p align="center"><b>Uses JEV to decide "which category does this note belong to", then routes it to the matching folder. It never writes any content for you.</b></p>

[![Release](https://img.shields.io/github/v/release/liyifan2004/obsidian-jev-inbox-router?style=flat-square)](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Obsidian plugin](https://img.shields.io/badge/Obsidian-Plugin-purple?style=flat-square)](https://obsidian.md)

## Features

- **[Categories & destinations](docs/user-guide.en.md#what-it-does)**: six configurable categories (A Permanent knowledge / B Product ideas / C To research / D To-do / E Reference material / F Should be deleted), each with its own target folder.
- **[How results are presented](docs/user-guide.en.md#how-results-are-presented)**: status bar suggestion, in-note judgment block, Dataview-aggregatable frontmatter.
- **[Suggest mode](docs/user-guide.en.md#suggest-mode-default)**: by default nothing moves until you click "Accept".
- **[Organization presets](docs/user-guide.en.md#organization-presets)**: six built-in category schemes (Minimal Inbox / PARA / Zettelkasten / GTD / Johnny Decimal / LYT).
- **[Auto-routing](docs/user-guide.en.md#usage)**: batch-process the inbox with a configurable delay and confirmation.
- **[Safety boundaries](docs/user-guide.en.md#safety-boundaries)**: never deletes files; double gate before auto-move; auto-routing off by default.

## Installation

JEV Inbox Router has been submitted to the Obsidian community plugin directory and is currently under review. Until it is approved, please use the manual installation below.

Manual installation (requires **Obsidian 1.13.0 or later**): download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases/latest), drop them into `.obsidian/plugins/jev-inbox-router/`, then reload Obsidian.

On first use, paste your TypeSafe API key into the settings page ([get one here](https://console.typesafe.ai/settings/keys)).

## Documentation

- [User guide](docs/user-guide.en.md) — the full story: usage, configuration, safety boundaries, known limitations
- [Changelog](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases)
- [Issue tracker](https://github.com/liyifan2004/obsidian-jev-inbox-router/issues)

## Network usage

| Item | Details |
|---|---|
| Remote service | `POST https://api.typesafe.ai/v1/systemone` (configurable in settings for a self-hosted proxy) |
| Purpose | Classify the note to choose a destination; never generates or rewrites content |
| What is sent | Note title, vault path, the first 4200 and last 1800 characters of the body (up to 6000), your own frontmatter, category names and criteria descriptions, and the API key in the request header |
| What is not sent | The decision block and `jev-*` frontmatter fields written by the plugin |
| How to turn it off | Clear the API Key, or keep Auto routing off (the default) and run no routing commands; the plugin then makes no network requests |

## License

[MIT](LICENSE)
