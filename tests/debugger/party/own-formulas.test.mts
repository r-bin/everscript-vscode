// Emulator, Party tab: two boys at a real alchemist: he takes the second boy for a Boy and teaches him; the formula is then known to
// both, but sits on one boy's ring at a time; and each levels the formulas by his own casts.
import assert from 'node:assert';
import { ALCHEMY_RING, boot, BOY, byte, bytes, castHeal, CTX, DOG, joined, MASK, padsOf, picture, place, poke, pokeByte, preset, run, SECOND_RING, SECOND_RAM, STARTS, UP, word } from './harness.mts';

// Horace's cave ($2E): he teaches Revive once the Boy found the Dog (the story flag set here by hand), sells ingredients after it,
// and on every later talk opens the selection again.
const REVIVE = 2 * 29, KNOWN = 0x7e2258, FOUND_DOG = 0x7e225f, SCRIPT_BUSY = 0x7e1436;
const SPOT: [number, number] = [136, 146], ASIDE: [number, number] = [190, 190];
const saved = { ...STARTS[1] };
Object.assign(STARTS[1], { room: 0x2e, x: 20, y: 20 });
boot({ ...preset('boys'), own: ['ring', 'formulaLevels', 'ingredients', 'consumables', 'weapon'] }, 1);
Object.assign(STARTS[1], saved);
run(200);
joined();
pokeByte(FOUND_DOG, byte(FOUND_DOG) | 0x20);

const horace = Array.from({ length: 24 }, (_, i) => 0x3de5 + 0xae * i).find((e) => word(e + 0x1a) === 136 && word(e + 0x1c) === 120)!;
assert.ok(horace, 'Horace stands at his pot');
const knowsRevive = () => (byte(KNOWN + 3) & 0x20) !== 0;
const has = (ring: number) => bytes(ring, 9).includes(REVIVE);
const press = (player: number, pad: number, wait = 60) => { run(5, ...padsOf(player, pad)); run(wait); };
const talk = (player: number) => {
    place(horace, 136, 120); // he walks about between talks
    place(player === 1 ? DOG : BOY, ...ASIDE); place(player === 1 ? BOY : DOG, ...SPOT);
    run(20); run(10, ...padsOf(player, UP)); run(3); press(player, MASK.b);
    assert.deepStrictEqual([word(SCRIPT_BUSY), word(CTX)], [1, 2 * player], `player ${player} talks to him, and steers the talk`);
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
assert.ok(has(ALCHEMY_RING) && !has(SECOND_RING), "player 2 puts it on his ring (his is in the game's place during his talk)");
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
for (let i = 0; i < 8 && has(ALCHEMY_RING); i++) press(2, MASK.b);
assert.ok(!has(ALCHEMY_RING), 'player 2 takes it off');
leave(2);
talk(1);
for (let i = 0; i < 8 && !has(ALCHEMY_RING); i++) press(1, MASK.b);
leave(1);
assert.ok(has(ALCHEMY_RING) && !has(SECOND_RING), 'now player 1 puts it on his');
console.log("  ✓ two boys: a real alchemist teaches player 2's boy; the formula is known to both and sits on one ring at a time");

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
