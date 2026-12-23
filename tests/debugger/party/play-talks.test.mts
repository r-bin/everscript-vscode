// Emulator, Party tab: the talks of act 3's houses, asked by player 2: every villager answers a second boy in as many texts and sets the
// same story flags as for vanilla's Boy, and the talk over the western shop's counter plays to its end.
import assert from 'node:assert';
import { bytes, MASK, place, pokeByte, UP, word, x, y } from './harness.mts';
import { bothWalk, enter, free, own, people, press, SCRIPT_BUSY, setFlag, talk, TOGETHER, until, walk } from './play-bench.mts';
import type { Party } from './play-bench.mts';

const HOUSES = 0x7d, HOUSE = 0x7e234b, WEST = 0x40, RING_PTR = 0x7e0095, SHOP_RING = 0x0ba1;
const story = (): number[] => bytes(0x2258, 0x9e);
const busy = (): boolean => word(SCRIPT_BUSY) !== 0 || !free();
/** How many B end a talk, and the story flags it leaves. */
function end(player: number): { texts: number; flags: number[] } {
    let texts = 0;
    for (; texts < 60 && busy(); texts++) press(player, MASK.b, 60);
    assert.ok(!busy(), `player ${player}'s B ends the talk`);
    return { texts, flags: story() };
}
function villagers(party: Party, player: number, house: number): object[] {
    enter(party, 3, HOUSES, 1, 1, () => { pokeByte(HOUSE, house); setFlag(0x22dd, WEST, false); setFlag(0x22eb, 0x20, false); }, 60);
    return people().map((who) => {
        assert.ok(talk(player, who, [x(who) + 48, y(who) + 40]), `${party}, house ${house}: he answers player ${player}`);
        return end(player);
    });
}
for (const house of [1, 2, 3, 4, 6, 7, 8]) {
    const game = villagers('vanilla', 1, house);
    assert.ok(game.length, `house ${house}: somebody is there`);
    assert.deepStrictEqual(villagers('two boys', 2, house), game, `house ${house}: the second boy hears what the Boy hears`);
    villagers('Boy + Dog', 2, house);
}
console.log('  ✓ the villagers of act 3 answer a second boy as the Boy, and the Dog too');

/** The first talk over the counter of the western shop, up to the ring of its wares: the flags it sets. */
function counter(party: Party, player: number): number[] {
    enter(party, 3, HOUSES, 54, 98, () => { pokeByte(HOUSE, 5); setFlag(0x22dd, WEST); setFlag(0x22dc, 0x04, false); });
    place(own(3 - player), 432, 830); place(own(player), 432, 772); walk(player, UP, 30); press(player, MASK.b, 40);
    assert.ok(busy(), `${party}, player ${player}: he is asked`);
    const told = until(() => word(RING_PTR) === SHOP_RING, player, MASK.b, 60);
    assert.ok(told && until(() => !busy(), player, MASK.y, 20, 90), `${party}, player ${player}: told, and out of the shop with Y`);
    if (party !== 'vanilla') bothWalk(`${party}, after the counter's talk`);
    return story();
}
const game = counter('vanilla', 1);
for (const party of TOGETHER) for (const player of party === 'two boys' ? [2, 1] : [1]) assert.deepStrictEqual(counter(party, player), game, `${party}, player ${player}: as in vanilla`);
console.log('  ✓ the first talk of the western shop: told and sold to whoever asks');
