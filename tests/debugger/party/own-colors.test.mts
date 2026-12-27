// Emulator, Party tab: two boys, each in his own colors, whatever he holds: the pictures' palettes as the screen has them (CGRAM through the
// upload queue's source, the work-RAM copy of the slot, and the picture itself).
import assert from 'node:assert';
import { BOY, built, busNow, busU16, Cpu65816, DOG, joined, picture, pixels, place, poke, preset, run, start, vanilla, WEAPON, word } from './harness.mts';

const SLOT = { boy: 0x6349, dog: 0x6369 };
const words = (at: number, n: number) => Array.from({ length: n }, (_, i) => word(at + 2 * i));
const weaponPalette = (w: number) => busU16(vanilla, 0xc40000 + busU16(vanilla, 0xc43874 + w) + 4);
const inRom = (palette: number, from: number, n: number) => Array.from({ length: n }, (_, i) => busU16(vanilla, 0x900000 + palette + 2 * (from + i)));
/** Eleven colors no palette of the game has. */
const mine = Array.from({ length: 11 }, (_, i) => 0x0420 * (i + 2) + 1), other = mine.map((c) => c ^ 0x1c);
/** How many pixels of the picture show `color`, as this core draws it (5 bits a channel, whatever it does with the low ones). */
const shown = (color: number) => {
    const p = pixels(), five = (v: number) => v >> 3;
    let n = 0;
    for (let i = 0; i < p.length; i += 4) if (five(p[i]) === (color & 31) && five(p[i + 1]) === (color >> 5 & 31) && five(p[i + 2]) === (color >> 10 & 31)) n++;
    return n;
};

for (const own of [[], ['ring', 'weapon']]) {
    const s = { ...preset('boys'), own, dogColors: Array(5).fill(mine) };
    start(s, 1);
    joined();
    place(BOY, 232, 300); place(DOG, 272, 300);
    for (const w of [2, 0x0a, 0x12, 0x1a]) {
        poke(0x2441, w); run(40);
        const palette = weaponPalette(w);
        assert.strictEqual(word(WEAPON), w);
        assert.deepStrictEqual(words(SLOT.dog, 11), mine, `weapon ${w}: the second boy keeps his colors`);
        assert.deepStrictEqual(words(SLOT.dog + 22, 3), inRom(word(0x0a79), 12, 3), "colors 12-14 are his weapon's");
        assert.deepStrictEqual(words(SLOT.boy, 14), inRom(palette, 1, 14), "the first boy wears the game's");
        picture(`own-colors-${own.length}-${w}`);
        assert.ok(mine.filter((c) => shown(c) > 0).length >= 6, 'and they are on the screen');
    }
}
console.log('  ✓ two boys: the second in his own colors, his weapon in its own');

// Colors for player 1 only do not reach the second boy.
start({ ...preset('boys'), boyColors: other }, 1);
assert.deepStrictEqual([words(SLOT.boy, 11), words(SLOT.dog, 11)], [other, inRom(0xad0b, 1, 11)], "player 1's colors stay his");
// Per act: an act without a choice keeps the game's.
start({ ...preset('boys'), dogColors: [null, mine, other, null, null] }, 1);
assert.deepStrictEqual(words(SLOT.dog, 11), mine);
start({ ...preset('boys'), dogColors: [null, mine, other, null, null] }, 2);
assert.deepStrictEqual(words(SLOT.dog, 11), other, "another act, that act's colors");
start({ ...preset('boys'), dogColors: [null, mine, other, null, null] }, 3);
assert.deepStrictEqual(words(SLOT.dog, 11), inRom(word(0x0a79), 1, 11), 'an act without a choice');
console.log('  ✓ two boys: colors per boy and per act');

// What reads his palette again: a status effect's tint and its end ($90:CA38, $90:C9CD), and the low-HP flash ($8F:9667, $8F:96CF).
start({ ...preset('boys'), dogColors: Array(5).fill(mine) }, 1);
const cpuAt = (at: number) => {
    const bus = busNow(), cpu = new Cpu65816(bus);
    Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
    cpu.call(at);
    return (a: number) => bus.wram[a] | bus.wram[a + 1] << 8;
};
// The end of an effect, from where it takes the Dog's side to its return; then its tint, up to the same copy.
const after = cpuAt(0x90c9cd);
assert.deepStrictEqual(Array.from({ length: 11 }, (_, i) => after(0x08ac + 2 * i)), mine, 'a status effect gives his colors back');
for (const site of [0x90c9cd, 0x90ca38]) assert.deepStrictEqual(Array.from(built.slice(site & 0x3fffff, (site & 0x3fffff) + 10)), [0xa2, 0x67, 0x63, 0xa0, 0, 0, 0xbf, 0, 0, 0x7e]);
// The flash points at the same copy.
for (const site of [0x8f9667, 0x8f96cf]) assert.deepStrictEqual(Array.from(built.slice(site & 0x3fffff, (site & 0x3fffff) + 12)), [0xa2, 0x67, 0x63, 0xe8, 0xe8, 0x86, 0x26, 0xa9, 0x7e, 0, 0x85, 0x28]);
// Played: a real status on him comes and goes, and his colors are back.
poke(DOG + 0x9a, 1); run(30); poke(DOG + 0x9a, 0); run(30);
assert.deepStrictEqual(words(SLOT.dog, 11), mine);
console.log('  ✓ two boys: his colors come back after an effect');
