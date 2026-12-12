# src/core/webview/ — Shared Webview Helpers & UI Layer

Contract and dependency rules: [AGENTS.md](AGENTS.md).
Design audit and shared UI specification: [docs/ui/report.md](../../../docs/ui/report.md) · Work list: [docs/todo/ui-unification.md](../../../docs/todo/ui-unification.md).

## Files

| File | Role |
|---|---|
| `html.ts` | `escapeHtml` for host-rendered HTML strings |
| `page-bundle.ts` | Loads/locates esbuild webview bundles from `dist/webview/<name>.js` |
| `page-file.ts` | Reads HTML/CSS/JS parts from disk (`//@@key` substitution; legacy helper) |
| `ui/tokens.css` | Shared `--ui-*` tokens derived from `--vscode-*` (Dark, Light, High Contrast, reduced motion) |
| `ui/icons.ts` | Monochrome 14×14 Codicon-style SVG icons (`uiIconSvg`) |
| `ui/tab-strip.ts`, `ui/tab-strip.dom.ts`, `ui/tab-strip.css` | Shared scrollable ARIA tab strip (`tabStripHtml`, `mountTabStrip`, `activateTab`, `ui:tabchange`); bundled as `tab-strip` |
| `ui/export-button.ts`, `ui/export-button.dom.ts`, `ui/export-button.css` | The shared Export split button (Export ROM · Export IPS patch · Export Asar patch · ▶ Play in emulator; the ▾ menu only chooses, the label runs; choices kept per button in the page's localStorage) of every tab that builds a ROM; bundled as `export-button` for the map editor's plain JS. Host side: `src/core/roms/export.ts` |
| `ui/palette-picker.ts`, `ui/palette-picker.dom.ts`, `ui/palette-picker.css` | Shared BGR555 manual color swatch editor, filter/search bar, and sprite palette thumbnail grid (`palettePickerHtml`, `renderPalettePicker`, `renderIndexedSprite`); bundled as `palette-picker` and shared by the Characters (`sprites`) and Party (`party-tab`) tabs |
| `ui/character-picker.ts`, `ui/character-picker.dom.ts`, `ui/character-picker.css` | Shared index-ordered character search, category chips (`All`/`Enemies`/`NPCs`/`Heroes`), and list/grid picker (`characterPickerHtml`, `renderCharacterPicker`); bundled as `character-picker` and shared by the Characters (`sprites`) and Party (`party-tab`) tabs |
| `editor-page.ts` | Shared stylesheet list, script bundle order, and HTML template filler for map editor pages |
| `shared.css`, `shared-map-editor.css`, `shared-tabs.css` | Legacy shared stylesheets being retired into `ui/` (`ui-kit` skill) |
