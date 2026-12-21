# core/patcher — the Patcher panel

**Everscript: Open Patcher.** Combine SNES patches made for one clean ROM (the library's selected ROM), any game.

- Left: the ROM map, one row per bank (64 KiB HiROM/ExHiROM, 32 KiB LoROM), 128 cells a row, MB lines and bank
  labels in the gutter. Past the game's end the map grows by whole MB in the extension tint, once a patch writes there.
  Green: bytes a patch writes; red: a conflict or revert; amber: the header checksum still to recompute.
- Side: patch files dropped anywhere on the page (from VS Code's Explorer hold Shift) or added with Add Patch…;
  switch them on and off, drag to reorder (earlier stays put under Autocorrect, later wins in the merge), remove.
  The same bytes twice are refused. The list (files with a path) is remembered between sessions.
- Autocorrect and Fix Checksum are toggles over the whole list; the shared Export button plays or writes the merged
  ROM (blocked while a collision is left).

| File | What |
|---|---|
| `panel.ts` | VS Code side: the panel, messages, remembering the list, building the export |
| `session.ts` | The list: add (applied alone; Asar assembled), refuse twins, on/off, order, re-apply on a ROM switch |
| `model.ts` | Pure: what the page draws (cells, rows, collisions), the merged ROM |
| `cells.ts` | Cell states, shared by the model and the page |
| `webview/` | `patcher.dom.ts` (page), `patcher-map.dom.ts` (canvas map), `patcher.css` |

The comparison and moves are `src/platform/patches/` (same code as `npm run patch:collisions`); how to read a result:
the `patch-collisions` skill. Test: `tests/tools/patcher-model.test.mts`; screenshots: `node tools/ui/shoot.mts --tabs patcher`.
