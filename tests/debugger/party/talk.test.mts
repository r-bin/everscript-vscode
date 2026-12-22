// Emulator, Party tab: whom a talk holds. Seven people in four rooms, talked to by each player, against vanilla led by the same
// character: the script holds the same characters, and the partner it leaves free walks on meanwhile. The holding is mostly done by
// a script the talk calls, so this plays what a slot's own stamp (party/loot) cannot show.
import assert from 'node:assert';
import { BOY, boot, CONTROLLED, DOG, DOWN, MASK, place, preset, RIGHT, ROOM, run, STARTS, UP, vanillaSetup, withRuleSet, word, x, y } from './harness.mts';

const BUSY = 0x1436, FIRST_ENTITY = 0x3ddf, NEXT = 0x5e, TALKS = 0x40;
const names = (boy: number, dog: number) => [boy ? 'Boy' : '', dog ? 'Dog' : ''].filter(Boolean).join('+') || 'nobody';
const partnerWalked: boolean[] = [];

/** Who is held while `who` talks to each of the room's people (their entities), or null where no script starts. */
function talks(setup: object, act: number, room: number, who: number, players: 1 | 2, people: readonly number[]): (string | null)[] {
    const own = STARTS[act];
    try { STARTS[act] = { room, x: 30, y: 30 }; boot(setup, act); } finally { STARTS[act] = own; }
    assert.strictEqual(word(ROOM), room, 'the room');
    if (players === 1 && who === DOG) { run(5, MASK.select); run(40); assert.strictEqual(word(CONTROLLED), DOG, "vanilla's Select"); }
    const other = who === BOY ? DOG : BOY, found: number[] = [];
    for (let e = word(FIRST_ENTITY); e && e < 0x5d00; e = word(e + NEXT)) if (e !== BOY && e !== DOG && word(e + 0x68) & TALKS) found.push(e);
    assert.ok(found.length > Math.max(...people), `room ${room.toString(16)}: ${found.length} people`);
    /** The talker's pad, and the partner's when a player has it. */
    const mine = (n: number, pad: number, partner = 0) => (players === 1 ? run(n, pad) : who === DOG ? run(n, partner, pad) : run(n, pad, partner));
    return people.map((i) => found[i]).map((person) => {
        const px = x(person), py = y(person);
        for (const [dy, facing] of [[-22, DOWN], [24, UP]]) {
            const stand = () => { place(who, px, py + dy); place(other, px + 30, py + dy); };
            stand(); run(100); stand(); place(person, px, py); mine(6, facing); place(person, px, py); mine(4, MASK.b);
            let boy = 0, dog = 0, busy = 0;
            const from = x(other);
            for (let i = 0; i < 60; i++) { mine(1, 0, RIGHT); boy |= word(BOY + 0x10) & 0x20; dog |= word(DOG + 0x10) & 0x20; if (word(BUSY)) busy++; }
            if (busy < 20) continue;
            if (players === 2 && !(who === BOY ? dog : boy)) partnerWalked.push(x(other) > from + 8);
            for (let i = 0; i < 14 && word(BUSY); i++) { mine(4, MASK.b); mine(30, 0); }
            assert.strictEqual(word(ROOM), room, 'still in the room');
            return names(boy, dog);
        }
        return null;
    });
}

// Room 7c's first person walks before a door, so its second is asked.
const ROOMS = [[1, 0x25, [0]], [2, 0x08, [0, 1]], [2, 0x4e, [0, 1, 2]], [4, 0x7c, [1]]] as const;
const setups = { 'Boy and Dog': withRuleSet(preset('coop'), 'vanilla'), 'a creature': preset('creatures'), 'two boys': preset('boys') };
for (const [act, room, people] of ROOMS) {
    for (const who of [BOY, DOG]) {
        const game = talks(vanillaSetup(), act, room, who, 1, people);
        assert.ok(game.every(Boolean), `room ${room.toString(16)}: vanilla's talks start (${game})`);
        for (const [name, setup] of Object.entries(setups)) {
            assert.deepStrictEqual(talks(setup, act, room, who, 2, people), game, `room ${room.toString(16)}, ${name}, player ${who === BOY ? 1 : 2}: the same are held as in vanilla`);
        }
    }
}
assert.ok(partnerWalked.filter(Boolean).length > partnerWalked.length / 2, `the partner walks on (${partnerWalked})`);
console.log(`  ✓ two players: a talk holds whom it holds in vanilla (${partnerWalked.filter(Boolean).length} of ${partnerWalked.length} free partners walked; the others stood at a wall)`);
process.exit(0);
