# core/patcher — the Patcher panel

**Everscript: Open Patcher.** Combine SNES patches made for one clean ROM (the library's selected ROM), any game.

- Left: the ROM map, one row per bank (64 KiB HiROM/ExHiROM, 32 KiB LoROM), 128 cells a row, MB lines and bank
  labels in the gutter. Past the game's end the map grows by whole MB in the extension tint, once a patch writes there.
  Green: bytes a patch writes; red: a conflict or revert; amber: the header checksum still to recompute.
- Side: patch files dropped anywhere on the page (VS Code asks for Shift while dropping; a drop that carries no file opens the file dialog) or added with Add Patch…;
  switch them on and off, drag to reorder (earlier stays put under Autocorrect, later wins in the merge), remove.
  The same bytes twice are refused. The list (files with a path) is remembered between sessions.
- Growth fill a patch writes ($00 past the game's end, only there to make the file bigger) is taken out when it is
  read (`platform/patches/files.ts`); the row says "Fill removed"; the built ROM is padded to its size anyway.
- Each patch has its own color (`--pt-c0…9`: far-apart hues, light and dark alternating; red is left to conflicts); two patches on a cell show as stripes, with a red edge
  when they conflict. Hovering a patch outlines its cells and draws its hooks (JSL/JML it writes into the game
  that land in the extension) as curved arrows; dashed red: the target is empty.
- What each patch changes, by kind, when the game registered an annotator (`annotate.ts`; Evermore's is
  `games/evermore/rom/patch-regions.ts`): Strings (by key number), Maps, Scripts, Tables, …; Extension; "Code or
  unmapped" for the rest. Collisions say where they are.
- Autocorrect and Fix Checksum are toggles over the whole list; the shared Export button plays or writes the merged
  ROM (blocked while a collision is left).

| File | What |
|---|---|
| `panel.ts` | VS Code side: the panel, messages, remembering the list, building the export |
| `session.ts` | The list: add (applied alone; Asar assembled), refuse twins, on/off, order, re-apply on a ROM switch |
| `model.ts` | Pure: what the page draws (cells, rows, collisions), the merged ROM |
| `cells.ts` | Cell states and the palette size, shared by the model and the page |
| `annotate.ts` | The annotator registry (a game names its ROM's regions) and the byte → region index |
| `hooks.ts` | Long jumps from the game into the extension, read from a patch's bytes |
| `webview/` | `patcher.dom.ts` (page), `patcher-map.dom.ts` (canvas map), `patcher.css` |

The comparison and moves are `src/platform/patches/` (same code as `npm run patch:collisions`); how to read a result:
the `patch-collisions` skill. Test: `tests/tools/patcher-model.test.mts`; screenshots: `node tools/ui/shoot.mts --tabs patcher`.
