// Emulator, Party tab: the Windwalker's question for the space station: only the player who boarded answers it, Yes and No lead where they do in vanilla.
import assert from 'node:assert';
import { BOY, DOWN, LEFT, MASK, place, poke, pokeByte, ROOM, run, word, y } from './harness.mts';
import type { Party } from './play-bench.mts';
import { enter, own, press, setFlag, TOGETHER, walk } from './play-bench.mts';

/** Boards with both flights open and answers the question; the room it ends in. */
function station(party: Party, player: number, yes: boolean): number {
    enter(party, 2, 0x04, 9, 25, () => { setFlag(0x22dc, 8); poke(0x7e237b, 2); poke(0x7e237d, 2); pokeByte(0x7e2355, 2); setFlag(0x22e5, 8, false); });
    place(own(player), 290, 230); place(own(3 - player), 100, 250); run(20); walk(player, LEFT, 90); run(355);
    const asked = y(BOY);
    if (party !== 'vanilla') { press(3 - player, MASK.b, 60); assert.strictEqual(y(BOY), asked, `${party}: the question waits for player ${player}`); }
    if (!yes) press(player, DOWN, 30);
    press(player, MASK.b, 60);
    assert.ok(y(BOY) < asked, `${party}, player ${player}: answered, it rises`);
    run(900);
    return word(ROOM);
}
for (const yes of [true, false]) {
    const game = station('vanilla', 1, yes);
    assert.strictEqual(game, yes ? 0x46 : 0x04, 'vanilla: Yes to the station, No over the land');
    for (const party of TOGETHER) for (const player of [1, 2]) assert.strictEqual(station(party, player, yes), game, `${party}, player ${player}: ${yes ? 'Yes' : 'No'} as in vanilla`);
}
console.log('  ✓ the question for the space station: only who boarded answers, Yes and No as in vanilla');
