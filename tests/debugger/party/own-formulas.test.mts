// Emulator, Party tab: two boys at a real alchemist: he takes the second boy for a Boy and teaches him; the formula is then known to
// both, but sits on one boy's ring at a time; and each levels the formulas by his own casts.
import assert from 'node:assert';
import { acting, ALCHEMY_RING, boot, BOY, byte, bytes, castHeal, DOG, joined, MASK, padsOf, picture, place, poke, pokeByte, preset, run, SECOND_IN, SECOND_RING, SECOND_RAM, STARTS, UP, word } from './harness.mts';

// Horace's cave ($2E): he teaches Revive once the Boy found the Dog (the story flag set here by hand), sells ingredients after it,
// and on every later talk opens the selection again.
const REVIVE = 2 * 29, KNOWN = 0x7e2258, FOUND_DOG = 0x7e225f, SCRIPT_BUSY = 0x7e1436;
const APART = { ...preset('boys'), own: ['ring', 'formulaLevels', 'ingredients', 'consumables', 'weapon'] };
const saved = { ...STARTS[1] };
const enter = (room: number, x: number, y: number, story?: () => void) => {
    Object.assign(STARTS[1], { room, x, y });
    boot(APART, 1, undefined, story);
    Object.assign(STARTS[1], saved);
};
enter(0x2e, 20, 20);
run(200);
joined();
pokeByte(FOUND_DOG, byte(FOUND_DOG) | 0x20);

const horace = Array.from({ length: 24 }, (_, i) => 0x3de5 + 0xae * i).find((e) => word(e + 0x1a) === 136 && word(e + 0x1c) === 120)!;
assert.ok(horace, 'Horace stands at his pot');
/** Who is talked to: his record, where he stands, where the talker and the other boy stand. */
let teacher = { who: horace, at: [136, 120], talker: [136, 146], other: [190, 190] };
const knowsRevive = () => (byte(KNOWN + 3) & 0x20) !== 0;
const has = (ring: number) => bytes(ring, 9).includes(REVIVE);
/** Whether it is on `player`'s ring, wherever that is now: the second boy's is in the game's place while his selection is open. */
const wears = (player: number) => has((player === 2) === ((word(SECOND_IN) & 1) !== 0) ? ALCHEMY_RING : SECOND_RING);
const press = (player: number, pad: number, wait = 60) => { run(5, ...padsOf(player, pad)); run(wait); };
const talk = (player: number) => {
    const [talker, other] = player === 1 ? [BOY, DOG] : [DOG, BOY];
    // He walks about: when he is out of reach by the time B is read (a few cycles more in the patch decide that), once more.
    for (let i = 0; i < 5 && !word(SCRIPT_BUSY); i++) {
        place(teacher.who, teacher.at[0], teacher.at[1]);
        place(other, teacher.other[0], teacher.other[1]); place(talker, teacher.talker[0], teacher.talker[1]);
        run(20); run(10, ...padsOf(player, UP)); run(3);
        place(teacher.who, teacher.at[0], teacher.at[1]); press(player, MASK.b);
    }
    assert.deepStrictEqual([word(SCRIPT_BUSY), acting()], [1, 2 * player], `player ${player} talks to him, and steers the talk`);
};
/** Y shuts the selection and says no to what he offers then (his shop, a save), until the talk is over. */
const leave = (player: number) => {
    for (let i = 0; i < 8 && word(SCRIPT_BUSY); i++) press(player, MASK.y, 120);
    run(120);
    assert.strictEqual(word(SCRIPT_BUSY), 0, `player ${player}'s talk is over`);
};

assert.ok(!knowsRevive(), 'nobody knows Revive yet');
talk(2);
for (let i = 0; i < 12 && !knowsRevive(); i++) press(2, MASK.b);
assert.ok(knowsRevive(), 'the second boy talks to the alchemist: he is taught Revive, as the Boy');
for (let i = 0; i < 6 && !has(ALCHEMY_RING); i++) press(2, MASK.b); // the texts, then the selection, its cursor on the new formula
assert.ok(has(ALCHEMY_RING) && !has(SECOND_RING), "player 2 puts it on his ring (his is in the game's place while the selection is open)");
picture('own-formulas-player2');
leave(2);
assert.ok(has(SECOND_RING) && !has(ALCHEMY_RING), "afterwards it is on the second boy's ring, not on the first's");

talk(1);
for (let i = 0; i < 4; i++) press(1, MASK.b); // his greeting, the selection (its cursor on Revive), then B on it
picture('own-formulas-player1');
const first = bytes(ALCHEMY_RING, 9);
press(1, MASK.b);
assert.deepStrictEqual(bytes(ALCHEMY_RING, 9), first, "player 1 may not put it on: it is on player 2's ring");
assert.ok(!first.includes(REVIVE) && knowsRevive(), 'though he knows it too');
press(1, UP); press(1, MASK.b);
assert.strictEqual(bytes(ALCHEMY_RING, 9).filter((f) => f !== 0xff).length, 2, 'the selection is open: B on the formula above, his own, takes that off');
press(1, MASK.b);
assert.deepStrictEqual([...bytes(ALCHEMY_RING, 9)].sort(), [...first].sort(), 'and puts it back');
leave(1);

talk(2);
assert.ok(wears(2), 'player 2 has it on');
for (let i = 0; i < 8 && wears(2); i++) press(2, MASK.b);
assert.ok(!wears(2), 'player 2 takes it off');
leave(2);
assert.ok(!has(ALCHEMY_RING) && !has(SECOND_RING), 'and it is on neither ring');
talk(1);
for (let i = 0; i < 8 && !wears(1); i++) press(1, MASK.b);
leave(1);
assert.ok(has(ALCHEMY_RING) && !has(SECOND_RING), 'now player 1 puts it on his');
console.log("  ✓ two boys: a real alchemist teaches player 2's boy; the formula is known to both and sits on one ring at a time");

// Hard Ball's teacher (room $35, on the first visit from the volcano: $234D is 2): a scene nobody started teaches it and opens the
// selection, for the first boy. Whoever talks to him afterwards has his own ring in the selection.
const HARD_BALL = 2 * 17, holds = (ring: number) => bytes(ring, 9).includes(HARD_BALL), known = () => (byte(KNOWN + 2) & 0x02) !== 0;
enter(0x35, 24, 35, () => pokeByte(0x7e234d, 2));
assert.ok(!known(), 'nobody knows Hard Ball yet');
for (let i = 0; i < 40 && !known(); i++) press(1, MASK.b, 75);
assert.ok(known(), 'the scene teaches Hard Ball');
run(100); leave(2);
assert.ok(!holds(ALCHEMY_RING) && !holds(SECOND_RING), 'the selection was shut without choosing');
// He walks about; nobody else is in the room.
const ball = Array.from({ length: 24 }, (_, i) => 0x3de5 + 0xae * i).find((e) => word(e + 0x1c) > 160 && word(e + 0x1a) > 780)!;
assert.ok(ball, 'the teacher stands there');
teacher = { who: ball, at: [912, 216], talker: [912, 240], other: [880, 250] };
/** `player` talks to him and says yes to the selection, presses B in it (its cursor on Hard Ball), and leaves. */
const pressBall = (player: number, shot: string) => {
    talk(player);
    press(player, MASK.b); press(player, MASK.b, 100);
    const before = bytes(ALCHEMY_RING, 9);
    press(player, MASK.b); picture(shot);
    const after = bytes(ALCHEMY_RING, 9);
    leave(player);
    return [before.includes(HARD_BALL), after.includes(HARD_BALL)];
};
assert.deepStrictEqual(pressBall(2, 'own-hard-ball-player2'), [false, true], 'player 2 puts Hard Ball on his ring');
assert.deepStrictEqual([holds(SECOND_RING), holds(ALCHEMY_RING)], [true, false], 'and keeps it after the talk');
assert.deepStrictEqual(pressBall(1, 'own-hard-ball-player1'), [false, false], "player 1 is refused: it is on player 2's ring");
assert.deepStrictEqual(pressBall(2, 'own-hard-ball-off'), [true, false], 'player 2 takes it off');
assert.deepStrictEqual(pressBall(1, 'own-hard-ball-moved'), [false, true], 'now player 1 can put it on his');
assert.deepStrictEqual([holds(SECOND_RING), holds(ALCHEMY_RING)], [false, true], 'and keeps it');
console.log("  ✓ two boys: Hard Ball's teacher — player 2 equips it, player 1 is refused until player 2 takes it off");

// Levels: a Heal of the second boy's, five points short of a level, levels his; the first boy's Heal raises the first boy's progress only.
const HEAL = 2 * 18, PROGRESS = 0x7e2f52, HIS = 0x7e0000 + SECOND_RAM.formulas, LEVELS = 70; // 35 words of progress, then 35 of levels
const heal = (): number[] => [PROGRESS, PROGRESS + LEVELS, HIS, HIS + LEVELS].map((at) => word(at + HEAL));
const levels = { ...preset('boys'), own: ['formulaLevels'] };
let before: number[] = [];
const [caster] = castHeal(2, levels, () => { poke(HIS + HEAL, 95); before = heal(); });
assert.deepStrictEqual([caster, heal()], [2, [before[0], before[1], 0, before[3] + 1]], "player 2's Heal levels up his Heal alone");
castHeal(1, levels, () => { before = heal(); });
assert.ok(word(PROGRESS + HEAL) > before[0], "player 1's Heal brings the first boy's on");
assert.deepStrictEqual(heal().slice(2), before.slice(2), "and not the second boy's");
console.log('  ✓ two boys: each levels the formulas by his own casts');

// Heal's effect script has a part per level and asks for the level while it runs on the field: the caster's, not always the first boy's.
const SLOT = 0x7e3364, SCRIPT_AT = 0x14, CASTER = 0x28;
/** The places in Heal's script that player `player`'s cast comes through, with that level word for each boy. */
const pathOf = (player: number, first: number, second: number): number[] => {
    const at = new Set<number>(), who = player === 1 ? BOY : DOG;
    castHeal(player, levels, () => { poke(PROGRESS + LEVELS + HEAL, first); poke(HIS + LEVELS + HEAL, second); },
        () => { if (word(SLOT + CASTER) === who) at.add(word(SLOT + SCRIPT_AT)); });
    return [...at];
};
const low = pathOf(1, 0, 0), high = pathOf(1, 4, 0);
assert.ok(low.length > 3 && high.length > 3, 'the effect is followed');
assert.notDeepStrictEqual(high, low, 'a higher level takes another part of the script');
assert.deepStrictEqual([pathOf(1, 0, 4), pathOf(2, 4, 0), pathOf(2, 0, 4)], [low, low, high], "each boy's Heal runs at his own level");
console.log("  ✓ two boys: a formula's script runs at its caster's level");
