# The two-player code (`two-players.asm`)

Part of the `party-tab` skill.

- The game's pad words `$0EC6` and `$0104` hold the pad of whoever acts (`Two.ctx`). Do not patch readers; switch `Two.ctx` with
  `set_ctx` around the code that acts, and put the old value back.
- Set `BUSY` while you change the words yourself: the NMI fires in the middle.
- Entry state: A/X/Y 16 bits, direct page 0. Know the data bank at your hook: `DB=7E` routines need `phb : pea $7E7E : plb : plb`.
- A hook must replace whole instructions and return with the registers and flags the next one reads. Count the bytes of a
  skip by hand: one too many hung the boot. To find a bad hook, take hooks out of `HOOKS` one at a time.
- The game's word for "in which step-on box" (`$2429`) is kept per character (`LATCH`); a script's turn sees its own player's.
- One script at a time per interaction: two loot or sign scripts share the words they pass on (`partner_acts`).
- The game's script allocator writes past its 20 slots when all are in use, over the formula levels: a vanilla glitch (docs/cheats.md), kept.
  **We never fix a bug the game has without two players** (owner, 2026-12-22): write it down as a glitch, and test that 2P does the same.
- Code only some setups run goes into a part: an Asar `if !NAME` block (`else`, `if !A || !B`, nesting), `PARTS` and `partsOf`,
  and the sites' fifth field. A core feature a reader may want off is a switch (`SWITCHES`, in every build). `selectBlocks` drops
  what a setup lacks and the `;;` notes (ROM and export alike); the export keeps each kept block as `if !NAME`, declared at the top
  (`noteSwitches`), so a dropped name must never be read outside its own block (an `assert` on it goes inside `if !NAME`). The
  `org` of a switched table stays outside its `if`. Settings the code reads are defines (`!JOIN_BUTTON`, `PieceSource.defines`). `party-combinations.test.mts` assembles every combination (20 s, 2 threads; `SHARDS=n`); party-rom checks the Vanilla export names no other part. A hook group is one switch or the core (`HOOK_GROUPS`): the export puts one `if` around a group whose hooks share a switch, so don't mix switches in a group. Vanilla adds nothing the owner did not ask for: player 1 the Boy, player 2 the Dog from the first field frame, Select toggles the own character and the AI (both pads), nobody ever switches characters (the game's matcher runs only for a room's Select script), no Start, no hold frames, no chime, no slot reserve (docs/2p/two-player-mode.md, Script slots).
- Never define a macro inside an `if !NAME` block: the export with that switch at 0 stops at the first use (`Emacro_param_outside_macro`). Shared macros go into evermore.asm (`%call_keeping_regs`). Our build never turns a kept part off, so check by hand: set each `!NAME = 1` of the export to 0 and run Asar.
- A struct field's `skip` takes a number: Asar refuses a name there (`.ring: skip ALCHEMY_RING_SLOTS`), our assembler does not, so only the export review finds it. Write the number and `assert` it against the name.
- An axis of `$BF`/`$C1` (the camera's goal) is what the game's filter `$90:9FC9` moves; call it as `camera_keep` does (it ends with `rts` in bank $90), never copy it. The game caps the camera's speed itself (`$242F`).
- Two boys' own things (`Second`, `second_put`): a row in `second_rows` for each thing, swapped only when the owner changes. `slot_runs` swaps `PURSE_THINGS`; `script_alchemist`/`script_shop`/`script_stock` swap `MENU_THINGS` (`slot_done` restores the first boy's); `ring_open` swaps for open rings. A menu a script opens (shop $8A, alchemist $63) runs inside its turn and needs no extra ring hook; a shop's ring even enters
  past `ring_open` ($8E:A0DE). The save ($8C:E3CB, `save_first`) must always see the first boy's. Find whether a menu runs inside the
  turn before adding a hook for it.
- Packed 3-byte `Second.money` fields: wrap single-byte increments in `sep #$20`/`rep #$20` (`inc.w` corrupts the next currency).
- Preserve registers/flags in hooks: `pla` preserves Carry (keep `cmp.w` before `pla`, never `pla` first and clobber `A`); `second_boy_poses` loop preserves `A`; `unfreeze_asker` saves/restores `ENTITY`.
- Do not partially cache `second_boy_arms` copies by `anims+0`: Bazooka shells 0/1/2 share `anims+0`, `anims+6`, and `range` (only `anims+8..+12` differ).
- `BODY_RAM` sits outside `OUR_RAM` (`$B630–$B639`) so `struct Two` stays contiguous at `$AE00–$AE4F`.
- `selectBlocks` has no parens or `&&`; master-switch cascades (`!OWN_THINGS = 0` → child `OWN_*`/`KILLER_PAID`) live in `needsOf()` with redundant assert filtering.
- Emulator test traps: use `acting()` (9-frame sample) rather than single-frame `word(CTX)`; test single-tick script holds (`$55`'s find) across two adjacent frame shifts (`0` and `1`); confirm a negative control fails on real snes9x2005 latch state (e.g. `step_both`/`Two.talker`).
- The empty ROM ends at `EMPTY_ROM.end` (`model/patch.ts`): two players first, the Boy's bodies after them; new memory goes into `TWO_PLAYERS_RAM`, the `.asm` header and
  [unused-wram.md](../../../../docs/unused-wram.md). Two boys with every *Own* toggle no longer fit: `buildPartyRom` then puts the two-player code into the 4th MB (`withFourthMb`, `$F0:0000`).
  It runs from any bank only while it reads its own tables with `lda.l` and never sets DB to its own bank: keep it so.
- One weapon in hand (`WEAPON`) per boy: `Second.weapon` is the second's, read by the weapons ring in its three places and chosen in `ring_pick`
  (two-player-mode.md, *Each boy's own weapon*). A ring with `RING_FLAGS` bit 1 confirms in two steps: the first B marks `RING_PICKED`, Y clears it.
- Derive everything from the game. Never read or copy the older two-player patches (`AGENTS.md` §0.1).
