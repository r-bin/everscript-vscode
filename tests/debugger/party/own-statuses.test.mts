// Emulator, Party tab: two boys, a formula that works on as a status of whoever it hit (Regrowth, Slow Burn) goes by the level of the
// boy who cast it, also when the other boy renews it (OWN_FORMULA_LEVELS).
import assert from 'node:assert';
import { ALCHEMY_RING, BOY, busNow, castHeal, Cpu65816, DOG, poke, pokeByte, preset, run, SECOND_BAG, SECOND_RAM, SECOND_RING, word } from './harness.mts';

const REGROWTH = 2 * 27, SLOW_BURN = 2 * 30, STATUS_REGROWTH = 0x40, STATUS_SLOW_BURN = 0x70, LEVELS = 0x2f98, HIS_LEVELS = SECOND_RAM.formulas + 70;
const setup = { ...preset('boys'), own: ['formulaLevels', 'ring'] };
/** The four status slots of a character, 6 bytes each: id (bit 15: the newest), frames on, the status's own counter. */
const statusOf = (who: number, id: number) => [0x46, 0x4c, 0x52, 0x58].map((o) => who + o).find((at) => (word(at) & 0x7fff) === id);
/** Player `player` casts Regrowth on the Boy, the first boy's at level `first`, the second's at `second`. */
const cast = (player: number, first: number, second: number): void => {
    castHeal(player, setup, () => {
        for (const ring of [ALCHEMY_RING, SECOND_RING]) for (let i = 0; i < 9; i++) pokeByte(ring + i, 0xff);
        pokeByte((player === 1 ? ALCHEMY_RING : SECOND_RING) + 8, REGROWTH);
        for (let i = 0; i < 22; i++) { pokeByte(0x22ff + i, 20); pokeByte(SECOND_BAG + i, 20); }
        poke(LEVELS + REGROWTH, first); poke(HIS_LEVELS + REGROWTH, second);
    });
    for (let i = 0; i < 300 && statusOf(BOY, STATUS_REGROWTH) === undefined; i++) run(1);
    assert.ok(statusOf(BOY, STATUS_REGROWTH) !== undefined, `player ${player}'s Regrowth is on the Boy`);
};
/** The most the count to the next point healed shows after a frame: 60 less 6 a level, less the frame's own. */
const pace = (): number => {
    const at = statusOf(BOY, STATUS_REGROWTH)! + 4;
    let most = 0;
    for (let i = 0; i < 130; i++) { run(1); most = Math.max(most, word(at)); }
    return most;
};
poke(BOY + 0x2a, 1);
for (const [player, first, second, want] of [[1, 2, 7, 47], [2, 2, 7, 17], [2, 7, 0, 59]]) {
    cast(player, first, second);
    poke(BOY + 0x2a, 1);
    assert.strictEqual(pace(), want, `player ${player}'s Regrowth, levels ${first} and ${second}`);
}
console.log("  ✓ two boys: Regrowth heals at its caster's level");

// Put on by one and renewed by the other, and Slow Burn on an enemy: the game's routines on the interpreter, on this frame's WRAM.
const SLOT = 0x3364, ENEMY = 0x3de5 + 5 * 0x8e;
const bus = busNow(), ram = bus.wram, w = (a: number) => ram[a] | ram[a + 1] << 8, set = (a: number, v: number) => { ram[a] = v & 0xff; ram[a + 1] = v >> 8; };
const call = (at: number, regs: object): InstanceType<typeof Cpu65816> => { const cpu = new Cpu65816(bus); Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 }, regs); cpu.call(at); return cpu; };
const hook = (site: number) => { assert.strictEqual(bus.read(site), 0x22); return bus.read(site + 1) | bus.read(site + 2) << 8 | bus.read(site + 3) << 16; };
const put = (caster: number, status: number, who: number) => { set(0x6c, SLOT); set(SLOT + 0x28, caster); call(hook(0x91ad0a), { x: status, y: who }); };
/** The level the status's tick gets: Regrowth's finds its character on the stack, under the hook's return address (`call` pushes it) and the tick's, Slow Burn's in Y and doubles. */
const level = (formula: number, who: number) => {
    if (formula === SLOW_BURN) { const cpu = call(hook(0x91b3b1), { x: formula, y: who }); assert.strictEqual(cpu.y, who, 'Y stays'); return cpu.a / 2; }
    set(0x1ff0 + 1, 0); set(0x1ff0 + 3, who);
    return call(hook(0x91b193), { x: formula }).a;
};
for (const [formula, status, who] of [[REGROWTH, STATUS_REGROWTH, BOY], [REGROWTH, STATUS_REGROWTH, DOG], [SLOW_BURN, STATUS_SLOW_BURN, ENEMY]]) {
    set(LEVELS + formula, 3); set(HIS_LEVELS + formula, 8);
    for (const o of [0x46, 0x4c, 0x52, 0x58]) set(who + o, 0xffff);
    for (const [caster, want] of [[BOY, 3], [DOG, 8], [BOY, 3]]) {
        put(caster, status, who);
        assert.strictEqual([0x46, 0x4c, 0x52, 0x58].filter((o) => (w(who + o) & 0x7fff) === status).length, 1, 'one status, renewed');
        assert.strictEqual(level(formula, who), want, 'at the level of who cast it last');
        put(DOG, 0x60, who);
        assert.strictEqual(level(formula, who), want, 'another status leaves it');
    }
}
console.log("  ✓ two boys: a status renewed by the other boy goes by his level; Slow Burn too");
