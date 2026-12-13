<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Antigravity Max Logo" />
  <h1>Antigravity Max (<code>agy-max</code>)</h1>
  <p><strong>All-in-one flagship native workbench for Antigravity 2.0 — fully adapted for the latest Antigravity (2.35.1+)</strong></p>
  <p>Lightweight core + separate plugin repository (11 plugins, install only what you use) / Optional managed <code>agy-fast</code> accelerator / Native Side Panel File Tree / Codex-style workflow suite &amp; PowerSlider / Dual-ring quota &amp; 53-week dashboard / Multilingual UI / Optional: curated &amp; custom HD wallpaper themes and no-TUN proxy</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/wangbingnan136/agy-max/releases"><img src="https://img.shields.io/github/v/release/wangbingnan136/agy-max?label=Release&color=4f46e5" height="20" alt="Release" /></a>
    <a href="https://github.com/wangbingnan136/agy-max/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/wangbingnan136/agy-max/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/wangbingnan136/agy-max?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.35.1+-0f172a" height="20" alt="Antigravity 2.35.1+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-macOS%20(Tested)%20%7C%20Win%20%2F%20Linux%20(Untested)-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p>
    <a href="README.md">Chinese (zh-CN)</a> |
    <strong>English</strong>
  </p>
  <p>
    <a href="#account-safety">Account Safety</a> |
    <a href="#credits--open-source-origins">Credits &amp; Origins</a> |
    <a href="#screenshots">Screenshots</a> |
    <a href="#features">Features</a> |
    <a href="#installation">Installation</a> |
    <a href="#configuration">Configuration</a> |
    <a href="#changelog">Changelog</a>
  </p>
</div>

v1.6.0 moves to **Plugin API 4** (a fully plugin-agnostic core with all 11 signed plugins auto-upgrading to `v3.0.0`), adds a built-in top-bar **Mobile Link** tab, and redesigns **Settings** into an online-searchable **Plugin Marketplace**. [Full v1.6.0 release notes](docs/releases/v1.6.0.md#english)

Colab SSH hosts: use Colab as a temporary SSH GPU host with its workspace, checkpoints and results persisted on Google Drive. Shutdown is manual by default. [Setup and runtime recovery guide (Chinese)](docs/colab-workspace.md).

<p align="center">
  <img src="docs/images/en/usage-overview.png" alt="Usage overview" width="100%" />
</p>

> **Vision &amp; Open-Source Credits**: `Antigravity Max` is independently maintained as an all-in-one batteries-included workbench for Antigravity 2.0. Its debugging attachment and telemetry foundation are derived from [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) (MIT), its optical themes and workbench UX draw inspiration from [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism), and it ships with [INK-Q/agy-fast](https://github.com/INK-Q/agy-fast) (MIT) enabled out of the box with a one-click toggle to turn it off anytime. See [Credits &amp; Open-Source Origins](#credits--open-source-origins) below.

---

## Account Safety

A common question is whether installing this plugin could get a Google account banned. Here is how it actually works: **this plugin does not run any reverse proxy and does not touch Google's account or anti-abuse policies.**

- **No API reverse proxy, relay, or account pooling**: `Antigravity Max` runs purely on your own machine to enhance the official desktop client UI and workflow. It never exports your Google session, tokens, or quota to expose an API, relay traffic to external tools, share accounts, or bypass rate limits.
- **Official client communication stays untouched**: All model requests continue to go straight from the official Antigravity client to Google's official servers. The plugin does not tamper with authentication protocols or model transport headers.
- **Data handling**: Usage statistics, full-text search and the file tree run locally; conversation content is never sent to third-party AI services.
- **Standalone Proxy (No-TUN)**: Simply routes your local Antigravity client through your own local HTTP/SOCKS5 network proxy (just like a system proxy or Clash/Shadowrocket)—it is **not** an API reverse proxy.
- **100% MIT open source**: Every line of code is auditable in this repository, and uninstalling restores the stock client cleanly.

---

## Credits &amp; Open-Source Origins

`Antigravity Max` builds openly upon great community projects—thank you to their creators and contributors:

| Upstream Repository | Relationship &amp; Scope | License &amp; Notes |
| --- | --- | --- |
| **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)** | **Core foundation**: Local CDP attachment, read-only SQLite/JSONL session telemetry &amp; 53-week dashboard, multilingual base, session branching &amp; inline editing, OS-keyring multi-account switching, no-TUN proxy, and WSL2 bridge | MIT License (installing `agy-max` automatically pauses `agy-powertools` and migrates saved settings &amp; accounts) |
| **[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)** | **Optical &amp; workbench inspiration**: Light/dark optical palettes, scene presets, liquid vial context indicator, reasoning effort slider, code-block folding, inline step diffs, chat folders, and mascot concepts | Clean-room MIT implementation inspired by public feature specs (see [docs/PRISM_COMPATIBILITY.md](docs/PRISM_COMPATIBILITY.md)) |
| **[INK-Q/agy-fast](https://github.com/INK-Q/agy-fast)** | **Built-in default accelerator**: Bundles `batch_search`, `apply_edits`, `quick_outline`, `read_slices`, `run_checks`, and `SessionStart` workspace snapshots to cut LLM round trips and token usage | MIT License (deployed by the Managed agy-fast plugin; toggle off anytime in Settings) |
| **[imhanjie/agy-theme-pure](https://github.com/imhanjie/agy-theme-pure)** | **Native polish &amp; runtime patterns**: CDP `Fetch` in-memory `/main.js` hook for OS context-menu i18n, `Codex` / `Claude Code` `light-dark()` palettes &amp; font smoothing, live `contextWindowUsage.tokenGroups` breakdown, 12s plain cold-start reopen guard, Korean (`ko`) catalog, native Settings portal, and SQLite WAL `immutable=1` fallback | MIT License |
| **[baocode-dev/baocode](https://github.com/baocode-dev/baocode)** | **Chat interaction design reference**: the nested `/btw` side-chat tree (child chats indented under their parent), inline image chips in the composer (numbered, with hover preview and model index mapping), and other chat interactions | GPL-3.0 (design reference only; implemented independently inside the Antigravity client) |

On top of these foundations, `Antigravity Max` adds an **under-card Git &amp; telemetry status strip, inline dual-ring quota &amp; wavy breakdown popover, 1:1 Codex spring-physics PowerSlider, long-paste file attachments, millisecond local + SSH full-text session search (`Cmd+Opt+F`), active-sessions bell &amp; sidebar `Priority` view, persistent `/goal` tracker, top-bar SSH server tabs, full tool-chain Markdown export, and external editor `line:col` jump**. Thanks also to the [LINUX DO](https://linux.do) community for tooling discussions and open-source ecosystem inspiration.

---

## Screenshots

Screens from the v1.4.7 components with sample hosts, files and usage data.

<table>
  <tr><th>Server manager</th><th>Select skills to sync</th></tr>
  <tr><td><img src="docs/images/en/server-manager.png" alt="Server manager" width="100%" /><p>Check GPU, free memory, disk space and recent conversations before choosing a server.</p></td><td><img src="docs/images/en/skill-sync.png" alt="Select skills to sync" width="100%" /><p>Compare local and remote skills by content. Select missing skills in one click and review before copying.</p></td></tr>
  <tr><th>Add an SSH server</th><th>Browse remote files</th></tr>
  <tr><td><img src="docs/images/en/add-server.png" alt="Add an SSH server" width="100%" /><p>Set the host, port, user, sign-in method and optional jump host in one form.</p></td><td><img src="docs/images/en/remote-tree.png" alt="Browse remote files" width="100%" /><p>Expand a project directory in the SSH window. Open folders refresh while the File Tree is visible.</p></td></tr>
  <tr><th>Preview remote source</th><th>Module settings</th></tr>
  <tr><td><img src="docs/images/en/remote-preview.png" alt="Preview remote source" width="100%" /><p>Open a file to preview it. The toolbar offers editing, attaching it to a chat and downloading it.</p></td><td><img src="docs/images/en/module-settings.png" alt="Module settings" width="100%" /><p>Six modules start enabled. Select a card for its settings, or install Themes and the standalone proxy when needed.</p></td></tr>
  <tr><th>Theme gallery</th><th>Follow-up suggestions</th></tr>
  <tr><td><img src="docs/images/en/theme-gallery.png" alt="Theme gallery" width="100%" /><p>Choose the native look, four light/dark palettes or a custom wallpaper. Auto fit keeps the entire photo visible on ultrawide screens.</p></td><td><img src="docs/images/en/reply-suggestions.png" alt="Follow-up suggestions" width="100%" /><p>Click a suggestion to fill the composer. Other choices stay visible while you edit the draft.</p></td></tr>
</table>


---

## Features

Six modules are installed by default. The two optional modules are Themes and Standalone Proxy. Manage them under **Antigravity Max → Settings**.

### Core

- **Lightweight core + separate plugin repository (11 plugins)**: The core package no longer carries any plugin; plugins live in [agy-max-plugins](https://github.com/wangbingnan136/agy-max-plugins) and are released on their own. A fresh install has only the core; the Modules tab installs the recommended set (Telemetry, Chat Flow, Workspace Navigation, Localization, Memory Guard) in one click or plugins one by one. Each package's release signature is verified before install, each version runs from its own directory, and a version that fails to start rolls back. Offline, import a single plugin package or the full offline collection. Uninstalling stops the plugin before deleting its files and either keeps its settings (restored on reinstall) or purges them; unfinished cleanup is shown as pending and can be retried. After upgrading the core, installed plugins are switched to versions built for it automatically. Developer directories load only when mounted explicitly.
- **Fully adapted for the latest Antigravity (`2.35.1+`, including the latest `2.40.0`)**: Seamlessly aligned with the newest client sidebar pinning internals, router transition lifecycle, and native `sidePanelV2` architecture with zero cold-start white-screen issues; includes Windows + WSL2 (NAT / Mirrored) compatibility support.
- **Desktop Pet (optional plugin)**: A pixel puppy you can chat with anytime; it watches the progress of connected windows and alerts you outside the quiet hours you set. Its memory and notes stay in its own workspace and survive uninstalling the plugin.
- **Managed `agy-fast` (optional plugin)**: Installing the Managed agy-fast plugin deploys and enables `agy-fast` (batched search, symbol outlines, atomic multi-file edits, concurrent checks, and startup snapshots); toggle it off anytime in Settings while keeping custom `*.local.md` rules. Uninstalling the plugin removes only the managed copy; your own `agy-fast` install is left alone.
- **One-click in-app updates**: Check for updates, read the release notes, and auto-update from `Settings -> Updates` (falling back to the Releases Atom feed when the GitHub API rate-limits); packages are SHA-256 verified and roll back automatically if startup fails.

### Default modules

- **Telemetry & Quota: context, dual-ring quota, speed sparkline, and local usage dashboard**: Shows an inline Codex-style 5h / weekly quota ring (including a dual-ring mode) and wavy breakdown popover next to the model selector, plus a live context ring (cache reuse, compaction count, Orchestrator per-model bars) and speed dial (decode-phase `tok/s`, 14-request speed sparkline, TTFT, model/tool time, and estimated cost with compact token units and estimated costs in USD or CNY (with a daily USD/CNY exchange rate), and `CHECKPOINT` compaction token accounting) below the composer; a cache warmth pill estimates how long the cache of each model stays warm from its observed hits, and optional keep-alive (off by default) pings recently active idle conversations before the cache expires and can run `/compact` while it is still warm; parses native `update_steps` checklists in the right Overview panel; and opens a 53-week heatmap, per-request log, cache anomaly alerts, error copy, and quota estimates under **Plugins -> Antigravity Max**.
- **Telemetry & Quota: stall hint, low-quota alerts, and auto-compact**: When a running task makes no new step for the set time (default 5 minutes), a composer hint shows the last step and last error with copyable diagnostics; any quota pool below your threshold alerts once per cycle; Overview breaks spend down by project (subagents roll up); chat errors come with a plain-language category and advice; an optional auto-compact threshold runs native `/compact` after the reply once context reaches it (off by default).
- **Chat Flow: branch, edit, move, and PowerSlider**: Fork full-history sessions (including subagent chats), revise sent messages in place, drag sidebar conversations between projects or drop one onto the composer to insert a native `@` mention, fold or detach `/btw` side questions, and choose between previewable inline chips, private `pasted-N.txt` attachments, and regular pasting for long text, and locally convert attached Word / Excel / PPT / large PDF / CSV files into structured Markdown or lossless on-disk spill indexes (preserving original files, full Markdown, per-sheet CSVs, and embedded images) to prevent oversized payload disconnects; includes a 1:1 Codex two-stage spring-physics PowerSlider with per-model effort memory, alongside full Markdown export, `/goal` bar, `[Image #N]` inline image chips, narrow-window Overview pinning, code-block folding, inline step diffs, pragmatic coding mode, and `/code-review`.
- **Workspace & Navigation: Codex-style workflow suite**: Millisecond full-text search across local and SSH transcripts (`Cmd+Opt+F` / `Ctrl+Alt+F` jumping straight to matched turns with one-click code/command copy), an active-sessions bell next to the titlebar conversation picker with a persisted sidebar `Priority` running/unread list, one-click archived chats manager, project pinning, and a non-locking composer Git status &amp; read-only Unified Diff pill (`+X / -Y`).
- **Workspace & Navigation: native Side Panel File Tree and external editor jump**: Integrates a **File Tree** entry and persistent tab right inside Antigravity's native right Side Panel (filter project files, preview code / images / `.ipynb` notebooks, edit text files in place and save with `Cmd+S`, or pick and mount recent folders when no workspace is linked); right-click file links or File Tree rows to attach to chat, jump to exact `line:col` anchors in `Cursor` / `VS Code` / `Windsurf` / `Zed` / `Kiro` (falling back to the system text editor when none is installed), reveal in folder, or copy paths (including Windows LAN NAS / SMB shares).
- **Workspace & Navigation: Diagnostics tab**: The Max Diagnostics tab lists chats that exist on disk but are missing from the sidebar (open or copy as Markdown), checks every MCP server for config errors, launch commands and load state with a per-server on/off switch, and runs a client update guard that snapshots the conversation index daily and reports missing chats after an Antigravity update.
- **Localization & Marketplace i18n**: Localizes panels, common menus, system context menus, slash command descriptions, permission dialogs, model descriptions, settings, and Swarm iframes in six languages (Simplified Chinese, Traditional Chinese, Cantonese, English, Japanese and Korean), and translates English marketplace descriptions with a local cache, while leaving chat messages and code blocks untouched.
- **Memory Booster & Guard**: An under-composer memory pill shows how much memory the Antigravity processes use and opens the **Memory** tab. One click collects unused JavaScript objects across all connected debug targets and removes verified orphan processes without touching idle SQLite WAL files, inflating sidecar RSS or interrupting running tasks. The **Memory** tab lists the largest processes; when the language server (`language_server`) grows too large, Deep Restart restarts it once every conversation and background task is idle, with a 10-minute cooldown.
- **Top-Bar SSH Server Tabs**: The server bar at the top of the window lists the local machine and each SSH server. Click a tab to switch to that native remote window at the same position and size; closing a tab keeps its remote service running. Use **+ SSH** to pick a host from `~/.ssh/config`, or paste an `ssh` command to connect and pin it. A password in the pasted command is used once to install a public key and is never stored; on the first connection to a server its host key fingerprint is shown first, and the password is sent only after you confirm it. If a server cannot reach Google, it uses the desktop connection through an SSH tunnel, so keep the desktop online while it does. Supported Linux hosts without Node.js 22.13+ get a user-local copy, and Max and its settings are synced. Tab badges distinguish account mismatches, **Max update** (updatable in place without restarting the remote server) and **Server update**.

### Optional modules (not installed by default)

- **Themes: curated palettes &amp; custom HD wallpaper**: Four light/dark adaptive themes (`Aurora Glass`, `Vesper Gold`, `Kanagawa Wave`, `Everforest Mist`) with ambient horizon lighting, frosted message bubbles, recessed code blocks, and a glowing composer, plus local HD image upload (PNG / JPG / WebP) with automatic palette extraction, visibility, and backdrop blur sliders (see [docs/PRISM_COMPATIBILITY.md](docs/PRISM_COMPATIBILITY.md)).
- **Live Burn Meter**: Live rolling numbers on the three Overview cards (requests, total tokens, cost). Values tick with streaming estimates while a reply is generating, cost shows 3 to 5 extra decimal places, and each request is settled against its real usage when it ends. Background chats and subagents on the same computer are counted within a second (SSH remote windows keep the existing polling). Settlements play particle and COMBO effects; when the OS asks for reduced motion or Eco styles are on, effects pause and Settings explains why, with a one-click way to turn Eco styles off (PR #137, #138, thanks @ZhuAndiliba).
- **Standalone Proxy (No-TUN)**: Antigravity 2.39+ already reads the macOS/Windows system proxy automatically. Install on demand only for a per-app HTTP/SOCKS5 proxy without enabling the system proxy, Linux/older versions, connectivity testing, or optional `GODEBUG=http2client=0` to ease idle EOF disconnects.

---

## Installation

> Requirements &amp; platform support: Fully adapted for the latest Antigravity (`2.35.1+`, installed and started at least once). Release CI runs the tests and package build on macOS, Linux and Windows, including PowerShell install and uninstall on Windows. Desktop UI testing is primarily on macOS. Uses local Node.js `>= 22.13` or falls back to Antigravity's bundled `agy-node`. No `npm install` or admin privileges needed. Existing `agy-powertools` setups are migrated seamlessly, and pre-existing standalone `agy-fast` setups are preserved safely.

### Option 1: One-line prompt for your Agent (recommended)

Click the copy button on the right and paste this directly into Antigravity (or Claude Code / Codex):

```text
Please install Antigravity Max from https://github.com/wangbingnan136/agy-max : read docs/INSTALL_AGENT.md first, run the unified installer without closing my active window, keep my existing chats and settings intact, and verify the installed version when done.
```

See [Agent installation guide](docs/INSTALL_AGENT.md) for details.

### Upgrading from v1.4.4 or earlier: one-line prompt

To upgrade from v1.4.4 or earlier to v1.4.7, download the release ZIP, extract it and install over your current copy once. Older updaters cannot validate the bundled document component. Users on v1.4.5 and v1.4.6 can use the in-app update. You can paste the following prompt into your agent.

```text
Please upgrade Antigravity Max to the latest version (https://github.com/wangbingnan136/agy-max): download the latest ZIP from Releases and extract it, read docs/INSTALL_AGENT.md in the repository first, then install over the existing copy with the unified installer. Do NOT uninstall first. Keep my existing chats, settings, existing account records and module choices, and don't close my active window. When done, verify the installed version matches the latest Release, then remind me to fully quit and reopen Antigravity.
```

**Install over the existing copy. Do not uninstall first.** Uninstalling deletes your settings, so the new version can no longer tell you are an existing user and won't reinstall the optional modules you used (such as Themes). After this one upgrade, later versions update in-app with one click.

### Option 2: Command line

Download and extract the latest ZIP from [Releases](https://github.com/wangbingnan136/agy-max/releases) (or clone this repository), then run:

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

```powershell
# Windows PowerShell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Restart Antigravity once you finish your current task, open the right Side Panel, and pick **Antigravity Max** under **Plugins**. A fresh install starts with six modules. Install Themes or Proxy from the **Settings** module list when you need them.

### Updates and uninstall

- **In-app updates**: Go to **Antigravity Max -> Settings -> Updates** and click **Check for updates** or **Auto update**. Packages are SHA-256 verified and roll back automatically if startup fails.
- **Existing installations**: To upgrade from v1.4.4 or earlier to v1.4.7, download the release ZIP, extract it and install over your current copy once. Older updaters cannot validate the bundled document component. Users on v1.4.5 and v1.4.6 can use the in-app update. Keeping the existing installation preserves settings and module choices.
- **Installing or removing modules**: Open **Antigravity Max -> Modules** and install or uninstall a module. Uninstalling keeps its settings by default; ticking "Also delete" removes the module's local settings and its credentials in the OS keychain, which cannot be undone.
- **Uninstall**: Even without the downloaded source folder, you can run the uninstaller directly from the installed plugin directory — on Windows PowerShell run `Set-Location $HOME; powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\.gemini\config\plugins\agy-max\uninstall.ps1"`, or on macOS / Linux / WSL2 run `cd "$HOME" && sh "$HOME/.gemini/config/plugins/agy-max/uninstall.sh"` (or `./uninstall.ps1` / `sh ./uninstall.sh` from a checkout), then fully quit and reopen Antigravity. Append `--keep-settings` to keep your preferences; otherwise plugin data, launcher flags, and saved OS-keychain credentials are removed while native chats, the Antigravity app binary, and standalone plugins remain untouched. See [docs/UNINSTALL.md](docs/UNINSTALL.md) for a copy-paste Agent uninstall prompt and verification checklist.

---

## Configuration

Every setting applies live in **Antigravity Max -> Settings** and saves automatically, including category filters, scene presets, the **Managed `agy-fast` accelerator** switch, sanitized JSON export/import, and **Restore defaults**. Settings only show options for installed modules; if a feature is missing, install its module from the **Modules** tab first.

<details>
<summary><strong>Expand environment variables and paths</strong></summary>

| Name / Path | Description |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Custom Antigravity user-data directory for isolated profiles |
| `ANTIGRAVITY_CDP_PORT_FILE` | Explicit path to `DevToolsActivePort` (also honors `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-max/` | Installed workbench plugin files and bundled assets |
| `~/.gemini/config/plugins/agy-fast/` | Managed `agy-fast` accelerator plugin directory (removed when toggled off or when the Managed agy-fast plugin is uninstalled) |
| `~/.gemini/antigravity/plugin_data/agy-max/` | Saved settings, goals, account metadata, quota samples, and pricing cache |
| `~/.gemini/antigravity/plugin_data/agy-max/modules/` | Installed plugins, one directory each with a subdirectory per version and the verified package; the install list is the sibling `modules-manifest.json` |
| `~/.gemini/antigravity/plugin_data/agy-max/module_data/` | Settings snapshots kept when a module is uninstalled, restored on reinstall |
| `~/.gemini/antigravity/plugin_data/agy-max/plugin-catalog.json` | The last verified (signed) plugin release catalog, used for update checks |

</details>

---

## Changelog

### v1.6.0

- **Plugin-agnostic core (Plugin API 4)** Removed hardcoded plugin catalogs, settings and UI from the core so plugins declare their own settings, rules, hooks and cleanup in `module.json`; the companion [agy-max-plugins (`plugins-2026.12.13.4`)](https://github.com/wangbingnan136/agy-max-plugins/releases/tag/plugins-2026.12.13.4) ships all 11 signed API 4 `v3.0.0` packages for automatic background upgrade while keeping API 2/3 builds for older cores.
- **Built-in top-bar Mobile Link module** (thanks to @ZhuAndiliba for PR #149) Ships permanently in the core tab bar for pairing and managing sessions/files from mobile, hardened with concurrency-safe conversation locks, safer project binding, and full CodeQL security fixes.
- **Settings redesigned as online Plugin Marketplace** Unified single-row toolbar for online plugin search, catalog refresh and one-click installs, paired with a compact directory and live inspector; fixes offline collection visibility next to older online caches and exposes host UI primitives for API 4 plugin tabs.

[Full v1.6.0 release notes](docs/releases/v1.6.0.md#english)

### v1.5.3

- **Telemetry owns its UI** The dashboard, quota and pricing pages, telemetry settings, the composer context/cache/speed/quota/stall indicators, and keep-alive, auto-compact and error explanations moved from the core into the plugin; nothing you see changes, verified screen by screen in a live window.
- **Plugin API 3 (compatible with 2)** Adds a conversation-panel slot, named services and host-event hooks; the plugin catalog can list one build per core API and the core installs the newest it can run.
- **Upgrading** v1.4.5 to v1.5.2 update in-app; after reopening, Telemetry switches to 2.2.0 in the background, and v1.5.2 keeps Telemetry 2.0.0.

[Full v1.5.3 release notes](docs/releases/v1.5.3.md#english)

### v1.5.2

- **Core and plugins split** The core update package drops from 13.15 MB to 3.39 MB with no module sources, offline copies or bundled agy-fast. Plugins are signed and released from [agy-max-plugins](https://github.com/wangbingnan136/agy-max-plugins); signatures, digests and the plugin API version are checked before install, and only versions built for your core are offered. A fresh install has only the core and installs the recommended set in one click; offline, import a package or the offline collection. The v1.4.5 – v1.5.1 updaters all validate this release, and installed plugins switch over in the background after the upgrade.
- **Cleaner install and uninstall** Each plugin version runs from its own directory and rolls back if it fails to load; uninstall stops a plugin before deleting it, failed cleanup is shown as pending and can be retried, purge keeps data another plugin still uses, and saving settings keeps keys the core does not know.
- **New optional Desktop Pet plugin** A pixel puppy to chat with that watches connected windows and alerts you outside quiet hours; its memory and notes stay in its own workspace after a normal uninstall.
- **Other** Managed agy-fast is a separate plugin instead of coming with navigation, and SSH hosts receive this desktop's signed plugin packages.

[Full v1.5.2 release notes](docs/releases/v1.5.2.md#english)

### v1.5.1

- **Support for the latest Antigravity 2.40.0** 2.40 serves the local window from `http://127.0.0.1` instead of `https://127.0.0.1`, so v1.5.0 could not find the window and failed to start (#140). Max now recognizes both http and https local windows, and native component loading plus the Omni built-in preview (video, audio, HTML, PDF) origin checks follow suit. Checked against the official 2.39.0 and 2.40.0 builds: the `/main.js` unwrap and all 4 in-memory patches apply, native component bindings resolve the same as on 2.39, and none of the 102 native UI test IDs Max relies on were removed in 2.40.
- **New optional Live Burn Meter module** The three Overview cards roll tokens, cost and requests in real time with streaming estimates, per-request settlement, sub-second background chat and subagent sync, plus settlement particles and COMBO streaks that pause under reduced motion or Eco styles (PR #137, #138, thanks @ZhuAndiliba). Not installed by default; add it from **Antigravity Max -> Modules**.
- **More accurate stats, exports and search** After an in-place edit or rollback, session stats, Markdown export, session restore and full-text search keep only the current branch instead of mixing in abandoned replies (adapted from agy-powertools #561), and out-of-order results from parallel tool calls are kept. Gemini 4 Neon falls back to a 512K context window when the client does not report one, and the auto-compaction target gains a 512K option. SSH remotes prefer a Node with `node:sqlite` (including the remote Antigravity server's bundled Node) and the Session statistics panel asks for Node.js 22.13+ when none is found (adapted from agy-powertools #539).
- **Steadier startup and updates** The cold-start reopen window widens from 12 to 30 seconds and the macOS sidecar now finds its Antigravity host process (PR #138). Install and update locks are published atomically, refuse symlinks, expire after a timeout and recover from crashes, so an interrupted run no longer blocks the next update (adapted from agy-powertools #475).

[Full v1.5.1 release notes](docs/releases/v1.5.1.md#english)

### v1.5.0

- **Zero-reload Antigravity 2.39+ startup** Both plugin-triggered relaunches and Windows Desktop / Start Menu / Taskbar `.lnk` shortcut cold starts unwrap `/main.js` over browser CDP before the first window executes it, eliminating the extra full-page reload (#127, PR #132); Windows shortcuts preserve stock icons and stamp `AppUserModelID` so pinned taskbar icons never duplicate, restoring cleanly on uninstall.
- **Granular SSH upgrades & remote dashboard cache** Top-bar SSH badges and upgrade cards distinguish **Max update** from **Server update**, allowing in-place remote Max updates without restarting the remote service and falling back to pushing the local bundle when GitHub is unreachable; remote `dashboard` RPCs add `ifStamp` short-circuit caching, per-host caches and `gzip` compression (#133, thanks @ZhuAndiliba).
- **Zero-overhead Memory Guard & workbench polish** Memory boost drops idle SQLite WAL opens that previously grew sidecar RSS, broadens GC across all connected targets and adds a 25 s cooldown and busy-turn check (PR #135); the 53-week Overview heatmap gains an instant hover readout (#128); Diagnostics MCP switches reload only the toggled server (3–7 s) and keep disabled MCP servers across `agy-fast` toggles (PR #130); improved auto-compact bare-number parsing and 2.39+ system-proxy notes.

[Full v1.5.0 release notes](docs/releases/v1.5.0.md#english)

### v1.4.10

- **Stall hint, diagnostics & alerts** A composer hint lights up when a running task stops making progress, with copyable diagnostics; the new Max Diagnostics tab covers conversation recovery, MCP status with a per-server on/off switch, and a client update guard; plus low-quota alerts, Overview spend by project, plain-language error explanations, and plugin toasts working again on 2.39.
- **Auto-compact threshold** Runs native `/compact` after the current reply once a chat's context reaches the size you set; never mid-task, off by default.
- **SSH & WSL** Windows lists local WSL distros and sets up an on-demand, daemon-free SSH bridge (#122, thanks @ZhuAndiliba); skill sync runs in the background with live progress; steadier SSH window loading.
- **Polish & fixes** No more duplicate macOS `Antigravity (Max).app` launcher (old ones are cleaned up); the background inspector exits with the client; reply chips stay after a pick and insert at the caret (#121); light sidebar follows the native theme (#120), instant Overview (#124), narrow settings drawer no longer covers window buttons (#123); bundled `agy-fast` v0.3.5 keeps the MCP servers you disabled.

[Full v1.4.10 release notes](docs/releases/v1.4.10.md#english)

### v1.4.9

- **Deep Antigravity 2.39.0 compatibility & upstream commitment** Restores live quota bars, composer quota rings, Home Studio quota, and weekly USD estimates after 2.39.0 moved `retrieveUserQuotaSummary` to `core.cloudCodeService` with a boolean signature (#118); adapts `/btw` side-question tracking and tab closing to `sidePanelV2.conversationPanes` and `pruneTabs`, handles unwrapped `getSlashCommands` arrays for `/compact`, and hot-swaps `native-client.js` by `buildHash` without restarting. **We remain committed to inspecting every official Antigravity build and shipping matching updates right away.**
- **PPT image compaction (#116) & themed caption buttons (#119)** Spills PPT/PPTX attachments intact on blank new chats and extracts all `ppt/media/*` slide background, layout, and SmartArt images with local paths (#116); tints native Windows/Linux caption buttons to match the active theme (#119).
- **Exact quota pool matching & pricing accuracy** Composer quota rings pick the exact pool, per-model cap calibration no longer drifts across repeated refreshes, Orchestrator execution steps pool under `Hydrogen`, safety scans attribute strictly to the active signed-in account, and `Flash Low` gets a dedicated pricing row.
- **Streamlining & SSH / Colab hardening** Removed retired composer intent prediction and custom AI providers (with one-time keychain cleanup); hardened account-switch identity checks, Colab Drive flushes before shutdown, local-only `~/.ssh/config` writes, SSH host fingerprint confirmation, and race-free `known_hosts` reads.

[Full v1.4.9 release notes](docs/releases/v1.4.9.md#english)

### v1.4.8

- **Antigravity 2.39.0 compatibility** Unwraps the outer IIFE closure of `/main.js` in memory, updates media-paste and default light/dark theme seed hooks, and reloads once without cache when a window opened before CDP attached.
- **Updater status and proxy routing** Stopped stale `update-state.json` failures from overwriting update-check results every 3 seconds, expired terminal update states after 10 minutes, cleared leftover state on manual installs, and routed update checks and downloads through configured or environment proxies.
- **Colab SSH GPU hosts** Connect Colab runtimes from the SSH strip with `~/workspace`, a dedicated Python virtual environment, chats and sign-in state persisted on Google Drive, flush-checked manual shutdown by default, and compute unit balance display.
- **Carbon quota calibration and memory pill** Distinguished `Carbon`, `Argon`, `Gemini` and `Claude/GPT` quota pools with calibrated per-model weekly USD cap estimates and safety-review accounting; streamlined Memory Guard to a single under-composer pill (#115), fixed send-wrapper self-loops (#114) and SSH upgrade window focus (#113), and refreshed the plugin and macOS launcher icons.

[Full v1.4.8 release notes](docs/releases/v1.4.8.md#english)

### v1.4.7

- **Server management** Open Servers in the local strip to inspect GPU, memory, disks and recent conversations. The add-server form supports jump hosts and multiple sign-in methods. Connection progress and errors appear directly in the strip. Upgrading a server no longer locks the window or loses its sign-in.
- **Remote files and skills** Browse, search and edit server files in the SSH window. Download a file or a folder as a ZIP and cancel in progress. Sync selected local skills from a server tab after reviewing content differences.
- **Queued messages and follow-ups** Drag pending messages into order. Retries preserve that order. Click a suggested next step to start an editable draft. Long pastes in /goal remain references, and the move-to-project submenu works again. New projects appear in the sidebar before their first conversation.
- **Themes and workspace** Settings pairs each module card with its own drawer. Themes offers four light/dark palettes and colors sampled from a photo. Auto fit shows the whole picture. Fill screen enables cropping and vertical adjustment.
- **Quota and memory** Overview brings requests, errors, quotas and pricing together. Weekly USD estimates identify calibrated groups and prior-cycle references. SSH hosts keep separate histories. Memory boost reports changes below 30 MiB as normal fluctuation.
- **Upgrade changes** Account switching and thinking/activity translation have been removed. Existing account records survive an in-place upgrade and composer prediction remains available. Update in-app from v1.4.5 or v1.4.6. Use the release ZIP for earlier versions.

[Full v1.4.7 release notes](docs/releases/v1.4.7.md#english)

### v1.4.6

- **Memory Booster & Guard (new module, installed by default)**: A draggable memory orb on the right edge of the window, or a pill in the status bar, shows how much memory the Antigravity processes use. One click clears idle conversation caches, removes verified orphan processes and checkpoints idle database WAL files without interrupting running tasks. A new **Memory** tab lists the largest processes. When the language server grows too large, Deep Restart restarts it once every conversation and background task is idle, with a 10-minute cooldown.
- **Top-Bar SSH Server Tabs (new module, installed by default)**: Replaces Single-Window SSH Projects and uses the native SSH remote windows of Antigravity, with no local MCP relay. The server bar at the top of the window switches between the local machine and each server at the same position and size, and closing a tab keeps the remote service running. If a host cannot reach Google, it uses the desktop connection through an SSH tunnel; keep the desktop online while using this route. Supported Linux hosts without Node.js get a user-local copy, and Max and its settings are synced. A badge on the tab shows when the remote account or version differs from the desktop. A running service that lacks the required environment may restart once, so save active work first.
- **Cache and compaction**: The cache window is estimated from the observed hits of each model; it used to be a fixed 5 minutes. Keep-alive now covers several recently active idle conversations, where it used to cover only the foreground one, and keep-alive and hot compaction have separate conversation limits. Low quota pauses keep-alive without changing the cache warmth indicator. The default threshold is 15%; set it to 0 to disable the quota guard. **Compact now** sends the native `/compact` command. Stage updates, Parallel search & read and Pragmatic coding mode are now written as plugin rule files.
- **Interface and languages**: Korean is available. System context menus and built-in slash command descriptions follow the interface language. The stock Settings sidebar has an Antigravity Max entry, with a red dot when an update is available. When you launch from the stock icon, the plugin reopens the client once within the first 12 seconds so it can attach, with no restart prompt to confirm. The context popover breaks usage down by system prompt, tools, rules, skills and more, starting from the first turn. Interface & Optics adds Codex and Claude Code palettes, font smoothing and a composer glow while the agent runs.
- **Chat and paste**: Edit long-paste chips in a draggable dialog. Sent pastes stay as chips and can be reopened, edited and sent again. Plain-text pastes from 1 to 32 MiB are saved as local files and inserted as mentions. Fixed chips being sent as a bare id on Antigravity 2.37.
- **Usage and quota**: The quota popover refreshes each time it opens (thanks @ThatcherJi, PR #67). The Overview model table adds Avg TTFT. The weekly overview no longer hides unattributed usage in SSH windows with multiple accounts.
- **Accounts**: Removed automatic account switching on quota exhaustion. Manual switching is unchanged, and leftover settings are ignored.
- **Other**: Bundled agy-fast is now v0.3.4. Custom AI providers no longer send API keys across cross-origin redirects. Fixed light sidebar drawers in dark mode on Windows.
- **Upgrade**: Update in-app from v1.4.5. From v1.4.4 or earlier, extract the ZIP and install over the current copy without uninstalling first. Finish active work, then fully quit and reopen Antigravity.

### v1.4.5

- Open and reveal files in Windows Explorer. Send verified side-chat turns back to their parent, remove chats from a project in the sidebar, and retry a move if its database is busy. The goal editor has a refreshed layout and visible keyboard focus.
- Browse settings by category or search, use drawer cards in the sidebar, and select Japanese as the interface language.
- Document indexes, long-paste chips and optional full-resolution image paste are available. CSV and TSV cells retain their full contents, with an original-file index or native attachment for larger documents.
- Fixed usage undercounting on Node 22.13, provider key handling, and retrying a failed uninstall. Configuration backups now include document, paste and image preferences.
- To upgrade from v1.4.4 or earlier to v1.4.5, download the release ZIP, extract it and install over your current copy once. Older updaters cannot validate the new document component.

### v1.4.4
- **Implicit cache warmth pill & auto keep-alive**: The strip under the composer shows a 5-minute cache countdown arc (green warm, amber expiring, gray cold) with the latest hit rate on hover. With "Auto cache keep-alive & hot compact" on (off by default), a foreground idle chat at or above the keep-alive min context (150k by default) gets a tiny background ping every 4m15s that is reverted right away (drafts and files untouched), up to the max ping count (3 by default); if you still haven't returned and the context reaches the hot-compact threshold (280k by default, 0 to disable), `/compact` runs while the cache is still warm. It pauses itself when a ping's cache hit falls below 50% or the model's remaining quota drops below 15%. In chats above the threshold, long foreground commands wake the model every 3.5 minutes so the cache doesn't expire while waiting.
- **Freeze the Page-1 prompt prefix** (on by default): The top system prompt is frozen when turn 1 is sent; later dynamic content such as `/goal` checklists, inline images, and mid-session prompt toggles is appended to the end of the current message (hidden in the UI) instead of invalidating the whole cached prefix.
- **New "Context & Cache" settings tab**: Groups the cache pill, prefix lock, auto keep-alive with three fill-in thresholds, and the experimental context auto-compaction target; "Beta & Archive" is renamed "Data".
- **Archive, restore, and permanently delete /btw side chats**: Permanent delete also removes the side-question entry from the parent chat, so deleted side chats don't come back.
- **More accurate usage stats**: Forked chats and /btw side chats no longer count requests and compaction checkpoints inherited from the parent; a trailing failed request no longer overwrites a step's cache readout; per-step and cumulative cache hit rates are shown separately.
- **Fix request overrides lost after cold start**: When the client rebuilt its conversation service after a cold-start login, overrides applied to outgoing requests (context compaction target, stage updates, etc.) silently stopped working; they now reattach automatically.
- **Upgrade note**: This release updates the scripts injected into the client. After upgrading, fully quit Antigravity (`⌘Q` on macOS) and reopen it.

### v1.4.3
- **AI thinking & activity translation + composer intent prediction (Beta)** (historical release; thinking and activity translation and intent prediction have since been removed): Stream-translates thinking blocks into your UI language (Translated-only or Bilingual, rendered above the original so host scroll boxes never hide it, while preserving code, URLs, paths, and identifiers), with an optional sub-toggle to batch-translate step and command summary rows; shows inline gray ghost-text follow-ups when idle and the composer is empty (`Tab` to insert without auto-sending, `Esc` or typing to dismiss); supports login-free Google / Edge Translate or custom OpenAI / OpenAI Responses / Anthropic / Gemini providers with OS-keychain API keys and automatic adaptation for reasoning models that reject `temperature` or `max_tokens`.
- **1:1 Codex PowerSlider reasoning popover**: Two-stage popover switching smoothly between the effort slider and model list (keeping the native View Usage row visible), with spring physics, Max-tier aurora shimmer and particle burst, and scoped CSS replacing root-anchored `:has()`; fixed the model menu turning invisible when disabling the slider while keeping effort memory on.
- **Inline dual-ring composer quota & wavy quota popover**: Shows a Codex-style quota ring right next to the model selector (Auto, 5h, Weekly, or concentric 5h + Weekly dual-ring mode) with reset countdown tooltips and an animated wavy per-group quota breakdown popover on click.
- **Auto-attach long pasted text as native `pasted-N.txt`**: Plain-text pastes above the configurable threshold (1,000–8,000 chars) become native `pasted-N.txt` attachments stored only in the conversation's private folder; falls back to normal paste over 1 MB, with 5+ attachments, for file/image clipboards, or in native SSH windows, and re-inserts your text if attaching fails.
- **Drag sidebar conversations into the composer & voice button fixes** (thanks @andrew05060414, PR #30 & PR #31): Drop a conversation onto the composer to insert a native `@` mention (falling back to `[Title](conversation://…)` without touching your draft); with "Restyle composer card" on, voice-mode buttons no longer deform and the light-mode dictation highlight stays visible.
- **Richer telemetry, currency/units, and `update_steps` progress**: Added a 14-request throughput sparkline with single-line hover readout in session stats; added localized compact token units and live CNY cost conversion (refreshed daily, 6.7 fallback); counted `CHECKPOINT` compaction LLM calls as usage without dragging down decode speed; kept non-streamed replies from inflating `tok/s` and peak speed; and parsed the planner's native `update_steps` checklist in Overview progress.
- **Workbench, Priority, and Settings ergonomics**: Added narrow-window Overview pinning (`pinOverview`) and a header pin button; stopped blank new chats from auto-opening the right sidebar; preserved expanded File Tree folders when switching chats in the same workspace; cleared `/btw` running latches, tracked split-pane views, and marked Priority rows read on click; cached `/btw` annotations by mtime and kept failed drag-move saves from leaking into later saves; stopped localization from rewriting conversation titles (such as "Details for x.md"); and added live settings search (including custom providers and model assignment) plus a two-step Reset confirmation guard.
- **Module, updater, proxy, launcher, and SSH hardening**: Isolated each module's client script so one broken module cannot take down the UI; backed up and restored modules on failed swaps (retrying Windows locks), left removed modules alone when the manifest is unreadable, enforced the 16 MB cap while streaming, and gated modules by `coreRange`; module "Also delete" and full CLI uninstall now purge module data files plus OS-keychain account backups, SSH passwords, and AI provider keys (keeping index records if keychain deletion fails); detected legacy Optics users who only changed corner radius or frame rate; fell back to `releases.atom` when the GitHub API rate-limits; routed AI providers, translation, and pricing fetches through a built-in HTTP CONNECT / SOCKS5 tunnel; added `postUpdateMode` (`prompt` / `auto` / `silent`), auto-canceled the relaunch dialog once CDP connects, and protected custom launchers; retried SSH drops only before remote command start, blocked unknown local tools carrying out-of-project paths, and opened SSH file links ending in `:line[:col]`.
- **Upgrade note**: This release updates scripts injected into the client. After upgrading, fully quit Antigravity (`⌘Q` on macOS) and reopen it.

### v1.4.2
- **Modular by design (1 core + 8 modules)**: Features are split into 8 hot-pluggable modules. Four ship by default (Telemetry & Quota, Chat Flow, Workspace & Navigation, Localization); Interface & Optics, Multi-Account Switcher, Standalone Proxy and SSH Projects are now installed on demand from **Antigravity Max -> Modules**. Downloads are SHA-256 verified and fall back to a bundled offline copy; uninstalling can keep or fully delete a module's settings and credentials (including saved accounts and SSH passwords in the OS keychain). Upgrading from v1.4.x keeps the optional modules you were using.
- **Drag conversations between projects and nested /btw side chats**: Drag a conversation onto another project (or out of one); /btw side questions sit under their main conversation, can be folded, and can be detached into a main conversation.
- **Cleaner effort popover**: The native model list no longer flashes when opening the model menu or sliding the effort level.
- **The "All" settings tab is now "Updates"**: Check for updates, auto-update in one click, and read the release notes there.
- **More accurate, steadier stats**: Speed now counts decode-phase tok/s only; a locked database or a failed scan no longer zeroes or rolls back usage; the full dashboard moved to the right-sidebar Plugins page; pasting inline images no longer hangs.
- **Sturdier, safer SSH**: Output printed by remote login scripts no longer leaks into file reads and command results; the remote execution boundary blocks the call when the hook fails, the project marker is corrupt, or the working directory is unknown; hooks never run a same-named script from the current directory; new end-to-end tests run against a real sshd.
- **Large secrets saved in full to the macOS Keychain**: Account credentials over about 2 KB used to be truncated and are now stored completely.
- **Translations and upstream sync**: Translated new Antigravity 2.35.x UI strings; bundled `agy-fast` bumped to `v0.3.2`.
- **Upgrading from v1.4.1 or earlier needs one manual reinstall**: The package layout changed, so older in-app updaters show "Open download page". Reinstall once with the install command above or the ZIP from the release (settings, accounts and SSH projects are kept); in-app updates work again from then on. Fully quit Antigravity (`⌘Q` on macOS) and reopen it after upgrading.

### v1.4.1
- **More reliable SSH connections**: When the SSH handshake is dropped (`kex_exchange_identification`, `Connection closed/reset by ... port N`), the remote command is retried once. The command had not started yet, so it can never run twice. A handshake that keeps failing is now reported as a transient network or gateway problem instead of a wrong key, and authentication failures are not retried.
- **File transfer on servers without sftp**: When `scp` fails because the server's sshd has no sftp subsystem, the file is sent again over the legacy scp protocol (`scp -O`).
- **Dedicated key per server for one-click passwordless login**: Generates `~/.ssh/agy-<host>_ed25519` and points the host at it instead of reusing the default `id_ed25519`. Hosts with a key file use `IdentitiesOnly=yes`, so a crowded ssh-agent can no longer use up the server's allowed authentication attempts.
- **Image context menu fixed**: `[Image #N]` image chips swallowed every mouse button, so right-clicking only showed the hover preview. Chips now only capture the left button, and right-clicking the chip label also opens the image menu (Copy image, etc.).
- **Local wallpaper removed**: It was barely visible in the real client, and the see-through shell styles squeezed the chat into a narrow column, so it is gone entirely: the "Local Wallpaper (Beta)" settings card, the wallpaper layer and see-through shell styles, and the `wallpaperEnabled / Opacity / Blur / Dim` settings. Leftover wallpaper keys in existing settings files are ignored on load.
- **Upgrade note**: This release changes the scripts injected into the client. After upgrading, fully quit Antigravity (`⌘Q` on macOS) and reopen it; reloading the page is not enough.

### v1.4.0
- **Single-Window SSH Remote Projects (Local Brain + Remote Execution)**: Added an `SSH Server` option inside `Create Project -> Remote -> + Add Resource` and cloud-terminal sidebar icons with live status indicators, letting local and Linux remote projects coexist inside one window without remote re-authentication (coexisting peacefully with native OpenSSH). Includes `~/.ssh/config` discovery, one-line `ssh -p ...` command parsing, OS keychain password vault, one-click public key installation, remote directory browser, host rebinding with full chat history preservation, safe unlinking without touching remote files, built-in `agy-ssh-projects` MCP server (remote read/edit/search, remote image & `.ipynb` viewing, detached long-running background jobs, explicit cross-machine transfers), remote execution boundary & per-project Skill/Plugin capability scope hooks, plus remote Side Panel File Tree, remote Git status/diff, transfer modal, and built-in interactive `SSH Terminal`.
- **Inline Image Mention Chips & Lightbox**: Reference uploaded images inline as `[Image #N]` chips in both composer and message bubbles with hover thumbnails and full-screen lightbox navigation, automatically syncing attachment order, pruning removed chips, and injecting cross-turn image mappings for the model.
- **Expand/Collapse Toggle for Long User Messages**: Displays a clean `Show more / Show less` toggle underneath clamped user message bubbles so long prompts can be read in full without affecting agent responses.
- **Dynamic Marketplace Catalog Translation**: Added a dynamic translation toggle for the Antigravity plugin marketplace and detail views with local caching and live language switching.
- **Windows 11 Compatibility & Security Hardening**: Hardened Windows 11 Credential Manager error handling, SSH backslash path parsing, proxy-bypassing loopback CDP WebSockets, IPv6 `NO_PROXY`, staging rename retries, and relaunch proxy preservation, backed by a Windows Node 24 CI matrix, PowerShell installer smoke tests, and automated repository security workflows (`security:check`, Scorecard).
- **Bilingual Showcase Website & Upstream Sync**: Added a bilingual showcase site with GitHub Pages deployment, and synced `agy-powertools`, `agy-fast 0.3.1`, and Prism wallpaper, optics, effort slider, and sidebar menu fixes.

### v1.3.0
- **Edit code and text files in the File Tree**: Click the pencil in the File Tree preview to edit UTF-8 text files such as `md` / `py` / `js` / `ts` in place and save with `Cmd+S` / `Ctrl+S`. Saves compare the file's modification time first and ask before overwriting changes made by the agent or other programs, replace the file atomically, and keep CRLF line endings; files over 192 KB or not encoded as UTF-8 stay read-only.
- **`Kiro` and a system text editor fallback for external editors**: `Preferred external editor` now offers `Kiro` and `System text editor` (the macOS default text editor, Windows Notepad, or a common Linux desktop editor / `xdg-open`). Auto-detect falls back to the built-in editor when no IDE is installed, and folders open in the system file manager.
- **Floating `/goal` pill with pause and resume**: Redesigned the floating goal pill and inline acceptance checklist, auto-pause goals when the user stops or the stream ends abnormally, and dispatch a continuation turn automatically on Resume.
- **Side panel and plugin page fixes**: The File Tree side panel now works in brand-new chats, and `plugin://` sidecar page hosts are accepted.

### v1.2.0
- **Full compatibility with the latest Antigravity (`2.35.1+`) and cold-start hardening**: Adapted sidebar project pinning to hook-free storage reads (eliminating React `#311` errors), deferred custom route injection during initial router transitions with automatic idle recovery, and skipped nested `Antigravity Helper.app` bundles on macOS.
- **Native Side Panel File Tree (`auxFileTree`)**: Integrated a dedicated File Tree entry and tab directly into Antigravity's native right Side Panel (`sidePanelV2`) with file filtering, code / image / `.ipynb` previews, and one-click folder picking or recent-project mounting for unlinked chats.
- **Persisted Priority time window and archived chats manager**: Added selectable time windows and disk persistence for sidebar `Priority` sessions, plus a Codex-style archived conversations manager with batch restore and deletion.
- **Immediate post-compaction context projection and security/performance hardening**: Projected post-`/compact` token usage immediately, added incremental SQLite caching for >12 session DBs, and hardened loopback proxy bypass, IPC envelope isolation, Git symlink checks, and multi-account backup guards.

### v1.1.0
- **Built-in `agy-fast` accelerator (on by default, toggleable anytime)**: Bundled [INK-Q/agy-fast](https://github.com/INK-Q/agy-fast) (`v0.3.1`) out of the box and added a `Built-in agy-fast accelerator` toggle under `Settings -> Conversation enhancements` to turn it off or back on anytime while preserving custom `*.local.md` rules and standalone installs.
- **Prominent open-source credits**: Added dedicated attribution tables and callouts across `README.md`, `README_EN.md`, [lib/vendor/NOTICE.txt](lib/vendor/NOTICE.txt), and `Settings -> About` crediting [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools), [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism), and [INK-Q/agy-fast](https://github.com/INK-Q/agy-fast).

### v1.0.0
- **Initial standalone release (`Antigravity Max` / `agy-max`)**: All-in-one workbench edition with automatic takeover and seamless migration of settings, goals, and OS-keyring multi-account records from `agy-powertools`, under-card Git/telemetry strip, Codex workflow suite, and Prism optical workbench.

---

## License &amp; Links

- **License**: [MIT License](LICENSE) (third-party notices in [lib/vendor/NOTICE.txt](lib/vendor/NOTICE.txt))
- **Community**: [LINUX DO](https://linux.do)
- **Issues**: [GitHub Issues](https://github.com/wangbingnan136/agy-max/issues) (please include OS, Antigravity version, and plugin version)
