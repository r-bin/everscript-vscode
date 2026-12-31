# Waterfalls & Rapids in Secret of Evermore

Cascading vertical water, churning rapids, and stone fountains across Antiqua and Prehistoria.

## 1. ROM Families & Representative Rooms

- **Waterfall family (`fam 316`)** — room `0x6b` (Waterfall):
  - Cool slate-blue-to-ice-foam ramp: `#21396b → #398cbd → #4a94c6 → #52a5ce → #63adde → #73bde7 → #9cceef → #c6e7ff`.
- **Arrival waterfall (`fam 311`, `312`)** — room `0x6a`.
- **Fountain & carved cascades (`fam 253`)** — room `0x4c` (Nobilia fountain).
- **Flowing volcano-path river (`fam 308`)** — room `0x69`.
- **Palace waterworks (`fam 56`)** — room `0x0b`.

## 2. Design Principles

Unlike calm lake water, waterfalls carry **strong downward velocity**:
- Vertical streaking flows advect downward along `+Y` with slight horizontal meander.
- Soft foam bands break rhythmically along the fall instead of repeating a rigid grid.
- Mist brightening softens the edges near cliffs and plunge pools so the stone sides stay readable.

## 3. Dropdown Preset Catalog (Default: `fall-hd2d-mist`)

| ID | Label | Axis | Grid | Description |
|---|---|---|---|---|
| `vanilla` | Vanilla (Unmodified) | Original | Native | Leaves game frames untouched |
| `fall-hd2d-mist` | **HD-2D Cascading Mist *(default)*** | Remaster Sweet Spot | Half-SNES (`2×`) | Smooth downward-advected aqua ribbons, bright seafoam spray bands, soft cliffside shadow, and floating mist specks |
| `fall-evermore-streaks` | Classic 16-Bit Streaks | Pure Evermore | SNES (`1×`) | Exact `fam 316` cerulean-to-ice palette with crisp vertical animated waterfall streaks and Bayer dithering |
| `fall-foam-cascade` | Foaming Whitewater Rapids | Energetic | SNES (`1×`) | Heavier churning white-aqua crests and surging plunge-pool foam rings |
| `fall-real-rapids` | Real Churning Rapids | Real | Native | High-res turbulent directional-shaded ribbons of cobalt water and aerated seafoam spray |
