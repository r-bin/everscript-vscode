# Free WRAM in Secret of Evermore (US): what there is and how to use it

Where a hack can keep its own state in work RAM, what limits that memory has, and what it is good for. Vanilla US ROM
only; PAL and the prototype are not covered ([evermore-releases.md](evermore-releases.md)). Tested 2026-12-10.

## What is free

| Range | Size | State | Best for |
|---|---|---|---|
| `$7E:ADFE–FFFD` | 20,992 (20.5 KB) | tested | big or long-lived data: buffers, logs, copies of player data |
| `$7E:2559–2833` | 731 | tested, less | tables and variables that code reads with short addresses |
| `$7E:00E6–00FF` | 26 | tested, less | a few values used many times per frame |
| `$7E:2834–28FB` | 200 | **in use**: script scratch, wiped on every room load | values that only matter inside one room |
| Bank `$7F`, scattered | ~5.7 KB in pieces of 260–1,378 | **untested**, shrinking | avoid, see [below](#bank-7f-avoid) |

"Tested" means: filled with a pattern, the game played on, the pattern stayed intact and the rest of memory did not change.
The 20.5 KB were tested most: in MesenCE, and at 40 points of a 7-hour playthrough
([2p/free-memory-test.md](2p/free-memory-test.md)). The two small ranges were tested on our snes9x core only: 22,942 frames
from power-on (9 rooms) and 20 points of the same playthrough (21 rooms). In all 394 save states of that playthrough
(108 rooms) all three ranges are zero.

No test covers rooms, bosses or spells that nobody recorded.

## Restrictions

### For all three ranges

- **Cleared at boot**, at power-on and again each time the demo loops back to the logo (`$80:8020`). They start as zeros.
- **Kept across room loads** in the tests.
- **Not saved.** A save slot copies only six blocks ([growable-items.md](todo/growable-items.md)), and these ranges are not
  among them. Loading a save does not reset them either as far as we know, so a hack should set its values up itself after
  a load.
- **Not reserved.** Two hacks that pick the same address break each other. Known users: FuSoYa's 2-player patch
  (`$E6–$FF`), our door-walk test harness (`$25FA–25FF`), the Party tab's ROM (two players `$AE00–AE4F` contiguous (every part on), `$B000–B62B`, two boys' own copies `$AE50–AF5B`; `$AFC0–AFC5`: the open stats page; `$AFF0–AFF1`: the build menu's *Hold L: no clip*, any Evermore tab; `$B800–B9FF`: who cast a status; the Boy's body `$B630–B639`), Open Evermore grown sprite-block forward lookup tables (`$CE00–FFFD` when `sprite_blocks_16 > 4,854` or `sprite_blocks_8 > 6,265`), and the [door randomizer's plan](plans/door-randomizer.md),
  which names the big range.

### How code reaches them

| | `$00E6–00FF` | `$2559–2833` | `$ADFE–FFFD` |
|---|---|---|---|
| Direct page (`LDA $E6`) | yes, if the direct page register is 0 | no | no |
| Short address (`LDA $2600`), data bank `$7E` | yes | yes | yes |
| Short address, data bank `$00`/`$80` and other banks with the low-RAM mirror | yes | **no** | no |
| Long address (`LDA $7EB000`) | yes | yes | yes |

Only the first 8 KB (`$0000–1FFF`) are mirrored into other banks. Everything above needs the bank, in one of two ways:

1. **Long address.** One byte and one cycle more than a short one. Works for `LDA STA ADC SBC CMP AND ORA EOR`, plain or with
   `,X`. `INC DEC STZ LDX LDY STX STY BIT TSB TRB` and `,Y` have no long form.
2. **Data bank `$7E`.** Set it once for the routine and restore it after:

   ```asm
   PHB
   PEA $7E7E : PLB : PLB
   LDY $B000,X          ; short addresses now mean bank $7E
   INC $B002
   PLB
   ```

   In between, short addresses no longer reach ROM tables or the hardware registers. The first 8 KB stay reachable.

Vanilla code can't be moved there by changing an address if it uses direct page, or short addresses with another data bank. Such a place needs a
hook. A hook changes the timing, so recordings made on vanilla stop matching ([sample playbacks](../.agents/skills/sample-playbacks/SKILL.md)).

### How event scripts reach them

**Scripts can use all of it above `$2258` as ordinary variables**, with no new code. The interpreter runs with data bank
`$7E` and takes a 16-bit offset from `$2258`, so offset `$8DA8` is `$7E:B000`.

Tested in MesenCE with a patched ROM: a script wrote a word to `$7E:B000` (opcode `$18`) and read it back (expression
`$09`), and the next room's enter script still read the same value.

- **Flags don't reach it.** A flag is a 16-bit bit number, so it ends at `$2258 + $1FFF` = `$7E:4257`. `$2559–2833` works,
  the big range does not; use a byte or word there and mask it.
- `$E6–$FF` lies below `$2258`. The offset might wrap around to it; not tested.
- Not tested: whether the Everscript compiler accepts these addresses in source code.

### Edges

- **`$7E:FFFE–FFFF` is not free.** The game reads it constantly and expects 0: the script interpreter, and
  engine code at `$8F:A162`, which loads `$7E:FFFE,X` (the word before entry X of `$7F:0000`, so X = 0 lands here). End a
  block at `$FFFD`, and don't write a word to `$FFFD`.
- `$7E:ADFD` and below is the sprite table sent to the PPU every frame. Start at `$AE00` to keep a small distance.
- **DMA can't copy RAM to RAM.** Use `MVN` (7 cycles per byte): 500 bytes take about 8 % of a frame, calculated. DMA from
  here to video memory works as from any RAM.
- **The SA-1 can't see it**, as with all WRAM.

## What to put where

| Idea | Place | Why |
|---|---|---|
| Extra players' bag, alchemy and stats ([2p](2p/two-boys.md)) | big range | 514 bytes each, copied to the vanilla addresses when that player's ring or script needs them. Vanilla code stays untouched |
| Pad state and owner for pads 2–4 | `$E6–$FF`, or the big range if FuSoYa's patch must fit too | read many times per frame |
| Variables that last over several rooms (randomizer portals, quest counters) | big range | scripts read and write them directly; the scratch at `$2834` is wiped |
| A few extra story flags for one session | `$2559–2833` | the only tested place that flag commands reach |
| Queue for scripts when all 20 slots are taken | big range | a slot is 79 bytes, so ten waiting ones are under 1 KB |
| Copy of a graphic or tilemap to change before upload | big range | one full tilemap is 2 KB; DMA can read it |
| Debug log (script calls, damage rolls) as a ring buffer | big range | 16 bytes × 512 entries = 8 KB |
| Anything that must survive power-off | save RAM, not here | about 4.9 KB behind the four slots are unused by vanilla |

The multiplayer rows are built in another shape: the Party tab's two-player ROM uses `$AE00–AE4F`, `$AE50–AF5B`, `$AFC0–AFC5`, `$B630–B639` (Boy's body), `$B800–B9FF` (two boys) and `$B000–B62B`
([two-player-mode.md](2p/two-player-mode.md)). The rest is not built. A suggested split of the big range, so that hacks can be combined (a proposal, nothing enforces it):

| Range | Size | For |
|---|---|---|
| `$AE00–BDFF` | 4 KB | multiplayer (in use: `$AE00–AFC5`, `$AFF0–AFF1`, `$B000–B62B`, `$B800–B9FF`; script slots 21 and up would write at `$B67B` and `$B719`: put nothing in `$B62C–B760`) |
| `$BE00–CDFF` | 4 KB | variables for scripts and the randomizer |
| `$CE00–EDFF` | 8 KB | buffers with a short life (in use by Open Evermore when `sprite_blocks_16`/`_8` grow past vanilla: `$CE00+`) |
| `$EE00–FFFD` | 4.5 KB | debugging, or spare (overflow for Open Evermore grown `sprite_blocks_8` lookup if combined > 8 KB; never touch `$FFFE`) |

In an Open Evermore tree, place variables through its `wram` kind instead of picking a number, so clashes are found at build time.

### Checklist for a new user of this memory

1. Note the range in the table above, in the same commit.
2. Set the values up after boot, and again after loading a save.
3. Keep any extra work off while the hack is inactive, so vanilla recordings still match.
4. Replay 01 in MesenCE and compare memory outside the block.

## Bank `$7F`: avoid

Recounted 2026-12-10 from the coverage log (recorded up to 2026-11-08). Untouched pieces of 256 bytes or more:

| Range | Size | Range | Size |
|---|---|---|---|
| `$7F:8200–8339` | 314 | `$7F:DA8C–DC1D` | 402 |
| `$7F:865B–880F` | 437 | `$7F:DEEA–E44B` | 1,378 |
| `$7F:89A8–8CC1` | 794 | `$7F:E6D4–E80D` | 314 |
| `$7F:8D6E–9018` | 683 | `$7F:E8A8–E9AB` | 260 |
| `$7F:C6C0–C7FF` | 320 | `$7F:EA2A–ED6D` | 836 |

They sit inside graphics and room buffers, so a bigger room may fill them. In October the first block still counted
5,444 bytes in one piece; two more weeks of recorded play broke it up. The same happened to the gaps at `$7E:8000–A897`.

## Evidence and its limits

1. **Recorded play only.** `wram.flags` holds only what was played while recording. Rooms,
   bosses, alchemy effects, menus or endings that nobody played are missing. Bank `$91`'s
   effect handlers, for example, were never recorded (`cdl-recorder` skill). A large gap is more
   convincing than a small one, but neither is proof.
2. **Static check (partial).** No executed long-addressed instruction (`op $7E/$7F:xxxx`,
   opcodes `$0F`, `$1F` … `$FF`, at an `EXT_OPCODE_HEAD` byte of `rom.ext`) targets any block above. The check
   cannot see absolute addressing with DB = `$7E`/`$7F`, indexed or indirect accesses, DMA
   destinations, or code that was never recorded.
3. **Dynamic structures.** Some WRAM is a pool or buffer whose fill level depends on the
   content (OBJ tile cache, decompression scratch). This is what shrank the bank `$7F` gaps. The 20 KB block could in
   theory be the unreached top of such a buffer; no test points that way.

## Confirming a range

For a range not marked "tested" above, before a hack relies on it:

1. In a test build, fill the range with a guard pattern at boot, after the DMA zeroing.
2. Run the stored vanilla playbacks against it (`sample-playbacks` skill). Compare the guard
   bytes after each run, and diff WRAM outside the range against a vanilla run. Any change in
   the guard means the game uses that range. Any change outside it means our writes leaked.
3. Search unrecorded code too: absolute stores while DB = `$7E`/`$7F`, and DMA writes to
   `$2180` with `$2181–$2183` in the range.

Once a range has passed, note the recordings used as evidence in its knowledge entry (`knowledge/wram/`) and update this
page. Traps of the method: [2p/free-memory-test.md](2p/free-memory-test.md#repeating-it).

## Reproducing the numbers

Read `wram.flags` (128 KB, one byte per WRAM byte, bits in
`src/core/emulator/core/snes9x2005-wasm/source/cdl.h`, `WF_*`). Collect the runs of `$00`
bytes, then group them by length and bank. The CDL library lives in VS Code's global storage
under `rbin.everscript/cdl-library/<ROM SHA-1>/` (`cdl-recorder` skill).
