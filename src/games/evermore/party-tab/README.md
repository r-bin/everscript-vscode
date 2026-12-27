# party-tab/ — Party tab

The radar panel's **Party** tab: configure a two-player party with non-locking rule set presets (Vanilla, Default, Custom),
shared two-player rules, Dog bodies per act, the Boy's body in every act or per act (the rule *Boy body*), Boy/Dog/custom-body colors via the shared `UiPalettePicker` (`core/webview/ui/palette-picker.*`),
index-ordered body selection via `UiCharacterPicker` (`core/webview/ui/character-picker.*`), roles, pad buttons, and ring menus. Its Export button builds what of the setup the game can do with changed tables, the Boy's
body and the two-player code, and the header `ⓘ` popover marks what the ROM leaves out. The co-op part: how it plays and every hook in
[two-player-mode.md](../../../../docs/2p/two-player-mode.md), the research in [docs/2p/](../../../../docs/2p/README.md).

| Part | What |
|---|---|
| Header | Slim bar: compact drawer toggles (`Settings`, `P1`/`P2`), `Build Summary` `ⓘ` popover (`⚠ N` only when items need attention), and the shared build button (`play-start`: `Vanilla` default start, starts and extras); exports report via a floating bottom-right auto-dismissing toast |
| General settings (left) | **What do you want to play?** (cards: Boy and Dog, Creature Dog, Two boys), **Rules** (Vanilla / Default / Custom and one line: what it is, or what was changed), then the settings in groups in play order: Controls, Menus, Loot, Camera and screen, Body, Two boys. Every setting has its current effect written under it, a dot when it differs from the rule set, and its group a reset. Collapses into a blurred overlay drawer below 1100 px |
| Center stage | Full-bleed crisp animated GIF room backdrop from `soe://rom/assets/maps/<id>/animation.gif` (`scenes.ts` via VFS, falling back to `render.png` or local render) anchored at 3× scale on the walkable clearing with fixed-position clickable `P1` and `P2` sprites in live colors |
| 2-row board | Rows are P1 and P2 in fixed `76px` tracks (zero layout jump on toggle), columns are the 5 acts; a Boy with one body (*Boy body: All acts*, the default) spans all 5 acts in a single cell, otherwise 5 per-act cells |
| Player settings (right) | `P1` / `P2` switcher and 4 consistent tabs (`Character` + `Colors` + `Buttons` + `Rings`), using shared `UiCharacterPicker` (index-ordered, permanent `refresh` reset button) and `UiPalettePicker` (11 editable + 4 locked weapon/outline colors for Boy, 15 for Dog/custom body, `refresh` reset button). Collapses into a blurred overlay drawer below 1100 px |

**The settings are data** (`model/settings.ts`): a `Setting` has its group, its name, its choices with their effect in the player's
words, how it is read and written, and why it does nothing right now (`idle`). Two choices are drawn as a switch, three or more
as a row; the page knows no setting by name. All effect texts of a setting lie on top of each other, so the longest gives the
height and a change moves nothing. An entry added to `OWN` with its `OWN_TEXT` (`model/setup.ts`) becomes a switch under *Two boys* by itself.

**Two boys.** *Everything separate* is the master switch above the single things (on, off, partly). The card, and a second boy made by
role, turn everything on: two boys share no progress (owner, 2026-12-22); that ROM is 4 MB. A stored setup keeps what it had. The changed marks
compare with everything on, and with a Dog `own` counts for nothing.

**Rule sets** (`RULE_SETS`, `withRuleSet`, `settledRuleSet` in `model/setup.ts`) act as one-click reset presets (`Vanilla` / `Default`) and reflect whether the setup was customized (`Custom`) without locking any control. `Custom` can also be picked by hand: it changes nothing and stays until Vanilla or Default is picked (`customPicked`); reached by an edit, it goes back once the setup equals the one it came from (`basedOn`). Vanilla always gives Boy and Dog. Default resets the rules and keeps who plays, so every card can be Default, and who plays or what two boys share is never marked as changed under it. A card after Vanilla is Custom (*Changed: who plays*). A setup stored under the Default without the camera (`version` below 4) gets the camera, one without Start on it (below 5) gets that.

| | Vanilla (reset) | Default (reset) | Custom |
|---|---|---|---|
| Camera & Rules | Player 1 plays the Boy, player 2 the Dog from the start; Select hands the own character to the AI and back (nobody switches characters), Start does nothing, X opens the partner's menu and the partner steers it, the camera follows player 1 | As Vanilla, but the camera stays between the two and Start takes it | Any modified rule |
| Bodies & Colors | Game bodies and colors (Boy one body for all acts, Dog per act) | Kept as they are | Any custom body or palette (e.g. pink Raptor), the Boy per act |
| Roles, what two boys have apart | Boy and Dog | Kept as they are | Any |
| Buttons, ring menus | Game defaults | Game defaults | Any |

A stored setup without a rule set (older than v0.565.0) reads as Custom, so nothing in it is lost.

**Role and body are apart.** The role (Boy or Dog) is what the scripts see: who talks, loots, sniffs.
The body is a look: the Boy, one of the Dog's six forms, or any character record.

| File | Role |
|---|---|
| `index.ts` | Public API |
| `model/setup.ts` | The setup, vanilla defaults, presets, and `readSetup` for a stored one |
| `model/vocabulary.ts` | Roles, bodies, acts, buttons, actions, ring menus and their names (`setup.ts` hands them on) |
| `model/settings.ts` | The left bar's settings, what counts as changed, the cards, the master switch |
| `model/assess.ts` | The notes |
| `model/pictures.ts` | Types of what the host sends |
| `model/rom.ts` | The setup written into a copy of the ROM |
| `model/two-players.ts`, `.asm` | The two-player mode: rules and layouts as tables, the hooks; the code that runs |
| `host.ts` | `partyInit` / `partySave` / `partyPlay`: pictures, palettes and 4bpp indexed sprites from the ROM, setup in extension storage |
| `scenes.ts` | The stage's animated GIF backdrops from `soe://rom/assets/maps/<id>/animation.gif` (VFS injected via `radar-open.ts`; PNG fallback) |
| `render-party-tab.ts`, `webview/` | Pane scaffold; the page (`party-tab.dom.ts` state, compact drawers and events; `party-settings.dom.ts` the left bar's HTML, `party-view.dom.ts` the rest; `party-chrome.dom.ts` toast and splitters; `party-tab.css`, `party-settings.css`, `party-player.css`) |

## The built ROM

The build button offers every Evermore build menu's starts and extras (`../play-start/README.md`). A start
other than Vanilla begins in the act on the stage's terms: the intro's first code (`$92:E0CA`) hands out a test kit
(every weapon, three formulas, ingredients, consumables, no damage) and the act's Dog form (`DOG_FORM_REQUEST`), then
play-start adds the Jaguar Ring and loads the room. Without a pick (the emulator tests) the build starts in the act's
own first room instead (`STARTS`). "No damage" is the friendly bit (`+$10` `$0002`), which also stops its owner's contact damage
(`$8F:B564`, `$8F:B5C2`), so a start with the kit skips those two tests (`FRIENDLY_TOUCH`): Rimsala, Mini-Taur or a slime as the
Dog hurts by touch; only a build whose Dog has a creature's body gets that change. The same bit makes spells that go to the party (Heal, Cure) find no target in a Play start
(`target_candidate_filter`); Flash on enemies works. **God mode with two players** therefore also holds the Atlas glitch (`buildPartyRom`: `pick.god` and two players set `pick.atlas`): its invincibility (`+$14` bit `$08`, stats `$EFFF`) does not hide the party from targeting, so the partner's Heal, Cure and other party-bound magic still work. The test kit then leaves out its "no damage" (the friendly bit), the thing that hides the party from Heal and Cure, so Heal can be cast on the other player. One player: God mode alone, the kit as before. The selector for `$4000` ("takes no damage") is no way around it: the room's enter script clears it. Everything is written in place: 3 MB stay 3 MB
(except two players with so many different bodies that they need a 4th), and the vanilla setup with the Vanilla start and no extras gives the vanilla ROM byte for byte. Any ROM but the unchanged US one is refused.

| In the ROM | How |
|---|---|
| The Dog's body per act | That act's 40-byte entry of the form table: another form's entry, or the creature's palette, reach and animations. Act 1 writes the stick wolf too. Missing animations: its stand, walk or first attack. 13 enemies never stand (their standing animation is their walk and moves them): such a Dog gets a copy with every `step` 0, whose record takes the place of the replaced Dog's own standing record; left out when another act wears that Dog. The Boy's body lies down without HP (`BOY_LYING`), a creature stands |
| Any body for the Boy, per act | Only where he is drawn (`$8F:C6C7`) each picture of his becomes the body's pose: standing, walking, attacking or hurt, by the mode word `+$16` and his facing. His own animation scripts keep running, so speed, weapons, strikes, cutscenes and waits are the game's, and bodies that cannot walk as the Dog can walk here. His pictures are `$CA:0003`-`$CB:17DC` and nobody else's, so that range tells them apart. A creature's slide is `step` commands in its own attack script, which does not run here, so
`$8F:B05F` (the animation tick) moves the Boy by it: per attacking pose the mean step of the creature's script, through the game's mover, once per swing and not while a script holds him. Hops are not copied. Speed (Rules): *the body's* replaces the `step` command's distance (`$90:8678`) while the player walks (mode `$04`) or runs (`$0C`): its walk step, and running that times the Boy's run over his walk (Bad Boy's records: 10.5 against 6.5 quarter-pixels a tick, 1.6x); *no running* (purist) moves him at the body's walk either way; *the Boy's* writes no hook. `boy-body.ts` reads the poses from the ROM; with two players and many different bodies it keeps fewer of them |
| The Boy's colors | One set for the whole game: colors 1-11 of each of his palettes in bank `$90` (unarmed `$AD0B` and the one per weapon kind, `BOY_WEAPON_TABLE` +4: eight in all) are written over; 12-14, the weapon's, stay. When P1 wears a custom body (`boy-body.asm`), up to 15 colors go into `$90:AD0B` and the body reads that palette. Dark rooms use the game's own dark palettes (`SCRIPT_PALETTE`), so there he looks as in the game |
| The Dog's colors | Per act: colors 1-15 of that act's Dog palette in bank `$90` (`dog_load_form` +6, plus Act 1's stick wolf if distinct). When paired with a custom body in the same act, `entry + 6` is pointed at that act's palette slot so other acts and wild enemies are unaffected. A second Boy has 11 (12-14 are his weapon's): with two players the two-player code puts them on as his palette loads (`SECOND_BOY_PAINT`), so neither boy's choice reaches the other |
| The Boy's colors with a body, per act (Custom) | Vanilla takes them from his weapon, at two places (armed, unarmed). Both now look them up by `DOG_FORM_INDEX`, the act; a new Dog form makes him choose again. A body's palette always wins; for Bad Boy, who is only the Boy in other colors (`BOY_RECOLORS`), a script's `WEAPON_PALETTE` (dark rooms) comes first |
| Player 1's buttons | The two configuration tables and the masks inside the input code (`BUTTON_AT`) |
| Locked rings | Their place in `RING_FLOWS` becomes the empty debug ring; with none left the ring button's mask is 0 |
| Two players | Up to 2.4 KB in the same empty ROM and 26 hooks; only the parts the setup uses (Vanilla: the core and six switches, 24 hooks; [two-player-mode.md](../../../../docs/2p/two-player-mode.md#only-the-code-a-setup-uses)). Until player 2 presses Start it plays as before; with one player in the setup none of it is written |
| A second boy | The Boy's record and colors in the Dog's forms; stats, strength and sniffing stay the Dog's. With two players he holds the Boy's weapon and casts the formulas his player chooses (`SECOND_BOY_WEAPON`, `SECOND_BOY_CASTS`); his menu is a Boy's with his things in it, whoever opens it (`SECOND_BOY_RING`); *Own* gives him his own copy of what the Boy keeps once, each a toggle: alchemy ring (`OWN_ALCHEMY_RING`; a formula on one ring only), ingredients (`OWN_INGREDIENTS`), consumables (`OWN_CONSUMABLES`), weapon in hand (`OWN_WEAPON`: the bone in both hands, any other in one), more in [two-boys.md](../../../../docs/2p/two-boys.md) |

Left out: players 3 and 4, Tar Skull and Salabog as the Boy (they are drawn in segments), the small portrait of another body, more rings for the Dog, Equipment or Call Beads locked
alone, the recast action. Every character record was played as the Act 1 Dog in the bundled core (v0.552.0):
Tar Skull and Salabog stop the game and are refused (`CRASHING_BODIES`), 39 do not move (`cannotWalk`, walked again in Act 3 on 2026-12-22), the rest
follow, bite and can be controlled. The notes name slow bodies and those that only hurt by touch (`FormFacts.pace`, `.touches`).

## What vanilla does, and where it is written down

| Default | Evidence |
|---|---|
| A Dog form per act | `knowledge/wram/DOG_FORM_REQUEST.md`, `knowledge/routines/dog_load_form.md` |
| B attacks and talks, A runs (Configuration 1) | `knowledge/wram/ACTION_BUTTON.md`, `RUN_BUTTON.md`, `CONTROL_CONFIGURATION.md` |
| Y opens the own ring, X the partner's, whoever is controlled | `$8F:CDDD` (Boy), `$8F:CF10` (Dog): they test `$4000` and `$0040` of `$0104` |
| L or R sends the Dog to the sniff spot | `$8F:D018` (`knowledge/routines/ai_companion_dog.md`) |
| Select switches the character | `knowledge/routines/select_switch_character.md` |
| The Boy's rings; the Dog has only options, with the collar behind Equipment | `knowledge/routines/RING_FLOWS.md` |

Pads 2 and up have the same buttons. Player 2 plays the Dog from the start; Select (both rule sets) hands it to the AI
and takes it back. Nobody switches characters, and Start does nothing on the field.
Call Beads are an item in vanilla, not a ring of their own; here they can be locked separately.
