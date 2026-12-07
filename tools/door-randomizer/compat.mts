// The World tab's Doors lens without VS Code: every transition's colour (doorCompat) and its reasons, as
// the Exit Debug view shows them. Prints the counts, then one line per connection that is not green.
//
//   node tools/door-randomizer/compat.mts [--split] [--all] [--json out.json]   (needs npm run build:ts)
//
// --split: the World tab's graph (Dark Forest parts and pseudo rooms), else the raw graph the walk uses.
// --all: every transition, green and "not a door" included. Rules: docs/door-randomizer/door-contract.md.

import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const sm = require(path.join(ROOT, 'dist/games/evermore/script-model'));
const vm = require(path.join(ROOT, 'dist/games/evermore/script-vm'));
const { romOrExit } = require(path.join(ROOT, 'tools/rom'));
const argv = process.argv.slice(2);
const jsonAt = argv.indexOf('--json');

let raw = new Uint8Array(fs.readFileSync(romOrExit('evermore')));
if (raw.length % 0x8000 === 0x200) raw = raw.subarray(0x200);
const sr = new vm.ScriptRom(raw);
let graph = sm.buildWorldGraph(sr);
if (argv.includes('--split')) {
    const forest = sm.readDarkForestLayout(sr);
    graph = sm.splitPseudoRooms(forest ? sm.splitDarkForestGraph(graph, forest) : graph);
}
const verdicts = sm.doorVerdicts(graph);
const globals = sm.inspectTransitionGlobals(sr);
const cellName = (cell: string): string => {
    const [a, b] = cell.split(':').map(Number);
    const n = b === undefined ? sm.memoryName(a) : sm.flagName(a, b);
    return n || `$${a.toString(16)}${b === undefined ? '' : ':' + b}`;
};
const factsAt = (addr: number) => {
    if (!sr.contains(addr)) return null;
    try { const ins = vm.decodeAt(sr, addr); return { opcode: ins.opcode, fact: vm.facts(ins) }; } catch { return null; }
};

const counts: Record<string, number> = {};
const rows: Array<{ id: number; from: string; to: string; pool: string; compat: string; reasons: string[] }> = [];
const hx = (n: number) => n.toString(16);
for (const e of graph.edges) {
    const target = graph.rooms.find((r: { mapId: number }) => r.mapId === e.targetMap);
    const c = sm.buildDoorContract(e, sm.extractEdgeExitScript(raw, e, globals), target, verdicts.get(e.id) ?? null, factsAt, cellName, { rom: sr, graph, verdicts, cellName });
    counts[c.compat] = (counts[c.compat] ?? 0) + 1;
    if (argv.includes('--all') || (c.compat !== 'ok' && c.compat !== 'not_door')) {
        rows.push({ id: e.id, from: hx(e.sourceMap), to: hx(e.targetMap), pool: e.shufflePool, compat: c.compat, reasons: c.reasons });
    }
}
console.log(JSON.stringify(counts));
for (const r of rows) console.log(`#${r.id}\t${r.from}->${r.to}\t${r.pool}\t${r.compat}\t${r.reasons.join(' | ')}`);
if (jsonAt >= 0) fs.writeFileSync(path.resolve(argv[jsonAt + 1]), JSON.stringify({ counts, rows }, null, 1));
