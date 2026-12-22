// Emulator, Party tab: two boys, each his own alchemy ring: the ring, a cast, the build menu's Start button, a formula on one ring only.
import assert from 'node:assert';
import { ALCHEMY_RING, boot, BOY, busNow, bytes, castHeal, cheatMenu, Cpu65816, CTX, DOG, DOWN, hookAt, joined, LEFT, MASK, pokeByte, preset, RIGHT, run, SECOND_IN, SECOND_RING, start, toggle, word, x } from './harness.mts';

// Each boy's own alchemy ring (OWN_ALCHEMY_RING, struct Second at $7E:AE50: .ring 9 bytes, .ring_in +$09). The menu that
// edits the ring is stood in for by writing ALCHEMY_RING while player 2's ring is open.
const slots = (at: number) => bytes(at, 9);
const ownRing = { ...preset('boys'), own: ['ring'] };
start(ownRing, 1);
joined();
const first = slots(ALCHEMY_RING);
toggle(2, true);
assert.deepStrictEqual([word(SECOND_IN) & 0xff, slots(ALCHEMY_RING), slots(SECOND_RING)], [1, Array(9).fill(0xff), first], "player 2's first ring: his own, empty (a formula sits on one ring only); the first boy's kept");
const his = Array(9).fill(0xff); his[0] = first.find((f) => f !== 0xff) ?? 0;
pokeByte(ALCHEMY_RING, his[0]);
toggle(2, false);
assert.deepStrictEqual([word(SECOND_IN) & 0xff, slots(ALCHEMY_RING), slots(SECOND_RING)], [0, first, his], "closed: the first boy's back, the second's kept");
toggle(1, true);
assert.deepStrictEqual(slots(ALCHEMY_RING), first, "player 1's ring is the first boy's");
toggle(1, false);
toggle(2, true);
assert.deepStrictEqual(slots(ALCHEMY_RING), his, "player 2's again: the second boy's as he left it");
toggle(2, false);
// His ring starts empty: the first boy's formulas go onto his, as an alchemist's menu would put them.
const giveHim = () => { toggle(2, true); first.forEach((f, i) => pokeByte(ALCHEMY_RING + i, f)); toggle(2, false); };
assert.deepStrictEqual(castHeal(2, ownRing, giveHim), [2, DOG, true], "with own rings, player 2's Heal: the second boy casts it");
assert.deepStrictEqual([word(SECOND_IN) & 0xff, slots(ALCHEMY_RING)], [0, slots(SECOND_RING)], 'a cast leaves the ring through ring_close: the first boy\'s ring is back');
console.log('  ✓ two players: two boys, each his own alchemy ring');

// The build menu's Start button (play-start start_alchemy.asm): the alchemists' selection, run as a script by the player who
// pressed Start. Player 2's opens with his pad and his ring (God mode: all formulas known); the first formula listed is
// on the first boy's ring, so B refuses it (alchemy_put); two further down go on his. Player 1's answers player 1.
{
    const SCRIPT_BUSY = 0x7e1436;
    boot(ownRing, 1, { pick: { start: 'brian', cheats: false, skipIntro: false, god: true, startAlchemy: true }, cheats: cheatMenu() });
    joined();
    const first = slots(ALCHEMY_RING);
    run(5, 0, MASK.start); run(80);
    assert.deepStrictEqual([word(SCRIPT_BUSY), word(CTX), slots(ALCHEMY_RING)], [1, 4, Array(9).fill(0xff)], "player 2's Start: the selection, steered by player 2, on his own empty ring");
    run(5, MASK.b); run(60);
    run(5, 0, MASK.b); run(60);
    assert.deepStrictEqual(slots(ALCHEMY_RING), Array(9).fill(0xff), "player 1's B does nothing; player 2's on a formula of the first boy's ring is refused");
    for (let k = 0; k < 3; k++) { run(5, 0, DOWN); run(30); run(5, 0, MASK.b); run(60); }
    const his = slots(ALCHEMY_RING);
    assert.ok(his.some((f) => f !== 0xff && !first.includes(f)), `further down, formulas go on his ring (${his})`);
    run(5, 0, MASK.y); run(300);
    assert.deepStrictEqual([word(SCRIPT_BUSY), slots(ALCHEMY_RING), slots(SECOND_RING)], [0, first, his], "closed: the first boy's ring back, the second's kept");
    run(5, MASK.start); run(80);
    assert.deepStrictEqual([word(SCRIPT_BUSY), word(CTX), slots(ALCHEMY_RING)], [1, 2, first], "player 1's Start: steered by player 1, on the first boy's ring");
    run(5, MASK.y); run(300);
    const from = [x(BOY), x(DOG)];
    run(40, RIGHT, LEFT);
    assert.ok(x(BOY) !== from[0] && x(DOG) !== from[1], 'both boys walk again');
    console.log("  ✓ two players: Start opens the alchemists' selection for its presser");
}

// The alchemist's menu (opcode $63) refuses a formula the other boy has on his ring: alchemy_put, run on the interpreter
// on this frame's WRAM with formula X, the second boy's ring in Second.ring.
const put = (formula: number, theirs: number[]) => {
    const bus = busNow(), cpu = new Cpu65816(bus);
    theirs.forEach((f, i) => { bus.wram[SECOND_RING - 0x7e0000 + i] = f; });
    Array(9).fill(0xff).forEach((f, i) => { bus.wram[ALCHEMY_RING - 0x7e0000 + i] = f; });
    bus.wram[0xae5b] = 1;                       // Second.set: the second boy has a ring
    Object.assign(cpu, { a: formula, x: formula, y: 0, s: 0x1ff0, d: 0, db: 0x80, p: 0x04 });
    cpu.call(hookAt(bus, 0x8dbcad));  // alchemy_put
    return [(cpu.p & 1) !== 0, Array.from({ length: 9 }, (_, i) => bus.wram[ALCHEMY_RING - 0x7e0000 + i]).includes(formula)];  // the game fills from the last slot
};
start(ownRing, 1);
joined();
assert.deepStrictEqual(put(0x0a, [0x0a, ...Array(8).fill(0xff)]), [true, false], 'a formula on the other boy\'s ring: refused as with a full ring');
assert.deepStrictEqual(put(0x0a, [0x0c, ...Array(8).fill(0xff)]), [false, true], 'one he does not have: it goes on the ring');
console.log("  ✓ two players: two boys, a formula sits on one boy's ring only");
