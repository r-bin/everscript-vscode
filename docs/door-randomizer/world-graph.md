# How the World graph is built

Back to [README.md](README.md) · how much of it comes from the scripts: [world-from-scripts.md](world-from-scripts.md)

`buildWorldGraph(rom)` (`src/games/evermore/script-model/world-graph.ts`) turns the ROM's room scripts
into one graph: a node per room, an edge per way from one room to another. The World tab draws it,
the door randomizer shuffles it, `npm run door:graph` dumps it. This page follows the build in order
and says, for each label an edge or a room gets, which evidence in the scripts decides it.

Numbers are the US ROM's at v0.527.0: 127 rooms, 906 edges, 727 entrances, 184 door pairs, 62
cutscene chains.

---

## 1. The pipeline

| # | Step | Code | What it reads |
|---|---|---|---|
| 1 | **Scan rooms.** For every room: its enter script, its step-on and B triggers with their rectangles | `script-vm` `roomScripts` | the room header and trigger tables |
| 2 | **Exits by path.** Every path through each script that reaches `0x22 load_map` becomes an exit: target map, landing tile, walk-in direction, the writes and calls on the way, split into guards / source preamble / departure / destination prep | `transition-audit.ts` `decomposeExitPaths`, `paths.ts` | the scripts, local calls inline; door globals `0x19`–`0x31` read from their own bytes (`inspectTransitionGlobals`) |
| 3 | **Fallback walk.** A `load_map` no path reached (loops, deep calls) is still an exit, marked `paths_fallback` | `walkScriptExitsFallback` | a plain walk of the script and its local calls |
| 4 | **Attach hooks.** `0x3E` / `0x3F attach_script` give an entity a script that runs on an event (`hookMask`: `0x0200` death, `0x0001` …); a hook script that loads a map is an exit of the room | `collectAttachExits` | the hook's script id and mask |
| 5 | **Wide doorways.** Several adjacent triggers with the same script and landing are one door | `groupWideDoorways` | trigger rectangles |
| 6 | **Same-room warps.** Teleports inside a room (`0x20`, `0x21 restart_room_at`, `0x1B`+`0x43`, `0x42` on the player) are `self_loop` edges | `world-graph-pseudo.ts` | the warp opcodes |
| 7 | **Conditions.** Per edge: who can take it (Boy / Dog), the flags, values and money every way to the load needs, and the cells it writes that the next room reads before writing them (**room selectors**) | `edge-conditions.ts` | per-path constant propagation; the destination's upward-exposed reads (`arrivalReads`) |
| 8 | **Exit-block audit.** Whether the next-room prep can be cut out cleanly (good / review / poor) | `exit-block-audit.ts` | the phase split of step 2 |
| 9 | **Door pairs.** A trigger pairs with the reverse trigger whose rectangle is nearest its landing (both ways mutual, ≤ 14 units); the Metroplex tunnels `0x48` pair by selector | `world-graph-pairing.ts` `pairDoorEdges` | rectangles and landings |
| 10 | **Flights, scene rooms, split state.** Which edges run the mode-7 flight, which rooms only scenes pass through, which attach handlers write a cell both rooms read | `world-graph.ts` (§3) | the steps of each way to `load_map`; the trigger edges; the enter scripts' reads |
| 11 | **Cutscene detours.** An unpaired trigger whose selector write matches a guard of an enter redirect in the target | `findCutsceneDetourEdgeIds` | guards as printed |
| 12 | **Kind and pool** of every edge (§2) | `classifyConnectionKind`, `shufflePoolOf` | steps 2–11 |
| 13 | **Entrances.** Edges with the same landing (map, tile, direction, selectors) share one entrance | `buildWorldGraph` | — |
| 14 | **Cutscene chains.** Strings of enter redirects and boss exits that run one after the other | `traceCutsceneChains` | guards as printed (weak: [world-from-scripts.md](world-from-scripts.md) §3.1) |
| 15 | **Rooms.** Name, act, area, role (§3), the enter script's reads and invariants, the act's dog form and currency | `buildWorldGraph`, `auditEnterScript` | names from our localization; the rest from the scripts |

After the build, two splits make **pseudo rooms** out of maps that stand for several places
(edges are copied to the place they belong to, ids renumbered):

- `splitDarkForestGraph` (`world-graph-forest.ts`): room `0x22` → its two maze parts, from the maze
  script ([../scripts/dark-forest.md](../scripts/dark-forest.md)).
- `splitPseudoRooms` (`world-graph-split.ts`, specs in `pseudo-rooms.ts`): the castle sides, the act 1
  fire pits, the waterfall halves ([pseudo-rooms.md](pseudo-rooms.md)).

The World tab shows the split graph by default (the **Pseudo rooms** checkbox); the door randomizer
uses `splitPseudoRooms` only (no forest parts). Edge ids differ between the graphs: key an edge by
`doorKey`, a room by `worldRoom`, a ROM read by `realMapOf`.

---

## 2. Connection kinds and shuffle pools

`classifyConnectionKind` tests in this order; the first rule that holds names the kind.

| # | Kind | Rule | Count |
|---|---|---|---:|
| 1 | `boss_death_exit` | an attach hook with a death mask (`0x0300` bits) | 6 |
| 2 | `character_switch` | another attach hook that writes a cell both rooms' enter scripts read (the pyramid's `$2357` / `$2358`) | 14 |
| 3 | `escape_hook` | any other attach hook (the Escape spell's way out) | 19 |
| 4 | `self_loop` | same room | 258 |
| 5 | `cutscene_chain` | from an enter script | 83 |
| 6 | `windwalker_flight` | the way to `load_map` runs opcode `0x99` (mode-7 flight) | 32 |
| 7 | `cutscene_chain` | a cutscene detour (step 11) | |
| 8 | `interactive_door` | a B trigger | 20 |
| 9 | `cutscene_door` | the script is classified a cutscene transition (`classify.ts`) | 141 |
| 10 | `selector_portal` | writes a hub selector cell and leads into a hub, or is selector-paired | 30 |
| 11 | `one_way_drop` | not paired, and no trigger of the target leads back | 7 |
| 12 | `conditional_door` | the script is classified a conditional exit | 32 |
| 13 | `static_door` | everything else | 264 |

The pool says what the door randomizer may do with an edge (`shufflePoolOf`, first rule wins):
`self_loop`; `cutscene_excluded` (a cutscene chain, or an edge touching a scene room); `special_hook`
(the three hook kinds); `windwalker`; `one_way` (a one-way drop); `selector_hub`; `shared_interior`
(touches a shared-interior hub); `coupled_door` (paired); else `one_way`. Only `coupled_door`,
`shared_interior`, `selector_hub` and `one_way` are shuffled (`RANDOMISABLE_POOLS`,
`world-graph-types.ts`). Which of those the randomizer then keeps vanilla (Dog-only doors, boss rooms,
the walk's verdicts) is decided later: [door-fixes.md](door-fixes.md), `door-exclusions.ts`.

Rules 10 and the `shared_interior` pool still use hand sets of hub rooms and selector cells
([world-from-scripts.md](world-from-scripts.md) §2.2).

---

## 3. Room roles and act state

| Role | Rule |
|---|---|
| `test_unused` | no enter script, no edge in or out (Brian's room `0x15`) |
| `windwalker_hub` | a flight leaves the room, and its enter script reads a selector cell to pick the landing (`0x04 0x36 0x39 0x3A`) |
| `multi_subroom_hub` | in the hand set of hubs (§2.2 of world-from-scripts.md) |
| `cutscene_only` | has an enter script, and no trigger leads into or out of it (`0x02 0x03 0x31 0x32 0x50 0x53 0x61 0x6A`) |
| `boss_arena` | a death hook leaves the room |
| `normal` | the rest |

`actState` (`{ dogForm, currency }`) is the value most enter scripts of the room's act write to
`DOG_FORM_REQUEST` (`$2443`) and `CURRENCY_CURRENT` (`$2348`, a byte). The door randomizer's hygiene
writes it into an arrival whose room sets neither (`arrivalHygieneOps`, `door-contract.ts`). Podunk
has no currency: no Podunk enter script writes one.

---

## 4. Who uses it

| Consumer | Graph | What for |
|---|---|---|
| World tab (`world-tab/host.ts`) | raw and split, cached per ROM | Graph and Map Atlas views, inspector, Exit Debug lenses, seeds |
| Door randomizer (`door-randomizer/randomize.ts`) | `splitPseudoRooms(buildWorldGraph(rom))` | extraction, shuffle, fixes |
| Door contract and fixes (`door-contract.ts`, `door-fixes.ts`) | an edge and its target node | what the arrival must write |
| `npm run door:graph` (`tools/door-graph/dump.mts`) | raw | JSON, Markdown, standalone HTML |

## 5. Changing it

- Derive from the scripts, not from room ids. Before adding a room-id set, try a derivation and write
  down what the scripts say ([world-from-scripts.md](world-from-scripts.md)).
- A change that should not change the graph is checked by a byte diff:
  `npm run door:graph -- --json before.json`, change, again to `after.json`, compare.
- A change that moves edges between pools changes what the randomizer shuffles: walk the changed
  connections (`npm run door:test-fixes`) before shipping.
- Tests: `tests/script-model/world-graph.test.mts` (unit and US ROM; pins the derived sets),
  `tests/memory/world-tab.test.mts`, `tests/door-randomizer/`.
