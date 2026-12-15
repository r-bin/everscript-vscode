# Missing sprites: progress

Back to [README.md](README.md). Update this page whenever a reconstruction changes state.

Legend: 🟩 tested and working (all 4 gates passed) · 🟨 in progress / previewed / compiled, awaiting final review or in-game polish · 🟥 open · — not applicable

`✦` marks AI-reconstructed entries.

## 1. Act 0 Dog — Ever Pupper (`characters/dog_forms/act0.json`)

Dossier: [ever-pupper.md](ever-pupper.md).

| Item | Target facing | Frames | Info score | Tile budget | Preview | Compiled (OE) | In-game | Status | Notes |
|---|---|---:|---:|---|---|---|---|---|---|
| `act0_idle` ✦ | North | 1 | 9/10 | `2L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | Vanilla `south` reuses `north` (`act0_idle_north_0`, visually South) |
| `act0_walk` ✦ | North | 4 | 9/10 | `2L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | Vanilla `south` reuses `north` (`act0_walk_north_0..3`, visually South); reworked 4-phase leg stride & centering |
| `act0_bark` ✦ | North + wire `slot_14` | 2 (1 new + idle) | 8.5/10 | `2L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | Vanilla `south` reuses `north` (`act0_bark_north_1`, visually South); `act0.json` `slot_14` points to Act 1 `bark` |
| `act0_run` ✦ | South | 4 | 8/10 | `2L+0S` | 🟩 | 🟩 | 🟩 | 🟩 | Verified N/S in-game; vanilla `south` previously `{ "same_as": "east" }` |
| `dog_forms/act0` `menu_sprite` | West (existing) | 0 new | 9/10 | 0 new | 🟩 | 🟩 | 🟨 | 🟨 | Vanilla `menu_sprite` is `null`; wire existing `dog/act0_idle_west_0` |
| `act0_eating` | North & South | 2 each | 7/10 | `2L+4S` / `2L+0S` | 🟥 | 🟥 | 🟥 | 🟥 | Low priority: Podunk intro cutscene plays horizontally; `north`/`west` visually W, `east`/`south` visually E |
| `idle_wait` (`sit`) | N, S, E, W | 1 each | 7/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_sit` ✦ (4/4 unique facings) |
| `steered_still` (`sleep`) | `any` | 2 | 7/10 | `2L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_sleep` ✦ (1-way `any`) |
| `sniff` (`slot_9`) | N, E, S, W | 2–3 each | 7.5/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟩 | 🟨 | `act0_sniff` ✦ (reworked `4L+0S` W/E with intact tail, locked hindquarters, calm ping-pong, grounded N/S) |
| `sniff_look_around` (`slot_10`) | N, E, S, W | 4 each | 7.5/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟩 | 🟨 | `act0_sniff_walk` ✦ (reworked `4L+0S` W/E 4-leg quadruped gait, lowered N head, grounded N/S) |
| `knockback` | N, E, S, W | 1 each | 7/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_knockback` ✦ (4/4 unique facings) |
| `slot_3` (`dodge`) | N, E, S, W | 1 each | 7.5/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_dodge` ✦ (reuses `act0_attack_0` brace frame) |
| `attack_0..3` | N, E, S, W | 5 each | 7/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_attack_0` ✦ (4/4 unique facings) |
| `idle_wait_2` (`Idle Fidget`) | N, E, S, W | 2 each | 7/10 | `2L+0S` / `4L+0S` | 🟩 | 🟩 | 🟨 | 🟨 | `act0_idle_wait_2` ✦ (ear-scratch, 4/4 unique facings) |

## 2. Log

| Date | What |
|---|---|
| 2026-12-14 | Audited `characters/dog_forms/act0.json`, all `act0_*` animations, metasprite bounds, and `dog_act0` palette against `act1`–`act4`. Created dossier and tracker. |
| 2026-12-14 | Synthesized 10 Ever Pupper frames (`act0_idle` N, `act0_walk` N0..3, `act0_bark` N1, `act0_run` S0..3) at `2L+0S` in `dog_act0` palette; compiled via Open Evermore (`0` errors, `0` warnings, round-trip passed); verified 4/4 unique facings decoded from compiled ROM and booted 900 frames into Podunk (`0x61`). |
| 2026-12-14 | Reworked `act0_walk` North (fixed 2px horizontal jump, unflipped saddle, ground-anchored shadow, 4px alternating hind-leg push-back/kick-up stride) and centered `act0_idle` North; marked `act0_run` N/S `🟩` after in-game review. |
| 2026-12-14 | Completed all remaining 8 Act 0 Dog animations (`act0_sleep`, `act0_sit`, `act0_idle_wait_2`, `act0_knockback`, `act0_dodge`, `act0_attack_0`, `act0_sniff`, `act0_sniff_walk`) and packaged the full 15-slot patch as Open Evermore demo `tools/open-evermore/demos/ever_pupper/` (`0` Act 1 fallbacks, 4/4 unique facings on all 14 directional slots). |
| 2026-12-14 | Pixel-art rework of weak/unreadable `ever_pupper` animations (`act0_sleep`, `act0_sit` N/S/W/E, `act0_idle_wait_2` N/S/W/E, `act0_knockback` N/S, `act0_attack_0` S + `act0_dodge` S, `act0_sniff` N/S, `act0_sniff_walk` S); verified on 4x audit sheet (`out/missing-sprites/previews/ever-pupper-audit-rework.png`) and re-imploded cleanly via Open Evermore (`0` errors, `--random 7` + Asar SHA-1 match). |
| 2026-12-14 | Fixed MesenCE VRAM 16x16 slot exhaustion during side-sniffing while walking (`act0_sniff` W/E cycling 4 `16x16` blocks every 4 ticks alongside walking Boy dropped `tl`/`tr` chunks and collided with HUD tiles `$80`/`$82`); repacked `act0_sniff` W/E and `act0_sniff_walk` W/E into `2H` (`32x16`, 2 `16x16` chunks per frame, `136` total blocks) and verified clean `OAM` and rendering on frame `879` in MesenCE. |
| 2026-12-14 | Shared the hindquarters `right` `16x16` block across `act0_sniff` W/E `ai_0..2` (`134` total blocks) so head-sweep frames upload only `1` new `16x16` block per frame; eliminated the remaining `f=1418` `DUP16` collision (`0` OAM/VRAM anomalies across the full MesenCE leash stress loop). |
| 2026-12-15 | Identified and fixed the true root cause of the hold-R sniff-walk crash: `$7E:97A9` (`TIER2_TILE_SLOT_LOOKUP`, `4,783` bytes before `$7E:AA58`, `4,975` bytes before `$7E:AB18` `VRAM_TILE_LRU_PREV`) overflowed into the 96-slot 16×16 LRU chain for custom block IDs `>= 4975`. Added automatic `$7E:CE00..$7E:FFFD` relocation of the 5 Bank-`$80` operands for grown `sprite_blocks_16`/`_8` in Open Evermore (`sprite-blocks.mts` + `map/us.json`). Reworked `act0_sniff` (restored `4L+0S` full tail W/E, locked hindquarters/paws, calm `sleep 7/8` ping-pong, grounded N/S `y=+1..+5`) and `act0_sniff_walk` (`4L+0S` 4-phase quadruped leg cycle W/E, lowered N head, grounded N/S), upgraded `verify.lua` with `lru_16x16_intact`, verified 1,850 frames in MesenCE (`minTotalLru=96`, `cycles=0`, `badDma=0`), and rated all 12 custom animations in `ever-pupper.md` §9. |
