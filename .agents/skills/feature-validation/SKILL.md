---
name: feature-validation
description: Standards for verifying features: maps must render in our core map editor matching in-game appearance, tabs require visual inspection with shared CSS, and ROMs require working replays.
applyTo: "src/games/**,src/core/**"
---

# Feature Validation & Definition of "Working"

Never declare a feature, map, tab, or ROM "working" based on unit tests alone or lack of crashes.
All claims of functionality must meet the empirical validation bar.

---

## 1. Maps: The Core Map Editor Standard

A map is **ONLY** considered working if:
1. **It is embedded in our core map editor** (`src/core/map-editor/`). It does not show an ad-hoc,
   isolated canvas; it must use our tested map editor shell and core.
2. **It renders identical to the game / internet map dumps.** If a map renders blank, black, or
   glitched, it is **NOT WORKING**, regardless of whether the decoder returns JSON without throwing.
   Compare with the running game: `tools/mana/check-map.js`, `tools/terra/check-room.mts` (screen vs render), `tools/terra/check-exit.mts`, `check-walk.mts`, `check-chest.mts`, `check-change.mts` (exits, collision, chests, map changes in the game vs the tables).

### Multi-game map feature alignment:
- New game maps must be compared against existing core editor capabilities.
- If a game has objects (e.g. Mana objects/spawns), connect them to the existing object system
  built for Evermore.
- If a game has features that do not exist in Evermore, propose and extend `src/core/map-editor/`
  after discussion—do not fork a second incompatible map editor.

---

## 2. Webviews & Tabs: Visual Look & Feel

A feature tab is **ONLY** considered working if:
1. **Visual inspection passes in Dark, Light, and No-ROM states:** Launch headless Chromium
   (`npm run test:dom` or `node tools/ui/shoot.mts --out <dir-outside-repo> --tabs <id>`) and inspect
   the rendered output. No clipped popups, colliding overlays, unreadable light-theme text, or broken layouts.
2. **Global look & feel via `ui-kit`:** Follow `.agents/skills/ui-kit/SKILL.md` (`src/core/webview/`):
   - Theme-following `--ui-*` tokens, `:focus-visible`, 10px+ type floor, `ⓘ` popovers, and shared empty states (never invent fake ROM data).
   - Active segmented controls (`.is-sel`) have unmistakable contrast (`--ui-bg-sel`/`--ui-fg-sel`), boolean settings/checklists use themed `--ui-*` switches/checkmarks instead of unstyled native boxes, directional step-through overlays (`from -> to`) match step callouts 1:1, and adjacent SVG/badge labels never collide.
   - `npm run check:ui` passes (never raise `tools/check-ui.baseline.json`).

---

## 3. ROMs & Emulation: The Replay Standard

A ROM or emulator feature is **ONLY** considered working if:
1. **A verified replay runs:** Simply reading the header or surviving frame 0 is not enough.
2. **Pick sensible replays:** Boot to title, room transition, or dialogue trigger.
3. **Inspect live state:** Verify that WRAM addresses update to expected values during execution.

4. **A hack that must feel like the game is compared with the game**: the same input on vanilla and on the built ROM, compared at game
   events in WRAM and as screenshots (two players: `docs/2p/plan.md` §5). A state set by hand proves the hook, not the scene.

---

## 4. Documentation is Part of Done

- Every newly touched WRAM address without documentation must receive a knowledge entry
  (`src/games/evermore/localizations/knowledge/wram/<NAME>.md`).
- Every investigated ASM or EVS function must have its purpose and evidence documented.
