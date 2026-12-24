// Emulator, Party tab: two boys save, switch off, load and lose, all played: Horace's save, the title screen, a real game over; and
// the same battery RAM in the vanilla game and back.
import assert from 'node:assert';
import { acting, ALCHEMY_RING, battery, boot, BOY, bytes, DOG, DOWN, joined, MASK, padsOf, picture, place, poke, pokeByte, powerOn, preset, ROOM, romOf, run, SECOND_RAM, SnesBus, STARTS, UP, vanilla, word, byte } from './harness.mts';

const HORACES_CAVE = 0x2e, OUTSIDE = 0x4f, TITLE = 0x61, SCRIPT_BUSY = 0x7e1436, STORY = 0x7e2258, BOY_DEFENCE = 0x7e0a41, DOG_DEFENCE = 0x7e0a8b, RAM = 0x7e0000;
const TWO_BOYS = { ...preset('boys'), own: ['ring', 'formulaLevels', 'ingredients', 'consumables', 'weapon', 'levels', 'armour', 'money'] };
/** What a boy owns: its bytes, the first boy's place in the game, the second boy's copy. */
const THINGS: Record<string, [size: number, first: number, second: number]> = {
    ring: [9, ALCHEMY_RING, RAM + SECOND_RAM.ring],
    ingredients: [22, 0x7e22ff, RAM + SECOND_RAM.bag],
    consumables: [8, 0x7e2315, RAM + SECOND_RAM.bag + 22],
    formulas: [140, 0x7e2f52, RAM + SECOND_RAM.formulas],
    levels: [26, 0x7e0add, RAM + SECOND_RAM.levels],
    worn: [6, 0x7e0ac0, RAM + SECOND_RAM.worn],
    money: [12, 0x7e0ac6, RAM + SECOND_RAM.money],
};
const owns = (boy: number) => Object.fromEntries(Object.entries(THINGS).map(([name, [size, ...at]]) => [name, bytes(at[boy - 1], size)]));
const ENEMIES = 0x3de5, HP = 0x2a, SECOND_SAVE = 0x1800; // the second boy's blocks, $200 a slot, in the battery RAM
const NOTHING = { ring: Array(9).fill(0xff), ingredients: Array(22).fill(0), consumables: Array(8).fill(0), formulas: Array(140).fill(0),
    levels: Array.from({ length: 26 }, (_, i) => i % 2), worn: Array(6).fill(0), money: Array(12).fill(0) };

// ── What the players press ──
const press = (player: number, pad: number, wait = 100) => { run(5, ...padsOf(player || 1, pad)); run(wait); };
let onScreen = battery(); // the battery RAM while the save screen is still up
/** Horace offers the selection, his shop, then a save: `player` says no, no, yes, takes the slot `down` below the cursor, and leaves. */
const save = (player: number, down = 0, shot = '') => { // player 0: the one player of the vanilla game
    const horace = Array.from({ length: 24 }, (_, i) => 0x3de5 + 0xae * i).find((e) => e !== BOY && e !== DOG && word(e + 0x1a) > 100 && word(e + 0x1a) < 200 && word(e + 0x1c) < 170 && word(e + 0x1c) > 0)!;
    place(player < 2 ? DOG : BOY, 190, 190); place(player < 2 ? BOY : DOG, 136, 146); place(horace, 136, 120);
    run(20); run(10, ...padsOf(player || 1, UP)); run(3);
    place(horace, 136, 120); press(player, MASK.b);
    assert.deepStrictEqual([word(SCRIPT_BUSY), player && acting()], [1, 2 * player], `player ${player} talks to Horace`);
    for (const key of [MASK.b, MASK.b, MASK.y, MASK.y, MASK.b]) press(player, key);
    for (let i = 0; i < down; i++) press(player, DOWN, 30);
    const before = battery();
    press(player, MASK.b);
    if (!battery().some((v, i) => v !== before[i])) press(player, MASK.b); // a used slot: over it? Yes
    assert.ok(battery().some((v, i) => v !== before[i]), `player ${player} saves`);
    onScreen = battery();
    if (shot) picture(shot);
    for (let i = 0; i < 8 && word(SCRIPT_BUSY); i++) press(player, MASK.y);
    run(120);
    assert.strictEqual(word(SCRIPT_BUSY), 0, 'the talk is over');
};
/** From the logo to the menu (its cursor is on the slot written last), `up` lines up (below 0: down). */
const menu = (up: number, shot = '') => {
    for (let i = 0; i < 9; i++) press(1, i % 2 ? MASK.b : MASK.start);
    for (let i = 0; i < Math.abs(up); i++) press(1, up > 0 ? UP : DOWN, 30);
    if (shot) picture(shot);
};
/** ... and that save loaded: B on it, and yes. */
const load = (up = 0, shot = '') => {
    menu(up, shot); press(1, MASK.b); press(1, MASK.b, 300);
    assert.strictEqual(word(ROOM), HORACES_CAVE, "the save loads: Horace's cave");
};

// ── The two boys' things, all different ──
const fill = (boy: number, seed: number) => { for (const [size, ...at] of Object.values(THINGS)) for (let i = 0; i < size; i++) pokeByte(at[boy - 1] + i, (seed + 7 * i) % 9 + 1); };
const saved = { ...STARTS[1] };
Object.assign(STARTS[1], { room: HORACES_CAVE, x: 20, y: 20 });
boot(TWO_BOYS, 1);
Object.assign(STARTS[1], saved);
run(200);
joined();
pokeByte(STORY + 7, byte(STORY + 7) | 0x20); // the Boy found the Dog, and
pokeByte(STORY + 3, byte(STORY + 3) | 0x20); // knows Revive: Horace talks at once
assert.deepStrictEqual(owns(2), NOTHING, 'a new game: the second boy owns nothing');
fill(1, 1); fill(2, 5);
for (const [ring, formulas] of [[THINGS.ring[1], [12, 30]], [THINGS.ring[2], [36, 58]]] as const) for (let i = 0; i < 9; i++) pokeByte(ring + i, formulas[i] ?? 0xff);
// Real pieces of armour, by their number in the inventory: body, helmet, arm guard.
const rom = new SnesBus(vanilla), read = (at: number) => rom.read(at) | rom.read(at + 1) << 8;
const piece = (n: number) => read(0xc43896 + 2 * n), armour = (pieces: number[]) => pieces.reduce((sum, n) => sum + read(0xc40000 + piece(n)), 0);
const BODY_1 = [1, 13, 25], BODY_2 = [2, 12, 24];
BODY_1.forEach((n, i) => poke(THINGS.worn[1] + 2 * i, piece(n))); BODY_2.forEach((n, i) => poke(THINGS.worn[2] + 2 * i, piece(n)));
const defences = () => [word(BOY_DEFENCE), word(DOG_DEFENCE)], bare = defences(), dressed = [bare[0] + armour(BODY_1), bare[1] + armour(BODY_2)];
const both = () => [owns(1), owns(2)];

const early = both();
save(2, 0, 'own-save-player2');
assert.deepStrictEqual(both(), early, 'player 2 saves in the first slot: each boy still has his own');
pokeByte(THINGS.money[1], 99); pokeByte(THINGS.money[2], 77);
const late = both();
save(1, 1, 'own-save-player1');
assert.deepStrictEqual(both(), late, 'player 1 saves in the second slot: the same');
const sram = battery(), cartridge = romOf(TWO_BOYS);

powerOn(cartridge, sram); load(0, 'own-save-title');
assert.deepStrictEqual([both(), defences()], [late, dressed], 'switched off and on, the second slot: each boy has his own, and is dressed in it');
joined();
powerOn(cartridge, onScreen); load();
assert.deepStrictEqual(both(), late, 'switched off while the save screen was still up: the same');
powerOn(cartridge, sram); load(1);
assert.deepStrictEqual(both(), early, 'the first slot has what they had then');
console.log('  ✓ two boys: both save, switch off and load: each has his own back');

/** The two leave the cave and are beaten by what walks outside; the game's own way back to the title. */
const lose = () => {
    for (let i = 0; i < 8 && word(ROOM) === HORACES_CAVE; i++) run(60, DOWN, DOWN);
    run(60, DOWN, DOWN); // away from the door: a hit may throw them back in
    assert.strictEqual(word(ROOM), OUTSIDE, 'outside');
    for (const boy of [BOY, DOG]) poke(boy + HP, 1);
    for (let i = 0; i < 100 && word(ROOM) === OUTSIDE; i++) {
        const boy = word(BOY + HP) ? BOY : DOG;
        if (word(boy + HP)) for (let n = 0; n < 4; n++) if (word(ENEMIES + 0x8e * n + HP)) place(ENEMIES + 0x8e * n, word(boy + 0x1a), word(boy + 0x1c) - 12);
        run(40);
        if (!word(BOY + HP) || !word(DOG + HP)) press(1, MASK.b, 40); // the last words wait for a button
        if (!word(BOY + HP) || !word(DOG + HP)) picture('own-save-game-over');
    }
    assert.notStrictEqual(word(ROOM), OUTSIDE, 'beaten: the game starts over');
};
pokeByte(THINGS.money[1], 1); pokeByte(THINGS.money[2], 1);
lose(); load(0, 'own-save-after-game-over');
assert.deepStrictEqual([both(), defences()], [early, dressed], 'a game over, and the save: what they had then, not what they had when they fell');
lose(); menu(1); press(1, MASK.b); // after a game over the menu comes sooner: it asked about the save already, and is told no
press(1, UP, 30); press(1, MASK.b, 300);
for (let i = 0; i < 5 && word(ROOM) === TITLE; i++) { press(1, UP); press(1, MASK.b); press(1, MASK.start, 200); } // a letter for each name
assert.notStrictEqual(word(ROOM), TITLE, 'the new game starts');
run(300);
picture('own-save-new-game-started');
assert.deepStrictEqual(owns(2), NOTHING, 'a game over, and a new game: the second boy owns nothing');
console.log('  ✓ two boys: a game over, then the save or a new game');

powerOn(vanilla, sram); load(1, 'own-save-vanilla');
assert.deepStrictEqual([owns(1), defences()], [early[0], [dressed[0], bare[1]]], 'the vanilla game loads the save: the first boy as he was, the Dog bare');
save(0, 0, 'own-save-vanilla-saved');
const theirs = battery(), firstBoy = owns(1);
powerOn(cartridge, theirs); load();
assert.deepStrictEqual(both(), [firstBoy, NOTHING], 'saved in the vanilla game, loaded here: the first boy has his, the second a new game\'s');
powerOn(cartridge, theirs); load(-1);
assert.deepStrictEqual(both(), late, 'and the slot the vanilla game did not write still has both');
console.log('  ✓ two boys: the save goes to the vanilla game and back');

const damaged = sram.slice();
damaged[SECOND_SAVE + 0x200 + 40] ^= 1;
powerOn(cartridge, damaged); load();
assert.deepStrictEqual(both(), [late[0], NOTHING], "a damaged block: the second boy has a new game's things, the first his own");
console.log('  ✓ two boys: a damaged block gives the second boy a new game\'s things');
