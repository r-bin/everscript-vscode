// Emulator, Party tab: player 1 plays the Dog (or a creature in his place) and player 2 the Boy: every way into a menu shows the
// character's own things, the same as with the Boy on pad 1 (menus-content.test.mts).
import assert from 'node:assert';
import { CTX, word } from './harness.mts';
import { boot, press, setupOf, whose, X, Y } from './menus-bench.mts';

for (const id of ['coop', 'creatures']) {
    /** A fresh start, `player` presses `pad`: whose menu comes up, and which player steers it (0: both pads, the AI plays one). */
    const ask = (name: string, player: number, pad: number, want: [string, number], { rule = 'handOver', rings = 'role', away = 0 } = {}): void => {
        const setup = setupOf(id, rule, rings);
        setup.members.reverse();
        boot(setup, away);
        press(player, pad, 80);
        const steers = word(CTX) / 2;
        assert.deepStrictEqual([whose(steers || player), steers], want, `${id}, player 1 on the Dog: ${name}`);
    };
    ask("player 1's Y", 1, Y, ['dog', 1]);
    ask("player 2's Y", 2, Y, ['first', 2]);
    ask("player 1's X, the partner picks", 1, X, ['first', 2]);
    ask("player 2's X, the partner picks", 2, X, ['dog', 1]);
    ask("player 1's X, you pick", 1, X, ['first', 1], { rule: 'steer' });
    ask("player 2's X, you pick", 2, X, ['dog', 2], { rule: 'steer' });
    ask("player 1's X, the Boy is the AI's", 1, X, ['first', 0], { away: 2 });
    ask("player 2's X, the Dog is the AI's", 2, X, ['dog', 2], { away: 1 });
    ask("player 1's Y, By player", 1, Y, ['first', 1], { rings: 'player' });
    ask("player 2's Y, By player", 2, Y, ['dog', 2], { rings: 'player' });
    ask("player 1's Y, The Boy's", 1, Y, ['first', 1], { rings: 'everyone' });
}
console.log("  ✓ player 1 on the Dog: his menu is the Dog's, player 2's the Boy's, by every way in");
