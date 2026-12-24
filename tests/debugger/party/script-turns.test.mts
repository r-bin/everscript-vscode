// Emulator, Party tab: a script's turn with two players. It reads its own player's pad and stands in its own player's step-on area,
// whether it reads the area word as a variable or waits until the area is left; a script nobody started changes neither, and after
// the turn both pads count again. The game's own scheduler on the interpreter, on a played frame's WRAM.
import assert from 'node:assert';
import { busNow, Cpu65816, hookAt, preset, start, TWO_PLAYERS_RAM, withRuleSet } from './harness.mts';

const SCHEDULER = 0x8ccffd, BUSY = 0x1436, SLOTS = 0x28fc, RUN_LIST = 0x2f28, AREA = 0x2429, PAD_HELD = 0x0ec6, PAD_UNUSED = 0x0104;
const SCRIPT = 0xfd00, SEEN = 0xfd40, PADS = TWO_PLAYERS_RAM.state, LATCH = TWO_PLAYERS_RAM.latch;
const ONE = 0x0100, TWO = 0x0200, BOYS_AREA = 0x0012, DOGS_AREA = 0x0034;
const variable = (a: number): number[] => [a - 0x2258 & 0xff, a - 0x2258 >> 8];

for (const [name, setup] of [['Boy and Dog', withRuleSet(preset('coop'), 'vanilla')], ['two boys', preset('boys')]] as const) {
    start(setup, 1);
    const bus = busNow(), ram = bus.wram;
    const word = (a: number): number => ram[a] | ram[a + 1] << 8, set = (a: number, v: number): void => { ram[a] = v & 0xff; ram[a + 1] = v >> 8; };
    assert.strictEqual(word(TWO_PLAYERS_RAM.p2), 0x4f37, 'player 2 is in');
    /** The pads the turn of the only script saw; `player` 0, 2 (player 1) or 4 (player 2) started it. */
    const turn = (player: number): number => {
        for (const [i, v] of [ONE, ONE, TWO, TWO].entries()) set(PADS + 2 * i, v);
        for (const a of [PAD_HELD, PAD_UNUSED]) set(a, ONE | TWO);
        set(TWO_PLAYERS_RAM.ctx, 0); set(TWO_PLAYERS_RAM.slots, player); set(TWO_PLAYERS_RAM.slots + 2, 0);
        set(RUN_LIST, SLOTS); set(RUN_LIST + 2, 0); set(BUSY, 0);
        let pads = -1;
        const cpu = new Cpu65816(bus), leave = hookAt(bus, 0x8cd01b);
        Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        const step = cpu.step.bind(cpu);
        cpu.step = () => { if (cpu.pc === (leave & 0xffff) && cpu.pb === leave >> 16) pads = word(PAD_HELD); return step(); };
        cpu.call(SCHEDULER);
        assert.deepStrictEqual([word(TWO_PLAYERS_RAM.ctx), word(PAD_HELD), word(PAD_UNUSED)], [0, ONE | TWO, ONE | TWO], 'after the turn both pads count');
        assert.strictEqual(word(AREA), BOYS_AREA, "and the area word is the leader's, as step_on leaves it");
        return pads;
    };
    const begin = (code: number[]): void => { ram.set(code, SCRIPT); ram.set([SCRIPT & 0xff, SCRIPT >> 8, 0x7e, 0x02, 0x00], SLOTS); set(LATCH, BOYS_AREA); set(LATCH + 2, DOGS_AREA); set(AREA, BOYS_AREA); };
    for (const [player, pads, area] of [[0, ONE | TWO, BOYS_AREA], [2, ONE, BOYS_AREA], [4, TWO, DOGS_AREA]]) {
        begin([0x18, ...variable(SEEN), 0x88, ...variable(AREA), 0x3a]);        // SEEN = the area word; next frame
        assert.strictEqual(turn(player), pads, `${name}, player word ${player}: its pads`);
        assert.strictEqual(word(SEEN) & 0xff, area, `${name}, player word ${player}: the area a script reads`);
    }
    console.log(`  ✓ ${name}: a script's turn has its own player's pad and area`);
}
