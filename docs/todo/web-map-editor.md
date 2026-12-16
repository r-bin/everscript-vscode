# Map editor on the web (GitHub Pages)

Status: 💡 draft, nothing built (2026-12-16).

**Goal.** Anyone can open the map editor in a browser, with no VS Code and no extension: drop in their own
ROM, browse and edit rooms, and take their result home. The page and the extension share almost all
of their code; neither one is a fork of the other.

**Why it can be legal at all.** The site ships only our code. Every fact about the game comes from
the visitor's own ROM, decoded in their browser at runtime, the same model the extension already
follows (standing rule 1, `AI_ARCHITECTURE_GUIDE.md` §3.8). Nothing derived from the game is ever on
our server.

---

## 1. The legal model

Every phase below must keep all of these. A phase that breaks one does not ship.

| # | Rule | How it is held |
|---|---|---|
| L1 | **No ROM, no ROM bytes, nothing decoded from one** in the deployed site: no tile sheets, previews, room images, palettes, music, text or tables baked in at build time. | The web build only bundles code. A deploy step runs `check:legal` over the source **and** a scan of the built folder: refuse any image, any `.sfc`/`.smc`/`.spc`, any binary over a size cap that is not our WASM. |
| L2 | **The visitor's ROM never leaves their browser.** No upload, no server, no analytics or error reports that carry ROM bytes, decoded data or file names. | Static hosting only (there is no server to send to). No third-party scripts. The page states it: "Your ROM stays in this browser." |
| L3 | **Only known ROMs are accepted.** A dropped file is identified by hash (the ROM library's identification, `games-and-roms` skill), and unknown files are refused with a plain message. | The same identification code as the extension, so the web build supports the same releases. |
| L4 | **What leaves the page is the visitor's own work.** Built ROMs are made locally from the visitor's ROM and saved with a download. To share a mod, the page offers a **patch** (BPS, or the Asar export) by default, not a full ROM. | `core/roms/export` and the Asar export, run in the browser. |
| L5 | **No trademarks or art of the game.** No logo, box art, screenshots or game music on the landing page. The game's name is used only to describe compatibility ("an unofficial map editor for your Secret of Evermore ROM"). | Landing page review in the first deploy PR; a "not affiliated with Square Enix" line in the footer. |
| L6 | **Licenses travel with the code.** The snes9x core is licensed for **non-commercial use only** (`src/core/emulator/core/snes9x2005-wasm/copyright`; `docs/license-research.md`). The site carries no ads, paywall or sponsorship gate, ships the core's copyright file, and links its source. | `/licenses` page generated at build time from the bundled components. |
| L7 | **The names (D3, D4) are decided before launch.** Room, enemy, item and flag names that came from the third-party tools stay in the repo for now (`docs/cleanup.md` D3, D4). A public site shows them far more widely than a repository does. | Owner's call: rewrite them in our own words first (preferred), or ship with ids and our own rewritten names only. |
| L8 | **Games stay apart** (standing rule 4). Each game's ROM is identified, stored and decoded by its own code; a Mana ROM never unlocks Evermore features or the reverse. | The same `src/games/<game>/` boundaries; the web host only wires them up. |

Storage note: the ROM and the visitor's custom maps are kept in **IndexedDB** on the visitor's machine
(`navigator.storage.persist()` asks the browser not to evict it). A "Forget ROM" button deletes it.
All of `r-bin.github.io/*` is one browser origin, so any other project page there could read that
storage. A custom domain or subdomain for the editor separates it (open question Q2).

---

## 2. Shared code, two hosts

Today the editor page ([`rooms/webview/`](../../src/games/evermore/rooms/webview/),
[`core/map-editor/`](../../src/core/map-editor/)) is plain browser code. It talks to the extension
only through `vs.postMessage` (about 45 commands: `requestRoomTiles`, `requestDeco`,
`saveCustomMap`, `mapPlayRom`, …). Everything that has to change is on the side that answers
those messages.

| Part | Shared? |
|---|---|
| Editor page, map-editor core and shell, shared UI (`core/webview/`) | All of it, as is. |
| Decoding and drawing (`rooms/rendering/`, `games/evermore/maps`, deco and widget previews, collision solver) | Nearly all of it: pure computation on ROM bytes. Node `Buffer` becomes `Uint8Array`. |
| Message handlers (`rooms/editor-host*.ts`) | Shared after the refactor in W1. |
| Building a ROM (`platform/snes/patch-journal.ts` `assembleTold`, the Asar export, `core/roms/export`) | Shared: our own TS assembler, no native tool needed. |
| ROM source, storage, file output, Play | Two small implementations of one interface (W1). |
| Workspace features (`.evs` room content, dragging entities to edit script lines, Lua watchers) | VS Code only; switched off on the page. |

```ts
interface EditorHost {
  rom(): Promise<Uint8Array | undefined>;                    // VS Code: ROM library · web: IndexedDB
  store: KeyValueStore;                                      // custom maps, widgets, UI prefs
  saveFile(name: string, bytes: Uint8Array): Promise<void>;  // save dialog · download
  play(rom: Uint8Array): Promise<void>;                      // emulator panel · in-page emulator
  workspace?: WorkspaceFeatures;                             // VS Code only
}
```

On the web, the handlers run in a **Web Worker**. A stand-in for `acquireVsCodeApi()` sends the
page's messages there and posts the replies back, so the editor page cannot tell the difference.

---

## 3. Work

### Core (needed for any web version)

- 🔴 **W1 Handlers behind `EditorHost`.** Move the logic of `editor-host.ts`,
  `editor-host-suggest.ts` and `editor-host-rom.ts` into handlers that receive an `EditorHost` and
  import neither `vscode` nor `fs`/`path`/`os`. The extension keeps working through a VS Code
  implementation. Worth doing even without the site, because it separates the editor from VS Code.
  Tests run against a fake host.
- 🔴 **W2 Dependency rule.** Add a `.depcruise.js` rule that shared modules may not import `vscode`,
  `fs`, `path`, `os` or `child_process`, in the style of `map-editor-core-is-game-neutral`.
  `rom-readers.ts`, `custom-store.ts`, `widget-store.ts`, `room-variants.ts` and `lua-watchers.ts` are
  the known offenders.
- 🔴 **W3 Web build.** An `npm run build:web` script: one esbuild bundle per entry (page, worker) for
  the browser into `out/web/`, relative paths (the site lives under `/everscript-vscode/`), hashed
  file names (Pages sends no cache headers). Fits the per-page bundles planned in
  [port-to-ts.md](port-to-ts.md).
- 🔴 **W4 Web host.** Drag-and-drop plus `<input type=file>` (touch devices cannot drop), copier
  header stripped, identification (L3), IndexedDB store, "Forget ROM", and the "ROM not found, drop
  it again" state (Safari clears site storage after 7 days without a visit).
- 🔴 **W5 Read-only spike, the first milestone.** Load a ROM, show the room rail in vanilla order
  (`room-lists` skill), open one room in the editor read-only. Verified with `tools/ui/shoot.mts`
  in Dark, Light and No-ROM (standing rule 7). A blank render counts as broken (standing rule 6).
- 🟡 **W6 Editing and saving.** Custom maps and widgets in IndexedDB; export and import as a file,
  so work survives eviction and can move between browsers.
- 🟡 **W7 Export.** The patch (L4) and the built ROM as downloads, through the shared builders and
  the Asar export.

### Optional: snes9x previews

- 🟢 **E1 Play in the page.** The bundled `snes9x2005-wasm` core (vanilla variant) in an in-page
  panel: build the ROM from W7, boot it into the edited room through the play-start menu. Needs the
  core's licence file shipped (L6). Check first whether the core needs `SharedArrayBuffer`: Pages
  cannot send the COOP/COEP headers it requires (workaround: `coi-serviceworker`).
- 🟢 **E2 Live preview.** A small running-game view next to the editor that reloads on change.
  Gamepad support (`core/emulator/gamepad.ts`) and keyboard mapping. No save states or recordings
  are stored beyond IndexedDB.
- ⚠️ The debugger core variant (DAP, script hooks) stays VS Code only.

### Optional: other games

- 🟢 **G1 Mana maps** (`src/games/mana/maps`). Same model with its own ROM identification. The Mana
  editor never saves to a ROM ([multi-game.md](../architecture/multi-game.md) §8), so on the web
  it is a viewer and editor with export to file only.
- 🟢 **G2 Terranigma rooms** (`src/games/terra`). Same as G1, once its maps render in the core
  editor (standing rule 6).
- 🟢 **G3 Mana or Terranigma rooms inside Evermore** (`games/evermore/imports/mana`, `.../terra`).
  Needs **both** ROMs in the browser, each identified separately (L8). Output follows L4: a patch
  or a locally built ROM, never a hosted one.
- 🟢 **G4 vscode.dev.** The same browser build is most of a web extension
  (`"browser"` entry), so the extension would also run on vscode.dev and github.dev. Later.

---

## 4. Deploying

**Deploy when `main` changes, not on every commit.** Agents commit to `develop` many times an
hour, and half-finished states must not go live. `main` only moves on a deliberate merge, so the
site follows releases.

- Workflow `.github/workflows/pages.yml`: on `push` to `main`, plus `workflow_dispatch` (a manual
  "Run workflow" button, for redeploying the same commit).
- Steps: `npm ci` → `npm run check:legal` → `npm test` (fast tier) → `npm run build:web` → the
  output scan (L1) → `actions/upload-pages-artifact` → `actions/deploy-pages`. `concurrency: pages`
  with `cancel-in-progress`, so two quick merges deploy once.
- Settings: Settings → Pages → Source: **GitHub Actions** (no `gh-pages` branch, no build output in
  git). Free Pages needs a public repository; this one is.
- The page footer shows the version from `package.json` and the commit, so a bug report says
  which build it came from.
- Optional later: a `beta` environment deployed by hand from `develop` (manual dispatch only),
  never automatic.
- Limits: 1 GB per site, a soft limit of 100 GB of traffic a month. The bundle holds only the
  editor, the decoders and, from E1, the emulator WASM; the full extension bundle is not shipped.

---

## 5. Open questions (owner)

- **Q1** Names (L7): rewrite D3/D4 names before the first public deploy, or launch with ids?
- **Q2** Domain: `r-bin.github.io/everscript-vscode/` or a custom domain or subdomain (its own
  browser storage, a cleaner address)?
- **Q3** Scope of the first launch: the read-only viewer (W5) alone, or wait for editing plus
  patch export (W6, W7)?
- **Q4** Repository licence: MIT today, while the bundled snes9x core is non-commercial
  (`docs/license-research.md`). The site does not change that clash, but publishing it makes the
  question more visible.
