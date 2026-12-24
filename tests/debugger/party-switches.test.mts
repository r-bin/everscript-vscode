// Emulator: the Vanilla two-player Asar export, each switch off in turn (party-tab/model/two-players.ts `SWITCHES`):
// Asar applies it, our snes9x core plays it, and each switch does what its setting line says, on and off.
// npm run govern -- -- node tests/debugger/party-switches.test.mts   (about 20 s; needs asar on the PATH)
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';

const require = createRequire(import.meta.url);
const path = require('../../dist/games').romPath('evermore');
const { buildPartyRom, MASK, STARTS } = require('../../dist/games/evermore/party-tab/model/rom');
const { readSetup, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
const { SWITCHES, TWO_PLAYERS_RAM } = require('../../dist/games/evermore/party-tab/model/two-players');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();
const { journaled } = require('../../dist/platform/snes/patch-journal');
const { asarPatch } = require('../../dist/platform/snes/asar-patch');
const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
const CORE = join(import.meta.dirname, '../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const ROOM = 0x7e0adb, RING = 0x7e05a9, BOY = 0x4e89, DOG = 0x4f37, LEFT = 0x0200;
const P2 = 0x7e0000 + TWO_PLAYERS_RAM.p2, AI1 = 0x7e0000 + TWO_PLAYERS_RAM.ai1;
/** What a switch needs on: off, it takes these off too (the asserts in two-players.asm). */
const NEEDS: Record<string, string[]> = { OWN_SCRIPTS: ['P2_STEP_ON', 'LOOT_HANDOVER'], OWN_RINGS: ['PARTNER'] };

async function main(): Promise<void> {
    if (!path) { console.log('Party switches: no Evermore ROM — skipped'); return; }
    if (spawnSync('asar', ['--version']).status !== 0) { console.log('Party switches: asar is not on the PATH — skipped'); return; }
    const g = globalThis as any, vanilla = Uint8Array.from(readFileSync(path));
    const core: any = await new Promise((done) => {
        g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
        g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
        runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
    });
    const word = (a: number): number => core.readMemory(a) | core.readMemory(a + 1) << 8;
    const run = (n: number, one = 0, two = 0) => { for (let i = 0; i < n; i++) { core._setJoypadInput(one); core._setJoypadInput2(two); core._mainLoop(); } };

    // Act 2's own first room: a door at its left edge, where player 2 walks (party/field.test.mts, Doors).
    const setup = withRuleSet(readSetup(null), 'vanilla');
    const { pieces, features } = journaled(() => buildPartyRom(vanilla, setup, 2, ASM));
    const built = buildPartyRom(vanilla, setup, 2, ASM).rom;
    const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: vanilla, rom: built }, 'party');
    const dir = mkdtempSync(join(tmpdir(), 'party-switches-'));
    const romOf = (off: readonly string[]): Uint8Array => {
        for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f.text); }
        writeFileSync(join(dir, 'party.asm'), off.reduce((t, id) => t.replace(`!${id} = 1 `, `!${id} = 0 `), files[0].text));
        writeFileSync(join(dir, 'r.sfc'), vanilla);
        const r = spawnSync('asar', [join(dir, 'party.asm'), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 60_000 });
        assert.strictEqual(r.status, 0, r.stdout + r.stderr);
        return Uint8Array.from(readFileSync(join(dir, 'r.sfc')));
    };
    const boot = (rom: Uint8Array) => {
        const p = core._my_malloc(rom.length);
        g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
        run(820);
        assert.strictEqual(word(ROOM), STARTS[2].room, 'the act starts in its room');
        assert.strictEqual(word(P2), DOG, 'player 2 plays the Dog from the start, whatever is switched off');
    };

    try {
        assert.ok(Buffer.from(romOf([])).equals(Buffer.from(built)), 'as exported: the built ROM');
        const ids: string[] = SWITCHES.map((s: { id: string }) => s.id);
        for (const id of [null, ...ids]) {
            const off = id ? [id, ...(NEEDS[id] ?? [])] : [], has = (s: string) => !off.includes(s), rom = romOf(off), what = id ? `!${id} = 0` : 'all on';
            boot(rom);
            // Select toggles, one press each way: no hold, no swap, Start does nothing.
            run(6, 0, MASK.start); run(30);
            assert.strictEqual(word(P2), DOG, `${what}: Start does nothing`);
            run(6, MASK.select); run(30);
            assert.notStrictEqual(word(AI1), 0, `${what}: player 1's Select hands to the AI`);
            run(6, MASK.select); run(30); assert.strictEqual(word(AI1), 0, `${what}: and takes it back`);
            assert.strictEqual(word(P2), DOG, `${what}: player 2 stays in`);
            run(6, 0, MASK.select); run(30);
            assert.strictEqual(word(P2), 0, `${what}: a tap of player 2's Select hands the Dog to the AI`);
            run(6, MASK.select); run(30);
            assert.ok(word(P2) === 0 && word(AI1) !== 0, `${what}: player 1's Select then hands the Boy over too`);
            run(6, MASK.select); run(30);
            assert.deepStrictEqual([word(P2), word(AI1)], [0, 0], `${what}: and takes him back, the Dog stays the AI's`);
            run(6, 0, MASK.select); run(30);
            assert.strictEqual(word(P2), DOG, `${what}: the next takes it back`);
            boot(rom);
            run(5, 0, MASK.y); run(40);
            assert.ok(word(RING) & 0x8000, `${what}: player 2's Y opens a ring`);
            run(5, 0, MASK.y); run(60);
            boot(rom);
            const here = word(ROOM);
            for (let i = 0; i < 200 && word(ROOM) === here; i++) run(1, 0, LEFT);
            assert.strictEqual(word(ROOM) !== here, has('P2_STEP_ON'), `${what}: player 2 ${has('P2_STEP_ON') ? 'opens' : 'does not open'} the door`);
            run(300);
            console.log(`  ✓ ${what}`);
        }
        console.log('Party switches: every switch of the Vanilla export plays as its setting says');
    } finally { rmSync(dir, { recursive: true, force: true }); }
}

main().catch((e) => { console.error(e); process.exit(1); });
