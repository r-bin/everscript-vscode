# Per-boy data: who reads each word, and where to hook

Research for [plan.md](plan.md) packages C and D (2026-12-22). No patch code. US ROM; addresses are bus addresses.

**How it was found.** Static scan of the operands of every executed instruction (vanilla CDL library), the library's
recorded reads and writes per address, disassembly, a walk of every room, trigger and table script
(`script-vm`), and ROM table reads. Nothing was run. *Inferred* marks what was not read from code. Code the recordings
never ran can be missed.

**The swap today** ("covered" below): the second boy's copies are in the game's places while his player's ring is open
(`ring_open`, `$8E:A091`) and while a script his player started runs commands (`slot_runs`, `$8C:D09C`). Everything
else is the *field* (first boy's data) and needs a hook.

## 1. What is covered, and the hooks left

| Words | Covered by the swap (once in the table) | Needs a hook |
|---|---|---|
| `ALCHEMY_KNOWN` `$2258`-`$225C` | Everything | None. Story gifts, §2 |
| `FORMULA_PROGRESS`, `FORMULA_LEVELS`, ingredients used (`$2F52`, `$2F98`, `$2FDE`) | Everything | None |
| `WEAPON_LEVELS` `$0ADD`, `DOG_ATTACK_LEVEL` `$0B07` | Weapon rings, skill and status pages, Action screen | Kill credit, charge limit |
| `WORN_CHEST`, `WORN_HELM`, `WORN_GLOVE` (`$0AC0`-`$0AC4`), `WORN_COLLAR` `$0ABE` | Armour ring and shops | Both defence rebuilds |
| Armour owned `$231D`-`$2344` (a byte each) | Everything (rings, shops) | None |
| `MONEY` `$0AC6` (12 bytes) | Rings, shops, his scripts | A kill's money |

### Alchemy: one hook

- **A spell's power is computed at the cast, inside the ring**, not when it lands. The cast routines (`jsr ($A777,x)`,
  `$8E:A76B`) call `calc_spell_power_and_cast` `$91:CCD8` before `ring_close`; it stores the power in the effect slot
  (`sta $002A,y`, `$91:CD41`) and falls into the experience, level-up and ingredient payment (`$91:CD44`-`$CE2A`). So the
  caster's level, progress and bag are the ones swapped in. plan.md §3 C said otherwise.
- **The effect scripts ask for the level again on the field**: op `$4A` (`$91:9DFA`, reads at `$91:9E1D`; 112 uses, in Heal, Cure, Revive
  and others, a part per level). Hooked: `effect_level` takes the level of `EFFECT_CASTER`.
- Regrowth (status `$40`, `$91:B193`) and Slow Burn (`$70`, `$91:B3B1`) read their level while they run as a status of the target,
  which does not keep its caster. Built: `status_put` (`$91:AD0A`, the effect scripts' command that puts a status on) notes the
  caster, `regrowth_level` and `slow_burn_level` read his level. Renewed by the other boy, the status is his (`party/own-statuses`).
- The other readers of `FORMULA_LEVELS`: the status page (`$8D:C75D`, a ring item) and
  `alchemy_buff_stat_scalar_read_from_rom` `$91:ADD0` (an item takes its strength from the best *known* formula of its
  kind; reached from item use in the ring).
- `ALCHEMY_KNOWN` readers: script flag ops and operands (they are script variables `$2258`+), `$8D:BF33` (alchemist's
  menu), `$8E:8D18` (call beads), `$8E:9AA7` (ring set-up), `$91:ADF8`. All in a ring or a script turn.
- **Swap only bits 0-2 of `$225C`.** Bits 3-7 are story flags (`$225C` `$40` room `$51`, `$80` rooms `$55`, `$09`).
- `$2FDE` is **not** cast counts per formula: it is a byte per ingredient, how much of it was spent
  (`adc $2FDE,y`, `$91:CDE9`, `$CE16`; y = ingredient), 22 bytes `$2FDE`-`$2FF3`. `$2FF4` on is scratch text.
- New game: `$2258`-`$2558` is zero-filled (`$80:8D4D`). No clear of `$2F52`-`$2FF3` was found (inferred: only the
  power-on clear). His copies start at 0.

### Money: one hook

Writers: the script opcodes (`$8C:D4A7`-`$D694`), shops and ring (`$8E:8DFC`-`$A06C`), and a kill. Only the kill is in
the field: `award_kill_money` `$8F:8689` (one caller, `$90:855E`), tail `$8F:8692`:

```
$8F:869F  18 7D C6 0A  9D C6 0A     clc : adc $0AC6,x : sta $0AC6,x      ; x = currency ($2348)
```

Built (`kill_money`, `$8F:869C`). Who killed: the enemy's `+$24` (`combat_attacker_attribution_bind`, `$8F:C17F`) does not answer
it, the enemy's own AI rewrites it before it dies (it is its target), and `+$80` is cleared every frame. So the mode notes the striker
in `+$72`, a word the game only clears (`$8F:C5FF`) and copies (`$80:A482`): at `$8F:C17F` for weapons, at `$91:9CF2` for formulas
(the caster is the effect slot's `+$28`). Played with both (`party/own-money`).

### Weapon levels and charge: two hooks

- A strike's proc comes from the **attacker's record** `+$30` (`$8F:B5E8`-`$B5EF`), not from the weapon's animations.
  Templates (`$8E:B678`): Boy 8, Dog 10. So the second boy's kills run the Dog's proc:
  `combat_kill_milestone_event_trigger` `$8F:97C0` (from `$8F:B79A` melee, `$8F:B71C` projectile), which counts in
  `DOG_ATTACK_LEVEL`. The Boy's run `weapon_mastery_skill_level_experience_tick` `$8F:973E` (`$0ADD + WEAPON`).
- **Hook `$8F:97C0`** (entry: `lda $0B07 : cmp #$0300`, 6 bytes; DP `$4C` = attacker). Second boy with a weapon of his
  own: count in his level table for `Second.weapon`. Reusing `$8F:973E` with his table and weapon swapped in gives the
  game's text too, but it also writes the **Boy's** charge maximum `$0A52` (`$8F:976D`): put that back.
- **Charge limit.** The controlled Dog clamps to `DOG_CHARGE_MAX` `$0A9C` in `player_human_control_dog`:
  `$8F:CEE4  CD 9C 0A 90 03 AD 9C 0A` (`cmp $0A9C : bcc : lda $0A9C`, A = new charge). **Hook here**: for the second boy
  clamp to his weapon's level `<<10` (level = high byte). `$0A9C` itself is saved and stays the Dog's. The Boy's
  `$0A52` is set from `$0ADD` at equip (`boy_load_weapon`, `$8F:8265`-`$8276`) and at a level-up.
- AI only, optional: the charge the AI waits for is `$0B0B` (Boy, raised at equip) and `$0B0F` (Dog), read at
  `$8F:CC8E`, `$CCB6`, `$D083`, `$D0E0`. These are the Action screen's choices.
- **Initial values:** every weapon level is `$0100` at a new game (`$8F:8054`-`$807B`, 13 words `$0ADD`-`$0AF6`), and
  the Dog's `$0B07` too. His table must start at `$0100`, not 0.

### Armour: two hooks, and one trap

- The Boy's defence: `character_defense_and_buff_rebuild` `$8F:8398` adds the three pieces at
  `$8F:84B4`-`$84D4` (`lda #0 : ldx $0AC0 : ... adc $C40000,x`, then `$0AC2`, `$0AC4`; A = the sum, stored at `$84D5`).
- The Dog's: `companion_stats_scaling_and_form_rebuild` `$8F:857D` adds the collar at `$8F:8643`
  (`ldx $0ABE : beq : clc : adc $C40000,x`).
- **Trap:** the worn words must **not** be trusted as swapped in. Both rebuilds run from inside the ring
  (`ring_menu_gear_toggle_equip` `$8E:928D`, `$9291`) and from status ticks, level-ups and equips. With his words in
  place the *Boy's* record would get his armour.
- **Hook `$8F:84B4`** (33 bytes, one `jsl`): the first boy's pieces, wherever they are now (`Second`'s copy while
  swapped). **Hook `$8F:8643`**: when the Dog's place is the second boy, add his three pieces (and not the collar, or
  also: owner's call). After a gear toggle in his ring, the Dog's rebuild already runs (`$8E:9291`).
- His attack already has his weapon at strike time (`weapon_power`). The Boy's rebuild adds `$0ABA`'s attack
  (`$8F:845B`); `$0ABA` is never swapped, so that stays right.

## 2. Formulas in the scripts

**Decided 2026-12-22 (owner): known formulas stay shared**, so no boy misses one and nothing here needs a hook. The table stays as a
fact list; its last column says what separate books would have done.

No script **removes** a formula. Every offer sets a bit with `<$22xx, mask> = 1`. *Own* = the offer tests only the
formula's own bit: a second boy with his own book gets it by going himself. *Story* = a story flag or a room's enter
script decides: the second boy would miss it.

| # | Formula | Bit | Room, where | Set at | Guard | Second boy |
|---|---|---|---|---|---|---|
| 0 | Acid Rain | `2258.01` | `$5A` enter | `$93:AE83` | own bit (`$93:AF5A`) | **misses**: enter script is nobody's |
| 1 | Atlas | `2258.02` | `$0C` step | `$95:E805` | own bit; `script_owner() == boy()` (`$95:E749`) | **misses**: he is not `boy()` |
| 2 | Barrier | `2258.04` | `$4D` enter | `$95:D3D7` | own bit (`$95:D3CD`) | **misses** (enter) |
| 3 | Call Up | `2258.08` | `$46` enter | `$9B:CEC8` | story | **misses** |
| 4 | Corrosion | `2258.10` | `$79` talk | `$98:B301` | own | gets it |
| 5 | Crush | `2258.20` | `$4F` enter | `$95:BA42` | story `22F3.01` | **misses** |
| 6 | Cure | `2258.40` | `$34` talk | `$94:E756` | **story `22E8.04`**, set by the same visit | **misses** after the first boy |
| | | | `$0A` B | `$96:843D` | own | gets it there |
| 7 | Defend | `2258.80` | `$26` talk | `$94:E506` | **story `2288.08`**, same visit | **misses** after the first boy |
| 8 | Double Drain | `2259.01` | `$35` talk | `$94:A68E` | story `22D9.08` and own | gets it |
| 9 | Drain | `2259.02` | `$35` talk | `$94:A6CA` | own | gets it |
| 10 | Energize | `2259.04` | `$46` talk | `$9B:CF40` | story `2264.20` and own | gets it |
| 11 | Escape | `2259.08` | `$2F` talk | `$96:DB86` | story `22D8` and own | gets it |
| 12 | Explosion | `2259.10` | `$14` B | `$99:87CF` | own | gets it |
| 13 | Fireball | `2259.20` | `$2D` step | `$97:A03A` | own, and Revealer known | gets it (needs Revealer) |
| 14 | Fire Power | `2259.40` | `$71` talk | `$97:EA2A` | own | gets it |
| 15 | Flash | `2259.80` | `$51` enter | `$94:DA42` | story | **misses** |
| 16 | Force Field | `225A.01` | `$1A` talk | `$99:DA23` | **story `22E7.80`**, same visit | **misses** after the first boy |
| 17 | Hard Ball | `225A.02` | `$35` enter | `$94:A3EB` | own bit, `$234D == 2` | **misses** (enter) |
| 18 | Heal | `225A.04` | `$27` talk (`attach_script`) | `$93:DACD` | scene, no test | by who starts the scene |
| 19 | Lance | `225A.08` | `$7D` step | `$98:D26E` | own, `$234B == 7` | gets it if he steps first; the room's state is one |
| 20 | Laser | `225A.10` | none | none | no script sets it | nobody |
| 21 | Levitate | `225A.20` | `$52` enter | `$94:8099` | story | **misses** |
| 22 | Lightning Storm | `225A.40` | `$37` step | `$99:96F0` | story | **misses** if the first boy set it off |
| 23 | Miracle Cure | `225A.80` | `$34` talk | `$94:E711` | story `22DC.08` and own | gets it |
| 24 | Nitro | `225B.01` | `$14` B | `$99:87F1` | own, after Explosion | gets it |
| 25 | One Up | `225B.02` | `$22` talk | `$99:B75B` | own | gets it |
| 26 | Reflect | `225B.04` | `$49` talk | `$9B:E030` | own | gets it |
| 27 | Regrowth | `225B.08` | `$7D` talk | `$98:DE25` | own | gets it |
| 28 | Revealer | `225B.10` | `$2F` talk | `$96:DB41` | own | gets it |
| 29 | Revive | `225B.20` | `$2E` talk | `$95:B238` | own | gets it |
| 30 | Slow Burn | `225B.40` | `$14` B | `$99:8843` | own | gets it |
| 31 | Speed | `225B.80` | `$3C` talk | `$94:9CC1` | own | gets it |
| 32 | Sting | `225C.01` | `$1B` talk | `$96:E155` | own | gets it |
| 33 | Stop | `225C.02` | `$1A` talk (with Force Field) | `$99:DA2D` | **story `22E7.80`** | **misses** after the first boy |
| 34 | Super Heal | `225C.04` | `$0F` talk | `$9A:BC18` | own | gets it |

- **Owner, 2026-12-22: the book stays shared.** What one boy learns, both know, as the game's flag says; only the ring slot
  (one boy at a time) and the levels are each boy's own. So nothing is missed, and the column above is history.
- **A talk is the talker's** (`script_active`): for the second boy `active` is the Dog's record. The teachers ask
  `active() == boy()` or `camera_on_dog()` (some 370 tests in all scripts, `==` the only comparison used on characters), so
  he got the Dog's lines and was never taught (seen with Horace, room `$2E`). `SECOND_BOY_TALKS` answers those questions for
  a Boy at the `==` operator (`$8C:EB3E`) and at `camera_on_dog`; the values stay his record, so `freeze(active())` and
  `face_away` (`$92:A03C`) hold and face him. Played: own-formulas.test.mts.
- **Hard Ball's own scene has no starter** (room `$35`, enter script: `$94:A3EB` sets the bit, `$94:A3F4` opens the
  selection): the selection is the first boy's ring, and both pads steer it. Talking to the same teacher afterwards
  (`$94:A412`) opens it for whoever talks.
- **The world changes with the first boy's book.** Enter scripts test formula bits to restore objects or scenes:
  `$14` (Explosion, Nitro: `restore_object_state`, `$99:8D22`, `$8D2D`), `$2D` (Fireball), `$2F` (Revealer), `$69`
  (Levitate), `$7D` (Lance), `$0C` (Atlas). A formula only the second boy learned leaves these as before (inferred
  effect; the OR into both books above does not cover his talk scripts). Talk scripts in `$25` and `$51` test Cure,
  Levitate, Miracle Cure and Flash of whoever talks.

### The alchemist's menu (opcode `$63`)

`alchemy_menu_selection_loop` `$8D:B98F` calls `$8D:BF33`: for all 35 formulas, id order, `lda (table $C4:5C3B) and
$C4:5C81`; the known ones go into the list at `$7E:0D1D`, the one at `$2445` preselected. B puts it on `ALCHEMY_RING`
or takes it off. It runs inside its script's turn, so it shows the starter's book once the book is swapped.

## 3. Weapon reach

- **Under a player, reach is the animation's hit box**, not a record field: the strike command reads centre and half
  sizes from the animation script (`$90:87BC`-`$8805`) and calls `strike_hit_test_melee` `$8F:B5E6`, which adds the
  *target's* size. The second boy already plays the weapon's animations (`second_boy_arms`), so **his reach is already
  the weapon's** (inferred from the code; not measured).
- Record `+$13` is read only by the AI (`$8F:D6B3`, `$D72D`, `$DA25`, `$DA37`). Boy: `boy_load_weapon` writes the weapon
  entry's `+$06` to `$0A39` (`$8F:81E0`). Dog: `dog_load_form` writes the form's to `$0A83` (`$8F:949C`); template 32.
- So it concerns the AI-steered second boy only. Built: `second_boy_arms` copies the weapon entry's `+$06` to `$0A83`.

## 4. Screens

| Screen | Where the game decides Boy or Dog | For the Boy's version from the Dog's record |
|---|---|---|
| (a) Stats page | Menu item: `$8E:92AE` (Boy) / `$8E:9325` (Dog). R (`$0104` bit `$10`): `$8D:A982` to the Dog, `$8D:B197` to the Boy | The Dog formatter has two calls: `$8E:9357` (then loop `$8D:AFDA`) and `$8D:A987` (then `jmp $AFDA`) |
| (b) *Alchemy Formulas* | Nowhere: `$8D:C321` lists the nine `ALCHEMY_RING` slots (`$8D:C6B6`), known level and progress | Nothing: ring item, so the swap covers it |
| (c) HUD box portrait | Entity `+$6E`: Boy `$4EF7` = `$CC:37AC` (`$8F:810E`), Dog `$4FA5` from the form (`$8F:948A`-`$9495`) | Built: `$CC:37AC` in the form's entry, `+3` (data) |
| (d) *Action* bottom row | Nowhere: a fixed layout, Boy on top, Dog below | Change the two bottom pictures and the row's words |

**(a) detail.** Boy page: formatter `$8D:A0E9`, DP `$4C` = `$4E89`; reads name `$2210`, level `$0A50`, XP `$0A49`,
stats `$0A3F`-`$0A47`, `WEAPON`, `$0AC0`-`$0AC4`, money; loop `$8D:A6F6`. Dog page: `$8D:A9A0`, `$4F37`, name `$2234`,
`$0A9A`, `$0A93`, `$0A89`-`$0A91`, collar `$0ABE`, level `$0B07`/`$0B08`; loop `$8D:AFDA`. The Dog's record is the Boy's `+$4A`. Built (`SECOND_BOY_SCREENS`,
[two-player-mode.md](two-player-mode.md), *The second boy on the menu screens*): while the page is up the two boys' records change places.

**(b)** With the same ring both boys' pages are the same picture. An empty ring (`$FF` slots) lists nothing. The "broken" screen was our
test kit's: `$8D:C887` places the icons by ring slot, last slot on top (`$8D:C8FC`), the text rows skip empty slots, and the kit had filled
the ring from the first slot. The game fills it from the last (`alchemy_ring_put`, `$91:CC90`).

**(c)** Built as data: only the form's entry writes the face (`dog_load_form`), so the entry of a Dog form with the Boy's body
carries the Boy's; the colours match (pictures, Acts 1 to 4). A save does not hold it: the `$6E` at `$8D:B543` is an offset in the slot (the HP).

**(d)** `action_screen_loop` `$8D:862A`, loop `$8D:867A`. Four rows: aggression `$0B09`, level `$0B0B`
(Boy), `$0B0D`, `$0B0F` (Dog). Pictures: `$8D:88F7` draws `$CC:3A24`, `$3A57` (top, y `$30`) and `$CC:3A8F`, `$3AB3`
(bottom, y `$97`): **the bottom two are `$8D:8931` and `$8D:894E`**. Level words: greyed by the Boy's level
(`$0ADE + WEAPON`, `$8D:8525`-`$857F`) on top and by `$0B08` below (`$8D:8596`-`$85E0`). Cursor pictures: Boy `$145D`
(his weapon, `$8F:92BB`), Dog `$143E` (the form, `$8F:9480`). Built: the Boy's word pictures and the marker of his body for the
second boy. With `OWN_LEVELS` the screen is
opened with the first boy's levels in the game's place and his weapon's level in `$0B07` (`action_open`, `action_close`; `party/screens`).

## 5. Saving

The writer (`$8D:B1D2`) copies these WRAM blocks into the `$331`-byte slot by DMA; `save_slot_load` mirrors them.

| WRAM | Slot offset | Holds, of the words above |
|---|---|---|
| `$0ABA`, `$65` bytes (to `$0B1E`) | `+$0F0` | weapon, worn, money, alchemy ring, weapon levels, `$0B07`, `$0B08`-`$0B0F` |
| `$2F52`, `$A2` (to `$2FF3`) | `+$155` | formula progress, levels, ingredients used |
| `$2258`, `$92` (to `$22E9`) | `+$1F7` | known formulas, story flags |
| `$22FF`, `$5C` (to `$235A`) | `+$289` | ingredients, consumables, armour owned, ammo |
| `$2361`, `$2C` | `+$2E5` | |
| `$2513`, `$20` | `+$311` | |

Before them: names (`$2210`, `$2234`), HP, the stats words incl. `$0A52` (`+$9F`) and `$0A9C` (`+$E0`).

**SRAM.** Slots end at `$30:6CC5`; the recordings never touched a byte past it, and no executed instruction addresses
`$30:6CC6`-`$7FFF`. Free: 4,922 bytes, of which `SecondSave` holds `$7800`-`$7FFF`: four blocks of `$200`, his things 248 bytes each (formulas 162, weapon
levels 26, worn 6, money 12, weapon, ring, bag), leaving `$6CC6`-`$77FF` free. Other hacks use this area too ([two-boys.md](two-boys.md), *Saving*).

## 6. `BOY_SCRIPTS`: scripts that ask "is it the Boy?" and name the Boy alone

Ten decoded script ranges ask whether the caller is the Boy and then hold, turn, or pose the Boy record directly (no Dog branch, because vanilla only ever expected the Boy). When `SECOND_BOY_TALKS` is on and the second boy started one of them, `names_second_boy` in `two-players.asm` redirects the Boy operand to the second boy (`BOY_SCRIPTS`, half-open `[from, to)`):

| Bank | Range | Room / what |
|---|---|---|
| `$94` | `$AE34`–`$AE51` | a talk |
| `$94` | `$C540`–`$C689` | a talk |
| `$95` | `$87D7`–`$87F1` | `$55`, a find |
| `$96` | `$B934`–`$B970` | `$07`, a lever |
| `$96` | `$C09B`–`$C113` | `$05`, two levers |
| `$99` | `$878A`–`$8867` | `$14`, two formulas |
| `$99` | `$8D9C`–`$8F8C` | `$12`, eight levers |
| `$99` | `$91AE`–`$91F2` | `$13`, a lever |
| `$9B` | `$92AD`–`$92E1` | `$00`, a find |
| `$9B` | `$CFD6`–`$D050` | `$46`, the counter |

Left outside `BOY_SCRIPTS` on purpose: the two weapon finds (`$99:8867` in `$14`, `$9B:C457` in `$46`). The first boy receives the weapon in hand, so he is the one shown raising it and the second boy is not held meanwhile.
