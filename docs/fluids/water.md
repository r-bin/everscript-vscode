# Water in Secret of Evermore — Analysis & Preset Guide

Water is the **most common fluid in *Secret of Evermore***, appearing across Prehistoria, Antiqua, and Gothica in coastal shores, rivers, oasis pools, fountains, palace ponds, and submerged chambers.

## 1. ROM Families & Representative Rooms

Measured from the US ROM via `maps.decodeRoom` and `maps.buildRoomCgramPalettes`:

- **Primary water family (`fam 31`)** — shared across outdoor water maps:
  - Deep-to-bright cerulean ramp: `#21396b → #21427b → #214a8c → #21529c → #295aa5 → #3163ad → #316bbd → #3173ce` (plus foam highlight `#5a73a5`).
- **Additional water families:** `fam 56` (Nobilia palace grounds `0x0b`), `fam 253` (Nobilia fountain `0x4c`), `fam 137` (Dark Forest save pond `0x21`), `fam 325` (Aquagoth chamber `0x6d`), `fam 308` (Volcano path river `0x69`).
- **Rooms:** `0x04`, `0x05`, `0x06`, `0x07`, `0x0b`, `0x1f`, `0x21`, `0x2f`, `0x4c`, `0x4f`, `0x53`, `0x5a`, `0x68`, `0x69`, `0x6b`, `0x6d`.

## 2. Design Principles

1. **Preserve the calm cerulean value** — Evermore's sandy beaches (`#8c846b`), stone walls (`#635a52`), and dark forest banks sit cleanly beside mid-dark cerulean (`#295aa5`). Overly bright neon cyan washes out wading characters and white UI chrome.
2. **Shoreline clarity** — a crisp 1–3 px shallow turquoise band + soft foam meniscus + top-left drop shadow separates raised banks, piers, and bridges immediately.
3. **Subtle motion** — slow horizontal wave shimmer, faint refracted sunlight caustics, and low-contrast depth variation keep the water alive without turning busy behind sprites during combat.
4. **Wading compatibility** — keeps colors calm enough for half-submerged sprites (`docs/map-format/wading.md`) if a mod enables collision nibble `0x0400`.

## 3. Dropdown Preset Catalog (Default: `water-hd2d-lake`)

| ID | Label | Axis | Grid | Description |
|---|---|---|---|---|
| `vanilla` | Vanilla (Unmodified) | Original | Native | Leaves game frames untouched |
| `water-hd2d-lake` | **HD-2D Cerulean Lake *(default)*** | Remaster Sweet Spot | Half-SNES (`2×`) | Anchored on `fam 31` `#295aa5`; combines calm teal shallows near banks, subtle moving caustics, SE bank drop-shadows, gentle white foam meniscus, and soft glint flecks |
| `water-vanilla-grain` | Vanilla Cerulean + Subtle Grain | Pure Evermore | SNES (`1×`) | Exact `fam 31` palette with gentle animated surface variation and quiet shoreline darkening |
| `water-evermore-ripples` | Classic 16-Bit Wave Ripples | Classic Squaresoft | SNES (`1×`) | Crisp 6-color SNES ramp with Bayer-dithered undulating wave bands and tiny animated glint pixels |
| `water-shore-shadows` | Shoreline-Rimmed Pool & Foam | Readability First | SNES (`1×`) | Serene deep cerulean interior with crisp shallow cyan shelf, gentle foam edge, and directional bank drop-shadows |
| `water-sun-caustics` | Sunlit Caustics & Shallows | Evermore × Real | Half-SNES (`2×`) | Warm-lit Voronoi caustic net shimmering across calm turquoise-blue water |
| `water-deep-cobalt` | Deep Cobalt River | Moody | Half-SNES (`2×`) | Richer, darker royal-cobalt currents suited to caves, Aquagoth (`0x6d`), and Gothica night scenes |
| `water-real-shallows` | Real Clear Shallows & Waves | Real | Native | Softly shaded layered ripples transitioning naturally from sunlit aqua shallows near shore to deep marine blue |
