// Emulator, Party tab: who dies ends the game or not, played: an enemy beats one of the two while the other lives. In the game the Boy's death
// is the game over and the Dog gets up again without HP; the second boy does as the setting says.
import assert from 'node:assert';
import { boot, BOY, DOG, picture, place, poke, preset, ROOM, run, STARTS, vanillaSetup, word, x, y } from './harness.mts';

const FLOWER = 0x3de5, FALLEN = 0x7e143c, OVER = 0xffff, HP = 0x2a, FLAGS = 0x10, UNSEEN = 2, STATE = 0x14, DYING = 0x400, JUNGLE = 0x41;
Object.assign(STARTS[1], { room: JUNGLE, x: 300, y: 300 });
/** `who` is beaten with the other one well; [the game is over, `who` is up again without HP]. */
const beaten = (setup: object, who: number, shot = ''): [boolean, boolean] => {
    boot(setup, 1); run(200);
    const other = who === BOY ? DOG : BOY;
    poke(who + HP, 1);
    for (let i = 0; i < 1500 && word(who + HP); i++) {
        poke(who + FLAGS, word(who + FLAGS) & ~UNSEEN); poke(other + HP, 900);
        if (i % 40 === 0) place(FLOWER, x(who), y(who) - 12);
        run(1);
    }
    assert.strictEqual(word(who + HP), 0, 'beaten');
    for (let i = 0; i < 130; i++) { poke(other + HP, 900); run(1); }
    const over = word(FALLEN) === OVER;
    if (shot) picture(shot);
    for (let i = 0; i < 200; i++) { poke(other + HP, 900); run(1); }
    return [over, !over && word(ROOM) === JUNGLE && word(who + HP) === 0 && !(word(who + STATE) & DYING)];
};
const OVER_NOW = [true, false], UP_AGAIN = [false, true];
assert.deepStrictEqual([beaten(vanillaSetup(), BOY), beaten(vanillaSetup(), DOG)], [OVER_NOW, UP_AGAIN], "vanilla: the Boy's death ends the game, the Dog's does not");
assert.deepStrictEqual(beaten(preset('coop'), DOG), UP_AGAIN, "two players: player 2's Dog gets up again");
console.log('  ✓ Boy and Dog: as in the game');
const boys = preset('boys');
assert.deepStrictEqual([beaten(boys, BOY), beaten(boys, DOG, 'death-second-boy')], [OVER_NOW, OVER_NOW], "two boys: either's death ends the game");
assert.deepStrictEqual(beaten({ ...boys, secondDown: 'dog' }, DOG), UP_AGAIN, 'with the setting on the Dog\'s way he gets up again');
console.log("  ✓ two boys: the second one's death is a game over, or the Dog's way");
