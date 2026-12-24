// Emulator, Party tab: two boys, each his own purse, played: who gets a kill's money, struck down or by a formula; and a shop.
import assert from 'node:assert';
import { ALCHEMY_RING, boot, BOY, byte, DOG, joined, MASK, P2, padsOf, place, poke, pokeByte, preset, run, SECOND_BAG, SECOND_RAM, SECOND_RING, STARTS, UP, word, x, y } from './harness.mts';

const FIRST = 0x7e0ac6, HIS = 0x7e0000 + SECOND_RAM.money, INGREDIENTS = 0x7e22ff, RING_PTR = 0x7e0095, ALCHEMY = 0x07ec, FLASH = 2 * 15;
const ENEMIES = Array.from({ length: 16 }, (_, i) => 0x3de5 + 0x8e * i);
const saved = { ...STARTS[1] };
/** Room $41, ten flowers and some mosquitos, with `own` apart. */
const jungle = (killMoney: string) => {
    Object.assign(STARTS[1], { room: 0x41, x: 300, y: 300 });
    boot({ ...preset('boys'), own: ['ring', 'money'], killMoney }, 1);
    Object.assign(STARTS[1], saved);
    run(300);
    joined();
};
const purses = () => [word(FIRST), word(HIS)];
const paid = (what: () => void) => { const was = purses(); what(); return purses().map((n, i) => n - was[i]); };
/** Player `player` strikes a flower of one hit point, put above his boy, dead. */
const strike = (player: number, enemy: number) => {
    const who = player === 1 ? BOY : DOG;
    place(player === 1 ? DOG : BOY, x(who) + 60, y(who) + 30);
    run(10, ...padsOf(player, UP));
    for (let i = 0; i < 8 && word(enemy + 0x2a); i++) { poke(enemy + 0x2a, 1); place(enemy, x(who), y(who) - 20); run(4, ...padsOf(player, MASK.b)); run(40); }
    assert.strictEqual(word(enemy + 0x2a), 0, `player ${player} killed it`);
    run(60);
};
/** Player `player` casts Flash from his ring; every enemy has one hit point, and the other boy struck each last. */
const flash = (player: number) => {
    const tap = (b: number) => { run(4, ...padsOf(player, b)); run(40); };
    for (const ring of [ALCHEMY_RING, SECOND_RING]) for (let i = 0; i < 9; i++) pokeByte(ring + i, (ring === ALCHEMY_RING) === (player === 1) && !i ? FLASH : 0xff);
    for (const bag of [INGREDIENTS, SECOND_BAG]) for (let i = 0; i < 22; i++) pokeByte(bag + i, 20);
    tap(MASK.y); run(40);
    for (let i = 0; i < 4 && word(RING_PTR) !== ALCHEMY; i++) tap(UP);
    assert.strictEqual(word(RING_PTR), ALCHEMY, 'the alchemy ring');
    tap(MASK.b);
    run(4, ...padsOf(player, MASK.b)); run(10);
    for (const e of ENEMIES) if (word(e + 0x2a)) { poke(e + 0x2a, 1); poke(e + 0x72, player === 1 ? DOG : BOY); }
    run(400);
};

jungle('killer');
const [flower] = paid(() => strike(1, ENEMIES[0]));
assert.ok(flower > 0, 'a flower pays');
assert.deepStrictEqual(paid(() => strike(2, ENEMIES[1])), [0, flower], "player 2's kill pays the second boy alone");
const [mine, his] = paid(() => flash(2));
assert.ok(mine === 0 && his > 0, `player 2's Flash kills: its money is the second boy's (${mine}, ${his})`);
const [first, second] = paid(() => flash(1));
assert.ok(first > 0 && second === 0, `player 1's Flash: the first boy's (${first}, ${second})`);
console.log("  ✓ two boys: a kill's money goes to the killer, with a weapon or a formula");

jungle('both');
assert.deepStrictEqual([paid(() => strike(1, ENEMIES[0])), paid(() => strike(2, ENEMIES[1]))], [[flower, flower], [flower, flower]], 'set to both: each kill pays both in full');
console.log("  ✓ two boys: a kill's money to both");

// A shop: Horace ($2E) sells five Limestone for 120 talons, after his talk's selection. Player 2's boy pays with his money, gets them in
// his bag, and cannot pay again with what is left, though the first boy is rich.
{
    const FOUND_DOG = 0x7e225f, SCRIPT_BUSY = 0x7e1436, LIMESTONE = 8, PRICE = 120, SHOP = 0x0ba1;
    Object.assign(STARTS[1], { room: 0x2e, x: 20, y: 20 });
    boot({ ...preset('boys'), own: ['ingredients', 'money'] }, 1);
    Object.assign(STARTS[1], saved);
    run(200);
    joined();
    pokeByte(FOUND_DOG, byte(FOUND_DOG) | 0x20);
    pokeByte(INGREDIENTS + LIMESTONE, 0);
    const press = (pad: number, wait: number) => { run(5, 0, pad); run(wait); };
    const shop = (money: number) => {
        poke(FIRST, 1000); poke(HIS, money);
        const bag = byte(SECOND_BAG + LIMESTONE), firstBag = byte(INGREDIENTS + LIMESTONE);
        place(BOY, 190, 190); place(DOG, 136, 146); run(20); run(10, 0, UP); run(3); press(MASK.b, 60);
        for (let i = 0; i < 12 && word(RING_PTR) !== SHOP; i++) press(i < 6 ? MASK.b : i === 6 ? MASK.y : MASK.b, 150);
        assert.strictEqual(word(RING_PTR), SHOP, 'the shop ring');
        press(MASK.b, 100); press(MASK.b, 100);
        for (let i = 0; i < 12 && word(SCRIPT_BUSY); i++) press(MASK.y, 120);
        assert.strictEqual(word(SCRIPT_BUSY), 0, 'the talk is over');
        return [word(FIRST), word(HIS), byte(INGREDIENTS + LIMESTONE) - firstBag, byte(SECOND_BAG + LIMESTONE) - bag];
    };
    assert.deepStrictEqual(shop(PRICE + 10), [1000, 10, 0, 5], 'five Limestone from his purse into his bag');
    assert.deepStrictEqual(shop(PRICE - 1), [1000, PRICE - 1, 0, 0], 'one talon short: nothing sold, though the first boy could pay');
    // Select the frame after B: his player is out and pad 1 answers, but the talk he began still deals in his things.
    poke(FIRST, 1000); poke(HIS, PRICE + 10);
    const his = byte(SECOND_BAG + LIMESTONE), firsts = byte(INGREDIENTS + LIMESTONE), one = (pad: number, wait: number) => { run(5, pad); run(wait); };
    place(BOY, 190, 190); place(DOG, 136, 146); run(20); run(10, 0, UP); run(3);
    run(1, 0, MASK.b); run(1, 0, MASK.select); run(60);
    assert.strictEqual(word(P2), 0, 'the AI has the second boy');
    for (let i = 0; i < 12 && word(RING_PTR) !== SHOP; i++) one(i < 6 ? MASK.b : i === 6 ? MASK.y : MASK.b, 150);
    assert.strictEqual(word(RING_PTR), SHOP, 'the shop ring, on pad 1');
    const shown = word(FIRST);
    one(MASK.b, 100); one(MASK.b, 100);
    for (let i = 0; i < 12 && word(SCRIPT_BUSY); i++) one(MASK.y, 120);
    assert.deepStrictEqual([shown, word(FIRST), word(HIS), byte(INGREDIENTS + LIMESTONE) - firsts, byte(SECOND_BAG + LIMESTONE) - his], [PRICE + 10, 1000, 10, 0, 5], 'the shop shows and takes his money, and fills his bag');
    console.log("  ✓ two boys: a shop takes player 2's money and fills his bag, also when he goes to the AI right after B");
}
