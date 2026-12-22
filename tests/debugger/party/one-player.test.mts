// Emulator, Party tab: one player's game: the build menu's starts and the cheat menu, a creature Dog the game's own Select hands over, its damage by touch, moved buttons and locked rings.
import assert from 'node:assert';
import { boot, BOY, byte, cheatMenu, CONTROLLED, DOG, DOWN, LEFT, MASK, poke, PRESETS, RIGHT, RING, ROOM, run, spot, start, tap, vanillaSetup, word } from './harness.mts';

// The build menu's starts: each room gives control, with the act's Dog; and the cheat menu opens on L and R.
const FORM_INDEX = 0x7e2363, L_R = MASK.l | MASK.r;
start(vanillaSetup(), 2);
const form = word(FORM_INDEX);
for (const [where, room] of [['brian', 0x15], ['jungle', 0x5b]] as const) {
    boot(vanillaSetup(), 2, { pick: { start: where, cheats: true, skipIntro: true }, cheats: cheatMenu() });
    assert.strictEqual(word(ROOM), room, `${where}: the room`);
    assert.strictEqual(word(FORM_INDEX), form, `${where}: the act's Dog`);
    const from = spot(BOY);
    run(30, RIGHT); run(30, DOWN);
    assert.notDeepStrictEqual(spot(BOY), from, `${where}: the Boy walks`);
    console.log(`  ✓ starts in ${where} (${spot(BOY)})`);
}
const LEVEL = 0x7e0add, PAGE_ROW = 0x7e0d0d;
const levels = () => [1, 2, 3].map((w) => byte(LEVEL + 2 * w + 1));
const before = levels();
run(10, L_R); run(90);
run(5, DOWN); run(30);
assert.strictEqual(word(PAGE_ROW), 1, 'the cheat menu is open: Down picks the next row');
run(5, MASK.x); run(60);
assert.ok(levels().every((l, w) => l > before[w]), `X: every weapon to its highest level (${before} → ${levels()})`);
run(5, MASK.y); run(120);
const back = spot(BOY);
run(30, RIGHT);
assert.notDeepStrictEqual(spot(BOY), back, 'Y leaves: the Boy walks again');
console.log('  ✓ the cheat menu');

// The creatures in one player's game, where the game's own Select hands over the Dog. (Two players: player 2 has it
// from the start, and Act 3's creature slides south from the start spot into the exit: docs/2p/progress.md.)
const creatures = vanillaSetup();
creatures.members[1].forms = PRESETS.find((p: { id: string }) => p.id === 'creatures').make().members[1].forms;
for (let act = 1; act < 5; act++) {
    start(creatures, act);
    tap(MASK.select);
    assert.strictEqual(word(CONTROLLED), DOG, `act ${act}: Select takes the Dog`);
    const from = spot(DOG);
    run(40, LEFT); run(40, RIGHT); run(40, DOWN);
    assert.notDeepStrictEqual(spot(DOG), from, `act ${act}: the creature walks`);
    console.log(`  ✓ act ${act}`);
}

// Contact damage: the Dog walks into an enemy. The room's sleeping flower is woken and given a body
// (a flower has radius 0, which nothing touches). The Dog never attacks here.
const ENEMIES = 0x3ddf, at = (entity: number, field: number) => entity + field;
for (const [id, name] of [[82, 'Mini-Taur'], [85, 'Rimsala']]) {
    const touch = vanillaSetup();
    touch.members[1].forms[1] = `char:${id}`;
    start(touch, 1);
    tap(MASK.select);
    const enemy = word(ENEMIES);
    poke(at(enemy, 0x10), word(at(enemy, 0x10)) & ~0x22 | 0x100);
    poke(at(enemy, 0x60), 0xb678 + 74 * 89);
    poke(at(enemy, 0x2a), 900);
    poke(at(DOG, 0x1a), word(at(enemy, 0x1a)) + 50);
    poke(at(DOG, 0x1c), word(at(enemy, 0x1c)));
    const hp = word(at(DOG, 0x2a));
    // A touch rolls to hit, so it bumps on until one does; the damage pending on that very frame is the Dog's.
    let touches = 0, hurt = 0;
    for (let t = 0, full = true; t < 1500 && !hurt; t++) {
        run(1, t % 80 < 50 ? LEFT : RIGHT);
        const empty = word(at(DOG, 0x2e)) === 0;
        if (empty && full && word(at(enemy, 0x36)) === DOG) { touches++; hurt = word(at(enemy, 0x76)); }
        full = !empty;
    }
    assert.ok(hurt, `${name}: hurts the enemy (${touches} touches)`);
    assert.strictEqual(word(at(DOG, 0x2a)), hp, `${name}: the Dog is not`);
    console.log(`  ✓ ${name} hurts by touch (${hurt} HP, touch ${touches})`);
}

const s: any = vanillaSetup();
Object.assign(s.members[0].buttons, { select: 'none', start: 'camera', y: 'none', l: 'ownRing' });
start(s, 1);
tap(MASK.select); assert.strictEqual(word(CONTROLLED), BOY, 'Select does nothing');
tap(MASK.start); assert.strictEqual(word(CONTROLLED), DOG, 'Start takes control');
tap(MASK.start); assert.strictEqual(word(CONTROLLED), BOY);
tap(MASK.y); assert.strictEqual(word(RING), 0, 'Y opens nothing');
tap(MASK.l); assert.notStrictEqual(word(RING), 0, 'L opens the ring');
s.members[0].rings = [];
start(s, 1);
tap(MASK.l); assert.strictEqual(word(RING), 0, 'every ring locked: none opens');
console.log('  ✓ buttons and rings');
