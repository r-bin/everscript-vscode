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

    // Ordinary 1:1 geometry-paired doorways writing a selector stay static_door (same color both ways); shared hubs stay selector_portal.
    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x3B, targetMap: 0x3C, sourceKind: 'step-on', reason: 'exit_door',
        bidirectional: true, hasReverseRoom: true, pairMethod: 'geometry',
        selectorAddrs: [0x234B], selectorStrings: ['Hut/house to enter=1'],
    }), 'static_door');

    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x34, targetMap: 0x35, sourceKind: 'step-on', reason: 'exit_door',
        bidirectional: false, hasReverseRoom: true, pairMethod: null,
        selectorAddrs: [0x234B], selectorStrings: ['Hut/house to enter=2'],
    }), 'selector_portal');
});

test('findCutsceneDetourEdgeIds and traceCutsceneChains enforce selector-guard handoffs', () => {
    const mockEdges = [
        { id: 0, sourceMap: 0x1A, targetMap: 0x78, kind: 'cutscene_chain' as const, sourceKind: 'step-on' as const, bidirectional: false, selectors: ['Hut/house to enter=141'], guards: [] },
        { id: 1, sourceMap: 0x77, targetMap: 0x78, kind: 'cutscene_chain' as const, sourceKind: 'step-on' as const, bidirectional: false, selectors: ['Hut/house to enter=48'], guards: [] },
        { id: 2, sourceMap: 0x78, targetMap: 0x21, kind: 'cutscene_chain' as const, sourceKind: 'enter' as const, bidirectional: false, selectors: ['Hut/house to enter=0'], guards: ['(Byte)Hut/house to enter == 0x8d'] },
    ];
    const detours = model.findCutsceneDetourEdgeIds(mockEdges);
    assert.ok(detours.has(0) && !detours.has(1), 'only matching non-zero selector triggers cutscene detour');
    const chains = model.traceCutsceneChains([
        { id: 0, sourceMap: 0x31, targetMap: 0x02, kind: 'cutscene_chain' },
        { id: 1, sourceMap: 0x02, targetMap: 0x32, kind: 'cutscene_chain' },
        { id: 2, sourceMap: 0x32, targetMap: 0x03, kind: 'cutscene_chain' },
        { id: 3, sourceMap: 0x09, targetMap: 0x0A, kind: 'boss_death_exit' },
    ], (id: number) => `Act › Area › Room ${id.toString(16)}`);
    assert.strictEqual(chains.length, 1);
    assert.deepStrictEqual(chains[0].rooms, [0x31, 0x02, 0x32, 0x03]);
    assert.strictEqual(chains[0].handoffs?.length, 3);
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

    test('traces Podunk intro and below-chessboard Queen cutscene chains with WRAM handoffs', () => {
        assert.ok(g.cutsceneChains.some((c) => c.rooms[0] === 0x31 && c.rooms.includes(0x02) && c.rooms.includes(0x32)));
        const from1A = g.cutsceneChains.filter((c) => c.rooms[0] === 0x1A);
        const queen = from1A.find((c) => c.rooms.includes(0x78) && c.rooms.includes(0x21));
        assert.ok(queen, 'expected 0x1A -> 0x78 -> 0x21 Queen cutscene chain');
        assert.ok(!from1A.some((c) => c.rooms.includes(0x78) && c.rooms.includes(0x6E)), '0x1A must not branch into unguarded 0x78 -> 0x6E fallback');
        assert.ok(queen!.handoffs?.some((h) => h.includes('Hut/house to enter')), 'Queen chain must surface selector handoff');
    });

    test('classifies 0x3B <-> 0x3C volcano doors symmetrically and populates extraction phase arrays', () => {
        const volcanoEdges = g.edges.filter((e) => (e.sourceMap === 0x3B && e.targetMap === 0x3C) || (e.sourceMap === 0x3C && e.targetMap === 0x3B));
        assert.ok(volcanoEdges.length >= 2);
        for (const e of volcanoEdges) {
            assert.notStrictEqual(e.kind, 'selector_portal', `edge #${e.id} (${e.sourceMap.toString(16)}->${e.targetMap.toString(16)}) should not be selector_portal`);
        }
        assert.ok(g.edges.some((e) => (e.destinationPrep?.length ?? 0) > 0), 'destinationPrep should be populated on edges');
        assert.ok(g.edges.some((e) => (e.departure?.length ?? 0) > 0), 'departure should be populated on edges');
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

    test('includes Raptor (0x5C) and Thraxx (0x18) northern exits as one_way_drop with trigger rects', () => {
        const raptorNorth = g.edges.find((e) => e.sourceMap === 0x5C && e.targetMap === 0x25 && e.kind === 'one_way_drop');
        assert.ok(raptorNorth && raptorNorth.rectSvg, 'Raptor northern exit 0x5C -> 0x25 must exist with trigger rect');
        const thraxxNorth = g.edges.find((e) => e.sourceMap === 0x18 && e.targetMap === 0x67 && e.kind === 'one_way_drop');
        assert.ok(thraxxNorth && thraxxNorth.rectSvg, 'Thraxx northern exit 0x18 -> 0x67 must exist with trigger rect');
    });

    test('resolves Quicksand Field (0x59) sandpit spit-out destinations away from source pits', () => {
        const pits59 = g.edges.filter((e) => e.sourceMap === 0x59 && e.targetMap === 0x59 && e.reason === 'pseudo_transition_router');
        assert.ok(pits59.length >= 30, `expected >= 30 sandpit spit-out edges in 0x59, got ${pits59.length}`);
        const sameSpot = pits59.filter((e) => e.rectSvg && e.tileX >= e.rectSvg.x1 && e.tileX <= e.rectSvg.x2 && e.tileY >= e.rectSvg.y1 && e.tileY <= e.rectSvg.y2);
        assert.strictEqual(sameSpot.length, 0, 'no sandpit should point back onto its own trigger rect');
        const pit0 = pits59.filter((e) => e.triggerIndices.includes(40));
        assert.ok(pit0.some((e) => e.tileX === 15 && e.tileY === 38), 'Pit 0 (step#40) must spit out to Pit 1 (15, 38)');
        const pit13 = pits59.filter((e) => e.triggerIndices.includes(1));
        assert.ok(pit13.length >= 5, `Pit 13 (step#1) should fan out to pits 6..11, got ${pit13.length}`);
        assert.ok(pit13.some((e) => e.tileX === 43 && e.tileY === 96) && pit13.some((e) => e.tileX === 25 && e.tileY === 84));
        assert.ok(pit13[0].destinationPrep?.some((s) => s.startsWith('sandpit(')), 'sandpit destinationPrep note expected');
    });
} else {
    console.log('\nworld-graph — ROM: no Evermore ROM in library — skipped');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
