// Emulator: the build menu's "Start skips the intro" (play-start letStartSkipIntro). The game begins in the 1965
// intro (room 0x31) straight from power-on, so no save is found: unpatched, Start does nothing there and the intro
// goes on to the mansion grounds; patched, Start arms the game's own skip (`<0x22ea, 0x20>`) and the intro stays put
// until the name entry, as it does in the game with a save. The Jaguar Ring extra lets the Boy run, and the held extras (invincible, no
// clip, the Atlas glitch) stay set in the field with the cheat menu still behind them.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';

const require = createRequire(import.meta.url);
const path = require('../../dist/games').romPath('evermore');
const { applyPlay, letStartSkipIntro, START_ROOMS, writeStart } = require('../../dist/games/evermore/play-start');
const { cheatMenu } = require('../../dist/games/evermore/play-start/host');
const CORE = join(import.meta.dirname, '../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const ROOM = 0x7e0adb, FLAGS = 0x7e22ea, NO_SAVE = 0x04, SKIP = 0x20, START = 0x1000, INTRO = 0x31, MANSION = 0x02;

async function main(): Promise<void> {
    if (!path) { console.log('Play start: no Evermore ROM — skipped'); return; }
    const g = globalThis as any, vanilla = Uint8Array.from(readFileSync(path));
    const core: any = await new Promise((done) => {
        g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
        g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
        runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
    });
    const word = (a: number): number => core.readMemory(a) | core.readMemory(a + 1) << 8;
    /** Power on into the intro, press Start once inside it, and play on: the rooms seen and the flags after Start. */
    const play = (skip: boolean) => {
        const rom = Uint8Array.from(vanilla);
        writeStart(rom, { room: INTRO, x: 0x1c, y: 0x0f });
        if (skip) letStartSkipIntro(rom);
        const p = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
        const rooms = new Set<number>();
        let flags = 0;
        for (let f = 0; f < 3200; f++) {
            core._setJoypadInput(f >= 700 && f < 710 ? START : 0); core._mainLoop();
            rooms.add(word(ROOM));
            if (f === 760) flags = core.readMemory(FLAGS);
        }
        return { rooms, flags };
    };
    const off = play(false);
    assert.ok(off.rooms.has(INTRO) && off.flags & NO_SAVE, 'the intro, with no save');
    assert.strictEqual(off.flags & SKIP, 0, 'unpatched: Start does not skip');
    assert.ok(off.rooms.has(MANSION), 'unpatched: the intro goes on to the mansion grounds');
    const on = play(true);
    assert.ok(on.flags & NO_SAVE, 'still no save');
    assert.strictEqual(on.flags & SKIP, SKIP, 'patched: Start arms the skip');
    assert.ok(!on.rooms.has(MANSION), 'patched: the intro is skipped');
    console.log('  ✓ Start skips the intro without a save');

    const rom = applyPlay(vanilla, { start: 'brian', cheats: false, skipIntro: false, jaguar: true }, cheatMenu());
    const p = core._my_malloc(rom.length);
    g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
    for (let f = 0; f < 820; f++) { core._setJoypadInput(0); core._mainLoop(); }
    assert.strictEqual(word(ROOM), START_ROOMS.brian.room, "Brian's room");
    assert.strictEqual(core.readMemory(0x7e2262) & 0x02, 0x02, 'the Jaguar Ring: the Boy can run');
    console.log("  ✓ the Jaguar Ring");

    // God mode (the extra, here without the cheat menu): on the first field frame every category at its top, 666,666 a
    // purse, both levels 99, the Dog's attack level 3 as the game's level-up writes it ($8F:97C0), the key items left
    // alone; then it never runs again (spent money stays spent).
    {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'brian', cheats: false, skipIntro: false, god: true }, cheatMenu());
        const q = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
        for (let f = 0; f < 820; f++) { core._setJoypadInput(0); core._mainLoop(); }
        const rom16 = (a: number) => vanilla[a] | vanilla[a + 1] << 8; // the charm flag tables: $8C:BBB0 words, $8C:BBD8 bits
        const keys = [14, 15, 16, 17, 18, 19].map((k) => ({ at: 0x7e0000 + rom16(0x0cbbb0 + 2 * k), bit: rom16(0x0cbbd8 + 2 * k) }));
        const purse = (c: number) => word(0x7e0ac6 + 3 * c) | core.readMemory(0x7e0ac8 + 3 * c) << 16;
        for (let c = 0; c < 4; c++) assert.strictEqual(purse(c), 666666, `purse ${c}`);
        assert.deepStrictEqual([word(0x7e0a50), word(0x7e0a9a)], [99, 99], 'both levels 99');
        assert.deepStrictEqual([word(0x7e0b07), word(0x7e0a9c)], [0x0300, 0x0c00], "the Dog's attack level 3, charge as the game's level-up");
        assert.strictEqual(word(0x7e4e89 + 0x2a), word(0x7e0a35), "the Boy's HP full");
        for (let w = 1; w <= 12; w++) assert.strictEqual(core.readMemory(0x7e0add + 2 * w + 1), 3, `weapon ${w} level 3`);
        for (let w = 1; w <= 13; w++) assert.ok(word(0x7e0000 + rom16(0x0459a4 + 2 * w)) & rom16(0x0459c0 + 2 * w), `weapon ${w} owned`); // $C4:59A4 words, $C4:59C0 bits
        assert.strictEqual(core.readMemory(0x7e22ff), 99, 'ingredients');
        assert.strictEqual(core.readMemory(0x7e231d + 39), 6, 'armour');
        assert.strictEqual(keys.filter(({ at, bit }) => word(at) & bit).length, 0, 'no key item');
        core.writeMemory(0x7e0ac6, 0); core.writeMemory(0x7e0ac7, 0); core.writeMemory(0x7e0ac8, 0);
        for (let f = 0; f < 60; f++) { core._setJoypadInput(0); core._mainLoop(); }
        assert.strictEqual(purse(0), 0, 'once: spent money is not filled again');
        const x = word(0x7e4e89 + 0x1a);
        for (let f = 0; f < 40; f++) { core._setJoypadInput(0x0100); core._mainLoop(); }
        assert.notStrictEqual(word(0x7e4e89 + 0x1a), x, 'the Boy walks');
        console.log('  ✓ god mode');
    }

    // The Start button's alchemy selection: Start in the field runs select_alchemy (opcode $63) as a script, B puts the
    // formula under the cursor on the ring (God mode: all known), Y closes it, the Boy walks again; Start opens it again.
    {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'brian', cheats: false, skipIntro: false, god: true, startAlchemy: true }, cheatMenu());
        const q = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
        const press = (pad: number, wait: number) => { for (let f = 0; f < 3 + wait; f++) { core._setJoypadInput(f < 3 ? pad : 0); core._mainLoop(); } };
        const SCRIPT_BUSY = 0x7e1436, RING = 0x7e0ad2, ring = () => Array.from({ length: 9 }, (_, i) => core.readMemory(RING + i));
        press(0, 820);
        const empty = ring();
        assert.strictEqual(word(SCRIPT_BUSY), 0, 'the field');
        press(START, 60);
        assert.strictEqual(word(SCRIPT_BUSY), 1, 'Start: the selection runs inside its script');
        press(0x8000, 60);
        assert.notDeepStrictEqual(ring(), empty, 'B puts a formula on the ring');
        press(0x4000, 300);
        assert.strictEqual(word(SCRIPT_BUSY), 0, 'Y closes it');
        const x = word(0x7e4e89 + 0x1a);
        for (let f = 0; f < 40; f++) { core._setJoypadInput(0x0100); core._mainLoop(); }
        assert.notStrictEqual(word(0x7e4e89 + 0x1a), x, 'the Boy walks again');
        press(START, 60);
        assert.strictEqual(word(SCRIPT_BUSY), 1, 'Start opens it again');
        console.log('  ✓ the Start button: alchemy selection');
    }

    // Outside Blimp's cave (act 2): the shore's west entrance, where the game puts a party walking in from Crustacia's
    // outside, the Dog left out ($2261 bit 0), after the door's own room-change setup (call_id $1D). The room's enter
    // script parks the Dog in the top-left corner and walks the Boy in east; he is free, the Dog stays put. Invincible:
    // a level-1 Boy dies to the shore's first enemy within seconds.
    {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'blimp', cheats: false, skipIntro: false, invincible: true }, cheatMenu());
        const q = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
        for (let f = 0; f < 600; f++) { core._setJoypadInput(0); core._mainLoop(); }
        assert.strictEqual(word(ROOM), START_ROOMS.blimp.room, "the shore outside Blimp's cave");
        assert.ok(word(0x7e4e89 + 0x1a) > 8, 'walked in from the west edge');
        assert.strictEqual(core.readMemory(0x7e2261) & 0x01, 0x01, 'the Dog unavailable');
        const dog = () => [word(0x7e4f37 + 0x1a), word(0x7e4f37 + 0x1c)];
        const parked = dog();
        assert.ok(parked[0] < 32 && parked[1] < 32, `the Dog parked top left (${parked})`);
        const x = word(0x7e4e89 + 0x1a);
        for (let f = 0; f < 60; f++) { core._setJoypadInput(0x0100); core._mainLoop(); }
        assert.ok(word(0x7e4e89 + 0x1a) > x, 'the Boy walks east');
        assert.deepStrictEqual(dog(), parked, 'the Dog stays put');
        console.log("  ✓ outside Blimp's cave");
    }

    // West of Crustacia (act 2): the east entrance as from Crustacia's outside; the Boy walks in and is free, the Dog is with him.
    {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'crustaciaWest', cheats: false, skipIntro: false, invincible: true }, cheatMenu());
        const q = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
        for (let f = 0; f < 700; f++) { core._setJoypadInput(0); core._mainLoop(); }
        assert.strictEqual(word(ROOM), START_ROOMS.crustaciaWest.room, 'west of Crustacia');
        assert.strictEqual(core.readMemory(0x7e2261) & 0x03, 0, 'both are in');
        const at = (e: number) => [word(e + 0x1a), word(e + 0x1c)], boy = at(0x7e4e89), dog = at(0x7e4f37);
        assert.ok(Math.abs(boy[0] - dog[0]) < 64 && Math.abs(boy[1] - dog[1]) < 64, `the Dog is beside the Boy (${boy} / ${dog})`);
        assert.strictEqual(core.readMemory(0x7e0106), 0x0f, 'the screen is lit');
        for (let f = 0; f < 40; f++) { core._setJoypadInput(0x0200); core._mainLoop(); }
        assert.ok(word(0x7e4e89 + 0x1a) < boy[0] - 16, 'the Boy walks west');
        console.log('  ✓ west of Crustacia');
    }

    // Hold L: no clip only while L is down, through the jungle wall; a no clip that is not L's (a script's) stays.
    {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'jungle', cheats: false, skipIntro: false, invincible: true, noclipL: true }, cheatMenu());
        const L = 0x0020, UP = 0x0800, BOY = 0x7e4e89, DOG = 0x7e4f37;
        const climb = (pad: number): number => {
            const q = core._my_malloc(rom.length);
            g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
            const hold = (frames: number, p: number) => { for (let f = 0; f < frames; f++) { core._setJoypadInput(p); core._mainLoop(); } };
            const clips = () => [BOY, DOG].map((e) => (core.readMemory(e + 0x11) & 0x04) !== 0);
            hold(820, 0);
            assert.deepStrictEqual(clips(), [false, false], 'L up: walls hold');
            const y = word(BOY + 0x1c);
            hold(150, pad);
            const far = y - word(BOY + 0x1c);
            assert.deepStrictEqual(clips(), [!!(pad & L), !!(pad & L)], 'no clip for both while L is down');
            hold(5, 0);
            assert.deepStrictEqual(clips(), [false, false], 'L let go: gone');
            core.writeMemory(BOY + 0x11, core.readMemory(BOY + 0x11) | 0x04);
            hold(5, 0);
            assert.deepStrictEqual(clips(), [true, false], "a no clip L did not give stays");
            core.writeMemory(BOY + 0x11, core.readMemory(BOY + 0x11) & ~0x04);
            // A scene that holds the Dog (parked for good outside Blimp's cave) must not keep the Boy's no clip on.
            core.writeMemory(DOG + 0x10, core.readMemory(DOG + 0x10) | 0x20);
            hold(5, L);
            assert.deepStrictEqual(clips(), [true, false], 'the held Dog is left alone');
            hold(5, 0);
            assert.deepStrictEqual(clips(), [false, false], 'the Boy loses it though the Dog is held');
            core.writeMemory(BOY + 0x11, core.readMemory(BOY + 0x11) | 0x04);
            hold(5, L); hold(5, 0);
            assert.deepStrictEqual(clips(), [true, false], "a no clip he had before L stays after L");
            return far;
        };
        const walled = climb(UP), through = climb(UP | L);
        assert.ok(through > walled + 16, `L held: through the wall (${through} px against ${walled})`);
        console.log('  ✓ hold L: no clip');
    }

    // The east jungle: a wall a few pixels above the start.
    const boot = (holds: boolean) => {
        const rom = applyPlay(Uint8Array.from(vanilla), { start: 'jungle', cheats: true, skipIntro: true, invincible: holds, noclip: holds, atlas: holds }, cheatMenu());
        const q = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, q); core._startWithRom(q, rom.length, 44100); core._my_free(q);
        for (let f = 0; f < 820; f++) { core._setJoypadInput(0); core._mainLoop(); }
    };
    const up = () => { const y = word(0x7e4e89 + 0x1c); for (let f = 0; f < 150; f++) { core._setJoypadInput(0x0800); core._mainLoop(); } return y - word(0x7e4e89 + 0x1c); };
    boot(false);
    const walled = up();
    boot(true);
    const BOY = 0x7e4e89, DOG = 0x7e4f37;
    for (const e of [BOY, DOG]) {
        assert.strictEqual(core.readMemory(e + 0x10) & 0x02, 0x02, 'invincible');
        assert.strictEqual(core.readMemory(e + 0x11) & 0x04, 0x04, 'no clip');
        assert.strictEqual(core.readMemory(e + 0x14) & 0x08, 0x08, "the Atlas glitch's invincibility");
        assert.strictEqual(word(e + 0xa0), 0xefff, 'the Atlas glitch: stats overflowed');
    }
    assert.strictEqual(word(0x7e0a3f), 0xefff);
    const through = up();
    assert.ok(through > walled + 16, `no clip: the Boy walks through the wall (${through} px against ${walled})`);
    const from = [word(BOY + 0x1a), word(BOY + 0x1c)];
    for (let f = 0; f < 40; f++) { core._setJoypadInput(0x0400); core._mainLoop(); }
    assert.notDeepStrictEqual([word(BOY + 0x1a), word(BOY + 0x1c)], from, 'the Boy walks');
    for (let f = 0; f < 100; f++) { core._setJoypadInput(f < 10 ? 0x0030 : 0); core._mainLoop(); }
    for (let f = 0; f < 35; f++) { core._setJoypadInput(f < 5 ? 0x0400 : 0); core._mainLoop(); }
    assert.strictEqual(word(0x7e0d0d), 1, 'the cheat menu still opens: Down picks the next row');
    console.log('  ✓ the held extras stay set, the cheat menu behind them');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
