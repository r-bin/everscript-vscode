// Emulator, Party tab: two of act 2's signs with a text for the Boy and one for the Dog, read by each player: a second boy reads the
// Boy's, player 2's Dog the Dog's, as in vanilla, and the reader's B ends it.
import assert from 'node:assert';
import { BOY, DOG, MASK, padsOf, picture, pixels, place, run, UP, word } from './harness.mts';
import { enter, free, SCRIPT_BUSY, TOGETHER, until, walk } from './play-bench.mts';
import type { Party } from './play-bench.mts';

const SQUARE = 0x08, SIGNS = { statue: [288, 360], palace: [320, 56] };
/** The letters in the text window: its bright pixels, wherever the window's pattern stands. */
function letters(): string {
    const px = pixels(); let out = '';
    for (let py = 12; py < 62; py++) for (let at = 80; at < 242; at++) { const i = (py * 256 + at) * 4; if (Math.min(px[i], px[i + 1], px[i + 2]) > 140) out += `${at},${py} `; }
    return out;
}
/** The same text: nearly all letters stand alike (what walks behind the window shines through). */
const same = (a: string, b: string): boolean => { const [p, q] = [a, b].map((t) => new Set(t.split(' '))); return [...p].filter((v) => q.has(v)).length > 0.95 * Math.max(p.size, q.size); };
/** What `reader` reads on the sign, steered by pad `player`. */
function read(party: Party, sign: keyof typeof SIGNS, reader: number, player: number): string {
    const [px, py] = SIGNS[sign];
    enter(party, 2, SQUARE, px / 8, (py + 40) / 8);
    if (party === 'vanilla' && reader === DOG) { run(5, MASK.select); run(60); }
    place(reader === BOY ? DOG : BOY, px + 40, py + 56); place(reader, px, py + 40); run(60);
    walk(player, UP, 40); run(5, ...padsOf(player, MASK.b)); run(100);
    assert.ok(word(SCRIPT_BUSY), `${party}, player ${player}: the sign answers`);
    picture(`sign-${sign}-${party}-${player}`);
    const text = letters();
    assert.ok(until(() => free() && !word(SCRIPT_BUSY), player, MASK.b, 12), 'his B ends it');
    return text;
}

for (const sign of ['statue', 'palace'] as const) {
    const boys = read('vanilla', sign, BOY, 1), dogs = read('vanilla', sign, DOG, 1);
    assert.ok(boys.length > 1000 && !same(boys, dogs), 'two texts');
    for (const party of TOGETHER) {
        assert.ok(same(read(party, sign, BOY, 1), boys), `${party}, the ${sign}'s sign: player 1 reads the Boy's text`);
        assert.ok(same(read(party, sign, DOG, 2), party === 'two boys' ? boys : dogs), `${party}, the ${sign}'s sign: player 2 reads his character's text`);
    }
    console.log(`  ✓ the ${sign}'s sign: each player reads what his character reads in vanilla`);
}
