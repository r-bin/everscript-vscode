# src/games/evermore/fluids — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).
Docs: `docs/fluids/README.md`, `docs/fluids/lava.md`, `docs/fluids/water.md`, `docs/fluids/waterfalls-and-rapids.md`, `docs/fluids/swamp-and-sludge.md`.

## Owns
- The standalone **Fluids** plugin: preset catalog, procedural fluid shaders (`model/`), the Radar panel's **Fluids** tab (`render-fluids-tab.ts`, `webview/fluids-tab.*`), the host message handler (`host.ts`), and the live emulator post-process script (`webview/emulator-fluids.dom.ts`).

## Dependencies
- Libraries only: `../maps`, `core/webview/ui/icons`. `.depcruise.js` rule `fluids-no-features`.
- Never imports `core/emulator/` or any sibling feature. Live emulator updates flow through `onConfigChanged` injected by `radar-open.ts` and `initialMessagesProvider` wired in `games/evermore/extension.ts`.

## State owned
- `host.ts`: `cropCache` (decoded 256×224 showcase crops keyed per ROM buffer + room id, cleared by `clearFluidsCache()`).
- Persisted user settings: `globalState` key `everscript.fluidsConfig`, read exclusively through `readFluidConfig()`.
- `webview/emulator-fluids.dom.ts`: `activeConfig` (synced live via `evermoreFluidsConfig`).

## Invariants
- `model/` has zero Node, DOM, or VS Code imports so host, Radar tab, and emulator bundles share one implementation.
- Default selections: Lava = `v20` (Painterly HD-2D Volcanic Lake), Water = `water-hd2d-lake`, Waterfalls = `fall-hd2d-mist`, Swamp/Sludge = `swamp-hd2d-ooze`.
- Lava V11–V20 stay anchored to the measured vanilla Volcano Core terracotta `#C16929` so `#200300` basalt walkways remain readable.
- `processFluidFrame` runs in world coordinates (`camX`, `camY`), respects `ROOM_FLUID_CATEGORIES`, and protects bottom HUD boxes when `protectHud: true`.
- `fluids-tab.css` uses `--ui-*` tokens only (zero hardcoded theme hexes); animation stops when hidden or under `prefers-reduced-motion: reduce`.
- No ROM bytes, extracted tiles, or game screenshots in the repo (`AGENTS.md` §0.1).

## Tests
- `tests/memory/fluids-model.test.mts` — unit: catalog defaults, `readFluidConfig`, shader bounds, frame classification, HUD protection, host message handling.
- `tests/memory/fluids-tab.test.mts` — DOM: tab render, dropdown defaults, message flow, Dark/Light themes.
