// Emulator, Party tab: three more alchemists (own-formulas.test.mts has Horace and Hard Ball's teacher), one an act: each teaches whoever of
// two boys talks to him; the formula then sits on that boy's ring, the other is refused until it is taken off. With the Dog,
// player 2 gets the Dog's words and learns nothing, as in vanilla.
import assert from 'node:assert';
import { ALCHEMY_RING, byte, bytes, MASK, picture, pokeByte, SECOND_IN, SECOND_RING } from './harness.mts';
import { enter, people, press, SCRIPT_BUSY, setFlag, talk, until } from './play-bench.mts';

/** `known`: the formula's story flag. */
const ALCHEMISTS = [
    { name: 'Defend, act 1', act: 1, room: 0x26, from: [19, 21], aside: [230, 190], formula: 7, known: [0x2258, 0x80], story: () => setFlag(0x2260, 0x10) },
    { name: 'Cure, act 1', act: 1, room: 0x34, from: [19, 29], aside: [100, 220], formula: 6, known: [0x2258, 0x40], story: () => setFlag(0x2258, 0x40, false) },
    { name: 'Force Field, act 3', act: 3, room: 0x1a, from: [113, 106], aside: [860, 850], formula: 16, known: [0x225a, 0x01], story: () => setFlag(0x22ef, 0x20) },
] as const;

for (const a of ALCHEMISTS) {
    const id = 2 * a.formula, isKnown = (): boolean => (byte(a.known[0]) & a.known[1]) !== 0, has = (ring: number): boolean => bytes(ring, 9).includes(id);
    const [x, y] = a.from, story = a.story;
    const ask = (player: number): void => assert.ok(talk(player, people()[0], [...a.aside]), `${a.name}: player ${player} talks`);
    const leave = (player: number): void => assert.ok(until(() => !byte(SCRIPT_BUSY), player, MASK.y, 16, 110), `${a.name}: player ${player}'s talk ends`);
    /** Whether it is on `player`'s ring, wherever that is now: the second boy's is in the game's place while his menu is open. */
    const wears = (player: number): boolean => has((player === 2) === ((byte(SECOND_IN) & 1) !== 0) ? ALCHEMY_RING : SECOND_RING);
    /** B, until the formula is on `player`'s ring (`on`) or off it; false when it never is. */
    const toggle = (player: number, on: boolean, times: number): boolean => until(() => wears(player) === on, player, MASK.b, times, 70);

    enter('Boy + Dog', a.act, a.room, x, y, story);
    ask(2);
    for (let i = 0; i < 6; i++) press(2, MASK.b, 70);
    assert.ok(!isKnown(), `${a.name}: the Dog is taught nothing`);

    enter('two boys', a.act, a.room, x, y, story);
    assert.ok(!isKnown(), `${a.name}: not known yet`);
    for (let i = 0; i < 9; i++) if (byte(ALCHEMY_RING + i) === id) pokeByte(ALCHEMY_RING + i, 0xff); // the test kit's
    ask(2);
    assert.ok(toggle(2, true, 14) && isKnown(), `${a.name}: player 2 is taught it and puts it on`);
    picture(`alchemist-${a.room.toString(16)}`);
    leave(2);
    assert.deepStrictEqual([has(ALCHEMY_RING), has(SECOND_RING)], [false, true], `${a.name}: it is on the second boy's ring`);
    ask(1);
    assert.ok(!toggle(1, true, 8), `${a.name}: player 1 is refused`);
    leave(1);
    assert.deepStrictEqual([has(ALCHEMY_RING), has(SECOND_RING)], [false, true], `${a.name}: nothing changed`);
    ask(2);
    assert.ok(wears(2), `${a.name}: player 2 has it on`);
    assert.ok(toggle(2, false, 14), `${a.name}: player 2 takes it off`);
    leave(2);
    assert.deepStrictEqual([has(ALCHEMY_RING), has(SECOND_RING)], [false, false], `${a.name}: it is on neither ring`);
    ask(1);
    assert.ok(toggle(1, true, 14), `${a.name}: now player 1 puts it on`);
    leave(1);
    assert.deepStrictEqual([has(ALCHEMY_RING), has(SECOND_RING)], [true, false], `${a.name}: it is on the first boy's`);
    console.log(`  ✓ ${a.name}: teaches either boy, one ring at a time`);
}
