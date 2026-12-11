# Character skins

Status: **built 2026-12-11** (`tools/skins/`). How-to and rules: the `character-skins` skill. Back to [README.md](README.md).

A skin repaints a character's existing frames. `tools/skins/skins.mts` draws every frame a character's animations
play onto sprite sheets, with their boundaries on a separate layer. It then reads the painted sheets back into the
sprite blocks of an Open Evermore tree, which `implode` builds into a ROM. Frames, blocks, positions and scripts stay
as they are. Only pixels (and, on request, the palettes) change.

---

## 1. Commands

```sh
S=tools/skins/skins.mts
node $S export [--owner boy] [--layout sheet|animations] [--out out/skins/<owner>] [--tree out/open-evermore] [--rom <path>]
node $S import <skin-dir> [--tree out/open-evermore] [--palettes] [--check-only] [--build]
```

- **export**: if `--tree` holds no tree, the tool explodes `--rom` (else the ROM library's base ROM) into it first.
  Explode only takes a clean base ROM, so to skin an already modded ROM, export from that mod's own tree.
  A folder in the repository outside `out/` is refused, because the sheets come from the user's ROM.
- **import**: writes only the block PNGs that changed (and with `--palettes`, the palette JSON). `--build` then runs
  `implode <tree>` → `<tree>/_build/evermore.sfc`. Exit 1 on a conflict.
- `--owner` is a folder of `animations/` (`boy`, `dog`, an enemy). Everything here was measured on the Boy.

## 2. The files

| File | What | Read back |
|---|---|---|
| `<owner>.png` | indexed, 16 colours. Colour 0 is an opaque key colour, as on a classic sheet; the game never draws it | yes |
| `<owner>.guide.png` | the boundaries, RGBA, to lay over the sheet as a layer | no |
| `<owner>.preview.png` | sheet and guide flattened, to look at | no |
| `skin.json` | `open-evermore/skin` v1: owner, layout, sheets (file, palette, size), one cell per frame (animation, facing, frame, metasprite, x, y, w, h, origin) | yes |
| `README.md` | the legend, for whoever paints | no |

**Layout.** Each animation is laid out on its own lines in record order (stand, walk, run…), then the rest by name.
Its facings sit side by side, up to 16 frames per line. A facing that is `same_as` another is not repeated. Every frame of one animation gets the same cell size and
origin, so the frames stand on the same feet. A 1-pixel gutter around each cell holds the grid line. `--layout
animations` writes one sheet per animation, each in that animation's palette. The default single sheet uses the
character record's palette.

**Guide legend.** Grey: cell. Dark: no block, so paint there is dropped. Green: 16×16 block. Yellow: 8×8 block.
Magenta: a block another character draws too. Cyan: the metasprite's culling box. Red cross: the origin (the feet).

## 3. Import: where a painted pixel goes

1. The painted sheet is compared with the sheet drawn from the tree **now**. Only changed pixels count.
2. A changed pixel goes to the block that **shows** it in that frame. Where nothing shows, it goes to the topmost
   block covering it. Paint order is the game's: priority ascending, then the later chunk first
   (`composeSprite`, `src/games/evermore/maps/sprites.ts`). Flips are undone to find the block pixel.
3. A block appears in many frames. An unchanged copy never undoes an edit made in another frame, so a block can be
   painted in any one of its frames. Two different edits of one block pixel are a **conflict**: the first in sheet
   order is kept, and the import exits 1.
4. Paint outside every block is **dropped** and counted per frame. A skin cannot add blocks.
5. An RGB save is read by colour. An unchanged pixel keeps its colour number, which keeps two equal colours (the
   Boy's slots 12 and 13) apart. Other colours: exact match, else nearest (counted). An indexed save is read by number.
6. `--palettes`: an indexed sheet whose PLTE differs from the palette writes it to `palettes/sprites/<name>.json`,
   rounded to SNES colours (5 bits a channel). Every user of that palette changes with it.
7. If the tree's frames differ from `skin.json` (an animation or metasprite changed after export), import refuses.
   Export again.

Alias blocks (`<name>.json`, whose bytes are other blocks') are reported and left alone.

## 4. What was measured (US 1.0, 2026-12-11)

- The Boy: 74 animations, 1,068 cells, 963 distinct metasprites (`boy/` and 199 the tree files under `shared/`).
  The single sheet is 1521×5490 px. Export takes ~1 s on an exploded tree.
- The tree's `shared/` folder (blocks and metasprites) is wider than "other characters": it also holds the Boy's own
  frames that another folder's script plays. Counted the skin's way (a block drawn by a metasprite that is neither in
  `boy/` nor played by the Boy), the Boy shares **16** blocks, in his knockback frames.
- `sprite2` (op `0x2C`) sets the second metasprite an entity draws. Each is its own cell (the Boy's stand rows hold
  a shadow-only cell next to the body).
- The Boy's palettes (`palettes/sprites/boy_*`), compared with `boy_unarmed`: `bazooka`, `gladiator_sword` and
  `spiders_claw` differ in slots 0, 3, 12, 13. `bronze_axe`, `crusader_sword` and `neutron_blade` differ in 6–14,
  `bone_crusher` in 0 and 6–14, `black` in 0–14. `boy_unarmed` has the placeholder green in 12–13. So the single sheet
  shows weapon pixels green, and only `--layout animations` shows each weapon's animations in its own colours.

**Round trip proven (2026-12-11).** Colours 9–11 were repainted to 6–8 on the whole Boy sheet (87,384 pixels) and one
stray pixel was painted outside the blocks. Import changed 1,388 blocks and dropped the stray pixel. Importing again
changed nothing. The built ROM decodes (`decodeSpriteBlock`) to the tree for all 11,118 blocks, and the attract
demo, booted headless, shows the Boy blue-haired. Unit test: `tests/tools/skins.test.mts` (no ROM).

## 5. Open

- No BPS/IPS output yet. Sheets, painted or not, are drawn from the game's art: they stay under `out/` (or outside
  the repo) and are never committed (AGENTS.md §0.1). A patch writer is planned for Open Evermore (`tool.md` §1).
- A block pixel hidden in every frame (always under another block) cannot be painted.
- New frames, bigger frames or more blocks need metasprite and block edits in the tree (`animations.md`), not a skin.
