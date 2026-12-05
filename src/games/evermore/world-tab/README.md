# world-tab — Evermore World Map & Door Graph Tab

Visualizes all 127 rooms of Secret of Evermore and every outgoing/incoming transition (`buildWorldGraph` in `../script-model`) inside the Memory Radar panel (`🌐 World`), and powers the standalone HTML output of `tools/door-graph/dump.mts`.

| File | What |
|---|---|
| `render-world-tab.ts` | Pure `.wld-pane` HTML scaffold (toolbar, connection-kind filter strip, 3-column rail / SVG viewport / inspector) |
| `host.ts` | Host message handler (`worldInit`, `worldExport`) with ROM-keyed `WorldGraph` cache |
| `webview/world-layout.dom.ts` | Deterministic Act-zoned, Area-grouped layout and curved SVG edge paths |
| `webview/world-tab.dom.ts` | Pan/zoom SVG canvas, preset & kind filters, cutscene-chain highlighter, room & edge inspector, `Open in Maps` deep link |
| `webview/world-tab.css` | Shared-token styling for nodes, 12 connection kinds, and inspector panels |
