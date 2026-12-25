// Emulator, Party tab: what a script does to "the Boy" when the second boy asked: it holds, poses and pays him, and lets him go. And whose a script is.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { AI1, boot, BOY, built, busNow, byte, Cpu65816, DOG, DOWN, hookAt, joined, LEFT, MASK, P2, padsOf, place, poke, pokeByte, preset, run, SECOND_BAG, SECOND_IN, SECOND_RAM, SnesBus, spot, STARTS, start, TWO_PLAYERS_RAM, UP, vanilla, word } from './harness.mts';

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
assert.strictEqual(new SnesBus(built).read(0x8ce13c), 0xbf, 'coop has SECOND_BOY_TALKS off (no pose hook at $8C:E13C)');
console.log("  ✓ an enemy's remains: who takes them is held and bends down (also with SECOND_BOY_TALKS off)");

// Scripts that ask "is it the Boy?" and then name the Boy: the one who asked. Started in front of a person of act 1, as their rooms' B areas start them.
const { ScriptRom, roomScripts } = createRequire(import.meta.url)('../../../dist/games/evermore/script-vm');
const scripts = new ScriptRom(vanilla);
const idOf = (room: number, script: number): number => roomScripts(scripts, room).triggers.find((t: { script: number }) => t.script === script).id;
const watch = (player: number, id: number, setup = preset('boys'), shift = 0) => {
    const over = facing(setup, player, id);
    if (shift) run(shift);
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
// $55's find holds the asker for a single tick, which may finish before frame end depending on odd/even frame phase; check two adjacent phases so we catch it cleanly while ensuring the other boy is never held.
for (const [name, room, script] of [['the find in $55', 0x55, 0x9587cb], ['the counter in $46', 0x46, 0x9bcfd6]] as const) {
    const seen = (player: number) => {
        if (room !== 0x55) return watch(player, idOf(room, script))[0];
        let mask = 0;
        for (const shift of [0, 1]) {
            const w = watch(player, idOf(room, script), preset('boys'), shift);
            assert.strictEqual(w[2], false, `${name} (phase ${shift}): let go`);
            mask |= w[0];
        }
        return mask;
    };
    assert.deepStrictEqual([seen(1), seen(2)], [1, 2], `${name}: who asks is held`);
}
assert.deepStrictEqual([watch(1, idOf(0x07, 0x96b934))[1], watch(2, idOf(0x07, 0x96b934))[1]], [1, 2], "$07's lever: who pulls it moves");
console.log('  ✓ scripts that name the Boy after asking for him: the boy who asked');

// A B that finds nothing leaves its mark for no other script: the first boy walks into act 1's south exit with player 2's mark still set
// before each frame, so the real game's step_both must clear Field.talker before step_into -> slot_new starts the exit's script.
{
    start(preset('coop'), 1); joined();
    place(BOY, 232, 366); place(DOG, 232, 300); run(10);
    const slots = TWO_PLAYERS_RAM.slots, talker = TWO_PLAYERS_RAM.talker;
    let mark = -1;
    for (let i = 0; i < 40 && mark < 0; i++) {
        poke(talker, DOG);
        run(1, DOWN);
        for (let k = 0; k < 20; k++) if (word(slots + 0x4f * k)) mark = word(slots + 0x4f * k + 2);
    }
    assert.strictEqual(mark, 1, "the exit's script is marked as walked into (WALKED_IN), not as anybody's B");
}
console.log("  ✓ a step starts nobody's talk");

// second_boy_poses checks DOG_MARKER (the form's marker), not the current picture: a real Dog keeps its own poses.
{
    const DOG_MARKER = 0x143e, ANIMATE_ID_RECORDS = 0xc43c92, DOG_ASLEEP = 0x3a, BOY_ASLEEP = 0x28;
    const poseAt = (marker: number, animId: number): number => {
        const bus = busNow(), cpu = new Cpu65816(bus);
        bus.wram[DOG_MARKER] = marker & 0xff;
        bus.wram[DOG_MARKER + 1] = (marker >> 8) & 0xff;
        bus.wram[DOG_MARKER + 2] = (marker >> 16) & 0xff;
        Object.assign(cpu, { a: 0, x: animId, y: DOG, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        cpu.call(hookAt(bus, 0x8ce13c));
        return cpu.a;
    };
    const rec = (id: number) => busNow().read(ANIMATE_ID_RECORDS + id) | busNow().read(ANIMATE_ID_RECORDS + id + 1) << 8;
    start(preset('boys'), 1); joined();
    assert.strictEqual(poseAt(0xca0165, DOG_ASLEEP), rec(BOY_ASLEEP), 'second boy (BOY_MARKER) takes the Boy asleep pose');
    assert.strictEqual(poseAt(0xc40000, DOG_ASLEEP), rec(DOG_ASLEEP), 'real Dog (non-BOY_MARKER) keeps the Dog asleep pose');
    // Also check a 0-mapped pose (DOG_HURT = $19E -> DogStats.anims) and an unlisted pose ($00 -> unchanged), catching any loop register clobber.
    const DOG_HURT = 0x19e;
    assert.strictEqual(poseAt(0xca0165, DOG_HURT), word(0x0aa2), 'second boy DOG_HURT stands (DogStats.anims)');
    assert.strictEqual(poseAt(0xca0165, 0x00), rec(0x00), 'second boy unlisted pose ($00) returns animate_id_records[0] unchanged');
}
console.log('  ✓ second_boy_poses preserves a real Dog’s poses');

// script_menu uses script_is_his: even after P2 hands the Dog to the AI (Two.p2 == 0), a shop script P2 started still swaps in Second's purse and bag.
{
    const FIRST = 0x7e0ac6, HIS = 0x7e0000 + SECOND_RAM.money, INGREDIENTS = 0x7e22ff, FOUND_DOG = 0x7e225f;
    const SCRIPT_BUSY = 0x7e1436, RING_PTR = 0x7e0095, LIMESTONE = 8, PRICE = 120, SHOP = 0x0ba1;
    const saved = { ...STARTS[1] };
    Object.assign(STARTS[1], { room: 0x2e, x: 20, y: 20 });
    boot({ ...preset('boys'), own: ['ingredients', 'money'] }, 1);
    Object.assign(STARTS[1], saved);
    run(200);
    joined();
    // 1) Interpreter check on script_shop ($8C:EFBD): with Two.p2 = 0 and SLOT_CTX+2 = DOG, script_menu swaps Second.in = ALL_THINGS (3) while leaving P1 untouched when SLOT_CTX+2 = BOY.
    {
        const callScriptMenu = (presser: number, p2: number): number => {
            const bus = busNow(), cpu = new Cpu65816(bus);
            const slot = 0x28fc, slotOff = TWO_PLAYERS_RAM.slots; // SCRIPT_SLOTS ($28FC), slot 0
            bus.wram[0x7e] = slot & 0xff; bus.wram[0x7f] = slot >> 8; // SCRIPT_SLOT
            bus.wram[TWO_PLAYERS_RAM.p2] = p2 & 0xff; bus.wram[TWO_PLAYERS_RAM.p2 + 1] = p2 >> 8;
            bus.wram[slotOff + 2] = presser & 0xff; bus.wram[slotOff + 3] = presser >> 8;
            bus.wram[SECOND_IN - 0x7e0000] = 0; bus.wram[SECOND_IN - 0x7e0000 + 1] = 0;
            // script_shop is `jsr script_menu : jml shop_mode_catalog_loader`; execute just its `jsr script_menu` target.
            const target = hookAt(bus, 0x8cefbd);
            assert.strictEqual(bus.read(target), 0x20, 'script_shop starts with jsr script_menu');
            const menuFn = (target & 0xff0000) | bus.read(target + 1) | bus.read(target + 2) << 8;
            Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
            cpu.call(menuFn, { rts: true });
            return bus.wram[SECOND_IN - 0x7e0000] | bus.wram[SECOND_IN - 0x7e0000 + 1] << 8;
        };
        assert.strictEqual(callScriptMenu(DOG, 0), 3, 'P2 handed over (Two.p2 = 0): script_menu still puts Second’s full things in');
        assert.strictEqual(callScriptMenu(BOY, 0), 0, 'P1’s talk with Two.p2 = 0 leaves the first boy’s things in');
    }
    // 2) In-play Horace shop: P2 presses B, then Select on the next frame (whether accepted or ignored), buys 5 Limestone — P1's purse stays 1000, P2's pays.
    pokeByte(FOUND_DOG, byte(FOUND_DOG) | 0x20);
    pokeByte(INGREDIENTS + LIMESTONE, 0);
    poke(FIRST, 1000); poke(HIS, PRICE + 10);
    const firstBag = byte(INGREDIENTS + LIMESTONE), secondBag = byte(SECOND_BAG + LIMESTONE);
    place(BOY, 190, 190); place(DOG, 136, 146); run(20); run(10, 0, UP); run(3);
    run(5, 0, MASK.b); run(5, 0, MASK.select); run(50);
    const press = (pad: number, wait: number) => { run(5, 0, pad); run(wait); };
    for (let i = 0; i < 12 && word(RING_PTR) !== SHOP; i++) press(i < 6 ? MASK.b : i === 6 ? MASK.y : MASK.b, 150);
    assert.strictEqual(word(RING_PTR), SHOP, 'Horace shop ring opened');
    press(MASK.b, 100); press(MASK.b, 100);
    for (let i = 0; i < 12 && word(SCRIPT_BUSY); i++) press(MASK.y, 120);
    assert.strictEqual(word(SCRIPT_BUSY), 0, 'shop talk ended');
    assert.deepStrictEqual([word(FIRST), word(HIS), byte(INGREDIENTS + LIMESTONE) - firstBag, byte(SECOND_BAG + LIMESTONE) - secondBag],
        [1000, 10, 0, 5], 'P2’s purse paid and P2’s bag got the Limestone, not P1’s');
}
console.log("  ✓ script_menu uses script_is_his (P2's purse, not P1's)");
