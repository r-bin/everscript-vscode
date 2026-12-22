# src/games/evermore/sprites — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).
Related skills: `animation-script`, `map-entities` (`.agents/skills/`).

## Owns
- The radar panel's **Characters** tab: characters/enemies/NPCs and their stats and
  hitboxes, the animation catalog, and the animation player. Raw sprites are host-side only
  (`raw-sprites.ts`); the page opens a sprite as `soe://rom/assets/sprites/<addr>/`.
- Host side: `character-model.ts`, `animation-*.ts`, `frame-compose.ts`,
  `projectile-render.ts`, `target.ts`, `dog-forms.ts`, `raw-sprites.ts`, `thumbnails.ts`,
  `sprites-tab.ts`, `index.ts`, `radar-host.ts` (the tab's messages, routed by `extension.ts`). Browser side: `webview/` (concatenated into the radar page).

## Dependencies
- `src/games/evermore/maps/` (pure ROM functions: `rom.ts`, `sprites.ts`, `character-record.ts`,
  `character-animation.ts`, `animation-vm.ts`, `animation-opcodes.ts`, `projectiles.ts`,
  `hit-test.ts`, `png.ts`, required from `dist/games/evermore/maps/`).
- `../rom-readers.ts`.
- No dependency on `src/games/evermore/rooms/`, `src/games/evermore/debugger/`, `src/games/evermore/scaling/`, or `vscode`.

Existing exceptions (do not add more):
- `character-model.ts` and `animation-catalog.ts` require `../language/data/index.json`
  (enum definitions for external animations), a platform domain's file rather than a
  `soe://` read.

## Invariants
- The animation and entity rules this tab encodes (attack facing rounding, stamina →
  attack level, palette precedence, the home palette slot, Dog forms) are in the
  `animation-script` and `map-entities` skills. Follow them; do not restate them here.
- Do not port or copy code, tables or layouts from the third-party tools the root `AGENTS.md` names; derive
  from the ROM with a test (guide §3.8).
- Keep each file under the Max LOC listed in the README's file table.
- `webview/` load order: `palette-picker` and `character-picker` bundles (`core/webview/ui/`), `sprites-lazy.js`, `sprites-script.js`, `sprites-motion.js`,
  then `sprites-view/` (`src/games/evermore/memory/webview/index.ts`).

## Tests
- `tests/memory/sprites.test.js` — unit (tab HTML scaffold) and rom tier (ROM-backed
  checks skip without an Evermore ROM in the ROM library).
