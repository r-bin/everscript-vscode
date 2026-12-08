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
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [0x2358], selectorStrings: [], hookMask: 0x0001,
        sharesSplitState: true,
    }), 'character_switch');

    // The same hook without a cell both rooms read is the Escape spell's way out.
    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x06, targetMap: 0x55, sourceKind: 'attach_script', reason: 'exit_special',
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [], selectorStrings: [], hookMask: 0x0001,
    }), 'escape_hook');

    // A flight is a flight by what its script runs (mode-7 opcode 0x99), whatever rooms it joins.
    assert.strictEqual(model.classifyConnectionKind({
        sourceMap: 0x10, targetMap: 0x20, sourceKind: 'step-on', reason: 'exit_special',
        bidirectional: false, hasReverseRoom: false, selectorAddrs: [], selectorStrings: [], runsFlight: true,
    }), 'windwalker_flight');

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

test('evaluateExitBlockQuality scores good, review, poor (missing/oversized/unknown), and na', () => {
    const line = (summary: string, addressSnes = 0x940000) => ({
        addressSnes, opcode: 0x22, opcodeHex: '0x22', size: 1, bytesHex: '22', summary,
        terminal: false, untraced: false, unsupported: false, depth: 0, indent: 0, flat: 0, in: -1, thread: -1,
    });
    const mkMs = (n: number) => ({
        entry: 0x940000, lines: Array.from({ length: n }, (_, i) => line(`op_${i}`, 0x940000 + i)),
        blocks: [], slices: [], entities: {},
    });
    const mkSec = (lines: number[], destPrepLines: number[], departureLines: number[], excludedLines: number[]) => ({
        id: 0, depth: 0, kind: 'exit_room' as const, title: 'Exit room', summary: '',
        startLine: 0, endLine: Math.max(0, lines.length - 1), lines, ownLines: lines,
        startAddr: 0x940000, endAddr: 0x940005, addrs: [0x940000], ownAddrs: [0x940000],
        instructionCount: lines.length, ownInstructionCount: lines.length,
        exit: {
            targetMap: 0x34, targetName: 'dest', tileX: 1, tileY: 2, enterDirection: 1, selectorWrites: [],
            splitClean: excludedLines.length === 0, unknownPreOps: [], unknownAddrs: [],
            logic: {
                exitLines: [...departureLines, ...destPrepLines], exitAddrs: [],
                departureLines, departureAddrs: [], destinationPrepLines: destPrepLines, destinationPrepAddrs: [],
                excludedLines, excludedAddrs: [], excludedKinds: [], nestedSectionIds: [],
            },
        },
    });

    const good = model.evaluateExitBlockQuality(
        { reason: 'exit_door', unknownPreOps: [], destinationPrep: ['load_map(0x34, 1, 2)'] },
        mkSec([0, 1, 2], [2], [0, 1], []), mkMs(3), 3,
    );
    assert.strictEqual(good.quality, 'good');

    const review = model.evaluateExitBlockQuality(
        { reason: 'exit_door', unknownPreOps: ['$22ec:1 = 1'], destinationPrep: ['load_map(0x59, 1, 2)'] },
        mkSec([0, 1], [1], [0], []), mkMs(2), 2,
    );
    assert.strictEqual(review.quality, 'review');

    const poorMissing = model.evaluateExitBlockQuality(
        { reason: 'exit_door', unknownPreOps: [], destinationPrep: ['load_map(0x34, 1, 2)'] },
        undefined, mkMs(5), 5,
    );
    assert.strictEqual(poorMissing.quality, 'poor');
    assert.strictEqual(poorMissing.hasBlock, false);

    const poorHuge = model.evaluateExitBlockQuality(
        { reason: 'exit_conditional', unknownPreOps: [], destinationPrep: ['load_map(0x36, 1, 2)'] },
        mkSec([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [10], [0], [1, 2, 3, 4, 5]), mkMs(12), 12,
    );
    assert.strictEqual(poorHuge.quality, 'poor');

    const na = model.evaluateExitBlockQuality(
        { reason: 'pseudo_transition', unknownPreOps: [], destinationPrep: ['pseudo_warp(1, 2)'] },
        undefined, mkMs(0), 0,
    );
    assert.strictEqual(na.quality, 'na');
});

if (ROM && existsSync(ROM)) {
    console.log('\nworld-graph — ROM');
    const rom = new vm.ScriptRom(new Uint8Array(readFileSync(ROM)));
    const g: WorldGraph = model.buildWorldGraph(rom);

    test('derived from the scripts: flights, landing pads, scene rooms, pyramid switches and each act\'s dog form and currency', () => {
        const roomsOf = (pred: (r: WorldGraph['rooms'][number]) => boolean) => g.rooms.filter(pred).map((r) => r.mapId).sort((a, b) => a - b);
        assert.deepStrictEqual(roomsOf((r) => r.role === 'windwalker_hub'), [0x04, 0x36, 0x39, 0x3A], 'landing pads: a flight leaves, the enter script picks the landing');
        assert.deepStrictEqual(roomsOf((r) => r.role === 'cutscene_only'), [0x02, 0x03, 0x31, 0x32, 0x50, 0x53, 0x61, 0x6A], 'scene rooms: no trigger leads in or out');
        const flights = g.edges.filter((e) => e.kind === 'windwalker_flight');
        assert.strictEqual(flights.length, 32);
        const pads = new Set([0x04, 0x36, 0x39, 0x3A, 0x46]);
        assert.ok(flights.every((e) => pads.has(e.sourceMap) && pads.has(e.targetMap)), 'every flight joins the pads and the lab');
        const switches = g.edges.filter((e) => e.kind === 'character_switch');
        assert.strictEqual(switches.length, 14);
        assert.ok(switches.every((e) => [0x06, 0x55, 0x56].includes(e.sourceMap) && [0x06, 0x55, 0x56].includes(e.targetMap)), 'only the pyramid');
        const act = (a: string) => g.rooms.find((r) => r.act === a)?.actState;
        assert.deepStrictEqual(act('Prehistoria'), { dogForm: 2, currency: 0 });
        assert.deepStrictEqual(act('Antiqua'), { dogForm: 6, currency: 3 });
        assert.deepStrictEqual(act('Gothica'), { dogForm: 8, currency: 6 });
        assert.deepStrictEqual(act('Omnitopia'), { dogForm: 12, currency: 9 });
        assert.deepStrictEqual(act('Podunk'), { dogForm: 10 });
    });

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

    test('populates exitBlock audit and extracts swappable next-room-prep exit scripts without exit animations', () => {
        const rawBytes = readFileSync(ROM);
        const romBytes = rawBytes.length % 0x8000 === 0x200 ? rawBytes.subarray(0x200) : rawBytes;
        assert.ok(g.edges.every((e) => e.exitBlock !== undefined), 'every edge must carry an exitBlock audit');

        const e33 = g.edges.find((e) => e.sourceMap === 0x33 && e.targetMap === 0x34);
        assert.ok(e33 && e33.exitBlock?.quality === 'good', `0x33->0x34 should be good, got ${e33?.exitBlock?.quality}`);
        const ex33 = model.extractEdgeExitScript(romBytes, e33);
        const texts33 = ex33.exitScript.map((l: { text: string }) => l.text).join('\n');
        assert.ok(texts33.includes('load_map('), 'exitScript must include load_map');
        assert.ok(texts33.includes('IN_ANIMATION') && texts33.includes('TRANSITION_ENTER_DIRECTION'), 'exitScript must unfold next-room writes from transition globals');
        assert.ok(!/fade_out|walk_by_direct|sleep\(/.test(texts33), 'exitScript must exclude exit animations');

        const e35 = g.edges.find((e) => e.sourceMap === 0x35 && e.targetMap === 0x59);
        assert.ok(e35 && e35.exitBlock?.quality === 'review', `0x35->0x59 should be review, got ${e35?.exitBlock?.quality}`);

        const eWw = g.edges.find((e) => e.sourceMap === 0x04 && e.targetMap === 0x36 && e.kind === 'windwalker_flight');
        assert.ok(eWw && eWw.exitBlock?.quality === 'poor' && eWw.exitBlock.excludedIns >= 4, 'Windwalker 0x04->0x36 should be poor (oversized block)');
        const exWw = model.extractEdgeExitScript(romBytes, eWw);
        assert.strictEqual(exWw.exitScript.filter((l: { text: string }) => l.text.includes('load_map(')).length, 1, 'Windwalker exitScript isolates the selected edge load_map');

        const ePseudo = g.edges.find((e) => e.reason === 'pseudo_transition' || e.reason === 'pseudo_transition_router');
        assert.ok(ePseudo && ePseudo.exitBlock?.quality === 'na', 'pseudo-transitions should be n/a');
    });

    test('splits Dark Forest (0x22) into 2 pseudo rooms with dedicated 1:1 entrances and exits', () => {
        const forest = model.readDarkForestLayout(rom);
        assert.ok(forest && forest.cells.size === 140 && forest.exits.length === 4, 'vanilla Dark Forest has 140 cells and 4 exits');
        const sg = model.splitDarkForestGraph(g, forest);
        assert.strictEqual(sg.rooms.length, 128);
        const p1 = sg.rooms.find((r: { mapId: number }) => r.mapId === model.DARK_FOREST_PART1_ID);
        const p2 = sg.rooms.find((r: { mapId: number }) => r.mapId === model.DARK_FOREST_PART2_ID);
        assert.ok(p1 && p1.realMapId === 0x22 && p1.outEdgeIds.length === 2 && p1.inEdgeIds.length === 2 && p1.coupledCount === 2);
        assert.ok(p2 && p2.realMapId === 0x22 && p2.outEdgeIds.length === 2 && p2.inEdgeIds.length === 2 && p2.coupledCount === 2);
        assert.ok(p1.outEdgeIds.some((id: number) => sg.edges[id].targetMap === 0x21) && p1.outEdgeIds.some((id: number) => sg.edges[id].targetMap === 0x1f));
        assert.ok(p2.outEdgeIds.some((id: number) => sg.edges[id].targetMap === 0x1f) && p2.outEdgeIds.some((id: number) => sg.edges[id].targetMap === 0x20));
    });

    test('splits the reused maps into pseudo rooms: castle sides, fire pits, waterfall halves', () => {
        const sg: WorldGraph = model.splitPseudoRooms(g);
        const node = (real: number, part: number) => sg.rooms.find((r) => r.mapId === model.pseudoRoomId(real, part))!;
        const outTo = (n: { outEdgeIds: number[] }, m: number) => n.outEdgeIds.some((id) => sg.edges[id].targetMap === m);
        const inFrom = (n: { inEdgeIds: number[] }, m: number) => n.inEdgeIds.some((id) => sg.edges[id].sourceMap === m);
        assert.strictEqual(sg.rooms.length, g.rooms.length + 6);
        // Castle: the flag picks the side; each side keeps its own town's doors.
        const ebon = node(0x7c, 1), ivor = node(0x7c, 2);
        assert.ok(inFrom(ebon, 0x5d) && outTo(ebon, 0x5d) && !outTo(ebon, 0x6e), '0x7C Ebon Keep side ↔ courtyard 0x5D');
        assert.ok(inFrom(ivor, 0x6e) && outTo(ivor, 0x6e) && !outTo(ivor, 0x5d), '0x7C Ivor Tower side ↔ hall 0x6E');
        assert.ok(outTo(node(0x74, 1), 0x12) && !outTo(node(0x74, 1), 0x79) && outTo(node(0x74, 2), 0x79), '0x74 sewers by side');
        assert.ok(outTo(node(0x7b, 1), model.pseudoRoomId(0x7c, 1)) && !outTo(node(0x7b, 1), model.pseudoRoomId(0x7c, 2)), 'castle links stay on their side');
        assert.ok(node(0x7b, 2).palette === 7 && node(0x7b, 1).palette === undefined && node(0x7c, 1).palette === 7);
        // Fire pit: $237D picks the pit.
        assert.ok(inFrom(node(0x36, 1), 0x5b) && outTo(node(0x36, 1), 0x5b) && !inFrom(node(0x36, 1), 0x66));
        assert.ok(inFrom(node(0x36, 2), 0x66) && outTo(node(0x36, 2), 0x66) && !outTo(node(0x36, 2), 0x5b));
        // Waterfall: the camp door is on the left half; the drop behind the falls lands on the right half, which leads on to the cave.
        const right = node(0x6b, 1), left = node(0x6b, 2);
        assert.ok(inFrom(left, 0x2f) && outTo(left, model.pseudoRoomId(0x6b, 1)) && outTo(right, 0x4b) && !outTo(left, 0x4b));
        assert.ok(left.palette === 7 && right.palette === undefined && right.view?.x1 === 64);
        for (const p of sg.doorPairs) {
            const a = sg.edges[p.edgeA], b = sg.edges[p.edgeB];
            assert.ok(a.sourceMap === b.targetMap && a.targetMap === b.sourceMap && a.pairedEdgeId === b.id && b.pairedEdgeId === a.id, `pair ${p.id}`);
        }
    });

    test('pseudo-room palettes match the enter scripts: palette 7 behind the castle flag the table says', () => {
        // The write runs when the flag holds if it sits inside `if! (flag) goto X` (before X), when it is clear if it is X.
        for (const [mapId, side] of [[0x74, 1], [0x7b, 0], [0x7c, 1], [0x7d, 1]] as const) {
            const list = [...vm.walk(rom, [vm.roomScripts(rom, mapId).enter], true).instructions.entries()].sort((a, b) => a[0] - b[0]);
            const at = list.find(([, ins]) => { const f = vm.facts(ins); return f.k === 'write' && f.addr === 0x2437 && f.value === 7; })![0];
            const guard = list.filter(([a, ins]) => ins.opcode === 0x09 && /^if! \(<0x22dd, 0x40>\)/.test(vm.printed(ins).text)
                && a < at && ins.target !== null && ins.target >= at).pop();
            assert.ok(guard, `room 0x${mapId.toString(16)}: a LOAD_EAST_CASTLE test guards the palette write`);
            const runsWhenSet = guard[1].target > at;
            const spec = model.PSEUDO_ROOMS.find((s: { rooms: number[] }) => s.rooms.includes(mapId));
            const part = spec.parts.find((p: { value: number }) => p.value === (runsWhenSet ? 1 : 0));
            assert.strictEqual(runsWhenSet ? 1 : 0, side, `room 0x${mapId.toString(16)}`);
            assert.strictEqual(part.palettes?.[mapId], 7, `room 0x${mapId.toString(16)}: palette 7 on the ${part.label} side`);
        }
    });
} else {
    console.log('\nworld-graph — ROM: no Evermore ROM in library — skipped');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
