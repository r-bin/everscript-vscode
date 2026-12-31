# fluids/ — Standalone Fluids Plugin

Provides dropdown-selectable visual styles for *Secret of Evermore*'s four fluid categories — **Water** (default: HD-2D Cerulean Lake), **Lava** (default: V20 Painterly HD-2D Volcanic Lake), **Waterfalls & Rapids** (default: HD-2D Cascading Mist), and **Swamp / Quicksand / Sludge** (default: HD-2D Murky Mire) — both in the Radar **Fluids** tab and as a live world-space override inside the embedded emulator.

Rules and ownership: [AGENTS.md](AGENTS.md). Research and preset rationale: `docs/fluids/`.

| File | Role |
|---|---|
| `model/catalog.ts` | Categories, all 35 presets, `DEFAULT_FLUID_CONFIG`, `FLUID_ROOMS`, `ROOM_FLUID_CATEGORIES`, `readFluidConfig` |
| `model/noise.ts` | Allocation-free 2D gradient noise, fBM, ridged fBM, Worley, Bayer4 dither, RGB555 quantization, color ramps |
| `model/lava-shaders.ts` | Lava shaders (`v11`–`v20` vanilla-calibrated + dramatic `v01`, `v03`, `v05`, `v08`, `v09`) |
| `model/other-shaders.ts` | Water, Waterfall/Rapids, and Swamp/Quicksand/Sludge shaders |
| `model/processor.ts` | Palette-calibrated fluid classifier, fast shoreline/shadow passes, `processFluidFrame`, No-ROM procedural preview |
| `host.ts` | Message handler (`fluids*`), persisted settings, cached 256×224 ROM showcase decoder |
| `render-fluids-tab.ts` | Static HTML scaffold for the Radar Fluids tab |
| `webview/fluids-tab.dom.ts` | Radar tab controller (bundled as `dist/webview/fluids-tab.js`) |
| `webview/fluids-tab.css` | Theme-following `--ui-*` styles |
| `webview/emulator-fluids.dom.ts` | Live emulator `gamePostProcessScreen` hook (bundled as `dist/webview/evermore-fluids.js`) |
