// Emulator, Party tab: Start takes the camera (Default): player 1 has it first; a press gives it to the own character until the other
// player's, whatever Select does. A character a scene holds cannot take it; one that is out leaves it to the other meanwhile.
import assert from 'node:assert';
import { AI1, BOY, byte, CONTROLLED, DOG, joined, LEFT, MASK, P2, picture, place, poke, pokeByte, preset, RIGHT, ROOM, run, seen, spot, start, STARTS, TWO_PLAYERS_RAM, UP, word, x } from './harness.mts';

const GOAL = [0xbf, 0xc1], WINDOW = [0x240f, 0x2411, 0x2413, 0x2415], SCREEN = [256, 224], REACH = 32;
const FLAGS = 0x10, HP = 0x2a, SCRIPTED = 0x20, AWAY = 0x7e2261, SCENE_LEAD = 0x7e0000 + TWO_PLAYERS_RAM.sceneLead;
const view = (): number[] => GOAL.map((a) => word(a) << 16 >> 16);
/** Is `who` where the camera keeps the character it follows, `slack` px further out allowed? */
const inWindow = (who: number, slack = 0): boolean => spot(who).every((v, i) => {
    const at = v - view()[i];
    return at >= word(WINDOW[2 * i]) - slack && at <= SCREEN[i] - word(WINDOW[2 * i + 1]) + slack;
});
const START = MASK.start, SELECT = MASK.select;

for (const [id, camera] of [['coop', 'both'], ['coop', 'boy'], ['boys', 'both']] as const) {
    const what = `${id}, ${camera}`;
    start({ ...preset(id), camera }, 2);
    joined();
    // Kept too far apart for one screen: one of them is in view, the other is not.
    const spread = (n: number, one = 0, two = 0): void => { for (let i = 0; i < n; i++) { place(BOY, 200, 480); place(DOG, 500, 480); run(1, one, two); } };
    const press = (one: number, two: number): void => { spread(5, one, two); spread(90); };
    const has = (who: number, why: string): void => {
        const other = who === BOY ? DOG : BOY;
        assert.ok(inWindow(who, REACH) && !inWindow(other, REACH), `${what}: ${why} (view ${view()}, Boy ${spot(BOY)}, Dog ${spot(DOG)})`);
    };
    spread(120);
    has(BOY, 'player 1 has it first');
    press(0, START); has(DOG, "player 2's Start takes it");
    if (camera === 'both') picture(`camera-start-${id}`);
    assert.deepStrictEqual([word(AI1), word(P2), word(CONTROLLED)], [0, DOG, DOG], `${what}: both still play`);
    assert.deepStrictEqual(seen(), [BOY, DOG, false], `${what}: scripts still mean player 1's by active`);
    press(0, START); has(DOG, 'again: no change');
    press(START, 0); has(BOY, "player 1's takes it back");
    press(0, START | LEFT); has(DOG, 'also with a direction held');

    // Select changes who plays, never who has the camera. The view does not move for it, not for one frame.
    const still = (one: number, two: number, why: string): void => {
        const was = view();
        for (let i = 0; i < 95; i++) { spread(1, i < 5 ? one : 0, i < 5 ? two : 0); assert.deepStrictEqual(view(), was, `${what}: ${why}: frame ${i}`); }
    };
    const only = (): void => assert.ok(camera === 'boy' || inWindow(DOG), `${what}: with one played the view is all his`);
    press(0, SELECT); has(DOG, "player 2's to the AI"); only();
    assert.deepStrictEqual([word(P2), word(CONTROLLED)], [0, BOY], `${what}: pad 1 has the Boy`);
    still(SELECT, 0, 'both to the AI'); assert.strictEqual(word(AI1), 1);
    still(0, SELECT, "player 2's back"); assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, DOG]);
    still(0, SELECT, 'and gone'); still(SELECT, 0, "player 1's back");
    assert.deepStrictEqual([word(AI1), word(P2), word(CONTROLLED)], [0, 0, BOY]);
    press(START, 0); has(BOY, "player 1's Start while the AI has the other");
    press(0, START); has(DOG, "player 2's Start while the AI has his own");
    press(0, SELECT); has(DOG, 'both play again');
    press(SELECT, 0); has(DOG, "player 1's to the AI");
    press(START, 0); has(BOY, "player 1's Start while the AI has his own");
    press(SELECT, 0); has(BOY, 'both play');

    // No control, no camera: a press in a scene is lost, not kept for later.
    const hold = (on: boolean): void => { for (const e of [BOY, DOG]) poke(e + FLAGS, on ? word(e + FLAGS) | SCRIPTED : word(e + FLAGS) & ~SCRIPTED); };
    hold(true); press(0, START); has(BOY, 'held by a scene');
    hold(false); spread(60); has(BOY, 'after the scene');
    press(0, START); has(DOG, 'free again');
    hold(true); press(START, 0); has(DOG, "a scene: player 1's press is lost too"); hold(false);

    // Only the other player's is held (a talk): the camera comes at once, though the lead cannot change yet.
    press(START, 0); has(BOY, 'before the talk');
    poke(BOY + FLAGS, word(BOY + FLAGS) | SCRIPTED); press(0, START); has(DOG, "player 1's is held: player 2 takes it");
    assert.strictEqual(word(CONTROLLED), BOY, `${what}: the lead waits`);
    poke(BOY + FLAGS, word(BOY + FLAGS) & ~SCRIPTED); spread(90); has(DOG, 'let go');
    assert.strictEqual(word(CONTROLLED), DOG, `${what}: and follows`);

    // Out of the scene: the other one has the camera, and it comes back by itself.
    const away = (bits: number): void => { pokeByte(AWAY, byte(AWAY) & ~3 | bits); spread(90); };
    away(1); has(BOY, "player 2's left out");
    press(0, START); has(BOY, 'and cannot take it');
    away(0); has(DOG, 'back in: it is his again');
    press(START, 0); away(2); has(DOG, "player 1's left out");
    press(START, 0); has(DOG, 'and cannot take it');
    away(0); has(BOY, 'back in');
    // Player 2 takes it while alone: it stays his when player 1's comes back.
    away(2); press(0, START); away(0); has(DOG, 'taken meanwhile');
    // The AI has player 1's, player 2 the camera: a scene that puts player 1's in control has the view until it is over, then it is back.
    press(SELECT, 0); hold(true);
    poke(SCENE_LEAD, BOY); poke(CONTROLLED, BOY); spread(90); has(BOY, 'the scene chose him');
    hold(false); spread(90); has(DOG, 'the scene is over');
    if (id === 'coop') {
        const well = word(DOG + HP);
        poke(DOG + HP, 0); spread(90); has(BOY, "no HP, and the AI has the other: the view is still the other's");
        poke(DOG + HP, well); spread(90); has(DOG, 'well again');
    }
    press(SELECT, 0); assert.strictEqual(word(AI1), 0, what);
    if (id === 'coop') {
        const hp = word(DOG + HP);
        poke(DOG + HP, 0); spread(90); has(BOY, "player 2's has no HP");
        poke(DOG + HP, hp); spread(90); has(DOG, 'healed');
    }
    console.log(`  ✓ ${what}: Start, Select, a scene, left out`);
}

// Player 1 opens a door while player 2 has the camera: both arrive, and it is player 2's again.
start(preset('coop'), 2);
joined();
run(5, 0, START); run(60);
const here = STARTS[2].room;
for (let i = 0; i < 300 && word(ROOM) === here; i++) run(1, LEFT);
assert.notStrictEqual(word(ROOM), here, 'through the door');
run(400);
assert.deepStrictEqual([word(CONTROLLED), word(P2)], [DOG, DOG], 'the camera is still player 2\'s in the next room');
assert.ok(inWindow(DOG, REACH) || view().includes(0), 'and shows him');
// Player 2 opens the way back: once in, scripts nobody set off mean player 1's again, as without the button.
const there = word(ROOM);
for (let i = 0; i < 300 && word(ROOM) === there; i++) run(1, 0, RIGHT);
assert.notStrictEqual(word(ROOM), there, 'player 2 goes back');
run(400);
assert.deepStrictEqual([word(CONTROLLED), ...seen()], [DOG, BOY, DOG, false], "player 2 leads, `active` is player 1's");
console.log('  ✓ a door keeps it');

// The raptors' scene in Act 1, set off by player 1 while player 2 has the camera: it plays to its end, and Start does nothing in it.
start(preset('coop'), 1);
joined();
run(5, 0, START); run(40);
const held = (): boolean => (word(BOY + FLAGS) & word(DOG + FLAGS) & SCRIPTED) !== 0;
for (let i = 0; i < 700 && !held(); i++) run(1, UP);
assert.ok(held(), 'the scene holds both');
run(60);
picture('camera-start-scene');
const leads = word(CONTROLLED);
run(5, START); run(30);
assert.strictEqual(word(CONTROLLED), leads, 'Start in a scene does nothing');
for (let i = 0; i < 6 && held(); i++) { run(5, MASK.b); run(60); }
assert.ok(!held(), 'the scene is over');
run(120);
assert.strictEqual(word(CONTROLLED), DOG, 'and the camera is player 2\'s');
const was = x(BOY);
run(20, LEFT);
assert.ok(x(BOY) < was, 'player 1 walks on');
console.log('  ✓ a real scene');
