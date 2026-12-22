// Emulator, Party tab: two boys, each levels the weapons by his own kills, played: each strikes an enemy dead and levels up, and charges
// as far as his own level.
import assert from 'node:assert';
import { boot, BOY, busNow, bytes, Cpu65816, DOG, joined, MASK, padsOf, picture, place, poke, preset, run, SECOND_IN, SECOND_RAM, STARTS, UP, WEAPON, word, x, y } from './harness.mts';

// Room $41: ten jungle flowers. The first boy holds a sword (2·4), the second the bone (2·1).
const ENEMIES = [0x3de5, 0x3e73, 0x3f01], SWORD = 8, BONE = 2;
const FIRST = 0x7e0add, HIS = 0x7e0000 + SECOND_RAM.levels, DOG_LEVEL = 0x7e0b07, BOY_MAX = 0x7e0a52;
const saved = { ...STARTS[1] };
Object.assign(STARTS[1], { room: 0x41, x: 300, y: 300 });
boot({ ...preset('boys'), own: ['weapon', 'levels'] }, 1);
Object.assign(STARTS[1], saved);
run(300);
joined();
poke(0x2441, SWORD); run(40);
assert.deepStrictEqual([word(WEAPON), bytes(HIS, 26)], [SWORD, Array(13).fill([0, 1]).flat()], 'he starts with every weapon at level 1');
const levels = () => ({ first: word(FIRST + SWORD), firstBone: word(FIRST + BONE), his: word(HIS + BONE), hisSword: word(HIS + SWORD), dog: word(DOG_LEVEL), boyMax: word(BOY_MAX) });
/** Player `player` strikes a flower of one hit point, put above his boy, dead. */
const kill = (player: number, enemy: number) => {
    const who = player === 1 ? BOY : DOG, other = player === 1 ? DOG : BOY;
    place(other, x(who) + 60, y(who) + 30);
    run(10, ...padsOf(player, UP));
    for (let i = 0; i < 8 && word(enemy + 0x2a); i++) { poke(enemy + 0x2a, 1); place(enemy, x(who), y(who) - 20); run(4, ...padsOf(player, MASK.b)); run(40); }
    assert.strictEqual(word(enemy + 0x2a), 0, `player ${player} killed it`);
};
const start = levels();
kill(2, ENEMIES[0]);
assert.deepStrictEqual(levels(), { ...start, his: 0x0104 }, "player 2's kill counts for his bone alone, not for the Dog's level");
kill(1, ENEMIES[1]);
assert.deepStrictEqual(levels(), { ...start, his: 0x0104, first: 0x0104 }, "player 1's for the first boy's sword");
poke(HIS + BONE, 0x01fc);
kill(2, ENEMIES[2]);
picture('own-levels-2');
assert.deepStrictEqual(levels(), { ...start, his: 0x0200, first: 0x0104 }, "level 2 for his bone; how far the first boy charges stays");
/** Held for 700 frames: how far player `player`'s boy charges. The first B may pick up what a flower left. */
const charge = (player: number) => { for (let i = 0; i < 3; i++) { run(4, ...padsOf(player, MASK.b)); run(80); } let most = 0; for (let i = 0; i < 700; i++) { run(1, ...padsOf(player, MASK.b)); most = Math.max(most, word((player === 1 ? BOY : DOG) + 0x2e)); } run(100); return most; };
run(200);
assert.deepStrictEqual([charge(1), charge(2)], [0x0400, 0x0800], 'the first boy charges to level 1, the second to level 2');
poke(FIRST + SWORD, 0x01fc);
kill(1, 0x3f8f);
assert.deepStrictEqual(levels(), { ...start, his: 0x0200, first: 0x0200, boyMax: 0x0800 }, "and the first boy's own level up");
assert.strictEqual(charge(1), 0x0800, 'lets him charge as far');
console.log('  ✓ two boys: each levels the weapon in his hand by his own kills, and charges by it');

// Player 1 may kill while player 2 reads a text: the second boy's things are in the game's places then. On the interpreter, this frame's
// WRAM with Second.in set by hand: the kill still counts for the first boy, whose levels lie in Second.
{
    const bus = busNow(), at = (a: number) => bus.wram[a - 0x7e0000] | bus.wram[a - 0x7e0000 + 1] << 8;
    bus.wram[SECOND_IN - 0x7e0000] = 1;
    const cpu = new Cpu65816(bus), mine = at(HIS + SWORD), theirs = at(FIRST + SWORD);
    assert.strictEqual(mine, 0x0100, 'one that does not level up');
    Object.assign(cpu, { a: 0, x: 0, y: 0x1234, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
    cpu.call(0x8f973e);
    assert.deepStrictEqual([at(HIS + SWORD), at(FIRST + SWORD), bus.wram[SECOND_IN - 0x7e0000], cpu.y], [mine + 4, theirs, 1, 0x1234], "during player 2's text, the first boy's kill is the first boy's");
    console.log("  ✓ two boys: a kill while the other's script runs (interpreter)");
}
