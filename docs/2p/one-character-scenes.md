# Scenes with one character only

`$7E:2261` bit 0 = the Dog is out, bit 1 = the Boy is out (`PARTY_UNAVAILABLE`, both by scripts only). This page lists every script
that writes them (all 127 rooms' enter scripts and triggers walked with our own decoder, 2026-12-22), and what was played with two
players. Addresses are the writing command's. *Short*: set and cleared inside one scene, nobody plays meanwhile.

| Room | Out | Written at | Back at |
|---|---|---|---|
| `$5B` jungle, `$25` Fire Eyes' village | both, short | `$93:B10E`, `$94:CD29` | the scene's end |
| `$2E` Blimp's cave → `$0B` palace grounds → `$4D` | **Boy** (act 2) | `$95:B31B` | `$95:D1DC` |
| `$4D` → `$4F` shore … → `$1D` colosseum (also `$68` Crustacia outside, `$30` ship) | **Dog** (act 2) | `$95:D1D8`; again `$95:81DF`, `$99:ED40` | after the fight, `$99:E5FF` |
| `$68` jumps between platforms | Dog, while it stands on a lever | `$94:EC86`, `$94:ED21`, `$94:EDDB`, `$94:EE78` (steps) | `$94:EBF7`, `$94:EC0F`, `$94:EC2A` |
| `$08` the square | both, short | `$95:E05C` | the scene's end |
| `$06`, `$55`, `$56` pyramid | who is on another floor (`$2357` the Boy's, `$2358` the Dog's: 0 outside, 1 bottom, 2 top) | `$96:CFFC`, `$96:D02A`; `$95:9474`, `$95:9499`; `$95:9B03`, `$95:9B28` | each enter script; for good with `$22E3` bit 6 |
| `$71` kitchens, `$72`, `$73` the Dog's maze | **Boy** (act 3) | `$97:EB8E`, `$98:8732`, `$98:85D3`, `$98:904A`, `$98:9513` | `$97:EDAE`, `$98:8AEB` |
| `$74` pipe room | **Boy** (act 3) | `$98:AD80` | `$98:A62D` |
| `$78`, `$6E`, `$11`, `$37`, `$63`, `$6F`, `$70` (act 3) | short scenes | `$98:9BB5`, `$98:A327`, `$98:E972`, `$99:A608`, `$9A:AC3B`, `$9A:BEE2`, `$9A:D367` | `$98:9C6E`, `$98:EA0F` |
| `$46` the lab (the game's intro, not act 4) | **Dog** | `$9B:C423` | `$9B:C5EF` (a B trigger) |

## Played

`tests/debugger/party/stability-one-character.test.mts`: vanilla, Boy + Dog and two boys, on our snes9x core. Power-on calls the
game's own script that leads into the scene, so the game writes the bits.

| Scene | Result with two players |
|---|---|
| Palace grounds, Dog alone | Player 2 walks it, opens a ring, goes through the door; player 1 moves nothing |
| Shore, Boy alone | Player 1 walks and opens his ring; player 2's pad and Select do nothing |
| Colosseum | Won alone, the Dog comes back, each player has the own character again |
| Pyramid, outside and top floor | See below |

**The game's own glitch, kept:** strike the last blow in the colosseum on a bad frame, and the Boy stays in his reaction (`+$12` bit
`$0200`, no animation) while the victory script (`$99:E417`) walks him and waits: it waits forever. The same fight started at 40 different
frames stood still 8 times on vanilla and 9 times with two boys (the Boy placed beside the enemy each round, so more often than in play).

More scenes, each with its test: "Played 2026-12-23" below. Not played: the walk
from the shore to the colosseum. The player whose character is out has nothing to do meanwhile, as nobody has in vanilla.

## The pyramid

In vanilla the two part here: the one you walk goes through a door alone, the other stays. The room puts a script on Select
(`SELECT_SCRIPT`, `$0EB2`) that stops the one you have, notes where it stands (`$2381`-`$2388`: the Dog's x, y, the Boy's x, y), and gives you the
other, loading its floor. After the first Select one of the two always stands still, until the pyramid is solved.

With two players (`room_select`, `room_script` in `two-players.asm`):

- While one is on another floor, either player's Select brings that floor. Before, one press also handed a character to the AI.
- On the same floor the one found there stands stopped, as in vanilla, and Select changes who walks. Only while both walk free (before
  the first door) is Select the AI button.
- A door moves whoever walked into it (`active` there is who started the script). Before, player 2's step sent the Boy up.
- With one of the two handed to the AI, Select on the same floor stays the AI button: change needs both players.

**The game's own glitch, kept:** only Select notes where a character stands. Go through a door before the first Select, and the
one left behind comes back at (0, 0), the room's corner (vanilla and ours alike, entered by a script; whether the pyramid's switches allow it in play is open).
Two players can part without a Select, so they may meet it where one does not.

**Entered from the desert**, whoever comes second stands at x = 1272, too near the room's edge to walk in the game; since v0.614.0 the player
walks from there ([two-player-mode.md](two-player-mode.md#at-the-edge-of-a-room)).

## Played 2026-12-23

Vanilla against Boy + Dog and two boys, by `tests/debugger/party/play-*.test.mts` on `play-bench.mts` (the test's name in brackets).
Positions are pixels in the room; walk onto a step, a character placed inside its box does not set it off.

| Scene | How to reach it | Result |
|---|---|---|
| Dog maze to prison (`$71` to `$74`; `play-dog-maze`) | Act 3, `$71` at tile (170, 170), `$234B` = `$60`; `$73` is left by its door, the Dog put to (1464, 712), then `$71`, `$6F`, `$74`; there the Dog walks down from (240, 260) | All parties: only the Dog's player moves and opens a ring, then both are back |
| `$68` (`play-rides`: the lift) | The "levers" are stairs too steep for the Dog: the Boy walks up at (48, 232), the Dog is told to stay and rejoins later. Lift: `$22DF` bit 1, walk down at (248, 168) | As vanilla. With two boys the second boy is also told to stay, as the Dog; stays so (`progress.md`) |
| Pyramid's bottom floor (`$55`; `play-pyramid`) | `$2357` = 0, `$2358` = 1; switch at tile (84, 50), leap from (75, 71) | Pass. Paired steps after the sons (`$22E3` bit 6): pass, but the step at tiles (105-107, 73-74) was not reached in any party |
| `$46`, the intro (`play-intro`) | `$22EC` bit 5; gourd at (552, 232), two bots, then `$38` | Pass: player 2 does nothing until the jungle, then both are free |
| Inns `$0C`, `$7D` (`play-inn`) | `$0C`: asker at (40, 470), `$7D` with `$234B` = 5 and `$22DD` bit 6 clear: at (72, 368); up + B | The asker's purse pays 30 or 40, both sleep, are healed and walk; too little money is refused |
| Counter in `$7D` (`play-talks`) | `$234B` = 5, `$22DD` bit 6 set, `$22DC` bit 2 clear: asker at (432, 772), up + B | The first talk, then the shop's ring; both free after it |
| Desert `$1B`, sand at (130, 285) (seen, no test) | Walk in | Player 1 sinks as in vanilla. Player 2 alone in it: nothing, as vanilla's follower |
| Skeleton boat (`play-rides`) | `$0A`: (60, 612) left, `$1B`: (640, 440) left | One amulet, both free |
| Windwalker (`play-rides`) | `$04` with `$22DC` bit 3, `$237B` = `$237D` = 2, `$2355` = 1; walk left from (290, 230) | Either boards, both leave, only the one who boarded steers. `$2355` = 2 asks about the space station (`play-station`): only who boarded answers, Yes leads to `$46`. Landing not shown |
