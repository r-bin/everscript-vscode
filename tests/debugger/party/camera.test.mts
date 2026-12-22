// Emulator, Party tab: Camera follows "Both of you" (the Default rule set): it stays between the two characters, keeps player 1's in view, and
// never moves faster in a frame than the game's own camera does when Select switches characters.
import assert from 'node:assert';
import { AI1, BOY, boot, CONTROLLED, DOG, joined, LEFT, MASK, P2, picture, place, poke, preset, RIGHT, ROOM, run, spot, start, STARTS, UP, vanillaSetup, word, x } from './harness.mts';

const GOAL = [0xbf, 0xc1], FLAGS = 0x10, HP = 0x2a, SCRIPTED = 0x20, UNAVAILABLE = 0x2261, FIXED = 0x242b;
/** The room's window for the followed character: how far it stays from the screen's left, right, top and bottom. */
const WINDOW = [0x240f, 0x2411, 0x2413, 0x2415];
const SCREEN = [256, 224];
/** How far past its window player 1's character may be (CAMERA_REACH, two-players.asm). */
const REACH = 32;
const signed = (v: number): number => v << 16 >> 16;
const camera = (): number[] => GOAL.map((a) => signed(word(a)));
/** Where `who` is on the screen. */
const seen = (who: number): number[] => spot(who).map((v, i) => v - camera()[i]);
/** Is `who` where the game's camera keeps the character it follows (or up to `slack` pixels further out)? */
const inWindow = (who: number, slack = 0): boolean =>
    seen(who).every((v, i) => v >= word(WINDOW[2 * i]) - slack && v <= SCREEN[i] - word(WINDOW[2 * i + 1]) + slack);

/** Plays `n` frames; the camera never moves more than `fastest` pixels in one. Returns the most it moved. */
let fastest = Infinity;
function glide(n: number, one = 0, two = 0, each?: () => void): number {
    let most = 0, was = camera();
    for (let i = 0; i < n; i++) {
        run(1, one, two);
        const now = camera();
        most = Math.max(most, ...now.map((v, k) => Math.abs(v - was[k])));
        was = now;
        each?.();
    }
    assert.ok(most <= fastest, `the camera moved ${most} px in a frame, the game's own at most ${fastest}`);
    return most;
}

// The game's own fastest: Select in vanilla, the Dog a screen away, in the room the rest is played in.
boot(vanillaSetup(), 2);
place(BOY, 300, 480); run(120);
place(DOG, 460, 480);
fastest = Math.max(glide(6, MASK.select), glide(60));
assert.strictEqual(word(CONTROLLED), DOG, 'vanilla: Select switched');
assert.ok(fastest > 2, `and the camera panned (${fastest} px a frame)`);
console.log(`  ✓ vanilla's camera pans ${fastest} px a frame at most`);

/** Both stand still at these places (kept there: the ground may push) until the camera rests. */
function stand(boy: number[], dog: number[]): void {
    glide(100, 0, 0, () => { place(BOY, boy[0], boy[1]); place(DOG, dog[0], dog[1]); });
}
const at = (dx: number, dy: number): number[] => [384 + dx, 480 + dy];

for (const id of ['coop', 'boys']) {
    start(preset(id), 2);
    joined();

    // Near each other both stay in the window, as the game's one character does; the camera does not move for less.
    stand(at(0, 0), at(0, 0));
    stand(at(-20, 0), at(20, 10));
    assert.ok(inWindow(BOY) && inWindow(DOG), `${id}: near each other`);
    const rest = camera();
    stand(at(-15, 0), at(15, 5));
    assert.deepStrictEqual(camera(), rest, `${id}: a small move leaves the camera alone`);

    // Apart, but one screen holds both: each as far outside the window as the other.
    for (const [dx, dy, name] of [[75, 0, 'right'], [-75, 0, 'left'], [0, 45, 'down'], [0, -45, 'up']] as const) {
        stand(at(-dx, -dy), at(dx, dy));
        const boy = seen(BOY), dog = seen(DOG), i = dx ? 0 : 1;
        const middle = (word(WINDOW[2 * i]) + SCREEN[i] - word(WINDOW[2 * i + 1])) / 2;
        assert.ok(Math.abs((boy[i] + dog[i]) / 2 - middle) <= 1, `${id} ${name}: in the middle (${boy} and ${dog})`);
        picture(`camera-apart-${name}-${id}`);
    }

    // Too far for one screen, all four ways: player 1's stays in view, player 2's leaves.
    for (const [dx, dy, name] of [[300, 0, 'right'], [-300, 0, 'left'], [0, 300, 'down'], [0, -300, 'up']] as const) {
        stand(at(0, 0), at(dx, dy));
        assert.ok(inWindow(BOY, REACH) && !inWindow(BOY), `${id}: player 1's in view, player 2's far ${name} (${seen(BOY)})`);
        assert.ok(seen(DOG).some((v, i) => v < 0 || v > SCREEN[i]), `${id}: player 2's is off the screen`);
        picture(`camera-far-${name}-${id}`);
    }

    // Hand-overs: one played alone, player 1's has the camera, also while the AI has it (owner); both back, it is between them again.
    const spread = (): void => { place(BOY, 300, 480); place(DOG, 470, 480); };
    const tap = (one: number, two: number): void => { glide(5, one, two); glide(60, 0, 0, spread); };
    const between = (what: string): void => assert.ok(!inWindow(BOY) && !inWindow(DOG) && inWindow(BOY, REACH) && inWindow(DOG, REACH), `${id}: ${what}: between both (${seen(BOY)} and ${seen(DOG)})`);
    glide(100, 0, 0, spread);
    between('both play');
    tap(0, MASK.select);
    assert.strictEqual(word(P2), 0, `${id}: player 2 hands over`);
    assert.ok(inWindow(BOY), `${id}: player 1 has the camera (${seen(BOY)})`);
    tap(0, MASK.select);
    between('player 2 is back');
    tap(MASK.select, 0);
    assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [1, DOG], `${id}: player 1 hands over`);
    assert.ok(inWindow(BOY), `${id}: the camera stays on the Boy (${seen(BOY)})`);
    tap(MASK.select, 0);
    assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [0, BOY], `${id}: player 1 takes back`);
    between('player 1 is back');

    // Set by hand, so this proves the hook's tests, not the scenes: held by a scene, left out by one, dead.
    const only = (what: string, on: () => void, off: () => void): void => {
        glide(60, 0, 0, () => { spread(); on(); });
        assert.ok(inWindow(BOY), `${id}: ${what}: player 1 has the camera (${seen(BOY)})`);
        off();
        glide(60, 0, 0, spread);
        between(`${what}, over`);
    };
    const hold = (who: number, on: boolean): void => poke(who + FLAGS, on ? word(who + FLAGS) | SCRIPTED : word(who + FLAGS) & ~SCRIPTED);
    only('a scene holds both', () => { hold(BOY, true); hold(DOG, true); }, () => { hold(BOY, false); hold(DOG, false); });
    only("player 2's is left out", () => poke(UNAVAILABLE, word(UNAVAILABLE) | 1), () => poke(UNAVAILABLE, word(UNAVAILABLE) & ~1));
    const hp = word(DOG + HP);
    only("player 2's is dead", () => poke(DOG + HP, 0), () => poke(DOG + HP, hp));

    // A scene's fixed place wins; at a room's edge the camera never shows what lies outside.
    poke(FIXED, 200); poke(FIXED + 2, 300);
    glide(120, 0, 0, spread);
    assert.deepStrictEqual(camera(), [200, 300], `${id}: a scene's fixed camera`);
    poke(FIXED, 0xffff); poke(FIXED + 2, 0xffff);
    stand([30, 60], [160, 60]);
    assert.deepStrictEqual(camera(), [0, 0], `${id}: the room's corner`);
    console.log(`  ✓ ${id}: between both, player 1 in view, hand-overs, scenes, the room's edge`);
}

// Walked, not placed: player 2 walks off; the camera goes along no faster than a walk.
start(preset('coop'), 2);
joined();
place(BOY, 200, 152); place(DOG, 210, 152);
glide(60);
const walking = glide(70, 0, RIGHT);
assert.ok(walking <= 3, `the camera goes along at a walk (${walking} px a frame)`);
assert.ok(x(DOG) - x(BOY) > 60 && seen(BOY)[0] >= 32 && seen(DOG)[0] <= 224, `both in view (${seen(BOY)} and ${seen(DOG)})`);
console.log(`  ✓ walking apart: ${walking} px a frame at most`);

// The raptors' scene in Act 1, set off by player 2.
start(preset('coop'), 1);
joined();
const held = (): boolean => (word(BOY + FLAGS) & word(DOG + FLAGS) & SCRIPTED) !== 0;
for (let i = 0; i < 700 && !held(); i++) glide(1, 0, UP);
assert.ok(held(), 'the scene holds both');
glide(60);
assert.ok(inWindow(BOY) || camera().includes(0), `the scene has the game's camera (Boy at ${seen(BOY)}, camera ${camera()})`);
picture('camera-scene');
for (let i = 0; i < 6 && held(); i++) { glide(5, 0, MASK.b); glide(60); }
assert.ok(!held(), 'the scene is over');
glide(120);
console.log("  ✓ a scene has the game's camera");

// A door, taken by player 2 with player 1 in the room: the fade, the next room's set-up and its opening show the camera "Player 1" shows.
const HERE = STARTS[2].room;
const throughDoor = (follows: string): number[][] => {
    start({ ...preset('coop'), camera: follows }, 2);
    joined();
    place(BOY, 150, 152);
    run(40);
    for (let i = 0; i < 300 && word(ROOM) === HERE; i++) run(1, 0, LEFT);
    assert.notStrictEqual(word(ROOM), HERE, 'player 2 walks through the door');
    return Array.from({ length: 400 }, () => { run(1); return camera(); });
};
assert.deepStrictEqual(throughDoor('both'), throughDoor('boy'), 'frame by frame');
console.log('  ✓ a door: the next room opens as with the camera on player 1');
