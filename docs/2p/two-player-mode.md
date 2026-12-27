# The two-player mode of the Party tab's ROM

Built in v0.554.0. The [Party tab](../../src/games/evermore/party-tab/README.md) writes it into the ROM when the setup has two
or more players. Code: `src/games/evermore/party-tab/model/two-players.asm` (what runs) and `two-players.ts` (rules, layouts,
hooks). Derived from the US ROM alone; nothing comes from another patch. Addresses are US.

## Why it works this way

Secret of Evermore is a one-player game with a partner the computer plays. Three things in it assume one player, and
the mode changes only those:

1. **Buttons.** The game reads pad 1, and only pad 1, in some sixty places. Changing all of them would be a lot of
   changes, each a chance to break something. So none of them changes: the two words they read (`$7E:0EC6` held,
   `$7E:0104` newly pressed) hold the pad of **whoever acts right now**. Who that is, is `CTX` (`$7E:AE08`):

   | While | Who acts (`CTX`) |
   |---|---|
   | A character is moved | Its player |
   | A ring menu is open | Who pressed the ring button |
   | A script runs or waits (a text, a chest, a scene) | Who started it, kept per script slot |
   | Anything else | Nobody: both pads merged |

   On each change, what the game used up of the old pad is noted in that player's own words, so a press counts once.
2. **The leader.** The game plays one character (the leader, which the camera follows) and gives the other to the
   companion AI. Many places ask "is this the leader?": who gets the pad, who charges without a limit, who sets off
   doors, who "the active character" in a script is. Each of these questions now asks about the player instead.
3. **One thing at a time.** One player can start only one talk, sign or chest at a time, so the game's scripts share
   words to pass values on, and its script allocator has no limit. Two players could start two at once, so a second
   one waits.

Everything the mode adds goes into ROM and WRAM the game leaves empty, and it reaches the game's code through
hooks: a few bytes at a place the game already runs, replaced by a call to the new code. Each hook exists for one of
the three reasons above ([Hooks](#hooks)).

## How it plays

| Who | Input | Effect |
|---|---|---|
| Both | Power-on, a new or a loaded game | Player 1 plays the Boy and player 2 the Dog, from the first field frame on (the setup may swap them: `FIRST_IS_DOG`) |
| Player 2 | Select (both rule sets) | Hands the Dog to the AI and takes it back: a press toggles, so the AI's own leash takes over as in the game |
| Player 1 | Select (both rule sets) | Hands the Boy to the AI and takes him back, at any time, whatever player 2 does, when Select is the only button down (the game's matcher rule, below); the camera goes to player 2 meanwhile if player 2 plays. Neither Select looks at the other player (v0.579.0). Nor at the other character (owner, 2026-12-21, v0.591.0): Select toggles the own character whenever it is controllable (not left out, no script holding it), as the AI leash needs it most of the time; when player 2's cannot take the lead (left out, as on the Blimp start's shore, or held by a scene) the Boy goes to the AI keeping the lead and the game's AI walks him, as when both are the AI's. Only player 1's Select takes him back: a scene that leaves the Dog out no longer hands him back to player 1 (before v0.591.0 it did). Under the AI he sets off no step-on area and stops charging at 100 %, leading or not Player 1 only ever takes back the Boy, never the Dog: with player 2 out, pad 1 steers whoever has the camera, so both hand-overs bring the camera to player 1's character first (`p1_leads`) and a scene holding it refuses them (v0.580.1: player 1's Select, player 2's, player 1's again used to give player 1 the Dog) |
| Either | Start | *Default*: takes the camera ([Start takes the camera](#start-takes-the-camera)). *Vanilla*: nothing on the field, as in the game; the build menu's *Start button: Alchemy selection* opens the alchemists' selection for the presser (play-start README, "Start button") |
| Either | The other buttons | As in the game, for the own character |

The tab's rule set is a one-click reset preset + status indicator (no option is ever locked): **Vanilla** resets to minimal two-player code (player 1 the Boy, player 2 the Dog from the start; Select toggles the own character and the AI (only with no other button down, as the game's), nobody switches characters, Start does nothing, X opens the partner's menu and the partner steers it, since v0.579.0: "Partner steers"), **Default** is how we recommend to play: Vanilla's rules plus comfort, today the camera between both and Start to take it; it resets the rules and keeps who plays (roles, bodies, colours, what two boys have apart), so any party can be Default, and **Custom** is any setup of your own: an edit under Vanilla or Default lands there (and an edit that undoes it goes back), and picked by hand it stays until Vanilla or Default is picked, changing nothing. While the AI has player 2's character the game plays as with one player, except that Select switches nobody (decided 2026-12-17, v0.578.0: "no changing allowed").

### Only the code a setup uses

`two-players.asm` has a core it cannot work without (both pads read, `CTX`, player 2 joins, each player drives the own character,
one talk or check at a time), switches every build has, and parts only some setups have, all as Asar `if !NAME` blocks.
`two-players.ts` (`SWITCHES`, `partsOf`) keeps the switches and the parts a setup needs; the rest, and the tables only it reads,
never reach the ROM or its Asar export. The export keeps each kept block as a switch at the top of the patch (`!CHARGE = 1`), so
a reader can turn it off: each off still assembles, what is left still plays, and a switch another needs asserts it.
Vanilla gets the core, the five switches, the partner button (v0.579.0) and the camera on the Boy (v0.581.0): 24 hooks, one table (`!AI_BUTTON_P1 = PAD_SELECT`). Both AI buttons are
core, no switch (v0.577.0): player 2's toggles the Dog and the AI, player 1's the Boy and the AI, each independent of the other player and of a held direction (v0.579.0)
(the aggressive-leash glitch needs it); a pad without one gets Select. Since v0.578.0 player 2 is in from the first field
frame (`Two.p2_ai` 0, the session start's value) and the game's matcher, whose one entry is Select's character switch,
runs only for a room's own Select script. Saved setups whose Select
took the camera get the toggle (`SETUP_VERSION` 3). v0.576.0 removed the join button with its swap
(`SWAP`), hold to leave (`LEAVE`, `!LEAVE_FRAMES`) and walk-on by it: the owner never asked for them, and a tap of
Select already does what they did. Setups saved before then lose the button (`readSetup`, `SETUP_VERSION`). No sound:
the chime on join, swap and leave was dropped (v0.575.0).

| Switch (every build) | 0 leaves |
|---|---|
| `CHARGE` (player 2 charges past 100 %; `$8F:CC77`) | Player 2's character stops at 100 %, as the AI partner does |
| `OWN_RINGS` (a ring menu answers its opener; `$8E:A091`) | Both pads steer an open menu |
| `OWN_SCRIPTS` (a script answers its starter; *active* is player 1's character, see [Who is active](#who-is-active); `$8C:D011`, `$8C:D01B`, `$8C:E5A5`, `$8C:EF34`, `$8C:EF3E`, `$8C:EF5E`) | Both pads answer a text; *active* is the leader |
| `ONE_AT_A_TIME` (a check or talk waits while the partner's script holds the partner; `$8F:AC84`, `$8F:AC5D`) | Both start at once, as in the game (the two hooks stay for `OWN_SCRIPTS`: they note who pressed B) |
| `P2_STEP_ON` (player 2 opens doors and step-on areas; `$8F:B06D`, `$8C:D05C`, `$8F:AD10`; needs `OWN_SCRIPTS`) | Only the leader, as in the game |
| `EDGE_WALK` (nobody stuck at a room's edge; `$8F:AF9C`) | Whoever an entrance puts too near the edge stands there until the AI or a scene moves him |

`$90:8E90` (the room start) goes in with `OWN_SCRIPTS` or `P2_STEP_ON`.

| Part | Kept when | Adds |
|---|---|---|
| `RINGS` | The ring rules differ from the game's, or `PARTNER` | `RING_RULE`: requests go to the ring it names (without it the game's own requests stand) |
| `LAYOUT` | A pad's buttons differ from the game's | `LAYOUT`, `LAYOUT_CHANGED`; the translation around the control code |
| `LEASH` | Off the screen: walk back | The on-screen test |
| `CAMERA` | A button takes the camera (*Start takes the camera*, on in Default; needs `CAMERA_BOY`) | `CAMERA_BUTTON`, `Two.camera_two`; `camera_buttons`, `camera_owner` |
| `CAMERA_BOY` | *Camera follows*: Player 1 or Both of you, or a button takes the camera | Player 1's character leads again whenever both play; the hook `$90:9EB5` |
| `CAMERA_BETWEEN` | *Camera follows*: Both of you (needs `CAMERA_BOY`) | `camera_both` in that hook |
| `AI` | A button hands the own character to the AI | `AI_BUTTON`, `AI1` |
| `PARTNER` | The partner's ring button is not *You steer* | `PARTNER_RING`; the hooks `$8E:AE59`, `$8E:AE79` |
| `LOOT` (needs `OWN_SCRIPTS`) | Somebody else than the Boy loots | `LOOT_RULE`; the hooks `$8C:DB1B`, `$8C:DAC5` |
| `LOOTER_BENDS_DOWN` | With `LOOT`: the Dog's place looks like the Boy | The hook `$8C:EF20` |
| `FIRST_IS_DOG` | Player 1 plays the Dog | Player 2 joins as the Boy |

*You steer* needs no code: X then does what the game does, so the two ring hooks stay out.

### The rules

| Rule | Boy or Dog (default, as in the game) | Player 1 or 2 | Everyone |
|---|---|---|---|
| **Loot** | Whoever plays the Boy | Player 1, as either character | Both |
| **Ring menus** (Y) | The menu of the character you play | Player 1 has the Boy's, player 2 the Dog's, as either character | Both have the Boy's |

**The partner's ring button (X)** has its own choice. It holds in the field and inside an open menu, where X changes to the other
character's. While the AI plays either character, X opens the partner's menu and who pressed it steers, as in the game.

| Choice | X opens | Who steers |
|---|---|---|
| **Partner steers** (default) | The partner's menu | The partner: the menu is handed over |
| **You steer** | The partner's menu | Who pressed X |
| **Only the Boy's** (the default of v0.556.1) | The Boy's menu, for who has no Boy's menu of their own | Who pressed X |
| **Nothing** | Nothing | |

**A menu belongs to its character.** What it shows and what a pick does goes by the character whose menu is open, not by who opened or
steers it: his weapon under the cursor, his bag, formulas and armour, his pages; he uses the item and casts the formula. Two boys each have
a menu of their own (`Two.ring_of`), so *Y opens* does nothing for them: each opens his own boy's. Played, `party/menus-content`:

| Opened by | Boy and Dog, or a creature | Two boys | Two boys before (fixed 2026-12-23) |
|---|---|---|---|
| Player 1's Y / player 2's Y | Boy's / Dog's | First boy's / second's | The same; under *By player* player 2 got the Dog's |
| Player 1's X, *Partner picks* / *You pick* | Dog's, player 2 / player 1 steers | Second boy's, player 2 / player 1 steers | *You pick*: the Dog's menu |
| Player 2's X, *Partner picks* / *You pick* | Boy's, player 1 / player 2 steers | First boy's, player 1 / player 2 steers | *You pick*: the Dog's menu |
| X, the AI plays the partner | The partner's, who pressed steers | The same | Player 1: the Dog's menu. Player 2, first boy with the AI: only player 1's pad steered (a Boy and Dog too) |
| X inside an open menu | Changes to the other one | Changes to the other boy's | Nothing (*Partner picks*), the Dog's (*You pick*) |
| A petal from the second boy's menu | | He uses it, on himself first | The first boy used it, on himself |

A shop's ring lists the shop's stock or what the party owns, whoever asks (read from its builders, `$8E:9BC1`-`$8E:9CA1`); it runs in its
script's turn and has the starter's things. It compares nothing with what he wears: name, how many he has, the price. Played with each boy
at an armour and a consumables counter (`party/menus-shops`): his purse pays, his bag fills, the other's things stay; a piece of armour
goes to the party's stock and nobody puts it on.

Also played: player 1 on the Dog or a creature, every way in (`party/menus-dog-first`); armour and Call Beads picked in a boy's menu by the
other player, or while the AI plays him (`party/menus-picks`). The bead is the menu's boy's and he is the caster. A healing call's cursor starts
on the second character's place whoever calls, as in vanilla (there on the Dog, when the Boy calls).

**Who starts it, steers it.** A menu, text or scene answers only to the player who opened it or set it off. Only X with *Partner
steers* hands over. A room's enter script is nobody's: both pads answer.

### The camera

The game's camera follows the leader (`LEADER`), and the game's AI plays only the other character: when player 1 hands the Boy to the AI while player 2 plays, the Dog has to lead, forced. With *Camera: Boy* the camera stays on the Boy all the same (v0.581.0, owner: "it should stay with the boy"): one hook where the field camera reads its character's place (`camera_target`) gives it player 1's character while the AI has it and player 2 plays; enemies and doors still go by the leader. The hook replaces only the read of the leader's place (`$90:9EB5`, `lda +$1A,x : ldy +$1C,x`). Room entry centres on the leader (`$90:94C0` is not hooked): measured through Act 2's door with the Boy handed over, both arrive on one spot and the view does not pan. Player 2 may walk off the screen until the AI catches up. The *Camera* setting (v0.580.0, `camera` in the setup, part `CAMERA_BOY`) says what happens otherwise: `boy` (the default, the game's) puts the camera back on player 1's character on any field frame where both play (after a load or a scene that left the Dog leading; a scene holding a character refuses the swap); `auto` leaves it where a scene, a load or a hand-over put it. With a button that takes the camera (`CAMERA`) `auto` is as `boy`. Checked in `party/control` (Dog forced to lead, Boy again within 10 frames).

**Between both** (*Camera follows: Both of you*, `camera: 'both'`, part `CAMERA_BETWEEN`, on in Default). The same hook, no new one and no
memory. The game's own filter (`camera_deadzone_window_filter`) moves the camera just enough to keep one place inside the room's
window (72 px from the sides, 104 from the top, 56 from the bottom in most rooms; scripts change it). It is run for player 2's character,
then for player 1's: near each other both are inside, and the camera rests as in the game. What the second run takes back is what does
not fit; player 1's gives half of it, so both are equally far out and the camera is in the middle, but no more than `CAMERA_REACH`
(32 px): player 1's stays 40 px from the sides and above the HUD, player 2's may leave the screen.

- Speed, room edges, a scene's fixed place (`$242B`) and room entry stay the game's: `$90:9F21` moves the camera at most `$242F` / 16 px a
  frame, 8 in most rooms, which is also how vanilla's Select pans. We smooth nothing ourselves.
- The game's camera (the leader's) stays when the AI plays either one, a scene left player 2's out or gave it the lead, player 2's has no HP, or a scene
  holds both (`CHAR_SCRIPTED`). With player 1's handed to the AI it stays on the Boy, as under *Player 1* (owner, 2026-12-22).
- *Walk back when off screen* goes with it: only player 2's can leave the screen, later than with *Player 1* (about 180 to 210 px apart, not 72 to 184).
- What follows the camera follows this one: enemies wake, sleep and spawn by the screen, spells take targets on it
  ([off-screen-behaviour.md](../entities/off-screen-behaviour.md)). It is at most 32 px from where the game would have it, so little changes; not measured.
  An open ring still pulls its owner into the window.

Checked in `party/camera` (Boy and Dog, two boys: middle, far apart four ways, hand-overs, a room's corner, a door frame by frame as under *Player 1*,
the raptors' scene, never faster than vanilla's Select) and once in MesenCE (apart, far, handed over: the same screen places). Held, left
out and dead were set by hand. Not played: rides, bosses, rooms whose scripts change the window.

#### Start takes the camera

Owner, 2026-12-25 (v0.613.0), on in Default, off in Vanilla (*Start takes the camera*, the `camera` action on Start; any button may have it). Player 1 has
the camera first, again after each new or loaded game. Start gives it to the presser's character, and it stays there until the other player's Start.

- **Select changes nothing about it**: the camera stays on that character also while the AI plays it, or both, and its player can take it then too.
  Before, the camera left the Boy when both were the AI's.
- **No control, no camera**: a press while a script holds the character does nothing. While a text is open the button is not read.
- **The other player talks**: the camera comes at once; the lead follows when the talk lets go (`camera_target`).
- **Out, so the other one has it meanwhile**: a character a scene left out (`PARTY_UNAVAILABLE`), and player 2's without HP. It comes back by itself.
- With *Both of you* the camera still stays between the two; who took it is the one who stays in view when they are too far apart.
- Who took it leads while both play (`leads_again`): the game's palette flash shows the change, the old leader's charge ends as with the game's Select, enemies prefer that character, a room opens on it. Scripts' *active* is
  untouched (`field_lead` ends a door's `Two.scene_lead`). A scene that puts somebody in control has its way until it lets go of both, also when the AI plays one.
- A scene that holds both keeps the camera on whoever has it; what it shows elsewhere can run off the screen, as when the Dog leads in vanilla.
- The press is not used up (`camera_buttons`): the title screen runs the same field tick, and a used-up Start stopped it from opening its menu (`party/own-save`).
- The build menu's *Alchemy selection* on Start wins: that ROM's Start does not take the camera (`withoutAction`, `rom.ts`).

Checked in `party/camera-start` (Boy and Dog with both camera modes, two boys: every hand-over without the view moving for a frame, held, left out, no HP, a door,
the raptors' scene). Left out, held and no HP were set by hand. Not played: rides, bosses, the pyramid with player 2 on the camera.

**A character a scene left out never has the camera** (v0.582.0, owner: "camera can never be with an inactive player"). Ivor's Dog maze and the pyramid set `PARTY_UNAVAILABLE` (`$2261`: bit 0 the Dog, bit 1 the Boy, the bits the HUD drops a box on). Every leader change goes through `make_leader`, which now refuses an away character, so *Camera: Boy*, the AI buttons and the camera button cannot pick one; `camera_target` falls back to the leader when player 1's is away; and on each field frame `leader_present` hands the camera to the other character when the leader is away (unless a scene holds one). An AI button whose own character is away does nothing (in the pyramid it brings that character's floor), and an away character sets off no step-on box where it was left. All of this is off while nobody joined (one pad: the game's own rules). With only the Dog in, player 2 plays it and pad 1 has nothing to steer; with player 2's Dog handed to the AI, pad 1 steers it, as with one player. With only the Boy in, a Boy handed to the AI comes back to player 1 the moment he leads (`party_tick`). Checked in `party/control` by setting the bits by hand; the real scenes (the Ivor kitchen hole, the pyramid's split rooms) are not played yet.

### Who is active

Vanilla, as if the game had been made for two (owner, v0.583.0). For scripts nobody set off by walking or by B (enter scripts, scenes), who plays a character, or hands it to the AI, never changes
which one is *active* or has the camera:

| Who is in | *active* and the camera | *inactive* |
|---|---|---|
| The Boy and the Dog | The Boy (player 1's character) | The Dog |
| Only the Boy | The Boy | |
| Only the Dog (a scene left the Boy out, `BOY_UNAVAILABLE`) | The Dog | |
| Nobody plays (both handed to the AI) | As above: a script always needs an *active* | |

A third, since v0.596.0, glitch kept in v0.597.0 (owner: a Boy's talk and a Dog's talk must give different dialogues): a script B starts (a person, a sign,
a pot) means the character that pressed B, kept in its slot (`SLOT_CTX+2`, stamped by `note_talker` at `$8F:AC84` / `$8F:AC5D`, `Field.talker` `$AE4E`),
so the Boy's and the Dog's talks differ. The game's glitch stays: B, then Select alone on the very next frame hands the presser to the AI
(player 1's: `Field.ai1`; player 2's leaves `Two.p2` 0) and the script, asking after, means the other character, as `loot_actor` does for loot. A scene's
opcode `$98` drops the stamp. A script that a stamped one calls or starts gets its stamp (`slot_new`; once player 2 handed the character over, `Two.ctx` 0, also its player): most talks hold the player
by a script of its own ($92:A040), which used to mean the Boy, so player 2's Dog walked off while its text was open. Alone (nobody joined) the game's own rule holds: the leader. The loot scripts keep their own rule below.

**Walked in** (owner, v0.612.3: script owner = *active*): a step-on box's script means the character that walked in, player 1's Boy or player 2's
Dog, as in vanilla, where only the leader can walk in. Before, it was always the Boy, so the Dog could not leap the broken bridge
in `$07` (`$96:BB10`), and in a Metroplex duct (`$48`, `$9A:EB98`) he opened the doors above him (`party/play-dog-ways`). The slot is marked `WALKED_IN`; scripts it calls get the mark too. What follows from it:

- **Boy-only areas ignore player 2**, as they ignore the Dog in vanilla: scenes in `$29`, `$2D`, `$54` and the ship's `$30` wait for player 1.
- **The skeleton boat's man (`$1B`, `$96:E168`)** has his lines for the Dog when player 2 walks up, also a second boy, and takes no amulet: player 1 books
  the ride, both sail (`party/play-rides`).
- **The desert's sand (`$1B`)** has one script for both. If player 2 steps in first, the Boy takes damage but never sinks (330 s; 201 s when he is
  first), until both have left and he steps in first.
- **A second boy counts as the Dog there**, also in Boy-only areas; so he leaps the bridge, with the Dog's leap. His talks still count as a Boy's.
- The camera stays where it was: a scene player 2 sets off can run off screen.

In a room with its own script on Select (the pyramid) a script means who started it, since the two go apart there.

Two exceptions keep the game's own scenes and rules whole. A character a scene puts in control (opcode `$98`,
`Two.scene_lead`) is *active* while it leads, so the scene's closing `player_control(inactive())` gives control back. And the
loot scripts (`$92:A44C`–`A4E0`: sniff spots, gourds, chests) ask who opened them, so the game's own "is it the Boy?" decides
who may loot: player 2's Dog sniffs and cannot open a gourd, as the Dog in vanilla. With only the Dog in and player 2 handing it to
the AI, nobody plays: it keeps the camera and stands, pad 1 steers nothing, and player 2's AI button takes it back. Custom setups
can put the camera on another button (`CAMERA`).

### Doors and step-on areas

Both players open doors and set off what they walk into, wherever the camera is; the script answers that player's pad, and
its *active* is who walked in ([Who is active](#who-is-active)). A character the AI plays sets off nothing
while the other is played. With both characters the AI's, the game's own test runs: the leader sets them off, as in the game.

- Nobody is thrown back through a door: whoever does not have the camera and is put into an area by a script (more than 32 px in
  one frame) or joins while standing in it, sets it off only after leaving it once.
- While the partner's script holds the partner, an area waits and starts when that script is done.
- The one script that waits until its area is left (the desert's wind) goes on until both have left.

### At the edge of a room

A step must end inside the box `$0F48`-`$0F4E`: 14 px from the room's left and right edge, 7 px from its top and bottom. An entrance puts the follower
16 px behind whoever walked in. At the pyramid (`$06`, from `$05`) that is x = 1272 in a room 1280 wide: outside the box (its last x is 1265), so every step was
refused, inwards too, and that player stood there. The game has it as well; it goes unnoticed because the AI, once its leader is some way off, follows a trail
(`+$10` bit `$0800`), and then the movement probe (`$8F:AF48`) tests nothing: no edge, no wall, no pit.

Owner, 2026-12-26: a player must be able to walk there too, but not out of the room. `walk_from_edge` asks a refused step of the two characters once
more as if at the box's edge, unless it leads further out than they stand. So they walk along the edge and in; walls still count. With one
player nothing changes. Checked in `party/play-edge`: the pyramid by either player, all four sides, vanilla for comparison.


### Handing the Dog to the AI

Player 2's Select hands the character to the AI the way the game's own Select does: the AI's waypoint starts where the
character stands (`companion_waypoint_anchor_init`, as `$8C:F1A7` does), and nothing else is touched. Walking on after a
walk and a Select is then the game's own AI, no code of ours: the Dog's AI has an idle walk straight on (state `$0D` in
`+$78`), which goes on only if it happened to be in that state. v0.576 set that state by code (`WALK_ON`); v0.577.0
removed it (owner: no special code). Measured, Act 2's start, walk right then Select: the Dog moves +19 +36 +32 +13
−4 −21 px over the next 90 frames in 1P (player switching to the Boy), +20 +39 +37 +17 0 −19 in 2P (player 2 leaving). In 1P the
game's matcher reads Select alone (pressed while a direction is still held it switches nothing); v0.577.1 copied that, and
v0.579.0 first dropped it, then (same day) restored it: the owner's rule is that Select works only with no other button down, as
in the game. The game's matcher fires whenever the pad *becomes* exactly Select, so Select pressed on a held direction counts the moment the direction is let go, and a quick tap of a direction then Select works: v0.580.0 copies that (a press made with another button down stays noted, as `unused` keeps it while held, and acts when the others are let go); v0.579.1 used the press up at once, so the player had to let go and press again about half a second later. Player 1's Select "has to be pressed 1 to 4 times" (owner, 2026-12-18) is not reproduced headless (v0.581.0, acts 1-4, random walks and attacks of both pads, taps of 1-8 frames): every tap made with no other pad 1 button down acted, and every miss had `CHAR_SCRIPTED` set on a character (a door's or step-on area's script), where `make_leader` refuses and the press is used up. Since v0.591.0 only the own character's `CHAR_SCRIPTED` refuses player 1's press; the Dog's hands the Boy over leading on. The two ways left to lose a press are the game's rule itself: Select let go while a direction is still held (on the keyboard: Space tapped while an arrow is held), and a script holding a character. Re-checked 2026-12-18 on the owner's own Play ROM (exports/party.sfc) with the owner's pattern (walk, let go, Select, walk; gaps 0-6 frames, Select pressed 1-2 frames before the arrow is let go, taps of 3-8 frames): no miss outside an open text box, and pad 1 never steered the Boy while the AI had him. The game's matcher is the same rule ($8C:F121 matches when `$0EC6` equals `$2000`), so on a keyboard a Space tapped during an arrow's roll-over is lost in vanilla too; the owner keeps the rule ("if this is an emulator problem it is fine"). Walk-on measured: after the Dog's AI has run once (state `$0B` before, `$0D` after) the 2P Dog walks on like the 1P one;
on the first toggle after the start his state is still 0 (he never ran the AI), so he stands. Scenes (opcode `$98`) that give control to the Dog while player 2
has handed it to the AI are ignored: only player 2 plays the Dog.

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
- **Off screen** a player keeps control and walks on unseen, up to the room's walls; Start brings the camera over (Default). With the tab's
  *Off the screen: Walk back* (`leash`, off by default) the game's companion AI walks the character back into view instead.
- **The second boy** is the Boy's look in the Dog's record: the Dog's stats, strength and sniffing. Since v0.584.0 (`SECOND_BOY_WEAPON`) he holds
  the Boy's weapon: each field frame the animations of the weapon in hand (`boy_load_weapon`: stand to knockback, `+$32`-`+$40`,
  and dodge `+$48` of the stats record `$0A26`) are copied into the Dog's (`$0A70`) while the Dog's place shows one of the Boy's pictures (a real Dog keeps its own), and with `SECOND_BOY_COLORS` (both boys in their
  own body) the weapon's palette too (`+$09`, loaded into the Dog's sprite slot). Colours chosen for either boy (`SECOND_BOY_PAINT`, v0.615.1) stay that
  boy's: both wear the same eight palettes in bank `$90`, which has no room for more, so the second's colours 1-11 (per act, `SECOND_COLORS`) go over the
  work-RAM copy `load_sprite_palette` keeps of his slot (`$7E:6369`, hook `$90:CFB1`); 12-14 stay his weapon's. What read his palette from the ROM again
  reads that copy: the low-HP flash (`$8F:9667`, `$8F:96CF`), a status effect's tint and its end (`$90:CA38`, `$90:C9CD`). A dark room's palette wins, as
  for the Boy. Checked in `party/own-colors` (the end of a status effect on the interpreter; the flash not played, its bytes only). Before, he
  swung record 58's sword in the Boy's unarmed colours whatever the Boy held. A formula is cast by the boy whose player steers the
  ring (below). He still shares the Boy's bag, weapon and formulas ([two-boys.md](two-boys.md) steps B–E are not built; the split
  is designed there).
  Since v0.601.0 (`weapon_power`, hook `$8F:C03E`) his strikes hit with the weapon he holds. Every attack takes its power from
  the attacker's stats record (`+$19`, the attack) in `scale_damage_by_stamina`. The Boy's attack holds his weapon's power
  (`character_defense_and_buff_rebuild` adds `WeaponRecord.attack`, plus a quarter for school 0: the bone and the swords). The Dog's holds none
  (`companion_stats_scaling_and_form_rebuild`). So for the Dog's character, while it shows the second boy, the hook adds the power of
  his weapon (his own with `OWN_WEAPON`, else the first boy's) the same way. Nothing is stored. Unarmed he strikes as the Dog; with the Bazooka itself
  as the Boy does (`BAZOOKA_STRIKE`). His charge stays the Dog's (`DOG_ATTACK_LEVEL`). Checked on the interpreter on live WRAM (`party/own-weapon`).
- **Loot for everyone with a real Dog**: the Dog is held while the text shows, but has no bending animation.
- **Enemies prefer the camera's character**, as in the game.
- **Players 3 and 4** are left out.

#### Script slots: the dropped reserve

Until v0.574 a check or talk also waited while 5 or fewer of the game's 20 script slots were free (`!SLOTS_SPARE = 5`,
counted in `partner_acts`). The owner had not asked for it, so v0.575.0 dropped it. Why it was there, should it come back:
the allocator (`$8C:CF18`) takes the first free slot and never checks that one is left; past the 20th it writes beyond the
slot table ([why-soe102-crashes.md](why-soe102-crashes.md), the vanilla row of its test). One player starts scripts one at
a time; two players can start a check, a talk and a door in the same frames as the room's own scripts, so the 20 fill
faster. Keeping a few spare made a crowded room refuse the B press instead of risking that write. Bringing it back: count
the slots whose `ScriptSlot.state` is not 0 in `partner_acts` and set carry when too few are left (git history of
`two-players.asm` before v0.575.0).

v0.606.0 had a limit (`SLOT_LIMIT`); v0.606.1 took it out: the overflow is the game's own glitch
([cheats.md](../cheats.md#the-21st-script-lands-on-the-alchemy-levels)), and we do not fix the game (owner).

## Hooks

Grouped by what they are for, as in `two-players.ts` (`HOOK_GROUPS`) and the Asar export, which tells each hook's
reason, when it runs, what the game did there and what happens now. Each switch has a group of its own, so in the
export one `if !NAME` stands around all the hooks it takes (`!P2_STEP_ON`: three); the core groups have none. Parts in brackets are in only when the setup needs them
([above](#only-the-code-a-setup-uses)).

**Each player's buttons reach the game.** The pads come in at two places in the NMI, and the game decides who acts at
two more.

| Address | When the game runs it | The game | Now |
|---|---|---|---|
| `$80:847A` | Every frame, in the NMI, before the pad update | Updates `$0EC6` / `$0104` from pad 1 | Alone: the same. Both in: notes what the game used up for who acted, puts player 1's words back, and the game updates them itself; skipped (carry) while our code changes them |
| `$80:84A0` | Every frame, in the NMI, the store | Stores pad 1's words | Also reads pad 2 into its own words; both in: keeps player 1's, then fills the game's words for `CTX` |
| `$8E:E426` | Every field frame (joypad matcher: Select) | Select switches characters | Player 2 comes in on the first field frame unless player 2 gave the Dog to the AI; each Select hands the own character to the AI and back. A room's own Select script (the pyramid) runs from our code while one is on another floor; the matcher only before anyone joined (or with no character steered), so nobody switches |
| `$8E:A091` (entry of the routine both ring openers call, `$8E:E520` and `$8E:E53F`) | A ring menu opens (`$05A7`) | Pad 1 steers it | Who asked for it steers it; then nobody acts |

**Both characters are played.** Each question "is this the leader?" becomes "does a player move this one?".

| Address | When | The game | Now |
|---|---|---|---|
| `$8F:D05E`, `$8F:D0A8` | Every frame, the Boy's and the Dog's behaviour | The leader gets the pad, the other the AI | A joined player gets the own pad |
| `$8F:CC77` | A character charges its attack | Only the leader charges past 100 % | Every character a player moves does |

**One talk or check at a time.** Two scripts at once would share the words they pass on. Script slots are not counted
any more ([Script slots](#script-slots-the-dropped-reserve)).

| Address | When | The game | Now |
|---|---|---|---|
| `$8F:AC84` (entry; its callers are B in the control code, `$8F:CE49` and `$8F:CF7B`) | A played character presses B | Starts its script | Waits while the partner's script holds the partner or a text waits |
| `$8F:AC5D` | The talk code starts a character's script (`$8C:CE4D`) | Starts it | The same wait |

**Doors and step-on areas work for both.** Either player may walk into a door; the script then means that player's
character, wherever the camera is.

| Address | When | The game | Now |
|---|---|---|---|
| `$8F:AF9C` (`walk_from_edge`, `EDGE_WALK`) | A step of a character or enemy, tested against edge and walls | Refuses a step that ends outside the box | For the two characters such a step is tested once more as if at the box's edge, unless it leads further out |
| `$8F:B06D` | Every frame: the step-on area search | Asks for the leader | Asks for both, each with its own `$2429`; the script belongs to that player |
| `$8C:DB9C` (`room_leader`, `P2_STEP_ON`) | The script command that loads a room | The leader, who opened the door, comes out first and is `active` in the enter script | The same: when player 2 opened it, player 2's character leads into the room; player 1's leads again once no script holds the two (with *Who had it*: from player 1's next door on). A second boy counts as a boy in that room's scripts |
| `$8F:AD10` | The search has found a box (X = its script) | Starts it unless latched | The same, except while the patch asks where a character stands: then it notes the box and leaves the search (`rtl` past its own return) |
| `$8C:D05C` | A script waits until `$2429` changes (the desert's wind) | Until the leader left | Until neither is in there |
| `$90:8E90` (entry of the per-room reset; callers `$8E:E4F7`, `$8C:DB9C`, `$8E:9898`) | A room starts (entered, loaded by a script, or drawn again after a full-screen ring menu) | Resets the room's state | Also: nobody acts; who lands in an area waits until leaving it once |
| `$80:8CC9` (entry of the session start; calls at `$80:8C74`, `$80:B3A0`) | A new or a loaded game starts | Sets the session up | Player 2 is let go first and the game's words are player 1's pad again; player 2 comes back on the first field frame |

**A script remembers who started it.** Its buttons stay its player's while the other walks on.

| Address | When | The game | Now |
|---|---|---|---|
| `$8C:CF44` | The allocator marks slot X as running | Marks it | Notes who started it |
| `$8C:D011`, `$8C:D01B` | The scheduler: before and after one script's turn | Every script reads pad 1 | The pads are switched around the turn |

**Scripts ask about the right character.** "The active character" was the leader; now it follows [Who is active](#who-is-active).

| Address | When | The game | Now |
|---|---|---|---|
| `$8C:E5A5` | Opcode `$98` gives control to a character | The leader changes | The camera moves; the script goes on as nobody's |
| `$8C:EF34`, `$8C:EF3E`, `$8C:EF5E` | Script operands *active*, *inactive*, *camera on the Dog* | Answer by the leader | Answer by [Who is active](#who-is-active) (`script_active`) |

**The partner's ring button inside an open menu** (`PARTNER`). X changes to the other character's menu, as the rule allows.

| Address | When | The game | Now |
|---|---|---|---|
| `$8E:AE59` | Every frame in an open ring: X? | Changes when the partner has a menu | While both play, as `PARTNER_RING` says for who acts |
| `$8E:AE79` | X changed the menu; the press is used up | The same pad steers on | With *Partner steers*, the pad is handed over too |

**Someone else than the Boy loots** (`LOOT`, `LOOTER_BENDS_DOWN`). The three loot scripts are the only places that ask.

| Address | When | The game | Now |
|---|---|---|---|
| `$8C:DB1B`, `$8C:DAC5` | A loot script freezes and unfreezes the Boy | Holds the Boy | Holds whoever opened it (`loot_opener`), whatever Select does meanwhile |
| `$8C:EF20` | Script operand *boy*, in the loot script | The Boy | Whoever opened it, when that one looks like the Boy (`LOOTER_BENDS_DOWN`) |

**The second boy's menu is his own** (`SECOND_BOY_RING`). The game has two menus, each with its own request bit in `$05A9`: 2 the Boy's, 4 the
Dog's. With two boys the Dog's request opens the second boy's: at `$8E:A091` `ring_open` notes whose menu it is (`Two.ring_of`), makes
`RING_CALLER` the Boy and dp `$97` the Boy's flow (`$998C`), and puts the second boy's things in. `second_boy_menu` answers by `Two.ring_of`
while a menu is open, by the acting player otherwise (a script's shop). `Character.ring_place` (`+$90`, the ring a menu was left on) is kept per boy.

| Address | When | The game | Now |
|---|---|---|---|
| `$8E:AE61` | Every frame in an open menu: may X change it? | Asks whether the other one than `RING_CALLER` is free | The other one than `Two.ring_of` |
| `$8E:A341` | X changes the menu | To the Dog's flow or back, without filling the rings anew | Between two boys: the other's things in, the four builders of `$8E:A0BC` run again, the Boy's flow |
| `$8E:A0EA`, `$8E:A0F5` | A ring opens: `lda $7E001A,x`, `lda $7E001C,x` (X = `RING_CALLER`) | Around the Boy | Around the menu's boy, who is also `$143A`, the camera's second character |

**What his menu does, he does** (`SECOND_BOY_CASTS`). The routines behind the alchemy, items and Call Bead rings take the user, the caster and the
target cursor's start from `RING_CALLER` (`$8E:867F`-`$8E:8CF1`).

| Address | When | The game | Now |
|---|---|---|---|
| `$8E:A766`, `$8E:A861`, `$8E:AD38` | A formula, an item, a Call Bead is chosen, before the ring's `jsr (table,x)` | The Boy does it | `RING_CALLER` is the menu's boy |
| `$8E:A201` | Each ring of an open menu starts | Takes `RING_CALLER` | The Boy again first, when nothing was cast (`$8E:9DAE` lists armour or collars by it) |

A cast leaves through `ring_close`, which resets the stack; `RING_CALLER` stays the caster, as the game leaves it. Call Beads are hooked the same way, not played.

**Each boy's own alchemy ring, ingredients and consumables** (`OWN_ALCHEMY_RING`, `OWN_INGREDIENTS`, `OWN_CONSUMABLES`, the Party
tab's *Own* toggles). The game keeps one of each at fixed places: the nine ring slots `$0AD2` (`ALCHEMY_RING`, written only by the
alchemy menu $8D:B98F), the ingredients `$22FF` (22 bytes) and the consumables `$2315` (8 bytes, right after them). The second boy's
copies live in `Second` (`$7E:AE50`: `.ring` 9 bytes, `.in` `+$09`, `.set` `+$0B`, `.bag` `+$0D`, 30 bytes laid out as the game's).
One swap (`second_put`) moves all owned things at once; `Second.in` says whose are in the game's places. They hold the second boy's

- while his menu is open, whoever steers it (`ring_open`, `Two.ring_of`), which is where items are used and formulas paid
  for (`alchemy_deduct_ingredients_and_award_xp` runs inside the ring);
- during every turn of a script his player started that runs commands (`slot_runs`/`slot_done`, by who pressed B, `SLOT_CTX+2`, else by its player: `second_boy_acts`): chests, gourds, shops,
  an alchemist. What such a script gives, sells or takes is his.

Otherwise, and always while the save menu writes the slot (`save_first`), the places hold the first boy's, so the slot is the first boy's
and stays a vanilla save; his own go beside it (*Saving the second boy*, below). His first use after a new game gives him an empty ring and an empty bag (nothing is
duplicated; until v0.598 his first ring was a copy of the first boy's, so both had the same formulas). A formula sits on one boy's
ring only (owner, 2026-12-21): the alchemist's menu refuses one the other boy has on his (`alchemy_put`, below). Charms, trade goods, key items, story flags, the known formulas and the one copy of each weapon stay shared. Script turns of player 2's Dog (a real Dog) swap nothing. An alchemist's menu (opcode `$63`) runs inside its script's turn, so it
needs no hook of its own (v0.585.0 had one at `$8C:DF9C`, removed in v0.586.0). Fixed with it: `dog_looks_like_boy` answered "not the
boy" for his pictures in their second bank.

A shop is a ring too: opcode `$8A` calls `shop_mode_catalog_loader` ($8E:9FA8), which sets up and jumps into the ring routine at
`$8E:A0DE`, past the `ring_open` hook (`$8E:A091`), and returns to the opcode when the shop closes. So the whole shop runs inside its
script's turn: steered by the script's player (`OWN_SCRIPTS`) and, with two boys, with the starter's things in place.

| Address | When | The game | Now |
|---|---|---|---|
| `$8E:A091` (`ring_open`, `OWN_RINGS`) | A ring opens, and every way out of it (a cast too: `ring_close` unwinds to the stack saved in `$0B1F`, then `rtl` to the caller) | One ring and bag | The steering boy's in before the ring builds its items; what was there before (`Second.was_ring`) back after |
| `$8C:D011`, `$8C:D01B` (`slot_turn`, `slot_done`, `OWN_SCRIPTS`) | Every script's turn | One pad | The pads of the script's player during its turn; the first boy's things back after a turn that had the second boy's |
| `$8C:D09C` (`slot_runs`, any Own toggle) | A script's turn comes to its next command | One bag and purse | A script the second boy's player started has his. Its commands name nothing else of his (64,839 decoded instructions) |
| `$8C:DF9C`, `$8C:EFBD`, `$8C:F001` (`script_alchemist`, `script_shop`, `script_stock`, any Own toggle) | A script opens the alchemist's menu or a shop ring | One of everything | All his things are in until the turn ends |
| `$8C:E3CB` (`save_first`, any Own toggle) | A save point's script opens the slot picker (`jsl save_menu_slot_picker_loop`, opcode `$8C`), which writes the slot | One ring and bag saved | The first boy's in while it runs; then back to what was there |
| `$8D:D432` (`save_second`, any Own toggle) | The picker writes the slot (`jsl save_menu_sram_slot_checksum_and_validator`, its one call) | Only the slot | Then his `SecondSave` block, at once: the power may go off while the save screen is still up |
| `$91:9E1D` (`effect_level`, `OWN_FORMULA_LEVELS`) | A formula's effect script asks for the formula's level (op `$4A`; Heal, Cure, Revive and others have a part per level) | The one level | The level of the boy in the effect's `EFFECT_CASTER` |
| `$8D:B4DD` (`second_load`, any Own toggle) | The load path (`$8D:B492`) loads the chosen slot (`jsl save_slot_load`, its one call) | One ring, bag and weapon loaded | Then his block, if it belongs to that save, into `Second`; the session start keeps it (`Second.loaded`) |
| `$8D:BCAD` (`alchemy_put`, `OWN_ALCHEMY_RING`) | The alchemist's menu (`alchemy_menu_selection_loop`, opcode `$63`) puts a chosen formula on the ring: `jsl $91:CC90` (first empty slot from the last one down; carry set: full). B on a formula already on the ring takes it off (`$91:CCAB`) | Onto the one ring | Onto the starter's ring, unless it is on the other boy's (`Second.ring`): then carry set, as a full ring, and nothing changes |

The menu's B: `$8D:BC80` asks `$91:CCC3` (carry clear: the formula is on the ring, Y its slot), then removes it (`$91:CCAB`) or puts it on
(`$91:CC90`); only the putting-on is hooked. Measured (v0.599.0, party/own-ring, `alchemy_put` on the interpreter): a formula on the other
boy's ring is refused, another one goes on.

Measured (v0.585.0, party/own-ring; since v0.599.0 his first ring is empty): player 2's first ring is a copy of the first boy's; what changes in it stays his; player 1's ring is
untouched by it; after player 2's Heal cast the first boy's ring is back. Measured (v0.586.0, party/own-bag): player 2's first ring shows
an empty bag and keeps the first boy's in `Second.bag`; three petals put in it stay his after it closes; player 1's ring shows the
first boy's; player 2's Heal takes its ingredients from his bag only; a gourd player 2's boy opens (loot rule *Both*) fills his bag and
the first boy's stays, the first boy's back in place when the script ends; player 1's gourd fills the first boy's. The alchemists' selection itself was played with two boys
on 2026-12-21 through the build menu's Start button (party/own-ring, our snes9x core): player 2's opens on his empty ring, a
formula on the first boy's ring is refused, others go on his, player 1's pad does nothing meanwhile, and the first boy's
ring is back when it closes. Real alchemists (`party/own-formulas`): Horace teaches player 2's boy; Hard Ball's teacher (room `$35`) teaches in
a scene nobody started, so its selection is player 1's ring; then player 2 talks and equips it, player 1 is refused, and can once player 2 took it off.
MesenCE is still to do.

**What else each boy has of his own** (2026-12-22; each an *Own* toggle, all rows of the one table `second_rows` that `second_put` swaps when the owner changes):

| Switch | His own | What it hooks besides the swap |
|---|---|---|
| `OWN_FORMULA_LEVELS` | Formula progress, levels, ingredients used (`$2F52`, 162 bytes). The book of known formulas stays shared | Nothing: his cast runs with his things in |
| `OWN_LEVELS` | The weapon levels (`$0ADD`, 26 bytes); his charge goes by them | A kill (`second_kill` `$8F:97C0`, `first_kill` `$8F:973E`), the level-up (`first_level` `$8F:8262`), the charge limit (`level_charge` `$8F:CEE4`) |
| `OWN_ARMOUR` | Body armour, helmet, arm guard (`$0AC0`, 6 bytes) and his defence; a piece fits one boy | The defence sums (`first_armour` `$8F:84B4`, `second_armour` `$8F:8643`), putting on (`wear_piece` `$8E:9250`), the faces (`worn_face` `$8E:B48D`), selling (`sell_piece` `$8E:8FF2`) |
| `OWN_MONEY` | The purse (`$0AC6`, 12 bytes): his rings, shops and scripts | A kill's money (`kill_money` `$8F:869C`) |
| `KILLER_PAID` | A kill's money goes to the killer (default); without it both get it in full | `struck` (`$8F:C17F`) and `spell_hit` (`$91:9CF2`) note who struck last in the enemy's record, `+$72` |
| `SECOND_BOY_GAME_OVER` | The second boy's death is a game over (default); without it he gets up without HP, as the Dog | `second_boy_dies` (`$90:8546`) notes him in `$143C`, where the game notes only the Boy; the game's own scene follows |
| `SECOND_BOY_TALKS` | A script his player started takes him for a Boy, so teachers teach him, and its release frees the first boy too. Scenes that name the Dog's poses (asleep, falling, sitting) get the Boy's: the ones they give the Boy beside him, else he stands | `script_equal` (`$8C:EB3E`), `operand_on_dog`, `unfreeze_asker` (`$8C:DB15`); not in loot scripts. `second_boy_poses` (`$8C:E13C`), always |

A script another one starts or calls has the same starter (`slot_turn`). A scene nobody started uses the first boy's things: Hard Ball's
first lesson opens on player 1's ring. Played: `party/own-formulas`, `own-levels`, `own-armour`, `own-money`, `own-save`. Selling was run on the interpreter only.

**Each boy's own weapon** (`OWN_WEAPON`, the *Own* toggle *Weapon*, v0.599.0; owner, 2026-12-21: "the only weapon both boys can
equip is the bone - all other weapons are singleton (so there should be 2 portraits in the ring menu most of the time)"). The game keeps
one weapon in hand, `WEAPON` (`$0ABA`, 2·weapon); it stays the first boy's, and `Second.weapon` (`$7E:AE7F`) is the second boy's: 0 until
his player chooses, which means the Bone Crusher (weapon 2) once found. Neither boy can take the weapon the other holds; only the bone may
be in both hands. The weapons (`WEAPONS_OWNED`) stay shared; their levels are his with `OWN_LEVELS` (below). His look comes from his weapon's record (`weapon_entries`
`$C4:3874` → `WeaponRecord`: `.anims` `+8`-`+$14`, `.dodge` `+$16`, `.knockback` `+$18`, `.palette` `+4`), written into the Dog's stats
record by `second_boy_arms` each field frame, as `boy_load_weapon` writes the Boy's; with the first boy unarmed (`WEAPON` 0: Act 0, a place
that takes weapons away) he mirrors him as before. The Bazooka: see below. The reach the AI fights with follows his weapon (`%weapon_look` copies the record's range to `$0A83`). With one pad plugged in he is the AI's and keeps his own things all the same: X opens his menu, the weapon chosen there is in his hand, and his kills pay his purse (`own-one-pad.test.mts`). Only talks and shops then pay from the first boy's, who is the one that asks. While a script holds him, a weapons ring his player opens is the first boy's, as in the game.

The game's weapons ring reads `WEAPON` in three places and chooses in a fourth; each is hooked:

| Address | The game | Now |
|---|---|---|
| `$8E:9A13` (`ring_held_cmp`) | `calc_equipped_armor_defense` builds the ring and puts its cursor on `WEAPON` | On the weapon of the boy whose menu it is (`ring_held`) |
| `$8E:A49A` (`ring_held_entry`) | `ring_weapons_loop` prints "held ^ chosen" attack (`WeaponRecord.attack` of both) | The attack of the weapon of the boy whose menu it is |
| `$8E:B476` (`ring_face`) | The ring's item drawing (`$8E:B46E`, rings with `RING_FLAGS` bit 6) puts the small face (`$C4:5A75` entry 0, the Boy's) on the item equal to `WEAPON` | A face on each boy's weapon: two, one when both hold the bone |
| `$8E:91D0` (`ring_pick`) | The ring's B on a weapon (`ring_weapons_choose`, named `alchemy_formula_select_and_confirm` before v0.599.0): Bazooka → its ammunition ring (`$8E:91D5`), else `WEAPON_REQUEST` and the ring closes (`$8E:91E8`); the field code equips him later (`$8F:92B2`) | The other boy's weapon (not the bone) is refused: `RING_PICKED` cleared, carry clear, the ring goes on (`$8E:91E7`'s `rts`). The second boy's player's choice goes into `Second.weapon` and the ring closes (`ring_close`). The Bazooka goes on to its ammunition ring for either. The first boy's goes on as in the game |

**The Bazooka** is one weapon in one hand, its shells one bag; which shell is loaded is each boy's (`AMMO_SELECTED` `$2349`, `Second.ammo`,
saved with his things). The game names the Boy in five more places, each hooked:

| Address | The game | Now |
|---|---|---|
| `$8E:9A74` (`ring_ammo`) | The ammunition ring's cursor starts on the shell loaded | On the steering boy's |
| `$8E:A58B` (`ring_held_ammo`) | It prints "held → chosen" attack by `WEAPON` and the shell | By the steering boy's |
| `$8E:9213` (`ammo_pick`) | The choice loads the shell and asks for the Bazooka in the Boy's hand | The second boy's player's goes into `Second.ammo` and `Second.weapon` |
| `$90:831E` (`shell_used`) | An attack whose animation is Thunder Ball's takes one shell of the kind loaded; none left: a blow | Of the kind the shooting boy loaded |
| `$90:DD58` (`shell_power`) | The projectile's power is the Boy's attack, which *is* the shell's with the Bazooka in hand (`$8F:847C`) | The second boy's shell has its own record's |

Everything else follows from what he already had: the animations of the shell's record, a blow's power, the thrower noted in the
projectile. Played: `party/own-bazooka`, each shot, blow and shell compared with the first boy's.

How the ring confirms (flag `$0002` of `RING_FLAGS`, the weapons and armour rings): the first B marks the slot in `RING_PICKED` (`$0BF9`,
it blinks), a second B on it confirms, Y clears the mark and a second Y closes the ring (`$8E:AE0B`, `$8E:AE3A`). The armour ring draws
the same face on the Boy's four pieces and the Dog's face (by form, `$7E:2363` → `$8E:B512` → entries 3-12 of `$C4:5A75`) on the collar.
Measured (v0.599.0, party/own-weapon with both pads and pictures): the second boy holds the bone and swings its animations until his player
chooses; player 2's weapons ring starts on his bone; the first boy's Neutron Blade is refused and the ring stays open; the Crusader Sword
becomes his and he swings its animations; player 1's ring starts on the Neutron Blade, shows both faces and refuses the Crusader Sword;
the bone is taken by both.

**The second boy on the menu screens** (`SECOND_BOY_SCREENS`, with two boys). The game has one page per character: figures, name and
weapon of the Boy at fixed places. His pages are the game's Boy pages, drawn and left by the game's own code.

| Hook | Page | What it does |
|---|---|---|
| `$8E:92E0` (`stats_page_open`), `$8D:A9A0` (`stats_page_other`) | *Status* of his ring; R on the first boy's page | The two boys' stats, names, XP needed and weapon change places (`page_swap`), then the game draws the Boy's page |
| `$8D:AFDA` (`stats_page_loop`), `$8D:A997` (`stats_page_leave`) | The Dog's page; leaving a page | R leads back to the first boy; everything goes back to its place |
| `$8E:93C9`, `$8E:941C` (`skill_open`, `skill_close`, `OWN_WEAPON`) | *Weapon Skill* | `WEAPON` is the presser's while it is open |
| `$8D:8664`, `$8D:883E`, `$8D:8931`, `$8D:894E`, `$8D:895D` | *Action* | His ring starts on his row; the bottom row has the Boy's words and marker |

A menu page is modal (only the sound and the NMI run beside it), so nothing else sees the swapped records. His name is the one given to
the Dog. The face beside his HP is data, not code: the form's entry carries the Boy's (`dog_load_form`). In towns (`PACIFIED`) both boys are
unarmed, the second one too. Test: `party/screens`. The levels in the bottom row grey out by
`DOG_ATTACK_LEVEL`. A real Dog and a creature keep the game's screens.

Without HP the second boy lies down as the Boy does (`BOY_LYING`), but by the Dog's rules: he can still walk, no script takes him away, and a
Dog Biscuit brings him back (`party/creatures`). Seen and the same as the Boy: ring, equipment ring, target cursor, casting pose. Still the
Dog's or shared: the idle animation the Boy plays when left alone (the second boy keeps standing), L and R sniff, the item text "Brings dog
back to life", and the target cursor, which starts for both players on whoever was chosen last (`SELECTED_TARGET_ACTOR`, one word in the game).

The two-player code with every *Own* toggle no longer fits the empty ROM in bank `$81` (2.9 KB): then `buildPartyRom` puts it into a
4th MB (`$F0:0000`, `withFourthMb`) and leaves the empty ROM to the Boy's bodies. It runs from any bank: it reads its tables with long
addresses and never points the data bank at itself.

**Where the loot rule sits.** Ingredients, gourds and the other containers end in three scripts in `$92:A44C–A4E0`. Each asks "is the
active character the Boy?" once: the operand is fetched with the script pointer (`$82`) at `$92:A450`, `$92:A486` and `$92:A4B7`.
The hook of *active* answers there by the rule, and by the truth everywhere else.

**Select during a loot** (`LOOT_HANDOVER`, a setup choice, on by default; owner 2026-12-21, for the game's glitches). In the
game, Select pressed alone on the frame after B opened a container (measured: frame 1 after a one-frame B on Act 1's gourd;
from frame 2 the loot script holds the Boy and Select switches nobody) gives the Dog control before the script asks "is the
active character the Boy?", so `loot_gourd` does the Dog's empty pickup: nothing in the bag, the container stays shut, the
mailbox (`$2391` item, `$2395` object) stays staged. With two players player 1's Select in that window hands the Boy to the AI;
with the option the looter is then the other character (`loot_actor`), so the same happens (under the loot rule *Both* the Dog
really loots it); off, whoever opened it loots. Test: party/loot, "Select during a loot".

## Memory

New state needs WRAM the game never touches ([unused-wram.md](../unused-wram.md)), and new code ROM it never reads.

| Where | What |
|---|---|
| `$7E:AE00–AE4F` | The mode's contiguous `Two` struct (a part's fields only with it); names and meaning at the top of the `.asm` (`Two.ai1`, `$AE12`: player 1's character handed to the AI; the Boy's body sits at `BODY_RAM` `$B630–B639`) |
| `$7E:AFC0–AFC5` | `SecondPage`: which stats page is open and what it moved (`SECOND_BOY_SCREENS`) |
| `$7E:B800–B9FF` | `STATUS_CASTER`: who cast the Regrowth or Slow Burn a character has, a word at a sixteenth of its record's address (`OWN_FORMULA_LEVELS`) |
| `$7E:B000–B62B` | Two words per script slot (slot address + `$8704`, and the word after): who started each script, and the character that pressed B for it (`active`) |
| ROM from `$81:9BDC` | Tables and code (2.4 KB), in filler that ends at `$81:A757` and no recording reads. The bodies of the Boy and a creature Dog's standing animation come after it; what does not fit goes to `$F0:0000` and the ROM has 4 MB (the Creature Dog preset since v0.614.0). No marker text: since v0.574.0 the Party tab's Play tells the built-in emulator that two play (`loadRom` `pads: 2`: a single gamepad is player 2's; the second controller itself is always on since v0.613.2), and since v0.613.1 the emulator recognises the ROM by its hooks at `$80:847A` and `$80:84A0` (`emulator/second-pad.ts`), so also after a restart, from the ROM list or a file |

| `$7E:AE50–AF5B` | Two boys: `Second`, whose things are in the game's places and the other boy's copies |
| `+$72` of a character record (`Character.struck_by`) | Who struck an enemy last, for a kill's money (`KILLER_PAID`); the game only clears and copies this word |
| SRAM `$30:7800–7FFF` | Two boys: the second boy's things, a 512-byte `SecondSave` block per save slot (*Saving the second boy*) |

Who plays is not saved: after power-on, a new or a loaded game, both play again (`Two.p2_ai`, `$AE2E` in the largest build, is cleared).

### Saving the second boy (v0.603.0, any Own toggle)

A vanilla slot is `$331` bytes at `$30:6002`, `$6333`, `$6664`, `$6995` (`SAVE_SLOT_BASES`, `$C4:599A`); the game never touches
`$30:6CC6`-`$7FFF`. The second boy's things (`Second.things` to `Second.end`, 248 bytes: weapon, ring, bag, formula progress and levels, weapon levels, armour, money)
go into a block per slot at `SECOND_SAVE_SRAM` (`$30:7800` + slot·`$200`): magic `$4332`, the slot's checksum word as written, a sum
of its words, then the things. Blocks of the older layout (`$30:7F00`, magic `$4232`) are not read: such a save gives him a new game's things. The vanilla slot is never changed, so saves load in both directions.

- **When.** Right after the slot itself, inside the picker (`save_second`, `$8D:D432`). Until v0.606 it was written when the picker
  closed: switched off on the save screen, the slot was new and his block old, so he came back with nothing.
- **Load.** `save_slot_load` (`$8D:B4FA`) is called once, from the load path; the session start (`$80:8C74`) runs after it, a new
  game's (`$80:B3A0`) does not. `second_restore` takes the block only if magic, slot checksum and sum match: a slot saved later by a
  ROM without him, or damaged, gives him nothing of his own, as a new game.
- Measured (party-rom, on the interpreter with the picker and loader stubbed): the written slot gets the block, the others not; a
  load gives back ring, bag and weapon, the session start keeps them, a session start without a load clears them; a slot without
  a block, a changed slot and a damaged block give nothing.
- Played (`party/own-save`, our snes9x core): Horace's save by either player into two slots, power off (once with the save screen still up), a load of each from the title
  screen; a game over (it starts the game over at the logo, so the load path or a new game follows) with a load and with a new game;
  the save in the vanilla game (the Dog is bare there), saved there and loaded here again; a damaged block. His defence is rebuilt with a load.

## Checked

| Test | Result |
|---|---|
| Join, walk apart, ring per pad, the Vanilla rule set, every choice for X, the 8-cast, swap, leave, doors by player 2, handing over to the AI, the raptors' scene set off by player 2, loot by each rule (`tests/debugger/party/`: menus, control, field, loot) | Pass, our snes9x core |
| All 24 loot cases: 3 rules × Boy and Dog / two boys × player × character | As in the table above |
| Two boys: the second's animations and colours with one weapon of each school (`$2441` = 2, `$0A`, `$12`, `$1A`: sword, axe, spear, Bazooka), Heal by each player (`party/two-boys`) | Pass; pictures of all four swings side by side matched (v0.584.0, not in the repo) |
| A sign read by player 2 | Only player 2's B turns the page; same number of presses as with one player |
| 216,000 frames of random presses on both pads, acts 1–4, three setups, stop instructions watched (v0.557.0) | No stop, no hang; player 2 started at least 46 of the 123 room changes |
| The same in MesenCE, acts 2 and 3 and a 4 MB ROM, 9,000 frames each | No stop; rooms change |
| Against vanilla at game events (`tools/2p/compare.mts`, 2026-12-22, nine scripts, our snes9x core; MesenCE with 3 starts each) | With one pad in: the same but for the AI Dog's and townspeople's dice. Player 2 as the Dog against vanilla's Dog: walking, own ring, eating a petal and Heal the same. Different: (1) talking held the Boy and let the Dog that asked walk off (fixed, `party/talk`); (2) through a door the Boy arrives in front and the Dog at the door, in the raptors' scene they stand on each other's places (probably from [Who is active](#who-is-active), not proven); (3) in our core only, not in MesenCE: `SCRIPT_BUSY` ($1436) flickers when the Dog presses B at a gourd: the scheduler sets it for the length of every pass, so a frame that ends inside one shows it |
| Seven people in four rooms (acts 1, 2, 4), each player, with the Dog, a creature and two boys, against vanilla led by the same character (`party/talk`, our core) | The same characters are held; a free partner walks on. Signs not played |
| Nobody joined, whole runs from power-on in MesenCE, port 2 empty (`tools/2p/replay.mts`, 2026-12-22) | No input, 8,592 frames: the same rooms in the same order, 0 to 4 frames later. A new game to the flowers, 23,755 frames: the same rooms; first apart by the dice (frame 487), places from frame 927, rooms 0 to 3 frames late, the last one 744 early. Vanilla with the input one frame late does the same (0 to 8 late, then 744 early), so it is timing: our hooks cost cycles, a load ends later, the dice fall differently |
| Frames the field loop gets done in 1,200 | 1,126 of 1,127, 632 of 639, 1,200 of 1,200 against one player |

**Not checked:** a whole playthrough with two players, bosses, and the rooms listed as trouble spots in
[progress.md](progress.md). A full script allocator has not been seen in play, only made
([Script slots](#script-slots-the-dropped-reserve)).
