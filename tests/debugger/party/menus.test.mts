// Emulator, Party tab: two players at the rings: both play from the start, each ring its own pad, every choice for X, the 8-cast.
import assert from 'node:assert';
import { boot, BOY, busNow, camera, Cpu65816, CTX, DOG, hookAt, joined, LEFT, MASK, P2, partner, poke, preset, RIGHT, RING, RING_OWNER, ringOpen, run, start, TWO_PLAYERS_RAM, UP, word, x } from './harness.mts';

// Player 2 plays from the start, and each ring listens to the pad that opened it.
start(preset('coop'), 1);
joined();
const boy = x(BOY), dog = x(DOG);
run(16, LEFT, RIGHT);
assert.ok(x(BOY) < boy && x(DOG) > dog, 'they walk apart at once');
run(20);
run(5, 0, MASK.y); run(60);
assert.notStrictEqual(word(RING), 0, 'player 2 opens a ring'); assert.strictEqual(word(CTX), 4);
run(5, MASK.y); run(60);
assert.strictEqual(word(CTX), 4, "player 1's Y does not close it");
run(5, 0, MASK.y); run(80);
assert.strictEqual(word(CTX), 0, "player 2's does");
// The partner button: the partner's menu, with the partner's pad; inside it, back again.
const ring = () => [word(RING_OWNER), word(CTX)];
start(camera(preset('coop')), 1);
joined();
run(5, MASK.x); run(60);
assert.deepStrictEqual(ring(), [DOG, 4], "player 1's X opens the Dog's menu for player 2");
run(5, MASK.y); run(60);
assert.deepStrictEqual(ring(), [DOG, 4], "player 1's pad does nothing in it");
run(5, 0, MASK.x); run(60);
assert.deepStrictEqual(ring(), [BOY, 2], "player 2's X hands over to the Boy's and player 1");
run(5, MASK.y); run(80);
assert.strictEqual(word(CTX), 0, 'closed');
run(5, 0, MASK.start); run(40);
assert.strictEqual(word(P2), 0, 'a tap of its AI button hands the Dog to the AI: no swap');
run(5, MASK.x); run(60);
assert.deepStrictEqual([word(CTX), word(RING_OWNER)], [0, DOG], "with the AI as the partner, X opens the partner's menu; alone, the game's own pad steers it");
start(partner('steer', 'everyone'), 1);
joined();
run(5, MASK.x); run(60);
assert.deepStrictEqual(ring(), [DOG, 2], 'You steer: X opens the other one, with the own pad');
start(partner('boyOnly'), 1);
joined();
run(5, MASK.x); run(60);
assert.strictEqual(word(CTX), 0, "Only the Boy's: player 1's X does not open the Dog's menu");
run(5, MASK.y); run(60); run(5, MASK.x); run(60);
assert.deepStrictEqual(ring(), [BOY, 2], 'nor from inside the own one');
start(partner('nothing'), 1);
joined();
run(5, MASK.x); run(60); run(5, 0, MASK.x); run(60);
assert.strictEqual(word(CTX), 0, 'Nothing: X is dead');
console.log('  ✓ two players: both from the start, walk, rings, the AI');

// The 8-cast: while the Boy casts, only the Dog's X opens his menu again. Heal, until all 8 effect slots are in use.
// `opens` presses the ring button, `steers` chooses the spell.
const casts = (rule: string, opens: number, steers: number, button: number) => {
    start(partner(rule), 1);
    joined();
    const as = (player: number) => (n: number, pad: number) => (player === 2 ? run(n, 0, pad) : run(n, pad)), mine = as(steers);
    // The start's "no damage" bit hides the party from healing spells.
    for (const e of [BOY, DOG]) poke(e + 0x10, word(e + 0x10) & ~2);
    let opened = 0;
    for (let k = 0; k < 8; k++) {
        as(opens)(3, button);
        for (let i = 0; i < 20 && !ringOpen(); i++) mine(1, 0);
        if (!ringOpen()) continue;
        assert.strictEqual(word(RING_OWNER), BOY);
        mine(30, 0);
        if (!opened++) for (let i = 0; i < 3; i++) { mine(5, UP); mine(45, 0); }
        mine(4, MASK.b); mine(25, 0); mine(4, MASK.b);
        for (let i = 0; i < 60 && ringOpen(); i++) mine(1, 0);
    }
    return [opened, [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => word(0x7e3364 + 0x40 * i + 0x14)).length];
};
assert.deepStrictEqual(casts('handOver', 2, 1, MASK.x), [8, 8], "the Dog's player calls the menu up, the Boy's casts: eight spells");
assert.deepStrictEqual(casts('boyOnly', 2, 2, MASK.x), [8, 8], "the Dog's player stacks eight spells of the Boy's alone");
assert.strictEqual(casts('handOver', 1, 1, MASK.y)[0], 1, "the Boy's own button waits for his cast");
console.log('  ✓ two players: the 8-cast');

// A ring open while nobody acts (one a scene opened): X changes the menu, as in the game, and no word beside PARTNER_RING decides it.
for (const id of ['coop', 'boys']) {
    boot(preset(id), 1); joined();
    /** ring_switch, run on this frame's WRAM with `ctx` acting: whether X may change the menu, and the ROM reads away from the patch's code and tables. */
    const mayChange = (ctx: number): [boolean, number] => {
        const bus = busNow(), at = hookAt(bus, 0x8eae59), read = bus.read.bind(bus);
        let astray = 0;
        bus.read = (a: number) => { if (a >> 16 !== 0x7e && (a & 0xffff) >= 0x8000 && Math.abs(a - at) > 0x1000) { astray++; return 0; } return read(a); };
        for (const [word, v] of [[TWO_PLAYERS_RAM.ctx, ctx], [0x05ab, 0]]) { bus.wram[word] = v; bus.wram[word + 1] = 0; }
        const cpu = new Cpu65816(bus);
        Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        cpu.call(at);
        return [(cpu.p & 2) !== 0, astray];
    };
    assert.deepStrictEqual([0, 2, 4].map(mayChange), [[true, 0], [true, 0], [true, 0]], `${id}: X with nobody, player 1 and player 2 acting`);
}
console.log('  ✓ X in a ring nobody opened');
