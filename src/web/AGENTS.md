# src/web — Browser / GitHub Pages Shell

- **Kind:** Browser composition root and UI shell for static GitHub Pages hosting.
- **Owns:** Top-level web shell styling (`shell.css`), hash routing, theme toggle, and future plugin panel mounting (`main.dom.ts`).
- **Dependencies:** Browser DOM only (`tsconfig.webview.json`) and shared `--ui-*` tokens from `src/core/webview/ui/tokens.css`. Never imports `vscode` or `node:*` built-ins.
- **Invariants:** Zero ROM bytes or third-party network calls (`connect-src 'none'`); all assets use relative paths so the site works under `/<repo>/` or a custom domain.
- **Tests:** `tests/tools/web-build.test.mts` (`npm run build:web`, `npm run check:web-output`).
