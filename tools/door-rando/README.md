# tools/door-rando — Script Reason Classifier & Door Audit

Phase 0 analysis tool for the Secret of Evermore Door Randomizer ([`docs/plans/door-randomizer.md`](../../docs/plans/door-randomizer.md)).

## Usage

```sh
npm run build:ts
node tools/door-rando/audit.mts [romPath] [options]
# or:
npm run door-rando:audit -- --room 25,48,51,35,7b,7d,18 --reasons
```

### Options

| Flag | Effect |
|---|---|
| `--room <hex[,hex...]>` | Inspect specific rooms (omit to scan all rooms) |
| `--doors-only` | Show only exits, entrances, coordinate collisions, and enter-script invariants |
| `--reasons` | Include per-script reason, guards, memory writes, and top opcodes |
| `--unknowns` | Show only `other` scripts and exit transitions with `unknownPreOps` |
| `--markdown` / `-m` | Emit GitHub-Flavored Markdown |
| `--json` | Emit structured JSON |

## Reason Taxonomy (`classify.mts`)

Each room enter script, step-on trigger, and B-trigger is profiled for:
- **Trigger & guards**: `enter` / `step-on` rect / `b-trigger` rect, character gate (`boy-only`, `dog-only`), subroom selector gates, story flag gates, and loot taken flag.
- **Memory**: save-area reads/writes tagged by role (`handshake`, `loot`, `invariant`, `progress`), temp `$2834..$28FB`, local `arg[]`, and room object mutations.
- **Opcodes**: counts, semantic tags, global calls, local calls, and async thread starts.
- **Inferred reason**: `enter`, `enter_redirect`, `loot_sniff`, `loot_container` (gourds/pots/chests share `0x3A`/`0x3B`), `exit_door`, `exit_conditional`, `exit_special`, `cutscene_transition`, `cutscene`, `shop_or_trade`, `save_point`, `dialog`, `puzzle_or_switch`, `noop`, `other`.

## Door Decomposition (`doors-audit.mts`)

- Inspects global transition helpers (`0x00..0x38`) dynamically from the ROM to separate departure fade/walk from `IN_ANIMATION` + `TRANSITION_ENTER_DIRECTION`.
- Slices every `0x22 load_map` path into `guards`, `sourcePreamble`, `departure`, `destinationPrep`, and `unknownPreOps`.
- Merges wide doorway rects into logical `exit_id` groups, deduplicates incoming arrivals into `enter_id` candidates (flagging coordinate collisions such as Metroplex `0x48` sharing `(15, 17)` across 17 sectors), and audits all enter scripts for missing cross-act invariants.
