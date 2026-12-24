// Emulator, Party tab: the inns of acts 2 and 3, asked by each player: his purse pays, both sleep (the second boy as a boy, not a dog), are healed and walk again; without the money nothing happens.
import assert from 'node:assert';
import { BOY, byte, DOG, MASK, picture, place, poke, pokeByte, run, SECOND_RAM, UP, word } from './harness.mts';
import { bothWalk, enter, free, LIFE, own, SCRIPT_BUSY, setFlag, TOGETHER, until, walk, press } from './play-bench.mts';

/** `at`: where one asks, `aside` where the other waits. */
const INNS: { act: number; room: number; from: [number, number]; at: [number, number]; aside: [number, number]; price: number; story?: () => void }[] = [
    { act: 2, room: 0x0c, from: [8, 58], at: [40, 470], aside: [80, 480], price: 30 },
    { act: 3, room: 0x7d, from: [15, 37], at: [72, 368], aside: [110, 390], price: 40, story: () => { pokeByte(0x7e234b, 5); setFlag(0x22dd, 0x40, false); } },
];
const PURSES = 0x7e0ac6, HIS_PURSES = 0x7e0000 + SECOND_RAM.money, CURRENCIES = [0, 3, 6, 9];
const spent = (from: number, had: number): number => CURRENCIES.reduce((n, c) => n + had - word(from + c), 0);

for (const inn of INNS) for (const party of TOGETHER) for (const player of party === 'two boys' ? [2, 1] : [1]) for (const had of [200, inn.price - 1]) {
    enter(party, inn.act, inn.room, inn.from[0], inn.from[1], inn.story);
    place(own(player), ...inn.at); place(own(3 - player), ...inn.aside); run(30);
    for (const purses of party === 'two boys' ? [PURSES, HIS_PURSES] : [PURSES]) for (const c of CURRENCIES) poke(purses + c, purses === (player === 2 ? HIS_PURSES : PURSES) ? had : 200);
    poke(BOY + LIFE, 5); poke(DOG + LIFE, 6);
    walk(player, UP, 40); press(player, MASK.b, 60);
    assert.ok(word(SCRIPT_BUSY), 'the innkeeper talks');
    let asDog = 0;
    const seen = (): void => { const at = word(DOG + 6) | byte(DOG + 8) << 16; if (at && (at < 0xca0003 || at >= 0xcb17dd)) asDog++; }; // outside the Boy's own pictures
    assert.ok(until(() => { seen(); return free() && !word(SCRIPT_BUSY); }, player, MASK.b, 45), `${party}, player ${player}: the scene ends`);
    if (party === 'two boys') assert.strictEqual(asDog, 0, 'the second boy keeps the Boy\'s poses');
    picture(`inn-${party}-${player}-${had}`);
    const mine = player === 2 ? HIS_PURSES : PURSES, paid = had >= inn.price;
    assert.strictEqual(spent(mine, had), paid ? inn.price : 0, `${party}, player ${player} with ${had}: what he pays`);
    if (party === 'two boys') assert.strictEqual(spent(mine === PURSES ? HIS_PURSES : PURSES, 200), 0, 'the other boy pays nothing');
    assert.strictEqual(word(BOY + LIFE) > 20 && word(DOG + LIFE) > 20, paid, 'both are healed, if paid');
    bothWalk(`${party}, after the inn`);
    if (!paid) console.log(`  ✓ ${party}, player ${player}: act ${inn.act}: pays ${inn.price} for both, refused with ${had}`);
}
