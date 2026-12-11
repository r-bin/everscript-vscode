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
