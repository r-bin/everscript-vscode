// Emulator, Party tab: two boys in a shop, each at the counter himself: the ring stands around him, its counts are what he would add to,
// he pays with his purse and what he buys is his; the other boy's things do not change. An armour shop and one of consumables.
import assert from 'node:assert';
import { boot, BOY, byte, bytes, CTX, DOG, joined, MASK, padsOf, picture, place, poke, pokeByte, PRESETS, run, SECOND_RAM, STARTS, UP, word } from './harness.mts';
import { chosen, FIRST_ITEMS, HIS_ITEMS, items, press, ring } from './menus-bench.mts';

/** Room $54's counters: x, the ring's stock, the price of its first piece in credits. */
const SHOPS = [{ name: 'armour', at: 320, stock: [0xb2, 0xca, 0xe2, 0xee], price: 9000 }, { name: 'consumables', at: 640, stock: [0x92, 0x94, 0x96, 0x98, 0x9a], price: 120 }];
const SHOP = 0x0ba1, BUSY = 0x7e1436, ARMOR = 0x231d, WORN = 0x0ac0, HIS_WORN = SECOND_RAM.worn;
const PURSE = 0x0ac6, HIS_PURSE = SECOND_RAM.money, CREDITS = 9, FULL = 16384;


const saved = { ...STARTS[1] };
Object.assign(STARTS[1], { room: 0x54, x: 320, y: 150 });
boot(PRESETS.find((p: { id: string }) => p.id === 'boys').make(), 1);
Object.assign(STARTS[1], saved);
run(200); joined();
const long = (a: number): number => word(a) | byte(a + 2) << 16;
const state = () => ({ purses: [long(PURSE + CREDITS), long(HIS_PURSE + CREDITS)], items: [bytes(FIRST_ITEMS, 8), bytes(HIS_ITEMS, 8)], armour: bytes(ARMOR, 40), worn: [bytes(WORN, 6), bytes(HIS_WORN, 6)] });

for (const { name, at, stock, price } of SHOPS) for (const player of [1, 2]) {
    const who = player === 1 ? BOY : DOG, other = player === 1 ? DOG : BOY, his = player - 1;
    for (const purse of [PURSE, HIS_PURSE]) { poke(purse + CREDITS, FULL); pokeByte(purse + CREDITS + 2, 0); }
    // Different bags: 1 and 3 of each consumable.
    for (let i = 0; i < 8; i++) { pokeByte(FIRST_ITEMS + i, 1); pokeByte(HIS_ITEMS + i, 3); }
    // The view goes to the counter with the Boy, then the buyer steps up to it.
    place(BOY, at, 150); place(DOG, at - 40, 160); run(150);
    place(other, at - 40, 160); place(who, at, 124); run(20); run(12, ...padsOf(player, UP)); run(4);
    const was = state();
    press(player, MASK.b, 60);
    for (let i = 0; i < 12 && ring() !== SHOP; i++) press(player, MASK.b, 100);
    assert.deepStrictEqual([ring(), items(), chosen(), word(CTX) / 2], [SHOP, stock, stock[0], player], `${name}, player ${player}: the counter's stock, his pad steers`);
    picture(`menus-shop-${name}-${player}`);
    // The other player cannot turn or buy.
    press(3 - player, 0x0100, 40); press(3 - player, MASK.b, 60);
    assert.strictEqual(chosen(), stock[0], `${name}: the other pad does nothing`);
    press(player, MASK.b, 100); press(player, MASK.b, 100);
    picture(`menus-shop-${name}-${player}-bought`);
    for (let i = 0; i < 20 && word(BUSY); i++) press(player, MASK.y, 90);
    assert.strictEqual(word(BUSY), 0, 'the talk is over');
    const want = structuredClone(was);
    want.purses[his] -= price;
    if (name === 'armour') want.armour[(stock[0] - 0xa0) / 2]++; else want.items[his][(stock[0] - 0x8e) / 2]++;
    assert.deepStrictEqual(state(), want, `${name}, player ${player}: his purse pays, he has it, nothing else changes`);
}
console.log('  ✓ two boys: at an armour and a consumables counter each buys with his money for himself');
