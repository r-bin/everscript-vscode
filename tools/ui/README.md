# tools/ui/ — Visual Verification Helpers

- `shoot.mts`: renders webview tabs under VS Code Dark (`body.vscode-dark`) and Light (`body.vscode-light`) theme variables in headless Chromium and saves screenshots outside the repository (`AGENTS.md` §0.1).

Run after `npm run build:ts`:
```sh
node tools/ui/shoot.mts --out /tmp/evs-ui-shots --tabs radar,scaling,roms --themes dark,light
```
