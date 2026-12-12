# party-tab/ — Party tab

The radar panel's **Party** tab, an experiment: sketch a party and see it. A rule set, the rules two players share,
which role each has, the body each wears per act, the Boy's colors, what every pad button does, and which ring menus
each may open. Its Export button builds what of the setup the game can do with changed tables, the Boy's
body and, for two players, the two-player code, and the notes mark what the ROM leaves out. The co-op part: how it plays and every hook in
[two-player-mode.md](../../../../docs/2p/two-player-mode.md), the research in [docs/2p/](../../../../docs/2p/README.md).

| Part | What |
|---|---|
| Header | Party (Custom or a preset; presets a rule set does not allow are greyed) with Undo · Copy JSON · the shared build button (`play-start`: starts and extras) |
| Rules (left) | The **rule set**, then the rules both players share: Select (takes the camera; hands to the AI; nothing), the partner's ring button (Partner steers; You steer; Only the Boy's; Nothing), loot and ring menus (Boy or Dog, as in the game; Player 1 or 2; Everyone), off the screen (keep control; walk back), player 2's Start while walking (swaps; leaves, the Dog walks on), and the speed in another body (only when the Boy has one) |
| Stage | The party at 2x in a real room of the picked act, the Boy in his colors. Click one to select it |
| Board | Rows are party members, columns are acts; each cell is the body worn there. With one player the second row is the AI partner |
| Notes | One note per difference from vanilla: in the game / table change / new code / won't play, and whether the built ROM has it |
| Inspector (right) | The selected character. **Character** (role; for the Boy his colors, one set for the game; the body in the picked act, search by name or `#id`), **Buttons** (pad drawing and one list per button), **Ring Menus** (six menus on a ring; click to allow or lock) |

**Rule sets** (`RULE_SETS`, `withRuleSet`, `allowed` in `model/setup.ts`) lock what they do not allow and reset it when picked;
Undo brings the setup back. The aim: the less a set allows, the less the ROM and its Asar export change.

| | Vanilla | Default | Custom |
|---|---|---|---|
| Rules | The game's: Select takes the camera, X opens the partner's menu and you steer, Start while walking swaps | Ours: Select hands to the AI, the partner steers, Start while walking leaves | Any |
| The Dog's bodies | His own forms | Any | Any |
| The Boy's colors | His own | Any (a table change, no code) | Any |
| The Boy's bodies, roles, buttons, ring menus | The game's | The game's | Any (bodies need much new code) |

A stored setup without a rule set (older than v0.565.0) reads as Custom, so nothing in it is lost.

**Role and body are apart.** The role (Boy or Dog) is what the scripts see: who talks, loots, sniffs.
The body is a look: the Boy, one of the Dog's six forms, or any character record.

| File | Role |
|---|---|
| `index.ts` | Public API |
| `model/setup.ts` | The setup, vanilla defaults, presets, and `readSetup` for a stored one |
| `model/assess.ts` | The notes |
| `model/pictures.ts` | Types of what the host sends |
| `model/rom.ts` | The setup written into a copy of the ROM |
| `model/two-players.ts`, `.asm` | The two-player mode: rules and layouts as tables, the hooks; the code that runs |
| `host.ts` | `partyInit` / `partySave` / `partyCopy` / `partyPlay`: pictures from the ROM, the setup kept in the extension's storage |
| `scenes.ts` | The stage's backdrops: one room and spot per act |
| `render-party-tab.ts`, `webview/` | Pane scaffold; the page (`party-tab.dom.ts` state and events, `party-view.dom.ts` HTML) |

## The built ROM

The build button offers every Evermore build menu's starts and extras (`../play-start/README.md`). A start
other than Vanilla begins in the act on the stage's terms: the intro's first code (`$92:E0CA`) hands out a test kit
(every weapon, three formulas, ingredients, consumables, no damage) and the act's Dog form (`DOG_FORM_REQUEST`), then
play-start adds the Jaguar Ring and loads the room. Without a pick (the emulator tests) the build starts in the act's
own first room instead (`STARTS`). "No damage" is the friendly bit (`+$10` `$0002`), which also stops its owner's contact damage
(`$8F:B564`, `$8F:B5C2`), so a start with the kit skips those two tests (`FRIENDLY_TOUCH`): Rimsala, Mini-Taur or a slime as the
Dog hurts by touch; only a build whose Dog has a creature's body gets that change. The same bit makes spells that go to the party (Heal, Cure) find no target in a Play start
(`target_candidate_filter`); Flash on enemies works. The selector for `$4000` ("takes no damage") is no way around it: the room's enter script clears it. Everything is written in place: 3 MB stay 3 MB
(except two players with so many different bodies that they need a 4th), and the vanilla setup with the Vanilla start and no extras gives the vanilla ROM byte for byte. Any ROM but the unchanged US one is refused.

| In the ROM | How |
|---|---|
| The Dog's body per act | That act's 40-byte entry of the form table: another form's entry, or the creature's palette, reach and animations. Act 1 writes the stick wolf too. Missing animations: its stand, walk or first attack |
| Any body for the Boy, per act | Only where he is drawn (`$8F:C6C7`) each picture of his becomes the body's pose: standing, walking, attacking or hurt, by the mode word `+$16` and his facing. His own animation scripts keep running, so speed, weapons, strikes, cutscenes and waits are the game's, and bodies that cannot walk as the Dog can walk here. His pictures are `$CA:0003`-`$CB:17DC` and nobody else's, so that range tells them apart. A creature's slide is `step` commands in its own attack script, which does not run here, so
`$8F:B05F` (the animation tick) moves the Boy by it: per attacking pose the mean step of the creature's script, through the game's mover, once per swing and not while a script holds him. Hops are not copied. Speed (Rules): *the body's* replaces the `step` command's distance (`$90:8678`) while the player walks (mode `$04`) or runs (`$0C`): its walk step, and running that times the Boy's run over his walk (Bad Boy's records: 10.5 against 6.5 quarter-pixels a tick, 1.6x); *no running* (purist) moves him at the body's walk either way; *the Boy's* writes no hook. `boy-body.ts` reads the poses from the ROM; with two players and many different bodies it keeps fewer of them |
| The Boy's colors | One set for the whole game: colors 1-11 of each of his palettes in bank `$90` (unarmed `$AD0B` and the one per weapon kind, `BOY_WEAPON_TABLE` +4: eight in all) are written over; 12-14, the weapon's, stay. No code. Dark rooms use the game's own dark palettes (`SCRIPT_PALETTE`), so there he looks as in the game |
| The Boy's colors with a body, per act (Custom) | Vanilla takes them from his weapon, at two places (armed, unarmed). Both now look them up by `DOG_FORM_INDEX`, the act; a new Dog form makes him choose again. A body's palette always wins; for Bad Boy, who is only the Boy in other colors (`BOY_RECOLORS`), a script's `WEAPON_PALETTE` (dark rooms) comes first |
| Player 1's buttons | The two configuration tables and the masks inside the input code (`BUTTON_AT`) |
| Locked rings | Their place in `RING_FLOWS` becomes the empty debug ring; with none left the ring button's mask is 0 |
| Two players | Up to 2.4 KB in the same empty ROM and 26 hooks; only the parts the setup uses (Vanilla: 1.6 KB, 21 hooks; [two-player-mode.md](../../../../docs/2p/two-player-mode.md#only-the-code-a-setup-uses)). Until player 2 presses Start it plays as before; with one player in the setup none of it is written |
| A second boy | The Boy's record and colors in the Dog's forms; stats, attack and sniffing stay the Dog's |

Left out: players 3 and 4, Tar Skull and Salabog as the Boy (they are drawn in segments), the small portrait of another body, more rings for the Dog, Equipment or Call Beads locked
alone, the recast action. Every character record was played as the Act 1 Dog in the bundled core (v0.552.0):
Tar Skull and Salabog stop the game and are refused (`CRASHING_BODIES`), 27 do not move (`cannotWalk`), the rest
follow, bite and can be controlled.

## What vanilla does, and where it is written down

| Default | Evidence |
|---|---|
| A Dog form per act | `knowledge/wram/DOG_FORM_REQUEST.md`, `knowledge/routines/dog_load_form.md` |
| B attacks and talks, A runs (Configuration 1) | `knowledge/wram/ACTION_BUTTON.md`, `RUN_BUTTON.md`, `CONTROL_CONFIGURATION.md` |
| Y opens the own ring, X the partner's, whoever is controlled | `$8F:CDDD` (Boy), `$8F:CF10` (Dog): they test `$4000` and `$0040` of `$0104` |
| L or R sends the Dog to the sniff spot | `$8F:D018` (`knowledge/routines/ai_companion_dog.md`) |
| Select switches the character | `knowledge/routines/select_switch_character.md` |
| The Boy's rings; the Dog has only options, with the collar behind Equipment | `knowledge/routines/RING_FLOWS.md` |

Pads 2 and up have the same buttons, and Start joins, swaps and leaves; a direction and Start leaves the Dog walking.
Call Beads are an item in vanilla, not a ring of their own; here they can be locked separately.
