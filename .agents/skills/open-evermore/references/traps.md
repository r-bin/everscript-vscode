# Open Evermore: traps

Part of the `open-evermore` skill.

- **New code in `code/` must read the same to Asar**: our assembler has operator precedence, Asar (`--asar`) works left to
  right, so `x+(n-1)*2` differs. Keep one operator, or parenthesize from the left; run `--asar` on new asm.
- **WRAM census traps** (v0.475.0): the library keys a word access by its first byte (count both, or `lda $0105` hides
  `JOYPAD1_HELD`); a 16-bit operand names bank `$7F` when the bytes it touched are there (DB `$7F`); `sta $420B` is credited
  with its DMA's WRAM bytes; `script-xrefs.bin` is everything the engine touched during a script instruction (millions),
  not script operands; capped and pointer PCs join half of WRAM into one group if let.

- **One release per process**: the codecs read the map when they load. Call `selectRelease` before importing
  `evermore/kinds.mts` (the CLI imports it dynamically); a second release after that throws. `map.test.mts` fails on an
  address no codec asks for, or one asked for that the file lacks.

- **The engine is cycle-sensitive**: any cycle change leaves WRAM out of step for good. Moving data is
  free only while every reader takes the same path. Found so far:
  - a read that ends on a bank's last byte turns the bank after it (`iny` wraps): `Rule.noBankEnd`
    (music always, tiles where vanilla did not end there);
  - pieces that crossed a bank keep their offset in it (`bankOffset`);
  - an image grown to ExHiROM puts data in slow banks: the allocator places tight rules, then the
    largest items first, so a random build fits 4 MiB;
  - an absolute script call is faster than a relative one: `prove` builds `--strict`.
- **A resource `_base/` reads by address stays home** (projectile records: animation scripts throw them by
  address): an item only its home fits (`above`/`below`/`bankOffset`), the home found by id when renamed.
  `allocate` places such items first without a random draw: a draw would reshuffle every other kind's layout.
- **Records read in place** (`records.mts`: equipment, alchemy): a field per (table, stride, offset); text a ring item
  shows is that ring item by name (menus owns the bytes), other text is written at its home. A codec's "another release?"
  check must test structure (readers, pointer tables in `_base/`), never editable data: implode explodes its own edited
  build again.
- **The script VM's `ScriptRom` reads the pointer table at its vanilla place** (header word +0), but a built layout moves
  the table and rebases only its readers: anything that follows calls by id (`walk(…, true)`, `roleOf`) on a built ROM
  resolves them wrong. Use `room-names.mts`'s `scriptRom`, which reads the table through `tableOf`.
- **A kind that grows by patching code** (ingredients, v0.460.0): explode declares the patched bytes as `tables` (blanked in
  `_base/`), implode writes vanilla's back while the kind has its vanilla count, and explode reads the grown form too (the
  round trip explodes the grown build). Scripts write a `temp[]` cell with `write_temp_byte`/`_word`: `write_byte_14` reaches
  only the save area.
  A `JSR (table,x)` whose table cannot leave its bank (items ring, v0.461.0): a `jsl` hook in the call's 4 bytes that turns
  the long return into a short one and `rtl`s into the handler in that bank (`consumable-hooks.mts`).
- **The code kind is last and takes only what no kind took** (v0.478.0, `docs/open-evermore/code.md`): explode passes it
  the other kinds' spans (`others`), subtracting the WRAM census sites and generated-table `lda.l` readers that `code`
  symbolizes and owns (`code/owned-sites`); remaining foreign bytes stay as holes. New routines (`code/<name>.asm` without
  `org`, C1) and 154 `jsl`-only leaves (C3) relocate freely in FastROM; `implode` assembles in two phases after placement
  and emits `_build/asar/` (`--asar` verifies whole-game Asar builds). Its instructions come from `us.code.json`
  (`code-census.mts`); a routine compares by the bytes it assembles to, never by text.
- **Script lines are operands, not bytes** (`op a, b, c`): `operands.mts` per token and parameter type, expressions
  in `expressions.mts`. Explode keeps a readable operand only if it reads back to the same bytes, else `[hex]`; the
  round trip compares bytes. `<`/`>` are operators except in `<0x…>` cells (`splitTop`).
- **The 3 MiB image has no free byte for implode**: the pool is exactly vanilla's resources (padding stays
  in `_base/`), so anything longer grows the image to 4 MiB (the fast forms: ~10 KB).
- `--random` starts at 4 MiB on purpose (half the items leave their bank); it is not growth.
- A test that asserts a random layout moved a given item is a coin flip; assert what the rule guarantees.
- **An edit only to an in-place records kind fails `implode --strict` with `g0-failed`** ("nothing changed since explode"):
  change detection sees items, not table writes. Check such edits without `--strict` (records write the same either way).
- Implode places nothing while encode has errors: a `no-space` case needs a test of its own, not one among encode errors.
- **A round trip does not prove a layout**: any reading of bytes round-trips. Look at a wide and an odd item (v0.453.0
  read glyphs as ink and shadow planes; "W" showed they are two byte columns) and read the reader's loop.
- `npm run typecheck` does not check `tools/**/*.mts` strictly: run `npx tsc --noEmit --ignoreConfig
  --allowImportingTsExtensions --module nodenext --moduleResolution nodenext --target es2022 --strict
  --skipLibCheck --types node tools/open-evermore/open-evermore.mts`.
- **An unknown flag is ignored** (`--strcit` builds without `--strict`, no word): check the spelling, until U1 lands.
- Shell loops over a list: zsh does not split `$VAR`; write such scripts for bash.
- The CDL library's PCs (`xrefs.bin`, `pcstats`) are bus addresses (`$8F:A198`): `& $3FFFFF` for the HiROM offset.
- `npm run build:ts` deletes `dist/`, which the codecs load: never while a test or proof runs.
- `tools/generate-rom-map.mts` (needed after new knowledge entries) also rewrites sizes of entries
  around them, re-creates entries from the CDL export where no entry covers an address, and deletes and rewrites
  entries it owns: run it as it is, once, and read its diff; never a modified copy (one with writes stubbed out deleted
  a thousand entries, 2026-11-21). It calls unknown gaps padding: check the bytes before keeping such an entry.
