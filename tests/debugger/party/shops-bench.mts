// The shops of the play-shops*.test.mts topics, played by each player against vanilla: buying, selling what was bought, one coin
// short, and with two boys a piece that is worn. Boy + Dog share the purse and the bag; two boys pay and earn with their own.
import assert from 'node:assert';
import { busNow, byte, bytes, DOWN, MASK, padsOf, picture, place, poke, pokeByte, run, SECOND_RAM, UP, word } from './harness.mts';
import { enter, own, people, press, SCRIPT_BUSY, setFlag, talk, until } from './play-bench.mts';
import type { Party } from './play-bench.mts';

const PURSES = 0x7e0ac6, HIS_PURSES = 0x7e0000 + SECOND_RAM.money, CURRENCY = 0x7e2348, RING_PTR = 0x7e0095, SHOP_RING = 0x0ba1, HUT = 0x7e234b;
const ITEMS = 0x7e2315, HIS_ITEMS = 0x7e0000 + SECOND_RAM.bag + 22;
export const ARMOR = 0x7e231d;

/** A shop: where it is, how it is entered, who or what is asked. `at`: the counter's place, for shops one asks over a counter. */
interface Shop { name: string; act: number; room: number; from: [number, number]; at?: [number, number]; aside: [number, number]; story?: () => void }
export const SHOPS: Shop[] = [
    { name: 'act 1, armour', act: 1, room: 0x51, from: [15, 27], aside: [60, 180], story: () => pokeByte(HUT, 1) },
    { name: 'act 2, items', act: 2, room: 0x0c, from: [11, 21], at: [72, 166], aside: [104, 200], story: () => setFlag(0x22ec, 0x40) },
    { name: 'act 3, armour', act: 3, room: 0x7d, from: [54, 98], at: [432, 772], aside: [432, 830], story: () => { pokeByte(HUT, 5); setFlag(0x22dd, 0x40); setFlag(0x22de, 0x80); setFlag(0x22dc, 0x04); } },
    { name: 'act 4, armour', act: 4, room: 0x54, from: [50, 24], at: [320, 124], aside: [360, 200] },
];
const currency = (): number => byte(CURRENCY);
/** What a player has: money of the act's currency, armour, items. */
export const mine = (party: Party, player: number): number => word((party === 'two boys' && player === 2 ? HIS_PURSES : PURSES) + currency());
const pieces = (): number[] => bytes(ARMOR, 40);
const items = (party: Party, player: number): number[] => bytes(party === 'two boys' && player === 2 ? HIS_ITEMS : ITEMS, 8);
const setMoney = (party: Party, one: number, two: number): void => { poke(PURSES + currency(), one); if (party === 'two boys') poke(HIS_PURSES + currency(), two); };

/** Opens the shop's ring as `player`: buying, or selling (the second line of the question). */
export function openShop(s: Shop, player: number, sell: boolean): void {
    if (s.at) {
        place(own(3 - player), ...s.aside); place(own(player), ...s.at); run(30, ...padsOf(player, UP)); press(player, MASK.b, 40);
    } else talk(player, people()[0], s.aside);
    assert.ok(word(SCRIPT_BUSY), `${s.name}: player ${player} asks`);
    // The question is the text with a hand in it; each text before it goes with B. The hand's row is the answer word.
    for (let i = 0; i < 12 && word(RING_PTR) !== SHOP_RING; i++) { if (sell) press(player, DOWN, 12); press(player, MASK.b, 70); }
    picture(`shop-${s.act}-${player}-${sell ? 'sell' : 'buy'}`);
    assert.strictEqual(word(RING_PTR), SHOP_RING, `${s.name}: the ring`);
}
export const leave = (player: number): void => { assert.ok(until(() => !word(SCRIPT_BUSY), player, MASK.y, 14, 90), 'the talk ends'); run(60); poke(RING_PTR, 0); };
const change = (before: number[], after: number[]): number[] => after.map((v, i) => v - before[i]);

export function playShops(shops: Shop[]): void {
    for (const s of shops) {
        let price = 0, back = 0;
        for (const party of ['vanilla', 'Boy + Dog', 'two boys'] as Party[]) {
            for (const player of party === 'two boys' ? [2, 1] : [1]) {
                enter(party, s.act, s.room, ...s.from, s.story);
                const RICH = 30000, other = 3 - player;
                for (let i = 0; i < 8; i++) for (const bag of [ITEMS, HIS_ITEMS]) if (bag === ITEMS || party === 'two boys') pokeByte(bag + i, 0); // so that what was bought is the first thing to sell
                setMoney(party, RICH, RICH - 1000);
                const had = mine(party, player), others = mine(party, other), owned = pieces(), bag = items(party, player), otherBag = items(party, other);
                openShop(s, player, false);
                press(player, MASK.b, 60); press(player, MASK.b, 90);
                picture(`shop-${s.act}-${party}-${player}-bought`);
                leave(player);
                const paid = had - mine(party, player);
                const got = change([...owned, ...bag], [...pieces(), ...items(party, player)]).filter((n) => n);
                assert.ok(paid > 0 && got.length === 1 && got[0] === 1, `${s.name}, ${party}, player ${player}: one bought for ${paid} (${got})`);
                if (party === 'vanilla') price = paid; else assert.strictEqual(paid, price, `${s.name}: the price as in vanilla`);
                if (party === 'two boys') {
                    assert.strictEqual(mine(party, other), others, `${s.name}: the other boy pays nothing`);
                    assert.deepStrictEqual(items(party, other), otherBag, "and his bag stays");
                }
                openShop(s, player, true);
                press(player, MASK.b, 60); press(player, MASK.b, 90);
                picture(`shop-${s.act}-${party}-${player}-sold`);
                leave(player);
                const earned = mine(party, player) - (had - paid);
                if (party === 'vanilla') back = earned; else assert.strictEqual(earned, back, `${s.name}: sold for as much as in vanilla`);
                if (party === 'two boys') assert.strictEqual(mine(party, other), others, `${s.name}: the other boy earns nothing`);
                // One coin short, the other boy rich.
                setMoney(party, player === 1 ? price - 1 : RICH, player === 2 ? price - 1 : RICH);
                const before = pieces();
                openShop(s, player, false);
                press(player, MASK.b, 60); press(player, MASK.b, 90);
                leave(player);
                assert.deepStrictEqual([mine(party, player), pieces()], [price - 1, before], `${s.name}, ${party}: one coin short, nothing sold`);
            }
        }
        console.log(`  ✓ ${s.name}: bought, sold and refused as in vanilla, each player with his own money`);
    }
}
