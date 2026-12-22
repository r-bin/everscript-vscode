// Emulator, Party tab: two boys, each his own weapon: the weapons ring by either pad, only the bone in both hands, the power of a strike.
import assert from 'node:assert';
import { BOY, built, busNow, byte, Cpu65816, CTX, DOG, DOWN, joined, MASK, padsOf, picture, place, poke, preset, RIGHT, run, SnesBus, start, WEAPON, word } from './harness.mts';

// Each boy's own weapon (OWN_WEAPON, Second.weapon at $7E:AE7F): the weapons ring, steered by each pad. The second boy holds the
// bone until his player chooses; neither takes the other's weapon, only the bone may be in both hands.
const SECOND_WEAPON = 0x7eae7f, RING_PTR = 0x7e0095, WEAPONS_RING = 0x07a4;
const ownWeapon = { ...preset('boys'), own: ['weapon'] };
const recordAnims = (w: number) => {
    const bus = new SnesBus(built), rd = (a: number) => bus.read(a) | bus.read(a + 1) << 8, at = 0xc40000 + rd(0xc43874 + w);
    return [...Array.from({ length: 7 }, (_, i) => rd(at + 8 + 2 * i)), rd(at + 0x18), rd(at + 0x16)];
};
const looks = () => [...Array.from({ length: 8 }, (_, i) => word(0x0a70 + 0x32 + 2 * i)), word(0x0a70 + 0x48)];
const isOpen = () => word(CTX) !== 0;  // a player steers an open ring (ring_open), nobody once it closes
/** Turns the open weapons ring until weapon `w` is under the cursor. */
const turnTo = (player: number, w: number) => {
    for (let i = 0; i < 16 && word(WEAPONS_RING + 4 + 2 * word(WEAPONS_RING + 2)) !== 0x28 + w - 2; i++) { run(4, ...padsOf(player, RIGHT)); run(30); }
};
/** Player `player` opens the Boy's ring, goes to the weapons ring, turns to weapon `w` and confirms it (B twice). The ring is left as it is. */
const choose = (player: number, w: number): number => {
    const pad = (b: number) => padsOf(player, b);
    run(5, ...pad(MASK.y)); run(40);
    assert.strictEqual(word(CTX), 2 * player, `player ${player}'s ring is open`);
    for (let i = 0; i < 8 && word(RING_PTR) !== WEAPONS_RING; i++) { run(4, ...pad(DOWN)); run(40); }
    assert.strictEqual(word(RING_PTR), WEAPONS_RING, 'the weapons ring');
    const held = byte(WEAPONS_RING + 4 + 2 * word(WEAPONS_RING + 2));
    turnTo(player, w);
    run(4, ...pad(MASK.b)); run(30); run(4, ...pad(MASK.b)); run(60);
    return held;
};
const close = (player: number) => { if (isOpen()) { run(5, ...padsOf(player, MASK.y)); run(80); } assert.ok(!isOpen(), 'the ring is closed'); };
start(ownWeapon, 1);
joined();
place(BOY, 232, 300); place(DOG, 272, 300); run(60);    // both in the middle of the view
poke(0x22da, 0x3ffe);                   // every weapon found
poke(0x2441, 8); run(40);               // the first boy takes the Neutron Blade
assert.deepStrictEqual([word(WEAPON), word(SECOND_WEAPON), looks()], [8, 0, recordAnims(2)], 'the second boy holds the bone until his player chooses');
assert.strictEqual(choose(2, 8), 0x28, "player 2's weapons ring starts on his bone");
picture('weapons-ring-of-player-2');
assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON)], [false, 0, 8], "the first boy's Neutron Blade: the ring closes, each keeps his weapon, as with the weapon in hand");
choose(2, 6);
assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON)], [false, 6, 8], 'the Crusader Sword is his; the ring closes, the first boy keeps his');
run(20);
assert.deepStrictEqual(looks(), recordAnims(6), "he swings the Crusader Sword's animations");
// His strikes hit with it: scale_damage_by_stamina (hooked at $8F:C03E, weapon_power) run on the interpreter on this frame's WRAM,
// a full charge (+$2E = $400: the power as it is). The Dog's attack plus the sword's, a quarter more (school 0), as the Boy's.
const power = (who: number) => {
    const bus = busNow(), cpu = new Cpu65816(bus);
    bus.wram[who + 0x2e] = 0x00; bus.wram[who + 0x2f] = 0x04;
    assert.strictEqual(bus.read(0x8fc03e), 0x22, 'scale_damage_by_stamina is hooked');
    Object.assign(cpu, { a: 0, x: who, y: 0x1234, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
    cpu.call(0x8fc02b);
    return [cpu.a, cpu.y];
};
const swordAttack = (w: number) => {
    const bus = new SnesBus(built), rd = (a: number) => bus.read(a) | bus.read(a + 1) << 8, attack = rd(0xc40000 + rd(0xc43874 + w));
    return rd(0xc459dc + w) === 0 ? attack + (attack >> 2) : attack;
};
assert.deepStrictEqual(power(DOG), [word(0x0a70 + 0x19) + swordAttack(6), 0x1234], "the second boy's strike: the Dog's attack plus the Crusader Sword's power");
assert.deepStrictEqual(power(BOY), [word(0x0a26 + 0x19), 0x1234], "the first boy's: his own attack, which holds his Neutron Blade");
assert.strictEqual(choose(1, 6), 0x28 + 6, "player 1's weapons ring starts on the first boy's Neutron Blade");
picture('weapons-ring-of-player-1');
assert.deepStrictEqual([isOpen(), word(WEAPON), word(SECOND_WEAPON)], [false, 8, 6], "the second boy's Crusader Sword: the ring closes, nothing changes");
close(1);
choose(1, 2); run(60);
assert.deepStrictEqual([isOpen(), word(WEAPON)], [false, 2], 'the bone is free for the first boy');
choose(2, 2); run(20);
assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON), looks()], [false, 2, 2, recordAnims(2)], 'and both may hold it');
console.log('  ✓ two players: two boys, each his own weapon (only the bone in both hands)');
