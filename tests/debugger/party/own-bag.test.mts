// Emulator, Party tab: two boys, each his own ingredients and consumables: his ring, a cast, a gourd by either.
import assert from 'node:assert';
import { BOY, bytes, castHeal, DOG, joined, MASK, padsOf, place, pokeByte, preset, run, SECOND_BAG, SECOND_IN, start, toggle, UP, word } from './harness.mts';

// Each boy's own ingredients and consumables (OWN_INGREDIENTS, OWN_CONSUMABLES: Second.ingredients and .consumables, 22 + 8 bytes as the
// game lays them out from $7E:22FF). His first use takes the first boy's into Second and leaves him an empty bag.
const BAG = 0x7e22ff, bag = (at: number) => bytes(at, 30);
const ownBag = { ...preset('boys'), own: ['ingredients', 'consumables'] };
start(ownBag, 1);
joined();
const firstBag = bag(BAG);
assert.ok(firstBag.some(Boolean), "the act's start gives the first boy some ingredients");
toggle(2, true);
assert.deepStrictEqual([word(SECOND_IN) & 0xff, bag(BAG), bag(SECOND_BAG)], [1, Array(30).fill(0), firstBag], "player 2's first ring: his own bag, empty; the first boy's kept");
pokeByte(BAG + 22, 3);     // three petals for him
toggle(2, false);
const hisBag = Array(30).fill(0); hisBag[22] = 3;
assert.deepStrictEqual([bag(BAG), bag(SECOND_BAG)], [firstBag, hisBag], "closed: the first boy's bag back, the second's kept");
toggle(1, true);
assert.deepStrictEqual(bag(BAG), firstBag, "player 1's ring has the first boy's bag");
toggle(1, false);
// His Heal costs his ingredients, not the first boy's: give him a copy of the first boy's, then cast.
let emptied: number[] = [];
const cast = castHeal(2, ownBag, () => {
    toggle(2, true); toggle(2, false);
    emptied = bag(BAG);
    firstBag.forEach((n, i) => pokeByte(SECOND_BAG + i, n));
});
assert.deepStrictEqual(cast, [2, DOG, true], "with own bags, player 2's Heal: the second boy casts it");
const spent = bag(SECOND_BAG).reduce((a, n) => a + n, 0), had = firstBag.reduce((a, n) => a + n, 0);
assert.deepStrictEqual([bag(BAG), spent < had], [emptied, true], `the Heal took his ingredients (${had} → ${spent}), the first boy's stay`);
// A gourd player 2's boy opens (any boy loots, LOOT 'everyone') fills his bag; the first boy's stays (north of (392, 215), act 1).
const gourd = (player: number) => {
    const s = { ...ownBag, rules: { ...ownBag.rules, loot: 'everyone' } };
    start(s, 1);
    joined();
    const who = player === 1 ? BOY : DOG, other = player === 1 ? DOG : BOY;
    place(BOY, 392, 215); run(150);
    place(who, 392, 215); place(other, 340, 215); run(10);
    toggle(2, true); toggle(2, false);  // his first use: the first boy's into Second, his empty bag ...
    const first = bag(BAG), second = bag(SECOND_BAG);   // ... back out: first = the first boy's, second = his (empty)
    run(40, ...padsOf(player, UP)); run(3);
    run(5, ...padsOf(player, MASK.b)); run(160);
    const sum = (b: number[]) => b.reduce((a, n) => a + n, 0);
    return [sum(bag(BAG)) - sum(first), sum(bag(SECOND_BAG)) - sum(second), word(SECOND_IN) & 0xff];
};
const [p2First, p2His, p2In] = gourd(2);
assert.ok(p2First === 0 && p2His > 0 && p2In === 0, `player 2's gourd: his bag +${p2His}, the first boy's +${p2First}, the first boy's back after the script`);
const [p1First, p1His] = gourd(1);
assert.ok(p1First > 0 && p1His === 0, `player 1's gourd: the first boy's bag +${p1First}, his +${p1His}`);
console.log('  ✓ two players: two boys, each his own ingredients and consumables (ring, cast, gourd)');
