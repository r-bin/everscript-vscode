// Emulator, Party tab: the Dog alone in act 3's maze, the banquet and the prison, up to the Boy's rescue. Only player 2 plays
// meanwhile, as in vanilla only the Dog does: player 1's pad, ring button and Select do nothing.
import assert from 'node:assert';
import { BOY, CONTROLLED, DOG, DOWN, LEFT, MASK, picture, place, pokeByte, RING, ROOM, run, spot, word, x } from './harness.mts';
import { bothWalk, enter, free, out, press, SCRIPT_BUSY, TOGETHER, until, walk } from './play-bench.mts';

const KITCHEN = 0x71, MAZE = 0x73, PRISON = 0x74, STORY = 0x7e234b, OPEN = 0x8000;
const ring = (): boolean => (word(RING) & OPEN) !== 0;

for (const party of TOGETHER) {
    enter(party, 3, KITCHEN, 170, 170, () => pokeByte(STORY, 0x60));
    assert.ok(until(() => word(ROOM) === MAZE, 1, MASK.b, 40, 40), 'the Dog is sent into the maze');
    run(200);
    assert.strictEqual(out(), 2, 'the Boy is out');
    let at = spot(DOG);
    walk(1, LEFT, 40); assert.deepStrictEqual(spot(DOG), at, 'player 1 moves nothing');
    walk(2, LEFT, 40); assert.ok(x(DOG) < at[0] - 8, 'player 2 walks'); run(20);
    press(2, MASK.y, 60); assert.ok(ring(), "player 2's ring opens"); picture(`maze-${party}`);
    press(2, MASK.y, 60); assert.ok(!ring(), 'and closes');
    press(1, MASK.y, 60); assert.ok(!ring(), "player 1's does not");
    at = spot(DOG); press(1, MASK.select, 60); walk(1, LEFT, 30); assert.deepStrictEqual(spot(DOG), at, "player 1's Select gives him nothing");
    // The way out is a hole; then the banquet and the prison play by themselves.
    place(DOG, 1464, 712); run(60);
    for (let i = 0; i < 140 && !(word(ROOM) === PRISON && out() === 2 && free() && !word(SCRIPT_BUSY)); i++) press(1 + i % 2, MASK.b, 60);
    assert.strictEqual(word(ROOM), PRISON, `${party}: the prison`);
    run(120); place(DOG, 240, 260); run(20); walk(2, DOWN, 80); run(200);
    assert.ok(until(free, 2, MASK.b, 20), 'the talk at the door ends');
    assert.deepStrictEqual([out(), word(CONTROLLED)], [0, BOY], `${party}: both are in, player 1 leads the Boy`);
    bothWalk(`${party}, after the rescue`);
    console.log(`  ✓ ${party}: player 2 alone through the maze, then the Boy is free and both walk`);
}
