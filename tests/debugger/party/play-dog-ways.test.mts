// Emulator, Party tab: step-on scripts that ask `dog() == active()`, so `active` must be the character that walked in: the Dog's leap over
// the broken bridge ($07, $96:BB10 and $96:BB42), and the Metroplex doors ($48, $9A:EB98), which ignore the Dog while he crawls in a duct below.
import assert from 'node:assert';
import { boot, BOY, byte, cheatMenu, DOG, LEFT, MASK, padsOf, place, pokeByte, preset, RIGHT, ROOM, run, spot, UP, word, x } from './harness.mts';
import { enter, own, TOGETHER, walk } from './play-bench.mts';

/** Script flags of the room (`temp_flag[0]`, `temp_flag[2]`): the Dog is in a duct; door 1 is open. */
const IN_DUCT = [0x7e2834, 1], DOOR = [0x7e2836, 0x10];
for (const party of TOGETHER) for (const player of [2, 1]) {
    const me = own(player), other = own(3 - player), who = `${party}, player ${player}`;
    for (const [from, aside, way] of [[376, 420, LEFT], [232, 190, RIGHT]] as const) {
        enter(party, 2, 0x07, 45, 60);
        place(BOY, aside, 484); place(DOG, aside, 484); run(60);
        place(me, from, 484); place(other, aside, 484); run(10);
        walk(player, way, 60); run(200);
        const over = way === LEFT ? x(me) < 290 : x(me) > 290;
        assert.strictEqual(over, player === 2, `${who}, from ${from}: only the Dog's place leaps (${spot(me)})`);
    }
    for (const crawls of [false, true]) {
        enter(party, 4, 0x48, 82, 62);
        place(BOY, 656, 500); place(DOG, 656, 500); run(60);
        place(me, 656, 500); place(other, 610, 520); run(10);
        if (crawls) pokeByte(IN_DUCT[0], byte(IN_DUCT[0]) | IN_DUCT[1]);
        assert.strictEqual(byte(DOOR[0]) & DOOR[1], 0, `${who}: the door is shut`);
        walk(player, UP, 40); run(10);
        assert.strictEqual((byte(DOOR[0]) & DOOR[1]) !== 0, player === 1 || !crawls, `${who}, the Dog ${crawls ? 'in' : 'not in'} a duct: the door (${spot(me)})`);
    }
}
console.log("  ✓ the broken bridge: only the Dog's place leaps; the Metroplex doors: shut only for the Dog in a duct below");

// The build menu's start west of Crustacia with *Hold L: no clip*: L on either pad gives both characters no clip, let go takes it; player 2 leaps the bridge.
const NO_CLIP = 0x04, clips = (): boolean[] => [BOY, DOG].map((who) => (byte(who + 0x11) & NO_CLIP) !== 0);
for (const id of ['coop', 'boys']) {
    boot(preset(id), 2, { pick: { start: 'crustaciaWest', cheats: true, skipIntro: true, noclipL: true, god: true }, cheats: cheatMenu() });
    assert.strictEqual(word(ROOM), 0x07, `${id}: west of Crustacia`);
    for (const player of [1, 2]) {
        run(20, ...padsOf(player, MASK.l));
        assert.deepStrictEqual(clips(), [true, true], `${id}: player ${player} holds L`);
        run(5);
        assert.deepStrictEqual(clips(), [false, false], `${id}: and lets go`);
    }
    place(BOY, 420, 484); place(DOG, 420, 484); run(60);
    place(DOG, 376, 484); run(10);
    walk(2, LEFT, 60); run(200);
    assert.ok(x(DOG) < 290, `${id}: player 2 leaps the bridge (${spot(DOG)})`);
    assert.deepStrictEqual(clips(), [false, false], `${id}: walls hold again`);
}
console.log('  ✓ the start west of Crustacia; hold L: no clip, on either pad');
