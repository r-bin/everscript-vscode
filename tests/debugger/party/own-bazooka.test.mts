// Emulator, Party tab: two boys and the one Bazooka (OWN_WEAPON): the second boy picks it with his shell, shoots with its power, pays
// from the shared shells, and it sits in one hand at a time; every shot compared with the first boy's, which is the game's.
import assert from 'node:assert';
import { BOY, boot, byte, bytes, CTX, DOG, DOWN, joined, MASK, padsOf, picture, place, poke, pokeByte, preset, RIGHT, run, SECOND_RAM, SECOND_WEAPON, start, STARTS, WEAPON, word, x, y } from './harness.mts';
import * as menu from './menus-bench.mts';

const RING_PTR = 0x95, WEAPONS_RING = 0x07a4, AMMO_RING = 0x0c8f, BAZOOKA = 0x1a, SHELLS = 0x2345, LOADED = 0x2349, HIS_SHELL = SECOND_RAM.ammo;
const ITEM = { bone: 0x28, spear: 0x28 + 0x12 - 2, bazooka: 0x40, shell: [0x42, 0x44, 0x46] };
const hold = (player: number, n: number, pad: number) => run(n, ...padsOf(player, pad));
const press = (player: number, pad: number, wait = 40) => { hold(player, 4, pad); run(wait); };
const item = (ring: number) => word(ring + 4 + 2 * word(ring + 2));
const turnTo = (player: number, ring: number, id: number) => {
    for (let i = 0; i < 16 && item(ring) !== id; i++) press(player, RIGHT, 30);
    assert.strictEqual(item(ring), id, `item $${id.toString(16)} on player ${player}'s ring`);
};
/** Player `player` picks the weapon `id`, and in the Bazooka's own ring shell `shell`; returns the item the ammunition ring opened on. */
function pick(player: number, id: number, shell = 0): number {
    press(player, MASK.y);
    for (let i = 0; i < 8 && word(RING_PTR) !== WEAPONS_RING; i++) press(player, DOWN);
    assert.strictEqual(word(RING_PTR), WEAPONS_RING, 'the weapons ring');
    turnTo(player, WEAPONS_RING, id);
    press(player, MASK.b, 30); press(player, MASK.b, 60);
    if (id !== ITEM.bazooka || word(CTX) === 0) { run(40); return 0; }
    assert.strictEqual(word(RING_PTR), AMMO_RING, 'the ammunition ring');
    const at = item(AMMO_RING);
    turnTo(player, AMMO_RING, ITEM.shell[shell]); picture(`own-bazooka-ring-${player}`);
    press(player, MASK.b, 30); press(player, MASK.b, 100);
    return at;
}
const shells = () => bytes(SHELLS, 3);
interface Shot { power: number[]; spent: number[]; anims: number[]; frames: number }
/** Player `player` shoots to the east at 100 %: the powers his shells had, what it took from the bag, the animations he went through. */
function shoot(player: number): Shot {
    const who = player === 1 ? BOY : DOG;
    place(BOY, 232, 300); place(DOG, 232, 260); run(200);
    hold(player, 2, RIGHT); run(20);
    const before = shells(), power = new Set<number>(), anims = new Set<number>();
    let frames = 0;
    hold(player, 3, MASK.b);
    for (let i = 0; i < 90; i++) {
        run(1); anims.add(word(who + 3));
        for (let p = 0x6387; p < 0x64e7; p += 0x2c) if (word(p + 0x10) === who) { power.add(word(p + 0x28)); frames++; }
        if (i === 25) picture(`own-bazooka-shot-${player}`);
    }
    return { power: [...power], spent: shells().map((n, i) => before[i] - n), anims: [...anims], frames };
}

const boys = { ...preset('boys'), own: ['weapon', 'levels'] };
start(boys, 1); joined();
poke(0x22da, 0x3ffe); for (let i = 0; i < 3; i++) pokeByte(SHELLS + i, 20);
const games: Shot[] = [];
for (const shell of [0, 1, 2]) {
    pick(1, ITEM.bazooka, shell);
    assert.deepStrictEqual([word(WEAPON), byte(LOADED)], [BAZOOKA, 2 * shell], 'the first boy has the Bazooka');
    games.push(shoot(1));
}
assert.strictEqual(pick(2, ITEM.bazooka), 0, "player 2 cannot take it out of the first boy's hand");
assert.strictEqual(word(SECOND_WEAPON), 0);
pick(1, ITEM.spear);
for (const shell of [2, 1, 0]) {
    const at = pick(2, ITEM.bazooka, shell);
    if (shell < 2) assert.strictEqual(at, ITEM.shell[shell + 1], 'the ring opens on the shell he had');
    assert.deepStrictEqual([word(SECOND_WEAPON), byte(HIS_SHELL), byte(LOADED), word(WEAPON)], [BAZOOKA, 2 * shell, 4, 0x12], "his shell, the first boy's stays");
    const shot = shoot(2);
    assert.deepStrictEqual(shot, games[shell], `shell ${shell}: his shot is the Boy's`);
}
assert.strictEqual(pick(1, ITEM.bazooka), 0, 'nor player 1 out of his');
assert.strictEqual(word(WEAPON), 0x12);
console.log('  ✓ two boys: the Bazooka in the second hand: shells, power, look as the first');

// Out of shells a shot is a blow with the Bazooka, and held it does not charge: both as with the first boy, in room $41 on a flower.
const saved = { ...STARTS[1] };
Object.assign(STARTS[1], { room: 0x41, x: 300, y: 300 });
boot(boys, 1);
Object.assign(STARTS[1], saved);
joined();
poke(0x22da, 0x3ffe);
const flower = Array.from({ length: 30 }, (_, i) => 0x3de5 + 0x8e * i).find((e) => word(e + 0x2a) > 0 && word(e + 0x2a) < 200)!;
assert.ok(flower, 'a flower');
/** What a flower to the east loses to player `player`'s attack with `n` Thunder Balls left, the button held 60 frames after: [hurt, shells left, the most his stamina shows, the least]. */
const hits = (player: number, n: number): (number | boolean)[] => {
    const [who, other] = player === 1 ? [BOY, DOG] : [DOG, BOY];
    pick(player === 1 ? 2 : 1, ITEM.bone); // out of the other's hand
    pokeByte(SHELLS, 9); pick(player, ITEM.bazooka); pokeByte(SHELLS, n);
    const [atX, atY] = [x(who), y(who)];
    place(other, atX, atY + 40); poke(flower + 0x2a, 5000);
    run(200); hold(player, 2, RIGHT); run(20);
    for (let i = 0; i < 100; i++) { place(flower, atX + (n ? 60 : 22), atY); hold(player, 1, i < 3 ? MASK.b : 0); }
    const hurt = 5000 - word(flower + 0x2a), stamina: number[] = [];
    run(150);
    for (let i = 0; i < 60; i++) { hold(player, 1, MASK.b); if (i > 3) stamina.push(word(who + 0x2e)); }
    run(60);
    return [hurt > 0, byte(SHELLS), Math.max(...stamina) <= 0x400];
};
for (const n of [3, 0]) {
    const first = hits(1, n), second = hits(2, n);
    assert.deepStrictEqual(second, first, `${n} shells: as the first boy`);
    assert.ok(first[0], 'the flower is hit');
}
console.log('  ✓ two boys: his shells hit an enemy; without shells he strikes with the Bazooka');

// Whose menu it is decides, not who steers it: player 1 in the second boy's menu ("You pick", or the AI plays him) gives him the Bazooka
// with his shell, player 2 in the first boy's gives it to the first. The ammunition ring opens on the shell that boy had.
const WAYS = [["player 1, 'You pick'", 1, menu.X, 0, 1], ['player 1, the second boy with the AI', 1, menu.X, 2, 1], ["player 2, 'You pick'", 2, menu.X, 0, 0], ['player 2, his own', 2, menu.Y, 0, 1]] as const;
for (const [name, player, pad, away, his] of WAYS) {
    menu.boot(menu.setupOf('boys', 'steer'), away);
    poke(0x22da, 0x3ffe); for (let i = 0; i < 3; i++) pokeByte(SHELLS + i, 20);
    pokeByte(LOADED, 4); pokeByte(HIS_SHELL, 2);
    const held = () => [word(WEAPON), word(SECOND_WEAPON), byte(LOADED), byte(HIS_SHELL)], before = held();
    menu.press(player, pad, 80); menu.turnTo(player, WEAPONS_RING);
    menu.turn(player, ITEM.bazooka); menu.press(player, MASK.b, 30); menu.press(player, MASK.b, 60);
    assert.strictEqual(menu.ring(), AMMO_RING, `${name}: the ammunition ring`);
    assert.strictEqual(item(AMMO_RING), ITEM.shell[his ? 1 : 2], `${name}: on the shell the menu's boy had`);
    menu.turn(player, ITEM.shell[0]); picture(`own-bazooka-menu-${player}-${pad}-${away}`);
    menu.press(player, MASK.b, 30); menu.press(player, MASK.b, 100);
    for (let i = 0; i < 4 && menu.ring(); i++) menu.press(player, menu.Y, 80);
    before[his] = BAZOOKA; before[2 + his] = 0;
    assert.deepStrictEqual(held(), before, `${name}: the menu's boy holds it with that shell, the other boy's weapon and shell stay`);
}
console.log("  ✓ two boys: the Bazooka goes to the boy whose menu it is, whoever steers it");
