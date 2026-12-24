// The fight of the play-bosses*.test.mts topics: a boss is met and set off as in the game, player 2 strikes the last blow. The scene
// after it must end as in vanilla: the same room, the same story flags, and each player walks his character again.
import assert from 'node:assert';
import { BOY, bytes, DOG, DOWN, LEFT, MASK, padsOf, picture, place, poke, RIGHT, ROOM, run, SECOND_WEAPON, UP, word, x, y } from './harness.mts';
import { enter, entities, held, LIFE, moves, out, own } from './play-bench.mts';
import type { Party } from './play-bench.mts';

/** `at`: where the fight's trigger is, if the room has one; `free`: a floor place to walk on afterwards, in the room the scene ends in; `won`: the flag of a
 * victory over several, where the fight pauses between them; `ends`: the room his end leads to, for a boss whose end the game itself drops when he falls on
 * a bad frame (Aquagoth: 3 of 14 moments in vanilla, 2 of 14 with two boys): the fight is then tried from another frame. */
export interface Boss { name: string; act: number; room: number; from: [number, number]; at?: [number, number]; free?: [number, number]; won?: [number, number]; ends?: number }
interface End { room: number; flags: number[]; level: number }
/** Bit 0: a boss's last scene plays. */
const ENDING = 0x22eb;
const BONE = 2, WEAPON_REQUEST = 0x2441, UNSEEN = 2, ATTACK = [0x0a3f, 0x0a89];
/** The story flags the boss's scene writes, without the ones that count every room ($2288 on, set by the start). */
const story = (): number[] => bytes(0x2258, 0x9e);

function fight(b: Boss, party: Party): End {
    for (const wait of b.ends === undefined ? [60] : [60, 75, 105]) { const end = fightFrom(b, party, wait); if (end) return end; }
    return assert.fail(`${b.name}, ${party}: his end does not lead to room $${b.ends?.toString(16)}`);
}
/** One fight, begun `wait` frames after the room is up; null: the boss is down, and his end never plays. */
function fightFrom(b: Boss, party: Party, wait: number): End | null {
    const killer = party === 'vanilla' ? 1 : 2, pads = (pad: number): [number, number] => (party === 'vanilla' ? [pad, 0] : [pad, pad]);
    enter(party, b.act, b.room, ...b.from, undefined, 0);
    poke(WEAPON_REQUEST, BONE); if (party === 'two boys') poke(SECOND_WEAPON, BONE);
    const level = word(0x0a50);
    /** Neither dies nor is thrown about, and a strike hurts the boss, whatever the kit's weapon. */
    const strong = (): void => { for (const who of [BOY, DOG]) { poke(who + LIFE, 400); poke(who + 0x10, word(who + 0x10) | UNSEEN); } for (const a of ATTACK) poke(a, 900); };
    // From the first frame: Megataur's first blow (frame 36) can kill the kit's Boy with his 30 HP, and the game over looks like a fight that never ends.
    for (let i = 0; i < wait; i++) { strong(); run(1); }
    if (b.at) { place(own(killer), ...b.at); run(30,...padsOf(killer, UP)); }
    const won = (): boolean => !b.won || (word(b.won[0]) & b.won[1]) !== 0;
    let met = false, quiet = 0, down = false;
    for (let i = 0; i < 200 && (quiet < 6 || !won()); i++) {
        strong();
        // One a scene left out has nothing to do.
        if ((held(BOY) && !(out() & 2)) || (held(DOG) && !(out() & 1))) { quiet = 0; if (!down && met && b.won && won() && b.free && word(ROOM) === b.room) { down = true; place(BOY, ...b.free); place(DOG, b.free[0] + 24, b.free[1]); } run(4, ...pads(MASK.b)); run(40); continue; }
        if (met && b.won && won()) { // what is left of him may stand there: only the scene still plays
            if (!down && b.free && word(ROOM) === b.room) { place(BOY, ...b.free); place(DOG, b.free[0] + 24, b.free[1]); }
            down = true; quiet = word(ENDING) & 1 ? 0 : quiet + 1; run(50); continue;
        }
        const foes = word(ROOM) === b.room ? entities().filter((e) => word(e + LIFE) > 0 && word(e + LIFE) < 0x8000) : [];
        if (!foes.length) { if (met) quiet++; run(50); continue; }
        met = true; quiet = 0;
        const foe = foes.find((e) => word(e + LIFE) > 1000) ?? foes[i % foes.length]; // the big one first
        poke(foe + LIFE, 1);
        place(own(killer), x(foe), y(foe) + 24); place(own(3 - killer), x(foe) + 40, y(foe) + 30);
        run(4, ...padsOf(killer, UP)); run(4, ...pads(MASK.b)); run(50);
    }
    assert.ok(met && quiet >= 6 && won(), `${b.name}, ${party}: fought, and the scene after it ends (room $${word(ROOM).toString(16)})`);
    if (b.ends !== undefined && word(ROOM) !== b.ends) return null;
    picture(`boss-${b.room.toString(16)}-${party}`);
    if (b.free) { place(BOY, ...b.free); place(DOG, b.free[0] + 24, b.free[1]); run(60); }
    for (const player of party === 'vanilla' ? [1] : out() ? [out()] : [1, 2]) // bit 0: the Dog is out, player 1 alone
        assert.ok([LEFT, RIGHT, UP, DOWN].some((d) => moves(player, d, 20)), `${b.name}, ${party}: player ${player} walks again`);
    const gained = word(0x0a50) - level; // Aquagoth's depends on the moment in vanilla too (1 to 4 levels): only that there is one
    return { room: word(ROOM), flags: story(), level: b.ends === undefined ? gained : Math.min(gained, 1) };
}

export function playBosses(bosses: Boss[]): void {
    for (const b of bosses) {
        const game = fight(b, 'vanilla');
        for (const party of ['Boy + Dog', 'two boys'] as Party[]) assert.deepStrictEqual(fight(b, party), game, `${b.name}, ${party}: ends as in vanilla`);
        console.log(`  ✓ ${b.name} falls to player 2: the same flags, room $${game.room.toString(16)}, who is there walks on`);
    }
}
