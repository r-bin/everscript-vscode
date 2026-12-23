// Emulator, Party tab: a boss of each act, met and set off as in the game, player 2 striking the last blow, against vanilla. The scene
// after it must end alike: the same room, the same story flags, and each player walks his character again.
import assert from 'node:assert';
import { BOY, bytes, DOG, DOWN, LEFT, MASK, padsOf, picture, place, poke, RIGHT, ROOM, run, SECOND_WEAPON, UP, word, x, y } from './harness.mts';
import { enter, entities, held, LIFE, moves, own } from './play-bench.mts';
import type { Party } from './play-bench.mts';

/** `at`: where the fight's trigger is, if the room has one; `free`: a floor place to walk on afterwards, in the room the scene ends in. */
interface Boss { name: string; act: number; room: number; from: [number, number]; at?: [number, number]; free?: [number, number] }
const BOSSES: Boss[] = [
    { name: 'Salabog', act: 1, room: 0x01, from: [28, 60], at: [240, 330] },
    { name: 'Megataur', act: 2, room: 0x2a, from: [63, 77] },
    { name: 'Timberdrake', act: 3, room: 0x20, from: [27, 36], free: [180, 230] },
    { name: 'the Faces', act: 4, room: 0x45, from: [24, 66], at: [192, 480], free: [192, 400] },
];
const BONE = 2, WEAPON_REQUEST = 0x2441, UNSEEN = 2, ATTACK = [0x0a3f, 0x0a89];
/** The story flags the boss's scene writes, without the ones that count every room ($2288 on, set by the start). */
const story = (): number[] => bytes(0x2258, 0x9e);

function fight(b: Boss, party: Party): { room: number; flags: number[]; level: number } {
    const killer = party === 'vanilla' ? 1 : 2, pads = (pad: number): [number, number] => (party === 'vanilla' ? [pad, 0] : [pad, pad]);
    enter(party, b.act, b.room, ...b.from, undefined, 60);
    poke(WEAPON_REQUEST, BONE); if (party === 'two boys') poke(SECOND_WEAPON, BONE);
    const level = word(0x0a50);
    /** Neither dies nor is thrown about, and a strike hurts the boss, whatever the kit's weapon. */
    const strong = (): void => { for (const who of [BOY, DOG]) { poke(who + LIFE, 400); poke(who + 0x10, word(who + 0x10) | UNSEEN); } for (const a of ATTACK) poke(a, 900); };
    if (b.at) { place(own(killer), ...b.at); run(30, ...padsOf(killer, UP)); }
    let met = false, quiet = 0;
    for (let i = 0; i < 200 && quiet < 6; i++) {
        strong();
        if (held(BOY) || held(DOG)) { quiet = 0; run(4, ...pads(MASK.b)); run(40); continue; }
        const foes = word(ROOM) === b.room ? entities().filter((e) => word(e + LIFE) > 0 && word(e + LIFE) < 0x8000) : [];
        if (!foes.length) { if (met) quiet++; run(50); continue; }
        met = true; quiet = 0;
        const foe = foes.find((e) => word(e + LIFE) > 1000) ?? foes[0]; // the big one first
        poke(foe + LIFE, 1);
        place(own(killer), x(foe), y(foe) + 24); place(own(3 - killer), x(foe) + 40, y(foe) + 30);
        run(4, ...padsOf(killer, UP)); run(4, ...pads(MASK.b)); run(50);
    }
    assert.ok(met && quiet === 6, `${b.name}, ${party}: fought, and the scene after it ends (room $${word(ROOM).toString(16)})`);
    picture(`boss-${b.room.toString(16)}-${party}`);
    if (b.free) { place(BOY, ...b.free); place(DOG, b.free[0] + 24, b.free[1]); run(60); }
    for (const player of party === 'vanilla' ? [1] : [1, 2])
        assert.ok([LEFT, RIGHT, UP, DOWN].some((d) => moves(player, d, 20)), `${b.name}, ${party}: player ${player} walks again`);
    return { room: word(ROOM), flags: story(), level: word(0x0a50) - level };
}

for (const b of BOSSES.filter((q) => !process.env.BOSS || q.name.includes(process.env.BOSS))) {
    const game = fight(b, 'vanilla');
    for (const party of ['Boy + Dog', 'two boys'] as Party[]) assert.deepStrictEqual(fight(b, party), game, `${b.name}, ${party}: ends as in vanilla`);
    console.log(`  ✓ ${b.name} falls to player 2: the same flags, room $${game.room.toString(16)}, both walk on`);
}
