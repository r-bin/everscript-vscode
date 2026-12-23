// Emulator, Party tab: the bottom floor of act 2's pyramid. While the two are parted, player 2 works a switch, leaps down and Select
// changes floors; once both are in (after the bosses), either player steps on the paired floor plates.
import assert from 'node:assert';
import { BOY, byte, DOG, DOWN, MASK, padsOf, picture, place, pokeByte, ROOM, run, UP, word } from './harness.mts';
import { bothWalk, calm, enter, out, own, setFlag, TOGETHER, walk } from './play-bench.mts';

const PYRAMID = 0x55, FLOORS = [0x7e2357, 0x7e2358], SWITCHES = 0x22e0, PLATES = 0x22e1;
const at = (tx: number, ty: number): [number, number] => [(tx - 6) * 16 + 8, (ty - 13) * 16 + 8];

for (const party of TOGETHER) {
    enter(party, 2, PYRAMID, 138, 144, () => { pokeByte(FLOORS[0], 0); pokeByte(FLOORS[1], 1); });
    const [sx, sy] = at(84, 50);
    place(DOG, sx, sy + 60); calm(200);
    walk(2, UP, 50); calm(300); assert.ok(byte(SWITCHES) & 0x20, 'player 2 steps on the switch'); picture(`pyramid-${party}`);
    walk(2, DOWN, 50); calm(20); assert.ok(!(byte(SWITCHES) & 0x20), 'and off it');
    const [lx, ly] = at(75, 71);
    place(DOG, lx, ly); calm(30); walk(2, DOWN, 60); calm(150);
    const before = [word(ROOM), out()];
    run(6, ...padsOf(1, MASK.select)); calm(300);
    assert.notDeepStrictEqual([word(ROOM), out()], before, 'Select brings the other one, on his floor');
    for (const player of [1, 2]) for (const [tx, ty, plate, dir] of [[85, 77.5, 8, UP], [91, 77.5, 16, UP], [100.5, 78.5, 32, UP]]) {
        enter(party, 2, PYRAMID, 138, 144, () => { setFlag(0x22e3, 0x40); for (const f of FLOORS) pokeByte(f, 1); }, 60);
        const [px, py] = at(tx, ty), from = dir === UP ? 50 : -30;
        place(BOY, px, py + from); place(DOG, px, py + from); calm(40);
        place(own(player), px, py + from); place(own(3 - player), px + 6, py + from);
        for (let i = 0; i < 90 && !(byte(PLATES) & plate); i++) walk(player, dir, 2);
        assert.ok(byte(PLATES) & plate, `${party}: player ${player} steps on plate ${plate}`);
        calm(500);
        bothWalk(`${party}, after plate ${plate} by player ${player}`);
    }
    console.log(`  ✓ ${party}: switch, leap and Select apart; the plates by either player`);
}
