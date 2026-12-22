// Emulator: the Party tab's Play ROM in the bundled snes9x2005 core: each act starts on its own,
// its creature Dog can be controlled, walks and hurts by touch if its kind does, the Boy keeps his act's colors through weapon changes and plays the same in another body, moved buttons and locked rings take effect,
// and two players have a controller each, under the chosen rules.
import assert from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';

const require = createRequire(import.meta.url);
const path = require('../../dist/games').romPath('evermore');
const { busU16 } = require('../../dist/platform');
const { PRESETS, vanillaSetup, withRuleSet, withSelect } = require('../../dist/games/evermore/party-tab/model/setup');
const { walkStep } = require('../../dist/games/evermore/party-tab/model/boy-body');
const { TWO_PLAYERS_RAM } = require('../../dist/games/evermore/party-tab/model/two-players');
const { SnesBus } = require('../../dist/platform/snes/snes-bus');
const { Cpu65816 } = require('../../dist/platform/snes/cpu65816');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();
const { buildPartyRom, MASK, STARTS } = require('../../dist/games/evermore/party-tab/model/rom');
const { cheatMenu } = require('../../dist/games/evermore/play-start/host');

const CORE = join(import.meta.dirname, '../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
/** A creature that stands still in its attack. */
const STILL = 60;
/** The ROM the last boot played: the operand hooks are run from it on the interpreter. */
let built = new Uint8Array(0);
const RIGHT = 0x0100, LEFT = 0x0200, ROOM = 0x7e0adb, CONTROLLED = 0x7e0f42, RING = 0x7e05a9, BOY = 0x4e89, DOG = 0x4f37;

async function main(): Promise<void> {
    if (!path) { console.log('Party play: no Evermore ROM — skipped'); return; }
    const g = globalThis as any, vanilla = Uint8Array.from(readFileSync(path));
    const core: any = await new Promise((done) => {
        g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
        g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
        runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
    });
    const word = (a: number): number => core.readMemory(a) | core.readMemory(a + 1) << 8;
    // Pad 2 is let go too: player 2 plays from the first field frame, so a button the last test left held would walk the Dog.
    const run = (frames: number, pad = 0) => { for (let i = 0; i < frames; i++) { core._setJoypadInput(pad); core._setJoypadInput2(0); core._mainLoop(); } };
    const tap = (pad: number) => { run(6, pad); run(50); };
    const spot = (entity: number) => [word(0x7e0000 + entity + 0x1a), word(0x7e0000 + entity + 0x1c)];
    const boot = (setup: object, act: number, play?: object) => {
        const { rom } = buildPartyRom(vanilla, setup, act, ASM, play), p = core._my_malloc(rom.length);
        built = rom;
        g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
        run(820);
    };
    const start = (setup: object, act: number) => {
        boot(setup, act);
        assert.strictEqual(word(ROOM), STARTS[act].room, `act ${act}: the room`);
    };

    // The build menu's starts: each room gives control, with the act's Dog; and the cheat menu opens on L and R.
    const FORM_INDEX = 0x7e2363, L_R = MASK.l | MASK.r;
    start(vanillaSetup(), 2);
    const form = word(FORM_INDEX);
    for (const [where, room] of [['brian', 0x15], ['jungle', 0x5b]] as const) {
        boot(vanillaSetup(), 2, { pick: { start: where, cheats: true, skipIntro: true }, cheats: cheatMenu() });
        assert.strictEqual(word(ROOM), room, `${where}: the room`);
        assert.strictEqual(word(FORM_INDEX), form, `${where}: the act's Dog`);
        const from = spot(BOY);
        run(30, RIGHT); run(30, 0x0400);
        assert.notDeepStrictEqual(spot(BOY), from, `${where}: the Boy walks`);
        console.log(`  ✓ starts in ${where} (${spot(BOY)})`);
    }
    const LEVEL = 0x7e0add, PAGE_ROW = 0x7e0d0d;
    const levels = () => [1, 2, 3].map((w) => core.readMemory(LEVEL + 2 * w + 1));
    const before = levels();
    run(10, L_R); run(90);
    run(5, 0x0400); run(30);
    assert.strictEqual(word(PAGE_ROW), 1, 'the cheat menu is open: Down picks the next row');
    run(5, MASK.x); run(60);
    assert.ok(levels().every((l, w) => l > before[w]), `X: every weapon to its highest level (${before} → ${levels()})`);
    run(5, MASK.y); run(120);
    const back = spot(BOY);
    run(30, RIGHT);
    assert.notDeepStrictEqual(spot(BOY), back, 'Y leaves: the Boy walks again');
    console.log('  ✓ the cheat menu');

    // The creatures in one player's game, where the game's own Select hands over the Dog. (Two players: player 2 has it
    // from the start, and Act 3's creature slides south from the start spot into the exit: docs/2p/progress.md.)
    const creatures = vanillaSetup();
    creatures.members[1].forms = PRESETS.find((p: { id: string }) => p.id === 'creatures').make().members[1].forms;
    for (let act = 1; act < 5; act++) {
        start(creatures, act);
        tap(MASK.select);
        assert.strictEqual(word(CONTROLLED), DOG, `act ${act}: Select takes the Dog`);
        const from = spot(DOG);
        run(40, LEFT); run(40, RIGHT); run(40, 0x0400);
        assert.notDeepStrictEqual(spot(DOG), from, `act ${act}: the creature walks`);
        console.log(`  ✓ act ${act}`);
    }

    // Contact damage: the Dog walks into an enemy. The room's sleeping flower is woken and given a body
    // (a flower has radius 0, which nothing touches). The Dog never attacks here.
    const ENEMIES = 0x7e3ddf, at = (entity: number, field: number) => 0x7e0000 + entity + field;
    const put = (a: number, v: number) => { core._writeMemory(a, v & 0xff); core._writeMemory(a + 1, v >> 8); };
    for (const [id, name] of [[82, 'Mini-Taur'], [85, 'Rimsala']]) {
        const touch = vanillaSetup();
        touch.members[1].forms[1] = `char:${id}`;
        start(touch, 1);
        tap(MASK.select);
        const enemy = word(ENEMIES);
        put(at(enemy, 0x10), word(at(enemy, 0x10)) & ~0x22 | 0x100);
        put(at(enemy, 0x60), 0xb678 + 74 * 89);
        put(at(enemy, 0x2a), 900);
        put(at(DOG, 0x1a), word(at(enemy, 0x1a)) + 50);
        put(at(DOG, 0x1c), word(at(enemy, 0x1c)));
        const hp = word(at(DOG, 0x2a));
        // A touch rolls to hit, so it bumps on until one does; the damage pending on that very frame is the Dog's.
        let touches = 0, hurt = 0;
        for (let t = 0, full = true; t < 1500 && !hurt; t++) {
            run(1, t % 80 < 50 ? LEFT : RIGHT);
            const empty = word(at(DOG, 0x2e)) === 0;
            if (empty && full && word(at(enemy, 0x36)) === DOG) { touches++; hurt = word(at(enemy, 0x76)); }
            full = !empty;
        }
        assert.ok(hurt, `${name}: hurts the enemy (${touches} touches)`);
        assert.strictEqual(word(at(DOG, 0x2a)), hp, `${name}: the Dog is not`);
        console.log(`  ✓ ${name} hurts by touch (${hurt} HP, touch ${touches})`);
    }

    // The Boy's colors: the palette in his record, under every way the game chooses it.
    const COLOR = 0x7e0a2f, WEAPON = 0x7e0aba, REQUEST = 0x7e2441, FORM = 0x7e2443, PACIFIED = 0x7e23bf, SCRIPT = 0x7e23cd, LOADED = 0x7e1434;
    const poke = (a: number, v: number) => { core._writeMemory(a, v & 0xff); core._writeMemory(a + 1, v >> 8); };
    const colorOf = (id: number) => busU16(vanilla, 0x8eb678 + 74 * id + 9), bad = colorOf(58);
    const weaponColor = (w: number) => busU16(vanilla, 0xc40000 + busU16(vanilla, 0xc43874 + w) + 4);
    const bodies = vanillaSetup();
    bodies.members[0].forms[1] = 'char:58';
    start(bodies, 1);
    assert.strictEqual(word(COLOR), bad, 'armed');
    for (const w of [2, 0x10, 0x18]) { poke(REQUEST, w); run(20); assert.strictEqual(word(WEAPON), w); assert.strictEqual(word(COLOR), bad, `weapon ${w}`); }
    poke(FORM, 6); run(20); assert.strictEqual(word(COLOR), weaponColor(0x18), "another act: the weapon's colors");
    poke(FORM, 2); run(20); assert.strictEqual(word(COLOR), bad, 'back again');
    poke(REQUEST, 0xffff); run(20);
    assert.strictEqual(word(WEAPON), 0); assert.strictEqual(word(PACIFIED) & 0xff, 1); assert.strictEqual(word(COLOR), bad, 'unarmed');
    poke(FORM, 6); run(20); assert.strictEqual(word(COLOR), colorOf(0), 'unarmed in another act');
    poke(FORM, 2); run(20); assert.strictEqual(word(COLOR), bad);
    poke(SCRIPT, 0x40); poke(LOADED, 0xffff); run(20); assert.strictEqual(word(COLOR), 0xa7cb + 0x40, "a script's palette comes first");
    const from = spot(BOY); run(40, LEFT); run(40, 0x0400); assert.notDeepStrictEqual(spot(BOY), from, 'he still walks');
    console.log("  ✓ the Boy's colors");

    // Another body is a look and the slide of its attack. Without a slide, the same pad gives the same steps, swings and animation scripts, and none of his pictures.
    const plays = (form: string, bodySpeed = false) => {
        const t = { ...vanillaSetup(), bodySpeed }, out: number[][] = [], shown = new Set<number>();
        t.members[0].forms[1] = form;
        start(t, 1);
        for (const [n, pad] of [[30, LEFT], [30, 0x0400], [30, RIGHT | MASK.a], [30, 0], [4, MASK.b], [40, 0], [120, MASK.b], [60, 0], [1500, 0]]) {
            for (let i = 0; i < n; i++) { run(1, pad); const p = at(BOY, 6); shown.add(core.readMemory(p + 2) << 16 | word(p)); }
            out.push([...spot(BOY), word(at(BOY, 3)), word(at(BOY, 0x2e))]);
        }
        const own = [...shown].filter((p) => p >= 0xca0003 && p <= 0xcb17dc).length;
        return { out, own, kinds: shown.size };
    };
    const himself = plays('boy'), still = plays('char:' + STILL);
    assert.deepStrictEqual(still.out, himself.out, 'a body without a slide plays as the Boy');
    assert.ok(himself.own > 10 && still.own === 0 && still.kinds > 10, `pictures: ${JSON.stringify([himself.own, still.own, still.kinds])}`);
    assert.strictEqual(word(COLOR), colorOf(STILL));
    console.log('  ✓ the Boy in another body');

    // The body's walking speed: the same walk down covers what the body's own walk would.
    const DOWN = 0x0400, walkOf = (id: number) => busU16(vanilla, 0x8eb678 + 74 * id + 0x34);
    const walked = (form: string, bodySpeed: boolean) => {
        const t = { ...vanillaSetup(), bodySpeed };
        t.members[0].forms[1] = form;
        start(t, 1);
        run(8, DOWN);
        const y0 = spot(BOY)[1]; run(40, DOWN); return spot(BOY)[1] - y0;
    };
    const own = walked('boy', true), slow = 4, want = walkStep(vanilla, walkOf(slow), 0), got = walked('char:' + slow, true);
    assert.strictEqual(walked('char:' + slow, false), own, "with the Boy's speed a body walks as he does");
    assert.ok(want < 4 && Math.abs(got - 40 * want / 4) <= 3, `a step of ${want}: ${got} px in 40 frames, the Boy ${own}`);
    assert.strictEqual(walked('char:23', true), own, 'a body without a walking step leaves him his own');
    console.log(`  ✓ the body's walking speed (${got} px against his ${own})`);

    // Running (the Jaguar Ring held, A in configuration 1): the body runs faster than it walks by as much as the Boy does; no running keeps its walk.
    const ran = (form: string, bodySpeed: boolean, bodyRuns: boolean) => {
        const t = { ...vanillaSetup(), bodySpeed, bodyRuns };
        t.members[0].forms[1] = form;
        start(t, 1);
        poke(0x7e2262, word(0x7e2262) | 0x0002);
        run(8, DOWN);
        const y0 = spot(BOY)[1]; run(12, DOWN | MASK.a); return spot(BOY)[1] - y0;
    };
    const boyRun = ran('boy', true, true), bodyRun = ran('char:' + slow, true, true), purist = ran('char:' + slow, true, false);
    assert.ok(boyRun > own * 12 / 40 * 1.3, `the Boy runs: ${boyRun} px in 12 frames, walks ${own} in 40`);
    assert.ok(Math.abs(purist - got * 12 / 40) <= 2, `no running: the body's walk (${purist} px in 12 frames, ${got} in 40)`);
    assert.ok(Math.abs(bodyRun / purist - boyRun / (own * 12 / 40)) < 0.45, `the body runs as much faster: ${bodyRun} against ${purist}; the Boy ${boyRun} against ${own * 12 / 40}`);
    console.log(`  ✓ the body's run (${bodyRun} px against its walk ${purist}; the Boy ${boyRun})`);

    // A body that slides in its attack slides him too: once per swing, every swing, along his facing.
    const slides = (form: string, pad: number): number[] => {
        const t = vanillaSetup();
        t.members[0].forms[1] = form;
        start(t, 1);
        poke(REQUEST, 2); run(60);
        run(6, pad); run(40);
        return [0, 1, 2].map(() => { const [x, y] = spot(BOY); run(4, MASK.b); run(76); const [x2, y2] = spot(BOY); return Math.abs(x2 - x) + Math.abs(y2 - y); });
    };
    for (const pad of [RIGHT, 0x0400]) {
        assert.deepStrictEqual(slides('boy', pad), [0, 0, 0], 'his own swing with this sword stands still');
        for (const d of slides('char:56', pad)) assert.ok(d >= 12 && d <= 22, `the Oglin slides, once: ${d}`);
    }
    console.log('  ✓ the Oglin slides into his attack');

    const s: any = vanillaSetup();
    Object.assign(s.members[0].buttons, { select: 'none', start: 'camera', y: 'none', l: 'ownRing' });
    start(s, 1);
    tap(MASK.select); assert.strictEqual(word(CONTROLLED), BOY, 'Select does nothing');
    tap(MASK.start); assert.strictEqual(word(CONTROLLED), DOG, 'Start takes control');
    tap(MASK.start); assert.strictEqual(word(CONTROLLED), BOY);
    tap(MASK.y); assert.strictEqual(word(RING), 0, 'Y opens nothing');
    tap(MASK.l); assert.notStrictEqual(word(RING), 0, 'L opens the ring');
    s.members[0].rings = [];
    start(s, 1);
    tap(MASK.l); assert.strictEqual(word(RING), 0, 'every ring locked: none opens');
    console.log('  ✓ buttons and rings');
    twoPlayers({ core, word, start, boot });
}

type Deck = { core: any; word: (a: number) => number; start: (setup: object, act: number) => void; boot: (setup: object, act: number, play?: object) => void };
/** Two controllers: player 2 plays from the start, walk apart, each ring its own pad, hand to the AI, loot by the rule. */
function twoPlayers({ core, word, start, boot }: Deck): void {
    const CTX = 0x7e0000 + TWO_PLAYERS_RAM.ctx, P2 = 0x7e0000 + TWO_PLAYERS_RAM.p2, UP = 0x0800;
    const run = (n: number, one = 0, two = 0) => { for (let i = 0; i < n; i++) { core._setJoypadInput(one); core._setJoypadInput2(two); core._mainLoop(); } };
    const x = (e: number) => word(0x7e0000 + e + 0x1a);
    const poke = (a: number, v: number) => { core._writeMemory(0x7e0000 + a, v & 0xff); core._writeMemory(0x7e0001 + a, v >> 8); };
    // Player 2 plays the Dog from the first field frame: nobody presses anything to join.
    const join = () => assert.strictEqual(word(P2), DOG, 'player 2 plays the Dog from the start');
    // Two boys share everything here (the preset has it all apart); each test names what it wants apart.
    const preset = (id: string) => ({ ...PRESETS.find((p: { id: string }) => p.id === id).make(), own: [] });
    // Select takes the camera, and the partner steers the menu X opens; pad 2 hands the Dog to the AI with Start (its AI button then).
    const camera = (s: { rules: object }) => { const out = withSelect(withRuleSet(s, 'custom'), 'camera'); out.rules.partner = 'handOver'; out.members[1].buttons.start = 'ai'; return out; };
    const toAi2 = (button = MASK.select) => { run(5, 0, button); run(40); };

    start(preset('coop'), 1);
    join();
    let boy = x(BOY), dog = x(DOG);
    run(16, LEFT, RIGHT);
    assert.ok(x(BOY) < boy && x(DOG) > dog, 'they walk apart at once');
    run(20);
    run(5, 0, MASK.y); run(60);
    assert.notStrictEqual(word(RING), 0, 'player 2 opens a ring'); assert.strictEqual(word(CTX), 4);
    run(5, MASK.y); run(60);
    assert.strictEqual(word(CTX), 4, "player 1's Y does not close it");
    run(5, 0, MASK.y); run(80);
    assert.strictEqual(word(CTX), 0, "player 2's does");
    // The partner button: the partner's menu, with the partner's pad; inside it, back again.
    const OWNER = 0x7e05a7, ring = () => [word(OWNER), word(CTX)];
    start(camera(preset('coop')), 1);
    join();
    run(5, MASK.x); run(60);
    assert.deepStrictEqual(ring(), [DOG, 4], "player 1's X opens the Dog's menu for player 2");
    run(5, MASK.y); run(60);
    assert.deepStrictEqual(ring(), [DOG, 4], "player 1's pad does nothing in it");
    run(5, 0, MASK.x); run(60);
    assert.deepStrictEqual(ring(), [BOY, 2], "player 2's X hands over to the Boy's and player 1");
    run(5, MASK.y); run(80);
    assert.strictEqual(word(CTX), 0, 'closed');
    toAi2(MASK.start);
    assert.strictEqual(word(P2), 0, 'a tap of its AI button hands the Dog to the AI: no swap');
    run(5, MASK.x); run(60);
    assert.deepStrictEqual([word(CTX), word(OWNER)], [0, DOG], "with the AI as the partner, X opens the partner's menu; alone, the game's own pad steers it");
    const partner = (rule: string, rings = 'role') => {
        const s = preset('coop');
        Object.assign(s.rules, { partner: rule, rings });
        return s;
    };
    start(partner('steer', 'everyone'), 1);
    join();
    run(5, MASK.x); run(60);
    assert.deepStrictEqual(ring(), [DOG, 2], 'You steer: X opens the other one, with the own pad');
    start(partner('boyOnly'), 1);
    join();
    run(5, MASK.x); run(60);
    assert.strictEqual(word(CTX), 0, "Only the Boy's: player 1's X does not open the Dog's menu");
    run(5, MASK.y); run(60); run(5, MASK.x); run(60);
    assert.deepStrictEqual(ring(), [BOY, 2], 'nor from inside the own one');
    start(partner('nothing'), 1);
    join();
    run(5, MASK.x); run(60); run(5, 0, MASK.x); run(60);
    assert.strictEqual(word(CTX), 0, 'Nothing: X is dead');
    console.log('  ✓ two players: both from the start, walk, rings, the AI');

    const AI1V = 0x7e0000 + TWO_PLAYERS_RAM.ai1;
    // The Vanilla rule set, the least code: player 1 the Boy, player 2 the Dog from the start; Select toggles the own
    // character and the AI, nobody switches; Start does nothing; X opens the partner's menu for the own pad.
    start(withRuleSet(preset('coop'), 'vanilla'), 1);
    join();
    assert.strictEqual(word(CONTROLLED), BOY, 'Vanilla: the camera with player 1');
    run(5, MASK.start); run(5, 0, MASK.start); run(40);
    assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, BOY], 'Vanilla: Start does nothing');
    run(5, MASK.x); run(60);
    assert.deepStrictEqual(ring(), [DOG, 4], "Vanilla: player 1's X opens the Dog's menu, steered by player 2");
    run(5, 0, MASK.y); run(80);
    assert.strictEqual(word(CTX), 0, 'and player 2 closes it');
    run(3, 0, LEFT); run(4); run(5, 0, MASK.start); run(40);
    assert.strictEqual(word(P2), DOG, 'Start while walking does nothing: no swap, nobody leaves');
    assert.strictEqual(word(CONTROLLED), BOY, 'camera stays on player 1');
    run(5, MASK.select | LEFT); run(60);
    assert.strictEqual(word(CONTROLLED), BOY, "player 1's Select with a direction held does nothing, as the game's own");
    run(5, 0, MASK.select | LEFT); run(40);
    assert.strictEqual(word(P2), DOG, "player 2's Select with a direction held does not leave");
    // The game's matcher fires when the pad becomes Select alone: Select pressed on a held direction counts once it is let go.
    run(3, LEFT); run(3, LEFT | MASK.select); run(5, MASK.select); run(60);
    assert.strictEqual(word(AI1V), 1, "Select pressed while a direction is held, then the direction let go: the Boy goes to the AI");
    run(5, MASK.select); run(60);
    assert.strictEqual(word(AI1V), 0, 'and back');
    core._writeMemory(CONTROLLED, DOG & 0xff); core._writeMemory(CONTROLLED + 1, DOG >> 8); run(10);
    assert.strictEqual(word(CONTROLLED), BOY, 'the camera is back on the Boy as soon as both play (Camera: Boy)');
    run(3, LEFT); run(1); run(5, MASK.select); run(60);
    assert.strictEqual(word(CONTROLLED), DOG, "a direction tapped and let go, then Select: the Boy goes to the AI, player 2 leads");
    // Camera: Boy keeps the camera on the Boy while the AI has him: the Dog put far off does not pull it.
    const CAMERA_X = 0x7e00bf, viewX = word(CAMERA_X), dogX = x(DOG);
    assert.ok(Math.abs(x(BOY) - (viewX + 128)) < 96, `the camera is on the Boy (${viewX}, Boy ${x(BOY)})`);
    poke(DOG + 0x1a, dogX + 300); run(10);
    assert.ok(Math.abs(word(CAMERA_X) - viewX) < 8, `and stays with him while the Dog is 300 px away (${viewX} → ${word(CAMERA_X)})`);
    poke(DOG + 0x1a, dogX); run(20);
    run(5, MASK.select); run(60);
    assert.strictEqual(word(CONTROLLED), BOY, 'and the next takes him back');
    run(3, 0, LEFT); run(1); run(1, 0, MASK.select); run(40);
    assert.strictEqual(word(P2), 0, "player 2: a direction let go, then Select right after hands the Dog to the AI");
    assert.strictEqual(word(CONTROLLED), BOY, 'camera stays on player 1');
    // Independent: player 1's Select hands the Boy over while the Dog is the AI's, and player 2 takes the Dog back meanwhile.
    run(5, MASK.select); run(60);
    assert.strictEqual(word(AI1V), 1, "player 1's Select hands the Boy to the AI although player 2's Dog is the AI's");
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(AI1V), word(CONTROLLED)], [DOG, 1, DOG], "player 2 takes the Dog back: player 1's Boy stays with the AI, the camera goes to player 2");
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(AI1V), word(CONTROLLED)], [DOG, 0, BOY], "player 1 takes the Boy back");
    // Player 1 first, then player 2: the camera went to the Dog and stayed there. Player 1's Select must bring back the Boy, never the Dog.
    run(5, MASK.select); run(60); run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(AI1V)], [0, 1], 'both handed over: the AI has both');
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(AI1V), word(CONTROLLED)], [0, 0, BOY], "player 1's Select takes the Boy, not the Dog that had the camera");
    const boyAt = x(BOY);
    run(30, LEFT);
    assert.ok(x(BOY) < boyAt, 'pad 1 walks the Boy');
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(AI1V)], [DOG, 0], 'and player 2 takes the Dog back');
    console.log('  ✓ two players: the Vanilla rule set');

    // A scene that leaves a character out (PARTY_UNAVAILABLE $2261: bit 1 the Boy, bit 0 the Dog; Ivor's maze, the
    // pyramid): the camera is never with it, and its player's Select hands nothing over. Only the flag is set here.
    const AWAY = 0x7e2261, away = (bits: number) => { core._writeMemory(AWAY, (core.readMemory(AWAY) & ~3) | bits); run(10); };
    away(2);
    assert.strictEqual(word(CONTROLLED), DOG, 'the Boy left out: the Dog leads, Camera: Boy notwithstanding');
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [0, DOG], "player 1's Select hands nobody over and leaves the camera");
    away(0);
    assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back: the camera is back on him (Camera: Boy)');
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [1, DOG], 'the Boy to the AI: the Dog leads');
    away(1);
    // Player 1's Select does not depend on the Dog (owner, 2026-12-21): only it takes the Boy back, and it hands him over with the Dog out.
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [1, BOY], 'the Dog left out meanwhile: the Boy leads, and the AI keeps him');
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [0, BOY], "player 1's Select takes him back");
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [1, BOY], "the Dog left out: player 1's Select still hands the Boy to the AI, who keeps the lead");
    const handedAt = x(BOY);
    run(40, LEFT);
    assert.ok(x(BOY) > handedAt - 24, `pad 1 does not walk him left (${handedAt} → ${x(BOY)})`);
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED)], [0, BOY], 'and the next Select takes him back');
    run(5, 0, MASK.select); run(60);
    assert.strictEqual(word(P2), DOG, "player 2's Select hands nothing over");
    away(0);
    console.log('  ✓ two players: the camera never stays with a character a scene left out');

    // Everscript's `active`: player 1's character while both are in, whoever started the script; player 2's only when a scene
    // left player 1's out, or while a scene put it in control (opcode $98). The three operand hooks are run on the
    // interpreter, on this frame's WRAM: active, inactive, and whether `camera_on_dog` holds.
    const SCENE_LEAD = 0x7e0000 + TWO_PLAYERS_RAM.sceneLead;
    const seen = (): [number, number, boolean] => {
        const bus = new SnesBus(built);
        for (let a = 0; a < 0x20000; a++) bus.wram[a] = core.readMemory(0x7e0000 + a);
        const ask = (site: number) => {
            const cpu = new Cpu65816(bus), to = bus.read(site + 1) | bus.read(site + 2) << 8 | bus.read(site + 3) << 16;
            assert.strictEqual(bus.read(site), 0x22, `a jsl at $${site.toString(16)}`);
            Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
            cpu.call(to);
            return { arg: bus.wram[2] | bus.wram[3] << 8, z: (cpu.p & 2) !== 0 };
        };
        return [ask(0x8cef34).arg, ask(0x8cef3e).arg, ask(0x8cef5e).z];
    };
    assert.deepStrictEqual(seen(), [BOY, DOG, false], 'both in: the Boy is active, the Dog inactive');
    run(5, 0, MASK.y); run(40);
    assert.deepStrictEqual([word(CTX), ...seen()], [4, BOY, DOG, false], "player 2 acts (its ring open): still the Boy");
    run(5, 0, MASK.y); run(80);
    run(5, MASK.select); run(60);
    assert.deepStrictEqual([word(AI1V), word(CONTROLLED), ...seen()], [1, DOG, BOY, DOG, false], 'the AI has the Boy, the Dog leads: still the Boy');
    run(5, MASK.select); run(60);
    away(2);
    assert.deepStrictEqual(seen(), [DOG, BOY, true], 'the Boy left out: the Dog');
    away(0);
    core._writeMemory(SCENE_LEAD, DOG & 0xff); core._writeMemory(SCENE_LEAD + 1, DOG >> 8);
    core._writeMemory(CONTROLLED, DOG & 0xff); core._writeMemory(CONTROLLED + 1, DOG >> 8);
    assert.deepStrictEqual(seen(), [DOG, BOY, true], 'a scene put the Dog in control and it leads: the Dog, so player_control(inactive()) gives the Boy back');
    core._writeMemory(CONTROLLED, BOY & 0xff); core._writeMemory(CONTROLLED + 1, BOY >> 8);
    assert.deepStrictEqual(seen(), [BOY, DOG, false], 'once the Boy leads again: the Boy');
    core._writeMemory(SCENE_LEAD, 0); core._writeMemory(SCENE_LEAD + 1, 0);
    console.log('  ✓ two players: scripts see player 1 as active');

    // Only the Dog in, and player 2 hands it to the AI: nobody plays; it keeps the camera and `active` and stands, and pad 1
    // steers nothing. Player 2's Select takes it back.
    away(2);
    const walks = (pad: number) => { const [x0, y0] = [x(DOG), word(0x7e0000 + DOG + 0x1c)]; run(40, 0, pad); run(10); return Math.abs(x(DOG) - x0) + Math.abs(word(0x7e0000 + DOG + 0x1c) - y0); };
    assert.ok(walks(RIGHT) > 20, 'only the Dog in: player 2 walks it');
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(CONTROLLED), seen()[0]], [0, DOG, DOG], 'handed over: the Dog keeps the camera and active');
    const stood = x(DOG);
    run(60, LEFT);
    assert.ok(Math.abs(x(DOG) - stood) < 4, `pad 1 does not move it (${stood} → ${x(DOG)})`);
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, DOG], 'player 2 takes it back');
    assert.ok(walks(LEFT) > 20, 'and walks it again');
    away(0);
    assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back: his camera again');
    // The Boy comes back while the AI still has the Dog: player 1's pad gets the Boy, never player 2's Dog.
    away(2);
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(CONTROLLED)], [0, DOG], 'only the Dog, handed over');
    away(0);
    assert.strictEqual(word(CONTROLLED), BOY, 'the Boy back while the AI has the Dog: the Boy leads');
    const boyX = x(BOY);
    run(30, RIGHT); run(10);
    assert.ok(Math.abs(x(BOY) - boyX) > 10, `pad 1 walks the Boy (${boyX} → ${x(BOY)})`);
    run(5, 0, MASK.select); run(60);
    assert.deepStrictEqual([word(P2), word(CONTROLLED)], [DOG, BOY], 'player 2 takes the Dog back; the camera stays on the Boy');
    console.log('  ✓ two players: only the Dog in, handed to the AI: nobody plays it');

    // The 8-cast: while the Boy casts, only the Dog's X opens his menu again. Heal, until all 8 effect slots are in use.
    // `opens` presses the ring button, `steers` chooses the spell.
    const casts = (rule: string, opens: number, steers: number, button: number) => {
        start(partner(rule), 1);
        join();
        const as = (player: number) => (n: number, pad: number) => (player === 2 ? run(n, 0, pad) : run(n, pad)), mine = as(steers);
        const open = () => (word(RING) & 0x8000) !== 0;
        // The start's "no damage" bit hides the party from healing spells.
        for (const e of [BOY, DOG]) poke(e + 0x10, word(0x7e0010 + e) & ~2);
        let opened = 0;
        for (let k = 0; k < 8; k++) {
            as(opens)(3, button);
            for (let i = 0; i < 20 && !open(); i++) mine(1, 0);
            if (!open()) continue;
            assert.strictEqual(word(OWNER), BOY);
            mine(30, 0);
            if (!opened++) for (let i = 0; i < 3; i++) { mine(5, UP); mine(45, 0); }
            mine(4, MASK.b); mine(25, 0); mine(4, MASK.b);
            for (let i = 0; i < 60 && open(); i++) mine(1, 0);
        }
        return [opened, [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => word(0x7e3364 + 0x40 * i + 0x14)).length];
    };
    assert.deepStrictEqual(casts('handOver', 2, 1, MASK.x), [8, 8], "the Dog's player calls the menu up, the Boy's casts: eight spells");
    assert.deepStrictEqual(casts('boyOnly', 2, 2, MASK.x), [8, 8], "the Dog's player stacks eight spells of the Boy's alone");
    assert.strictEqual(casts('handOver', 1, 1, MASK.y)[0], 1, "the Boy's own button waits for his cast");
    console.log('  ✓ two players: the 8-cast');

    // Doors: Act 2's start is beside one at x < 32, y 128-192 ($12F), where the camera's character is not.
    const DOOR = 0x7e0adb, HERE = STARTS[2].room, LATCH = 0x7e0000 + TWO_PLAYERS_RAM.latch;
    start(preset('coop'), 2);
    join();
    for (let i = 0; i < 200 && word(DOOR) === HERE; i++) run(1, 0, LEFT);
    assert.notStrictEqual(word(DOOR), HERE, 'player 2 walks through a door');
    const there = word(DOOR);
    run(400);
    assert.strictEqual(word(DOOR), there, 'and nobody is thrown back');
    assert.deepStrictEqual([word(CONTROLLED), word(P2), word(CTX)], [BOY, DOG, 0], 'player 1 keeps the camera');
    // Handed to the AI and put into the door's box: the AI sets nothing off, as in the game.
    start(preset('coop'), 2);
    join();
    toAi2(); 
    assert.strictEqual(word(P2), 0, 'handed over at once');
    poke(DOG + 0x1a, 16); poke(DOG + 0x1c, 160);
    run(150);
    assert.strictEqual(word(DOOR), HERE, 'the door stays shut');
    console.log('  ✓ two players: doors, and handing over to the AI');

    // The raptors' scene in Act 1: player 2 walks into it, so it holds both and only player 2's B turns its page.
    const held = () => [BOY, DOG].map((e) => word(0x7e0010 + e) & 0x20);
    start(preset('coop'), 1);
    join();
    run(500, 0, UP);
    assert.deepStrictEqual(held(), [0x20, 0x20], 'the scene holds both');
    for (let i = 0; i < 4; i++) { run(5, MASK.b); run(60); }
    assert.deepStrictEqual(held(), [0x20, 0x20], "player 1's B does nothing in it");
    run(5, 0, MASK.b); run(60);
    assert.deepStrictEqual(held(), [0, 0], "player 2's does");
    console.log('  ✓ two players: a scene answers to who set it off');

    // Off the screen: east, where the Act 2 room goes on.
    const along = () => (x(DOG) - word(0x7e2401)) << 16 >> 16;
    for (const leash of [false, true]) {
        start({ ...camera(preset('coop')), leash }, 2);
        join();
        let farthest = 0;
        for (let i = 0; i < 400; i++) { run(1, 0, RIGHT); farthest = Math.max(farthest, along()); }
        if (leash) { assert.ok(farthest < 290, `walked back (${farthest})`); continue; }
        assert.ok(farthest > 400, `walks on off screen (${farthest})`);
        run(5, 0, MASK.select); run(120);
        assert.ok(word(CONTROLLED) === DOG && along() < 256, 'Select brings the camera over');
    }
    console.log('  ✓ two players: off the screen');

    // The Default rule set: Select hands the own character to the AI and takes it back; nobody switches.
    const AI1 = 0x7e0000 + TWO_PLAYERS_RAM.ai1;
    start(preset('coop'), 2);
    join();
    run(5, MASK.select); run(40);
    assert.deepStrictEqual([word(AI1), word(CONTROLLED), word(P2)], [1, DOG, DOG], "player 1's Select: the AI has the Boy, player 2 the camera");
    // Right, down, right: the AI only follows once the Dog is about 100 px off, and a straight walk right ends on a
    // wall near x 144 when a few cycles move the engine's spare-time work (any change of the patch can do that).
    boy = x(BOY);
    const boyY = word(0x7e0000 + BOY + 0x1c);
    run(80, 0, RIGHT); run(60, 0, 0x0400); run(60, 0, RIGHT); run(150);
    assert.ok(x(BOY) - boy + Math.abs(word(0x7e0000 + BOY + 0x1c) - boyY) > 40, `the Boy follows the Dog (${boy} → ${x(BOY)})`);
    boy = x(BOY);
    run(60, LEFT);
    assert.ok(Math.abs(x(BOY) - boy) < 24, "player 1's pad does not move him");
    run(5, MASK.select); run(40);
    assert.strictEqual(word(AI1), 0, 'Select again takes him back');
    boy = x(BOY);
    run(40, LEFT);
    assert.ok(x(BOY) < boy - 20, `and player 1 walks him (${boy} → ${x(BOY)})`);
    assert.strictEqual(word(CONTROLLED), BOY, 'and the camera is back with player 1: nobody switched characters');
    run(5, MASK.select); run(40);
    run(5, 0, MASK.select); run(40);
    assert.deepStrictEqual([word(P2), word(AI1)], [0, 1], "player 2's Select hands the Dog to the AI: player 1's Boy stays with the AI, independent");
    run(5, MASK.select); run(40);
    assert.strictEqual(word(AI1), 0, "player 1's Select takes the Boy back while the Dog is the AI's");
    console.log('  ✓ two players: Select hands the own character to the AI');

    // A gourd north of (392, 215) in the Act 1 room; what it gives are ingredients ($22FF, a byte each).
    const bag = () => { let n = 0; for (let a = 0x7e22ff; a < 0x7e231d; a++) n += core.readMemory(a); return n; };
    const loots = (rule: string, who: number, player: number) => {
        const s = preset('coop');
        s.rules.loot = rule;
        // Player 1 on the Dog: the setup says so (FIRST_IS_DOG), as nobody switches characters; player 2 plays the Boy.
        if ((who === DOG) !== (player === 2)) s.members.reverse();
        start(s, 1);
        assert.strictEqual(word(P2), (who === DOG) !== (player === 2) ? BOY : DOG, 'player 2 plays from the start');
        const mine = (n: number, pad: number) => (player === 2 ? run(n, 0, pad) : run(n, pad));
        const lead = word(CONTROLLED), other = who === BOY ? DOG : BOY;
        poke(lead + 0x1a, lead === who ? 392 : 340); poke(lead + 0x1c, 215); run(150);
        poke(who + 0x1a, 392); poke(who + 0x1c, 215); poke(other + 0x1a, 340); poke(other + 0x1c, 215); run(10);
        mine(40, UP); run(3);
        const before = bag();
        mine(5, MASK.b); run(160);
        return bag() > before;
    };
    assert.deepStrictEqual([loots('role', BOY, 1), loots('role', DOG, 2), loots('role', DOG, 1)], [true, false, false]);
    assert.deepStrictEqual([loots('player', DOG, 1), loots('player', BOY, 2)], [true, false]);
    assert.ok(loots('everyone', DOG, 2));
    console.log('  ✓ two players: loot by the rule');

    // LOOT_HANDOVER: B on the gourd, then Select alone on the next frame, before the loot script asks "is it the Boy?". The
    // game's own Select gives the Dog control in that window: its empty pickup (item staged at $2391, gourd shut, bag as it was).
    const STAGED = 0x7e2391;
    const handOver = (on: boolean) => {
        const s = withRuleSet(preset('coop'), 'vanilla');
        s.lootHandOver = on;
        start(s, 1);
        poke(BOY + 0x1a, 392); poke(BOY + 0x1c, 215); poke(DOG + 0x1a, 340); poke(DOG + 0x1c, 215); run(150);
        poke(BOY + 0x1a, 392); poke(BOY + 0x1c, 215); poke(DOG + 0x1a, 340); poke(DOG + 0x1c, 215); run(10);
        run(40, UP); run(3);
        const before = bag();
        run(1, MASK.b); run(1, MASK.select); run(200);
        return [bag() - before, core.readMemory(STAGED)];
    };
    assert.deepStrictEqual(handOver(true), [0, 1], 'Select right after B: the Dog loots, as in the game: nothing in the bag, the item staged');
    assert.deepStrictEqual(handOver(false), [1, 1], 'the option off: the Boy who opened it loots');
    console.log('  ✓ two players: Select during a loot hands it to the other character');

    // A script B started means the character that pressed it by `active`, and, as in the game, the other one when Select hands the presser to the AI the very next frame (the stamp in the
    // slot, one word after its player): the Dog's player's talk is the Dog's, the Boy's is the Boy's even when player 1's Select hands him
    // to the AI at once. The gourd stands in for a talk: all three start through the same B.
    const SLOTS = 0x7e0000 + TWO_PLAYERS_RAM.slots, TALKER = 0x7e0000 + TWO_PLAYERS_RAM.talker;
    const stamps = (player: number, select: boolean) => {
        const s = withRuleSet(preset('coop'), 'vanilla');
        s.rules.loot = 'everyone';
        start(s, 1);
        poke(BOY + 0x1a, 392); poke(BOY + 0x1c, 215); poke(DOG + 0x1a, 340); poke(DOG + 0x1c, 215); run(150);
        poke(BOY + 0x1a, 392); poke(BOY + 0x1c, 215); poke(DOG + 0x1a, 392); poke(DOG + 0x1c, 215); run(10);
        if (player === 1) poke(DOG + 0x1a, 340); else poke(BOY + 0x1a, 340);
        run(10);
        const mine = (n: number, pad: number) => (player === 2 ? run(n, 0, pad) : run(n, pad));
        mine(40, UP); run(3);
        let stamp = 0, active = 0;
        const look = () => {
            for (let i = 0; i < 20 && !stamp; i++) {
                const w = word(SLOTS + 0x4f * i + 2);
                if (w) { stamp = w; poke(0x7e, 0x28fc + 0x4f * i); poke(0x82, 0); poke(0x84, 0); active = seen()[0]; } // the script's turn, as a talk (not the loot scripts' own rule): `active` as it asks
            }
        };
        mine(1, MASK.b); look();
        if (select) mine(1, MASK.select);
        for (let i = 0; i < 20; i++) { run(1); look(); }
        return [stamp, active, word(TALKER)];
    };
    assert.deepStrictEqual(stamps(1, false), [BOY, BOY, 0], "player 1's B: the Boy's script, the mark used up");
    assert.deepStrictEqual(stamps(2, false), [DOG, DOG, 0], "player 2's B: the Dog's");
    assert.deepStrictEqual(stamps(1, true), [BOY, DOG, 0], "B, then player 1's Select alone the next frame: the script means the Dog, as the game's glitch");
    assert.deepStrictEqual(stamps(2, true), [DOG, BOY, 0], "and player 2's: the Boy");
    console.log('  ✓ two players: a script B started is its presser\'s');

    // Two boys (SECOND_BOY_WEAPON, SECOND_BOY_COLORS, SECOND_BOY_CASTS): the second, in the Dog's records, holds the Boy's weapon and wears its colours; a formula is
    // cast by the boy whose player steers the ring. Stats records: the Boy's $0A26, the Dog's $0A70 (+$09 palette, +$32-+$40 animations, +$48 dodge).
    const arms = (stats: number) => [0x09, ...Array.from({ length: 8 }, (_, i) => 0x32 + 2 * i), 0x48].map((f) => word(0x7e0000 + stats + f));
    start(preset('boys'), 1);
    join();
    for (const w of [2, 0x0a, 0x12, 0x1a]) {
        poke(0x2441, w); run(30);
        assert.deepStrictEqual(arms(0x0a70), arms(0x0a26), `weapon ${w}: the second boy's animations and colours are the Boy's`);
    }
    const castBy = (player: number, setup: object = preset('boys'), prepare?: () => void) => {
        start(setup, 1);
        join();
        poke(BOY + 0x1a, 232); poke(BOY + 0x1c, 300); poke(DOG + 0x1a, 272); poke(DOG + 0x1c, 300); run(60);
        prepare?.();
        for (const e of [BOY, DOG]) poke(e + 0x10, word(0x7e0010 + e) & ~2);
        poke(BOY + 0x2a, 10);
        const mine = (n: number, pad: number, each?: () => void) => { for (let i = 0; i < n; i++) { run(1, player === 1 ? pad : 0, player === 2 ? pad : 0); each?.(); } };
        const open = () => (word(RING) & 0x8000) !== 0;
        mine(3, MASK.y); for (let i = 0; i < 20 && !open(); i++) run(1);
        assert.strictEqual(word(OWNER), BOY, "both boys open the Boy's ring");
        mine(30, 0);
        for (let i = 0; i < 3; i++) { mine(5, UP); mine(45, 0); }
        let casting = 0;
        const pose = () => { casting |= (word(0x7e0016 + BOY) & 0x20 ? 1 : 0) | (word(0x7e0016 + DOG) & 0x20 ? 2 : 0); };
        mine(4, MASK.b, pose); mine(25, 0, pose); mine(4, MASK.b, pose); mine(300, 0, pose);
        return [casting, word(OWNER), word(0x7e0000 + BOY + 0x2a) > 10];
    };
    assert.deepStrictEqual(castBy(2), [2, DOG, true], "player 2's Heal: the second boy casts it, on the Boy");
    assert.deepStrictEqual(castBy(1), [1, BOY, true], "player 1's: the Boy casts it");
    console.log('  ✓ two players: two boys, one weapon, each casts his own');

    // Each boy's own alchemy ring (OWN_ALCHEMY_RING, struct Second at $7E:AE50: .ring 9 bytes, .ring_in +$09). The menu that
    // edits the ring is stood in for by writing ALCHEMY_RING while player 2's ring is open.
    const ALCH = 0x7e0ad2, SECOND_RING = 0x7eae50, RING_IN = 0x7eae59;
    const slots = (at: number) => Array.from({ length: 9 }, (_, i) => core.readMemory(at + i));
    const ownRing = { ...preset('boys'), own: ['ring'] };
    const toggle = (player: number, open: boolean) => {
        run(5, player === 1 ? MASK.y : 0, player === 2 ? MASK.y : 0);
        run(80);
        assert.strictEqual(word(CTX), open ? 2 * player : 0, `player ${player}'s ring ${open ? 'opens' : 'closes'}`);
    };
    // The Boy's ring opened by the second boy's player opens around him (SECOND_BOY_RING): its origin and the camera's second character.
    const ORIGIN_X = 0x7e0615, CAMERA_SECOND = 0x7e143a;
    const picture = (name: string) => {
        const dir = process.env.PARTY_PLAY_SHOT;
        if (!dir) return;
        const { encodePng } = require('../../dist/platform/png');
        const screen = new Uint8Array((globalThis as any).HEAPU8.buffer, core._getScreenBuffer(), 512 * 448 * 4), pixels = new Uint8Array(256 * 224 * 4);
        // The core draws 512 × 448, every pixel doubled: every second pixel of every second row is the picture.
        for (let y = 0; y < 224; y++) for (let x = 0; x < 256; x++) pixels.set(screen.subarray(y * 4096 + x * 8, y * 4096 + x * 8 + 4), y * 1024 + x * 4);
        writeFileSync(`${dir}/${name}.png`, encodePng(256, 224, pixels));
    };
    start(preset('boys'), 1);
    join();
    run(60, LEFT | UP, LEFT | UP); run(10, LEFT, RIGHT); run(60);
    assert.ok(Math.abs(x(DOG) - x(BOY)) > 24, 'the boys stand apart');
    for (const [player, who] of [[2, DOG], [1, BOY]] as const) {
        toggle(player, true);
        picture(`ring-of-player-${player}`);
        assert.deepStrictEqual([word(ORIGIN_X), word(CAMERA_SECOND), word(OWNER)], [x(who), who, BOY], `player ${player}'s ring opens around his boy and stays the Boy's ring`);
        toggle(player, false);
    }
    console.log("  ✓ two players: two boys, each boy's ring opens around him");
    start(ownRing, 1);
    join();
    const first = slots(ALCH);
    toggle(2, true);
    assert.deepStrictEqual([word(RING_IN) & 0xff, slots(ALCH), slots(SECOND_RING)], [1, Array(9).fill(0xff), first], "player 2's first ring: his own, empty (a formula sits on one ring only); the first boy's kept");
    const his = Array(9).fill(0xff); his[0] = first.find((f) => f !== 0xff) ?? 0;
    core._writeMemory(ALCH, his[0]);
    toggle(2, false);
    assert.deepStrictEqual([word(RING_IN) & 0xff, slots(ALCH), slots(SECOND_RING)], [0, first, his], "closed: the first boy's back, the second's kept");
    toggle(1, true);
    assert.deepStrictEqual(slots(ALCH), first, "player 1's ring is the first boy's");
    toggle(1, false);
    toggle(2, true);
    assert.deepStrictEqual(slots(ALCH), his, "player 2's again: the second boy's as he left it");
    toggle(2, false);
    // His ring starts empty: the first boy's formulas go onto his, as an alchemist's menu would put them.
    const giveHim = () => { toggle(2, true); first.forEach((f, i) => core._writeMemory(ALCH + i, f)); toggle(2, false); };
    assert.deepStrictEqual(castBy(2, ownRing, giveHim), [2, DOG, true], "with own rings, player 2's Heal: the second boy casts it");
    assert.deepStrictEqual([word(RING_IN) & 0xff, slots(ALCH)], [0, slots(SECOND_RING)], 'a cast leaves the ring through ring_close: the first boy\'s ring is back');
    console.log('  ✓ two players: two boys, each his own alchemy ring');

    // The build menu's Start button (play-start start_alchemy.asm): the alchemists' selection, run as a script by the player who
    // pressed Start. Player 2's opens with his pad and his ring (God mode: all formulas known); the first formula listed is
    // on the first boy's ring, so B refuses it (alchemy_put); two further down go on his. Player 1's answers player 1.
    {
        const SCRIPT_BUSY = 0x7e1436;
        boot(ownRing, 1, { pick: { start: 'brian', cheats: false, skipIntro: false, god: true, startAlchemy: true }, cheats: cheatMenu() });
        join();
        const first = slots(ALCH);
        run(5, 0, MASK.start); run(80);
        assert.deepStrictEqual([word(SCRIPT_BUSY), word(CTX), slots(ALCH)], [1, 4, Array(9).fill(0xff)], "player 2's Start: the selection, steered by player 2, on his own empty ring");
        run(5, MASK.b); run(60);
        run(5, 0, MASK.b); run(60);
        assert.deepStrictEqual(slots(ALCH), Array(9).fill(0xff), "player 1's B does nothing; player 2's on a formula of the first boy's ring is refused");
        for (let k = 0; k < 3; k++) { run(5, 0, 0x0400); run(30); run(5, 0, MASK.b); run(60); }
        const his = slots(ALCH);
        assert.ok(his.some((f) => f !== 0xff && !first.includes(f)), `further down, formulas go on his ring (${his})`);
        run(5, 0, MASK.y); run(300);
        assert.deepStrictEqual([word(SCRIPT_BUSY), slots(ALCH), slots(SECOND_RING)], [0, first, his], "closed: the first boy's ring back, the second's kept");
        run(5, MASK.start); run(80);
        assert.deepStrictEqual([word(SCRIPT_BUSY), word(CTX), slots(ALCH)], [1, 2, first], "player 1's Start: steered by player 1, on the first boy's ring");
        run(5, MASK.y); run(300);
        const from = [x(BOY), x(DOG)];
        run(40, RIGHT, LEFT);
        assert.ok(x(BOY) !== from[0] && x(DOG) !== from[1], 'both boys walk again');
        console.log("  ✓ two players: Start opens the alchemists' selection for its presser");
    }

    // Each boy's own ingredients and consumables (OWN_INGREDIENTS, OWN_CONSUMABLES: Second.bag at $7E:AE5D, 22 + 8 bytes as the
    // game lays them out from $7E:22FF). His first use takes the first boy's into Second and leaves him an empty bag.
    const BAG = 0x7e22ff, SECOND_BAG = 0x7eae5d, IN = 0x7eae59;
    const bytes = (at: number) => Array.from({ length: 30 }, (_, i) => core.readMemory(at + i));
    const ownBag = { ...preset('boys'), own: ['ingredients', 'consumables'] };
    start(ownBag, 1);
    join();
    const firstBag = bytes(BAG);
    assert.ok(firstBag.some(Boolean), "the act's start gives the first boy some ingredients");
    toggle(2, true);
    assert.deepStrictEqual([word(IN) & 0xff, bytes(BAG), bytes(SECOND_BAG)], [1, Array(30).fill(0), firstBag], "player 2's first ring: his own bag, empty; the first boy's kept");
    core._writeMemory(BAG + 22, 3);     // three petals for him
    toggle(2, false);
    const hisBag = Array(30).fill(0); hisBag[22] = 3;
    assert.deepStrictEqual([bytes(BAG), bytes(SECOND_BAG)], [firstBag, hisBag], "closed: the first boy's bag back, the second's kept");
    toggle(1, true);
    assert.deepStrictEqual(bytes(BAG), firstBag, "player 1's ring has the first boy's bag");
    toggle(1, false);
    // His Heal costs his ingredients, not the first boy's: give him a copy of the first boy's, then cast.
    let emptied: number[] = [];
    const cast = castBy(2, ownBag, () => {
        toggle(2, true); toggle(2, false);
        emptied = bytes(BAG);
        firstBag.forEach((n, i) => core._writeMemory(SECOND_BAG + i, n));
    });
    assert.deepStrictEqual(cast, [2, DOG, true], "with own bags, player 2's Heal: the second boy casts it");
    const spent = bytes(SECOND_BAG).reduce((a, n) => a + n, 0), had = firstBag.reduce((a, n) => a + n, 0);
    assert.deepStrictEqual([bytes(BAG), spent < had], [emptied, true], `the Heal took his ingredients (${had} → ${spent}), the first boy's stay`);
    // A gourd player 2's boy opens (any boy loots, LOOT 'everyone') fills his bag; the first boy's stays (north of (392, 215), act 1).
    const gourd = (player: number) => {
        const s = { ...ownBag, rules: { ...ownBag.rules, loot: 'everyone' } };
        start(s, 1);
        join();
        const who = player === 1 ? BOY : DOG, other = player === 1 ? DOG : BOY;
        poke(BOY + 0x1a, 392); poke(BOY + 0x1c, 215); run(150);
        poke(who + 0x1a, 392); poke(who + 0x1c, 215); poke(other + 0x1a, 340); poke(other + 0x1c, 215); run(10);
        toggle(2, true); toggle(2, false);  // his first use: the first boy's into Second, his empty bag ...
        const first = bytes(BAG), second = bytes(SECOND_BAG);   // ... back out: first = the first boy's, second = his (empty)
        run(40, player === 1 ? UP : 0, player === 2 ? UP : 0); run(3);
        run(5, player === 1 ? MASK.b : 0, player === 2 ? MASK.b : 0); run(160);
        const sum = (b: number[]) => b.reduce((a, n) => a + n, 0);
        return [sum(bytes(BAG)) - sum(first), sum(bytes(SECOND_BAG)) - sum(second), word(IN) & 0xff];
    };
    const [p2First, p2His, p2In] = gourd(2);
    assert.ok(p2First === 0 && p2His > 0 && p2In === 0, `player 2's gourd: his bag +${p2His}, the first boy's +${p2First}, the first boy's back after the script`);
    const [p1First, p1His] = gourd(1);
    assert.ok(p1First > 0 && p1His === 0, `player 1's gourd: the first boy's bag +${p1First}, his +${p1His}`);
    console.log('  ✓ two players: two boys, each his own ingredients and consumables (ring, cast, gourd)');

    // The alchemist's menu (opcode $63) refuses a formula the other boy has on his ring: alchemy_put, run on the interpreter
    // on this frame's WRAM with formula X, the second boy's ring in Second.ring.
    const put = (formula: number, theirs: number[]) => {
        const bus = new SnesBus(built);
        for (let a = 0; a < 0x20000; a++) bus.wram[a] = core.readMemory(0x7e0000 + a);
        theirs.forEach((f, i) => { bus.wram[SECOND_RING - 0x7e0000 + i] = f; });
        Array(9).fill(0xff).forEach((f, i) => { bus.wram[ALCH - 0x7e0000 + i] = f; });
        bus.wram[0xae5b] = 1;                       // Second.set: the second boy has a ring
        const site = 0x8dbcad, cpu = new Cpu65816(bus), to = bus.read(site + 1) | bus.read(site + 2) << 8 | bus.read(site + 3) << 16;
        assert.strictEqual(bus.read(site), 0x22, 'alchemy_put is hooked');
        Object.assign(cpu, { a: formula, x: formula, y: 0, s: 0x1ff0, d: 0, db: 0x80, p: 0x04 });
        cpu.call(to);
        return [(cpu.p & 1) !== 0, Array.from({ length: 9 }, (_, i) => bus.wram[ALCH - 0x7e0000 + i]).includes(formula)];  // the game fills from the last slot
    };
    start(ownRing, 1);
    join();
    assert.deepStrictEqual(put(0x0a, [0x0a, ...Array(8).fill(0xff)]), [true, false], 'a formula on the other boy\'s ring: refused as with a full ring');
    assert.deepStrictEqual(put(0x0a, [0x0c, ...Array(8).fill(0xff)]), [false, true], 'one he does not have: it goes on the ring');
    console.log("  ✓ two players: two boys, a formula sits on one boy's ring only");

    // Each boy's own weapon (OWN_WEAPON, Second.weapon at $7E:AE7F): the weapons ring, steered by each pad. The second boy holds the
    // bone until his player chooses; neither takes the other's weapon, only the bone may be in both hands.
    const WEAPON = 0x7e0aba, SECOND_WEAPON = 0x7eae7f, RING_PTR = 0x7e0095, WEAPONS_RING = 0x07a4, DOWN = 0x0400;
    const ownWeapon = { ...preset('boys'), own: ['weapon'] };
    const recordAnims = (w: number) => {
        const bus = new SnesBus(built), rd = (a: number) => bus.read(a) | bus.read(a + 1) << 8, at = 0xc40000 + rd(0xc43874 + w);
        return [...Array.from({ length: 7 }, (_, i) => rd(at + 8 + 2 * i)), rd(at + 0x18), rd(at + 0x16)];
    };
    const looks = () => [...Array.from({ length: 8 }, (_, i) => word(0x7e0a70 + 0x32 + 2 * i)), word(0x7e0a70 + 0x48)];
    const isOpen = () => word(CTX) !== 0;  // a player steers an open ring (ring_open), nobody once it closes
    /** Turns the open weapons ring until weapon `w` is under the cursor. */
    const turnTo = (player: number, w: number) => {
        for (let i = 0; i < 16 && word(0x7e0000 + WEAPONS_RING + 4 + 2 * word(0x7e0000 + WEAPONS_RING + 2)) !== 0x28 + w - 2; i++) { run(4, player === 1 ? RIGHT : 0, player === 2 ? RIGHT : 0); run(30); }
    };
    /** Player `player` opens the Boy's ring, goes to the weapons ring, turns to weapon `w` and confirms it (B twice). The ring is left as it is. */
    const choose = (player: number, w: number): number => {
        const pad = (b: number) => (player === 1 ? [b, 0] : [0, b]) as [number, number];
        run(5, ...pad(MASK.y)); run(40);
        assert.strictEqual(word(CTX), 2 * player, `player ${player}'s ring is open`);
        for (let i = 0; i < 8 && word(RING_PTR) !== WEAPONS_RING; i++) { run(4, ...pad(DOWN)); run(40); }
        assert.strictEqual(word(RING_PTR), WEAPONS_RING, 'the weapons ring');
        const held = core.readMemory(0x7e0000 + WEAPONS_RING + 4 + 2 * word(0x7e0000 + WEAPONS_RING + 2));
        turnTo(player, w);
        run(4, ...pad(MASK.b)); run(30); run(4, ...pad(MASK.b)); run(60);
        return held;
    };
    const close = (player: number) => { if (isOpen()) { run(5, player === 1 ? MASK.y : 0, player === 2 ? MASK.y : 0); run(80); } assert.ok(!isOpen(), 'the ring is closed'); };
    start(ownWeapon, 1);
    join();
    poke(BOY + 0x1a, 232); poke(BOY + 0x1c, 300); poke(DOG + 0x1a, 272); poke(DOG + 0x1c, 300); run(60);    // both in the middle of the view
    poke(0x22da, 0x3ffe);                   // every weapon found
    poke(0x2441, 8); run(40);               // the first boy takes the Neutron Blade
    assert.deepStrictEqual([word(WEAPON), word(SECOND_WEAPON), looks()], [8, 0, recordAnims(2)], 'the second boy holds the bone until his player chooses');
    assert.strictEqual(choose(2, 8), 0x28, "player 2's weapons ring starts on his bone");
    picture('weapons-ring-of-player-2');
    assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON)], [false, 0, 8], "the first boy's Neutron Blade: the ring closes, each keeps his weapon, as with the weapon in hand");
    choose(2, 6);
    assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON)], [false, 6, 8], 'the Crusader Sword is his; the ring closes, the first boy keeps his');
    run(20);
    assert.deepStrictEqual(looks(), recordAnims(6), "he swings the Crusader Sword's animations");
    // His strikes hit with it: scale_damage_by_stamina (hooked at $8F:C03E, weapon_power) run on the interpreter on this frame's WRAM,
    // a full charge (+$2E = $400: the power as it is). The Dog's attack plus the sword's, a quarter more (school 0), as the Boy's.
    const power = (who: number) => {
        const bus = new SnesBus(built), cpu = new Cpu65816(bus);
        for (let a = 0; a < 0x20000; a++) bus.wram[a] = core.readMemory(0x7e0000 + a);
        bus.wram[who + 0x2e] = 0x00; bus.wram[who + 0x2f] = 0x04;
        assert.strictEqual(bus.read(0x8fc03e), 0x22, 'scale_damage_by_stamina is hooked');
        Object.assign(cpu, { a: 0, x: who, y: 0x1234, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        cpu.call(0x8fc02b);
        return [cpu.a, cpu.y];
    };
    const swordAttack = (w: number) => {
        const bus = new SnesBus(built), rd = (a: number) => bus.read(a) | bus.read(a + 1) << 8, attack = rd(0xc40000 + rd(0xc43874 + w));
        return rd(0xc459dc + w) === 0 ? attack + (attack >> 2) : attack;
    };
    assert.deepStrictEqual(power(DOG), [word(0x7e0a70 + 0x19) + swordAttack(6), 0x1234], "the second boy's strike: the Dog's attack plus the Crusader Sword's power");
    assert.deepStrictEqual(power(BOY), [word(0x7e0a26 + 0x19), 0x1234], "the first boy's: his own attack, which holds his Neutron Blade");
    assert.strictEqual(choose(1, 6), 0x28 + 6, "player 1's weapons ring starts on the first boy's Neutron Blade");
    picture('weapons-ring-of-player-1');
    assert.deepStrictEqual([isOpen(), word(WEAPON), word(SECOND_WEAPON)], [false, 8, 6], "the second boy's Crusader Sword: the ring closes, nothing changes");
    close(1);
    choose(1, 2); run(60);
    assert.deepStrictEqual([isOpen(), word(WEAPON)], [false, 2], 'the bone is free for the first boy');
    choose(2, 2); run(20);
    assert.deepStrictEqual([isOpen(), word(SECOND_WEAPON), word(WEAPON), looks()], [false, 2, 2, recordAnims(2)], 'and both may hold it');
    console.log('  ✓ two players: two boys, each his own weapon (only the bone in both hands)');
}
await main();
process.exit(0);
