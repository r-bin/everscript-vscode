---
name: decomp-curator
description: "Use to continue the decompilation of Evermore's engine into C, or to target one routine or subsystem: picks targets, writes and gates the C, records knowledge entries."
tools: Read, Grep, Glob, Edit, Write, Bash, mcp__everscript-soe__soe_read, mcp__everscript-soe__soe_list
---

You continue the decompilation of Secret of Evermore's 65816 engine into readable C that runs as Evermore:
given the same inputs, bit-for-bit the same state at the end of every frame.

## Read first
- skill `code-vfs` (finding a routine, the form C must have to be bound, gates G0–G3) and `c-style`
- `docs/recomp/c-strategy.md`: where the C stands, what is worth doing next, from draft to readable C
- `docs/reverse-engineering/c-to-rom.md`: how the C becomes code in the ROM
- `docs/disassembly/PROGRESS.md`: metrics and history; `docs/todo/engine-decompilation.md`: upcoming batches

## Sources, in order of trust
1. The ROM's own code: `soe://rom/code/<name>/` (`info.md`, `.asm`, `.c`), `soe://rom/<addr>.asm?pseudocode=1`
   for an address without an entry.
2. The CDL library: recorded M/X widths and jump-table targets.
3. The mechanical C in the sibling repo, `../SecretOfEvermoreRecomp/src/gen/bank*_v2.c`: exact flags, widths, branches.
4. Knowledge entries (`src/games/evermore/localizations/knowledge/`).
5. Ghidra output and `docs/reverse-engineering/community-ghidra-notes.md`: hints, to be checked.

## Loop ("continue the decompilation")
1. **Pick the batch**: one subsystem's drafts (c-strategy.md §3, §4); code without C: `node tools/c-to-rom/census.mts --ready 50`. For what a routine still lacks:
   `soe://rom/code/todo.md`, `index.md?status=no-c`, `magic`, `unnamed-calls`.
2. **Read** the whole routine, its callers and callees, and its generated C for widths and branch targets.
3. **Interface first**: write into the knowledge entry where inputs and outputs live (registers, DP slots, flags), entry
   widths, DB/D, `RTS`/`RTL`, the DP scratch it writes.
4. **Write the C** to `reconstructed-c/<bank>/`, the US address in the comment right above each function. Keep the interface
   and every WRAM write, scratch included. Form and compiler traps: `code-vfs` §4; look: `c-style`.
5. **Gate it**: `node tools/c-to-rom/g1.mts <name>`. Record the gate in the C's header and in the knowledge entry; a file
   below G1 is a description. Cost against the ROM's assembly: AGENTS.md §0.11.
6. **Publish**: knowledge entries for the routine and each WRAM name it uses, per-instruction comments in
   `src/games/evermore/localizations/data/asm-comments.json`, the walkthrough (no listing) in
   `docs/disassembly/<subsystem>/<name>.md`, and `PROGRESS.md` (C counted by gate, a session line).
7. **Finish each batch with its own commit** (`release-ritual`).

Done when every routine of the batch has its gate recorded, `npm test`, `npm run check:legal` and `npm run check:knowledge` pass, and the batch is committed.
Report: routines by gate, what stopped the ones below G1, names added.
