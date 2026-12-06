// Plays a generated Dark Forest in the game, headless: boots a ROM the Dark Forest tab built
// (it starts in room 0x21), steps into the forest, then follows the maze's routes cell by cell
// by putting the Boy on the step trigger of each move, and checks after each move that the
// game's cell (`temp[1]`) and template (`temp[5]`) are the maze's. Each move puts the Boy two
// tiles before the opening and walks through it with the joypad (a trigger fires on a step, not
// on a teleport). The Boy and Dog are held invincible (the emulator's cheat), so a ROM with enemies
// on can be walked. Exit 0 = every move matched.
//   node tools/dark-forest/walk.mts <forest.sfc> <maze.json> [--shot <dir>] [--part2]
// --part2 walks the second route: it holds $7E:24F7 (the arrival the previous room writes) at the
// bridge's value while walking in from room 0x21, so the forest starts at the bridge, behind the
// Doubles fight.
// maze.json: { cells: [[cell, template]...], routes: [[cell...]...], exits?: [{ cell, side, label }...] }.
// With exits, the walk leaves through the exit at the end of the first route and checks the room it loads.
//   node tools/dark-forest/walk.mts <forest.sfc> --dynamic <dynamic.json> [--part2] [--shot <dir>]
// --dynamic: a ROM whose forest the game generates (model/dynamic-rom.ts). dynamic.json: { cfg, extras }.
// On every arrival it reads the maze block from WRAM and checks it byte for byte against the model
// (model/shifting.ts: generated from the block's seed, then one lookup per room change, so shifting is
// checked too), then walks the way the block gives to the part's exit and out.
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import * as zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, '..', '..');
const CORE = path.join(ROOT, 'src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const [romFile, mazeArg] = process.argv.slice(2);
const dynAt = process.argv.indexOf('--dynamic');
/** --dynamic: the forest is generated in the game; the maze comes from WRAM. */
const DYNAMIC = dynAt > 0 ? JSON.parse(fs.readFileSync(process.argv[dynAt + 1], 'utf8')) : null;
const mazeFile = DYNAMIC ? '' : mazeArg;
const shotAt = process.argv.indexOf('--shot');
/** --part2: walk the second route instead: arrive as from the Doubles clearing's east side (the bridge). */
const PART2 = process.argv.includes('--part2');
const shotDir = shotAt > 0 ? process.argv[shotAt + 1] : '';
/** Screenshots of the first cells walked into (--shot), to see the owl in the canopy. */
const SHOTS = Number(process.env.SHOTS || 6);
if (!romFile || (!mazeFile && !DYNAMIC)) { console.error('usage: walk.mts <forest.sfc> <maze.json> | --dynamic <dynamic.json>'); process.exit(2); }
const maze = (DYNAMIC ? { cells: [], routes: [] } : JSON.parse(fs.readFileSync(mazeFile, 'utf8'))) as { cells: [number, number][]; routes: number[][]; exits?: { cell: number; side: string; label: string }[] };
/** The room each exit loads (docs/scripts/dark-forest.md §2). */
const EXIT_ROOM: Record<string, number> = { entrance: 0x21, doubles: 0x1f, bridge: 0x1f, boss: 0x20 };
const template = new Map(maze.cells);

/** WRAM: room id; temp[1] (cell), temp[5] (template) at TEMP_AREA $2834 + n; the Boy's entity, position at +$1A/+$1C (px). */
/** The arrival the previous room writes (`$7E:24F7`, read by room 0x22's enter script) and the bridge's value. */
const ARRIVAL = 0x7e24f7, FROM_BRIDGE = 0xa9;
const ROOM = 0x7e0adb, CELL = 0x7e2835, TEMPLATE = 0x7e2839, BOY = 0x7e4e89, DOG = 0x7e4f37;
/** The emulator menu's invincibility cheat: attribute bit FLAGS_1 (+$10) $02 on the Boy and the Dog, held every frame, so enemies can stay on. */
const INVINCIBLE = { offset: 0x10, bit: 0x02 };
/** Room 0x22's step triggers by area and side (16px tiles, inclusive, before the room's trigger origin of 2 tiles), from its trigger table (docs/scripts/dark-forest.md). */
const AREA: Record<number, number> = { 1: 1, 6: 1, 7: 1, 2: 2, 8: 2, 9: 2, 3: 3, 10: 3, 11: 3, 4: 4, 12: 4, 5: 5, 13: 5, 14: 5 };
const DOORS: Record<number, Record<string, [number, number, number, number][]>> = {
    1: { W: [[2, 8, 4, 17]], E: [[27, 9, 29, 17]], S: [[11, 16, 17, 18]] },
    2: { W: [[30, 10, 32, 17]], E: [[56, 9, 58, 18]], S: [[33, 16, 43, 18], [50, 16, 56, 18]] },
    3: { N: [[6, 20, 15, 22]], S: [[5, 43, 17, 45]], W: [[2, 27, 4, 33]], E: [[18, 27, 20, 33]] },
    4: { W: [[21, 38, 23, 44]], N: [[27, 20, 34, 22]], E: [[37, 34, 39, 44]] },
    5: { W: [[40, 34, 42, 44]], N: [[45, 20, 55, 22]], S: [[44, 43, 50, 45]] },
};
const sideOf = (from: number, to: number) => ({ [-10]: 'N', 10: 'S', 1: 'E', [-1]: 'W' } as Record<number, string>)[to - from];
const ORIGIN = 2;
/** SNES joypad bits as the core takes them. */
const PAD: Record<string, number> = { N: 0x0800, S: 0x0400, W: 0x0200, E: 0x0100 };
/** Where to stand (px) two tiles before a trigger rectangle, walking towards `side`; `shift` tiles along it from its middle. */
function before([x1, y1, x2, y2]: [number, number, number, number], side: string, shift: number): [number, number] {
    const along = side === 'N' || side === 'S';
    const cx = Math.floor((x1 + x2 + 1) / 2) - ORIGIN + (along ? shift : 0), cy = Math.floor((y1 + y2 + 1) / 2) - ORIGIN + (along ? 0 : shift);
    const at = { N: [cx, y2 - ORIGIN + 2], S: [cx, y1 - ORIGIN - 2], E: [x1 - ORIGIN - 2, cy], W: [x2 - ORIGIN + 2, cy] }[side]!;
    return [at[0] * 16 + 8, at[1] * 16 + 8];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const g = globalThis as any;
g.Module = { locateFile: (f: string) => path.join(path.dirname(CORE), f), onRuntimeInitialized: () => run(g.Module) };
g.require = require; g.__dirname = path.dirname(CORE); g.__filename = CORE;
vm.runInThisContext(fs.readFileSync(CORE, 'utf8'), { filename: CORE });

/** The 256x224 picture (top-left of the core's 512x448 RGBA buffer) as a PNG. */
function png(rgba: Uint8Array, stride: number): Buffer {
    const W = 256, H = 224, raw = Buffer.alloc((W * 4 + 1) * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) raw[y * (W * 4 + 1) + 1 + x * 4 + c] = c === 3 ? 255 : rgba[(y * stride + x) * 4 + c];
    const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type: string, data: Buffer) => {
        const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
        return Buffer.concat([len, body, sum]);
    };
    const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function run(M: any): void {
    const rom = new Uint8Array(fs.readFileSync(romFile));
    const heap = () => g.HEAPU8 as Uint8Array;
    const p = M._my_malloc(rom.length); heap().set(rom, p); M._startWithRom(p, rom.length, 44100); M._my_free(p);
    const r16 = (a: number) => M.readMemory(a) | (M.readMemory(a + 1) << 8);
    const s16 = (a: number) => (r16(a) << 16) >> 16;
    const w16 = (a: number, v: number) => { M.writeMemory(a, v & 0xff); M.writeMemory(a + 1, (v >> 8) & 0xff); };
    const hold = () => { for (const e of [BOY, DOG]) M.writeMemory(e + INVINCIBLE.offset, M.readMemory(e + INVINCIBLE.offset) | INVINCIBLE.bit); };
    let arriving = PART2;
    const frames = (n: number, pad = 0) => {
        for (let i = 0; i < n; i++) {
            hold();
            // --part2: hold the arrival at the bridge's value until room 0x22 has read it.
            if (arriving) { w16(ARRIVAL, FROM_BRIDGE); if (r16(ROOM) === 0x22 && s16(CELL) >= 140) arriving = false; }
            M._setJoypadInput(pad); M._mainLoop();
        }
    };
    const until = (ok: () => boolean, max: number) => { for (let i = 0; i < max; i++) { if (ok()) return true; frames(1); } return ok(); };
    let failures = 0;
    const check = (what: string, ok: boolean) => { console.log(`  ${ok ? '✓' : '✗'} ${what}`); if (!ok) failures++; };

    check('starts in room 0x21', until(() => r16(ROOM) === 0x21, 2400));
    frames(120);
    if (DYNAMIC) { walkDynamic(); return; }
    // Into the forest: room 0x21's way south, walked.
    const routesToWalk = PART2 ? maze.routes.slice(1) : maze.routes;
    const first = routesToWalk[0][0];
    const walk = (pad: number, ok: () => boolean, max: number) => { for (let i = 0; i < max; i++) { if (ok()) return true; frames(1, pad); } return ok(); };
    let shown = 0;
    check(`enters the forest at cell ${first}`, walk(PAD.S, () => r16(ROOM) === 0x22, 600) && until(() => { shown++; return s16(CELL) === first; }, 600));
    check(`cell ${first} is template ${template.get(first)} (${shown} frames from the room load)`, until(() => { shown++; return r16(TEMPLATE) === template.get(first); }, 300));
    let moves = 0;
    for (const route of routesToWalk) {
        if (s16(CELL) !== route[0]) { console.log(`  (route from ${route[0]} not walked: the game is at ${s16(CELL)})`); continue; }
        for (let k = 1; k < route.length; k++) {
            const from = route[k - 1], to = route[k];
            const doors = DOORS[AREA[template.get(from)!]][sideOf(from, to)] ?? [];
            let arrived = false;
            const side = sideOf(from, to);
            // A spot can be a wall or an enemy's: the middle of each opening, then 2 tiles to either side.
            for (const rect of doors) for (const shift of [0, -2, 2, -3, 3]) {
                if (arrived) break;
                frames(150);
                const [x, y] = before(rect, side, shift);
                w16(BOY + 0x1a, x); w16(BOY + 0x1c, y);
                if (walk(PAD[side], () => s16(CELL) === to, 240) && until(() => r16(TEMPLATE) === template.get(to), 300)) arrived = true;
            }
            moves++;
            if (arrived && shotDir && moves <= SHOTS) {
                frames(90);
                fs.mkdirSync(shotDir, { recursive: true });
                fs.writeFileSync(path.join(shotDir, `move-${moves}-cell-${to}.png`), png(heap().subarray(M._getScreenBuffer()), 512));
            }
            if (!arrived) console.log(`    Boy at (${r16(BOY + 0x1a)}, ${r16(BOY + 0x1c)}), HP ${r16(BOY + 0x2a)}, room ${r16(ROOM).toString(16)}`);
            check(`${from} -> ${to} (${sideOf(from, to)}): cell ${s16(CELL)}, template ${r16(TEMPLATE)} (expected ${template.get(to)})`, arrived);
            if (!arrived) break;
        }
        // Out through the exit the route ends at.
        const last = route[route.length - 1], exit = maze.exits?.find((e) => e.cell === last && (PART2 ? e.label === 'boss' : e.label === 'doubles'));
        if (exit && s16(CELL) === last) {
            let out = false;
            for (const rect of DOORS[AREA[template.get(last)!]][exit.side] ?? []) for (const shift of [0, -2, 2]) {
                if (out) break;
                frames(150);
                const [x, y] = before(rect, exit.side, shift);
                w16(BOY + 0x1a, x); w16(BOY + 0x1c, y);
                if (walk(PAD[exit.side], () => r16(ROOM) === EXIT_ROOM[exit.label], 600)) out = true;
            }
            check(`out of cell ${last} (${exit.side}) to the ${exit.label} room 0x${EXIT_ROOM[exit.label].toString(16)}: room 0x${r16(ROOM).toString(16)}`, out);
        }
        break;
    }
    console.log(failures ? `${failures} failed` : `all ${moves} moves matched`);
    process.exit(failures ? 1 : 0);

    /** --dynamic: generate-on-entry forest. The block in WRAM against the model, then the way out it gives. */
    function walkDynamic(): void {
        const Sh = require('../../dist/games/evermore/dark-forest/model/shifting');
        const Mz = require('../../dist/games/evermore/dark-forest/model/maze');
        const { cfg, extras } = DYNAMIC;
        const block = (): number[] => Array.from({ length: Sh.BLOCK.SIZE }, (_, i) => M.readMemory(Sh.MAZE_AT + i));
        const walkPad = (pad: number, ok: () => boolean, max: number) => { for (let i = 0; i < max; i++) { if (ok()) return true; frames(1, pad); } return ok(); };
        const isCell = (c: number) => c >= 0 && c < 250;
        // In: walk south until room 0x22 holds a part and the party stands in a real cell.
        let waited = 0;
        check('enters the forest', walkPad(PAD.S, () => r16(ROOM) === 0x22, 600));
        const tickIn = r16(0x7e0b19);
        const ready = until(() => { waited++; return block()[0] !== 0 && isCell(s16(CELL)) && r16(TEMPLATE) > 0; }, 4000);
        console.log(`    (the game ran ${Math.round((100 * ((r16(0x7e0b19) - tickIn) & 0xffff)) / Math.max(waited, 1))} % of the ${waited} frames to the first cell)`);
        check(`the enter script generated part ${block()[0]} (${waited} frames from the room load to the first cell)`, ready);
        if (!ready) { process.exit(1); }
        // The game's own frame counter ($7E:0B19, one per field tick) against emulated frames: below 100 % the game lags.
        let grown = 0;
        const tick0 = r16(0x7e0b19);
        const tickAt: number[] = [];
        const done = until(() => { grown++; tickAt.push(r16(0x7e0b19)); return (block()[Sh.BLOCK.PHASE] & Sh.PHASE.DONE) !== 0; }, 6000);
        const ticks = (r16(0x7e0b19) - tick0) & 0xffff;
        // The slowest second after the first one (the first is the fade-in, when the game does not tick).
        let worst = 100, worstAt = 0;
        for (let i = 60; i + 60 <= tickAt.length; i += 30) {
            const pct = Math.round((100 * ((tickAt[i + 60 - 1] - tickAt[i - 1]) & 0xffff)) / 60);
            if (pct < worst) { worst = pct; worstAt = i; }
        }
        if (process.env.WALK_WINDOWS) console.log(`    per 30 frames: ${Array.from({ length: Math.floor(tickAt.length / 30) }, (_, k) => (tickAt[k * 30 + 29] - (k ? tickAt[k * 30 - 1] : tick0)) & 0xffff).join(' ')}`);
        check(`the maze is done ${grown} frames after the first cell showed (the game ran ${Math.round((100 * ticks) / Math.max(grown, 1))} % of them, ${worst} % in its slowest second, from frame ${worstAt})`, done);
        check(`the game kept its speed while the maze grew (slowest second ${worst} %, at least 90 %)`, worst >= 90);
        const idle0 = r16(0x7e0b19);
        frames(120);
        console.log(`    (then standing still: the game ran ${Math.round((100 * ((r16(0x7e0b19) - idle0) & 0xffff)) / 120)} % of 120 frames)`);
        const first = Sh.decodeBlock(block());
        const model = Sh.generate(cfg, extras, first.state, first.seed);
        let cell = s16(CELL);
        const compare = (what: string): boolean => {
            const a = Sh.encodeBlock(model), b = block();
            const diff = a.findIndex((x: number, i: number) => x !== b[i]);
            check(`${what}: block = model${diff >= 0 ? ` (byte ${diff}: game ${b[diff]}, model ${a[diff]})` : ''}`, diff < 0);
            return diff < 0;
        };
        const arrive = (c: number): boolean => {
            const t = Sh.lookup(model, cfg, extras, c);
            // The room change may still be shifting (it yields every 8 moves): wait for the model's block.
            const want = Sh.encodeBlock(model);
            let waitedHere = 0;
            until(() => { waitedHere++; return block().every((x: number, i: number) => x === want[i]) && r16(TEMPLATE) === t; }, 900);
            changes.push(waitedHere);
            check(`cell ${c}: template ${r16(TEMPLATE)} (model ${t})`, r16(TEMPLATE) === t);
            return compare(`cell ${c}`) && r16(TEMPLATE) === t;
        };
        const changes: number[] = [];
        if (!arrive(cell)) { console.log(`${failures} failed`); process.exit(1); }
        changes.length = 0;
        const out = model.state === 1 ? { label: 'doubles', side: 'E' } : { label: 'boss', side: 'N' };
        let moves = 0;
        for (let guard = 0; guard < 400; guard++) {
            const f = Sh.decodeBlock(block());
            const exitCell = f.base + f.exit;
            const tpl = f.template(cell - f.base);
            if (cell === exitCell) {
                let left = false;
                for (const rect of DOORS[AREA[tpl]][out.side] ?? []) for (const shift of [0, -2, 2]) {
                    if (left) break;
                    frames(150);
                    const [x, y] = before(rect, out.side, shift);
                    w16(BOY + 0x1a, x); w16(BOY + 0x1c, y);
                    if (walkPad(PAD[out.side], () => r16(ROOM) === EXIT_ROOM[out.label], 600)) left = true;
                }
                check(`out of cell ${cell} (${out.side}) to the ${out.label} room 0x${EXIT_ROOM[out.label].toString(16)}: room 0x${r16(ROOM).toString(16)}`, left);
                break;
            }
            const way = Mz.path(Sh.toMaze(f), cell, exitCell);
            if (way.length < 2) { check(`a way from ${cell} to the exit ${exitCell}`, false); break; }
            const to = way[1], side = sideOf(cell, to);
            let arrived = false;
            for (const rect of DOORS[AREA[tpl]][side] ?? []) for (const shift of [0, -2, 2, -3, 3]) {
                if (arrived) break;
                frames(150);
                const [x, y] = before(rect, side, shift);
                w16(BOY + 0x1a, x); w16(BOY + 0x1c, y);
                if (walkPad(PAD[side], () => s16(CELL) !== cell, 240)) arrived = true;
            }
            moves++;
            if (!arrived) { check(`${cell} -> ${to} (${side}): no step`, false); console.log(`    Boy at (${r16(BOY + 0x1a)}, ${r16(BOY + 0x1c)}), HP ${r16(BOY + 0x2a)}`); break; }
            const now = s16(CELL);
            if (now !== to) check(`${cell} -> ${to} (${side}): reached ${now}`, false);
            cell = now;
            if (!arrive(cell)) break;
            if (shotDir && moves <= SHOTS) { frames(90); fs.mkdirSync(shotDir, { recursive: true }); fs.writeFileSync(path.join(shotDir, `dyn-${moves}-cell-${cell}.png`), png(heap().subarray(M._getScreenBuffer()), 512)); }
        }
        if (changes.length) console.log(`    room changes: the cell's template ${Math.round(changes.reduce((a, b) => a + b, 0) / changes.length)} frames after entering it on average, at most ${Math.max(...changes)}`);
        console.log(failures ? `${failures} failed` : `all ${moves} moves matched (${model.count.rewired} rewires, ${model.count.reversed} reversals, ${model.count.refused} refused)`);
        process.exit(failures ? 1 : 0);
    }
}
