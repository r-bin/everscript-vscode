---
name: character-skins
description: "Use to export a character's sprites (the Boy's by default) as sheets with boundaries for skinning, to import a painted skin back into a ROM, or to change tools/skins."
---

# Character skins

A skin repaints a character's existing frames: `tools/skins/skins.mts` exports them as sprite sheets with a
boundaries layer and imports the painted sheets back into an Open Evermore tree's sprite blocks. Design, the import
rule and what was measured: `docs/open-evermore/skins.md`. Using a tree in general: `open-evermore-modding` skill.

## The standard loop

```sh
npm run build:ts                                              # once; the tool reads dist/ (png, sprite decoders)
node tools/skins/skins.mts export                             # → out/skins/boy/ (explodes out/open-evermore if absent)
# paint out/skins/boy/boy.png with boy.guide.png as a layer on top
node tools/skins/skins.mts import out/skins/boy --check-only  # what would change; conflicts, dropped pixels
node tools/skins/skins.mts import out/skins/boy --build       # blocks into the tree, then implode → <tree>/_build/evermore.sfc
```

- **Export from the tree you will import into.** The tool's default tree is `out/open-evermore`; `--tree` names
  another. With `--tree` naming an empty folder it explodes the *base* ROM there, never a modded ROM (explode
  refuses those); a mod is skinned from its own tree.
- **Check an untouched export first**: `import --check-only` must say 0 pixels. Anything else means the tree or
  `dist/` changed since export: export again.
- **Deliver the folder**, not single files: `<owner>.png` (paint), `.guide.png` (layer), `.preview.png` (look),
  `skin.json` (needed for import), `README.md` (legend for the artist).

## Rules for whoever paints (put them in front of the artist)

1. Keep the sheet's size and every frame where it is; import reads cells by position from `skin.json`.
2. Keep 16 colours. Indexed is best; RGB works if only the sheet's colours are used (others → nearest, counted).
   Colour 0, the opaque background, is transparent in game.
3. Paint only inside block outlines. Dark guide area = no block = dropped.
4. Magenta blocks are drawn by other characters too: painting them changes those characters.
5. A block repeats across frames: paint it once, in any frame. Painting the same block pixel two different ways is a
   conflict (import exits 1, first in sheet order kept).
6. Palette edits only with `import --palettes` and an indexed sheet. They change every user of that palette. On the
   single sheet the Boy's weapon slots 12–13 are placeholder green; `--layout animations` gives each weapon's own.

## Rules for changing the tool

- Legal (AGENTS.md §0.1): sheets and trees are ROM-derived. Output only under `out/` or outside the repo (export
  refuses other repo folders); never commit a sheet, preview or `skin.json`; tests use made-up trees.
- Export and import share `tools/skins/layout.mts` (rows, composition, placement). Never compute a cell or a pixel's
  owner in only one of them. Import refuses a `skin.json` whose cells differ from the tree, so keep it that way.
- Paint order and flips follow `composeSprite` (`src/games/evermore/maps/sprites.ts`); if that changes, change
  `compose` in `layout.mts` with it (`animation-script` skill).
- "Shared" means drawn by a metasprite neither in `<owner>/` nor played by the owner (`foreignBlocks`). It is not the tree's
  `shared/` folder, which is much wider.
- Packing is free to change (cells are read back by position), but the guide colours (`GUIDE` in `skin.mts`) are
  documented in the docs and the exported README: change all three together.
- Test: `node tests/tools/skins.test.mts` (unit, no ROM). A change to import also needs the ROM proof of
  `docs/open-evermore/skins.md` §4: paint, `import --build`, decode the built ROM's blocks against the tree, look in game.
