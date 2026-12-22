---
name: open-evermore
description: "Use when working on Open Evermore (tools/open-evermore: explode, implode, prove), adding or changing a kind or codec, or when a proof leaves step."
---

# Open Evermore

The ROM as a folder of named parts. The design, every kind and the state of each live in
`docs/open-evermore/` (README, resources, progress, tool); read the kind's section in `resources.md`
before touching its codec. This skill is how to work on it and what bit us.

## Owner's rules (do not re-litigate)

- **Hard rule:** whatever explode writes implodes to a working ROM in any layout. A resource is reached
  only through what implode generates (tables, pointers, ids); a kind is exploded only when that holds.
- **Names, never addresses.** Every reference between resources is a name: scripts by `@name` (calls by
  id too), handlers by routine name (`readers.mts` `routines(bank)`), fields by the name of the entry they
  pick, flag words as `a | b` (null when 0), operands that are one entity or projectile byte by its name. In JSON a
  reference is typed, `<folder>/<name>` (`wram/DOG_BISCUIT`, `strings/menu/rare_item`, `targets/party`: `links.mts`
  `link`/`unlink`; read the bare name too). No name yet: create the knowledge entry first
  (`game-knowledge` skill), then use it.
- **Hard-coded asset addresses are semi-prohibited — use resource names/links wherever possible**
  (e.g. `"record": "$C4:4182"`, `"palette": "$AD6B"`, `"name": "$C4705A"`). A raw ROM pointer to an asset
  in JSON (editable or preview) is never a finished design. **If the target data is not exploded yet,
  consider exploding it** (e.g. sprite palettes, `$C4` UI strings, animation records/scripts S7d) so it
  can be linked by name instead. Only keep a raw address as a temporary bridge when exploding the target
  kind is genuinely out of scope for the current task, track it in `docs/open-evermore/roadmap.md`, and
  replace it with a typed resource name/link as soon as that kind lands.
- **ROM addresses live in the mapping file**, `evermore/map/<release>.json` (`docs/open-evermore/mapping.md`):
  a codec reads them by name (`map.file('strings.singles')`, `map.readers(…)`, `map.rule(kind)`), never a hex literal
  of its own; the instruction shape it expects stays in the codec. A language release is its own file (`extends`).
  The user's `manifest.json` `placement` (`banks`, `half`) only narrows those rules (`placement.mts`).
- **One tool, no npm commands**; `<kind>/_enum.json` is the one ordered file of a kind.
- **Untangled by default, vanilla with `--strict`.** Without `--strict` every relative call into another
  script is written absolute (it ends in `0x29`'s code anyway), so no script must lie near another; jumps
  inside a script and id calls keep their form, and the files never change. `--strict` keeps vanilla's
  forms and groups: G0 (vanilla sha1) and the lockstep proof.
- Related kinds share a group folder, every kind in a subfolder of its own (`characters/records/` beside
  `characters/behaviours/`, `maps/rooms/` beside `maps/tiles/`): `Codec.folder`. **No kind inside another's folder**
  (2026-11-22): a resource references another kind by name (a room's `scripts.json` names `scripts/rooms/<map>/` files).
- **The road to 10/10** (`docs/open-evermore/roadmap.md`): typed names for every reference (script, string, palette,
  WRAM), every entry named by what it does (`door_01`, `unknown_01`), editable files hold only what implode reads
  (previews only with `--previews`), one concern per file.
- **WRAM that cannot grow: `temp[]` as a placeholder.** A kind that grows past its ids' WRAM (a 36th formula's
  experience, a 15th weapon's skill word) gives the new ids `temp[]` cells (`COMPILER_TEMP` `$2834`-`$28FB`), from the
  top down, named in its file; say that they are wiped on every room load and not saved. Real allocation is the tracker
  `docs/todo/wram-allocation.md` (W0-W10, `docs/open-evermore/wram.md`).
- **Every memory goes the WRAM way** (owner, 2026-11-27: all dynamic): VRAM, CGRAM, ARAM, SRAM as one map per memory and
  a few files by meaning, never one file per entry (`docs/open-evermore/memory.md`, tracker M0-M6). WRAM's (v0.475.0):
  `wram/<part>.json`, 56 parts by meaning, ordered items (`type` + `count` from `_types.json`, `cells`, `gap`); regions
  (reach), parts (vanilla start, what) and saved blocks in the mapping file's `memory.wram`, never in the tree. A part
  name is a file name: never another kind's (`metatiles.json`, `font.json`: tests find those by suffix). A VRAM address in
  a map is a word address; `memory-probe.mts` reports bytes.
- **WRAM moves only through the census** (`evermore/map/us.wram-readers.json`, regenerate with
  `node tools/open-evermore/wram-census.mts` after the CDL library grew; `--part <p>` lists a part's states). Implode writes
  every census operand (table space), so a moved variable is proved with `prove --stable` (ROM at home, WRAM compared through
  the move), not `--random` alone: a random ROM layout has drifts and failures of its own (seed 2 on a field recording).
- **temp[] cells read as `temp[n]`**: `TEMP_COMPILER_ARENA` is a variable (`wramAddress`), but `wramName` never returns a
  temp-area name, or ~40 scripts would print the block's name for `temp[0]`.
- **WRAM names come from the `wram` kind** (`codecs/wram.mts`, `KINDS[0]`): `wramAddress`/`wramName`/`wramHolding`, never
  `KNOWLEDGE.entries('wram')` (its `$7E:xxxx` addresses parse to NaN: 1,306 entries unseen) and never a list of your own.

## A kind is done when

1. explode writes it by name, losslessly (explode throws rather than lose bytes);
2. `implode --strict` of a fresh tree gives the vanilla sha1, no warning;
3. `implode --random <seed>` round-trips (explode again, compare `canonical` forms) on 2+ seeds;
4. `prove --random <seed>` plays the stored playbacks in step on 4+ seeds, alone (`explode --kinds`) and
   with every kind;
5. `progress.md` (row, §2, log) and `resources.md` say so, with the seeds.

**Test what the change can break, no more (owner: an hour for a small change is too long).** A change to how
files *name* things (bytes identical) is proven by implode `--strict` = vanilla sha1 and two `--random` round trips
(seconds), then `g0.test.mts`; `prove` adds nothing (same bytes, same layout) beyond one smoke seed. `prove` on several
seeds only when placement, rules or bytes change.

Tests: `tests/open-evermore/g0.test.mts` (rom tier, ~4 min), `in-game.test.mts` (emulator), unit
`implode.test.mts`, `enum-layout.test.mts`, `formats.test.mts`. `prove` is on demand, ~1 min a seed; start `prove` under `npm run govern --` (`test-discipline` §4) unless the task says to bypass the governor.

## How the code fits

- A codec reads and writes **its kind's paths** (`tiles/…`); `folders.mts` moves them into the tree's
  folders and back, findings included. Item keys are `<kind>/<name>` and never move.
- `canonical(path, bytes, ctx)` says what the round trip compares: derived fields out, an id and a name
  for the same thing equal (scripts resolve ids and folder-relative names through `ctx`).
- An item that is the same content in another encoding sets `same` (not "changed"); one whose bytes
  shift against the written form gives `segments`, so `prove` maps WRAM pointers stretch by stretch.
- Placement rules (`Rule` in `codec.mts`) carry timing as well as addressing (traps below).
- Field docs go in one `<kind>/README.md` (projectiles), never a `what` per file: `names()` skips it, `canonical` drops it.
- **Speed** (`docs/open-evermore/optimizing.md`, measured): explode ~7.5 s, implode ~14 s, 9 s of it the round trip.
  `json()` is ~28× `JSON.stringify` (each level re-stringified): never in a comparison or a loop over the tree. A new
  codec cost: profile with `node --cpu-prof` before and after.

## Proving and debugging

- Prove kinds apart: `explode --kinds a,b --out <scratch>`, then `implode`/`prove` on that tree.
  Maps, scripts, tiles, palettes and collisions need each other; scripts need entities and projectiles, which
  need attack procs.
- **Removing a kind reshuffles every other** (the RNG sequence changes), so a bisect by kind tests
  layouts, not kinds. Compare like with like: pin chosen items at home in one layout (a throwaway
  hack in `allocate`), or census the failing layout directly.
- When a proof leaves step, trace both ROMs per frame around the first bad frame (PC, X/Y, the DP
  pointers of the routine) with `play.mts`'s `boot()`; the PC tells which loop is ahead.
- A build that cannot be lockstep (fast forms) is checked by screen: count frames whose screen hash
  differs, per window; the same scenes come back.

## Traps

The three that cost the most, then the list:
- The engine is cycle-sensitive: a layout is only free where every reader takes the same path.
- An unknown CLI flag is ignored without a word; read the flags back in the output.
- `npm run build:ts` deletes `dist/`, which the codecs load: never while a test or proof runs.

Read [references/traps.md](references/traps.md) before changing a codec, a placement rule, the WRAM census or the code kind, and when a proof leaves step.
