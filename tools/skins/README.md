# tools/skins — character skins

Export a character's frames (the Boy's by default) from an Open Evermore tree as sprite sheets with a boundaries
layer; import the painted sheets back into the tree's sprite blocks and build the ROM.
Docs: [docs/open-evermore/skins.md](../../docs/open-evermore/skins.md). How-to and rules: the `character-skins` skill.

| File | What | Max LOC |
|---|---|---|
| `skins.mts` | the CLI: `export`, `import`; explodes a missing tree, implodes on `--build` | 120 |
| `skin.mts` | `exportSkin` (sheet, guide, preview, `skin.json`), `importSkin` (the pixel → block rule) | 250 |
| `layout.mts` | shared by both: rows from the animations, frame composition in the game's paint order, placement | 200 |

Test: `tests/tools/skins.test.mts` (unit, a made-up tree, no ROM).
