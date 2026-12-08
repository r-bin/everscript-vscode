# Door randomizer: open problems and how to fix them (2026-12-07)

Back to [README.md](README.md). The problems a door randomizer brings, what chaos mode does about each
today, and a fix for the rest. Status: 🟩 handled · 🟨 partly · 🟥 open. P-numbers are stable: other
pages link to them.

Today's chaos mode shuffles the 437 extracted trigger doors: paired doors 2-way, one-way doors among
themselves. It adds hygiene and a fix per arrival ([door-fixes.md](door-fixes.md)) and keeps scenes,
fights, Dog-only doors and boss rooms vanilla. It does not check reachability.

---

## 1. Per-room state the arrival must set

| # | Problem | Status | What happens | Fix |
|---|---|---|---|---|
| P1 | **Currency.** `$2348` (u8) picks the act's currency. A room keeps whatever the last room set. | 🟨 | Hygiene writes the act's currency into every arrival whose room does not set it: the value most of the act's enter scripts write (`WorldNode.actState`, read from the scripts since v0.527.0). The act comes from the room's name, so rooms in act `Other` and maps shared by two acts get none ([world-from-scripts.md](world-from-scripts.md) §2.3). | Give every node an act from the graph (the acts its vanilla neighbours belong to), not from its name. Pseudo rooms (P2) get their own act. Check by hand whether the amount converts when the currency changes (unverified). |
| P2 | **Reused maps are several rooms.** One map id serves two logical rooms: other palette (`$2437`), selector or flags (Ebon Keep / Ivor Tower parts, the sub-room hubs `0x35`, `0x48`, `0x51`, `0x63`, `0x74`, `0x7d`, the pipe side rooms `0x3e`). | 🟨 | Hub selectors are carried and reset ([door-fixes.md](door-fixes.md)). The World tab splits the castle maps (`LOAD_EAST_CASTLE`), the act 1 fire pit (`$237D`) and the waterfall's halves into pseudo rooms with their palette sets ([pseudo-rooms.md](pseudo-rooms.md), v0.523.0; all reused maps: [../scripts/reused-maps.md](../scripts/reused-maps.md)), and since v0.524.0 the randomizer shuffles them as rooms of their own: a shared castle load_map dispatches on the side, an arrival writes its side or pit ([pseudo-rooms.md](pseudo-rooms.md#in-the-door-randomizer-v05240)). The hubs and `0x3e` still have one node per map. Hygiene writes `MAP_PALETTE_INDEX = 0`, the wrong palette for the second room. Exclusions and logic cannot tell the sub-rooms apart (#288 and #289 leave `0x3e` from a sub-room only the Dog reaches). | Split nodes the way `splitDarkForestGraph` splits `0x22`: one pseudo room per enter-script branch on a selector or palette, with each entrance and exit assigned by landing tile and trigger position. The arrival carries the logical room's cells (palette, selector) instead of resetting them. |
| P3 | **Dark Forest is two rooms.** `0x22` is a maze in two parts. | 🟨 | The World tab splits it (`world-graph-forest.ts`); the randomizer still extracts on the raw graph, so both parts are one node. | Run the randomizer on the split graph and carry the part selector in each arrival, like P2. Keep the Forest tab's generated maze out of the shuffle (its inner cells are not doors). |
| P4 | **Music.** Vanilla knows the next room: the exit fades the song out only when the next room plays another one, and the next song starts loading before the room changes. | 🟨 | Decided per connection at seed time (`script-model/door-music.ts`, 2026-12-07). A room's song is the `music(id)` right behind its `CHANGE_MUSIC` test (`roomSong`); a departure fades when its way to `load_map` runs `music_fade_out` (`FADE_OUT_STOP_MUSIC`). Same song on both sides and no fade: the arrival drops the hygiene's fade and restart and writes `CHANGE_MUSIC = 0` after the prep (the village `0x25` ↔ `0x26` ↔ `0x33`). Anything else restarts, as before. | Rooms with no single song (story or sub-room picks it: the huts `0x51`, `0x08`, the boss rooms) still restart: pick their song by the selector the arrival writes (P2). A departure that fades into the same song could drop its fade: the fade is in the exit's own script, not the arrival. |
| P5 | **Dog form.** `$2443` picks the Dog of the act. | 🟩 | Hygiene writes the act's form (`WorldNode.actState`, from the enter scripts) unless the room sets it. Same act gap as P1. | With P1. |

## 2. The party

| # | Problem | Status | What happens | Fix |
|---|---|---|---|---|
| P6 | **Dog-only doors** (vents, Dog mazes). The Boy can leave them but never enter. | 🟩 | Kept vanilla by default, both directions ([door-fixes.md](door-fixes.md) §4.7). Remaining gap: the `0x3e` exits (P2). | Shuffling them needs a Dog-only pool: Dog-only exits wired only to Dog-only entrances, with the Boy's state (`$2261`) carried. |
| P7 | **The Dog cannot follow.** Some doors have stairs, ledges or water in front of them that the Dog's AI cannot cross (Crustacia). Vanilla never puts the Dog there. | 🟥 | The walk saw "Boy-only entrance" (#391), but it does not check whether the Dog arrives next to the Boy. A shuffled door can strand the Dog. | Add "Dog arrives within N px of the Boy" to the walk's verdict. For failures, the arrival's fix puts the party together (`teleport_party`, used by vanilla enter scripts such as `0x5d`) or moves the landing. Doors that still fail join the Boy-only pool (wired only to doors where the Dog may stay behind). |
| P8 | **Boy and Dog split.** In Dog-solo parts the Boy is absent (`$2261` bit 1). | 🟨 | Door fixes give the right character control; Dog-only doors are excluded (P6). A shuffled door out of a Dog-solo part into a Boy area still lands without the Boy. | Treat solo parts as their own region in the logic (P12): their exits lead only to solo-safe entrances until the party joins. |

## 3. One-way travel and dead ends

| # | Problem | Status | What happens | Fix |
|---|---|---|---|---|
| P9 | **Cutscenes move the party** from A to B with no way back. | 🟨 | Scene transitions stay vanilla (`cutscene_excluded`, the walk's scene verdicts). But B's doors are shuffled, so B can lead somewhere with no way back to A's region. | Build the shuffled graph with the fixed scene edges and one-way doors included, and reject a seed unless every region reachable from the start can reach the next goal (strongly connected per progress step). Retry with the next seed. |
| P10 | **One-way doors** (drops, chutes) are shuffled among themselves. | 🟥 | A drop can lead into a dead end whose only exits are drops back elsewhere, or a pocket with no exit. | The same connectivity check (P9). Prefer drops whose landing room has a 2-way door. |
| P11 | **Escape and Wings** return to the act's escape point, set by vanilla scripts. | 🟥 | In a shuffled world the escape point can be a room the player cannot reach yet, or one with no way on. | Set the escape point in each arrival to the last safe 2-way room the player entered, or keep the vanilla point and make the logic count Escape as a door to it. |

## 4. Progression (the metroidvania part)

| # | Problem | Status | What happens | Fix |
|---|---|---|---|---|
| P12 | **No logic.** Doors are shuffled without regard to what the player has. A lucky seed walks from the first room to the final boss; an unlucky one asks for a key item the player cannot get first. Collecting the rocket parts is the spine of the game. | 🟥 | Nothing checks it. | Phase 3 solver ([../plans/door-randomizer.md](../plans/door-randomizer.md)). Requirements per edge come from the graph (`preconditions`: flags, money, character). Our own requirements table adds items, alchemy formulas (Levitate, …), weapon levels and the story flags that open doors. Place doors with assumed fill: every goal (the rocket parts, the act bosses) must be reachable with what is obtainable before it. |
| P13 | **Gated doors** work only after a flag (`LOAD_EAST_CASTLE & VERMINATOR_DEAD`, …). | 🟨 | The walk knows the gate ("gated: …"). A shuffled gated door is a dead door until the flag is set. | Edges carry their gate into the solver (P12). Until then: keep gated doors vanilla, or pair them only with doors behind the same gate. |
| P14 | **Story state on arrival.** Rooms whose enter script assumes the story so far (first-visit scenes, actors placed by earlier rooms). | 🟨 | Kept vanilla when the walk found no control on a fresh save (130 by rule, [door-fixes.md](door-fixes.md) §4.3). Mid-game saves may behave differently. The walk's cheats (WRAM gates, teleport, first-visit flags, [door-walk.md](door-walk.md) §1.1) now test 87 of the 108 exits a fresh save did not reach; 21 remain. | Walk from saves at several story points (one per act) and key verdicts by story step. Give the solver the flags the room needs. |
| P15 | **Boss rooms.** A shuffled boss room can stand between the player and the rest of the world: no way through, death, reload. | 🟩 | Kept vanilla by default (§4.7 of door-fixes.md). | To shuffle them: the solver requires the weapon and alchemy level to win, and the room's exits stay closed until the boss's flag is set, so the room is never a corridor. |
| P16 | **Enemy strength.** Rooms keep their enemies. A shuffle sends a level-3 Boy to Omnitopia. | 🟥 | Nothing scales. | Either scale enemies by the room's place in the seed's progression (sphere depth from P12), patching the enemy records through Open Evermore's entities kind, or scale the Boy's experience. The first is closer to the game; it needs the enemy stat layout documented first. |

## 5. Extraction gaps

| # | Problem | Status | What happens | Fix |
|---|---|---|---|---|
| P17 | **57 doors skipped** (shared `load_map` subroutines, non-trigger exits, sites an enter script reaches). | 🟨 | They stay vanilla, so some areas shuffle less. | Duplicate the shared subroutine per caller in the 4th MB, then extract each copy. |
| P18 | **Multi-target triggers**: one trigger, several destinations by story. | 🟨 | Each branch with its own `load_map` is its own door. The walk sets a branch's gate before firing (`EdgePrecondition.set`), so a branch a fresh save does not take is walked as itself instead of kept as "a branch of a multi-target trigger" (`0x38` → `0x25` after the raptors, `0x36` → `0x66`). A kept room that is a detour on a branch's way (the raptors fight `0x5c`: its exit lands where the village branch lands) follows the shuffled branch (`detourFollowers`). | Gates are written for one flag, one cell as a truth value, or one cell `==` / `!=` a constant (`PRISON_TOWN_EXIT != 0` since 2026-12-07). Still missed: conditions read inside a called subroutine (`0x74`'s cells test `$2351` in `$98:A56E`) and `||` gates (`0x49` #340), which the graph does not record as preconditions. The prison also gets 5 branches no cell can take (#563, #567, #569, #572, #575; [door-walk.md](door-walk.md) §1.2). |
| P19 | **Departure leftovers.** A departure that writes something for its vanilla arrival (an object, a gate number) leaves it for the wrong room. | 🟨 | Door fixes reset stale cells in the arrival (`$23b9` for the `0x5d` gates). The Ebon Keep side gate walk-through (2026-12-07 play test) was this: the `0x5f` gate exits write `$23b9` (which gate opens) before `load_map`, and before v0.518.0 the chaos arrival did not carry it. | Check every carried cell in the game: the walk sees control and landing, not which gate object opens. A visual check (object state on arrival) would catch this class. |
| P20 | **PAL and other releases.** | 🟨 | The walk's verdicts (Dog-only entrances, boss-fight arrivals, scenes) exist for the US ROM only. Static rules read from the scripts (edge character, flights, scene rooms, act state) apply everywhere; `BOSS_ROOMS` and the hub sets are US room ids and hold elsewhere only if the release keeps the ids. | Run the walk on each release ([../evermore-releases.md](../evermore-releases.md)). |

## 6. Player experience

| # | Problem | Status | Fix |
|---|---|---|---|
| P21 | **No map of the seed.** | 🟨 | The World tab generates and draws a seed on the Map Atlas with each connection's workarounds and proof ([world-tab-seeds.md](world-tab-seeds.md)). Open: a seed walk that drives each seed's own connections in the emulator; a tracker inside the game. |
| P22 | **Soft-lock escape.** | 🟥 | A failsafe: a button combination that returns to the last 2-way door (Phase 4 in the plan). |
