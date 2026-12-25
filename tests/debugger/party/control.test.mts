// Emulator, Party tab: the Vanilla rule set: Select on both pads, the camera, a character a scene left out, what scripts see as active, only the Dog in.
import assert from 'node:assert';
import { AI1, BOY, byte, CONTROLLED, CTX, DOG, joined, LEFT, MASK, P2, poke, pokeByte, preset, RIGHT, RING_OWNER, run, seen, spot, start, TWO_PLAYERS_RAM, withRuleSet, word, x, y } from './harness.mts';

// The Vanilla rule set, the least code: player 1 the Boy, player 2 the Dog from the start; Select toggles the own
// character and the AI, nobody switches; Start does nothing; X opens the partner's menu for the own pad.
start(withRuleSet(preset('coop'), 'vanilla'), 1);
joined();
assert.strictEqual(word(CONTROLLED), BOY, 'Vanilla: the camera with player 1');
run(5, MASK.start); run(5, 0, MASK.start); run(40);
assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, BOY], 'Vanilla: Start does nothing');
run(5, MASK.x); run(60);
assert.deepStrictEqual([word(RING_OWNER), word(CTX)], [DOG, 4], "Vanilla: player 1's X opens the Dog's menu, steered by player 2");
run(5, 0, MASK.y); run(80);
assert.strictEqual(word(CTX), 0, 'and player 2 closes it');
run(3, 0, LEFT); run(4); run(5, 0, MASK.start); run(40);
assert.strictEqual(word(P2), DOG, 'Start while walking does nothing: no swap, nobody leaves');
assert.strictEqual(word(CONTROLLED), BOY, 'camera stays on player 1');
run(5, MASK.select | LEFT); run(60);
assert.strictEqual(word(CONTROLLED), BOY, "player 1's Select with a direction held does nothing, as the game's own");
run(5, 0, MASK.select | LEFT); run(40);
assert.strictEqual(word(P2), DOG, "player 2's Select with a direction held does not leave");
// The game's matcher fires when the pad becomes Select alone: Select pressed on a held direction counts once it is let go.
run(3, LEFT); run(3, LEFT | MASK.select); run(5, MASK.select); run(60);
assert.strictEqual(word(AI1), 1, "Select pressed while a direction is held, then the direction let go: the Boy goes to the AI");
run(5, MASK.select); run(60);
assert.strictEqual(word(AI1), 0, 'and back');
poke(CONTROLLED, DOG); run(10);
assert.strictEqual(word(CONTROLLED), BOY, 'the camera is back on the Boy as soon as both play (Camera: Boy)');
run(3, LEFT); run(1); run(5, MASK.select); run(60);
assert.strictEqual(word(CONTROLLED), DOG, "a direction tapped and let go, then Select: the Boy goes to the AI, player 2 leads");
// Camera: Boy keeps the camera on the Boy while the AI has him: the Dog put far off does not pull it.
const CAMERA_X = 0x7e00bf, viewX = word(CAMERA_X), dogX = x(DOG);
assert.ok(Math.abs(x(BOY) - (viewX + 128)) < 96, `the camera is on the Boy (${viewX}, Boy ${x(BOY)})`);
poke(DOG + 0x1a, dogX + 300); run(10);
assert.ok(Math.abs(word(CAMERA_X) - viewX) < 8, `and stays with him while the Dog is 300 px away (${viewX} → ${word(CAMERA_X)})`);
poke(DOG + 0x1a, dogX); run(20);
run(5, MASK.select); run(60);
assert.strictEqual(word(CONTROLLED), BOY, 'and the next takes him back');
run(3, 0, LEFT); run(1); run(1, 0, MASK.select); run(40);
assert.strictEqual(word(P2), 0, "player 2: a direction let go, then Select right after hands the Dog to the AI");
assert.strictEqual(word(CONTROLLED), BOY, 'camera stays on player 1');
// Independent: player 1's Select hands the Boy over while the Dog is the AI's, and player 2 takes the Dog back meanwhile.
run(5, MASK.select); run(60);
assert.strictEqual(word(AI1), 1, "player 1's Select hands the Boy to the AI although player 2's Dog is the AI's");
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1), word(CONTROLLED)], [DOG, 1, DOG], "player 2 takes the Dog back: player 1's Boy stays with the AI, the camera goes to player 2");
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1), word(CONTROLLED)], [DOG, 0, BOY], "player 1 takes the Boy back");
// Player 1 first, then player 2: the camera went to the Dog and stayed there. Player 1's Select must bring back the Boy, never the Dog.
run(5, MASK.select); run(60); run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1)], [0, 1], 'both handed over: the AI has both');
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1), word(CONTROLLED)], [0, 0, BOY], "player 1's Select takes the Boy, not the Dog that had the camera");
const boyAt = x(BOY);
run(30, LEFT);
assert.ok(x(BOY) < boyAt, 'pad 1 walks the Boy');
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1)], [DOG, 0], 'and player 2 takes the Dog back');
// However long Select is held, it counts once, also while the AI has player 2's (held an even number of frames it used to undo itself).
run(5, 0, MASK.select); run(60);
assert.strictEqual(word(P2), 0, "player 2's Dog is the AI's");
for (const frames of [2, 3, 6, 9]) {
    const was = word(AI1);
    run(frames, MASK.select); run(60);
    assert.strictEqual(word(AI1), 1 - was, `Select held ${frames} frames changes hands once`);
}
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(AI1)], [DOG, 0], 'both play again');
console.log('  ✓ two players: the Vanilla rule set');

// A scene that leaves a character out (PARTY_UNAVAILABLE $2261: bit 1 the Boy, bit 0 the Dog; Ivor's maze, the
// pyramid): the camera is never with it, and its player's Select hands nothing over. Only the flag is set here.
const AWAY = 0x7e2261, away = (bits: number) => { pokeByte(AWAY, (byte(AWAY) & ~3) | bits); run(10); };
away(2);
assert.strictEqual(word(CONTROLLED), DOG, 'the Boy left out: the Dog leads, Camera: Boy notwithstanding');
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [0, DOG], "player 1's Select hands nobody over and leaves the camera");
away(0);
assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back: the camera is back on him (Camera: Boy)');
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [1, DOG], 'the Boy to the AI: the Dog leads');
away(1);
// Player 1's Select does not depend on the Dog (owner, 2026-12-21): only it takes the Boy back, and it hands him over with the Dog out.
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [1, BOY], 'the Dog left out meanwhile: the Boy leads, and the AI keeps him');
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [0, BOY], "player 1's Select takes him back");
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [1, BOY], "the Dog left out: player 1's Select still hands the Boy to the AI, who keeps the lead");
const handedAt = x(BOY);
run(40, LEFT);
assert.ok(x(BOY) > handedAt - 24, `pad 1 does not walk him left (${handedAt} → ${x(BOY)})`);
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED)], [0, BOY], 'and the next Select takes him back');
run(5, 0, MASK.select); run(60);
assert.strictEqual(word(P2), DOG, "player 2's Select hands nothing over");
away(0);
console.log('  ✓ two players: the camera never stays with a character a scene left out');

// Everscript's `active`: player 1's character while both are in and nobody walked or talked the script into being (play-dog-ways, talk); player 2's when a scene
// left player 1's out, or while a scene put it in control (opcode $98). `seen` runs the three operand
// hooks on the interpreter: active, inactive, and whether `camera_on_dog` holds.
const SCENE_LEAD = 0x7e0000 + TWO_PLAYERS_RAM.sceneLead;
assert.deepStrictEqual(seen(), [BOY, DOG, false], 'both in: the Boy is active, the Dog inactive');
run(5, 0, MASK.y); run(40);
assert.deepStrictEqual([word(CTX), ...seen()], [4, BOY, DOG, false], "player 2 acts (its ring open): still the Boy");
run(5, 0, MASK.y); run(80);
run(5, MASK.select); run(60);
assert.deepStrictEqual([word(AI1), word(CONTROLLED), ...seen()], [1, DOG, BOY, DOG, false], 'the AI has the Boy, the Dog leads: still the Boy');
run(5, MASK.select); run(60);
away(2);
assert.deepStrictEqual(seen(), [DOG, BOY, true], 'the Boy left out: the Dog');
away(0);
poke(SCENE_LEAD, DOG);
poke(CONTROLLED, DOG);
assert.deepStrictEqual(seen(), [DOG, BOY, true], 'a scene put the Dog in control and it leads: the Dog, so player_control(inactive()) gives the Boy back');
poke(CONTROLLED, BOY);
assert.deepStrictEqual(seen(), [BOY, DOG, false], 'once the Boy leads again: the Boy');
poke(SCENE_LEAD, 0);
console.log('  ✓ two players: scripts see player 1 as active');

// Only the Dog in, and player 2 hands it to the AI: nobody plays; it keeps the camera and `active` and stands, and pad 1
// steers nothing. Player 2's Select takes it back.
away(2);
const walks = (pad: number) => { const [x0, y0] = spot(DOG); run(40, 0, pad); run(10); return Math.abs(x(DOG) - x0) + Math.abs(y(DOG) - y0); };
assert.ok(walks(RIGHT) > 20, 'only the Dog in: player 2 walks it');
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(CONTROLLED), seen()[0]], [0, DOG, DOG], 'handed over: the Dog keeps the camera and active');
const stood = x(DOG);
run(60, LEFT);
assert.ok(Math.abs(x(DOG) - stood) < 4, `pad 1 does not move it (${stood} → ${x(DOG)})`);
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, DOG], 'player 2 takes it back');
assert.ok(walks(LEFT) > 20, 'and walks it again');
away(0);
assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back: his camera again');
// The Boy comes back while the AI still has the Dog: player 1's pad gets the Boy, never player 2's Dog.
away(2);
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(CONTROLLED)], [0, DOG], 'only the Dog, handed over');
away(0);
assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back while the AI has the Dog: the Boy leads');
const boyX = x(BOY);
run(30, RIGHT); run(10);
assert.ok(Math.abs(x(BOY) - boyX) > 10, `pad 1 walks the Boy (${boyX} → ${x(BOY)})`);
run(5, 0, MASK.select); run(60);
assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, BOY], 'player 2 takes the Dog back; the camera stays on the Boy');
console.log('  ✓ two players: only the Dog in, handed to the AI: nobody plays it');
