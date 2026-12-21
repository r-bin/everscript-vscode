# door-randomizer — the Evermore door randomizer

Extracts every trigger door, moves each arrival (its prep + `load_map`) into the 4th MB, rewires
the exits (identity or chaos), verifies the image, and describes a seed for the World tab. Used by
the World tab (Generate / Play, `../world-tab/host.ts`) and by `tools/door-randomizer/` (CLI, door
walk, audit) through thin wrappers. Design: [docs/door-randomizer/](../../../../docs/door-randomizer/README.md).

| File | What |
|---|---|
| `bytecode.ts` | Encoders for the commands it writes, relocatability checks, safe NOPs, the pseudo-room dispatcher, the 4th-MB allocator, 3→4 MB extension and checksum (one cohesive encoder set) |
| `chaos.ts` | Chaos wiring (2-way involution, one-way derangement), the arrival ops' encoding (hygiene, fixes) |
| `extract.ts` | Which triggers are doors, their `load_map` sites, the moved prep, the chaos fix per arrival, one arrival's script |
| `randomize.ts` | `runDoorRandomizer`: one run on the pseudo-room graph, start to verified image and spoiler (one pipeline, split from extract.ts) |
| `evermizer.ts` | Reading an Evermizer seed: the spoiler-log parser (the one source of its seed information), the seed/version/settings block in its ROM, the log/ROM match; `runDoorRandomizer` refuses an Evermizer ROM ([evermizer-logic.md](../../../../docs/door-randomizer/evermizer-logic.md)) |
| `report.ts` | Markdown report and spoiler log |
| `seed.ts` | `seedView`: the rewired graph + one connection per exit with its workarounds and proof ([world-tab-seeds.md](../../../../docs/door-randomizer/world-tab-seeds.md)) |
| `types.ts`, `seed-types.ts` | Result and seed shapes (`seed-types.ts` is safe for the webview) |
