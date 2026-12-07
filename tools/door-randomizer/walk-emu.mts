// Headless snes9x2005-wasm driver for the door walk: boot, save/load states, read WRAM, walk the
// active character onto a trigger, and judge an arrival (landed, control back, music).

import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vmContext from 'node:vm';
import { MARK_ADDR, ARRIVAL_ADDR, MARK_VALUE, DISPATCHED_VALUE, ARRIVAL_WAIT } from './walk-harness.mts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CORE = path.join(ROOT, 'src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');

/** WRAM (bus) the walk reads. Every one is documented under knowledge/wram or in docs/door-randomizer. */
export const W = {
    ROOM: 0x7e0adb,
    ORIGIN_X: 0x7e0f86,
    ORIGIN_Y: 0x7e0f88,
    ACTIVE: 0x7e0f42, // entity the player controls ($4E89 Boy, $4F37 Dog)
    BOY: 0x4e89,
    DOG: 0x4f37,
    IN_ANIM: 0x7e22eb, // bit 5
    CHANGE_MUSIC: 0x7e238d,
    ENTER_DIR: 0x7e238f,
    PACIFIED: 0x7e23bf,
    PALETTE: 0x7e2437,
    DOG_FORM: 0x7e2443,
    CURRENCY: 0x7e2348,
    UNAVAILABLE: 0x7e2261,
    SONG: 0x7e0e4d,
    VOLUME: 0x7e009a,
    FADE: 0x7e009b,
    STEP_LATCH: 0x7e2429,
    STEP_TABLE: 0x7e1064, // 24-bit pointer to the room's step-on records ($8F:ACBD)
    STEP_TABLE_SIZE: 0x7e1062, // their size in bytes, 6 per record // the step-on box the character stands in ($FFFF none): a box fires only when it differs
    MARK: 0x7e0000 + MARK_ADDR,
    ARRIVAL: 0x7e0000 + ARRIVAL_ADDR,
} as const;

/** The step-on gate's `BNE` after `LDA $003C,Y / BIT #$4000` ($8F:B07E, file offset in HiROM; map_collision_mechanics.md §7.2). */
const GATE_BNE_FILE = 0x0fb07e;
/** The B dispatcher's `BEQ` after `BIT #$8000` on the tile in front ($8F:CE46, file offset in HiROM). */
const INTERACT_BEQ_FILE = 0x0fce46;
/** Six bytes of the 4 MB image no build uses ($FF:FFE0, below the bank's last 32 bytes): the run cheat's record. */
const RUN_RECORD_BUS = 0xffffe0;
const RUN_RECORD_FILE = 0x3fffe0;

export const PAD ={ B: 0x8000, SELECT: 0x2000, UP: 0x0800, DOWN: 0x0400, LEFT: 0x0200, RIGHT: 0x0100 } as const;
const DIRS = [['UP', PAD.UP, 0, -1], ['DOWN', PAD.DOWN, 0, 1], ['LEFT', PAD.LEFT, -1, 0], ['RIGHT', PAD.RIGHT, 1, 0]] as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
export class Emu {
    private M: any;
    private size = 0;
    frames = 0;
    private constructor(M: any) { this.M = M; }

    static async boot(image: Uint8Array): Promise<Emu> {
        const g = globalThis as any;
        const M: any = await new Promise((resolve) => {
            g.Module = { locateFile: (f: string) => path.join(path.dirname(CORE), f), onRuntimeInitialized: () => resolve(g.Module) };
            g.require = require; g.__dirname = path.dirname(CORE); g.__filename = CORE;
            vmContext.runInThisContext(fs.readFileSync(CORE, 'utf8'), { filename: CORE });
        });
        const e = new Emu(M);
        const p = M._my_malloc(image.length);
        (g.HEAPU8 as Uint8Array).set(image, p);
        M._startWithRom(p, image.length, 44100);
        M._my_free(p);
        e.size = M._getStateSaveSize();
        return e;
    }

    r8(a: number): number { return this.M.readMemory(a); }
    r16(a: number): number { return this.M.readMemory(a) | (this.M.readMemory(a + 1) << 8); }
    w16(a: number, v: number): void { this.M.writeMemory(a, v & 0xff); this.M.writeMemory(a + 1, (v >> 8) & 0xff); }
    w8(a: number, v: number): void { this.M.writeMemory(a, v & 0xff); }
    /** The CPU→sound ports as the sound CPU reads them (ARAM $F4-$F7, `getApuView` bytes 12-15): $2142 counter, $2143 command. */
    apuPorts(): [number, number, number, number] {
        const p = this.M._getApuView();
        const h = (globalThis as any).HEAPU8 as Uint8Array;
        return [h[p + 12], h[p + 13], h[p + 14], h[p + 15]];
    }
    /** Make one precondition hold (`EdgeConditionText.set`, a `$7E` address): a flag bit, a byte or a word. */
    set(w: { addr: number; bit?: number; width?: 1 | 2; value: number }): void {
        const a = 0x7e0000 + w.addr;
        if (w.bit !== undefined) this.w8(a, w.value ? this.r8(a) | (1 << w.bit) : this.r8(a) & ~(1 << w.bit));
        else if (w.width === 1) this.w8(a, w.value);
        else this.w16(a, w.value);
    }
    step(pad = 0): void { this.M._setJoypadInput(pad); this.M._mainLoop(); this.frames++; }

    /**
     * One frame in which the step-on gate walks the step-on boxes whatever the collision word under the
     * character says: its `BNE` on bit 14 (`$8F:B07E`) becomes `BRA` in the running ROM for the frame, and
     * the latch `$2429` is cleared first, so the box the character stands in fires (the teleport cheat).
     * A write to the collision word `+0x3C` does not do it: the frame recomputes the word before the gate.
     */
    stepForcingStepOn(pad = 0): void {
        const M = this.M;
        if (M._readRomByte(GATE_BNE_FILE) !== 0xd0) throw new Error('$8F:B07E is not the step-on gate\'s BNE (another release?)');
        M._writeRomByte(GATE_BNE_FILE, 0x80);
        try { this.w16(W.STEP_LATCH, 0xffff); this.step(pad); } finally { M._writeRomByte(GATE_BNE_FILE, 0xd0); }
    }
    run(n: number, pad = 0): void { for (let i = 0; i < n; i++) this.step(pad); }

    /**
     * One frame in which B searches the B-trigger boxes in front of the character whatever the tile there
     * says: the B dispatcher's `BEQ` on bit 15 (`$8F:CE46`, map_collision_mechanics.md §7.1) becomes two
     * `NOP`s for the frame (the teleport cheat for B-triggers: a box whose tile lost its bit, or no tile).
     */
    stepForcingInteract(pad = 0): void {
        const M = this.M;
        if (M._readRomByte(INTERACT_BEQ_FILE) !== 0xf0) throw new Error('$8F:CE46 is not the B dispatcher\'s BEQ (another release?)');
        const rel = M._readRomByte(INTERACT_BEQ_FILE + 1);
        M._writeRomByte(INTERACT_BEQ_FILE, 0xea); M._writeRomByte(INTERACT_BEQ_FILE + 1, 0xea);
        try { this.step(pad); } finally { M._writeRomByte(INTERACT_BEQ_FILE, 0xf0); M._writeRomByte(INTERACT_BEQ_FILE + 1, rel); }
    }

    /**
     * One frame in which the step-on search sees a one-record table holding trigger `id` around the
     * character's own cell, so trigger `id` (a step-on or a B-trigger: both records are
     * `y1 x1 y2 x2 id`) runs where the character stands (the run cheat: no walking, no placing). The record
     * goes into unused ROM of the 4 MB image; the table pointer `$1064` and its size `$1062` (bytes) are
     * restored after the frame.
     */
    stepRunningTrigger(id: number, pad = 0): void {
        const M = this.M;
        const [x, y] = this.pos();
        const cx = (x >> 4) + this.r16(W.ORIGIN_X), cy = (y >> 4) + this.r16(W.ORIGIN_Y);
        const rec = [cy, cx, cy + 1, cx + 1, id & 0xff, id >> 8];
        for (let i = 0; i < 6; i++) M._writeRomByte(RUN_RECORD_FILE + i, rec[i]);
        const ptr = this.r16(W.STEP_TABLE), bank = this.r8(W.STEP_TABLE + 2), size = this.r16(W.STEP_TABLE_SIZE);
        this.w16(W.STEP_TABLE, RUN_RECORD_BUS & 0xffff); this.w8(W.STEP_TABLE + 2, RUN_RECORD_BUS >> 16); this.w16(W.STEP_TABLE_SIZE, 6);
        try { this.stepForcingStepOn(pad); } finally { this.w16(W.STEP_TABLE, ptr); this.w8(W.STEP_TABLE + 2, bank); this.w16(W.STEP_TABLE_SIZE, size); }
    }

    save(): Uint8Array {
        const p = this.M._saveState();
        const out = ((globalThis as any).HEAPU8 as Uint8Array).slice(p, p + this.size);
        this.M._my_free?.(p);
        return out;
    }
    load(s: Uint8Array): void {
        const p = this.M._my_malloc(s.length);
        ((globalThis as any).HEAPU8 as Uint8Array).set(s, p);
        this.M._loadState(p, s.length);
        this.M._my_free(p);
    }

    room(): number { return this.r16(W.ROOM); }
    inAnim(): number { return (this.r8(W.IN_ANIM) >> 5) & 1; }
    marked(): boolean { return this.r16(W.MARK) === MARK_VALUE; }
    active(): number { return this.r16(W.ACTIVE); }
    pos(): [number, number] { const a = 0x7e0000 + this.active(); return [this.r16(a + 0x1a), this.r16(a + 0x1c)]; }
    boyHp(): number { return this.r16(0x7e0000 + W.BOY + 0x2a); }

    /**
     * Put the active character at pixel (x, y) of the current room. Only that one: stacking the
     * partner on the same spot blocks both (neither can move, measured headless).
     */
    place(x: number, y: number): void {
        const a = 0x7e0000 + this.active();
        this.w16(a + 0x1a, x);
        this.w16(a + 0x1c, y);
    }

    /** Put the other character `dx` px beside the active one (the teleport cheat: door scripts walk both to a spot and wait for both). */
    placePartner(dx = -12): void {
        const other = 0x7e0000 + (this.active() === W.BOY ? W.DOG : W.BOY);
        const [x, y] = this.pos();
        this.w16(other + 0x1a, x + dx);
        this.w16(other + 0x1c, y);
    }
}

export interface MoveProbe { dir: string; dist: number; left: boolean }

/** Drift (px) over `frames` with no input: a scripted walk-in or a conveyor moves the character anyway. */
function idleDrift(e: Emu, frames: number): [number, number] {
    const s = e.save();
    const [x0, y0] = e.pos();
    e.run(frames);
    const [x, y] = e.pos();
    e.load(s);
    return [x - x0, y - y0];
}

/**
 * From the current frame, hold each direction for `frames`; the state is restored afterwards.
 * `dist` is how far the input moved the character along that direction beyond the idle drift.
 */
export function probeMoves(e: Emu, frames = 40): MoveProbe[] {
    const s = e.save();
    const room = e.room();
    const [x0, y0] = e.pos();
    const [ix, iy] = idleDrift(e, frames);
    const out: MoveProbe[] = [];
    for (const [dir, mask, ux, uy] of DIRS) {
        e.load(s);
        let left = false;
        for (let f = 0; f < frames; f++) {
            e.step(mask);
            if (e.room() !== room || e.inAnim() || e.marked()) { left = true; break; }
        }
        const [x, y] = e.pos();
        out.push({ dir, dist: Math.max(0, Math.round((x - x0 - ix) * ux + (y - y0 - iy) * uy)), left });
    }
    e.load(s);
    return out;
}

/** True when the character stands still on its own and input moves it at least `minPx` in some direction (or through a door). */
export function hasControl(e: Emu, minPx = 6): boolean {
    // A walk-in still running is not control yet: input only bends it (measured in 0x26).
    const [dx, dy] = idleDrift(e, 16);
    if (Math.abs(dx) + Math.abs(dy) > 2) return false;
    return probeMoves(e, 16).some((m) => m.dist >= minPx || m.left);
}

export interface ArrivalOutcome {
    status: 'OK' | 'WRONG_ROOM' | 'NO_LANDING' | 'NO_CONTROL' | 'TRAPPED' | 'DIED' | 'BOUNCED';
    room: number;
    /** Rooms seen while waiting for the landing, the room the arrival started in first. */
    visited: number[];
    framesToLand: number;
    framesToControl: number;
    /** B presses were needed (dialogue or a first-visit cutscene). */
    neededB: boolean;
    landedPx: [number, number];
    /** Distance (px) between the load_map point and where the character stands with control. */
    offPx: number;
    moves: MoveProbe[];
    song: number;
    volume: number;
    /** The lowest music volume seen from the hand-over to control: a fade or a restart dips it. */
    minVolume: number;
    /** Every song id seen from the hand-over to control, in order. */
    songs: number[];
    /**
     * Sound-driver commands sent from the hand-over to control ($2143 each time the $2142 counter moves):
     * `$06` plays a song, `$1C`/`$1A` precede a music change, `$0E` uploads a package. A song that plays
     * on sends none of `$06`/`$0E`.
     */
    apuCommands: number[];
    fade: number;
    changeMusic: number;
    inAnim: number;
    active: number;
}

/**
 * Run from "the arrival script has just been chosen" until the player has control in the new
 * room, then judge it. `loadX/loadY` are load_map's 8-px coordinates (absolute).
 */
export function judgeArrival(e: Emu, targetMap: number, loadX: number, loadY: number): ArrivalOutcome {
    const startRoom = e.room();
    const visited = [startRoom];
    let framesToLand = -1;
    let minVolume = e.r8(W.VOLUME);
    const songs = [e.r16(W.SONG)];
    const apuCommands: number[] = [];
    let counter = e.apuPorts()[2];
    const listen = (): void => {
        const [, , c, cmd] = e.apuPorts();
        if (c !== counter) { counter = c; apuCommands.push(cmd); }
        minVolume = Math.min(minVolume, e.r8(W.VOLUME));
        const s = e.r16(W.SONG);
        if (s !== songs[songs.length - 1]) songs.push(s);
    };
    for (let f = 0; f < 900; f++) {
        e.step(0);
        listen();
        if (e.room() !== visited[visited.length - 1]) visited.push(e.room());
        if (e.r16(W.MARK) === DISPATCHED_VALUE) { e.w16(W.MARK, 0); e.w16(W.ARRIVAL, ARRIVAL_WAIT); }
        if (e.room() !== startRoom || f > 30) {
            if (e.room() === targetMap && !e.inAnim()) { framesToLand = f; break; }
        }
    }
    const base = (): Omit<ArrivalOutcome, 'status'> => {
        const [px, py] = e.pos();
        const ox = loadX * 8; // load_map's x/y are 8-px units from the room's top left
        const oy = loadY * 8;
        return {
            room: e.room(), visited, framesToLand, framesToControl: -1, neededB: false, landedPx: [px, py],
            offPx: Math.round(Math.hypot(px - ox, py - oy)), moves: [],
            song: e.r16(W.SONG), volume: e.r8(W.VOLUME), minVolume, songs, apuCommands, fade: e.r8(W.FADE), changeMusic: e.r16(W.CHANGE_MUSIC),
            inAnim: e.inAnim(), active: e.active(),
        };
    };
    if (framesToLand < 0) return { status: e.room() === targetMap ? 'NO_LANDING' : 'WRONG_ROOM', ...base() };
    // Wait for control: idle first (walk-in, fade), then tap B through any dialogue.
    let framesToControl = -1;
    let neededB = false;
    for (let t = 0; t < 60; t++) {
        if (e.room() !== targetMap || e.marked()) break;
        if (hasControl(e)) { framesToControl = t * 30; break; }
        const tap = t >= 4;
        if (tap) neededB = true;
        for (let f = 0; f < 30; f++) { e.step(tap && f % 10 < 2 ? PAD.B : 0); listen(); }
        if (e.boyHp() === 0) break;
    }
    const out = { ...base(), framesToControl, neededB };
    if (e.boyHp() === 0) return { status: 'DIED', ...out };
    if (e.room() !== targetMap || e.marked()) return { status: 'BOUNCED', ...out };
    if (framesToControl < 0) return { status: 'NO_CONTROL', ...out };
    out.moves = probeMoves(e);
    const free = Math.max(0, ...out.moves.filter((m) => !m.left).map((m) => m.dist));
    return { status: free <= 24 ? 'TRAPPED' : 'OK', ...out };
}

/** Departure signature: the state an exit hands to whatever arrival follows. */
export function departureState(e: Emu): Record<string, number> {
    return {
        song: e.r16(W.SONG), volume: e.r8(W.VOLUME), fade: e.r8(W.FADE), changeMusic: e.r16(W.CHANGE_MUSIC),
        inAnim: e.inAnim(), enterDir: e.r16(W.ENTER_DIR), active: e.active(), unavailable: e.r8(W.UNAVAILABLE),
        palette: e.r16(W.PALETTE), pacified: e.r16(W.PACIFIED), dogForm: e.r16(W.DOG_FORM), currency: e.r8(W.CURRENCY),
    };
}

export { DIRS };
