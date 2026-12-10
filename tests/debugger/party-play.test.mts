// Emulator: the Party tab's Play ROM in the bundled snes9x2005 core: each act starts on its own,
// its creature Dog can be controlled and walks, and moved buttons and locked rings take effect.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';

const require = createRequire(import.meta.url);
const path = require('../../dist/games').romPath('evermore');
const { PRESETS, readSetup } = require('../../dist/games/evermore/party-tab/model/setup');
const { buildPartyRom, MASK, STARTS } = require('../../dist/games/evermore/party-tab/model/rom');

const CORE = join(import.meta.dirname, '../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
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
    const run = (frames: number, pad = 0) => { for (let i = 0; i < frames; i++) { core._setJoypadInput(pad); core._mainLoop(); } };
    const tap = (pad: number) => { run(6, pad); run(50); };
    const spot = (entity: number) => [word(0x7e0000 + entity + 0x1a), word(0x7e0000 + entity + 0x1c)];
    const start = (setup: object, act: number) => {
        const { rom } = buildPartyRom(vanilla, setup, act), p = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
        run(820);
        assert.strictEqual(word(ROOM), STARTS[act].room, `act ${act}: the room`);
    };

    const creatures = PRESETS.find((p: { id: string }) => p.id === 'creatures').make();
    for (let act = 1; act < 5; act++) {
        start(creatures, act);
        tap(MASK.select);
        assert.strictEqual(word(CONTROLLED), DOG, `act ${act}: Select takes the Dog`);
        const from = spot(DOG);
        run(40, LEFT); run(40, RIGHT); run(40, 0x0400);
        assert.notDeepStrictEqual(spot(DOG), from, `act ${act}: the creature walks`);
        console.log(`  ✓ act ${act}`);
    }

    const s = readSetup(null);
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
}
await main();
process.exit(0);
