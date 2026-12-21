---
name: patch-collisions
description: Use before shipping, combining or reviewing ROM patches (IPS, BPS, Asar .asm, a built ROM): list the bytes two patches both write. The goal is 0 collisions.
---

# Patch collisions

Patches meant to go into one ROM must not write the same bytes: whichever goes last wins, and the
other breaks silently (a hook half overwritten, a table with another patch's code in it). The tool
applies every patch **alone** to the clean ROM and compares what each one writes.

```
npm run patch:collisions -- <rom> <patch>... [--same] [--json] [--asar <bin>] [-D<name>[=<value>]...]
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
- Exit 0: no conflict and no revert. 1: at least one. 2: a patch could not be read or assembled.
- Needs `dist/` (`npm run build:ts`; `npm test` builds it).

Code: `tools/patch-collisions/` (`collisions.mts` the comparison, `patch-collisions.mts` the CLI),
BPS reader `src/platform/bps.ts`, test `tests/tools/patch-collisions.test.mts`.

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

## Traps

- **Each patch is applied alone.** Two Asar patches that each `freecode` into the same free space
  collide here even though Asar run on the combined ROM would have placed the second one elsewhere.
  That is a real collision for IPS/BPS distribution (built separately); for a combined Asar build,
  apply them in one Asar run instead and check the result with the next trap in mind.
- **Built ROMs carry their own collisions.** A built `.sfc` owns every byte it differs in, its
  checksum and size byte included; compare builds of the same base ROM only.
- **Bytes past the clean ROM's end** count when they are not `$00` (the fill Asar and IPS growth use).
  A patch that grows the ROM with another fill owns all of it: read the run before calling it a clash.
- **A byte nobody shares can still clash.** The tool sees bytes, not meaning: a hook that jumps into
  code another patch changes, or two patches using the same free WRAM, do not show. For WRAM, see
  `memory-map`; for hooks, read each patch's `org`s next to the other's writes.
- **IPS records join small gaps.** Our writer (`src/platform/ips.ts`) keeps up to 4 unchanged bytes
  inside a record, so an IPS patch can `REVERT` a byte it never meant to touch: regenerate it or
  split the record rather than reorder patches.

## Validating a patch set

1. Build or collect every patch for the same clean ROM.
2. `npm run patch:collisions -- <rom> <every patch>`; the goal is `0 collisions`.
3. For each `CONFLICT` / `REVERT`: move one patch's `org` / free space, or merge the two changes into
   one patch. Rerun until 0.
4. Then apply them all and play-test (`sample-playbacks`, `replay-testing`); no collision is not
   proof that the patches work together.
