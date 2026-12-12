# The two-player mode of the Party tab's ROM

Built in v0.554.0. The [Party tab](../../src/games/evermore/party-tab/README.md) writes it into the ROM when the setup has two
or more players. Code: `src/games/evermore/party-tab/model/two-players.asm` (what runs) and `two-players.ts` (rules, layouts,
hooks). Derived from the US ROM alone; nothing comes from another patch. Addresses are US.

## How it plays

| Who | Input | Effect |
|---|---|---|
| Player 2, outside | Start | Takes the character the AI plays |
| Player 2, inside | Tap Start while standing | Swaps the two characters, when both stand free |
| Player 2, inside | A direction, then Start (Default; Vanilla: a tap, it swaps) | Leaves at once; the Dog's AI walks on that way ([below](#handing-the-dog-to-the-ai)) |
| Player 2, inside | Hold Start for a second | Leaves; the AI takes over, player 1 gets the camera |
| Either | Select (*Vanilla* rule set) | Does nothing; camera stays with player 1 (including after Start swaps characters) |
| Player 1 | Select (*Default* rule set) | Hands the own character to the AI and takes it back; the camera goes to player 2 meanwhile. Before player 2 joins it switches characters as in the game |
| Player 2 | Select (*Default* rule set) | Joins and leaves, like Start |
| Either | The other buttons | As in the game, for the own character |

The tab's rule set is a one-click reset preset + status indicator (no option is ever locked): **Vanilla** resets to minimal two-player code (camera follows P1 only, X opens the partner's menu and you steer it), **Default** resets to convenience features (Select hands to the AI, the partner steers the menu X opens, a direction and Start leaves), and **Custom** reflects any modified rule, body, palette, button, or ring. Until player 2 joins the game plays as with one player.

### Only the code a setup uses

`two-players.asm` has a core (the pads, `CTX`, step-on areas, scripts, ring menus, join and leave) and parts in `if NAME` blocks
that `two-players.ts` (`partsOf`) keeps only when the setup needs them; the rest, and the tables only it reads, never reach the ROM
or its Asar export. Vanilla gets the core alone: 21 hooks and no rule table but `RING_RULE` and `JOIN_BUTTON`.

| Part | Kept when | Adds |
|---|---|---|
| `LAYOUT` | A pad's buttons differ from the game's | `LAYOUT`, `LAYOUT_CHANGED`; the translation around the control code |
| `LEASH` | Off the screen: walk back | The on-screen test |
| `CAMERA` | A button takes the camera | `CAMERA_BUTTON` |
| `AI` | A button hands the own character to the AI | `AI_BUTTON`, `AI1` |
| `PARTNER` | The partner's ring button is not *You steer* | `PARTNER_RING`; the hooks `$8E:AE59`, `$8E:AE79` |
| `LOOT` | Somebody else than the Boy loots | `LOOT_RULE`; the hooks `$8C:DB1B`, `$8C:DAC5` |
| `TWO_BOYS` | With `LOOT`: the Dog's place looks like the Boy | The hook `$8C:EF20` |
| `FIRST_IS_DOG` | Player 1 plays the Dog | Player 2 joins as the Boy |
| `WALK_ON` | A direction and Start leaves (Default) | [Handing the Dog to the AI](#handing-the-dog-to-the-ai) |

*You steer* needs no code: X then does what the game does, so the two ring hooks stay out.

### The rules

| Rule | Boy or Dog (default, as in the game) | Player 1 or 2 | Everyone |
|---|---|---|---|
| **Loot** | Whoever plays the Boy | Player 1, as either character | Both |
| **Ring menus** (Y) | The menu of the character you play | Player 1 has the Boy's, player 2 the Dog's, as either character | Both have the Boy's |

**The partner's ring button (X)** has its own choice. It holds in the field and inside an open menu, where X changes to the other
character's. Until player 2 joins, X opens the AI partner's menu, as in the game.

| Choice | X opens | Who steers |
|---|---|---|
| **Partner steers** (default) | The partner's menu | The partner: the menu is handed over |
| **You steer** | The partner's menu | Who pressed X |
| **Only the Boy's** (the default of v0.556.1) | The Boy's menu, for who has no Boy's menu of their own | Who pressed X |
| **Nothing** | Nothing | |

Two boys, ring menus by role: both have the Boy's menus, so a handed-over menu is the Boy's too, and X does nothing inside it.

**Who starts it, steers it.** A menu, text or scene answers only to the player who opened it or set it off. Only X with *Partner
steers* hands over. A room's enter script is nobody's: both pads answer.

### Doors and step-on areas

Both players open doors and set off what they walk into, wherever the camera is; the script then means that player's character by
*active*. A character the AI plays sets off nothing, as in the game.

- Nobody is thrown back through a door: whoever does not have the camera and is put into an area by a script (more than 32 px in
  one frame) or joins while standing in it, sets it off only after leaving it once.
- While the partner's script holds the partner, an area waits and starts when that script is done.
- The one script that waits until its area is left (the desert's wind) goes on until both have left.

### Handing the Dog to the AI

**A direction, then Start** (within 20 frames): the AI takes over at once and the Dog walks on that way, over doors and areas
without setting them off, until a wall stops him or the leash calls him back. Start takes him back.

It is the game's own trick with a direction and Select. The Dog's AI has an idle walk, straight on (state `$0D` in `+$78`). In the game
it goes on only if the AI happened to be in that state when the player took the Dog; the mode sets it. Measured in the vanilla
game: Act 2's start walks on every time, Act 1's by luck; then he walks about 115 px ahead of the Boy and turns back. The Boy's AI has
no such walk: he is only handed over.

**The 8-cast.** While the Boy casts, his own ring button does nothing. The Dog's X still opens his menu, because the Dog's code asks only
whether the Boy is dead or held, so spells stack until the 8 effect slots are full. With *Partner steers* it takes both players: the
Dog's presses X, the Boy's chooses the spell, again and again. With *You steer* and *Only the Boy's* the Dog's player does it alone. With
player rules, player 1 also does it with the ring button while playing the Dog; with two boys, the second boy does.

| Ten tries in a row with Heal | Menus opened | Spells alive at once |
|---|---|---|
| The game, as the Boy (Y) | 1 | 1 |
| The game, as the Dog (X) | 10 | 8, the rest refused |
| Two players, the Boy's player (Y) | 1 | 1 |
| Two players, the Dog's player (X), with the Boy standing or walking | 10 | 8, the rest refused |
| *Partner steers*: the Dog's X, the Boy's player chooses (eight tries) | 8 | 8 |

Loot means gourds, pots, chests and ingredients on the ground: every script that goes through the three loot scripts. Scripts
that ask "is it the Boy?" for other reasons (talk, puzzles) keep the true answer. Two boys count as Boys both.

### What player 2 does not have

- **Two scripts at once** may share the game's scratch words. An area waits only while the partner is held; two areas whose scripts hold
  nobody can run side by side, which the game never does.
- **One text or sign at a time.** While one player reads, the other walks and fights, but B at a sign waits.
- **One ring menu at a time.** It pauses the game. Only the pad that opened it answers.
- **Off screen** a player keeps control and walks on unseen, up to the room's walls; Select brings the camera over. With the tab's
  *Off the screen: Walk back* (`leash`, off by default) the game's companion AI walks the character back into view instead.
- **The second boy** is the Boy's look in the Dog's record: the Dog's stats, attack and sniffing. He shares the Boy's bag, weapons
  and formulas ([two-boys.md](two-boys.md) steps B–E are not built).
- **Loot for everyone with a real Dog**: the Dog is held while the text shows, but has no bending animation.
- **Enemies prefer the camera's character**, as in the game.
- **Players 3 and 4** are left out.

## The idea

Some sixty places in the game read pad 1 from `$7E:0EC6` (held) and `$7E:0104` (held, minus what was used up). None of them
changes. Instead those two words hold **the pad of whoever acts right now**. Who acts is `CTX` (`$7E:AE08`):

| While | `CTX` |
|---|---|
| A character is controlled | Its player |
| A ring menu is open | Who pressed the button |
| A script runs or waits | Who started it, kept per script slot |
| Anything else | 0: both pads merged |

On each change, what the game used up of the old pad is noted in that player's own words, so a press counts once.

## Hooks

| Address | What is there | What the mode does |
|---|---|---|
| `$80:847A` | NMI: reads pad 1, builds `$0104` | Reads both pads, fills the words for `CTX` |
| `$8F:D05E`, `$8F:D0A8` | Boy and Dog behaviour: the leader gets the pad, the other the AI | A joined player gets the own pad |
| `$8F:CC77` | Only the leader charges without a limit | Every player does |
| `$8F:CE49`, `$8F:CF7B` | B in the control code looks for a B-trigger (`$8F:AC84`) | Waits while the partner's script holds the partner, a text waits, or fewer than 6 script slots are free |
| `$8F:AC5D` | The talk code starts a character's script (`$8C:CE4D`) | The same test |
| `$8E:E426` | Field loop: joypad matcher (Select) | Join, swap, leave, and Select per pad |
| `$8E:AE79` | In an open ring, X was pressed: uses it up | Hands the pad over too, with *Partner steers* (`PARTNER` only) |
| `$8E:E4F7`, `$8C:DB9C` | Entering a room, or a script loading one, resets the room's state | Nobody acts, and areas wait for who lands in them |
| `$8F:B06D` | Every frame: is the leader in a step-on area? | Asks for both, each with its own `$2429`; the script belongs to that player |
| `$8C:D05C` | A script waits until `$2429` changes | Until neither is in there |
| `$8E:E520`, `$8E:E53F` | Open the ring in `$05A7` | Its buttons are the asker's |
| `$8E:AE59` | In an open ring, X changes to the other character's | While both play only as `PARTNER_RING` allows, by who acts (`PARTNER` only) |
| `$8C:CF44` | The script allocator marks slot X as running | Notes who started it |
| `$8C:D011`, `$8C:D01B` | The scheduler: before and after one script's turn | Switches the pads around the turn |
| `$8C:E5A5` | Opcode `$98` gives control to a character | The camera moves; the script goes on as nobody's |
| `$8C:EF34`, `$8C:EF3E`, `$8C:EF5E` | Script operands *active*, *inactive*, *camera on the Dog* | Answer for who acts, not for the camera |
| `$8C:EF20` | Script operand *boy* | In the loot script: the looter, when it looks like the Boy (`TWO_BOYS` only) |
| `$8C:DB1B`, `$8C:DAC5` | Freeze and unfreeze the Boy | In the loot scripts: the looter (`LOOT` only) |

**Where the loot rule sits.** Ingredients, gourds and the other containers end in three scripts in `$92:A44C–A4E0`. Each asks "is the
active character the Boy?" once: the operand is fetched with the script pointer (`$82`) at `$92:A450`, `$92:A486` and `$92:A4B7`.
The hook of *active* answers there by the rule, and by the truth everywhere else.

## Memory

| Where | What |
|---|---|
| `$7E:AE00–AE2D`, `$7E:AE3A–AE4F` | The mode's words; names and meaning at the top of the `.asm` (`AI1`, `$AE4E`: player 1's character handed to the AI) |
| `$7E:B000–B62B` | A word per script slot: slot address + `$8704` |
| ROM from `$81:9BDC` | Tables and code (2.4 KB), in filler that ends at `$81:A757` and no recording reads. The bodies of the Boy come after it; when many different ones do not fit, they go to `$F0:0000` and the ROM has 4 MB. It begins with the text `EVS:PADS=2`, which makes the built-in emulator switch on its second controller |

Nothing is saved: after power-on player 2 presses Start again.

## Checked

| Test | Result |
|---|---|
| Join, walk apart, ring per pad, the Vanilla rule set, every choice for X, the 8-cast, swap, leave, doors by player 2, handing over to the AI, the raptors' scene set off by player 2, loot by each rule (`tests/debugger/party-play.test.mts`) | Pass, our snes9x core |
| All 24 loot cases: 3 rules × Boy and Dog / two boys × player × character | As in the table above |
| A sign read by player 2 | Only player 2's B turns the page; same number of presses as with one player |
| 216,000 frames of random presses on both pads, acts 1–4, three setups, stop instructions watched (v0.557.0) | No stop, no hang; player 2 started at least 46 of the 123 room changes |
| The same in MesenCE, acts 2 and 3 and a 4 MB ROM, 9,000 frames each | No stop; rooms change |
| Frames the field loop gets done in 1,200 | 1,126 of 1,127, 632 of 639, 1,200 of 1,200 against one player |

**Not checked:** a whole playthrough with two players, bosses, and the rooms listed as trouble spots in
[progress.md](progress.md). The script allocator itself is still the game's: it has no limit, the mode only starts nothing when
few slots are left ([why-soe102-crashes.md](why-soe102-crashes.md)).
