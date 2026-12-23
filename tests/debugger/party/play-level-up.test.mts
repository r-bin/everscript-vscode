// Emulator, Party tab: the texts of a level-up, by one kill: both characters and the weapon in the killer's hand. With two boys the
// second is called by his own name, and the weapon is his.
import assert from 'node:assert';
import { BOY, bytes, DOG, MASK, padsOf, picture, place, poke, pokeByte, run, SECOND_RAM, SECOND_WEAPON, UP, word, x, y } from './harness.mts';
import { enter, LIFE, own } from './play-bench.mts';
import type { Party } from './play-bench.mts';

const FLOWERS = 0x41, FLOWER = 0x3de5, BONE = 2, SWORD = 8, WEAPON_REQUEST = 0x2441, LEVELS = 0x0add, HIS_LEVELS = 0x7e0000 + SECOND_RAM.levels, DOG_LEVEL = 0x0b07;
/** The eight texts that pop up (HUD_POPUP_TEXT_SLOTS), and the characters' names. */
const POPUPS = 0x3074, SLOT = 64, NAMES = [0x2210, 0x2234];
const EXPERIENCE = [0x0a49, 0x0a93], NEXT_LEVEL = [BOY + 0x94, DOG + 0x94];
const text = (at: number): string => { const b = bytes(at, SLOT); return String.fromCharCode(...b.slice(0, b.indexOf(0))); };

/** The texts after `player` kills with the bone, one point short of every level-up. */
function levelUp(party: Party, player: number): { texts: string[]; names: string[] } {
    enter(party, 1, FLOWERS, 300, 300, undefined, 300);
    poke(WEAPON_REQUEST, party === 'two boys' && player === 2 ? SWORD : BONE);
    if (party === 'two boys') poke(SECOND_WEAPON, player === 2 ? BONE : SWORD);
    run(40);
    for (let i = 0; i < 8 * SLOT; i++) pokeByte(POPUPS + i, 0);
    for (const levels of party === 'two boys' ? [LEVELS, HIS_LEVELS] : [LEVELS]) for (const w of [BONE, SWORD]) poke(levels + w, 0x01fc);
    poke(DOG_LEVEL, 0x0100);
    EXPERIENCE.forEach((e, i) => poke(e, word(NEXT_LEVEL[i]) - 1));
    const who = own(player);
    place(own(3 - player), x(who) + 60, y(who) + 30); run(10, ...padsOf(player, UP));
    for (let i = 0; i < 8 && word(FLOWER + LIFE); i++) { poke(FLOWER + LIFE, 1); place(FLOWER, x(who), y(who) - 20); run(4, ...padsOf(player, MASK.b)); run(40); }
    run(60); picture(`level-up-${party}-${player}`);
    return { texts: Array.from({ length: 8 }, (_, i) => text(POPUPS + SLOT * i)).filter(Boolean), names: NAMES.map(text) };
}

const game = levelUp('vanilla', 1);
assert.strictEqual(game.texts.length, 3, `vanilla: the weapon, the Boy, the Dog (${game.texts})`);
const people = game.texts.filter((t) => game.names.some((n) => t.startsWith(n))), weapon = game.texts.filter((t) => !people.includes(t));
assert.deepStrictEqual([people.length, weapon.length], [2, 1]);
assert.deepStrictEqual(levelUp('Boy + Dog', 1).texts, game.texts, 'Boy + Dog: as in vanilla');
assert.deepStrictEqual(levelUp('Boy + Dog', 2).texts, people, "player 2's Dog kills: the two levels, no weapon");
for (const player of [1, 2]) {
    const { texts, names } = levelUp('two boys', player);
    assert.notStrictEqual(names[1], game.names[1], 'the second boy has a name of his own');
    assert.deepStrictEqual(texts, game.texts.map((t) => t.replace(game.names[1], names[1])), `two boys, player ${player} kills: his weapon and both names`);
}
console.log('  ✓ level-up texts: both characters by name, and the weapon of the one who killed');
