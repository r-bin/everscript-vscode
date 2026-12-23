// The bench of the menus' emulator tests (menus-*.test.mts): two boys with different things, the ring that is open, and turning it.
import assert from 'node:assert';
import { AI1, ALCHEMY_RING, BOY, CTX, DOG, MASK, P2, padsOf, poke, pokeByte, PRESETS, RIGHT, run, SECOND_RAM, SECOND_WEAPON, start, UP, word } from './harness.mts';

/** The rings by their buffers (RING_BUFFERS): options, items, weapons, alchemy; the Dog's options. */
export const OPTIONS = 0x810, ITEMS = 0x7c8, WEAPONS = 0x7a4, ALCHEMY = 0x7ec, DOG_OPTIONS = 0x834;
export const SPEAR = 0x12, BONE = 0x02, AXE = 0x0a, HEAL = 36, FLASH = 30;
/** Ring items: a petal, a weapon (plus 2·weapon), Heal, Flash, and the options. */
export const PETAL_ITEM = 0x8e, WEAPON_ITEM = 0x26, HEAL_ITEM = 0x4a, FLASH_ITEM = 0x52, STATS_PAGE = 0x16, ACTION = 0x1a, FORMULAS = 0x24, SKILL = 0x26;
export const ACTION_ROW = 0x0d11, HIS_ITEMS = SECOND_RAM.bag + 22, FIRST_ITEMS = 0x2315;
export const Y = MASK.y, X = MASK.x;

export const setupOf = (id: string, rule = 'handOver', rings = 'role') => {
    const s = PRESETS.find((p: { id: string }) => p.id === id).make();
    Object.assign(s.rules, { partner: rule, rings });
    return { ...s, ruleSet: 'custom' };
};
export const press = (player: number, pad: number, wait = 45): void => { run(5, ...padsOf(player, pad)); run(wait); };
/** A menu is open while a player steers it (bit 15 of RING_REQUESTS stays set after a close). */
export const open = (): boolean => word(CTX) !== 0;
export const ring = (): number => word(0x7e0095);
export const items = (): number[] => Array.from({ length: word(ring()) }, (_, i) => word(ring() + 4 + 2 * i));
export const chosen = (): number => items()[word(ring() + 2)];
/** Turns the open menu to ring `to`, and a ring to `item`. */
export const turnTo = (player: number, to: number): void => { for (let i = 0; i < 5 && ring() !== to; i++) press(player, UP); assert.strictEqual(ring(), to, 'the ring'); };
export const turn = (player: number, item: number): void => { for (let i = 0; i < 16 && chosen() !== item; i++) press(player, RIGHT, 30); assert.strictEqual(chosen(), item, `ring item $${item.toString(16)}`); };

/** The two boys with different things: the first the spear, Flash and petals; the second the bone, Heal and another item. `away`: that player's character is the AI's. */
export function boot(setup: object, away = 0): void {
    start(setup, 1); assert.ok(word(P2), 'player 2 plays from the start');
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
export function whose(steers: number): string {
    const seen: Record<number, number[]> = {}, at: Record<number, number> = {};
    for (let i = 0; i < 4; i++) { seen[ring()] = items(); at[ring()] = chosen(); press(steers, UP); }
    if (seen[DOG_OPTIONS]) { assert.deepStrictEqual(Object.keys(seen), [String(DOG_OPTIONS)], 'the Dog has one ring'); return 'dog'; }
    const boy = seen[ITEMS][0] === PETAL_ITEM ? 'first' : 'second';
    assert.deepStrictEqual([at[WEAPONS], seen[ALCHEMY]], boy === 'first' ? [WEAPON_ITEM + SPEAR, [FLASH_ITEM]] : [WEAPON_ITEM + BONE, [HEAL_ITEM]],
        `the ${boy} boy's bag, with his weapon under the cursor and his formula`);
    return boy;
}
