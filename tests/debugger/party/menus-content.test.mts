// Emulator, Party tab: a menu shows and does what belongs to the character whose menu it is, not to whoever opened or steers it: the
// Boy's, the Dog's (a creature's too) or the second boy's, by every way in, inside an open menu, in its picks and on its pages.
import assert from 'node:assert';
import { AI1, ALCHEMY_RING, BOY, byte, CTX, DOG, joined, MASK, P2, padsOf, picture, pixels, place, poke, pokeByte, PRESETS, RIGHT, RING_OWNER, run, SECOND_RAM, SECOND_WEAPON, start, UP, WEAPON, word } from './harness.mts';

/** The rings by their buffers (RING_BUFFERS): options, items, weapons, alchemy; the Dog's options. */
const OPTIONS = 0x810, ITEMS = 0x7c8, WEAPONS = 0x7a4, ALCHEMY = 0x7ec, DOG_OPTIONS = 0x834;
const SPEAR = 0x12, BONE = 0x02, AXE = 0x0a, HEAL = 36, FLASH = 30;
/** Ring items: a petal, a weapon (plus 2·weapon), Heal, Flash, and the options. */
const PETAL_ITEM = 0x8e, WEAPON_ITEM = 0x26, HEAL_ITEM = 0x4a, FLASH_ITEM = 0x52, STATS_PAGE = 0x16, ACTION = 0x1a, FORMULAS = 0x24, SKILL = 0x26;
const ACTION_ROW = 0x0d11, HIS_ITEMS = SECOND_RAM.bag + 22, FIRST_ITEMS = 0x2315;
const Y = MASK.y, X = MASK.x;

const setupOf = (id: string, rule = 'handOver', rings = 'role') => {
    const s = PRESETS.find((p: { id: string }) => p.id === id).make();
    Object.assign(s.rules, { partner: rule, rings });
    return { ...s, ruleSet: 'custom' };
};
const press = (player: number, pad: number, wait = 45): void => { run(5, ...padsOf(player, pad)); run(wait); };
/** A menu is open while a player steers it (bit 15 of RING_REQUESTS stays set after a close). */
const open = (): boolean => word(CTX) !== 0;
const ring = (): number => word(0x7e0095);
const items = (): number[] => Array.from({ length: word(ring()) }, (_, i) => word(ring() + 4 + 2 * i));
const chosen = (): number => items()[word(ring() + 2)];
/** Turns the open menu to ring `to`, and a ring to `item`. */
const turnTo = (player: number, to: number): void => { for (let i = 0; i < 5 && ring() !== to; i++) press(player, UP); assert.strictEqual(ring(), to, 'the ring'); };
const turn = (player: number, item: number): void => { for (let i = 0; i < 16 && chosen() !== item; i++) press(player, RIGHT, 30); assert.strictEqual(chosen(), item, `ring item $${item.toString(16)}`); };

/** The two boys with different things: the first the spear, Flash and petals; the second the bone, Heal and another item. `away`: that player's character is the AI's. */
function boot(setup: object, away = 0): void {
    start(setup, 1); joined();
    poke(0x2441, SPEAR); poke(SECOND_WEAPON, BONE);
    for (let i = 0; i < 9; i++) { pokeByte(ALCHEMY_RING + i, i === 8 ? FLASH : 0xff); pokeByte(SECOND_RAM.ring + i, i === 8 ? HEAL : 0xff); }
    for (let i = 0; i < 8; i++) { pokeByte(FIRST_ITEMS + i, i === 0 ? 5 : 0); pokeByte(HIS_ITEMS + i, i === 3 ? 7 : 0); }
    for (const bag of [0x22ff, SECOND_RAM.bag]) for (let i = 0; i < 22; i++) pokeByte(bag + i, 20);
    // The start's "no damage" bit hides the party from healing.
    for (const e of [BOY, DOG]) poke(e + 0x10, word(e + 0x10) & ~2);
    run(30);
    if (away) { press(away, MASK.select, 40); assert.ok(away === 2 ? !word(P2) : word(AI1), `player ${away}'s character is the AI's`); }
}
/** Whose menu is open, read off its rings; `steers` turns it. */
function whose(steers: number): string {
    const seen: Record<number, number[]> = {}, at: Record<number, number> = {};
    for (let i = 0; i < 4; i++) { seen[ring()] = items(); at[ring()] = chosen(); press(steers, UP); }
    if (seen[DOG_OPTIONS]) { assert.deepStrictEqual(Object.keys(seen), [String(DOG_OPTIONS)], 'the Dog has one ring'); return 'dog'; }
    const boy = seen[ITEMS][0] === PETAL_ITEM ? 'first' : 'second';
    assert.deepStrictEqual([at[WEAPONS], seen[ALCHEMY]], boy === 'first' ? [WEAPON_ITEM + SPEAR, [FLASH_ITEM]] : [WEAPON_ITEM + BONE, [HEAL_ITEM]],
        `the ${boy} boy's bag, with his weapon under the cursor and his formula`);
    return boy;
}

// ── Every way in ──
for (const [id, partner] of [['coop', 'dog'], ['creatures', 'dog'], ['boys', 'second']]) {
    /** A fresh start, `player` presses `pad`: whose menu comes up, and which player steers it (0: both pads, the AI plays one). */
    const ask = (name: string, player: number, pad: number, want: [string, number], { rule = 'handOver', rings = 'role', away = 0 } = {}): void => {
        boot(setupOf(id, rule, rings), away);
        press(player, pad, 80);
        const steers = word(CTX) / 2;
        assert.deepStrictEqual([whose(steers || player), steers], want, `${id}: ${name}`);
    };
    ask("player 1's Y", 1, Y, ['first', 1]);
    ask("player 2's Y", 2, Y, [partner, 2]);
    ask("player 1's X, the partner picks", 1, X, [partner, 2]);
    ask("player 2's X, the partner picks", 2, X, ['first', 1]);
    ask("player 1's X, you pick", 1, X, [partner, 1], { rule: 'steer' });
    ask("player 2's X, you pick", 2, X, ['first', 2], { rule: 'steer' });
    ask("player 1's X, the partner is the AI's", 1, X, [partner, 0], { away: 2 });
    ask("player 2's X, the first boy is the AI's", 2, X, ['first', 2], { away: 1 });
    ask("player 2's Y, By player", 2, Y, [partner, 2], { rings: 'player' });
    ask("player 2's Y, The Boy's", 2, Y, [id === 'boys' ? 'second' : 'first', 2], { rings: 'everyone' });
}
console.log('  ✓ whose menu it is decides what it shows, by every way in: a Dog, a creature, two boys');

// ── X inside an open menu: the other boy's, and back ──
for (const [rule, inside, back] of [['steer', 1, 1], ['handOver', 2, 1]] as const) {
    boot(setupOf('boys', rule));
    press(1, Y, 80); assert.strictEqual(whose(1), 'first');
    press(1, X, 80); picture(`menus-inside-${rule}`);
    assert.deepStrictEqual([word(CTX) / 2, whose(inside)], [inside, 'second'], `${rule}: X inside the first boy's menu`);
    press(inside, X, 80);
    assert.deepStrictEqual([word(CTX) / 2, whose(back)], [back, 'first'], `${rule}: X again`);
    press(back, Y, 80);
    assert.deepStrictEqual([open(), word(WEAPON), word(SECOND_WEAPON), byte(FIRST_ITEMS), byte(HIS_ITEMS + 3), byte(ALCHEMY_RING + 8), byte(SECOND_RAM.ring + 8)],
        [false, SPEAR, BONE, 5, 7, FLASH, HEAL], 'closed: each has his own again');
}
// Each boy's menu opens on the ring he left.
boot(setupOf('boys'));
press(1, Y, 80); turnTo(1, WEAPONS); press(1, Y, 80);
press(2, Y, 80); turnTo(2, ITEMS); press(2, Y, 80);
press(1, Y, 80); assert.strictEqual(ring(), WEAPONS, 'the first boy left his on the weapons'); press(1, Y, 80);
press(2, Y, 80); assert.strictEqual(ring(), ITEMS, 'the second boy his on the items'); press(2, Y, 80);
console.log("  ✓ two boys: X inside a menu changes to the other boy's, each opens on the ring he left");

// ── What a pick does: the player may be the other boy's ("You pick") ──
boot(setupOf('boys', 'steer'));
press(1, X, 80); turnTo(1, WEAPONS); turn(1, WEAPON_ITEM + AXE); picture('menus-weapons-his'); press(1, MASK.b, 30); press(1, MASK.b, 80);
assert.deepStrictEqual([open(), word(WEAPON), word(SECOND_WEAPON)], [false, SPEAR, AXE], "a weapon picked in the second boy's menu goes to his hand");
press(2, X, 80); turnTo(2, WEAPONS); turn(2, WEAPON_ITEM + BONE); press(2, MASK.b, 30); press(2, MASK.b, 80);
assert.deepStrictEqual([open(), word(WEAPON), word(SECOND_WEAPON)], [false, BONE, AXE], "in the first boy's menu to his");
/** `player` opens a menu by `pad`, picks the first thing of ring `to` and its first target: who did it, whose HP rose, petals each spent. */
const uses = (player: number, pad: number, to: number): number[] => {
    boot(setupOf('boys', 'steer'));
    place(BOY, 232, 300); place(DOG, 272, 300); run(60);
    poke(BOY + 0x2a, 10); poke(DOG + 0x2a, 10);
    for (const bag of [FIRST_ITEMS, HIS_ITEMS]) for (let i = 0; i < 8; i++) pokeByte(bag + i, i === 0 ? 5 : 0);
    for (const own of [ALCHEMY_RING, SECOND_RAM.ring]) pokeByte(own + 8, HEAL);
    press(player, pad, 80); turnTo(player, to); press(player, MASK.b, 30); press(player, MASK.b, 0); run(300);
    return [word(RING_OWNER), Number(word(BOY + 0x2a) > 10), Number(word(DOG + 0x2a) > 10), 5 - byte(FIRST_ITEMS), 5 - byte(HIS_ITEMS)];
};
assert.deepStrictEqual([uses(1, X, ITEMS), uses(2, Y, ITEMS), uses(1, Y, ITEMS), uses(2, X, ITEMS)], [[DOG, 0, 1, 0, 1], [DOG, 0, 1, 0, 1], [BOY, 1, 0, 1, 0], [BOY, 1, 0, 1, 0]],
    "a petal is used by the menu's boy, on himself first, out of his bag");
assert.deepStrictEqual([uses(1, X, ALCHEMY)[0], uses(2, X, ALCHEMY)[0]], [DOG, BOY], "a formula is cast by the menu's boy");
console.log("  ✓ two boys: weapons, items and formulas picked in a boy's menu are his, whoever picks");

// ── The pages behind the options ring ──
const page = (player: number, pad: number, item: number): Uint8Array => { press(player, pad, 80); turnTo(player, OPTIONS); turn(player, item); press(player, MASK.b, 140); return pixels(); };
const closed = (player: number): void => { press(player, Y, 150); if (open()) press(player, Y, 80); assert.ok(!open(), 'closed'); };
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
boot(setupOf('boys', 'steer'));
for (const [name, item] of [['stats', STATS_PAGE], ['skill', SKILL], ['formulas', FORMULAS]] as const) {
    const mine = page(1, Y, item); closed(1);
    const his = page(2, Y, item); closed(2);
    const picked = page(1, X, item); picture(`menus-page-${name}`); closed(1);
    assert.ok(!same(mine, his) && same(his, picked), `${name}: player 1 in the second boy's menu sees his page`);
    const back = page(2, X, item); closed(2);
    assert.ok(same(mine, back), `${name}: player 2 in the first boy's sees the first's`);
}
for (const [player, row] of [[1, 2], [2, 0]]) { page(player, X, ACTION); assert.strictEqual(word(ACTION_ROW), row, "Action: the cursor starts on the row of the menu's boy"); closed(player); }
assert.deepStrictEqual([word(WEAPON), word(SECOND_WEAPON), byte(FIRST_ITEMS), byte(HIS_ITEMS + 3)], [SPEAR, BONE, 5, 7], 'all back');
console.log('  ✓ two boys: stats, weapon skill, formulas and action open on the boy whose menu it is');
