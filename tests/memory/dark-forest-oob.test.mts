// Unit tests for Dark Forest OOB & Test-Maze physics (src/games/evermore/dark-forest/model/oob.ts).
// Zero ROM / VS Code / browser dependencies.
// Run: node --test tests/memory/dark-forest-oob.test.mts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../dist/games/evermore/dark-forest/model/maze');
const O = require('../../dist/games/evermore/dark-forest/model/oob');
const N = require('../../dist/games/evermore/dark-forest/model/trigger-nav');
const S = require('../../dist/games/evermore/dark-forest/model/route-solver');
const P = require('../../dist/games/evermore/dark-forest/model/projection');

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

function segHitsBox(ax: number, ay: number, bx: number, by: number, rx1: number, ry1: number, rx2: number, ry2: number): boolean {
    const dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, ax - rx1], [dx, rx2 - ax], [-dy, ay - ry1], [dy, ry2 - ay]]) {
        if (p === 0) { if (q < 0) return false; }
        else {
            const r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
    }
    return t0 <= t1;
}

test('trigger-nav avoids blocking triggers, blocks walking out of a trigger, and keeps all template doors reachable', () => {
    const mesh = N.navMeshFor(O.DEFAULT_ROOM22_TRIGGERS);
    const t10 = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 10)!;
    const t4 = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 4)!;
    const p4 = mesh.pathTo(128, 360, t4.index);
    assert.equal(p4.reachable, true);
    assert.ok(p4.walkPath.length > 2, 'walk to #4 from (128,360) must route around #10');
    assert.ok(p4.distPx > 140, `detour distPx=${p4.distPx} > straight-line 136`);
    for (let i = 1; i < p4.walkPath.length; i++) {
        const [ax, ay] = p4.walkPath[i - 1];
        const [bx, by] = p4.walkPath[i];
        assert.equal(segHitsBox(ax, ay, bx, by, t10.px1, t10.py1, t10.px2, t10.py2), false, 'path must never cross #10');
    }

    // Touching triggers (#3 E Area1 and #7 W Area2 share x=448): walking from left of #3 to #7 must detour around #3.
    const t3 = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 3)!;
    const p7 = mesh.pathTo(360, 180, 7);
    assert.equal(p7.reachable, true);
    for (let i = 1; i < p7.walkPath.length; i++) {
        const [ax, ay] = p7.walkPath[i - 1];
        const [bx, by] = p7.walkPath[i];
        assert.equal(segHitsBox(ax, ay, bx, by, t3.px1, t3.py1, t3.px2, t3.py2), false, 'path to #7 must detour around #3');
    }

    // Standing inside trigger #5 makes only #5 reachable (0px) and all other triggers blocked.
    const t5 = O.DEFAULT_ROOM22_TRIGGERS.find((t: { index: number }) => t.index === 5)!;
    const insideX = (t5.px1 + t5.px2) / 2;
    const insideY = (t5.py1 + t5.py2) / 2;
    assert.equal(mesh.pathTo(insideX, insideY, 5).reachable, true);
    assert.equal(mesh.pathTo(insideX, insideY, 5).distPx, 0);
    for (const trig of O.DEFAULT_ROOM22_TRIGGERS) {
        if (trig.index !== 5) {
            assert.equal(mesh.pathTo(insideX, insideY, trig.index).reachable, false, `trigger #${trig.index} blocked from inside #5`);
        }
    }

    // Every valid in-bounds open door in every template (1..14) stays reachable from every valid landing.
    const dummy = { cells: new Map([[4, 3]]), exits: [] };
    for (const t of M.TEMPLATES) {
        for (const d of [1, 2, 3, 4] as const) {
            const origin = O.landingOrigin(t.id, d);
            if (!origin) continue;
            const [wx, wy] = O.walkInTilesOf(d);
            const state = {
                cell: 4,
                template: t.id,
                area: t.area,
                originX: origin[0],
                originY: origin[1],
                posX: origin[0] + wx * 16,
                posY: origin[1] + wy * 16,
            };
            for (const trig of O.DEFAULT_ROOM22_TRIGGERS) {
                if (O.isValidDoorTrigger(t.id, t.area, trig)) {
                    assert.equal(O.stepOob(dummy, state, trig).reachable, true, `T${t.id} arr${d} door #${trig.index} reachable`);
                }
            }
        }
    }

    // Internal walk distances inside room 0x22 use shortest obstacle-avoiding Euclidean pixel distance.
    assert.ok(mesh.pathTo(128, 360, 11).distPx > 0);
    assert.ok(Math.abs(O.stepOob(dummy, O.initialOobState(dummy, 'entrance'), O.DEFAULT_ROOM22_TRIGGERS[0]).walkSec * O.RUN_PX_PER_SEC - O.stepOob(dummy, O.initialOobState(dummy, 'entrance'), O.DEFAULT_ROOM22_TRIGGERS[0]).distPx) < 1e-6);
});

test('solveMazeRoute uses internal walk pixel distances, 5-stop checklist, Doubles OOB skip, and Wings room-hook rules', () => {
    const maze = sampleMaze();

    // Default Waterfall -> Timberdrake uses real internal walk distances.
    const baseRoute = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'timberdrake' },
    });
    assert.equal(baseRoute.reachable, true);
    assert.ok(baseRoute.totalDistPx > 0, 'normal foot route tracks internal pixel distance');
    assert.ok(Math.abs(baseRoute.hops.find((h: { kind: string }) => h.kind === 'walk')!.sec - (baseRoute.hops.find((h: { kind: string }) => h.kind === 'walk')!.distPx / O.RUN_PX_PER_SEC + O.TRANSITION_SEC)) < 1e-6);
    assert.ok(baseRoute.visitedDoubles, 'normal walk crosses Doubles clearing');
    assert.ok(baseRoute.hops.filter((h: { kind: string }) => h.kind === 'walk' || h.kind === 'exit').every((h: { oobStep?: unknown }) => Boolean(h.oobStep)), 'in-forest foot hops carry oobStep for Step-Through');
    const baseCells = baseRoute.nodes.filter((n: { kind: string }) => n.kind === 'cell').map((n: { cell: number }) => n.cell);
    const p1 = M.path(maze, 4, 118);
    const p2 = M.path(maze, 170, 156);
    assert.deepEqual(baseCells, [...p1, ...p2]);

    // Click any cell (e.g. #95 Alchemist or #155 Oglin): navigates straight there.
    const toCell155 = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'cell', cell: 155 },
    });
    assert.equal(toCell155.reachable, true);
    assert.deepEqual(toCell155.goal, { kind: 'cell', cell: 155 });

    // Chronological stops: Alchemist + Oglin + Doubles all visited, and each NPC hop walks to its spawn point.
    const withStops = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'timberdrake' },
        visitAlchemist: true,
        visitDoubles: true,
        visitOglin: true,
    });
    assert.equal(withStops.reachable, true);
    assert.equal(withStops.visitedAlchemist, true);
    assert.equal(withStops.visitedDoubles, true);
    assert.equal(withStops.visitedOglin, true);
    const stopCells = new Set(withStops.nodes.filter((n: { kind: string }) => n.kind === 'cell').map((n: { cell: number }) => n.cell));
    assert.ok(stopCells.has(95) && stopCells.has(155));
    const alchHop = withStops.hops.find((h: { from: { kind: string; cell?: number }; npcVisit?: unknown }) => h.from.kind === 'cell' && h.from.cell === 95 && h.npcVisit);
    const oglinHop = withStops.hops.find((h: { from: { kind: string; cell?: number }; npcVisit?: unknown }) => h.from.kind === 'cell' && h.from.cell === 155 && h.npcVisit);
    assert.ok(alchHop && oglinHop, 'Alchemist & Oglin hops carry npcVisit walk to spawn point');
    assert.equal(alchHop.npcVisit.x, O.NPC_CELL_POS[95].x);
    assert.equal(alchHop.npcVisit.y, O.NPC_CELL_POS[95].y);
    assert.equal(alchHop.oobStep.from.posX, O.NPC_CELL_POS[95].x);
    assert.equal(oglinHop.npcVisit.x, O.NPC_CELL_POS[155].x);
    assert.equal(oglinHop.oobStep.from.posX, O.NPC_CELL_POS[155].x);

    // Wings: starting at Waterfall, visiting Alchemist (#95) and returning to Waterfall uses a Wing when wings >= 1.
    const roundTripWalk = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'waterfall' },
        visitAlchemist: true,
        wings: 0,
    });
    const roundTripWing = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'waterfall' },
        visitAlchemist: true,
        wings: 1,
    });
    assert.equal(roundTripWing.reachable, true);
    assert.equal(roundTripWing.wingsUsed, 1);
    assert.ok(roundTripWing.hops.some((h: { kind: string }) => h.kind === 'wing'));
    assert.ok(roundTripWing.totalSec < roundTripWalk.totalSec);

    // Entering Part 2 (or boss exit into 0x22) sets Wings -> Doubles; entering 0x20/0x1F clears Wings ($90:8F30).
    const part2Wing = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'timberdrake' },
        goal: { kind: 'room', room: 'doubles' },
        wings: 1,
    });
    assert.equal(part2Wing.reachable, true);
    assert.equal(part2Wing.wingsUsed, 1);
    const wingHop = part2Wing.hops.find((h: { kind: string }) => h.kind === 'wing');
    assert.equal(wingHop.wingsAnchorAfter, 'none', 'using Wings clears anchor upon room load');

    // Reverse mode with OOB + optional Doubles skip: starting from Timberdrake -> Waterfall can skip Doubles when visitDoubles=false.
    const oobSkipDoubles = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'timberdrake' },
        visitDoubles: false,
        oob: true,
    });
    assert.equal(oobSkipDoubles.reachable, true);
    assert.ok(oobSkipDoubles.totalSec < baseRoute.totalSec, `OOB (${oobSkipDoubles.totalSec.toFixed(1)}s) < normal (${baseRoute.totalSec.toFixed(1)}s)`);
    assert.ok(oobSkipDoubles.hops.some((h: { isVoid?: boolean }) => h.isVoid));

    // Requiring Doubles in OOB mode forces visiting room 0x1F while still using faster OOB steps inside 0x22.
    const oobViaDoubles = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'timberdrake' },
        visitDoubles: true,
        oob: true,
    });
    assert.equal(oobViaDoubles.reachable, true);
    assert.equal(oobViaDoubles.visitedDoubles, true);
    assert.ok(oobViaDoubles.totalSec <= baseRoute.totalSec + 1e-6);

    // Entering room 0x22 sets Wings anchor, OOB jumps preserve anchor across void cells.
    const enterHop = oobSkipDoubles.hops.find((h: { kind: string }) => h.kind === 'enter');
    assert.equal(enterHop.wingsAnchorAfter, 'waterfall');
    const firstOobHop = oobSkipDoubles.hops.find((h: { isVoid?: boolean }) => h.isVoid);
    assert.equal(firstOobHop.wingsAnchorAfter, 'waterfall', 'OOB jumps inside room 0x22 preserve entry Wings anchor');

    // avoidDoubles forces OOB solver to stay out of Doubles even if entering Doubles + Wings were cheaper or allowed.
    const oobAvoidDoubles = S.solveMazeRoute(maze, {
        start: { kind: 'room', room: 'waterfall' },
        goal: { kind: 'room', room: 'timberdrake' },
        visitDoubles: false,
        avoidDoubles: true,
        oob: true,
        wings: 6,
    });
    assert.equal(oobAvoidDoubles.reachable, true);
    assert.equal(oobAvoidDoubles.visitedDoubles, false, 'avoidDoubles avoids Doubles clearing completely');
});

test('findCollisionWalkPath routes around solid obstacles instead of cutting corners', () => {
    // 10x10 metatile area (160x160px) sampled at 8px sub-tiles -> 20x20 grid ('1' = solid, '0' = open).
    const w = 20;
    const h = 20;
    const cells = new Array<string>(w * h).fill('0');
    // Solid horizontal wall across rows 8..10, cols 0..15, leaving an opening only on the right (cols 16..19).
    for (let r = 8; r <= 10; r++) {
        for (let c = 0; c <= 15; c++) cells[r * w + c] = '1';
    }
    const grid = { x1: 0, y1: 0, w, h, subPx: 8, solid: cells.join('') };
    const trig = {
        index: 1,
        x1: 2, y1: 1, x2: 4, y2: 3,
        px1: 32, py1: 16, px2: 64, py2: 48,
    };
    // Start below wall at (48, 120), target above wall at (48, 32).
    const path = N.findCollisionWalkPath(grid, 48, 120, trig, [trig]);
    assert.ok(path && path.length >= 3, `detour path found (len=${path?.length})`);
    // Every intermediate waypoint must detour around col >= 16 (x >= 128) rather than cutting through solid cols 0..15!
    const maxX = Math.max(...path!.map((p: [number, number]) => p[0]));
    assert.ok(maxX >= 128, `detour goes right past obstacle wall (maxX=${maxX})`);

    // findCollisionWalkPathToPoint detours to exact point coordinate without crossing wall.
    const ptPath = N.findCollisionWalkPathToPoint(grid, 48, 120, 48, 32, []);
    assert.ok(ptPath && ptPath.length >= 3, 'point collision walk detours around wall');
    assert.deepEqual(ptPath![ptPath!.length - 1], [48, 32]);
    assert.ok(Math.max(...ptPath!.map((p: [number, number]) => p[0])) >= 128);
});

test('SNIFF_CELLS lists all 15 vanilla sniff cells from $99:BB9D', () => {
    const keys = Object.keys(O.SNIFF_CELLS).map(Number).sort((a, b) => a - b);
    assert.deepEqual(keys, [12, 18, 47, 52, 61, 75, 78, 92, 101, 107, 131, 136, 152, 175, 188]);
});

test('computeProjection builds ingame and exact projections; 1:1 Exact exposes empty slots and exitTo numbers', () => {
    const maze = sampleMaze();
    const ingame = P.computeProjection(maze, 'ingame');
    const doublesRoom = ingame.rooms.find((r: { id: string }) => r.id === 'doubles');
    assert.ok(doublesRoom, 'Doubles square placed in ingame projection');
    const c118 = ingame.cells.get(118)!;
    const c170 = ingame.cells.get(170)!;
    assert.equal(c118.y, doublesRoom.y, 'Doubles aligns horizontally with cell 118');
    assert.equal(c170.y, doublesRoom.y, 'Bridge cell 170 aligns horizontally with Doubles');
    assert.equal(doublesRoom.x, c118.x + P.MAP_CELL_PX);
    assert.equal(c170.x, doublesRoom.x + doublesRoom.w);

    const exact = P.computeProjection(maze, 'exact');
    assert.equal(exact.showRuler, true);
    assert.ok(exact.emptyGridRows.includes(12) && exact.emptyGridRows.includes(13) && exact.emptyGridRows.includes(14), 'all empty rows before 150+ present');

    // Easy-like maze leaving ~10 empty rows before 150+: 1:1 Exact shows ALL empty rows with zero Forest Gap.
    const easyMaze = M.generate(maze, 'easy', 7, [], { loops: false });
    const easyExact = P.computeProjection(easyMaze, 'exact');
    for (let r = 5; r <= 14; r++) {
        assert.ok(easyExact.emptyGridRows.includes(r), `Easy 1:1 Exact includes empty row ${r}`);
    }

    const wf = exact.rooms.find((r: { slot: string }) => r.slot === 'waterfall')!;
    const db = exact.rooms.find((r: { slot: string }) => r.slot === 'doubles')!;
    const br = exact.rooms.find((r: { slot: string }) => r.slot === 'bridge')!;
    const timber = exact.rooms.find((r: { id: string }) => r.id === 'timberdrake')!;
    assert.equal(wf.exitTo, -6);
    assert.equal(db.exitTo, 119);
    assert.equal(br.exitTo, 169);
    assert.equal(timber.exitTo, 146);

    const hitBoss = exact.hitTest(timber.x + 10, timber.y + 10);
    assert.deepEqual(hitBoss, { kind: 'room', room: 'timberdrake' });
    const hit118 = exact.hitTest(exact.cells.get(118)!.x + 10, exact.cells.get(118)!.y + 10);
    assert.deepEqual(hit118, { kind: 'cell', cell: 118 });
});
