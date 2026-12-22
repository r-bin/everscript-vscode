# Porting an existing tab to the new layout

Part of the `ui-kit` skill.

1. **Audit first:** Read the tab's section in `docs/ui/report.md` §3 and `docs/todo/ui-unification.md` §4; fix every listed DOM/CSS/event bug as part of the port.
2. **Adopt shared CSS/UI & domain tokens:** Load `src/core/webview/ui/tokens.css` and the controls beside it (tab strip, export button, pickers); `base.css` and `components.css` are planned, not built (`docs/todo/ui-unification.md`); strip per-tab `--scr`/`--mu`/`--rom`/`--ppu`/`--rg` aliases, raw hexes, `!important`s, and `< 10px` fonts; keep game-specific colours as `--ui-role-*`.
3. **Declutter layout & prose:** Collapse multi-row headers to 1 row + `Filters ▾` / `⋯`; move inline manuals/legends into `ⓘ` popovers; align labels with the glossary and `src/core/roms/webview/rom-panel.js`.
4. **Unify states & accessibility:** Switch to `is-*` classes, add `:focus-visible` and keyboard navigation, wire the shared empty/no-ROM state, and stop hidden `rAF` / DOM loops on tab hide.
5. **Validate empirically (`feature-validation` §2):**
   - Run `npm run check:ui` (lower `tools/check-ui.baseline.json` via `node tools/check-ui.mts --baseline`).
   - Run `npm run typecheck`, `npm run check:deps`, and `npm run test:dom`.
   - Capture Dark, Light, and No-ROM screenshots outside the repo with `node tools/ui/shoot.mts --out <dir-outside-repo> --tabs <id>` and inspect them visually. Never commit screenshots.
