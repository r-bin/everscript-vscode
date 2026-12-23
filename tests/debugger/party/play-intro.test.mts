// Emulator, Party tab: the game's opening in the lab, the Boy alone: player 2 has nobody to play until the Dog is there in the jungle,
// as in vanilla.
import assert from 'node:assert';
import { BOY, DOG, LEFT, MASK, padsOf, picture, place, poke, RIGHT, RING, ROOM, run, spot, UP, word, x, y } from './harness.mts';
import { bothWalk, enter, entities, free, held, LIFE, moves, out, press, SCRIPT_BUSY, setFlag, TOGETHER } from './play-bench.mts';

const LAB = 0x46, JUNGLE = 0x38;
const on = (times: number, done: () => boolean): void => { for (let i = 0; i < times && !done(); i++) press(1, MASK.b, 40); };

for (const party of TOGETHER) {
    enter(party, 0, LAB, 62, 37, () => setFlag(0x22ec, 0x20), 100);
    on(400, () => out() === 1 && !held(BOY));
    assert.strictEqual(out(), 1, 'the Boy is alone');
    assert.ok(moves(1, LEFT) || moves(1, RIGHT), 'player 1 walks');
    run(30);
    const at = [spot(BOY), spot(DOG)];
    run(40, 0, LEFT); press(2, MASK.y, 60);
    assert.deepStrictEqual([spot(BOY), spot(DOG), word(RING) & 0x8000], [...at, 0], 'player 2 moves nobody and opens no ring');
    place(BOY, 552, 232); run(20); run(20, UP); press(1, MASK.b, 60); // the gourd with the Bazooka: two enemies follow
    on(60, () => entities().length >= 3 && !held(BOY));
    picture(`intro-${party}`);
    for (let i = 0; i < 200 && out(); i++) {
        const foes = entities().filter((e) => word(e + LIFE) && word(e + LIFE) < 900 && y(e) > 100 && y(e) < 700);
        for (const e of foes) poke(e + LIFE, 1);
        if (foes[0]) place(BOY, x(foes[0]), y(foes[0]) + 50);
        poke(BOY + LIFE, 300);
        run(6, UP); run(5, ...padsOf(1, MASK.b)); run(60);
    }
    on(300, () => word(ROOM) !== LAB); run(900);
    on(100, () => free() && !word(SCRIPT_BUSY));
    assert.deepStrictEqual([word(ROOM), out()], [JUNGLE, 0], `${party}: the jungle, both there`);
    bothWalk(`${party}, in the jungle`);
    console.log(`  ✓ ${party}: the Boy alone in the lab, then both walk in the jungle`);
}
