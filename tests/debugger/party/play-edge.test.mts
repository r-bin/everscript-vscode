// Emulator, Party tab: the room's edge. The pyramid's outside ($06), entered from the desert ($05), puts whoever comes second at x = 1272,
// outside the box a step must end in (ROOM_EDGE_MIN..MAX: 14..1265): that player walks along the edge and in, never out of the room.
import assert from 'node:assert';
import { BOY, DOG, DOWN, LEFT, place, poke, RIGHT, ROOM, run, spot, UP, word } from './harness.mts';
import { enter, own, TOGETHER, walk } from './play-bench.mts';

const DESERT = 0x05, PYRAMID = 0x06, INSIDE = 1265, STRIP = 1272;
const push = (player: number, way: number, frames: number): number[] => {
    const who = own(player), [x, y] = spot(who);
    walk(player, way, frames);
    const [x2, y2] = spot(who);
    return [x2 - x, y2 - y];
};
for (const party of TOGETHER) for (const first of [1, 2]) {
    const second = 3 - first, name = `${party}, player ${first} first`;
    enter(party, 2, DESERT, 8, 113);
    place(BOY, 60, 904); place(DOG, 76, 904); if (first === 2) { place(DOG, 60, 904); place(BOY, 76, 904); } run(30);
    for (let i = 0; i < 40 && word(ROOM) === DESERT; i++) walk(first, LEFT, 5);
    run(500);
    assert.strictEqual(word(ROOM), PYRAMID, `${name}: in the pyramid's room`);
    assert.strictEqual(spot(own(second))[0], STRIP, `${name}: the other one on the exit strip`);
    // Along the edge, both ways, and not outwards.
    assert.ok(push(second, DOWN, 20)[1] > 8, `${name}: down along the edge`);
    assert.ok(push(second, UP, 20)[1] < -8, `${name}: and up`);
    assert.strictEqual(push(second, RIGHT, 40)[0], 0, `${name}: not out of the room`);
    walk(second, RIGHT | DOWN, 20);
    assert.strictEqual(spot(own(second))[0], STRIP, `${name}: nor diagonally`);
    walk(second, UP, 200);
    const top = spot(own(second))[1];
    assert.ok(top > 840, `${name}: the trees above stop him (${top})`);
    assert.strictEqual(word(ROOM), PYRAMID, `${name}: the exit waits until he has left it once`);
    walk(second, DOWN, 25);
    assert.ok(push(second, LEFT, 12)[0] < -10, `${name}: and into the room`);
    assert.ok(spot(own(second))[0] <= INSIDE);
    // Now he may leave by the same strip.
    for (let i = 0; i < 20 && word(ROOM) === PYRAMID; i++) walk(second, RIGHT, 5);
    run(300);
    assert.strictEqual(word(ROOM), DESERT, `${name}: back out by the strip`);
}
// All four sides alike: the box drawn anew around somebody on open ground in the desert, who then stands 6 px outside it.
const BOX = { [LEFT]: 0x7e0f48, [UP]: 0x7e0f4a, [RIGHT]: 0x7e0f4c, [DOWN]: 0x7e0f4e }, BACK = { [LEFT]: RIGHT, [RIGHT]: LEFT, [UP]: DOWN, [DOWN]: UP };
for (const party of ['vanilla', ...TOGETHER] as const) {
    enter(party, 2, DESERT, 8, 113);
    for (const side of [LEFT, RIGHT, UP, DOWN]) for (const player of party === 'vanilla' ? [1] : [1, 2]) {
        const who = own(player), axis = side === LEFT || side === RIGHT ? 0 : 1, was = word(BOX[side]), out = side === LEFT || side === UP ? -1 : 1;
        place(own(3 - player), 120, 904); place(who, 80, 904); run(20);
        const edge = spot(who)[axis] - 6 * out;
        poke(BOX[side], out < 0 ? edge : edge + 1);
        const name = `${party}, player ${player}, outside on ${side.toString(16)}`;
        assert.strictEqual(push(player, side, 30)[axis], 0, `${name}: no further out`);
        const back = push(player, BACK[side], 14)[axis] * -out;
        if (party === 'vanilla') assert.ok(back === 0, `${name}: the game refuses the way in too`);
        else assert.ok(back > 8, `${name}: in again (${back})`);
        poke(BOX[side], was);
    }
}
console.log('  ✓ outside the box on any of the four sides: in, never further out; the game without two players refuses both');
console.log('  ✓ the pyramid from the desert: the second one in walks along the edge and in, not out; then leaves by the same exit');
