// Emulator, Party tab: two players on the field: doors, a scene answers to who set it off, off the screen, the AI takes over and gives back.
import assert from 'node:assert';
import { AI1, boot, BOY, busNow, camera, CONTROLLED, Cpu65816, CTX, DOG, DOWN, hookAt, joined, LEFT, MASK, P2, padsOf, place, preset, RIGHT, ROOM, run, spot, start, STARTS, TWO_PLAYERS_RAM, UP, vanillaSetup, withButton, word, x, y } from './harness.mts';

// Doors: Act 2's start is beside one at x < 32, y 128-192 ($12F), where the camera's character is not.
const HERE = STARTS[2].room;
start(preset('coop'), 2);
joined();
for (let i = 0; i < 200 && word(ROOM) === HERE; i++) run(1, 0, LEFT);
assert.notStrictEqual(word(ROOM), HERE, 'player 2 walks through a door');
const there = word(ROOM);
run(400);
assert.strictEqual(word(ROOM), there, 'and nobody is thrown back');
assert.deepStrictEqual([word(CONTROLLED), word(P2), word(CTX)], [BOY, DOG, 0], 'player 1 keeps the camera');
// Handed to the AI and put into the door's box: the AI sets nothing off, as in the game.
start(preset('coop'), 2);
joined();
run(5, 0, MASK.select); run(40);
assert.strictEqual(word(P2), 0, 'handed over at once');
place(DOG, 16, 160);
run(150);
assert.strictEqual(word(ROOM), HERE, 'the door stays shut');
console.log('  ✓ two players: doors, and handing over to the AI');

// The raptors' scene in Act 1: player 2 walks into it, so it holds both and only player 2's B turns its page.
const held = () => [BOY, DOG].map((e) => word(e + 0x10) & 0x20);
start(preset('coop'), 1);
joined();
run(500, 0, UP);
assert.deepStrictEqual(held(), [0x20, 0x20], 'the scene holds both');
for (let i = 0; i < 4; i++) { run(5, MASK.b); run(60); }
assert.deepStrictEqual(held(), [0x20, 0x20], "player 1's B does nothing in it");
run(5, 0, MASK.b); run(60);
assert.deepStrictEqual(held(), [0, 0], "player 2's does");
console.log('  ✓ two players: a scene answers to who set it off');

// Off the screen: east, where the Act 2 room goes on.
const along = () => (x(DOG) - word(0x7e2401)) << 16 >> 16;
for (const leash of [false, true]) {
    start({ ...camera(preset('coop')), leash }, 2);
    joined();
    let farthest = 0;
    for (let i = 0; i < 400; i++) { run(1, 0, RIGHT); farthest = Math.max(farthest, along()); }
    if (leash) { assert.ok(farthest < 290, `walked back (${farthest})`); continue; }
    assert.ok(farthest > 400, `walks on off screen (${farthest})`);
    run(5, 0, MASK.select); run(120);
    assert.ok(word(CONTROLLED) === DOG && along() < 256, 'Select brings the camera over');
}
console.log('  ✓ two players: off the screen');

// The Default rule set: Select hands the own character to the AI and takes it back; nobody switches.
start(preset('coop'), 2);
joined();
run(5, MASK.select); run(40);
assert.deepStrictEqual([word(AI1), word(CONTROLLED), word(P2)], [1, DOG, DOG], "player 1's Select: the AI has the Boy, player 2 the camera");
// Right, down, right: the AI only follows once the Dog is about 100 px off, and a straight walk right ends on a
// wall near x 144 when a few cycles move the engine's spare-time work (any change of the patch can do that).
let boy = x(BOY);
const boyY = y(BOY);
run(80, 0, RIGHT); run(60, 0, DOWN); run(60, 0, RIGHT); run(150);
assert.ok(x(BOY) - boy + Math.abs(y(BOY) - boyY) > 40, `the Boy follows the Dog (${boy} → ${x(BOY)})`);
boy = x(BOY);
run(60, LEFT);
assert.ok(Math.abs(x(BOY) - boy) < 24, "player 1's pad does not move him");
run(5, MASK.select); run(40);
assert.strictEqual(word(AI1), 0, 'Select again takes him back');
boy = x(BOY);
run(40, LEFT);
assert.ok(x(BOY) < boy - 20, `and player 1 walks him (${boy} → ${x(BOY)})`);
assert.strictEqual(word(CONTROLLED), BOY, 'and the camera is back with player 1: nobody switched characters');
run(5, MASK.select); run(40);
run(5, 0, MASK.select); run(40);
assert.deepStrictEqual([word(P2), word(AI1)], [0, 1], "player 2's Select hands the Dog to the AI: player 1's Boy stays with the AI, independent");
run(5, MASK.select); run(40);
assert.strictEqual(word(AI1), 0, "player 1's Select takes the Boy back while the Dog is the AI's");
console.log('  ✓ two players: Select hands the own character to the AI');

// Who walks through the door first leads into the next room, as the leader does in the game: comes out first and stops ahead.
/** Act 2's door, taken by `one` and `two` on the pads: where the two stand once the room opened, each frame of it, and who leads at its start and end. */
const through = (setup: object, one: number, two: number, first = (): void => {}) => {
    boot(setup, 2); first();
    const here = word(ROOM);
    for (let i = 0; i < 260 && word(ROOM) === here; i++) run(1, one, two);
    assert.notStrictEqual(word(ROOM), here, 'through the door');
    run(5); const leads = word(CONTROLLED), walk: number[][] = [];
    for (let i = 0; i < 260; i++) { run(1); walk.push([...spot(BOY), ...spot(DOG)]); }
    return { leads, ends: walk.at(-1), first: walk.map(([b, , d]) => Math.sign(b - d)).find((v, i) => i > 60 && v), after: word(CONTROLLED) };
};
const vanillaBoy = through(vanillaSetup(), LEFT, 0), vanillaDog = through(vanillaSetup(), LEFT, 0, () => { run(6, MASK.select); run(60); });
assert.deepStrictEqual([vanillaBoy.leads, vanillaDog.leads, vanillaBoy.first, vanillaDog.first], [BOY, DOG, -1, 1], 'vanilla: whoever leads comes out first');
for (const id of ['coop', 'boys']) {
    assert.deepStrictEqual(through(preset(id), LEFT, 0), vanillaBoy, `${id}: player 1 opens the door: as vanilla's Boy`);
    assert.deepStrictEqual(through(preset(id), 0, LEFT), { ...vanillaDog, after: BOY }, `${id}: player 2 opens it: as vanilla's Dog, and player 1 leads again after it`);
}
console.log('  ✓ two players: who opens a door comes out of it first, as in the game');

// The camera with "Who had it": the lead stays with player 2's after the door, and goes to player 1's at the next one player 1 opens.
{
    boot({ ...withButton(preset('coop'), 'start', 'none'), camera: 'auto' }, 2);
    const here = word(ROOM);
    for (let i = 0; i < 260 && word(ROOM) === here; i++) run(1, 0, LEFT);
    run(400);
    const next = word(ROOM);
    assert.deepStrictEqual([next !== here, word(CONTROLLED)], [true, DOG], "player 2's door: the Dog leads on");
    for (let i = 0; i < 260 && word(ROOM) === next; i++) run(1, RIGHT, 0);
    run(5);
    assert.deepStrictEqual([word(ROOM), word(CONTROLLED)], [here, BOY], "player 1 goes back: the Boy leads into the room");
}
console.log('  ✓ two players: the lead goes with the door in both directions');

// In a room the second boy leads into, the room's own script asks "active == boy?": he is one, if he opened the door. On the interpreter, as the door opens.
for (const [player, isBoy] of [[2, 1], [1, 0]] as const) {
    boot(preset('boys'), 2);
    const here = word(ROOM);
    for (let i = 0; i < 260 && word(ROOM) === here; i++) run(1, ...padsOf(player, LEFT));
    run(5);
    const bus = busNow(), cpu = new Cpu65816(bus), ARG = 0x02, SLOT = 0x7e, SLOTS = 0x28fc;
    bus.wram[ARG] = BOY & 0xff; bus.wram[ARG + 1] = BOY >> 8;
    bus.wram[SLOT] = SLOTS & 0xff; bus.wram[SLOT + 1] = SLOTS >> 8;              // a script nobody's B started
    for (let i = 0; i < 4; i++) bus.wram[TWO_PLAYERS_RAM.slots + i] = 0;
    Object.assign(cpu, { a: DOG, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
    cpu.call(hookAt(bus, 0x8ceb3e));
    assert.strictEqual(cpu.a, isBoy, `player ${player} opened the door: the second one ${isBoy ? 'is' : 'is not'} asked as a boy`);
}
console.log("  ✓ two boys: a boy too in the room he leads into");
