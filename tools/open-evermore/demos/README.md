# Open Evermore Demos

Playable, end-to-end mods stored as clean overlay recipes (`demo.json` + optional `files/` + `verify.lua`), never full exploded trees, ROM bytes, PNGs, or binary patches ([demos.md](../../../docs/open-evermore/demos.md)).

## Structure of `demos/<name>/`

- `demo.json`: metadata, `transforms` (the mod), optional `scene` (boot shortcut to showcase the feature from power-on), and `verify` screenshot assertions.
- `files/`: optional authored `.txt`, `.json`, or `code/*.asm` files copied into the exploded workspace via `{ "op": "copyFiles" }`.
- `writeSpriteBlocks`: encodes clean indexed pixel rows (`.123456789ABCDEF` JSON) against a palette in the exploded tree into `sprites/blocks_16/` or `sprites/blocks_8/` and registers new names in `_enum.json`, keeping PNGs out of git.
- To change a vanilla routine use `replaceText` (`target`, `find`, `replace`, `count`; a different match count is an
  error): the repository must not hold the routine.
- `verify.lua`: headless MesenCE (`--testrunner`) Lua verification script emitting `OE_PASS`, `OE_FAIL`, `OE_PNGHEX`, and `OE_DONE`.

## Commands

```sh
node tools/open-evermore/open-evermore.mts demo list
node tools/open-evermore/open-evermore.mts demo apply <name|all> <dir> [--no-scene]
node tools/open-evermore/open-evermore.mts demo verify <name|all> [rom] [--random [seed]] [--asar]
```
