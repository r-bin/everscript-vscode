// Emulator, Party tab: the camera between both players in rooms that hold several houses, where the enter script sets the part of the
// map one may see: both together, the view is vanilla's; however far they part, it never leaves that part.
import assert from 'node:assert';
import { BOY, DOG, picture, place, pokeByte, run, spot, word } from './harness.mts';
import { enter, setFlag, TOGETHER } from './play-bench.mts';
import type { Party } from './play-bench.mts';

const VIEW = [0xbf, 0xc1], SCREEN = [256, 224], HUT = 0x7e234b;
/** The part of the map that may be seen: left, top, right, bottom (MAP_X_START on). */
const EDGES = [0x23e9, 0x23eb, 0x23ed, 0x23ef];
const signed = (v: number): number => v << 16 >> 16;
const view = (): number[] => VIEW.map((a) => signed(word(a)));

interface Place { name: string; act: number; room: number; from: [number, number]; story?: () => void }
const PLACES: Place[] = [
    { name: 'a hut of act 1', act: 1, room: 0x51, from: [15, 27], story: () => pokeByte(HUT, 1) },
    { name: 'the shop of act 2', act: 2, room: 0x0c, from: [11, 21], story: () => setFlag(0x22ec, 0x40) },
    { name: 'the inn of act 2', act: 2, room: 0x0c, from: [8, 58] },
    { name: 'a house of act 3', act: 3, room: 0x7d, from: [54, 98], story: () => { pokeByte(HUT, 5); setFlag(0x22dd, 0x40); setFlag(0x22de, 0x80); setFlag(0x22dc, 0x04); } },
];
/** Both held at `boy` and `dog` until the view rests. */
const stand = (boy: number[], dog: number[]): number[] => { for (let i = 0; i < 160; i++) { place(BOY, boy[0], boy[1]); place(DOG, dog[0], dog[1]); run(1); } return view(); };

for (const p of PLACES) {
    const views = (party: Party): { edges: number[]; together: number[][]; apart: number[][] } => {
        enter(party, p.act, p.room, ...p.from, p.story);
        const edges = EDGES.map(word), [cx, cy] = spot(BOY), [l, t, r, b] = edges;
        const spots = [[cx, cy], [l + 40, cy], [r - 40, cy], [cx, t + 60], [cx, b - 30], [(l + r) >> 1, (t + b) >> 1]];
        const together = spots.map((s) => stand(s, s));
        const apart = party === 'vanilla' ? [] : [[spots[1], spots[2]], [spots[2], spots[1]], [spots[3], spots[4]], [spots[4], spots[3]], [[l + 40, t + 60], [r - 40, b - 30]]].map(([a, c]) => stand(a, c));
        picture(`camera-${p.room.toString(16)}-${p.from[1]}-${party}`);
        return { edges, together, apart };
    };
    const game = views('vanilla');
    for (const party of TOGETHER) {
        const { edges, together, apart } = views(party);
        assert.deepStrictEqual([edges, together], [game.edges, game.together], `${party}, ${p.name}: together, vanilla's view`);
        for (const v of apart) for (const i of [0, 1])
            assert.ok(v[i] >= edges[i] && v[i] <= Math.max(edges[i], edges[i + 2] - SCREEN[i]), `${party}, ${p.name}: apart, the view ${v} stays in ${edges}`);
    }
    console.log(`  ✓ ${p.name}: vanilla's view together, inside the house apart`);
}
