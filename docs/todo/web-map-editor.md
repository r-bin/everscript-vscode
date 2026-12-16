# Map editor on the web (GitHub Pages)

Status: 💡 draft, nothing built (2026-12-16). Stages S1–S2 of [github-pages.md](github-pages.md), the plan for the whole extension on the web.

**Goal.** Anyone can open the map editor in a browser, with no VS Code and no extension: drop in their own
ROM, browse and edit rooms, and take their result home. The page and the extension share almost all
of their code; neither one is a fork of the other.

**Why it can be legal at all.** The site ships only our code. Every fact about the game comes from
the visitor's own ROM, decoded in their browser at runtime, the same model the extension already
follows (standing rule 1, `AI_ARCHITECTURE_GUIDE.md` §3.8). Nothing derived from the game is ever on
our server.

---

## 1. The legal model

The rules L1–L10, where the visitor's data lives, and the legal page: [github-pages.md](github-pages.md) §1 and §5.
Every task below keeps them.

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

Only when `main` changes, never on every commit: [github-pages.md](github-pages.md) §4.

---

## 5. Open questions (owner)

In [github-pages.md](github-pages.md) §7 (names, address, first launch, licence).
