// Emulator, Party tab: two boys and one pad plugged in: the second boy, always the AI's, still has his own weapon and purse, as X shows them.
import assert from 'node:assert';
import { boot, BOY, built, byte, DOG, DOWN, MASK, P2, place, poke, preset, RIGHT, run, SECOND_RAM, SECOND_WEAPON, SnesBus, STARTS, WEAPON, word } from './harness.mts';

const RING_PTR = 0x7e0095, WEAPONS_RING = 0x07a4, DOG_STATS = 0x0a70;
const FIRST = 0x7e0ac6, HIS = 0x7e0000 + SECOND_RAM.money;
const room = STARTS[1];
const alone = (own: string[], at: object = {}) => {
    const saved = { ...room };
    Object.assign(room, at);
    boot({ ...preset('boys'), own, killMoney: 'killer' }, 1, undefined, undefined, 1);
    Object.assign(room, saved);
    run(100);
    assert.strictEqual(word(P2), 0, 'nobody joined: one pad');
};
const animations = (w: number) => {
    const bus = new SnesBus(built), rd = (a: number) => bus.read(a) | bus.read(a + 1) << 8, at = 0xc40000 + rd(0xc43874 + w);
    return Array.from({ length: 7 }, (_, i) => rd(at + 8 + 2 * i));
};
const his = () => Array.from({ length: 7 }, (_, i) => word(DOG_STATS + 0x32 + 2 * i));

// X opens his menu; the weapon chosen there is in his hand, and the first boy's stays.
alone(['weapon']);
place(BOY, 232, 300); place(DOG, 272, 300); run(60);
poke(0x22da, 0x3ffe);                   // every weapon found
poke(0x2441, 8); run(40);               // the first boy takes the Neutron Blade
assert.deepStrictEqual(his(), animations(2), 'he holds his bone, not the first boy\'s blade');
const tap = (pad: number) => { run(4, pad); run(40); };
tap(MASK.x);
for (let i = 0; i < 8 && word(RING_PTR) !== WEAPONS_RING; i++) tap(DOWN);
assert.strictEqual(word(RING_PTR), WEAPONS_RING, 'X, then his weapons ring');
const cursor = () => byte(WEAPONS_RING + 4 + 2 * word(WEAPONS_RING + 2)) - 0x28 + 2;
for (let i = 0; i < 16 && cursor() !== 6; i++) tap(RIGHT);
tap(MASK.b); tap(MASK.b); run(60);
assert.deepStrictEqual([word(SECOND_WEAPON), word(WEAPON)], [6, 8], 'the Crusader Sword is his, the first boy keeps his own');
assert.deepStrictEqual(his(), animations(6), 'and he swings it');
console.log('  ✓ two boys, one pad: the weapon chosen in his menu is in his hand');

// What he strikes down pays his purse. The AI strikes a flower of one hit point beside him, the first boy far off.
alone(['money'], { room: 0x41, x: 300, y: 300 });
run(200);
const flower = Array.from({ length: 10 }, (_, i) => 0x3de5 + 0x8e * i).find((e) => word(e + 0x2a))!, was = [word(FIRST), word(HIS)];
for (let i = 0; i < 1500 && word(flower + 0x2a); i++) {
    poke(flower + 0x2a, 1);
    place(flower, word(DOG + 0x1a), word(DOG + 0x1c) - 20);
    run(1);
}
assert.strictEqual(word(flower + 0x2a), 0, 'the AI strikes it down');
run(80);
const paid = [word(FIRST) - was[0], word(HIS) - was[1]];
assert.ok(paid[0] === 0 && paid[1] > 0, `his kill pays him (${paid})`);
console.log("  ✓ two boys, one pad: his kill's money is his");
