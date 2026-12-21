// ROM-tier checks of tools/evermizer-logic's room walk on the US ROM: the owner's example and the
// north jungle stones. Skips (exit 0) without an Evermore ROM in the ROM library.
// Run: node tests/door-randomizer/evermizer-access-rom.test.mts

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { roomMatrix } from '../../tools/evermizer-logic/flood.mts';

const require = createRequire(import.meta.url);
const ROM: string | null = require('../../dist/games').romPath('evermore');
if (!ROM) {
    console.log('evermizer access ROM test: skipped (no Evermore ROM in ROM library)');
    process.exit(0);
}
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');
const bytes = new Uint8Array(readFileSync(ROM));
const rom = new vm.ScriptRom(bytes);
const graph = model.buildWorldGraph(rom);

/** Entrances arriving from `from`, and the exit to `to`, of one room. */
function need(room: number, from: number, to: number): string[][][] {
    const rs = vm.roomScripts(rom, room);
    const steps = rs.triggers.filter((t: { kind: string }) => t.kind === 'step');
    const ins = graph.entrances
        .filter((e: { mapId: number; incomingEdgeIds: number[] }) => e.mapId === room && e.incomingEdgeIds.some((i) => graph.edges[i].sourceMap === from))
        .map((e: { id: number; tileX: number; tileY: number }) => ({ key: String(e.id), spot: { x: e.tileX >> 1, y: e.tileY >> 1 } }));
    const exit = graph.edges.find((e: { sourceMap: number; targetMap: number; sourceKind: string }) => e.sourceMap === room && e.targetMap === to && e.sourceKind === 'step-on');
    const t = steps[exit.triggerIndices[0]];
    const rect = { x1: t.x1 - rs.originX, y1: t.y1 - rs.originY, x2: t.x2 - rs.originX, y2: t.y2 - rs.originY };
    const { needs } = roomMatrix(bytes, room, ins, [{ key: 'exit', rect }]);
    return [...needs.values()].map((row) => row.get('exit')!);
}

// Jungle east (0x5b): in from the village (west), the north exit needs a weapon that cuts grass (owner).
assert.deepStrictEqual(need(0x5b, 0x25, 0x36), [[['cut']]]);
// Back from the north, the village door needs the same grass cut.
assert.deepStrictEqual(need(0x5b, 0x36, 0x25), [[['cut']]]);
console.log('ok 0x5b: village → north exit needs cut, and back');

// North jungle (0x41): one of the arrivals from the volcano reaches the graveyard only past the stones.
const fromVolcano = need(0x41, 0x3c, 0x27);
assert.ok(fromVolcano.some((n) => n.length === 1 && n[0].join() === 'levitate'), `got ${JSON.stringify(fromVolcano)}`);
console.log('ok 0x41: volcano → graveyard past the stones needs levitate');
