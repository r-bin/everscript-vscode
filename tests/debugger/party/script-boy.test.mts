// Emulator, Party tab: what a script does to "the Boy" when the second boy asked: it holds, poses and pays him, and lets him go. And whose a script is.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { AI1, BOY, busNow, byte, Cpu65816, DOG, DOWN, hookAt, joined, LEFT, MASK, P2, padsOf, place, poke, pokeByte, preset, run, spot, start, TWO_PLAYERS_RAM, vanilla, word } from './harness.mts';

const FLAGS = 0x10, HELD = 0x20, FIRST_ENTITY = 0x3ddf, NEXT = 0x5e, TALK = 0x66, TALK_KIND = 0x68;
const held = (who: number) => (word(who + FLAGS) & HELD) !== 0;
const walks = () => { const from = [spot(BOY), spot(DOG)]; run(40, LEFT, LEFT); return [BOY, DOG].map((who, i) => String(spot(who)) !== String(from[i])); };
/** Player `player`'s character before an entity that starts script `id` (its place in the scripts' pointer table) on B, the other to the side. */
const facing = (setup: object, player: number, id: number): (() => void) => {
    start(setup, 1); joined();
    let body = word(FIRST_ENTITY); while (body === BOY || body === DOG) body = word(body + NEXT);
    place(BOY, 232, 300); place(DOG, 300, 300); run(60);
    const me = player === 1 ? BOY : DOG;
    poke(body + FLAGS, word(body + FLAGS) | HELD);
    poke(body + TALK, id); poke(body + TALK_KIND, 0x40); poke(body + 0x18, word(me + 0x18));
    poke(me + 0x22, 8); place(body, word(me + 0x1a), word(me + 0x1c) + 30);
    return () => poke(body + TALK_KIND, 0);
};

// Select while a script holds his character: the button does nothing, as player 1's (a talk with a pause of 32 frames, $94:AE1A).
const NOTE = 0x181b;
for (const id of ['coop', 'boys']) for (const player of [1, 2]) {
    const over = facing(preset(id), player, NOTE);
    for (let i = 0; i < 900; i++) { run(1, ...padsOf(player, i < 4 ? MASK.b : i >= 14 && i < 19 ? MASK.select : i > 80 && i < 800 && i % 30 < 4 ? MASK.b : 0)); if (i === 20) over(); }
    assert.deepStrictEqual([word(P2), word(AI1), held(BOY), held(DOG)], [DOG, 0, false, false], `${id}: Select in player ${player}'s talk hands nobody over, and nobody stays held`);
    assert.deepStrictEqual(walks(), [true, true], `${id}, player ${player}: both walk`);
}
console.log('  ✓ Select while a talk holds the character: nothing changes, and the talk lets go of him');

// What an enemy left ($92:A54C, a loot script as the other three): who takes it is held and bends down.
const REMAINS = 0x172b;
const takes = (setup: { rules: { loot: string } }, player: number) => {
    const over = facing(setup, player, REMAINS);
    poke(0x239b, 1); poke(0x239d, 0); poke(0x239f, 0); poke(0x23a1, 0x0200); poke(0x23a7, 1); // what it holds: an ingredient, for certain
    const pose = [word(BOY + 6), word(DOG + 6)];
    let was = 0;
    const bent = [false, false];
    for (let i = 0; i < 200; i++) {
        run(1, ...padsOf(player, i < 4 ? MASK.b : 0));
        was |= (held(BOY) ? 1 : 0) | (held(DOG) ? 2 : 0);
        [BOY, DOG].forEach((who, k) => { bent[k] ||= i < 20 && held(who) && word(who + 6) !== pose[k]; });
        if (i === 20) over();
    }
    return [was, ...bent, held(BOY) || held(DOG)];
};
const loot = (id: string, rule?: string) => { const s = preset(id); if (rule) s.rules.loot = rule; return s; };
assert.deepStrictEqual(takes(loot('boys'), 1), [1, true, false, false], 'the first boy takes it: he bends down');
assert.deepStrictEqual(takes(loot('boys'), 2), [2, false, true, false], 'the second boy takes it: he does, the first walks on');
assert.deepStrictEqual(takes(loot('coop'), 2), [0, false, false, false], 'a Dog takes nothing, as in the game');
assert.strictEqual(takes(loot('coop', 'everyone'), 2)[0], 2, 'a Dog who may loot is the one held');
console.log("  ✓ an enemy's remains: who takes them is held and bends down");

// Scripts that ask "is it the Boy?" and then name the Boy: the one who asked. Started in front of a person of act 1, as their rooms' B areas start them.
const { ScriptRom, roomScripts } = createRequire(import.meta.url)('../../../dist/games/evermore/script-vm');
const scripts = new ScriptRom(vanilla);
const idOf = (room: number, script: number): number => roomScripts(scripts, room).triggers.find((t: { script: number }) => t.script === script).id;
const watch = (player: number, id: number, setup = preset('boys')) => {
    const over = facing(setup, player, id);
    pokeByte(0x225c, byte(0x225c) | 0x80);     // the story is far enough for $55's find
    let was = 0, posed = 0;
    const still = [word(BOY + 6), word(DOG + 6)];
    for (let i = 0; i < 900; i++) {
        run(1, ...padsOf(player, i < 4 || (i > 80 && i % 30 < 4) ? MASK.b : 0));
        if (i === 20) over();
        if (i < 60) { was |= (held(BOY) ? 1 : 0) | (held(DOG) ? 2 : 0); [BOY, DOG].forEach((who, k) => { if (word(who + 6) !== still[k]) posed |= k + 1; }); }
    }
    return [was, posed, held(BOY) || held(DOG)];
};
for (const [name, room, script] of [['the find in $55', 0x55, 0x9587cb], ['the counter in $46', 0x46, 0x9bcfd6]] as const) {
    assert.deepStrictEqual([watch(1, idOf(room, script))[0], watch(2, idOf(room, script))[0]], [1, 2], `${name}: who asks is held`);
    if (room === 0x55) assert.strictEqual(watch(2, idOf(room, script))[2], false, `${name}: and let go`); // the other is a shop, still open
}
assert.deepStrictEqual([watch(1, idOf(0x07, 0x96b934))[1], watch(2, idOf(0x07, 0x96b934))[1]], [1, 2], "$07's lever: who pulls it moves");
console.log('  ✓ scripts that name the Boy after asking for him: the boy who asked');

// A B that finds nothing leaves its mark for no other script: the first boy walks into act 1's south exit with player 2's mark still set. One
// frame in play, so the hook of the step-on test runs on the interpreter, on each frame's WRAM, until it starts the exit's script.
{
    start(preset('coop'), 1); joined();
    place(BOY, 232, 366); place(DOG, 232, 300); run(10);
    const slots = TWO_PLAYERS_RAM.slots, talker = TWO_PLAYERS_RAM.talker;
    let mark = -1;
    for (let i = 0; i < 40 && mark < 0; i++) {
        const bus = busNow(), cpu = new Cpu65816(bus);
        bus.wram[talker] = DOG & 0xff; bus.wram[talker + 1] = DOG >> 8;
        Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        cpu.call(hookAt(bus, 0x8fb06d));
        for (let k = 0; k < 20; k++) if (bus.wram[slots + 0x4f * k]) mark = bus.wram[slots + 0x4f * k + 2] | bus.wram[slots + 0x4f * k + 3] << 8;
        run(1, DOWN);
    }
    assert.strictEqual(mark, 0, "the exit's script has nobody's B");
}
console.log("  ✓ a step starts nobody's talk");
