// Emulator, Party tab: who loots a gourd by the rule, Select during a loot, and whose a script is that B started.
import assert from 'node:assert';
import { AI1, BOY, byte, DOG, LEFT, MASK, P2, padsOf, place, poke, pokeByte, preset, run, SECOND_BAG, seen, spot, start, toggle, toGourd, TWO_PLAYERS_RAM, UP, withRuleSet, word } from './harness.mts';

// A gourd north of (392, 215) in the Act 1 room; what it gives are ingredients ($22FF, a byte each).
const bag = () => { let n = 0; for (let a = 0x7e22ff; a < 0x7e231d; a++) n += byte(a); return n; };
const loots = (rule: string, who: number, player: number) => {
    const s = preset('coop');
    s.rules.loot = rule;
    // Player 1 on the Dog: the setup says so (FIRST_IS_DOG), as nobody switches characters; player 2 plays the Boy.
    if ((who === DOG) !== (player === 2)) s.members.reverse();
    start(s, 1);
    assert.strictEqual(word(P2), (who === DOG) !== (player === 2) ? BOY : DOG, 'player 2 plays from the start');
    const mine = (n: number, pad: number) => run(n, ...padsOf(player, pad));
    toGourd(who);
    mine(40, UP); run(3);
    const before = bag();
    mine(5, MASK.b); run(160);
    return bag() > before;
};
assert.deepStrictEqual([loots('role', BOY, 1), loots('role', DOG, 2), loots('role', DOG, 1)], [true, false, false]);
assert.deepStrictEqual([loots('player', DOG, 1), loots('player', BOY, 2)], [true, false]);
assert.ok(loots('everyone', DOG, 2));
console.log('  ✓ two players: loot by the rule');

// LOOT_HANDOVER: B on the gourd, then Select alone on the next frame, before the loot script asks "is it the Boy?". The
// game's own Select gives the Dog control in that window: its empty pickup (item staged at $2391, gourd shut, bag as it was).
const STAGED = 0x7e2391;
const handOver = (on: boolean) => {
    const s = withRuleSet(preset('coop'), 'vanilla');
    s.lootHandOver = on;
    start(s, 1);
    place(BOY, 392, 215); place(DOG, 340, 215); run(150);
    place(BOY, 392, 215); place(DOG, 340, 215); run(10);
    run(40, UP); run(3);
    const before = bag();
    run(1, MASK.b); run(1, MASK.select); run(200);
    return [bag() - before, byte(STAGED)];
};
assert.deepStrictEqual(handOver(true), [0, 1], 'Select right after B: the Dog loots, as in the game: nothing in the bag, the item staged');
assert.deepStrictEqual(handOver(false), [1, 1], 'the option off: the Boy who opened it loots');
console.log('  ✓ two players: Select during a loot hands it to the other character');

// Select right after B, and again (his character back) while the loot script sleeps: whoever opened it is the one held and let go,
// so afterwards both walk; and with own bags the second boy's gourd pays the second boy.
const SCRIPTED = 0x20, FLAGS = 0x10;
const twice = (id: string, player: number, again: number) => {
    const s = { ...preset(id), ...(id === 'boys' ? { own: ['ingredients', 'consumables'] } : {}) };
    s.rules.loot = 'everyone';
    start(s, 1);
    const opener = player === 1 ? BOY : DOG, other = player === 1 ? DOG : BOY;
    place(BOY, 392, 215); place(DOG, 340, 215); run(150);
    place(opener, 392, 215); place(other, 340, 215); run(10);
    if (id === 'boys') { toggle(2, true); toggle(2, false); for (let i = 0; i < 30; i++) pokeByte(SECOND_BAG + i, 0); }
    run(40, ...padsOf(player, UP)); run(3);
    const his = () => { let n = 0; for (let i = 0; i < 30; i++) n += byte(SECOND_BAG + i); return n; };
    const before = bag();
    let held = 0;
    for (let f = 0; f < 260; f++) {
        run(1, ...padsOf(player, f === 0 ? MASK.b : f === 1 || f === again ? MASK.select : 0));
        held |= (word(opener + FLAGS) & SCRIPTED ? 1 : 0) | (word(other + FLAGS) & SCRIPTED ? 2 : 0);
    }
    assert.deepStrictEqual([word(AI1), word(P2)], [0, DOG], 'the second Select took the character back');
    const from = [spot(BOY), spot(DOG)];
    run(30, LEFT, LEFT);
    const walked = [BOY, DOG].map((who, i) => String(spot(who)) !== String(from[i]));
    return [held, ...walked, bag() - before, his()];
};
for (const again of [7, 18]) {
    assert.deepStrictEqual(twice('coop', 1, again), [1, true, true, 1, 0], `the Boy's gourd, Select at once and after ${again} frames`);
    assert.deepStrictEqual(twice('coop', 2, again), [1, true, true, 1, 0], `the Dog's, ${again}`);
    assert.deepStrictEqual(twice('boys', 1, again), [1, true, true, 1, 0], `the first boy's, ${again}`);
    assert.deepStrictEqual(twice('boys', 2, again), [1, true, true, 0, 1], `the second boy's, ${again}`);
}
console.log('  ✓ two players: Select twice during a loot holds nobody but the opener, and lets go of him');

// A script B started means the character that pressed it by `active`, and, as in the game, the other one when Select hands the presser to the AI the very next frame (the stamp in the
// slot, one word after its player): the Dog's player's talk is the Dog's, the Boy's is the Boy's even when player 1's Select hands him
// to the AI at once. The gourd stands in for a talk: all three start through the same B.
const SLOTS = 0x7e0000 + TWO_PLAYERS_RAM.slots, TALKER = 0x7e0000 + TWO_PLAYERS_RAM.talker;
const stamps = (player: number, select: boolean) => {
    const s = withRuleSet(preset('coop'), 'vanilla');
    s.rules.loot = 'everyone';
    start(s, 1);
    place(BOY, 392, 215); place(DOG, 340, 215); run(150);
    place(BOY, 392, 215); place(DOG, 392, 215); run(10);
    if (player === 1) poke(DOG + 0x1a, 340); else poke(BOY + 0x1a, 340);
    run(10);
    const mine = (n: number, pad: number) => run(n, ...padsOf(player, pad));
    mine(40, UP); run(3);
    let stamp = 0, active = 0;
    const look = () => {
        for (let i = 0; i < 20 && !stamp; i++) {
            const w = word(SLOTS + 0x4f * i + 2);
            if (w) {
                const turn = [0x7e, 0x82, 0x84].map((at) => [at, word(at)]);
                stamp = w; poke(0x7e, 0x28fc + 0x4f * i); poke(0x82, 0); poke(0x84, 0); active = seen()[0];
                for (const [at, was] of turn) poke(at, was); // the running script goes on where it was
            } // the script's turn, as a talk (not the loot scripts' own rule): `active` as it asks
        }
    };
    mine(1, MASK.b); look();
    if (select) mine(1, MASK.select);
    for (let i = 0; i < 20; i++) { run(1); look(); }
    for (let i = 0; i < 6 && word(0x7e1436); i++) mine(5, MASK.b), run(60); // while its text waits, the script's turn is on and the mark names its starter
    return [stamp, active, word(TALKER)];
};
assert.deepStrictEqual(stamps(1, false), [BOY, BOY, 0], "player 1's B: the Boy's script, the mark gone once it is over");
assert.deepStrictEqual(stamps(2, false), [DOG, DOG, 0], "player 2's B: the Dog's");
assert.deepStrictEqual(stamps(1, true), [BOY, DOG, 0], "B, then player 1's Select alone the next frame: the script means the Dog, as the game's glitch");
assert.deepStrictEqual(stamps(2, true), [DOG, BOY, 0], "and player 2's: the Boy");
console.log('  ✓ two players: a script B started is its presser\'s');
