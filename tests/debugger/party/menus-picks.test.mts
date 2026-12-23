// Emulator, Party tab: two boys, what the other player picks in a boy's menu ("You pick", or the AI plays him): armour goes on the menu's
// boy, a Call Bead is his and he calls.
import assert from 'node:assert';
import { BOY, busNow, byte, DOG, DOWN, MASK, picture, poke, pokeByte, run, SECOND_RAM, STARTS, word } from './harness.mts';
import { boot, FIRST_ITEMS, HIS_ITEMS, ITEMS, items, OPTIONS, press, ring, setupOf, turn, turnTo, X, Y } from './menus-bench.mts';

/** Who steers whose menu: player, pad, the player whose character is the AI's, the menu's boy (0 the first, 1 the second). */
const WAYS = [["player 1, 'You pick'", 1, X, 0, 1], ['player 1, the second boy with the AI', 1, X, 2, 1], ["player 2, 'You pick'", 2, X, 0, 0]] as const;
const closed = (player: number): void => { for (let i = 0; i < 4 && ring(); i++) press(player, Y, 80); assert.strictEqual(ring(), 0, 'closed'); };

// ── Armour ──
const ARMOR = 0x231d, WORN = 0x0ac0, HIS_WORN = SECOND_RAM.worn, DEFENCES = [0x0a41, 0x0a8b], EQUIP = 0x20;
const BODY_RING = 0x0bff, HELMET_RING = 0x0c23, SHELL_ARMOR = 1, SHELL_HAT = 13;
for (const [name, player, pad, away, his] of WAYS) {
    boot(setupOf('boys', 'steer'), away);
    const rom = busNow(), long = (a: number): number => rom.read(a) | rom.read(a + 1) << 8;
    const record = (piece: number): number => long(0xc43896 + 2 * piece), defence = (piece: number): number => long(0xc40000 + record(piece));
    const worn = () => [WORN, HIS_WORN].map((at) => [0, 2, 4].map((i) => word(at + i))), defences = () => DEFENCES.map(word);
    const [wornBare, bare] = [worn(), defences()];
    for (const piece of [SHELL_ARMOR, SHELL_HAT]) pokeByte(ARMOR + piece, 1);
    press(player, pad, 80); turnTo(player, OPTIONS); turn(player, EQUIP); press(player, MASK.b, 80);
    for (const [to, piece] of [[BODY_RING, SHELL_ARMOR], [HELMET_RING, SHELL_HAT]]) {
        for (let i = 0; i < 6 && ring() !== to; i++) press(player, DOWN, 40);
        turn(player, 0xa0 + 2 * piece); press(player, MASK.b, 40); press(player, MASK.b, 40);
    }
    picture(`menus-armour-${player}-${away}`);
    closed(player);
    wornBare[his][0] = record(SHELL_ARMOR); wornBare[his][1] = record(SHELL_HAT);
    bare[his] += defence(SHELL_ARMOR) + defence(SHELL_HAT);
    assert.deepStrictEqual([worn(), defences()], [wornBare, bare], `${name}: the menu's boy wears both pieces, his defence alone rises`);
}
console.log("  ✓ two boys: armour picked by the other player goes on the menu's boy");

// ── Call Beads ──
const CALL_BEADS = 7, CALL_BEAD_ITEM = 0x9c, CALLERS = 0x0cd9, SPELLS = 0x0cb5, FIRST_CALLER = 0xf0, ATTACK = 0xfa, HEALING = 0xfe;
const EFFECTS = 0x3364, EFFECT_SIZE = 0x40, EFFECT_ENTITY = 0x14, EFFECT_CASTER = 0x28;
const ENEMIES = Array.from({ length: 16 }, (_, i) => 0x3de5 + 0x8e * i);
/** `player` opens a menu by `pad` and calls `spell` on its first target: the callers in the effect slots, the beads each boy has left of nine. */
function call(name: string, player: number, pad: number, spell: number): [number[], number[]] {
    for (const bag of [FIRST_ITEMS, HIS_ITEMS]) for (let i = 0; i < 8; i++) pokeByte(bag + i, i === CALL_BEADS ? 9 : 0);
    press(player, pad, 80); turnTo(player, ITEMS);
    assert.deepStrictEqual(items(), [CALL_BEAD_ITEM], name);
    press(player, MASK.b, 60); assert.strictEqual(ring(), CALLERS, `${name}: the ring of who is called`);
    turn(player, FIRST_CALLER); press(player, MASK.b, 60); assert.strictEqual(ring(), SPELLS, `${name}: the ring of what they do`);
    turn(player, spell); press(player, MASK.b, 30); picture(`menus-bead-${spell}-${player}-${pad}`); press(player, MASK.b, 0);
    const casters = new Set<number>();
    for (let i = 0; i < 500; i++) { run(1); for (let s = 0; s < 8; s++) if (word(EFFECTS + EFFECT_SIZE * s + EFFECT_ENTITY)) casters.add(word(EFFECTS + EFFECT_SIZE * s + EFFECT_CASTER)); }
    return [[...casters], [byte(FIRST_ITEMS + CALL_BEADS), byte(HIS_ITEMS + CALL_BEADS)]];
}
for (const [name, player, pad, away, his] of [...WAYS, ['player 1, his own', 1, Y, 0, 0], ['player 2, his own', 2, Y, 0, 1]] as const) {
    const caster = his ? DOG : BOY, left = his ? [9, 8] : [8, 9];
    boot(setupOf('boys', 'steer'), away);
    for (const e of [BOY, DOG]) poke(e + 0x2a, 10);
    assert.deepStrictEqual([call(name, player, pad, HEALING), [BOY, DOG].map((e) => word(e + 0x2a) > 10)], [[[caster], left], [false, true]], `${name}: the menu's boy calls and pays the bead; its cursor starts on the partner's place, as in the unchanged game`);
    // Room $41 has enemies.
    const saved = { ...STARTS[1] };
    Object.assign(STARTS[1], { room: 0x41, x: 300, y: 300 });
    boot(setupOf('boys', 'steer'), away);
    Object.assign(STARTS[1], saved);
    run(300);
    const hp = () => ENEMIES.reduce((sum, e) => sum + word(e + 0x2a), 0), was = hp();
    assert.deepStrictEqual(call(name, player, pad, ATTACK), [[caster], left], `${name}: an attack too`);
    assert.ok(hp() < was, `${name}: it hits`);
}
console.log("  ✓ two boys: a Call Bead is the menu's boy's, and he calls, whoever picks");
