# Door Randomizer & Block Detection: Progress

Back to [README.md](README.md) · [../plans/door-randomizer.md](../plans/door-randomizer.md) · [../scripts/block-detection.md](../scripts/block-detection.md). Update this page alongside every Phase 0–4 fix.

Legend: 🟩 tested and working · 🟨 in progress, or works with a known gap · 🟥 open or not working · — not applicable

---

## 0. Status (2026-12-07, `v0.520.0`)

The randomizer took another road than the Phase 1–4 plan below: no custom portal opcode. Every trigger
door's arrival (its next-room prep and `load_map`) is moved into the 4th MB, and the `load_map` in place
becomes a 5-byte `call` + `end` to it (skill `door-randomizer` §3). Chaos rewires the calls.

| Step | State | Where |
|---|---|---|
| Extraction: all 437 trigger doors, 57 skipped (shared subroutines, non-trigger exits) | 🟩 | [door-fixes.md](door-fixes.md), `src/games/evermore/door-randomizer/` |
| Chaos wiring: paired doors 2-way, drops among drops, seeded | 🟩 | `door-randomizer/chaos.ts` |
| Arrival hygiene + a fix per arrival (IN_ANIMATION, carried cells, character, landing) or kept vanilla | 🟨 | [door-contract.md](door-contract.md), [door-fixes.md](door-fixes.md) |
| Door walk: every exit, every arrival after 9 departure classes; the fix test | 🟨 | [door-walk.md](door-walk.md); US ROM only, fresh save only |
| Seeds in the World tab: Generate, drawn on the Map Atlas, workarounds and proof per connection, ▶ Play | 🟩 | [world-tab-seeds.md](world-tab-seeds.md) |
| Doors lens checked (v0.525.0): 426 green, 5 yellow, 15 unmeasured, 145 kept vanilla; what keeps the rest from swapping | 🟨 | [door-fixes.md](door-fixes.md) §4.4–4.5, `npm run door:compat` |
| Every connection of a seed proven (a seed walk) | 🟥 | [../todo/door-randomizer.md](../todo/door-randomizer.md) |
| Reachability, logic, music lookahead, pseudo rooms | 🟥 | [open-problems.md](open-problems.md) |

Seed 42 today: 202 shuffled connections proven, 6 with untested workarounds, 0 failed, 73 not walked,
213 kept vanilla. The summary below is the 2026-12-05 state, kept for its detector evaluation.

## 0a. Executive Summary (2026-12-05, `v0.490.1`)

### How far are we in the process?
- **Phase 0 (Automated Door & Invariant Audit): 🟨 Built, needs cleanup.** `src/games/evermore/script-model/` and `tools/script-classify/` (`npm run script:classify`) scan all **127 rooms / 2,396 scripts** with zero crashes, classify script purposes, decompose exit paths, extract entrances, and audit enter-script invariants.
- **Phases 1–4 (PoC → Base ROM Portal Engine → Door Graph & Solver → MesenCE Verification): 🟥 Not started.**

### What else do we need?
1. **Finish Phase 0 detector fixes (`D1`–`D6` in §5):**
   - Fix `ARRIVAL_COND_RE` / `INIT_COND_RE` so multi-subroom arrivals (`0x35`, `0x3e`, `0x48`, `0x55`, `0x56`, `0x74`, Omnitopia ducts) emit `enter` blocks (`D1`).
   - Unfold/inspect folded calls & async `thread`s and fix `paths()` truncation so all `740` room `load_map`s have metadata (`D2`).
   - Deduplicate `selectorWrites` to last-write-wins & collapse branch duplicates (`D3`).
   - Classify the remaining door handshakes (`$7E:24B3`/`24B5`/`24B7`, `$7E:24F7`, `$7E:22EC:1`/`6`, `$7E:24FF..2505`, `DOGGO_CLOSE`, etc.) & source preamble ops (`D4`).
   - Walk `0x3F attach_script` hooks (`39` Escape/Wings, Pyramid Select-switch, and Boss-death exits) (`D5`).
   - Add geometric + selector-aware 1:1 door-pair matching to emit the coupled vs one-way vs shared-exit door graph (`D6`).
2. **Build the randomizer runtime (Phases 1–4 in [../plans/door-randomizer.md](../plans/door-randomizer.md)):**
   - **Phase 1:** Decoupled Portal PoC in `tools/open-evermore/demos/` (separate departure fade/walk from `IN_ANIMATION` + `TRANSITION_ENTER_DIRECTION`, swap two `0x51` huts + one cross-act door in MesenCE).
   - **Phase 2:** Base ROM Portal Engine (`enter_portal(u16 exit_id)` custom opcode `0x01`, `ENTRANCE_TABLE`, `PORTAL_SHUFFLE_TABLE`, `$8C:CE99` act-invariant enter hook, `RETURN_EXIT_ID` for shared exits, proven vanilla-identical via `sample-playbacks`).
   - **Phase 3:** `door-graph.json`, reachability/logic solver (Boy/Dog splits, weapon/alchemy/boss gates), and 1 KB `PORTAL_SHUFFLE_TABLE` seed patcher.
   - **Phase 4:** Automated headless MesenCE seed walker + Escape/Return failsafe.

### How is the quality of our current block detection?
- **Non-door semantic blocks (`room_init`, `cutscene`, `loot`, `boss`, `loop`, `dialog`, `shop`, `save_point`, `debug`): 🟩 Good.** Runs across all 2,396 scripts with **0 crashes** (`2,097` segmented, `299` intentionally unmarked `puzzle_or_switch` / `other` / `noop`).
- **Exit blocks (`exit_room`): 🟨 Mixed (`81.4%` clean on playable doors).** `288 / 354` non-cutscene playable door exit groups split cleanly and **`181` exact 1:1 mutual bidirectional door pairs (`362` exits)** already match geometrically, but `16` `load_map`s are hidden in folded calls/loops, `12` `exit_room` blocks lack target metadata, `66` playable doors have `unknownPreOps`, and `39` `attach_script` exits are unseen.
- **Room arrival blocks (`enter`): 🟥 Broken on half of arrival hubs.** Only `20 / 40` selector-reading enter scripts emit `enter` blocks because of a regex word-boundary bug (`D1`).

---

## 1. Readiness Scorecard

| Area / Milestone | State | Evidence (`npm run script:classify` / full-ROM audit) | Notes / Blocking Gap |
|---|---|---|---|
| Whole-script classification (`classify.ts`) | 🟩 | `2,396` scripts: `1,870` high, `506` med, `20` low (`other`); `0` errors | Only `20` low-confidence `other` (minor sound/temp triggers) and `12` `noop` |
| Non-door semantic blocks (`blocks.ts`) | 🟩 | `1,786` `cutscene`, `895` `loot`, `365` `room_init`, `289` `loop`, `200` `dialog`, `164` `boss`, `68` `shop`, `24` `debug`, `6` `save_point` | `267 / 282` `puzzle_or_switch` stay intentionally unmarked (`room_init` averages `2.9` blocks/enter) |
| Exit `load_map` reachability (`paths.ts` + `blocks.ts`) | 🟨 | `727 / 740` in `paths()`, `724 / 740` in `exit_room`; `688 / 700` `exit_room` blocks carry `ExitSectionMeta` | `16` missed by `segmentMergedScript`, `12` `exit_room` blocks lack target metadata, `39` `attach_script` exits unseen |
| Exit split cleanliness (`transition-audit.ts`) | 🟨 | `288 / 354` (`81.4%`) playable doors; `324 / 555` (`58.4%`) trigger exits; `325 / 641` (`50.7%`) all exit groups | `316` dirty groups (`66` playable doors, `165` `cutscene_transition`, `85` `enter_redirect`); `131` `exit_room` blocks have `excludedLines` |
| Room arrival (`enter`) detection (`block-units.ts`) | 🟥 | `48` `enter` blocks across only `20 / 40` selector-reading enter scripts | `ARRIVAL_COND_RE` regex word-boundary bug misses `0x35`, `0x3e`, `0x48`, `0x55`, `0x56`, `0x74`, and Omnitopia duct exits |
| Exit ↔ Entrance pairing & dedup (`world-graph.ts` / `transition-audit.ts`) | 🟩 (`world-graph.ts`) / 🟨 (`audit.mts`) | `184` mutual 1:1 door pairs (`368` edges) + `612` entrances across all `676` edges in `buildWorldGraph` | `world-graph.ts` normalizes `selectorWrites` and pairs geometry + Metroplex selectors; `audit.mts` still prints raw pre-norm counts (`D3`) |
| Enter-script invariant audit (`auditEnterScript`) | 🟩 | `126 / 126` enter scripts audited (`0x15` Brian's room has none) | `IN_ANIMATION` (`121`), `CHANGE_MUSIC` (`120`), `PACIFIED` (`114`), `CHANGE_DOGGO` (`84`), `MAP_PALETTE` (`19`), `CURRENCY` (`16`), `vol` (`15`) |
| **Phase 0** — Automated Door & Invariant Audit | 🟨 | `src/games/evermore/script-model/` + `tools/script-classify/` | Close items `D1`–`D6` in §5 to turn Phase 0 🟩 |
| **Phase 1** — Decoupled Portal PoC (`tools/open-evermore/demos/`) | 🟥 | Not started | Blocked on clean Phase 0 exit/entrance extraction |
| **Phase 2** — Base ROM Portal Engine (`enter_portal` + tables) | 🟥 | Not started | Blocked on Phase 1 |
| **Phase 3** — Door Graph, Logic Solver & 1 KB Seed Patcher | 🟥 | Not started | Requires `D6` door-pair graph + Phase 2 |
| **Phase 4** — Automated MesenCE Seed Verification | 🟥 | Not started | Blocked on Phase 3 |

---

## 2. Full-ROM Block Detection Evaluation (127 Rooms / 2,396 Scripts)

### 2.1 Coverage & Exit Cleanliness by `ScriptReason`

Every script across `0x00`–`0x7E` ran through `classifyRomScript`, `decomposeExitPaths`, and `segmentMergedScript` with zero exceptions:

| `ScriptReason` | Scripts | With Blocks | Exit Paths | Exit Groups | Clean Groups | Dirty Groups | Clean % | Role for Door Randomizer |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `exit_door` | 352 | 352 | 363 | 311 | 251 | 60 | **80.7%** | Standard doorways (step-on) |
| `exit_conditional` | 21 | 21 | 46 | 41 | 37 | 4 | **90.2%** | Shared/multi-target triggers (`0x35`, `0x7c`, `0x7d`) |
| `exit_special` | 2 | 2 | 2 | 2 | 0 | 2 | **0.0%** | B-button / Mode 7 / special (`0x43` transporters) |
| **Playable doors subtotal** | **375** | **375** | **411** | **354** | **288** | **66** | **81.4%** | **Primary shuffle pool** |
| `cutscene_transition` | 169 | 169 | 304 | 201 | 36 | 165 | 17.9% | Mixes real doors (`0x71`–`0x73`, `0x00`, `0x7e`) with story scenes |
| `enter_redirect` | 45 | 45 | 89 | 86 | 1 | 85 | 1.2% | Enter-script cutscenes / warps / debug branches |
| **All transition scripts** | **589** | **589** | **804** | **641** | **325** | **316** | **50.7%** | |

Non-transition scripts account for the remaining `1,807` scripts (`81` `enter`, `602` `loot_sniff`, `241` `loot_container`, `486` `cutscene`, `282` `puzzle_or_switch`, `50` `shop_or_trade`, `26` `dialog`, `20` `other`, `12` `noop`, `7` `save_point`). Out of `700` emitted `exit_room` blocks (`688` with resolved metadata), `385` are `splitClean`, `303` are dirty, and `131` carry `excludedLines` (`92` `cutscene_transition`, `33` `exit_conditional`, `3` `exit_door`, `3` `enter_redirect`), mostly `state` (`15` blocks) and `scene` (`14` blocks).

### 2.2 Six Concrete Detector Defects

#### 1. Folded calls, folded parents, and listing cap hide `16` `load_map`s from `exit_room` blocks
`buildMergedUnits` (`src/games/evermore/script-model/block-units.ts` lines 166–173) collapses any block where `b.folded === true` into a single `simple` unit whose `isLoadMap` flag is forced `false` for all inner lines. As a result, `16` reachable `load_map` instructions (`0x22`) produce **no `exit_room` block**:
- **Folded call hiding `load_map` (`11`)**: `0x1b` Desert of Doom (`step-on#5`, `#14`, `#15` → `0x4f`), `0x1d` Vigor arena (`enter` → `0x4d`), `0x43` Omnitopia control room (`enter` ×2 → `0x00`), `0x51` Prehistoria huts (`enter` → `0x25`), `0x71` Ivor kitchen (`enter` and `step-on#21` → `0x73`), `0x7c` Castle outside (`enter` ×2 → `0x6e` / `0x5d`).
- **Open call inside a folded parent `call` (`4`)**: in `0x22` Dark Forest `enter`, `$99bc8c..$99bccb` sit inside an unfolded `call` (`blkFolded: false`) whose *parent* `call` block has `folded: true`, so `buildMergedUnits` never recurses into it.
- **Listing-length truncation in `mergedScript` (`1`)**: in `0x46` Professor's lab `enter` (`$9bdc6c`), the listing hits `4,050` lines and truncates `$9bc8d5` (`… not merged: the listing is long enough`), dropping `$9bcdd4` before `buildMergedUnits` ever sees it.

#### 2. `paths()` misses `13` `load_map`s → `12` `exit_room` blocks lack target metadata
`walk()` reaches `740` `load_map` instructions across room scripts, while `paths()` reaches `727` (`13` missed). Because `segmentTree` relies on `opts.exitPaths` (`changeMapAt`) to populate `ExitSectionMeta`, **`12` emitted `exit_room` blocks fall back to `targetMap = -1`**:
- **Async `thread` (`fact.k === 'start'`) not traversed by `paths()` (`9` blocks)**: `paths.ts` line 60 only inlines `fact.k === 'call' && fact.global === null` and ignores `fact.k === 'start'`. This breaks:
  - `0x37` Gomi's tower `step-on#2` (`$99a301` → `0x7a`, `pathsCount: 2, truncated: false` — inside `thread` → `call` → `call`).
  - `0x4a` Final boss `b-trigger#0..7` (`$9bb4ea` → `0x53`, `8` trigger blocks — inside `thread`).
- **256-path truncation (`MAX_PATHS = 256`, `truncated: true`) (`3` blocks + `1` hidden)**: `0x14` Tinker's room `enter` (`$9986be` → `0x70`), `0x46` Lab `enter` (`$9bd88c` → `0x32`, 2 blocks), plus `0x51` and `0x71` `enter`s (which were already hidden by folded calls).

#### 3. `ARRIVAL_COND_RE` & `INIT_COND_RE` word-boundary bug breaks Room Arrival (`enter`) detection
In `src/games/evermore/script-model/block-units.ts` line 32 and `blocks.ts` line 45, the regexes end with a trailing `\b` and require a leading `\b` on `DUCT_EXIT_ARRIVAL`:
```text
/\b(WW_LANDING_|WINDWALKER_LOCATION|DOORWAY_ARRIVAL|CASTLE_DOORWAY_ARRIVAL|DUCT_EXIT_ARRIVAL|HUT_HOUSE_TO_ENTER|CAVE_ENTRANCE|CAVE_EXIT|PIPE_DEST|DUCT_SECTOR|DUCT_ENTRANCE_SECTOR|PYRAMID_ENTRANCE_SECTOR|WARP_RETURN)\b/
```
Because the actual symbol names have suffixes or prefixes, `\b` **rejects** them:
- `CAVE_ENTRANCE_ID`, `CAVE_EXIT_SECTOR_ID` (room `0x35` — 0 `enter` blocks!)
- `PIPE_DESTINATION_ID` (room `0x3e` — 0 `enter` blocks!)
- `OMNITOPIA_DUCT_EXIT_ARRIVAL` (rooms `0x00`, `0x42`, `0x43`, `0x44`, `0x45`, `0x54`, `0x7e` — 0 `enter` blocks!)
- `DUCT_ENTRANCE_SECTOR_ID` (room `0x48` — 0 `enter` blocks!)
- `WARP_RETURN_FLAG`, `WW_LANDING_SET_BEFORE_LOADING_FIRE_PIT_FROM_OW`
- Missing selector names altogether: `LOAD_EAST_CASTLE` (`0x19`, `0x74`), `PYRAMID_CURRENT_LEVEL` (`0x06`, `0x55`, `0x56`), `PRISON_CELL_EXIT_ID` / `PRISON_TOWN_EXIT` (`0x74`), and `DOORWAY_ARRIVAL` / `CASTLE_DOORWAY_ARRIVAL` when the branch uses `boss` or `shop` ops without `hasArrivalBody` (`0x11`, `0x29`).

Result: **only `20 / 40` selector-reading enter scripts emit `enter` blocks** (`48` blocks total). Meanwhile, `room_init` fragments whenever non-init blocks interleave (`365` `room_init` blocks across `126` enter scripts, avg `2.9`/room; up to `14` in `0x31`, `10` in `0x03`, `8` in `0x09`).

#### 4. `selectorWrites` path-history accumulation & conditional branch inflation
`decomposeExitPaths` (`src/games/evermore/script-model/transition-audit.ts` lines 218, 238) pushes *every* handshake write along a path into `selectorWrites` instead of keeping the final effective value (last-write-wins), and `paths()` splits one trigger across unrelated conditional branches that happen to write a handshake variable:
- **`0x73` Ivor Dog Maze (`38` coordinate collisions)**: `0x71`/`0x72` → `0x73` emits `41` exit groups for `20` physical holes because each hole has two paths (`sel=[]` vs `sel=[HUT_HOUSE_TO_ENTER=150]`).
- **Windwalker fire pits (`0x36` = 12, `0x3a` = 11, `0x39` = 11, `0x04` = 8, `0x46` = 6 collisions)**: paths duplicate identical landings with `[WW_LANDING=1, 0x237d=4, 0x237b=null, WW_LANDING=1]`.
- **Pyramid (`0x56` = 10, `0x58` = 2 collisions)**: `0x06` → `0x56`/`0x58` duplicates identical coordinates with `[0x2358=2]` vs `[0x2357=2]`.
- **`0x11` Ebon Keep (`8` collisions)** and **`0x51` Prehistoria Huts (`2` collisions)**: `0x39` enter redirect splits into 8 paths with different intermediate `WW_LANDING` states; `0x25:step-on#5` splits into `[Hut=7]` vs `[Hut=7, Hut=7]`.

Applying last-write-wins normalization alone drops raw groups `641 → 631`, entrances `591 → 581`, and collisions `189 → 177`; collapsing spurious branch duplicates eliminates dozens more.

#### 5. Unclassified door handshakes and source-side preamble ops (`316 / 641` dirty groups)
Of the `354` playable door exit groups (`exit_door` / `exit_conditional` / `exit_special`), **`66` are flagged dirty (`splitClean = false`)** — and in `exit_room` block segmentation, all `36` playable `exit_room` blocks with `excludedLines` have `exclKinds: []` (only branch `if`/`else` headers and one `sleep(16)` in `0x1a:step-on#1`). The `66` dirty playable doors break down cleanly into two gaps in `transition-audit.ts`:
- **Unclassified destination selectors & transition handshakes (`~56` groups)**:
  - `$7E:234C` (`1..5`) — **5** exits in `0x68` Crustacia outside (`step-on#6..10` → `0x30` Pirate ship cabins; missing subroom selector from `HANDSHAKE_CELLS`).
  - `$7E:24F7` (`169, 119, 146, -6`) — **4** exits in `0x1f`/`0x20`/`0x21` Dark Forest (`step-on` → `0x22` destination room index).
  - `$7E:23B9` (`1, 2, 3`) — **3** exits in `0x5e`/`0x5f` → `0x5d` Ebon Keep courtyard (`0x23b9 = ?` also in `0x06`).
  - `$7E:22EC:1` (`0/1`) — **3** exits (`0x35 step-on#2` → `0x59`, `0x7d step-on#1,10` & `#2,11` → `0x7c`).
  - `$7E:22EC:6` (`0/1`) — **3** exits (`0x08 step-on#1`, `0x0a step-on#9,#10` ↔ `0x0c`), plus `$7E:22F5:2 = 1` (`0x11 step-on#1` → `0x0d`).
  - `$7E:24FF..2505` + `$7E:22F8:3` — **2** exits (`0x43 b-trigger#3,#4` Omnitopia transporters).
  - `DOGGO_CLOSE = 0` (**8** exits: `0x0d step-on#0..3`, `0x4f step-on#19..21,#24`), `Unknown 'mids flag = 1` + `Dog/Boy unavailable` (**9** exits: `0x55`, `0x56`), `on bug legs = 1` (**6** exits: `0x17`), `Falling into a pit = 1` + `0x23db = 32/48` (**3** exits: `0x05`, `0x06`, `0x4f`), `0x2350 = 0` + `Dog unavailable = 0` (**4** exits: `0x30`, `0x68`), `Coming from north end` + `DESERT WRAP X?/Y?` (**2** exits: `0x0a`, `0x4f`).
- **Source-side state resets / story flags before `load_map` (`~10` playable groups)**:
  - `0x25` (`step-on#10,#11`) and `0x5c` (`step-on#1`): clear 16 Fire Eyes' village flags (`$22ef:7`, `$22f0:0..7`, `$22f1:0..2`, `0x2367`, `0x246f`, `0x2471`).
  - `0x06` (`step-on#1,#15,#26` clearing `$22e4:3..4`, `$22e0:1`; `step-on#16` writing `0x2381..2387` + `player_control`), `0x0a` (`Market timer expired = 0`), `0x3c` (`Volcano - Viper commander spawn? = 1`), `0x3e` (`$22ee:2 = 0`), `0x5c` (`Act1 Raptors fought = 1`), `0x65` (`Swamp leafpad activated = 1`).
- **`cutscene_transition` (`165 / 201` dirty) & `enter_redirect` (`85 / 86` dirty)**:
  - `cutscene_transition` mixes Ivor Dog Maze handshakes (`$7E:24B3`/`$24B5`/`$24B7` + `player_control`), Omnitopia duct hatches (`tilePair 0x23b9` + `call_async $92ded8`), and cutscene ops (`shake_screen`, `attribute_bit`, `apply_screen_layers`, `open_message_box`/`_transparent`, `call_id(Fade-in / start music)`).
  - `enter_redirect` walks from the `enter` script's entry point, pulling room-init work (`CHANGE_DOGGO`, `PACIFIED`, `0x2348`, `tilePair 0x23e9/0x23ed`, `attach_script`, `apply_screen_layers`) into `unknownPreOps`.

#### 6. `39` `load_map` transitions live inside `0x3F attach_script` hooks (unseen by door audit)
Neither `classifyRomScript` nor `audit.mts` follows script IDs passed to `0x3F attach_script` (operand `u16` script ID resolved via `ScriptRom.triggerScript()`), which hides **39 real `load_map` transitions**:
- **Escape / Wings hooks (`hookMask = 0x0001`)**: `11` shared global scripts (`0x5c`–`0x66`, `$92:D48B..$92:D4E9`) attached in Bugmuck (`0x16`, `0x17`), Dark Forest (`0x22`), Collosia (`0x23`, `0x24`, `0x28`, `0x29`, `0x2c`, `0x2d`), Gomi's Tower (`0x37`), Volcano (`0x3b`, `0x3c`), Omnitopia (`0x42`, `0x44`), Pyramid (`0x57`), and Swamp (`0x65`).
- **Pyramid Select-button character switch (`hookMask = 0x0001`)**: `$96:CCBC` (`0x06`), `$95:9062`/`$95:9342` (`0x55`), `$95:989B`/`$95:99DF` (`0x56`) — `14` `load_map`s swapping between Boy (`0x56`), Dog (`0x55`), and outside (`0x06`).
- **Boss-death room exits (`hookMask = 0x0200` / `0x0300`)**: `6` rooms exit *only* or primarily via boss death scripts:
  - `0x09` Nobilia Aegis → `0x0a` Nobilia market (`$97:BAFF`, `0x09` has no other exit!)
  - `0x2a` Collosia boss → `0x2b` Collosia outside (`$97:A445`)
  - `0x3f` Magmar → `0x53` Arrival in Antiqua (`$94:B7BD`, the *only* entrance to `0x53`!)
  - `0x46` Omnitopia Lab → `0x38` Jungle south (`$9B:C760`, ending credits warp)
  - `0x5c` Raptors → `0x51` Fire Eyes' huts (`$93:9078`, global `0x69`)
  - `0x6d` Aquagoth → `0x6c` Ivor well (`$97:E629`, `0x6d` has no other exit!)
- **Global script `load_map`s (`23` total in `0x59`–`0x69`)**: `0x59` Attract Mode (`4`), `0x5a` Credits (`7`), `0x5c`–`0x66` Escape (`11`), `0x69` Raptors victory (`1`).

### 2.3 Per-Exit Quality Rating (All 641 Exit Groups + Unseen Gaps)

Every detected exit group (`641` total) was scored against five criteria: `splitClean`, `exit_room` block resolved, `enterDirection !== null`, `exit_door`/`exit_conditional`, and mutual 1:1 geometric pairing:

| Grade | Criteria | Count | % of 641 | Breakdown by `ScriptReason` | By Region (`Pre / Ant / Got / Omn / Pod`) |
|---|---|---:|---:|---|---|
| **A** | Clean split + `exit_room` block + `enterDirection` + mutual 1:1 pair (`exit_door` / `exit_conditional`) | **236** | **36.8%** | `216` `exit_door`, `20` `exit_conditional` | `80 / 64 / 92 / 0 / 0` |
| **B** | Clean split + `exit_room` block, but non-1:1 / one-way / self-loop / `no-enterDir` / `cutscene_transition` / clean `enter_redirect` | **89** | **13.9%** | `35` `exit_door`, `17` `exit_conditional`, `36` `cutscene_transition`, `1` `enter_redirect` | `21 / 9 / 57 / 1 / 1` |
| **C** | `exit_room` block resolved, but `splitClean = false` (unclassified handshake or source preamble, `D4`) | **228** | **35.6%** | `60` `exit_door`, `4` `exit_conditional`, `2` `exit_special`, `162` `cutscene_transition` | `37 / 65 / 88 / 38 / 0` |
| **D** | `enter_redirect` room-init leakage (`85`) or missing `exit_room` block from folded call / cap (`3` `cutscene_transition` + `11` `enter_redirect` overlaps) | **88** | **13.7%** | `85` `enter_redirect`, `3` `cutscene_transition` | `13 / 18 / 41 / 9 / 7` |
| **F** *(gaps)* | `exit_room` block without `ExitSectionMeta` (`targetMap = -1`) or completely unseen `0x3F attach_script` `load_map` | **51** *(12 + 39)* | *(outside 641)* | `12` no-meta `exit_room` (`0x14`, `0x37`, `0x46` ×2, `0x4a` ×8) + `39` `attach_script` | — |

**Takeaway:** **Omnitopia (`0` Grade A)** and **Podunk (`0` Grade A)** have zero Grade-A exits today (Omnitopia ducts/transporters are all Grade C/D due to `tilePair 0x23b9` + `call_async $92ded8` and `$7E:24FF..2505`), while **Prehistoria (`53%` A)**, **Antiqua (`41%` A)**, and **Gothica (`33%` A)** already have `236` ready-to-shuffle Grade-A doors. Fixing `D2` + `D4` promotes most of Grade C (`228` exits) directly into Grade A/B.

### 2.4 Exits to Improve (Actionable Inventory)

Grouping all non-A exits (`405` exit groups + `51` Grade-F gaps) by the concrete fix required:

| Priority Cluster | Affected Exits (Rooms / Scripts) | Exits Improved | Fix |
|---|---|---:|---|
| **1. Unclassified playable door handshakes** | `0x68 step-on#6..10 → 0x30` (`$7E:234C=1..5`), `0x1f`/`0x20`/`0x21 → 0x22` (`$7E:24F7`), `0x5e`/`0x5f → 0x5d` (`$7E:23B9=1..3`), `0x35`/`0x7d` (`$7E:22EC:1`), `0x08`/`0x0a ↔ 0x0c` (`$7E:22EC:6`), `0x11 → 0x0d` (`$7E:22F5:2`), `0x43 b-trigger#3,#4` (`$7E:24FF..2505`, `$22F8:3`), `0x0d`/`0x4f` (`DOGGO_CLOSE=0`), `0x55`/`0x56` (`Unknown 'mids flag=1`), `0x17` (`on bug legs=1`), `0x05`/`0x06`/`0x4f` (`Falling into a pit=1`, `0x23db`), `0x30`/`0x68` (`0x2350=0`), `0x0a`/`0x4f` (`DESERT WRAP`) | **~56** Grade C playable doors → A/B | `D4` |
| **2. Source-side resets & cleanup in playable doors** | `0x25 step-on#10,#11` & `0x5c step-on#1` (16 FE village flags), `0x06 step-on#1,#15,#16,#26` (`$22e4:3..4`, `$22e0:1`, `0x2381..2387`, `player_control`), `0x0a step-on#6,#7` (`Market timer`), `0x3c step-on#0`, `0x3e step-on#8`, `0x5c step-on#0`, `0x65 step-on#28` | **~10** Grade C playable doors → A/B | `D4` |
| **3. Dog Maze & Metroplex `cutscene_transition` doors** | `30` rooms (`165` dirty groups): led by Ivor Dog Maze `0x71` (31), `0x73` (20), `0x72` (10) via `$7E:24B3`/`24B5`/`24B7`; Omnitopia ducts `0x48` (14), `0x42` (3), `0x00` (2), `0x44` (2), `0x54` (2), `0x7e` (1) via `tilePair 0x23b9` + `call_async $92ded8`; Volcano pipes `0x3d` (11); Windwalker pits `0x04`/`0x36`/`0x39`/`0x3a` (9 each); `0x74` (5) | **165** Grade C `cutscene_transition` → B (or A for Dog Maze/ducts) | `D4` |
| **4. Spurious `selectorWrites` branch duplicates** | `0x71`/`0x72 → 0x73` (41 groups for 20 holes), `0x06 → 0x56`/`0x58`, Windwalker `0x04`/`0x36`/`0x39`/`0x3a`, `0x39 → 0x11`, `0x25:step-on#5 → 0x51` | Collapses duplicate groups & phantom collisions (`189 → <80`) | `D3` |
| **5. Missing `exit_room` blocks & `ExitSectionMeta`** | `13` exit groups with `hasBlock: false` (`0x1b step-on#5`, `0x71 step-on#21` ×2, `0x1d`/`0x22`×4/`0x43`/`0x46`×2/`0x7c`×2 `enter#-1`); plus `12` no-meta `exit_room` blocks (`0x14 enter`, `0x37 step-on#2`, `0x46 enter` ×2, `0x4a b-trigger#0..7`) | **25** Grade D/F broken exits → B/C | `D2` |
| **6. `enter_redirect` room-init leakage** | `44` enter scripts (`85` dirty groups): led by `0x39` (14), `0x36` (6), `0x3a` (6), `0x22` (4), `0x31` (3), `0x46` (3), `0x4d` (3) | **85** Grade D `enter_redirect` → B | `D4` |
| **7. Unseen `0x3F attach_script` transitions** | `11` Escape/Wings hooks (`0x5c`–`0x66`), `14` Pyramid Select-switch (`0x06`/`0x55`/`0x56`), `6` Boss-death exits (`0x09→0x0a`, `0x2a→0x2b`, `0x3f→0x53`, `0x46→0x38`, `0x5c→0x51`, `0x6d→0x6c`) | **39** unseen Grade F transitions surfaced | `D5` |

---

## 3. Is Exit ↔ Entrance 1:1? (Full World Topology)

**Short answer: No — Evermore is ~65% classic 1:1 coupled doors, with ~35% divided between genuine non-1:1 mechanics and fixable detector artifacts.**

To test 1:1 pairing empirically across all `555` trigger-based exit groups (`step-on` + `b-trigger`), each exit `A → B` landing at 8px tile `(tileX, tileY)` was compared against every reverse trigger `B → A` whose map rect in 8px SVG space is `[(x1 - offX) * 2, (y1 - offY) * 2] .. [(x2 - offX) * 2, (y2 - offY) * 2]` ([../rooms-map-coordinates.md](../rooms-map-coordinates.md)):

| Topology Class (Trigger Exit Groups) | Exit Groups | % of 555 | What It Represents |
|---|---:|---:|---|
| **Exact 1:1 mutual bidirectional pairs** | **362** (`181` pairs) | **65.2%** | Both directions land within `≤ 14` 8px tiles of each other's trigger rect (`0x33`↔`0x34`, towns, caves, huts, dungeon doors) |
| **Close bidirectional, asymmetric** | **107** | **19.3%** | `0x71`/`0x72`→`0x73` split artifacts (`21`), `0x06`/`0x55`→`0x56`/`0x58` (`9`), Windwalker hub cross-links (`16`), Metroplex `0x48` (`11`), `0x74` unmerged `#26..31` (`5`), Dark Forest `0x22` (`9`), plus real shared-doorway asymmetries (`0x25`↔`0x51`, `0x7b`/`0x7c`↔`0x7d`, `0x35`↔`0x69`) |
| **Far bidirectional (selector-paired / offset)** | **37** | **6.7%** | `0x48` Metroplex ducts (`12` exits all using dummy `(15, 17)` + `$7E:24FD`), `0x3d`↔`0x3e` Volcano pipe chutes (`13`), Windwalker→`0x46` (`4`), desert pits `0x05`/`0x06`→`0x2f` (`2`), `0x52`↔`0x69` (`2`), `0x24`→`0x29` (`1`), `0x63`→`0x62` (`1`), `0x7b`→`0x74` (`1`), `0x7d`→`0x7c` (`1`) |
| **True one-way trigger exits** | **22** | **4.0%** | Cutscene/arena/chute/elevator warps: `0x0a→0x09` (×2), `0x0b→0x4d`, `0x18→0x67`, `0x1a→0x78`, `0x1e→0x1d`, `0x23→0x28→0x29`, `0x43→0x00/0x44/0x47`, `0x48→0x4a`, `0x49→0x48`, `0x5c→0x25`, `0x6b→0x4b→0x6d`, `0x74→0x79` (×5), `0x79→0x6e` |
| **Self-room transitions (`A → A`)** | **27** | **4.9%** | `0x3c` Volcano first chamber (`16`), `0x7d` castle interior stairs (`3`), Windwalker self-landings (`0x04`, `0x36`, `0x39`, `0x3a` ×2 each) |
| **Enter-script redirects** *(separate pool)* | **86** | *(n/a)* | Intro/outro/credits/boss-warp/debug redirects inside `enter` scripts |

### 3.1 Cardinality Anomalies (`1:N` Exits & `N:1` Entrances)

- **Triggers with `1:N` exit groups (`79` triggers)**:
  - **Legitimate multi-target triggers**: `0x04:step-on#1` (Windwalker flight menu: `9` targets), `0x35:step-on#1` (shared Cave 3/5 exit), `0x7c:step-on#8` (`LOAD_EAST_CASTLE` north gate), `0x7d` shared interior exits (`HUT_HOUSE_TO_ENTER`), `0x22` Dark Forest random maze (`step-on#0..16`), `0x0a:step-on#6,#7`, `0x1a:step-on#1`.
  - **Spurious splits from `D3` bug**: `0x06:step-on#6,#7,#16..19` and `0x71`/`0x72` holes duplicate the *same* destination `(map, x, y)` twice.
- **Entrances with `N:1` sources (`29 / 591` entrances; `562` are `1:1`)**:
  - **`17` same-room multi-trigger**: separate physical triggers in one room intentionally land on the same pad — e.g. `0x74` `step-on#26..31` → `0x12`/`0x7b`/`0x79` (`5` triggers each), `0x3d` pipe chutes → `0x3e`, `0x22` Dark Forest maze → `0x1f`/`0x20`/`0x21`.
  - **`12` multi-room convergence**: multiple rooms land at one spot (`0x04`/`0x36`/`0x39`/`0x3a` → Windwalker pads; `0x05`/`0x06` → `0x2f` Horace's camp; `0x25`/`0x5c` → `0x38` Jungle south; `0x38`/`0x5c` → `0x25` Fire Eyes' village; `0x1f`/`0x20` → `0x22` Dark Forest).
- **Missing walk-in direction (`enterDirection === null`)**: `45` trigger exit groups (`68` total including `enter_redirect`), mostly one-way falls, transporters, and Windwalker landings.
- **Room connectivity endpoints**:
  - `0` outgoing trigger/enter exits (`4`): `0x15` (unused Brian's room), `0x61` (opening scene), `0x09` (exits via boss-death `attach_script`), `0x6d` (exits via boss-death `attach_script`).
  - `0` incoming trigger/enter entrances (`4`): `0x15` (unused), `0x31` (boot start), `0x61` (boot/intro), `0x53` (entered via `0x3f` Magmar boss-death `attach_script`).

---

## 4. Enter-Script Invariant Audit Summary (`126 / 127` Rooms)

Only `0x15` (Brian's test room) has no enter script. Across the `126` present enter scripts:

| Invariant / Handshake | Present | Missing | Notes |
|---|---:|---:|---|
| Checks `IN_ANIMATION` (`$7E:22EB:5`) | 121 | 5 | Missing only in cutscene/boot maps `0x02`, `0x1d`, `0x31`, `0x32`, `0x61` |
| Checks `CHANGE_MUSIC` (`$7E:238D`) | 120 | 6 | Enter scripts skip `music()` when `0` |
| Sets `PACIFIED` (`$7E:23BF`) | 114 | 12 | Missing rooms rely on caller state |
| Sets `CHANGE_DOGGO` (`$7E:2443`) | 84 | 42 | **Cross-act hazard** (e.g. `0x63` Ivor trailers lacks Poodle) |
| Sets `MAP_PALETTE_INDEX` (`$7E:2437`) | 19 | 107 | Overridden in `0x74`, `0x18`, etc. — must reset to `0` on crossed exit |
| Sets `CURRENCY_CURRENT` (`$7E:2348`) | 16 | 110 | **Cross-act hazard** (most towns/caves omit it) |
| Sets `music_volume` (`0x86`) | 15 | 111 | Huts (`0x51`) dim to `39%` and rely on exits to restore `100%` |
| Touches `BOY/DOG_UNAVAILABLE` (`$7E:2261`) | 34 | 92 | Split dungeons (`0x06`/`0x55`/`0x56`, `0x71`–`0x73`, `0x4b`, `0x19`/`0x1a`) |

---

## 5. Prioritized Fix Queue (`D1`–`D7`) & Log

| ID | Task | Owner File(s) | Target Metric (Done = 🟩) | State |
|---|---|---|---|---|
| **D1** | Fix `ARRIVAL_COND_RE` / `INIT_COND_RE` word boundaries + add `LOAD_EAST_CASTLE`, `PYRAMID_CURRENT_LEVEL`, `PRISON_CELL_EXIT_ID`, `PRISON_TOWN_EXIT` | `src/games/evermore/script-model/block-units.ts`, `blocks.ts` | `40 / 40` selector-reading enter scripts emit clean `enter` blocks (`0` missed hubs) | 🟥 |
| **D2** | Unfold/inspect folded calls (and folded-parent calls) containing `load_map`; traverse `fact.k === 'start'` threads in `paths.ts` and raise/bypass `MAX_PATHS = 256` & `mergedScript` line-cap truncation around exits | `block-units.ts`, `merged.ts`, `paths.ts` | `740 / 740` room `load_map`s covered by `exit_room` blocks; `0` blocks with `targetMap = -1` | 🟥 |
| **D3** | Normalize `selectorWrites` to last-write-wins + collapse spurious conditional branch duplicates | `transition-audit.ts` | Eliminate phantom collisions (`0x73`, fire pits, `0x56`/`0x58`, `0x11`, `0x51`) | 🟥 |
| **D4** | Classify remaining door handshakes (`$7E:234C`, `$7E:23B9`, `$7E:24B3`/`24B5`/`24B7`, `$7E:24F7`, `$7E:22EC:1`/`6`, `$7E:22F5:2`, `$7E:24FF..2505`, `$22F8:3`, `DOGGO_CLOSE`, etc.) & source preamble/cleanup ops; separate `enter_redirect` room init | `classify.ts`, `line-usage.ts`, `transition-audit.ts` | `~100%` clean split on playable door exits (`354 / 354`) | 🟥 |
| **D5** | Walk `0x3F attach_script` (`0x0001` Escape/Select, `0x0200`/`0x0300` Boss Death) in graph & audit | `world-graph.ts` (`🟩`), `transition-audit.ts`, `tools/script-classify/audit.mts` | `39` attached-script `load_map`s surfaced in `WorldGraph` (`19` `escape_hook`, `14` `character_switch`, `6` `boss_death_exit`); still open in `audit.mts` | 🟨 |
| **D6** | Geometric + selector-aware 1:1 door-pair matcher, cutscene-chain tracer, visual **🌐 World** tab, & `npm run door:graph` dumper | `script-model/world-graph.ts`, `world-tab/`, `tools/door-graph/dump.mts` | **Done:** `127` rooms, `676` edges, `612` entrances, `184` 1:1 pairs, `50` cutscene chains, interactive SVG tab + JSON/MD/HTML dumper | 🟩 |
| **D7** | Phase 1 Decoupled Portal PoC (`tools/open-evermore/demos/`) | `tools/open-evermore/` | Two `0x51` huts + one cross-act door proven in MesenCE | 🟥 |

### Log

| Date | Version | What |
|---|---|---|
| 2026-12-07 | `v0.522.0` | [Door walk](door-walk.md) §1.1 cheats: teleport onto the trigger (step-on gate forced), run a trigger by id (step-on table pointed at it), skip first-visit scenes, Dog alone; 87 of the 108 untested exits now walked, 21 left with reasons |
| 2026-12-07 | `v0.516.0` | [Door walk](door-walk.md): 786 exit triggers walked headless (272 OK, 22 no control, 19 trapped, 16 bounced; 61 untestable on a fresh save), exit × entrance matrix with and without hygiene (music: 113 / 216 wrong songs without, 5 with), hygiene now writes the arrival's own walk-in direction (9 arrivals fixed) |
| 2026-12-07 | `v0.517.0` | [Door contract](door-contract.md): `buildDoorContract` splits every connection into exit part and entrance part and lists what the next room needs (121 doors miss `IN_ANIMATION`, hub selectors go stale; every room restarts or starts its music); hygiene is one op list shared by the randomizer and the World tab; World tab Debug **Doors** lens (206 ok / 62 fixable / 215 broken / 91 not walked / 332 not doors) from the walk's `door-walk.json`; Scripts tab marks both parts; Map Atlas is the World tab's default view |
| 2026-12-07 | `v0.516.1` | [Pool decisions](pool-decisions.md): `walk-classify.mts` decides every transition as exit and entrance (exits: 296 keep, 331 remove, 93 cutscene, 36 fix, 150 unverified; entrances: 275 keep, 91 fix, 29 cutscene) |
| 2026-12-05 | `v0.491.0` | Added `buildWorldGraph` (`script-model/world-graph.ts`), visual **🌐 World** tab (`src/games/evermore/world-tab/`), and `npm run door:graph` CLI dumper/HTML visualizer (`tools/door-graph/dump.mts`): `127` rooms, `676` edges, `612` entrances, `184` 1:1 pairs, `50` cutscene chains (`D6` 🟩, `D5` 🟨) |
| 2026-12-05 | `v0.490.1` | Moved progress report to `docs/door-randomizer/` with `README.md`; full-ROM baseline (`127` rooms, `2,396` scripts, `641` exit groups, `591` entrances, `181` 1:1 door pairs); documented `D1`–`D7` |
| 2026-12-07 | `v0.518.0` | [Door fixes](door-fixes.md): all 437 trigger doors extracted (shared `load_map`s coalesce, `0xA4`-reached sites belong to the trigger); chaos mode adds a per-arrival fix (IN_ANIMATION, carry, signal reset, Dog/Boy control, landing cascade) or keeps the connection vanilla; `npm run door:test-fixes` tests each plan in the game. US: 343 ok / 27 fixable / **0 broken** / 146 vanilla / 58 unmeasured / 332 not doors (was 206 / 62 / 215 / — / 91 / 332); World tab shows FIX lines and the fix test |
