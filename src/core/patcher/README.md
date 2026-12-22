# core/patcher — the Patcher panel

**Everscript: Open Patcher.** Combine SNES patches made for one clean ROM (the library's selected ROM), any game.

- Left: the ROM map, one row per bank (64 KiB HiROM/ExHiROM, 32 KiB LoROM), 128 cells a row, MB lines and bank
  labels in the gutter. Past the game's end the map grows by whole MB in the extension tint, once a patch writes there.
  Each patch has its own color (`--pt-c0…9`); two patches on a cell show as stripes, with a red edge when they
  conflict. The header checksum is drawn as a border + top-right corner triangle (amber: stale; green: fixed) so it
  never hides a patch color.
- **Expert** toggle in the header (default OFF): Normal mode shows plain-English summaries, decoded hunk insights
  (trimmed hooks, code edits, text edits, numeric deltas), and hides raw hex grids, pointer arrows, and addresses.
  Expert mode reveals Hex + ASCII byte diffs, segmented extension blocks (classification, compression, confidence,
  amber dashed outline for blocks with no pointer to their exact start), trimmed/full hooks & pointers, and fill tags.
- Floating bottom-center pill dock: toggle **Regions** (subtle tint on untouched clean cells from the game's annotator),
  cycle **Hooks** (`Selected` / `All` / `Off`, Expert mode), and zoom (`−`, `Fit`/percent, `+`; also `Ctrl`/`⌘`+wheel and `+`/`-`/`0`).
- Collapsible **Inspector** drawer below the map: click any cell or collision to inspect byte-by-byte Hex + ASCII diffs
  (clean ROM vs each patch, winner tag, Off/Solo actions, entering/leaving hooks with jump buttons); click a patch card
  to pin it (dims unrelated cells, draws its hooks) and inspect its touched regions, hooks, Autocorrect moves/rewrites,
  warnings, growth fill, and `.moved.ips` export.
- Right side rail (resizable via drag splitter, persisted): smart drop zone (compact once patches are loaded; VS Code
  asks for Shift while dropping), bulk actions (`Reload all`, `All off`/`All on`, two-step `Clear`), priority hint,
  constant-height 3-row patch cards (so toggling never shifts switches vertically; `#order`, toggle, `Solo`, `Reload`,
  `Reveal`, `Remove`, inline `Moved`/`Fill` tags, single-line summary retained while off, drag-to-reorder with insertion
  line, `Alt+↑/↓`), conflict summary splitting Extension vs Game memory, filter chips (`All` / `To fix` / `Shared`), and
  3-line collision cards with colored patch chips.
- Growth fill (`$00` past the game's end) is stripped on load for IPS, BPS, built ROMs, and Asar assemblies; the built
  ROM is padded to a valid power-of-two size anyway.
- `Autocorrect` and `Fix Checksum` persist across sessions alongside the disk-backed patch list; the shared Export
  button plays or writes the merged ROM (blocked while a collision is left). `ⓘ` opens a portal-mounted guide popover.

| File | What |
|---|---|
| `panel.ts` | VS Code side: panel with inlined CSS/JS + boot error trap, serializer for reloads, messages (inspect, reload, solo, clear, exportMoved, reveal), persistence, export |
| `session.ts` | The list: add (applied alone; Asar assembled + fill stripped), refuse twins, toggle, solo, reload, clear, reorder |
| `model.ts` | Pure: what the page draws (cells, rows, collisions, RLE region map, ext/game split, move rewrites), merged ROM |
| `inspect.ts` | Pure: single-cell byte runs (written/conflict/revert/same/checksum), clean vs patch bytes, hooks in/out |
| `cells.ts` | Cell states and the palette size, shared by the model and the page |
| `annotate.ts` | The annotator registry (regions, byte detail, optional pointer/block/hunk hooks) and `RegionIndex` |
| `classify.ts` | Pure: extension block segmentation, content & compression classifier, game-hunk insight, Normal-mode summary |
| `hooks.ts` | Soft-patch hook/pointer recovery (4-byte long ops including trimmed, game pointers, raw 24-bit ptrs to block starts) |
| `webview/` | `patcher.dom.ts` (page), `patcher-map.dom.ts` (canvas map), `patcher-inspector.dom.ts` (drawers, icons, popover), `patcher.css` |

The comparison and moves are `src/platform/patches/` (same code as `npm run patch:collisions`); how to read a result:
the `patch-collisions` skill. Tests: `tests/tools/patcher-model.test.mts`, `tests/memory/patcher-dom.test.mts`;
screenshots: `node tools/ui/shoot.mts --tabs patcher`.
