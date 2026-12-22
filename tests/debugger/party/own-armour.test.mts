// Emulator, Party tab: two boys, each wears his own armour, played in the armour ring by either pad.
import assert from 'node:assert';
import { BOY, built, busNow, Cpu65816, CTX, DOG, DOWN, joined, MASK, padsOf, picture, place, poke, pokeByte, preset, RIGHT, run, SECOND_RAM, SnesBus, start, word } from './harness.mts';

const ARMOR = 0x7e231d, WORN = 0x7e0ac0, HIS = 0x7e0000 + SECOND_RAM.worn, COLLAR = 0x7e0abe, RING_PTR = 0x7e0095;
const BOY_DEFENCE = 0x7e0a41, DOG_DEFENCE = 0x7e0a8b;
// The pieces by their number in the inventory: body 0-11, helmets 12-23, arm guards 24-35, collars 36-. Ring items $A0 on.
const SHELL_ARMOR = 1, DINO_SKIN = 2, SHELL_HAT = 13, MAMMOTH_GUARD = 25, COLLAR_1 = 36;
const BODY_RING = 0x0bff, HELMET_RING = 0x0c23, GUARD_RING = 0x0c47, OPTIONS_RING = 0x0810, EQUIP = 0x20;

start({ ...preset('boys'), own: ['armour'] }, 1);
joined();
place(BOY, 232, 300); place(DOG, 272, 300); run(60);
const rom = new SnesBus(built), rd = (a: number) => rom.read(a) | rom.read(a + 1) << 8;
const record = (piece: number) => rd(0xc43896 + 2 * piece), defence = (...pieces: number[]) => pieces.reduce((sum, p) => sum + rd(0xc40000 + record(p)), 0);
const worn = () => [0, 2, 4].map((i) => [WORN, HIS].map((at) => word(at + i)));
const defences = () => [word(BOY_DEFENCE), word(DOG_DEFENCE)];
const [boyBare, dogBare] = defences();
for (const [piece, n] of [[SHELL_ARMOR, 2], [DINO_SKIN, 1], [SHELL_HAT, 1], [MAMMOTH_GUARD, 1], [COLLAR_1, 1]]) pokeByte(ARMOR + piece, n);

const ringItem = () => { const p = 0x7e0000 + word(RING_PTR); return word(p + 4 + 2 * word(p + 2)); };
/** Player `player` opens his armour ring (Y, the options ring's Equip), goes down to `ring`, turns to `piece` and presses B twice; leaves the ring open. */
const choose = (player: number, ring: number, piece: number, name?: string) => {
    const tap = (b: number) => { run(4, ...padsOf(player, b)); run(40); };
    if (!word(CTX)) {
        tap(MASK.y); run(40);
        for (let i = 0; i < 4 && word(RING_PTR) !== OPTIONS_RING; i++) tap(DOWN);
        for (let i = 0; i < 10 && ringItem() !== EQUIP; i++) tap(RIGHT);
        tap(MASK.b); run(40);
    }
    for (let i = 0; i < 6 && word(RING_PTR) !== ring; i++) tap(DOWN);
    for (let i = 0; i < 6 && ringItem() !== 0xa0 + 2 * piece; i++) tap(RIGHT);
    assert.deepStrictEqual([word(CTX), word(RING_PTR), ringItem()], [2 * player, ring, 0xa0 + 2 * piece], 'the ring stands on the piece');
    tap(MASK.b); tap(MASK.b);
    if (name) picture(name);
};
const close = (player: number) => { for (let i = 0; i < 4 && word(CTX); i++) { run(5, ...padsOf(player, MASK.y)); run(80); } assert.strictEqual(word(CTX), 0, 'the ring is closed'); };
const [shell, dino, hat, guard] = [SHELL_ARMOR, DINO_SKIN, SHELL_HAT, MAMMOTH_GUARD].map(record);

choose(2, BODY_RING, DINO_SKIN); close(2);
assert.deepStrictEqual([worn(), defences()], [[[0, dino], [0, 0], [0, 0]], [boyBare, dogBare + defence(DINO_SKIN)]], "player 2's boy wears the Dino Skin: his defence, not the first boy's");
choose(1, BODY_RING, DINO_SKIN); close(1);
assert.deepStrictEqual([worn()[0], defences()], [[0, dino], [boyBare, dogBare + defence(DINO_SKIN)]], 'the only one: refused to the first boy');
choose(1, BODY_RING, SHELL_ARMOR); close(1);
choose(1, HELMET_RING, SHELL_HAT); close(1);
choose(2, BODY_RING, SHELL_ARMOR); close(2);
choose(2, GUARD_RING, MAMMOTH_GUARD, 'own-armour'); close(2);
assert.deepStrictEqual([worn(), defences()], [[[shell, shell], [hat, 0], [0, guard]], [boyBare + defence(SHELL_ARMOR, SHELL_HAT), dogBare + defence(SHELL_ARMOR, MAMMOTH_GUARD)]],
    'two Shell Armors: both wear one; the hat is one boy\'s, the guard the other\'s');
// A shop buying a Shell Armor (shop_sell_armour, on the interpreter with this frame's WRAM; the armour ring's cursor on the piece): it
// leaves one for each boy who wears it.
const sells = (owned: number) => {
    const bus = busNow(), at = (a: number) => a - 0x7e0000, cpu = new Cpu65816(bus);
    const set = (a: number, w: number) => { bus.wram[at(a)] = w & 0xff; bus.wram[at(a) + 1] = w >> 8; };
    set(RING_PTR, BODY_RING);
    set(0x7e0000 + BODY_RING + 2, 0); set(0x7e0000 + BODY_RING + 4, 0xa0 + 2 * SHELL_ARMOR);
    set(0x7e0bf5, 50);
    bus.wram[at(ARMOR) + SHELL_ARMOR] = owned;
    Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x8e, p: 0x04, pb: 0x8e, pc: 0x8fd4 }); // past the wait for the button
    for (let i = 0; i < 1000; i++) {
        if (cpu.pb === 0x8e && cpu.pc === 0x9022) return true;     // the price goes into the purse
        if (cpu.pb === 0x8e && cpu.pc === 0x9018) return false;    // the game's refusal
        cpu.step();
    }
    throw new Error('neither sold nor refused');
};
assert.deepStrictEqual([sells(1), sells(2), sells(3)], [false, false, true], 'two owned and both worn: not sold; the third is');
// The collar is the Dog's: it counts for the second boy only while he wears nothing of his own.
poke(COLLAR, record(COLLAR_1));
choose(2, GUARD_RING, MAMMOTH_GUARD); close(2);
assert.strictEqual(defences()[1], dogBare + defence(SHELL_ARMOR), 'the guard off; no collar beside his armour');
choose(2, BODY_RING, SHELL_ARMOR); close(2);
assert.deepStrictEqual([worn()[0], defences()[1]], [[shell, 0], dogBare + defence(COLLAR_1)], 'nothing of his own on: the collar counts');
console.log('  ✓ two boys: each wears his own armour; one piece fits one boy');
