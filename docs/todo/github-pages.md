# The extension on GitHub Pages

Status: 💡 plan, nothing built (2026-12-16). The first milestone, the map editor on its own, has its
own task list: [web-map-editor.md](web-map-editor.md).

**Goal.** Anyone can use Everscript's views in a browser at a public address, with no VS Code and
nothing to install. They drop in their own ROM and get the tabs a romhacker uses: maps, characters,
scripts, music, data, world, party, and later the emulator. The website and the extension are
**one code base**. A feature is written once and runs in both places, through a thin layer that
answers "where does the ROM come from, where do files go, what can this host do".

**Why it can be legal.** The site ships only our code and our own written facts. Everything about
a game is decoded from the visitor's own ROM, in their browser, at runtime. Nothing derived from a
game is ever stored on our server. This is the model the extension already follows (standing
rule 1, `AI_ARCHITECTURE_GUIDE.md` §3.8), applied to a public website.

Contents: [1 Legal model](#1-legal-model) · [2 Tabs: in or out](#2-tabs-in-or-out) ·
[3 One code base](#3-one-code-base-the-host-layer) · [4 Deploying](#4-deploying) ·
[5 Legal and credits page](#5-the-legal-and-credits-page) · [6 Stages](#6-stages) ·
[7 Open questions](#7-open-questions-owner)

---

## 1. Legal model

Every stage must keep all of these rules. A tab or a build that breaks one does not ship.

| # | Rule | How it is held |
|---|---|---|
| L1 | **No ROM, no ROM bytes, nothing decoded from a ROM** in the deployed site: no tile sheets, previews, room or map images, palettes, music, samples, text, script dumps, tables or disassembly made at build time. | The CI runner has **no ROM**, so the build cannot use one. A deploy step runs `check:legal` over the source and scans the built folder: it refuses any image, `.sfc`/`.smc`/`.spc`/`.wav`, or binary file that is not one of our listed WASM files. |
| L2 | **The visitor's ROM never leaves their browser.** No upload, no server, no analytics or error reports carrying ROM bytes, decoded data or file names. | Static hosting only, so there is no server to send to. No third-party scripts or fonts from other servers; a Content Security Policy that forbids outside connections. The page says: "Your ROM stays in this browser." |
| L3 | **Only known ROMs are accepted.** A dropped file is identified by hash, with the same identification the extension uses (`games-and-roms` skill); unknown files are refused. | Shared identification code, so the site supports exactly the releases the extension supports. |
| L4 | **What leaves the page is the visitor's own work, made on their machine.** Built ROMs, exported sheets and recordings are made locally and saved as downloads. For sharing a mod, the page offers a **patch** (BPS or the Asar export) first, not a full ROM. | The shared builders (`core/roms/export`, `platform/snes/asar-patch.ts`) run in the browser. |
| L5 | **No trademarks or art of the games.** No logos, box art, screenshots, game music or sprites on the landing page or in the README for the site. Game names are used only to say what a ROM must be ("an unofficial editor for your own Secret of Evermore ROM"). | Reviewed in the first deploy PR; a "not affiliated" line in the footer and on the legal page (§5). |
| L6 | **Licences travel with the code.** The snes9x core and the SPC engine are **non-commercial only**, and the SPC emulation inside them is LGPL-2.1+ (§5). | The site carries no ads, paywall or sponsorship gate. The legal page ships every licence file and links the complete source. |
| L7 | **The names (D3, D4) are decided before launch.** The room, enemy, item and flag names that came from the third-party tools (`docs/cleanup.md` D3, D4) appear in almost every tab. A public site shows them far more widely than a repository. | Owner's call (Q1): rewrite them in our own words first (preferred), or launch showing ids and the names already rewritten. |
| L8 | **Games stay apart** (standing rule 4). Each game's ROM is identified, stored and decoded by its own code; one game's ROM never unlocks another game's features. | The same `src/games/<game>/` boundaries; the web host only wires them up. |
| L9 | **Our own written facts only.** Knowledge entries, the ROM and WRAM maps, docs and reconstructed C may be bundled, because they are our own words and already public in the repository. Anything marked as from a third party is not bundled. | `check:legal` runs over every file the web build bundles, not only the code. |
| L10 | **A way to reach us.** A rights holder can ask for a change or a takedown. | The legal page links a GitHub issue template. No personal e-mail address on the site. |

**Where the visitor's data lives.** The ROM, custom maps, widgets, routes, settings and recordings
go into **IndexedDB** on the visitor's machine. `navigator.storage.persist()` asks the browser not to
evict them, and a "Forget my data" button deletes them all. Safari clears site storage after 7 days
without a visit, so every view handles "ROM not found, drop it again". Every GitHub Pages site under
`r-bin.github.io` is one browser origin, so the other project pages there could read this storage.
A custom domain or subdomain gives the site its own storage (Q2).

---

## 2. Tabs: in or out

The extension's main view is the Memory Radar panel with 14 tabs
(`src/games/evermore/memory/render-radar.ts`), plus panels of their own: ROMs, Emulator, Mana
Maps, Terranigma Maps, the `soe://` check and the replay editor. They are judged on two things:
**technical** (does it need the file system, other programs, the compiler, a running game or the
user's own recordings?) and **legal** (does it show or ship anything beyond L1–L10?).

Key: ✅ in from that stage · 🟡 in, with parts left out · ⏳ in once a later stage exists ·
❌ out.

### 2.1 Evermore tabs

| Tab | Verdict | Technical | Legal |
|---|---|---|---|
| **Maps** (rooms, map editor) | ✅ S1 (read-only), S2 (editing) | Editor page and decoders are browser code already. The host side has about 10 files that use `fs` (ROM reading, custom map and widget stores, Lua watchers, room variants). Left out: room content from `.evs` files, dragging entities to edit script lines, Lua watchers. | Fine with L1–L4. Room names: L7. |
| **Characters** (sprites, animations, palettes, stats) | ✅ S3 | No Node use in `sprites/` (one `vscode` import, for opening a panel). | Fine. The skin export (sheets with boundaries) is local output (L4). Reconstructed missing frames drawn by us: check they are stored as our own drawings and not cut from ROM graphics (`missing-sprites` skill). Names: L7. |
| **Scripts** (event scripts by room, animation, music) | ✅ S3 | No Node use in `scripts-tab/`. Decoding and the symbolic simulation run on ROM bytes. | Script text and dialogue are decoded from the visitor's ROM at runtime, never bundled (L1). Names: L7. |
| **Data** (tables, palettes, enums) | ✅ S3 | No Node use; reads through `soe://`, which comes along (§3.5). | Fine. |
| **Music** (sequences, instruments, voices) | ✅ S3 | No Node use. The SPC engine (`music/engine/spc-engine.js`) is already compiled for the browser; sound through Web Audio. | Credits: SPC emulation by blargg, LGPL-2.1+, inside the snes9x licence (§5). SPC/WAV export stays local output (L4); no share button for audio. |
| **World** (rooms graph, door randomizer) | ✅ S3 | No Node use in `world-tab/` or `door-randomizer/`. "Play" builds the ROM through the shared builders. | A randomized ROM is local output (L4). Seeds can be shared as text: they contain no game data. |
| **Party** (party sketch, two-player mode) | ✅ S3 | Builds through `play-start` and the Asar export, our own TS assembler (`patch-journal.ts` `assembleTold`); no native tool. The `fs` use in `party-tab/host.ts` and `play-start/*` is file output, which becomes a download. | The two-player patch export is the preferred thing to share (L4). |
| **Scaling** (damage curves) | ✅ S3 | Pure math from our own models. | Our own work. |
| **Docs** (formulas, mechanics) | ✅ S3 | Static text rendered from our docs. The compiler help text ("Compile: `python everscript.py`") is hidden on the web. | Our own words (L9). |
| **RNG** (PRNG inspector, odds) | 🟡 S3, live part ⏳ S4 | The odds simulator is pure. Reading the live PRNG needs the running game (S4). | Fine. |
| **Routes** (routes, fight Monte Carlo) | 🟡 S3 | Simulation is pure. Routes are read from `*.route.json` in the workspace (`routes/host.ts`); on the web they are imported from a file, kept in IndexedDB and exported again. | Routes are the visitor's own files. |
| **Forest** (Dark Forest maze) | 🟡 S3, generator ⏳ S6 | Viewing the cells, baked mazes and "Play" with a baked maze work. The maze generated in the game is written in Everscript and compiled by `dark-forest/evs-compile.ts` (Python compiler, temp files): out until the compiler runs in the browser (S6). | Fine. |
| **Code** (routines: asm, callers, C) | 🟡 S5 | Disassembly is made at runtime from the ROM. Names, comments and reconstructed C are files in the repo (`code-view.ts`, `code-c-index.ts`, `decomp-view.ts` read them with `fs`) and get bundled at build time. CDL-based data needs the visitor's own CDL library: out, or a drop-in later. Ghidra exports: out. | **Owner's call (Q3).** Reconstructed C is a faithful translation of the game's code. It is already public in the repository, but a website shows it far more widely. Options: bundle it (as the repo does), show only names and comments, or leave the C out of the site. |
| **Memory** (CPU bus, WRAM, ROM banks, VRAM, OAM, CGRAM) | 🟡 S3 static, live ⏳ S4 | The static map (ROM banks, WRAM map, knowledge entries) works with bundled facts. Everything live needs the running game. `memory/webview/index.ts` and `scope-analysis.ts` read files with `fs`: bundle the data at build time. | Our own facts (L9). |

### 2.2 Other panels and features

| Feature | Verdict | Why |
|---|---|---|
| **ROMs panel** (ROM library, Switch ROM) | 🟡 S1, replaced | Becomes the drop zone and a small library of stored ROMs (one per game and release) kept in IndexedDB. No scanning of folders. |
| **Emulator panel** (`core/emulator/`) | ⏳ S4 | The snes9x core is WASM already. About 13 files in `core/emulator/` use `fs` (core path, ROM history, TAS files, session watch, bundles): each moves behind the host layer, with storage in IndexedDB. Gamepad support (`gamepad.ts`) works in browsers. **The core is not committed** (a git submodule, built with Emscripten by `tools/build_snes_core.sh`), so CI must build it. Check whether it needs `SharedArrayBuffer`: Pages cannot send the COOP/COEP headers that requires (workaround: `coi-serviceworker`). |
| **TAS recording and replay** | ⏳ S4 | Recordings are the visitor's own; stored in IndexedDB, exported as files. MesenCE comparisons (`platform/tas/verify.ts` starts other programs): ❌. |
| **Replay editor** (custom editor `everscript.replay`) | ⏳ S4, partly | Opening a dropped replay file works; anything that runs MesenCE is out. |
| **Mana Maps** (`games/mana/maps`) | ✅ S5 | One `fs` file (`rom-source.ts`). The Mana editor never saves to a ROM ([multi-game.md](../architecture/multi-game.md) §8), so on the web it views and edits, with export to file only. Its own ROM identification (L8). |
| **Terranigma Maps** (`games/terra/maps`) | ✅ S5 | Same as Mana: one `fs` file. Ships only once its maps render in the core editor (standing rule 6). |
| **Mana or Terranigma rooms in Evermore** (`imports/mana`, `imports/terra`) | ⏳ S5 | Needs **both** ROMs in the browser, each identified on its own (L8). Output follows L4. The Open Evermore tree import (`imports/tree`) reads exploded folders: ❌. |
| **`soe://` file system** | ✅ S3 (inside the page) | See §3.5. The `soe:// Check` panel is a developer tool: ❌. |
| **Everscript language features** (highlighting, hover, completion, go-to-definition) | ⏳ S6 | Only make sense with an editor. Either a Monaco editor in the page (MIT) with our TextMate grammar, or VS Code for the Web (S7). |
| **Compiler: Build and Run, compiling the forest generator** | ⏳ S6 | The compiler is Python in the sibling `everscript` repo (MIT). In the browser it needs Pyodide (Python as WASM, about 10 MB, MPL-2.0), and only works if the compiler is pure Python. The alternative is porting the compiler to TS. Until then: ❌. |
| **Script debugger** (DAP, breakpoints, `debugger/`) | ⏳ S7 | Needs the compiler's source maps and VS Code's debugging UI. Only with VS Code for the Web, after S6. |
| **CDL tab and the CDL Recorder** | ❌ | Needs the visitor's recordings and the second extension. A drop-in for an existing CDL library is possible later; nobody on the website is likely to have one. |
| **MCP server** (`core/mcp/`) | ❌ | It is an HTTP server on the user's machine for AI agents; a web page cannot run a server. |
| **Developer tooling**: `tools/*` (Open Evermore CLI, checks, table hack, skins CLI, door randomizer CLI), recomp, C to ROM, Calypsi, Ghidra and REA, MesenCE, ares | ❌ | Command line or native programs for the owner and the agents, not for website visitors. Nothing in `src/` imports `tools/`, so leaving them out costs no feature. |

**What a visitor gets at S3:** every Evermore tab except the live and compiler parts, offline
after the first load, from one dropped ROM.

---

## 3. One code base: the host layer

Yes, one code base works. Most of the code is already free of VS Code. What ties it to VS Code is
a thin outer ring, and that ring can be put behind one interface.

### 3.1 What exists today

- **Pages** (the webviews) are browser code. They talk to their host only through
  `acquireVsCodeApi().postMessage` (10 files call `acquireVsCodeApi`) and read theme colours from
  `--vscode-*` CSS variables (53 uses in `src/core/webview/ui/`).
- **Decoders, models and simulations** (`platform/`, `games/*/maps`, `script-vm`, `simulation`,
  `world-tab`, `music`, `sprites`, `data-tab` …) are pure TS on ROM bytes.
- **Hosts** (`*/host.ts`, `editor-host*.ts`, `radar-panel.ts`, `core/emulator/panel*.ts`) answer
  the pages' messages. They mix that logic with `vscode` and `fs`.
- No third-party npm library is bundled at runtime, and no `zlib`/`crypto`, so there are no Node
  polyfills to carry. Node `Buffer` becomes `Uint8Array`.
- The ROM builders use our own TS assembler, not a native Asar.

### 3.2 The layer

One interface, `Host`, describes everything a feature may ask of its surroundings. A feature
receives it and never imports `vscode`, `fs`, `path`, `os` or `child_process`:

```ts
interface Host {
  readonly kind: 'vscode' | 'web';
  readonly can: ReadonlySet<Capability>;        // what this host offers (§3.3)

  roms: {
    current(game: GameId): Promise<Rom | undefined>;   // VS Code: ROM library · web: IndexedDB
    onChange(fn: (game: GameId) => void): Disposable;
    pick(game: GameId): Promise<Rom | undefined>;      // Switch ROM dialog · drop zone / file picker
  };
  store: {                                      // custom maps, widgets, routes, prefs, recordings
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
    list(prefix: string): Promise<string[]>;
    remove(key: string): Promise<void>;
  };
  files: {
    save(name: string, bytes: Uint8Array | string): Promise<void>;   // save dialog · download
    open(accept: string[]): Promise<{ name: string; bytes: Uint8Array } | undefined>;
  };
  knowledge: {                                  // our bundled facts: ROM map, WRAM map, entries, C
    read(path: string): Promise<string | undefined>;  // repo files · files bundled at build time
  };
  settings: { get<T>(key: string, fallback: T): T; set(key: string, value: unknown): Promise<void> };
  log(line: string): void;
  emulator?: EmulatorHost;                      // S4
  workspace?: WorkspaceHost;                    // .evs files, Lua watchers: VS Code only
  compiler?: CompilerHost;                      // VS Code: Python · web: Pyodide (S6)
}
```

Two implementations, and the only code allowed to touch either environment:

- `src/hosts/vscode/`: the ROM library, `vscode.workspace.fs`, `context.globalState`,
  `showSaveDialog`, the Python compiler. Called from `src/extension.ts` as today.
- `src/hosts/web/`: IndexedDB, `<input type=file>` and drag-and-drop, downloads, `localStorage`
  for settings, `fetch` of bundled knowledge files. Called from a new second composition root,
  `src/web/main.ts`.

### 3.3 Capabilities instead of `if (web)`

A feature never asks which host it runs in. It declares what it needs, and the host says what it
offers. That fits the architecture guide's law that features stay removable.

```ts
type Capability = 'rom' | 'emulator' | 'compiler' | 'workspace' | 'cdl' | 'native-tools';

// in a tab's registration
export const routesTab: TabSpec = { id: 'routes', needs: ['rom'], optional: ['workspace'] };
export const cdlTab: TabSpec = { id: 'cdl', needs: ['rom', 'cdl'] };
```

The tab bar shows a tab when its `needs` are met. A tab missing something optional shows the
rest, with a note where the missing part would be ("Compiling the forest needs the desktop
extension"). Tabs with unmet needs are hidden, or listed under "Desktop only" with a link to the
extension.

### 3.4 Pages: one HTML, two hosts

- **Message channel.** `src/core/webview/` gets one `hostChannel()` that wraps
  `acquireVsCodeApi()` in VS Code and a `postMessage` to the worker on the web. The 10 files that
  call `acquireVsCodeApi` switch to it. The page code does not change otherwise.
- **The worker.** On the web, the hosts' logic runs in a Web Worker: one per page, or one shared
  worker for all tabs, so the ROM is decoded once. Decoding then never freezes the page.
- **HTML.** Panels are built from `render-*.ts` functions that return HTML strings without needing
  a ROM. The web build runs them at **build time** into a static `index.html`, using the same
  functions; data arrives later by message, as in VS Code.
- **Theme.** The web host ships a small stylesheet that defines the `--vscode-*` variables the UI
  kit reads, for light and dark (`prefers-color-scheme`, plus a switch). The UI kit's `--ui-*`
  tokens then work unchanged, and `check:ui` keeps guarding them.
- **URIs and CSP.** `webview.asWebviewUri` becomes plain relative URLs. `html.ts` builds the
  Content Security Policy with a nonce in VS Code; the web build writes a fixed CSP into the
  page, without outside connections (L2).
- **Webview state.** `vscode.getState`/`setState` maps to `sessionStorage`.

### 3.5 The `soe://` file system on the web

Every VFS path is answered by a plain function: path segments plus ROM bytes in, a folder or file
out (`core/resources/rom-file-system.ts`; `soe://` and `som://` still have their own copies of
it). `vscode.FileSystemProvider` is only a wrapper.

- **On the page:** the same resolvers in the worker, behind `vfs.read('soe://rom/…')`. Links
  between tabs (`soe://` deep links) become navigation inside the page, with the path in the URL
  hash, so a link to a room or a routine can be shared. Such a link holds no game data, only a
  path; the visitor's own ROM fills it in.
- **To do first:** move `soe://` and `som://` onto the shared `RomFileSystem`, so there is one
  wrapper to adapt.
- **`fs` reads in the VFS** (`rom-files.ts`, `localization-files.ts`, `code-view.ts`,
  `code-c-index.ts`, `decomp-view.ts`, `localizations/*`): they become `host.knowledge.read`,
  and the web build bundles those repo files (L9).
- `soe://ram/` and `soe://logs/` fill in once the emulator runs (S4). CDL and Ghidra paths stay
  empty on the web.

### 3.6 Keeping it one code base

- **Dependency rules** in `.depcruise.js`: `vscode` may only be imported from `src/hosts/vscode/`
  and `src/extension.ts`; Node built-ins only from `src/hosts/vscode/`, `tools/` and tests. Same
  style as `map-editor-core-is-game-neutral`.
- **A ratchet, `check:web`.** The number of files outside the hosts that import `vscode` or Node
  built-ins may only go down. Its baseline is written today, as `check:ui` does. Today: 68 of 602
  TS files under `src/` use `fs`, and 3 start other programs.
- **Two builds from one source.** `npm run build` (extension, Node) and `npm run build:web`
  (browser and worker, into `out/web/`). Both run in `npm test`'s tier, so a browser-only break
  shows up at once and not on the live site.
- **Tests against a fake host.** Host logic is tested with an in-memory `Host`, faster than tests
  that read ROMs from disk. `tools/ui/shoot.mts` shoots the web build in Dark, Light and No-ROM,
  as it does the webviews (standing rule 7). A `web` tier in `tests/tiers.json`.
- **Migration by tab, not all at once.** Each tab moves its host logic behind `Host` when it
  goes to the web (§6). The extension keeps working after every step, because its host is just
  the first implementation.

### 3.7 Our own page, or VS Code for the Web?

| | Our own page (recommended first) | VS Code for the Web (S7) |
|---|---|---|
| What it is | Our tabs in a small shell of our own | The open-source VS Code (Code - OSS, MIT), built as a static web app with our extension built in, like github1s |
| Size | A few MB, plus the emulator | About 15–20 MB before our extension |
| Gets for free | Nothing; we build the shell | Editor, language features, debugging UI, file explorer |
| Fits | Romhackers who want the tools, not an IDE | People who write Everscript |
| Legal extras | — | Use Code - OSS and Open VSX only; Microsoft's branded build and Marketplace may not be redistributed |

Both use the same `Host` layer: the VS Code host runs inside a browser extension host if it avoids
Node, which §3.6 guarantees. So S7 is an add-on, not a rewrite.

---

## 4. Deploying

### 4.1 When: only when `main` changes

Agents commit to `develop` many times an hour, and half-finished states must not go live. `main`
only moves on a deliberate merge, so the site follows releases. Nothing on `develop` deploys
automatically.

- Trigger: `push` to `main`, plus `workflow_dispatch` (a manual "Run workflow" button, for
  redeploying or deploying an older commit).
- Alternative, if `main` ever moves too often: deploy on a `web-v*` tag instead. Same workflow,
  different trigger.
- An optional `beta` site from `develop`, by hand only (manual dispatch), never automatic. GitHub
  Pages has one site per repository, so a beta would live in a second small repository or under
  a path of the main site.

### 4.2 The workflow

`.github/workflows/pages.yml`, with Settings → Pages → Source set to **GitHub Actions** (no
`gh-pages` branch, no build output in git):

```yaml
name: Website
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency: { group: pages, cancel-in-progress: true }

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { submodules: recursive }          # the snes9x core is a submodule
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - uses: mymindstorm/setup-emsdk@v14         # S4: builds the emulator core
      - run: npm ci
      - run: npm run check:legal                  # L1, L9 over the source
      - run: npm test                             # fast tier; runs without a ROM
      - run: npm run build:web                    # → out/web/
      - run: npm run check:web-output             # L1 scan of the built folder, credits complete (§5)
      - uses: actions/upload-pages-artifact@v3
        with: { path: out/web }
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: ${{ steps.d.outputs.page_url }} }
    steps:
      - id: d
        uses: actions/deploy-pages@v4
```

### 4.3 Details that matter here

- **No ROM in CI is a guarantee, not a gap.** Tests and builds that need a ROM are skipped in CI.
  That proves the site cannot contain anything made from one (L1).
- **The output scan** (`check:web-output`) refuses images, game file types and unknown binaries,
  checks that every bundled third-party file has a credits entry (§5), and fails above a size
  budget.
- **Paths.** The site lives under `/everscript-vscode/` unless a custom domain is used (Q2), so
  the build uses relative paths.
- **Caching.** Pages sets its own cache headers (about 10 minutes). Built files get a content
  hash in their names (`maps.3f9a1c.js`); `index.html` stays unhashed and small.
- **Offline.** A service worker caches the built files, so the site works offline after the first
  visit. The ROM is in IndexedDB anyway.
- **Version and source.** The footer shows the `package.json` version and the commit, linked to
  the source of that exact commit (also needed for L6).
- **Rolling back:** run the workflow by hand on the previous good commit, or revert the merge on
  `main`.
- **Limits.** Free Pages needs a public repository (this one is). 1 GB per site, a soft limit of
  100 GB of traffic a month, 10 builds an hour. The site bundles only what §2 lets in; the full
  extension bundle is not shipped.
- **Unrelated to `npm run deploy`.** That script installs the extension locally (release ritual).
  The website deploys only through CI; there is no local command that publishes it.

---

## 5. The legal and credits page

A page at `/legal` (linked from every footer). It is **generated at build time** from a
`credits.json` in the repository and the licence files themselves, so it cannot drift from what
the build actually ships. `check:web-output` fails when a bundled third-party file has no entry.

### 5.1 What it says

1. **What this site is.** An unofficial, non-commercial fan tool for analysing and modding
   Secret of Evermore (and, from S5, Secret of Mana and Terranigma) from a ROM you own.
2. **What it contains, and what it does not.** Our own code and our own written facts. No ROM,
   no game graphics, audio, text or other game data. Everything about a game is decoded from your
   ROM, in your browser, while you use it.
3. **Privacy.** Your ROM and your work stay in this browser (IndexedDB). Nothing is uploaded;
   there is no server, no analytics and no cookies. A "Forget my data" button.
4. **Trademarks.** "Secret of Evermore, Secret of Mana and Terranigma are trademarks of their
   respective owners. This project is not affiliated with or endorsed by them." No logos.
5. **Licences.** The site's own code: MIT (Q4). The bundled parts below, each with its full
   licence text and a link to its complete source.
6. **Credits** (§5.2).
7. **Contact.** A GitHub issue template for questions, corrections and rights holders' requests
   (L10). No personal e-mail address.

### 5.2 Credits

**Part of the site** (each ships its licence and source link):

| Part | Who | Licence | Where in the repo |
|---|---|---|---|
| Snes9x (the emulator the core is built from) | The Snes9x team | Snes9x licence: free for non-commercial use, source required | `src/core/emulator/core/snes9x2005-wasm/copyright` |
| snes9x2005 (the 2005 code base) | The libretro snes9x2005 maintainers | Snes9x licence | same |
| snes9x2005-wasm (the WebAssembly port) | lrusso; the debugger fork by r-bin | Snes9x licence | submodules `snes9x2005-wasm-vanilla`, `snes9x2005-wasm` |
| SPC700 / S-DSP emulation (in the core and in the music engine) | Shay Green (blargg) | LGPL-2.1 or later | `src/games/evermore/music/engine/NOTICE.md`, `apu_blargg.c` |
| Everscript compiler, from S6 | r-bin (`everscript` repository) | MIT | sibling repository |
| Pyodide, from S6, if used | The Pyodide project | MPL-2.0 | — |
| Monaco editor, from S6, if used | Microsoft | MIT | — |
| Code - OSS, from S7 | Microsoft and contributors | MIT | — |

The UI icons are our own (`src/core/webview/ui/icons.ts`), and no fonts are bundled. If that
changes, they get an entry.

**Knowledge from others** (as long as it is in what the site shows):

- The room, enemy, item and flag **names** that came from the two third-party tools named in
  `AGENTS.md` (D3, D4). Credit them as the source of those names for as long as the names stay
  (L7). Nothing else from those projects is used: no code, tables or layouts.

**Used to build and check, not part of the site** (a "thanks" section, clearly separated):

- MesenCE (reference emulator for WRAM checks), ares, Ghidra with ghidra-snes, REA, Calypsi,
  Asar (the patch format our exports are written for), Emscripten (builds the core). Listed so
  readers know what the facts were checked against. Before naming a tool, check it was really used
  and how its authors want to be credited.

---

## 6. Stages

Each stage leaves both the extension and the site working. The order puts what most visitors need
first, and leaves the expensive items (emulator, compiler) for later.

| Stage | What ships | Main work | Done when |
|---|---|---|---|
| **S0 Groundwork** | Nothing public yet | `Host` interface, `src/hosts/vscode/`, `hostChannel()`, the `check:web` ratchet and its baseline, depcruise rules, `build:web` producing an empty shell, theme stylesheet, `credits.json` and the generated legal page, the workflow without the deploy job | The extension passes everything unchanged; `build:web` builds in CI without a ROM |
| **S1 Maps, read-only** | Drop a ROM, room rail, one room in the editor | [web-map-editor.md](web-map-editor.md) W1–W5 | Shots in Dark, Light and No-ROM; a room renders like the game (standing rule 6) |
| **S2 Maps, editing** | Editing, custom maps in IndexedDB, patch and ROM export | web-map-editor W6–W7 | A custom room exported on the web plays in the game |
| **First public launch** | S1 or S2, the owner decides (Q5) | L5 review, L7 decided, legal page live | — |
| **S3 The other ROM tabs** | Characters, Scripts, Data, Music, World, Party, Scaling, Docs, RNG and Routes (static parts), Forest (baked), Memory (static), `soe://` inside the page | Each tab's host logic behind `Host`; `soe://`/`som://` onto `RomFileSystem`; bundled knowledge | Every tab shot in three themes; World and Party ROMs play |
| **S4 Emulator** | Play inside the page, live Memory and RNG, TAS recording | Core built in CI; `core/emulator` behind `Host`; check `SharedArrayBuffer` | A built ROM boots into the chosen room in the page |
| **S5 Other games** | Mana Maps, Terranigma Maps, then their rooms inside Evermore; Code tab per Q3 | Their `rom-source.ts` behind `Host`; two ROMs at once | Maps match the game (standing rule 6) |
| **S6 Compiler** | Everscript editor in the page, Build and Run, the forest generator | Python compiler under Pyodide, or a TS port; Monaco with our grammar | `act0-dog.evs` compiles in the browser into a ROM that plays |
| **S7 VS Code for the Web** (optional) | The whole extension in a hosted Code - OSS | Web extension entry, Open VSX | The extension runs on the site and on vscode.dev |

---

## 7. Open questions (owner)

- **Q1 Names (L7).** Rewrite the D3/D4 names before the first public launch, or launch showing
  ids?
- **Q2 Address.** `r-bin.github.io/everscript-vscode/`, or a custom domain or subdomain (its own
  browser storage, a cleaner address)?
- **Q3 Reconstructed C on the site.** Bundle it as the repository does, show only names and
  comments, or keep the C off the site?
- **Q4 Licence.** The repository is MIT, while the bundled snes9x core is non-commercial
  (`docs/license-research.md`). The site does not create that clash, but a public site makes it
  more visible. Keep MIT for our code and say clearly that the site as a whole is non-commercial,
  or switch licence first?
- **Q5 First launch.** Read-only maps (S1), or wait for editing and patch export (S2)?
- **Q6 Name.** What the site is called. It must not suggest an official product (L5).
