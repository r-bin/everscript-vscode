// Emulator, Party tab: act 2's inn, asked by each player: his purse pays, both are healed and walk again; without the money nothing happens.
import assert from 'node:assert';
import { BOY, DOG, MASK, picture, place, poke, run, SECOND_RAM, UP, word } from './harness.mts';
import { bothWalk, enter, free, LIFE, own, SCRIPT_BUSY, TOGETHER, until, walk, press } from './play-bench.mts';

const INN = 0x0c, PURSES = 0x7e0ac6, HIS_PURSES = 0x7e0000 + SECOND_RAM.money, CURRENCIES = [0, 3, 6, 9], PRICE = 30;
const spent = (from: number, had: number): number => CURRENCIES.reduce((n, c) => n + had - word(from + c), 0);

for (const party of TOGETHER) for (const player of party === 'two boys' ? [2, 1] : [1]) for (const had of [200, PRICE - 1]) {
    enter(party, 2, INN, 8, 58);
    place(own(player), 40, 470); place(own(3 - player), 80, 480); run(30);
    for (const purses of party === 'two boys' ? [PURSES, HIS_PURSES] : [PURSES]) for (const c of CURRENCIES) poke(purses + c, purses === (player === 2 ? HIS_PURSES : PURSES) ? had : 200);
    poke(BOY + LIFE, 5); poke(DOG + LIFE, 6);
    walk(player, UP, 40); press(player, MASK.b, 60);
    assert.ok(word(SCRIPT_BUSY), 'the innkeeper talks');
    assert.ok(until(() => free() && !word(SCRIPT_BUSY), player, MASK.b, 45), `${party}, player ${player}: the scene ends`);
    picture(`inn-${party}-${player}-${had}`);
    const mine = player === 2 ? HIS_PURSES : PURSES, paid = had >= PRICE;
    assert.strictEqual(spent(mine, had), paid ? PRICE : 0, `${party}, player ${player} with ${had}: what he pays`);
    if (party === 'two boys') assert.strictEqual(spent(mine === PURSES ? HIS_PURSES : PURSES, 200), 0, 'the other boy pays nothing');
    assert.strictEqual(word(BOY + LIFE) > 20 && word(DOG + LIFE) > 20, paid, 'both are healed, if paid');
    bothWalk(`${party}, after the inn`);
    if (!paid) console.log(`  ✓ ${party}, player ${player}: pays ${PRICE} for both, refused with ${had}`);
}
