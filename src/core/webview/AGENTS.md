# src/core/webview — agent rules

Kind: **core** (`AI_ARCHITECTURE_GUIDE.md` §2). Description: [README.md](README.md).
Related skills: `ui-kit`, `webview-dom-safety`, `feature-validation`.

## Owns
- Shared host/webview helpers: `html.ts` (`escapeHtml`), `page-bundle.ts` (`dist/webview/*.js`), `page-file.ts`, `editor-page.ts`.
- Shared UI layer (`ui/`; spec in `docs/ui/report.md` §4): design tokens (`tokens.css`), icons (`icons.ts`, including `refresh` and `lock`),
  tab strip (`tab-strip.*`, `UiTabStrip`), palette picker (`palette-picker.*`, `UiPalettePicker` with `refresh` reset and locked-slot groups), character picker (`character-picker.*`, `UiCharacterPicker` with optional `refresh` reset). Planned: base reset, components, portal popovers, glossary (`docs/todo/ui-unification.md`).
  First interactive control: `ui/export-button.*`, the one Play / Export IPS / Export ROM button of every tab that builds a ROM.
- Legacy shared sheets (`shared.css`, `shared-map-editor.css`, `shared-tabs.css`): frozen while tabs port onto `ui/`; do not add new global element rules or dark-only hexes here.

## Dependencies
- `platform/` only (`source-dir`). **No `vscode`**, **no game code** (`.depcruise.js` rules `webview-is-game-neutral`, `no-webview-to-vscode`).
- Any game webview (`evermore`, `mana`, `terra`) and `core/` panel may import or load `core/webview/`.

## Invariants
- Never style bare `table`, `th`, `td`, `h2`, or `button` across tabs; opt in via `.ui-*` classes.
- Pair any author `display` rule on hideable nodes with `[hidden] { display: none !important; }`.
- Derive `--ui-*` tokens from `--vscode-*` so Dark, Light, and High-Contrast themes work without per-tab overrides.
- Browser TypeScript lives in `*.dom.ts` (`tsconfig.webview.json`, bundled by `tools/bundle-pages.mts`); pure HTML builders stay Node- and browser-safe.
- Do not invent placeholder game assets or ROM data (`AGENTS.md` §0.1).

## Checks & Tests
- `npm run check:ui`, `npm run typecheck`, `npm run check:deps`, `npm run test:dom`, `node tools/ui/shoot.mts --out <dir-outside-repo>`.
