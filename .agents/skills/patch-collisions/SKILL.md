---
name: patch-collisions
description: "Use before shipping, combining or reviewing ROM patches (IPS, BPS, Asar .asm, a built ROM): list bytes two patches both write (goal 0), move extension code apart, merge with a fixed checksum."
---

# Patch collisions

Patches meant to go into one ROM must not write the same bytes: whichever goes last wins, and the
other breaks silently (a hook half overwritten, a table with another patch's code in it). The tool
applies every patch **alone** to the clean ROM and compares what each one writes.

```
npm run patch:collisions -- <rom> <patch>... [--same] [--json] [--asar <bin>] [-D<name>[=<value>]...]
    [--autocorrect] [--free <from>-<to>]... [--out <merged.sfc>] [--fixchecksum] [--force]
```

- `<rom>`: the clean ROM the patches are made for (Evermore: `npm run roms` shows the base ROM's path).
  A copier header is dropped.
- `<patch>`: any mix of
  - `.ips`: every byte its records cover counts, also bytes it writes back unchanged;
  - `.bps`: checked against the ROM's CRC-32 first (a patch for another ROM fails, exit 2);
  - `.asm` / `.asar`: assembled by Asar onto a copy of the ROM (`--fix-checksum=off`, run from the
    patch's folder so `incsrc` works; `-D` defines go to every Asar run; Asar from `--asar`, `ASAR`,
    `PATH` or `../asar/asar/bin/asar`);
  - `.sfc` / `.smc` / `.bin` / `.rom`: a built ROM, by its difference from the clean ROM.
- `--out <file>`: all patches merged in command-line order. Refused while a conflict or revert is left
  (`--force` writes it anyway: the later patch wins). Default with `--autocorrect` / `--fixchecksum`:
  `out/patch-collisions/merged.sfc`.
- `--fixchecksum`: the merged ROM's header checksum pair, its ROM size byte grown to fit, and a grown ROM
  padded with `$00` to that size (Asar stops at its last byte; the console's sum needs a real size).
- Exit 0: no conflict and no revert (after `--autocorrect`: none left). 1: at least one. 2: a patch could
  not be read or assembled.
- Needs `dist/` (`npm run build:ts`; `npm test` builds it).

In VS Code: **Everscript: Open Patcher** (`src/core/patcher/`) shows the same over a ROM map, drop files in,
toggle, reorder, Autocorrect, Fix Checksum, export. Each patch has its own color; hovering one draws its hooks
(JSL/JML from the game into the extension; dashed red: into bytes no patch fills). A game's annotator
(`registerPatchAnnotator`, Evermore: `src/games/evermore/rom/patch-regions.ts`) names what each patch changes
(strings by key number, rooms, scripts, tables) and where each collision is.

Code: `src/platform/patches/` (`collisions.ts` the comparison and merge, `relocate.ts` autocorrect, `files.ts`
reading patch files and the merged checksum), CLI `tools/patch-collisions/patch-collisions.mts`, BPS reader `src/platform/bps.ts`, checksum `writeChecksum` in
`src/platform/snes/hirom.ts`, tests `tests/tools/patch-collisions.test.mts`, `tests/tools/patcher-model.test.mts`.

## Reading the result

A run is a stretch of bytes owned by the same set of patches; it takes its worst byte's kind.

| Kind | Means | Counts |
|---|---|---|
| `CONFLICT` | the patches leave different bytes there | yes: fix it |
| `REVERT` | one patch changes a byte that another (an IPS record) writes back to the clean value | yes: the change survives only if its patch goes last |
| `same` | every patch writes the same new value (`--same` lists them) | no, but the patches depend on each other there: remove one and the other breaks |
| checksum | the header checksum pair (`$FFDC`-`$FFDF` in HiROM) | no: recompute after merging |

Each run prints its file offset, the bus address in the map the header names, the clean bytes and
each patch's bytes (16 at most; `--json` has them all).

## --autocorrect

Moves only **extension memory**: bytes past the clean ROM's end, plus ranges you declare free with
`--free $F0:0000-$F0:FFFF` (bus, in the ROM's map) or `--free 300000-30FFFF` (file offsets). The game's
own bytes never move (the game reaches them by addresses nobody rewrites); clashes there are `STUCK`.

- The earlier patch (command-line order) stays; a later one whose extension bytes differ from an
  earlier one's moves. Identical bytes (a shared include) stay shared.
- A patch's footprint in one bank moves as one piece, by **whole banks** (upward first, up to the map's
  limit: 4 MB HiROM/LoROM), so its 16-bit addresses (JSR, tables, reads with PHK : PLB) stay right.
- Rewritten in the bytes that patch writes: every 24-bit value pointing into the piece (JSL/JML in its
  hooks, long loads, `dl` tables), `LDA #bank : PHA : PLB` (8- or 16-bit A), `PEA` + `PLB`, `MVN`/`MVP`.
  Every rewrite is listed; `CHECK` lines are bank bytes it could not tell apart (another `LDA #bank`):
  read them.
- Not seen: a 24-bit value in data that happens to look like a pointer into the piece (it gets rewritten:
  read the list), and a patch that calls into another patch's moved code.
- Each moved patch is written as `<name>.moved.ips` next to the merged ROM (relative to the clean ROM).
  An Asar source still says the old `org`: change it there for good, the `.moved.ips` is the proof of where.
- Proof it was done right: assemble the moved Asar patch at the new bank and compare with the
  `.moved.ips` result (done for v0.588.0: byte-identical).

## Traps

- **Each patch is applied alone.** Two Asar patches that each `freecode` into the same free space
  collide here even though Asar run on the combined ROM would have placed the second one elsewhere.
  That is a real collision for IPS/BPS distribution (built separately); for a combined Asar build,
  apply them in one Asar run instead and check the result with the next trap in mind.
- **Built ROMs carry their own collisions.** A built `.sfc` owns every byte it differs in, its
  checksum and size byte included; compare builds of the same base ROM only.
- **Bytes past the clean ROM's end** count when they are not `$00` (the fill Asar and IPS growth use),
  also inside IPS records. Growth fill (a patch growing the ROM by writing `$00`, e.g. Debug Menu v1.3's RLE
  records over all of the 4th MB) is taken out of the patch when it is read (`withoutGrowthFill`, files.ts: the
  image ends at its last own byte, `removedFill` counts it; the CLI prints it, the Patcher row says "Fill removed");
  a merged ROM that grew is always padded to a real size (`padGrown`). A patch that grows the ROM with another
  fill (`$FF`) owns all of it: read the run before calling it a clash.
- **A byte nobody shares can still clash.** The tool sees bytes, not meaning: a hook that jumps into
  code another patch changes, or two patches using the same free WRAM, do not show. For WRAM, see
  `memory-map`; for hooks, read each patch's `org`s next to the other's writes.
- **IPS records join small gaps.** Our writer (`src/platform/ips.ts`) keeps up to 4 unchanged bytes
  inside a record, so an IPS patch can `REVERT` a byte it never meant to touch: regenerate it or
  split the record rather than reorder patches.

## Validating a patch set

1. Build or collect every patch for the same clean ROM.
2. `npm run patch:collisions -- <rom> <every patch>`; the goal is `0 collisions`.
3. For each `CONFLICT` / `REVERT` in extension memory: `--autocorrect` (read its rewrites and `CHECK`s).
   In the game's own memory: move one patch's hook, or merge the two changes into one patch. Rerun until 0.
4. `--out <rom> --fixchecksum` writes the merged ROM.
5. Then play-test (`sample-playbacks`, `replay-testing`); no collision is not
   proof that the patches work together.
