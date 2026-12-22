// Emulator, Party tab: two boys on the screens (SECOND_BOY_SCREENS): the HUD face, both stats pages, Weapon Skill, Alchemy Formulas and
// Action, compared as pictures with the first boy's own. A Dog keeps the game's pages.
import assert from 'node:assert';
import { ALCHEMY_RING, BOY, byte, bytes, DOG, joined, MASK, padsOf, picture, pixels, poke, pokeByte, preset, PRESETS, RIGHT, run, SECOND_RAM, SECOND_WEAPON, start, WEAPON, word } from './harness.mts';

const BOY_STATS = 0x0a26, DOG_STATS = 0x0a70, STATS = 0x4a, BOY_NAME = 0x2210, DOG_NAME = 0x2234, ATTACK = 0x19, ACTION_ROW = 0x0d11;
const SPEAR = 0x12, BONE = 0x02;
/** The options ring's items (ring item ids). */
const STATS_PAGE = 0x16, SKILL = 0x26, FORMULAS = 0x24, ACTION = 0x1a;
const press = (player: number, pad: number, wait = 45): void => { run(5, ...padsOf(player, pad)); run(wait); };
const boys = PRESETS.find((p: { id: string }) => p.id === 'boys').make();

/** Player `player` opens the options ring's item `item` as a full screen. */
function open(player: number, item: number): void {
    press(player, MASK.y, 80);
    choose(player, item);
}
/** Turns the open ring to `item` (it remembers where it was left) and picks it. */
function choose(player: number, item: number): void {
    const ring = word(0x95), chosen = () => word(ring + 4 + 2 * word(ring + 2));
    for (let i = 0; i < 8 && chosen() !== item; i++) press(player, RIGHT, 30);
    assert.strictEqual(chosen(), item, `player ${player}'s ring reaches item $${item.toString(16)}`);
    press(player, MASK.b, 140);
}
const close = (player: number): void => press(player, MASK.y, 150);
/** The part of the picture from (x, y), w × h. */
function part(p: Uint8Array, x: number, y: number, w: number, h: number): Buffer {
    return Buffer.concat(Array.from({ length: h }, (_, k) => Buffer.from(p.subarray(((y + k) * 256 + x) * 4, ((y + k) * 256 + x + w) * 4))));
}
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
/** The middle of the two faces of the field HUD (the room shows around them). */
const faces = (): [Buffer, Buffer] => { const p = pixels(); return [part(p, 12, 204, 8, 7), part(p, 236, 204, 8, 7)]; };

for (const act of [1, 2, 3, 4]) {
    start(boys, act); joined();
    // Both with the same weapon: the face wears its colours.
    poke(0x2441, BONE); run(60);
    picture(`screens-hud-act${act}`);
    const [left, right] = faces();
    assert.ok(same(left, right), `act ${act}: both HP boxes show the same boy's face`);
}
start(preset('coop'), 1); run(60);
assert.ok(!same(...faces()), 'the Dog keeps his own face');

// Two boys with the same figures have the same page, to the pixel.
const shared = preset('boys');
start(shared, 1); joined();
poke(0x2441, SPEAR); run(60);
const power = word(BOY_STATS + ATTACK) - 5;     // what the Horn Spear adds; the page of the second adds it to his own attack
for (let i = 0; i < STATS; i++) pokeByte(DOG_STATS + i, byte(BOY_STATS + i));
for (let i = 0; i < DOG_NAME - BOY_NAME; i++) pokeByte(DOG_NAME + i, byte(BOY_NAME + i));
for (const f of [0x2a, 0x94, 0x96]) poke(DOG + f, word(BOY + f));
poke(DOG_STATS + ATTACK, word(BOY_STATS + ATTACK) - power);
open(1, STATS_PAGE); picture('screens-same-1'); const boysPage = pixels(); press(1, MASK.r, 140); picture('screens-same-2'); const hisPage = pixels(); close(1);

assert.ok(same(boysPage, hisPage), "R shows the second boy on the same page as the first, with his weapon's power in the attack");

// His own figures, by R and from his own ring, both ways; leaving puts every word back.
start(boys, 1); joined();
poke(0x2441, SPEAR); poke(SECOND_WEAPON, BONE); run(60);
const words = () => [...bytes(BOY_STATS, 2 * STATS), ...bytes(BOY_NAME, 2 * (DOG_NAME - BOY_NAME)), word(BOY + 0x60), word(DOG + 0x60), word(BOY + 0x94), word(DOG + 0x94), word(BOY + 0x96), word(DOG + 0x96), word(WEAPON),
    word(SECOND_WEAPON), ...bytes(ALCHEMY_RING, 9), ...bytes(0x22ff, 30)];
run(60);
const before = words();
open(1, STATS_PAGE); const first = pixels(); picture('screens-stats-1');
press(1, MASK.r, 140); const second = pixels(); picture('screens-stats-1-R');
assert.strictEqual(word(WEAPON), BONE, 'his page shows his own weapon');
press(1, MASK.r, 140); assert.ok(same(first, pixels()), 'R again: the first boy');
press(1, MASK.r, 140); close(1);
assert.deepStrictEqual(words(), before, 'left on his page: everything is back');
open(2, STATS_PAGE); assert.ok(same(second, pixels()), 'his own ring opens his page');
press(2, MASK.r, 140); assert.ok(same(first, pixels()), "R there: the first boy's");
close(2);
assert.deepStrictEqual(words(), before, 'and back again');

// His armour, purse and weapon levels are on his page, the first boy's on the first's, whoever opened them.
const PLACES = [[0x0ac0, SECOND_RAM.worn, 6], [0x0ac6, SECOND_RAM.money, 12], [0x0add, SECOND_RAM.levels, 26]];
PLACES.forEach(([game, copy, n]) => { for (let i = 0; i < n; i++) if (game !== 0x0ac0) { pokeByte(game + i, i % 2 + 1); pokeByte(copy + i, 3 - i % 2); } });
const mine = PLACES.map(([game, , n]) => bytes(game, n)), his = PLACES.map(([, copy, n]) => bytes(copy, n)), shown = () => PLACES.map(([game, , n]) => bytes(game, n));
for (const player of [1, 2]) {
    open(player, STATS_PAGE); assert.deepStrictEqual(shown(), player === 1 ? mine : his, `player ${player}'s page has his own`); picture(`screens-own-${player}`);
    press(player, MASK.r, 140); assert.deepStrictEqual(shown(), player === 1 ? his : mine, "R: the other boy's"); close(player);
    assert.deepStrictEqual(shown(), mine, 'then the first boy\'s are back in the game');
}
for (let i = 0; i < 26; i++) { pokeByte(0x0add + i, i % 2); pokeByte(SECOND_RAM.levels + i, i % 2); } // the same levels again

// Weapon Skill opens on the page of the weapon in the presser's hand: swords for the bone, spears.
const skill = (player: number) => { open(player, SKILL); picture(`screens-skill-${player}`); const p = pixels(); close(player); return p; };
const spears = skill(1), swords = skill(2);
poke(0x2441, BONE); run(60);
assert.ok(!same(spears, swords) && same(skill(1), swords), "the second boy's Weapon Skill opens on his weapon's page, as the first's does with the bone");

// Alchemy Formulas: the same ring gives the same screen, his empty ring an empty one; the ingredients page too.
const formulas = (player: number, ring?: number[]) => {
    press(player, MASK.y, 80);
    ring?.forEach((f, i) => pokeByte(ALCHEMY_RING + i, f)); if (ring) for (let i = 0; i < 22; i++) pokeByte(0x22ff + i, 20);
    choose(player, FORMULAS); const list = pixels(); picture(`screens-formulas-${player}-${ring ? 'full' : 'own'}`);
    press(player, MASK.r, 100); const bag = pixels();
    press(player, MASK.r, 100); assert.ok(same(list, pixels()), 'R and back: the same list');
    close(player); return [list, bag];
};
const NINE = [36, 12, 30, 50, 0, 2, 4, 6, 8];
const empty = formulas(2);
// The start's three formulas have their ingredients beside them: the game places the icons by ring slot, from the last one on top.
open(1, FORMULAS); picture('screens-formulas-kit');
const kit = pixels(), icons = (p: Uint8Array, atY: number) => part(p, 190, atY, 56, 42);
assert.ok(!same(icons(kit, 38), icons(empty[0], 38)) && same(icons(kit, 116), icons(empty[0], 116)), 'the icons stand in the first rows, none below');
close(1);
for (const [i, name] of ['formulas', 'ingredients'].entries()) {
    const mine = formulas(1, NINE)[i], his = formulas(2, NINE)[i];
    assert.ok(same(mine, his), `${name}: the same things give the same screen for both boys`);
    assert.ok(!same(empty[i], his), `${name}: with nothing of his own his is empty`);
}

// Action: his row looks like the Boy's, 55 pixels lower, and the cursor starts on it from his ring.
// The charge levels it offers: the first boy's by his weapon's level, the second's by his weapon's.
const DOG_LEVEL = 0x0b07, dogs = word(DOG_LEVEL);
poke(0x0add + BONE, 0x0200); poke(SECOND_WEAPON, BONE); poke(SECOND_RAM.levels + BONE, 0x0300);
for (const player of [1, 2]) {
    open(player, ACTION);
    assert.deepStrictEqual([word(0x0add + BONE), word(DOG_LEVEL)], [0x0200, 0x0300], `player ${player}'s: each row by its own boy's level`);
    close(player);
    assert.deepStrictEqual([word(DOG_LEVEL), word(0x0add + BONE), word(SECOND_RAM.levels + BONE)], [dogs, 0x0200, 0x0300], 'left: all back');
}
poke(0x0add + BONE, 0x0100); poke(SECOND_RAM.levels + BONE, 0x0100);
open(2, ACTION); assert.strictEqual(word(ACTION_ROW), 2, "from his ring the cursor starts on his row"); close(2);
open(1, ACTION); assert.strictEqual(word(ACTION_ROW), 0, "from the first boy's on the first");
let row = pixels(), tries = 0;   // the chosen marker blinks
for (; tries < 20 && !same(part(row, 97, 62, 22, 28), part(row, 97, 117, 22, 28)); tries++) { run(1); row = pixels(); }
picture('screens-action');
assert.ok(tries < 20, 'both rows show the same boy');
close(1);
start(preset('coop'), 1);
open(1, ACTION); row = pixels(); picture('screens-action-dog');
assert.ok(!same(part(row, 97, 62, 22, 28), part(row, 97, 117, 22, 28)), "a Dog's row stays the game's");
console.log('  ✓ two boys: the HUD, stats, weapon skill, formulas and action screens show two boys');
