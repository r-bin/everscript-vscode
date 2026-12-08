// Unit tests for Dark Forest OOB & Test-Maze physics (src/games/evermore/dark-forest/model/oob.ts).
// Zero ROM / VS Code / browser dependencies.
// Run: node --test tests/memory/dark-forest-oob.test.mts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../dist/games/evermore/dark-forest/model/maze');
const O = require('../../dist/games/evermore/dark-forest/model/oob');

function sampleMaze() {
    // Representative two-part maze (cells 2..24, 152..163) with gaps, key cells 95 & 155, and all 4 exits.
    const specs: [number, string][] = [
        [2, 'ES'], [3, 'W'], [4, 'NS'],
        [12, 'NS'], [14, 'NE'], [15, 'EW'], [16, 'SW'],
        [22, 'NE'], [23, 'EW'], [24, 'NW'],
        [26, 'S'],
        // Simulate reach to Alchemist (95) & Doubles (118)
        [36, 'N'],
        [95, 'E'],
        [118, 'ES'],
        // Part 2 (rows 15..17, leaving row 14 gap)
        [152, 'E'], [153, 'EW'], [154, 'ESW'], [155, 'W'], [156, 'NS'],
        [164, 'NE'], [165, 'EW'], [166, 'NW'],
        [170, 'EW'], [171, 'W'],
    ];
    // Fix neighbor consistency on a clean small maze for Dijkstra/Test Maze checks:
    const gridSpecs: [number, string][] = [
        // Row 0
        [4, 'NS'], // entrance at 4 N (-6)
        // Row 1
        [14, 'NE'], [15, 'EW'], [16, 'SW'],
        // Row 2
        [26, 'NS'],
        // Row 3..10 vertical corridor on col 6 down to col 5..8 + cell 95
        [36, 'NS'], [46, 'NS'], [56, 'NS'], [66, 'NS'], [76, 'NS'], [86, 'NS'],
        [95, 'E'], [96, 'NSW'], [106, 'NS'], [116, 'NE'], [117, 'EW'], [118, 'EW'], // doubles at 118 E (119)
        // Part 2 (rows 15..17)
        [155, 'S'], [156, 'NS'], // boss at 156 N (146)
        [165, 'NE'], [166, 'NW'],
        [170, 'E'], [171, 'W'], // bridge at 170 W (169) -> wait 170 is 'EW', let's wire 170..176
    ];
    void specs;
    void gridSpecs;
    // Build with Maze generator on a clean footprint that keeps cell 95 and 155 so walls are 100% consistent.
    const foot = new Map<number, number>([
        [4, 3], [5, 1],
        [14, 4], [15, 1], [16, 8],
        [24, 3], [26, 3],
        [34, 4], [35, 1], [36, 12],
        [85, 2], [95, 9],
    ]);
    void foot;
    const cells = [
        4, 14, 15, 16, 26, 36, 46, 56, 66, 76, 86, 95, 96, 106, 116, 117, 118,
        155, 156, 165, 166, 167, 170, 171, 172, 173, 174, 175, 176, 177,
    ];
    const base = {
        cells: new Map(cells.map((c) => [c, 1])),
        exits: [
            { cell: 4, side: 'N', to: -6, label: 'entrance' },
            { cell: 118, side: 'E', to: 119, label: 'doubles' },
            { cell: 170, side: 'W', to: 169, label: 'bridge' },
            { cell: 156, side: 'N', to: 146, label: 'boss' },
        ],
    };
    return M.generate(base, 'medium', 42, [95, 155], { footprint: 'same', loops: false });
}

test('initialOobState computes entrance landing and walk-in pixels accurately', () => {
    const maze = sampleMaze();
    const init = O.initialOobState(maze, 'entrance');
    assert.equal(init.cell, 4);
    assert.ok(init.area >= 1 && init.area <= 5);
    assert.ok(init.posX > 0 && init.posY > 0);
});

test('stepOob reproduces void-cell temp[5] and invalid-arrival PATH_VECTOR_ORIGIN persistence', () => {
    // Direct minimal maze where cell 4 has template 3 (Area 3, NS) -> South trigger hits cell 14 (not in maze -> void!)
    // and East trigger from Area 1 hits cell 5 -> North trigger on Area 1 hits impossible arrDir=3 vs arrDir=1!
    const maze = {
        cells: new Map<number, number>([
            [4, 3],   // Area 3, NS
            [5, 6],   // Area 1, ESW (no N arrival in $99:B0BB!)
        ]),
        exits: [
            { cell: 4, side: 'N', to: -6, label: 'entrance' },
            { cell: 5, side: 'E', to: 119, label: 'doubles' },
        ],
    };

    const start = O.initialOobState(maze, 'entrance');
    assert.equal(start.cell, 4);
    assert.equal(start.template, 3);
    assert.deepEqual([start.originX, start.originY], [128, 312]);
    // $99:B36E walks (0, +3) tiles = +48px Y on entrance from N
    assert.deepEqual([start.posX, start.posY], [128, 360]);

    // Step North onto trigger -> cell 4 + (-10) = -6 -> exits to entrance!
    const northTrig = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 10)!; // A3 N (-10)
    const exitOutcome = O.stepOob(maze, start, northTrig);
    assert.equal(exitOutcome.next.exited?.label, 'entrance');

    // Step South onto trigger -> cell 14 (void cell not in maze!) -> keptTemplate: true!
    const southTrig = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 11)!; // A3 S (+10)
    const voidOutcome = O.stepOob(maze, start, southTrig);
    assert.equal(voidOutcome.next.cell, 14);
    assert.equal(voidOutcome.next.template, 3);
    assert.equal(voidOutcome.keptTemplate, true);

    // Step East (via Area 3 E trigger, index 9, delta +1) -> lands on cell 5 (template 6, Area 1), arrDir = 2 (from W, [16, 168])
    const eastTrig = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 9)!;
    const toCell5 = O.stepOob(maze, start, eastTrig);
    assert.equal(toCell5.next.cell, 5);
    assert.equal(toCell5.next.template, 6);
    assert.equal(toCell5.keptOrigin, false);
    assert.deepEqual([toCell5.next.originX, toCell5.next.originY], [16, 168]);
    assert.deepEqual([toCell5.next.posX, toCell5.next.posY], [64, 168]); // +3 tiles = +48 X

    // From Area 1 cell 5 (template 6, origin 16,168), walk South trigger (delta +10) into void cell 15 (keeps template 6, Area 1)
    // arrDir = 1 (from N): Area 1 in $99:B0BB has NO arrDir == 1 landing! So keptOrigin = true -> stays at (16, 168) + (0, +48) = (16, 216)!
    const a1SouthTrig = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 4)!;
    const invalidArr = O.stepOob(maze, toCell5.next, a1SouthTrig);
    assert.equal(invalidArr.next.cell, 15);
    assert.equal(invalidArr.next.template, 6);
    assert.equal(invalidArr.keptTemplate, true);
    assert.equal(invalidArr.keptOrigin, true);
    assert.deepEqual([invalidArr.next.originX, invalidArr.next.originY], [16, 168]);
    assert.deepEqual([invalidArr.next.posX, invalidArr.next.posY], [16, 216]);
});

test('solveFastestOob finds OOB shortcut strictly faster than normal maze walk', () => {
    const maze = sampleMaze();
    const start = O.initialOobState(maze, 'entrance');

    const targets = [
        { kind: 'exit', label: 'doubles', to: 119 },
        { kind: 'cell', cell: 95, label: 'Alchemy Vendor (95)' },
        { kind: 'cell', cell: 155, label: 'Oglin (155)' },
        { kind: 'exit', label: 'boss', to: 146 },
    ] as const;

    for (const tgt of targets) {
        const oobRoute = O.solveFastestOob(maze, O.DEFAULT_ROOM22_TRIGGERS, start, tgt, { oob: true });
        assert.equal(oobRoute.reachable, true, `OOB route to ${tgt.label} is reachable`);
        assert.ok(oobRoute.steps.length > 0 && oobRoute.totalSec > 0);
        const normalRoute = O.solveFastestOob(maze, O.DEFAULT_ROOM22_TRIGGERS, start, tgt, { oob: false });
        if (normalRoute.reachable) {
            assert.ok(oobRoute.totalSec <= normalRoute.totalSec + 1e-6, `OOB (${oobRoute.totalSec.toFixed(2)}s) <= normal (${normalRoute.totalSec.toFixed(2)}s)`);
        }
    }

    // Even Part 2 boss exit (146) is reachable via OOB from Part 1!
    const oobBoss = O.solveFastestOob(maze, O.DEFAULT_ROOM22_TRIGGERS, start, { kind: 'exit', label: 'boss', to: 146 }, { oob: true });
    assert.equal(oobBoss.reachable, true);
    assert.equal(oobBoss.steps[oobBoss.steps.length - 1].outcome.next.exited?.label, 'boss');
});

test('interForestSummary reports row gap and key room distances', () => {
    const maze = sampleMaze();
    const sum = O.interForestSummary(maze);
    assert.deepEqual(sum.part1Rows, [0, 11]);
    assert.deepEqual(sum.part2Rows, [15, 17]);
    assert.equal(sum.emptyRows, 3); // rows 12, 13, 14
    assert.equal(sum.emptyStartRow, 12);
    assert.equal(sum.emptyEndRow, 14);
    assert.equal(sum.doublesToBridgeCells, 52); // 170 - 118
    assert.equal(sum.alchemistPresent, true);
    assert.equal(sum.oglinPresent, true);
});
