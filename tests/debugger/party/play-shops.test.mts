// Emulator, Party tab: the shops of acts 1 and 2 (shops-bench.mts), and a piece of armour the other boy wears, against vanilla.
import assert from 'node:assert';
import { busNow, byte, MASK, poke, pokeByte, SECOND_RAM, word } from './harness.mts';
import { enter, press } from './play-bench.mts';
import type { Party } from './play-bench.mts';
import { ARMOR, leave, mine, openShop, playShops, SHOPS } from './shops-bench.mts';

playShops(SHOPS.slice(0, 2));

// A piece the other boy wears: the only one is not bought, of two one is, and he goes on wearing his.
const RECORDS = 0xc43896, PIECE = 0, WORN = { 1: 0x7e0ac0, 2: 0x7e0000 + SECOND_RAM.worn } as const;
const s = SHOPS[0];
for (const party of ['vanilla', 'two boys'] as Party[]) for (const player of party === 'two boys' ? [2, 1] as const : [1] as const) {
    enter(party, s.act, s.room, ...s.from, s.story);
    const wearer = party === 'two boys' ? (3 - player) as 1 | 2 : 1;
    const bus = busNow(), record = bus.read(RECORDS + 2 * PIECE) | bus.read(RECORDS + 2 * PIECE + 1) << 8;
    for (let i = 0; i < 40; i++) pokeByte(ARMOR + i, i === PIECE ? 1 : 0);
    poke(WORN[wearer], record);
    for (const [owned, left] of [[1, 1], [2, 1]]) {
        pokeByte(ARMOR + PIECE, owned);
        const had = [1, 2].map((p) => mine(party, p));
        openShop(s, player, true);
        press(player, MASK.b, 60); press(player, MASK.b, 90);
        leave(player);
        assert.strictEqual(byte(ARMOR + PIECE), left, `${party}, player ${player}: of ${owned} owned, one worn by boy ${wearer}, ${left} is left`);
        assert.strictEqual(word(WORN[wearer]), record, 'and he wears it on');
        assert.ok((mine(party, player) > had[player - 1]) === (owned === 2), 'paid only when one is sold');
        if (party === 'two boys') assert.strictEqual(mine(party, 3 - player), had[2 - player], 'to the seller');
    }
}
console.log('  ✓ a shop never buys the piece the other boy wears');
