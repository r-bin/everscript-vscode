# Lava in Secret of Evermore — Analysis & Preset Guide

Reference for Volcano Core lava (`rooms 0x3b, 0x3c, 0x3d, 0x3f, 0x52`), why generic smooth/glowing lava reads as "AI", what the real 1995 game actually does, and the exact specifications for all presets available in the Fluids plugin dropdown.

## 1. Exact Vanilla Volcano Core Palette & Readability Rules

Measured from the US ROM (`fam 198`, `200`, `208` in `src/games/evermore/maps`) and the rendered Volcano Core map:

| Element | Measured Median Hex / RGB | Role in Readability |
|---|---|---|
| **Open lava lake** | `#C16929` `(193, 105, 41)` *(RGB555 `192, 104, 40`)* | >98% flat, calm, muted **terracotta-orange** — acts as *negative space* |
| **Bubble highlight** | `#E7BC75` `(231, 188, 117)` | Warm sandy-apricot crest, never neon yellow or pure white |
| **Bubble shadow / rim** | `#A2541F` `(162, 84, 31)` | Soft burnt-sienna base, barely darker than the lake |
| **Walkable basalt** | `#200300` `(32, 3, 0)` *(p90 `#411D18`)* | Near-black espresso scales — pops effortlessly against `#C16929` |
| **Greenish-grey ledges** | `#424439` `(66, 68, 57)` | Muted olive-slate that harmonizes with earthy terracotta |

**Key room families:**
- `0x3b` Volcano second chamber (`fam 198`, `200`)
- `0x3c` Volcano first chamber (`fam 200`)
- `0x3d` Volcano pipe maze (`fam 208`)
- `0x3f` Volcano boss chamber (`fam 200`, `208`)
- `0x52` Volcano top (`fam 198`, `208`)

Note: in the ROM's `fam 200`/`208` sub-palettes, indices 8–14 carry the molten ramp (`#942100 → #9c4200 → #b55200 → #ce6308 → #e77b10 → #ff8c18 → #ff9c10`, plus `#ffd600` in `fam 208`).

## 2. Why Generic / "AI" Lava Looks Wrong

Three visual tells clash immediately with *Secret of Evermore*'s crisp 1995 pixel art:

1. **Smooth airbrushed vertical gradient** — zero convection texture, cooling skin, or palette discipline.
2. **Soft, perfectly circular yellow glow rings** — anti-aliased neon halos floating on a flat field instead of stepped blisters or low-relief magma domes.
3. **Unbroken neon orange-yellow saturation** — breaks the dusty earthy terracotta harmony of Prehistoria's basalt scales and olive ledges.

## 3. Round 1 (Dramatic Nighttime Crusts) vs. True Original

A first batch of 10 styles explored dramatic volcanic eruption looks (`V01–V10`). Comparing them honestly against the true original Volcano Core map revealed a decisive rule: **vanilla Evermore lava is a calm, daylight-lit terracotta sea, not a dark nighttime eruption.**

| Style Family | Readability vs. `#200300` Basalt | Terracotta Harmony | Calm / Low Noise | Verdict |
|---|---|---|---|---|
| **Round-1 Dramatic (`V02, V06, V08, V10`)** | Weak (dark crust merges with walkways) | Too dark / cool | High contrast | Great boss-pit mood, **fails vanilla readability** |
| **Round-1 Hot (`V01, V03, V05, V09`)** | Good | Too saturated / bright | Moderate–high | Exciting action feel, **far louder than vanilla** |
| **Round-2 Vanilla-Calibrated (`V11–V20`)** | **Excellent** | **Exact `#C16929` anchor** | **Calm & restrained** | Preserves instant bridge readability while eliminating the "AI" feel |

The Fluids plugin includes **all 10 Round-2 recommendations (`V11–V20`)** plus the strongest Round-1 dramatic alternatives (`V01`, `V03`, `V05`, `V08`, `V09`) and `'vanilla'` pass-through.

## 4. Dropdown Preset Catalog (Default: `v20`)

| ID | Label | Axis | Grid | Description |
|---|---|---|---|---|
| `vanilla` | Vanilla (Unmodified) | Original | Native | Leaves game frames untouched |
| `v20` | **V20 — Painterly HD-2D Volcanic Lake *(default)*** | Remaster Sweet Spot | Half-SNES (`2×`) | Anchored on `#C86E2C`; combines calm convection swells, faint cooling skin threads, SE directional ledge drop-shadows, gentle meniscus bounce, understated blisters, and sparse quiet sparks |
| `v11` | V11 — Vanilla Terracotta + SNES Grain | Pure Evermore | SNES (`1×`) | Exact RGB555 `#C06828` base with quiet ±1–2 step mottling, 1-texel rust contact edge, and tiny `#E8BC74` blisters |
| `v12` | V12 — Vanilla HDMA Depth & Slow Currents | Upgraded Vanilla | SNES (`1×`) | Subtle top-to-bottom depth shift, restrained horizontal scanline shimmer, and lazy low-contrast currents |
| `v13` | V13 — Thick Viscous Swells | Classic Squaresoft | SNES (`1×`) | Tight 6-color muted palette (no black, no white), broad pillowy swells, and 3–5 texel dome blisters |
| `v14` | V14 — Shoreline-Rimmed Terracotta Pool | Readability First | SNES (`1×`) | Serene matte pool with concentric ripples, crisp 2–3 texel oxidized-rust collar, and directional top-left ledge drop-shadows |
| `v15` | V15 — Subsurface Convection Glow | Evermore × Real | SNES (`1×`) | Broad slow thermal blooms pulsing gently under semi-opaque terracotta skin plus sparse 1-texel sparks |
| `v16` | V16 — Calm Molten Silt & Slag Flecks | Geological Evermore | SNES (`1×`) | ~82% clean warm terracotta / ~18% crisp burnt-brown slag flakes drifting across pools and collecting in coves |
| `v17` | V17 — Real Daylight Lava Lake | Real (Calm) | Native | Erta Ale / Halemaʻumaʻu daylight aesthetic: silky terracotta lava laced with delicate stretching reddish-brown skin threads |
| `v18` | V18 — Real Fresh Molten Pahoehoe Sheet | Real (Viscous Flow) | Native | Heavy matte-terracotta liquid folds deflecting smoothly around islands with dark-rust cooling creases |
| `v19` | V19 — Thermal Haze & Soft Blisters | Real Upgraded Vanilla | Native | Dusty `#C26929` magma with fine viscous grain, low-relief burbling blisters, and fading concentric ripples |
| `v01` | V01 — Classic Crusted Magma *(Dramatic)* | Round-1 SNES | SNES (`1×`) | High-contrast 8-color swirling molten pillows with dark crimson seams |
| `v03` | V03 — HDMA Heat-Wave & Pixel-Boil *(Dramatic)* | Round-1 SNES | SNES (`1×`) | Bright fiery lake with scanline wobble, vertical depth banding, and stepped pixel blisters |
| `v05` | V05 — Pixel Pahoehoe Ropy Flow *(Dramatic)* | Round-1 Hybrid | SNES (`1×`) | Braided dark-crested ropy folds glowing incandescent in the troughs |
| `v08` | V08 — Real Kilauea Pahoehoe *(Dramatic)* | Round-1 Real | Native | Dark silvery-charcoal basaltic skin torn by jagged blackbody incandescent cracks |
| `v09` | V09 — Real Viscous Magma River *(Dramatic)* | Round-1 Real | Native | Active Etna-style crimson/amber streaming shear streaks carrying dark clinker rafts |

## 5. Top Picks

- **Default / Best overall:** **V20** (`Painterly HD-2D Volcanic Lake`)
- **Most faithful 16-bit upgrade:** **V14** (`Shoreline-Rimmed Terracotta Pool`) or **V12** (`HDMA Depth & Slow Currents`)
- **Most convincing calm real lava:** **V17** (`Real Daylight Lava Lake`) or **V18** (`Real Fresh Molten Pahoehoe Sheet`)
- **Dramatic boss-room alternative:** **V05** (`Pixel Pahoehoe Ropy Flow`) or **V09** (`Real Viscous Magma River`)
