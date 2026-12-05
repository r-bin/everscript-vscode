# tools/door-graph — Evermore World Map & Door Graph Dumper

CLI frontend over `buildWorldGraph` (`src/games/evermore/script-model/world-graph.ts`) and the `world-tab` webview visualizer (`src/games/evermore/world-tab/`).

## Usage

```sh
npm run door:graph -- --markdown
npm run door:graph -- --room 31,02,32,33,34 --markdown
npm run door:graph -- --json out/door-graph.json
npm run door:graph -- --html out/door-graph.html
```

- `--json [file]`: dumps the full `WorldGraph` (`rooms`, `edges`, `entrances`, `doorPairs`, `cutsceneChains`, `stats`).
- `--markdown` / `-m`: summarizes connection mechanisms, shuffle pools, cutscene chains, and per-room exits/entrances.
- `--html [file]`: builds a standalone interactive browser visualization sharing the exact `world-tab` UI.
