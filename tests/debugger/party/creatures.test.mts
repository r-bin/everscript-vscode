// Emulator, Party tab: a creature as the Dog does what the Dog does: stands still, walks, attacks, is hurt and gets up again, loses
// its HP and is healed, goes to the AI and comes back, changes the room. Each act with a body of the Creature preset.
import assert from 'node:assert';
import { BOY, CONTROLLED, DOG, DOWN, joined, LEFT, MASK, P2, picture, place, poke, preset, RIGHT, ROOM, run, spot, start, STARTS, UP, word } from './harness.mts';

const HP = DOG + 0x2a, ACTION = DOG + 0x16, FLAGS = DOG + 0x10, PACIFIED = 0x23bf;
/** The bodies' walks in 40 frames, in pixels: a slime crawls (the preset's Act 3), a mosquito is faster than the Dog. */
const creature = (id: number, reach: number, attacks: boolean) => ({ id, reach, attacks });
const BODIES = [creature(89, 45, true), creature(98, 15, true), creature(62, 8, false), creature(85, 45, false)];

/** Where the start of each act has room to walk. */
const FREE_WAY = [0, RIGHT, RIGHT, RIGHT, DOWN];

const distance = ([ax, ay]: number[], [bx, by]: number[]): number => Math.hypot(ax - bx, ay - by);
/** A hit of `n`, as the game queues one ($8F:C121): pending damage, and the bits that let it knock back. */
const hit = (n: number): void => { poke(DOG + 0x76, n); poke(DOG + 0x12, word(DOG + 0x12) | 0x38); };
const walked = (pad: number): number => { const from = spot(DOG); run(40, 0, pad); return distance(from, spot(DOG)); };

function plays(act: number, { id, reach, attacks }: ReturnType<typeof creature>): void {
    const what = `#${id} in act ${act}`, setup = preset('creatures');
    setup.members[1].forms[act] = `char:${id}`;
    start(setup, act);
    joined();
    const from = spot(DOG);
    run(400);
    assert.deepStrictEqual(spot(DOG), from, `${what} stands where it is without a button`);
    assert.ok(walked(FREE_WAY[act]) >= reach, `${what} walks`);
    const home = () => { place(DOG, from[0] + (act === 2 ? 80 : 0), from[1]); run(10); };   // Act 2 starts beside a door

    poke(PACIFIED, 0);          // a town's start refuses every attack
    let striking = 0;
    home();
    run(4, 0, MASK.b);
    for (let i = 0; i < 40; i++) { run(1); if (word(ACTION) & 0x10) striking++; }
    assert.strictEqual(striking > 0, attacks, `${what} ${attacks ? 'strikes' : 'has no strike of its own (assess.ts says so)'}`);

    run(120);
    home();
    const hp = word(HP);
    hit(3); run(3);
    assert.strictEqual(word(HP), hp - 3, `${what} is hurt`);
    assert.ok(word(FLAGS) & 0x40, `${what} is knocked back`);
    run(120);
    assert.ok(!(word(FLAGS) & 0x40), `${what} gets up again`);

    home(); hit(999); run(150);
    assert.strictEqual(word(HP), 0, `${what} has no HP left`);
    picture(`creature-${id}-act${act}-no-hp`);
    poke(HP, 20); home();
    assert.ok(walked(FREE_WAY[act]) >= reach, `${what}: healed, it walks again`);

    run(5, 0, MASK.select); run(40);
    assert.strictEqual(word(P2), 0, `${what}: Select hands it to the AI`);
    run(5, 0, MASK.select); run(40);
    assert.strictEqual(word(P2), DOG, `${what}: and takes it back`);
    assert.strictEqual(word(ROOM), STARTS[act].room, `${what} is still in the room`);
}
// The preset's body of each act; PARTY_ALL_BODIES=1: every one of them in every act (25 s more).
const all = !!process.env.PARTY_ALL_BODIES;
for (const act of [1, 2, 3, 4]) BODIES.forEach((body, k) => { if (all || k === act - 1) plays(act, body); });
console.log(`  ✓ creature as the Dog: stands still, walks, strikes, is hurt, falls and is healed, AI and back (4 bodies, ${all ? 'each in every act' : 'one an act'})`);

// Slide (docs/2p/progress.md item 20): a creature of each kind whose standing animation is its walk, under the player and the AI.
for (const id of [62, 68, 75, 81]) for (const handedOver of [false, true]) {
    const setup = preset('creatures');
    setup.members[1].forms[3] = `char:${id}`;
    start(setup, 3);
    if (handedOver) { run(5, 0, MASK.select); run(200); }
    const from = spot(DOG);
    run(300);
    if (!handedOver) assert.deepStrictEqual(spot(DOG), from, `#${id} stands still`);
    assert.ok(distance(spot(DOG), spot(BOY)) < 80, `#${id} stays with the Boy`);
    assert.strictEqual(word(ROOM), STARTS[3].room, `#${id} does not leave the room`);
}
console.log('  ✓ creature as the Dog: one that never stands as an enemy stands still');

// A door: Act 2's start is beside one.
for (const { id } of BODIES) {
    const setup = preset('creatures');
    setup.members[1].forms[2] = `char:${id}`;
    start(setup, 2);
    for (let i = 0; i < 600 && word(ROOM) === STARTS[2].room; i++) run(1, 0, LEFT);
    assert.notStrictEqual(word(ROOM), STARTS[2].room, `#${id} walks through a door`);
    run(400);
    assert.deepStrictEqual([word(CONTROLLED), word(P2)], [BOY, DOG], `#${id} is still player 2's`);
    assert.ok(Math.max(walked(UP), walked(RIGHT), walked(LEFT)) > 5, `#${id} walks in the next room`);
}
console.log('  ✓ creature as the Dog: through a door');

// With the setting on the Dog's way (else his death is a game over: death.test.mts) the second boy lies on the ground without HP, in the Boy's own picture for it.
const DOGS_WAY = { ...preset('boys'), secondDown: 'dog' };
{
    start(DOGS_WAY, 3);
    joined();
    hit(999); run(150);
    assert.strictEqual(word(HP), 0);
    const lies = (who: number) => word(who + 6) << 8 | word(who + 8) & 0xff, lying = new Set<number>();
    for (let i = 0; i < 130; i++) { run(1); lying.add(lies(DOG)); } // he breathes: two pictures, in turn
    assert.strictEqual(lying.size, 2);
    picture('second-boy-no-hp');
    poke(BOY + 0x76, 999); poke(BOY + 0x12, word(BOY + 0x12) | 0x38);
    let same = false;
    for (let i = 0; i < 400 && !same; i++) { run(1); same = lying.has(lies(BOY)); }
    assert.ok(same, 'the picture the Boy lies in');
}
// The first boy's Dog Biscuit (five to the right of the petals) brings him back.
start(DOGS_WAY, 3);
joined();
hit(999); run(200);
assert.strictEqual(word(HP), 0);
const press = (pad: number, wait: number) => { run(5, pad); run(wait); };
press(MASK.y, 80);
for (let i = 0; i < 3; i++) press(DOWN, 50);
for (let i = 0; i < 5; i++) press(RIGHT, 30);
press(MASK.b, 60); press(MASK.b, 400);
assert.strictEqual(word(HP), 36, 'a Dog Biscuit: all HP again');
console.log('  ✓ two boys: the second boy lies down when his HP are gone, a Dog Biscuit brings him back');
