// Empirical + static audit of all Door Randomizer extracted exits and entrances
// using headless snes9x2005-wasm.
//
// Usage:
//   node tools/door-randomizer/audit-entrances.mts [romPath] [--limit N] [--json out.json]

import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vmContext from 'node:vm';
import { runDoorRandomizer, type ExtractedExit } from './extract.mts';
import { SAVE_WRAM } from './bytecode.mts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const vm = require(path.join(ROOT, 'dist/games/evermore/script-vm'));
const hirom = require(path.join(ROOT, 'dist/platform/snes/hirom'));
const CORE = path.join(ROOT, 'src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');

const arg = (name: string, def: string) => {
    const idx = process.argv.indexOf('--' + name);
    return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : def;
};

const LIMIT = Number(arg('limit', '0'));
const JSON_OUT = arg('json', path.join(ROOT, 'out/door-randomizer/entrance-audit.json'));
const { romOrExit } = require(path.join(ROOT, 'tools/rom'));
const ROM_ARG = process.argv.slice(2).find((a) => !a.startsWith('--') && process.argv[process.argv.indexOf(a) - 1] !== '--limit' && process.argv[process.argv.indexOf(a) - 1] !== '--json');
const ROM_PATH = romOrExit('evermore', ROM_ARG);

// SNES WRAM addresses
const WRAM_ROOM_ID = 0x7e0adb;
const WRAM_TRIG_OFF_X = 0x7e0f86;
const WRAM_TRIG_OFF_Y = 0x7e0f88;
const WRAM_BOY = 0x7e4e89;
const WRAM_BOY_FLAGS = 0x7e4e99;
const WRAM_BOY_X = 0x7e4ea3;
const WRAM_BOY_Y = 0x7e4ea5;
const WRAM_DOG_X = 0x7e4f23;
const WRAM_DOG_Y = 0x7e4f25;
const WRAM_IN_ANIM = 0x7e22eb;
const WRAM_CHG_MUS = 0x7e238d;
const WRAM_SONG_ID = 0x7e0e4d;
const WRAM_MUS_FADE = 0x7e009b;
const WRAM_SCRATCH = 0x25fe; // inside SAVE_AREA ($2258..$25FF), preserved across load_map
const WRAM_SCRATCH_BUS = 0x7e0000 + WRAM_SCRATCH;

const INTRO_HOOK_BUS = 0x92e0ca;
const TRIG_0X25_CALL_BUS = 0x94be99;
const DISPATCH_BUS = 0xb28000;

const DIR_MASKS: ReadonlyArray<{ name: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'; mask: number }> = [
    { name: 'UP', mask: 0x0800 },
    { name: 'DOWN', mask: 0x0400 },
    { name: 'LEFT', mask: 0x0200 },
    { name: 'RIGHT', mask: 0x0100 },
];

/**
 * Build Everscript dispatcher at $B2:8000:
 *   for i = 0..N-1:
 *     0x08 [read_save_word(SCRATCH), push, u16_const(i), != (0xA3)] r16(+5)
 *     0x29 <arrBus_i> 0x00
 *   0x00
 */
function buildDispatcherBytes(targets: readonly number[]): number[] {
    const saveOff = WRAM_SCRATCH - (vm.SAVE_AREA as number);
    const bytes: number[] = [];
    for (let i = 0; i < targets.length; i++) {
        // Expression: read save word (0x09, lo, hi), push (0x29), u16 const (0x04, lo, hi), != | 0x80 (0xA3)
        // Wait: verify u16 const subOp in SUB_OPS; 0x04 is u16, 0x03 is s16
        const expr = [
            0x09, saveOff & 0xff, (saveOff >> 8) & 0xff,
            0x29,
            0x04, i & 0xff, (i >> 8) & 0xff,
            0x80 | 0x23, // != (last byte)
        ];
        // 0x08 <expr> <r16 = +5> -> skips 5-byte (call + end) if SCRATCH != i
        bytes.push(0x08, ...expr, 5, 0);
        const packed = vm.pack(targets[i]) as number;
        bytes.push(0x29, packed & 0xff, (packed >> 8) & 0xff, (packed >> 16) & 0xff, 0x00);
    }
    bytes.push(0x00);
    return bytes;
}

interface DirResult {
    dir: string;
    dist: number;
    dx: number;
    dy: number;
    exited: boolean;
    endRoom: number;
}

interface EntranceAuditResult {
    index: number;
    edgeId: number;
    sourceMap: number;
    targetMap: number;
    targetName: string;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    shufflePool: string;
    status: 'OK' | 'TRAPPED_POCKET' | 'HARD_STUCK' | 'ANIM_STUCK' | 'WRONG_ROOM';
    hadDialog: boolean;
    loadedRoom: number;
    inAnimAfter: number;
    landX: number;
    landY: number;
    landTileX: number;
    landTileY: number;
    songId: number;
    musicFade: number;
    chgMusLeftover: number;
    musicBug: string | null;
    dirs: DirResult[];
}

function main(): void {
    let rawRom = new Uint8Array(fs.readFileSync(ROM_PATH));
    if (rawRom.length % 0x8000 === 0x200) rawRom = rawRom.subarray(0x200);

    const rando = runDoorRandomizer(rawRom, { chaos: false, crossActFix: true, pseudoRooms: false });
    const image = Uint8Array.from(rando.image);

    const allocMap = new Map<number, number>();
    for (const a of rando.allocations) allocMap.set(a.arrivalEdgeId, a.busAddr);

    const entries: Array<{ ex: ExtractedExit; arrBus: number }> = [];
    for (const ex of rando.extracted) {
        const bus = allocMap.get(ex.edgeId);
        if (bus !== undefined) entries.push({ ex, arrBus: bus });
    }

    const testCount = LIMIT > 0 ? Math.min(LIMIT, entries.length) : entries.length;
    console.log(`Testing ${testCount}/${entries.length} extracted entrances in headless snes9x2005-wasm...`);

    // Write dispatcher at $B2:8000
    const dispatchBytes = buildDispatcherBytes(entries.map((e) => e.arrBus));
    const dispatchOff = hirom.hiromFileOffset(DISPATCH_BUS, image.length) as number;
    image.set(dispatchBytes, dispatchOff);

    // Verify dispatcher decodes cleanly for first 3 entries
    const checkRom = new vm.ScriptRom(image);
    const ins0 = vm.decodeAt(checkRom, DISPATCH_BUS);
    if (ins0.opcode !== 0x08 || ins0.target !== DISPATCH_BUS + ins0.size + 5) {
        throw new Error(`Dispatcher decode check failed: op=${ins0.opcode} target=${ins0.target?.toString(16)} expected=${(DISPATCH_BUS + ins0.size + 5).toString(16)}`);
    }

    // Patch 0x25 step-on#10 ($94:BE99) to call $B2:8000 + end
    const callPacked = vm.pack(DISPATCH_BUS) as number;
    const callBytes = [0x29, callPacked & 0xff, (callPacked >> 8) & 0xff, (callPacked >> 16) & 0xff, 0x00];
    image.set(callBytes, hirom.hiromFileOffset(TRIG_0X25_CALL_BUS, image.length) as number);

    // Patch INTRO_HOOK to boot into 0x25
    const introOff = hirom.hiromFileOffset(INTRO_HOOK_BUS, image.length) as number;
    image.set([0x22, 37, 91, 0x25, 0x00], introOff);

    /* eslint-disable @typescript-eslint/no-explicit-any */
    const g = globalThis as any;
    g.Module = {
        locateFile: (f: string) => path.join(path.dirname(CORE), f),
        onRuntimeInitialized: () => runEmu(g.Module, image, entries.slice(0, testCount), rando),
    };
    g.require = require;
    g.__dirname = path.dirname(CORE);
    g.__filename = CORE;
    vmContext.runInThisContext(fs.readFileSync(CORE, 'utf8'), { filename: CORE });
}

function runEmu(M: any, image: Uint8Array, entries: Array<{ ex: ExtractedExit; arrBus: number }>, rando: ReturnType<typeof runDoorRandomizer>): void {
    const g = globalThis as any;
    const heap = () => g.HEAPU8 as Uint8Array;
    const loadBuf = (bytes: Uint8Array, fn: (p: number) => void) => {
        const p = M._my_malloc(bytes.length);
        heap().set(bytes, p);
        fn(p);
        M._my_free(p);
    };
    loadBuf(image, (p) => M._startWithRom(p, image.length, 44100));

    const r8 = (a: number) => M.readMemory(a);
    const r16 = (a: number) => M.readMemory(a) | (M.readMemory(a + 1) << 8);
    const w16 = (a: number, v: number) => {
        M.writeMemory(a, v & 0xff);
        M.writeMemory(a + 1, (v >> 8) & 0xff);
    };
    const step = (pad = 0) => {
        M._setJoypadInput(pad);
        M._mainLoop();
    };

    for (let f = 0; f < 600; f++) step(0);
    // Clear UNTARGETED bit
    w16(WRAM_BOY_FLAGS, r16(WRAM_BOY_FLAGS) & ~0x0020);

    const stateSize = M._getStateSaveSize();
    const basePtr = M._saveState();
    const baseState = heap().slice(basePtr, basePtr + stateSize);

    const roomName = (id: number) => rando.graph.rooms.find((r) => r.mapId === id)?.name ?? `room_0x${id.toString(16)}`;
    const results: EntranceAuditResult[] = [];

    const t0 = Date.now();
    for (let i = 0; i < entries.length; i++) {
        const { ex } = entries[i];
        loadBuf(baseState, (p) => M._loadState(p, stateSize));

        // Set scratch index for dispatcher
        w16(WRAM_SCRATCH_BUS, i);

        // Teleport Boy & Dog 1 tile above 0x25 step-on#10 (x=75..80, y=60..62)
        const offX = r16(WRAM_TRIG_OFF_X);
        const offY = r16(WRAM_TRIG_OFF_Y);
        const startX = (77 - offX) * 16;
        const startY = (59 - offY) * 16;
        w16(WRAM_BOY_X, startX);
        w16(WRAM_BOY_Y, startY);
        w16(WRAM_DOG_X, startX);
        w16(WRAM_DOG_Y, startY);

        // Hold DOWN to step onto step-on#10 (max 30 frames)
        let triggered = false;
        for (let f = 0; f < 30; f++) {
            step(0x0400);
            if (r16(WRAM_ROOM_ID) !== 0x25 || ((r16(WRAM_IN_ANIM) >> 5) & 1) === 1) {
                triggered = true;
                break;
            }
        }

        // Wait for targetMap to load and IN_ANIMATION to clear, then wait for enter script / walk to settle
        let enteredTarget = false;
        let settled = false;
        for (let f = 0; f < 360; f++) {
            step(0);
            const curRoom = r16(WRAM_ROOM_ID);
            const inAnim = (r16(WRAM_IN_ANIM) >> 5) & 1;
            if (curRoom === ex.targetMap) enteredTarget = true;
            if (enteredTarget && inAnim === 0) {
                for (let k = 0; k < 120; k++) step(0);
                let prevX = r16(WRAM_BOY_X);
                let prevY = r16(WRAM_BOY_Y);
                let stillCount = 0;
                for (let k = 0; k < 240; k++) {
                    step(0);
                    const cx = r16(WRAM_BOY_X);
                    const cy = r16(WRAM_BOY_Y);
                    if (cx === prevX && cy === prevY) {
                        stillCount++;
                        if (stillCount >= 15) break;
                    } else {
                        stillCount = 0;
                        prevX = cx;
                        prevY = cy;
                    }
                }
                settled = true;
                break;
            }
        }

        const loadedRoom = r16(WRAM_ROOM_ID);
        const inAnimAfter = (r16(WRAM_IN_ANIM) >> 5) & 1;
        const landX = r16(WRAM_BOY_X);
        const landY = r16(WRAM_BOY_Y);
        const landTileX = (landX >> 4) + r16(WRAM_TRIG_OFF_X);
        const landTileY = (landY >> 4) + r16(WRAM_TRIG_OFF_Y);
        const songId = r16(WRAM_SONG_ID);
        const musicFade = r8(WRAM_MUS_FADE);
        const chgMusLeftover = r16(WRAM_CHG_MUS);

        // Check music issues
        let musicBug: string | null = null;
        if (musicFade >= 0x80) musicBug = `music_fading_out($9B=0x${musicFade.toString(16)})`;
        else if (chgMusLeftover !== 0) musicBug = `unconsumed_CHANGE_MUSIC(${chgMusLeftover})`;
        else if (songId === 0) musicBug = 'song_id_0';

        const testDirs = (): DirResult[] => {
            const landedPtr = M._saveState();
            const landedState = heap().slice(landedPtr, landedPtr + stateSize);
            const curX = r16(WRAM_BOY_X);
            const curY = r16(WRAM_BOY_Y);
            const out: DirResult[] = [];
            for (const d of DIR_MASKS) {
                loadBuf(landedState, (p) => M._loadState(p, stateSize));
                let exited = false;
                for (let f = 0; f < 40; f++) {
                    step(d.mask);
                    if (r16(WRAM_ROOM_ID) !== loadedRoom || ((r16(WRAM_IN_ANIM) >> 5) & 1) === 1) {
                        exited = true;
                        break;
                    }
                }
                const endX = r16(WRAM_BOY_X);
                const endY = r16(WRAM_BOY_Y);
                const dx = endX - curX;
                const dy = endY - curY;
                const dist = Math.hypot(dx, dy);
                out.push({ dir: d.name, dist: Math.round(dist * 10) / 10, dx, dy, exited, endRoom: r16(WRAM_ROOM_ID) });
            }
            loadBuf(landedState, (p) => M._loadState(p, stateSize));
            return out;
        };

        let dirs = testDirs();
        let hadDialog = false;
        if (settled && loadedRoom === ex.targetMap && Math.max(...dirs.map((d) => d.dist)) <= 8) {
            // Try mashing B to advance any first-visit dialog/cutscene
            for (let f = 0; f < 180; f++) {
                step((f % 6) < 2 ? 0x8000 : 0);
            }
            const afterDirs = testDirs();
            if (Math.max(...afterDirs.map((d) => d.dist)) > 8) {
                hadDialog = true;
                dirs = afterDirs;
            }
        }

        let status: EntranceAuditResult['status'] = 'OK';
        if (!triggered || loadedRoom !== ex.targetMap) {
            status = 'WRONG_ROOM';
        } else if (!settled || inAnimAfter !== 0) {
            status = 'ANIM_STUCK';
        } else {
            const maxDist = Math.max(...dirs.map((d) => d.dist));
            const maxNonExitDist = Math.max(0, ...dirs.filter((d) => !d.exited).map((d) => d.dist));
            if (maxDist <= 8) status = 'HARD_STUCK';
            else if (maxNonExitDist <= 24) status = 'TRAPPED_POCKET';
        }

        results.push({
            index: i,
            edgeId: ex.edgeId,
            sourceMap: ex.sourceMap,
            targetMap: ex.targetMap,
            targetName: roomName(ex.targetMap),
            tileX: ex.tileX,
            tileY: ex.tileY,
            enterDirection: ex.enterDirection,
            shufflePool: ex.shufflePool,
            status,
            hadDialog,
            loadedRoom,
            inAnimAfter,
            landX,
            landY,
            landTileX,
            landTileY,
            songId,
            musicFade,
            chgMusLeftover,
            musicBug,
            dirs,
        });

        if ((i + 1) % 50 === 0 || i + 1 === entries.length) {
            const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
            console.log(`  [${i + 1}/${entries.length}] (${elapsed}s)`);
        }
    }

    fs.mkdirSync(path.dirname(JSON_OUT), { recursive: true });
    fs.writeFileSync(JSON_OUT, JSON.stringify(results, null, 2));

    const counts: Record<string, number> = {};
    for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;
    console.log('\nSummary:', counts);
    for (const r of results.filter((x) => x.status !== 'OK' || x.musicBug !== null)) {
        console.log(
            `  edge#${r.edgeId} -> 0x${r.targetMap.toString(16)} (${r.targetName}) @ (${r.tileX},${r.tileY}): ` +
            `status=${r.status} loaded=0x${r.loadedRoom.toString(16)} inAnim=${r.inAnimAfter} ` +
            `music=${r.musicBug ?? 'ok'} dirs=[${r.dirs.map((d) => `${d.dir}:${d.dist}${d.exited ? '!' : ''}`).join(' ')}]`,
        );
    }
    process.exit(0);
}

main();
