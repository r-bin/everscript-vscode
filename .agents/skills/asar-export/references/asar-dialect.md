# Asar dialect traps (Asar 1.90pre; our assembler accepts more)

Part of the `asar-export` skill.

- `bra $C10020` with a number assembles the number's low byte as the distance: branch to a name (`site+$2F`).
- A label cannot be set to a code label (`a = b_label`, error `label_cross_assignment`; a struct field is fine): use a
  define (`!play_holds_next = cheat_menu_cheat_menu_hook`, the export's way for another feature's label; the code
  then reads `jml !play_holds_next`), a value-only name, or `!BANK = LABEL-(LABEL&$FFFF)`.
- Math is left to right (xkas style, with a deprecation warning): parenthesize every mixed expression,
  `WINDOW_MAP+((ROW*32)*2)`; a define that starts with `(` reads as indirect addressing. A macro argument too:
  `$B0+(<v>)`, or `%value(FORMULA_CURE*2)` writes `$B0+FORMULA_CURE*2` = `($B0+6)*2`.
- Defines are text: one used in a struct (`skip !ROWS*2`) must come before it.
- No `pc()`: `warnpc !END`. No `for`: `while` with `!i #= !i+1`. `fill` stops at a bank border.
- `NAME = a - b` needs no spaces: `$B000-SLOTS`. A made-up ROM needs `--no-title-check`.
- Asar sizes `#imm` by the written value: `AND #!MASK` with a small mask is one byte even in 16-bit mode; write `AND.w`.
- Struct names take no dot; `endstruct align N` makes `Name[i].field` step by N (our assembler has no `[i]`).
- Our assembler (`asm65816.ts`) expands Asar text macros from the includes (`library`), labels inside them too, and
  leaves `assert` lines to Asar; it has no `while`. A macro defined inside an `if` that is off breaks Asar: define
  macros in the includes only.
- A routine any patch could take is a **routine macro** in the game layer, put once in a feature's code and called by
  the label it gives: `%full_screen_routines()` (screen_enter ...), `%window_open_routine(layouts, space)`,
  `%flag_routines(word, bit, own)`, `%ai_anchor_routine()` / `%ai_release_routine()`, platform `%pad2_read`. Better still: call the game's own routine and hook where it has the answer
  (two players ask the step-on search where a character stands through a hook at $8F:AD10, no copy of it). The patch's own variables are parameters;
  everything it reads must be in the includes (a macro that reads a patch constant fails R5).
- A shift that multiplies names its size (`asl a ; ·ROW_HEIGHT`) and asserts it (`assert ROW_HEIGHT == 16`).
- Symbolic constants used in top-level Settings (via `choiceConstants`, e.g. `PARTNER_NONE`/`PARTNER_WHO_PRESSED`/`PARTNER_STEERS`) must be emitted above Settings and outside the feature `namespace`, and deduplicated from `outsideNames`.
- Use `FOURTH_MB` (not bare `$F00000`) in non-growing ROM asserts.

## WRAM by name: structs

`wram.boy.hp` is written **`Boy.hp`** (a dot in a struct name is refused). evermore-ram.asm declares the record once
in a macro and instantiates it: `%character_record(Character, 0)` (offsets: `lda.w Character.hp,y` with Y a record),
`%character_record(Boy, BOY)`, `%character_record(Dog, DOG)`. A record used through Y (`Window`, `AnimRecord`) is a
`struct Name 0`; a patch's own RAM is a `struct` at its top (the cheat menu's `Menu`, `Rows`). Fields come from knowledge
entries or from code that works; an unknown one is `skip` or named by its offset (`.mode_06`), never invented.
Our assembler reads `struct` (base + skips); `asarConstants` reads includes (values, macros, structs).
