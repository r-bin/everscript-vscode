// Unit and ROM tests for src/games/evermore/script-model/world-graph.ts.
// Run: node tests/script-model/world-graph.test.mts
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { WorldGraph } from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');
const ROM = require('../../dist/games').romPath('evermore');

let passed = 0;
let failed = 0;
function test(name: string, fn: () => void): void {
    try {
        fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (e) {
        console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`);
        failed++;
    }
}

console.log('\nworld-graph — unit');

test('normalizeSelectorWrites keeps last write per (addr, bit)', () => {
    const out = model.normalizeSelectorWrites([
        { addr: 0x234B, name: 'Hut', value: 7 },
        { addr: 0x237B, name: 'WW', value: 4 },
        { addr: 0x234B, name: 'Hut', value: 7 },
        { addr: 0x237B, name: 'WW', value: 2 },
        { addr: 0x22EB, bit: 5, name: 'IN_ANIM', value: 1 },
    ]);
    assert.strictEqual(out.length, 3);
    assert.strictEqual(out.find((w: { addr: number }) => w.addr === 0x237B).value, 2);
});

test('classifyConnectionKind distinguishes static_door, boss_death_exit, cutscene_chain, and escape_hook', () => {
    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x33, targetMap: 0x34, sourceKind: 'step-on', reason: 'exit_door',
        bidirectional: true, hasReverseRoom: true, selectorAddrs: [], selectorStrings: [],
    }), 'static_door');

    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x09, targetMap: 0x0A, sourceKind: 'attach_script', reason: 'exit_special',
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [], selectorStrings: [], hookMask: 0x0200,
    }), 'boss_death_exit');

    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x06, targetMap: 0x55, sourceKind: 'attach_script', reason: 'exit_special',
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [], selectorStrings: [], hookMask: 0x0001,
    }), 'character_switch');

    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x31, targetMap: 0x02, sourceKind: 'enter', reason: 'enter_redirect',
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [], selectorStrings: [],
    }), 'cutscene_chain');
});

test('traceCutsceneChains builds connected room chains and omits duplicates', () => {
    const chains = model.traceCutsceneChains([
        { id: 0, sourceMap: 0x31, targetMap: 0x02, kind: 'cutscene_chain' },
        { id: 1, sourceMap: 0x02, targetMap: 0x32, kind: 'cutscene_chain' },
        { id: 2, sourceMap: 0x32, targetMap: 0x03, kind: 'cutscene_chain' },
        { id: 3, sourceMap: 0x09, targetMap: 0x0A, kind: 'boss_death_exit' },
    ], (id: number) => `Act › Area › Room ${id.toString(16)}`);
    assert.strictEqual(chains.length, 1);
    assert.deepStrictEqual(chains[0].rooms, [0x31, 0x02, 0x32, 0x03]);
});

if (ROM && existsSync(ROM)) {
    console.log('\nworld-graph — ROM');
    const rom = new vm.ScriptRom(new Uint8Array(readFileSync(ROM)));
    const g: WorldGraph = model.buildWorldGraph(rom);

    test('covers all 127 rooms across all 5 acts', () => {
        assert.strictEqual(g.rooms.length, 127);
        for (const act of ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia']) {
            assert.ok((g.stats.byAct[act as keyof typeof g.stats.byAct] ?? 0) > 0, `missing act ${act}`);
        }
        assert.strictEqual(g.rooms[0x15].role, 'test_unused');
        assert.ok((g.rooms[0x33].widthTiles ?? 0) > 0 && (g.rooms[0x33].heightTiles ?? 0) > 0, 'room 0x33 should expose header dimensions');
    });

    test('finds > 150 coupled 1:1 door pairs including 0x33 <-> 0x34 and 0x48 Metroplex ducts', () => {
        assert.ok(g.doorPairs.length >= 170, `expected >= 170 pairs, got ${g.doorPairs.length}`);
        const pair33 = g.doorPairs.find((p) => (p.mapA === 0x33 && p.mapB === 0x34) || (p.mapA === 0x34 && p.mapB === 0x33));
        assert.ok(pair33 && pair33.method === 'geometry' && pair33.clean);
        const selPair = g.doorPairs.find((p) => p.method === 'selector');
        assert.ok(selPair, 'expected at least one Metroplex selector-paired door');
    });

    test('extracts attach_script transitions (boss death exits, escape hooks, Pyramid select switch)', () => {
        assert.ok(g.edges.some((e) => e.sourceMap === 0x09 && e.targetMap === 0x0A && e.kind === 'boss_death_exit'));
        assert.ok(g.edges.some((e) => e.sourceMap === 0x3F && e.targetMap === 0x53 && e.kind === 'boss_death_exit'));
        assert.ok(g.edges.some((e) => e.sourceMap === 0x6D && e.targetMap === 0x6C && e.kind === 'boss_death_exit'));
        assert.ok(g.edges.some((e) => e.kind === 'escape_hook'));
        assert.ok(g.edges.some((e) => e.kind === 'character_switch'));
    });

    test('traces Podunk intro cutscene chains', () => {
        assert.ok(g.cutsceneChains.some((c) => c.rooms[0] === 0x31 && c.rooms.includes(0x02) && c.rooms.includes(0x32)));
    });

    test('detects intra-room pseudo-transitions in Volcano (0x3C), Oglin Cave (0x4B), and Dark Forest (0x22)', () => {
        const intra3C = g.edges.filter((e) => e.sourceMap === 0x3C && e.targetMap === 0x3C);
        assert.ok(intra3C.length >= 16, `expected >= 16 intra-room edges in 0x3C, got ${intra3C.length}`);
        assert.ok(intra3C.some((e) => e.bidirectional), '0x3C intra-room corridors should pair bidirectionally');

        const intra4B = g.edges.filter((e) => e.sourceMap === 0x4B && e.targetMap === 0x4B);
        assert.ok(intra4B.length >= 30, `expected >= 30 intra-room edges in 0x4B, got ${intra4B.length}`);
        assert.ok(intra4B.some((e) => e.bidirectional), '0x4B intra-room chambers should pair bidirectionally');

        const intra22 = g.edges.filter((e) => e.sourceMap === 0x22 && e.targetMap === 0x22 && e.sourceKind === 'step-on');
        assert.ok(intra22.length >= 17, `expected >= 17 intra-room step-on triggers in 0x22, got ${intra22.length}`);
        assert.ok(g.rooms[0x22].entranceIds.length >= 17, `expected >= 17 entrances in 0x22, got ${g.rooms[0x22].entranceIds.length}`);
    });
} else {
    console.log('\nworld-graph — ROM: no Evermore ROM in library — skipped');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
