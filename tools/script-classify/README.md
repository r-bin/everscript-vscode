# tools/script-classify — Script Classifier & Door Transition Audit

CLI audit tool over `src/games/evermore/script-model/` (`classify.ts`, `blocks.ts`, `line-usage.ts`, `transition-audit.ts`), supporting the Scripts tab viewer and the Door Randomizer ([`docs/plans/door-randomizer.md`](../../docs/plans/door-randomizer.md)).

## Usage

```sh
npm run build:ts
node tools/script-classify/audit.mts [romPath] [options]
# or:
npm run script:classify -- --room 25,48,51,35,7b,7d,18 --reasons
```

### Options

| Flag | Effect |
|---|---|
| `--room <hex[,hex...]>` | Inspect specific rooms (omit to scan all rooms) |
| `--doors-only` | Show only exits, entrances, coordinate collisions, and enter invariants |
| `--reasons` | Include per-script reason, guards, memory writes, and top opcodes |
| `--blocks` | Show high-level semantic blocks (`room_init`, `enter`, `exit_room` with exit-only vs excluded kinds, `cutscene`, etc.) per script — see [`docs/scripts/block-detection.md`](../../docs/scripts/block-detection.md) |
| `--unknowns` | Show only `other` scripts and exit transitions with `unknownPreOps` |
| `--markdown` / `-m` | Emit GitHub-Flavored Markdown |
| `--json` | Emit structured JSON |
