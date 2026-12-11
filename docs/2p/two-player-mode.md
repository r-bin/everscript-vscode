# The two-player mode of the Party tab's ROM

Built in v0.554.0. The [Party tab](../../src/games/evermore/party-tab/README.md) writes it into the ROM when the setup has two
or more players. Code: `src/games/evermore/party-tab/model/two-players.asm` (what runs) and `two-players.ts` (rules, layouts,
hooks). Derived from the US ROM alone; nothing comes from another patch. Addresses are US.

## How it plays

| Who | Input | Effect |
|---|---|---|
| Player 2, outside | Start | Takes the character the AI plays |
| Player 2, inside | Tap Start | Swaps the two characters, when both stand free |
| Player 2, inside | Hold Start for a second | Leaves; the AI takes over, player 1 gets the camera |
| Either | Select | The camera, and with it the doors, go to the own character |
| Either | The other buttons | As in the game, for the own character |

The buttons are the Party tab's and can be changed per player. Until player 2 joins the game plays as with one player.

### The rules

| Rule | Boy or Dog (default, as in the game) | Player 1 or 2 | Everyone |
|---|---|---|---|
| **Loot** | Whoever plays the Boy | Player 1, as either character | Both |
| **Ring menus** | The ring button opens the menu of the character you play, the partner button the Boy's for the Dog's player, and nothing for the Boy's | Player 1 has the Boy's, player 2 the Dog's, as either character; the partner button nothing | Both have the Boy's; the partner button has the Dog's |

While both play, the partner button (X) opens nobody's menu but the Boy's, and that only for the Dog's player (by the default rule).
The same holds inside an open menu. Until player 2 joins it opens the AI partner's menu, as in the game.

**The 8-cast.** While the Boy casts, his own ring button does nothing. The Dog's X still opens his menu, because the Dog's code asks only
whether the Boy is dead or held, so the Dog's player can stack spells until the 8 effect slots are full. The Boy is the caster; the pad
that opened the menu chooses. With player rules, player 1 does it with the ring button while playing the Dog; with two boys, the second boy does.

| Ten tries in a row with Heal | Menus opened | Spells alive at once |
|---|---|---|
| The game, as the Boy (Y) | 1 | 1 |
| The game, as the Dog (X) | 10 | 8, the rest refused |
| Two players, the Boy's player (Y) | 1 | 1 |
| Two players, the Dog's player (X), with the Boy standing or walking | 10 | 8, the rest refused |

Loot means gourds, pots, chests and ingredients on the ground: every script that goes through the three loot scripts. Scripts
that ask "is it the Boy?" for other reasons (talk, puzzles) keep the true answer. Two boys count as Boys both.

### What player 2 does not have

- **Doors and step-on events** follow the camera's character, as in the game. Press Select first.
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
| `$8E:E4F7` | Entering a room resets the room's state | Nobody acts |
| `$8E:E520`, `$8E:E53F` | Open the ring in `$05A7` | Its buttons are the asker's |
| `$8E:AE59` | In an open ring, X changes to the other character's | While both play only as `PARTNER_RING` allows, by who acts |
| `$8C:CF44` | The script allocator marks slot X as running | Notes who started it |
| `$8C:D011`, `$8C:D01B` | The scheduler: before and after one script's turn | Switches the pads around the turn |
| `$8C:E5A5` | Opcode `$98` gives control to a character | The camera moves; the script goes on as nobody's |
| `$8C:EF34`, `$8C:EF3E`, `$8C:EF5E` | Script operands *active*, *inactive*, *camera on the Dog* | Answer for who acts, not for the camera |
| `$8C:EF20` | Script operand *boy* | In the loot script: the looter, when it looks like the Boy |
| `$8C:DB1B`, `$8C:DAC5` | Freeze and unfreeze the Boy | In the loot scripts: the looter |

**Where the loot rule sits.** Ingredients, gourds and the other containers end in three scripts in `$92:A44C–A4E0`. Each asks "is the
active character the Boy?" once: the operand is fetched with the script pointer (`$82`) at `$92:A450`, `$92:A486` and `$92:A4B7`.
The hook of *active* answers there by the rule, and by the truth everywhere else.

## Memory

| Where | What |
|---|---|
| `$7E:AE00–AE2D` | The mode's words; names and meaning at the top of the `.asm` |
| `$7E:B000–B62B` | A word per script slot: slot address + `$8704` |
| ROM from `$81:9BDC` | Tables and code (1.8 KB), in filler that ends at `$81:A757` and no recording reads. The bodies of the Boy come after it. It begins with the text `EVS:PADS=2`, which makes the built-in emulator switch on its second controller |

Nothing is saved: after power-on player 2 presses Start again.

## Checked

| Test | Result |
|---|---|
| Join, walk apart, ring per pad, X not opening the Dog's menu, the 8-cast, swap, leave, loot by each rule (`tests/debugger/party-play.test.mts`) | Pass, our snes9x core |
| All 24 loot cases: 3 rules × Boy and Dog / two boys × player × character | As in the table above |
| A sign read by player 2 | Only player 2's B turns the page; same number of presses as with one player |
| 144,000 frames of random presses on both pads, acts 1–4, stop instructions watched | No stop, no hang |
| The same in MesenCE, three setups of 9,000 frames | No stop; rooms change |
| Frames the field loop gets done in 1,200 | 1,126 of 1,127, 632 of 639, 1,200 of 1,200 against one player |

**Not checked:** a whole playthrough with two players, bosses, and the rooms listed as trouble spots in
[progress.md](progress.md). The script allocator itself is still the game's: it has no limit, the mode only starts nothing when
few slots are left ([why-soe102-crashes.md](why-soe102-crashes.md)).
