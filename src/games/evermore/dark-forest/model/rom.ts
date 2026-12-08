// Ownership: the Dark Forest in the user's ROM — reading the maze out of room 0x22's scripts, and
// writing a new one into an extended copy that starts in the save-point room before it. Pure.
//
// Everything is found from the room's own triggers (docs/scripts/dark-forest.md):
//   step trigger -> `call` the room-change script (`$99:BC6D` in the US ROM)
//     its template chain: `if temp[1] in {..}: temp[5] = k` for k = 1..14, ending at `label_19`
//     label_19 calls sub 4 (camera; it calls sub 10, the canopy chain), sub 5 (objects),
//     sub 6 (owl, vendor, Oglin), sub 7 (where the party lands)
//   B triggers: the sniff and the sign scripts, `if temp[1] == cell`.
// A new maze replaces the two chains with calls into the extension and turns off the per-cell
// extras (sniff loot, signs, NPCs, the owl) on cells whose template changed. The result is read
// back with the same reader before it is returned.

import * as vm from '../../script-vm';
import type { Instruction, Term } from '../../script-vm';
import { hiromFileOffset as fileOf } from '../../../../platform';
import { layoutProblems, neighbour, problems, routes, selectOwlCells, templateOf } from './maze';
import type { Difficulty, Exit, Maze, OwlMode, Side } from './maze';
import { makeStepTrigger } from './oob';
import type { StepTrigger } from './oob';

export const FOREST_ROOM = 0x22;
/** Gothica — the Dark Forest's entrance with the save point, where Play starts. */
export const BEFORE_ROOM = 0x21;
/** Where Play puts the Boy in room 0x21 (8px units): in front of the way into the forest. */
export const BEFORE_AT = { x: 14, y: 33 };
/** The intro's first script code (`ADDRESS.INTRO_FIRST_CODE_EXECUTED`, as the map editor's export uses it). */
export const INTRO_FIRST_CODE = 0x92e0ca;
/** The extension (4th MB): new script code here; the map editor's export uses $BC:8000 and $BD:8000. */
export const CODE_AT = 0xbcc000;
export const VANILLA_SIZE = 0x300000, EXPANDED_SIZE = 0x400000;

/**
 * What an exit is called, from the room its branch of the room-change script loads (our names):
 * 0x21 the entrance, 0x20 Timberdrake's clearing, 0x1F the Doubles clearing — its west side (x < 50)
 * where part 1 ends, its east side where the bridge leads into part 2.
 */
function exitLabel(room: number, x: number): string {
    if (room === 0x21) return 'entrance';
    if (room === 0x20) return 'boss';
    if (room === 0x1f) return x < 50 ? 'doubles' : 'bridge';
    return `room ${room.toString(16)}`;
}

/** Byte addresses of one compare `temp[1] == cell` (or `arg[0] == cell`): its constant term. */
interface CellCompare { cell: number; at: number; subOp: number; size: number; worth: boolean }
/** A canopy choice: the `write_tile_pair FOREGROUND_OFFSET_X/Y, x, y` instruction's bytes. */
interface Canopy { x: number; y: number; bytes: number[] }

export interface ForestScripts {
    roomChange: number;
    /** Where the template chain starts and where it ends (label_19). */
    chainAt: number; chainEnd: number;
    /** True when the chain is our call into the extension (a patched ROM). */
    patched: boolean;
    sub: { camera: number; objects: number; extras: number; landing: number; canopy: number };
    cells: Map<number, number>;
    canopy: Canopy[];
    /** Canopy index per cell. */
    canopyOf: Map<number, number>;
    /** Per-cell extras: sniff spots, signs, owl and NPC lists. */
    extras: CellCompare[];
    /** Sub 6's roll for the cell's enemies, `arg[0] = random() & 3` (0: none), when found: its expression's address and size. */
    enemyRoll: { at: number; size: number } | null;
    exits: Exit[];
    /** The exit tests of the room-change script (`arg[0] == n` before a `load_map`): the constant's bytes, by exit. */
    exitSites: (ConstSite & { label: string })[];
    /** The enter script's `temp[1] = n` (the cell an arrival starts from): the constant's bytes. */
    arrivalSites: ConstSite[];
    /** The owl: sub 6's chain `if cells: teleport_tile(owl, spot)`, else hidden. Null when not found. */
    owl: Owl | null;
}

/** A constant term in a script: its value, address and size (with its sub-op byte). */
interface ConstSite { value: number; at: number; size: number }
/** One spot the owl is put at: the whole `teleport_tile` instruction and its 8px-tile -> pixel coordinates. */
interface OwlSpot { bytes: number[]; x: number; y: number }
interface Owl {
    /** Where the chain starts (or our redirect), the instruction that hides the owl, and where a match goes on (the enemies). */
    start: number; hide: number[]; hideAt: number; after: number;
    spots: OwlSpot[];
    /** Spot index per cell. */
    spotOf: Map<number, number>;
    /** Per canopy choice, the spot vanilla uses with it most (the owl sits in the canopy). */
    spotOfCanopy: Map<number, number>;
}

export const OP = { END: 0x00, GOTO: 0x04, JUMP_IF_FALSE: 0x09, WRITE_TEMP_WORD: 0x19, WRITE_ARG_WORD: 0x1a, TILE_PAIR: 0x1b, LOAD_MAP: 0x22, CALL: 0x29, TELEPORT_TILE: 0x42, NOP: 0x4d, TEXT: 0x51, CALL_BACK: 0xa6 };
export const SUB = { RANDOM: 0x2a, AND: 0x24, BYTE: 0x02, WORD: 0x04, TEMP_WORD_SIGNED: 0x0d, LOCAL_WORD_SIGNED: 0x12, EQ: 0x22, OR: 0x27, BIT_OR: 0x25, PUSH: 0x29 };

function constOf(t: Term): number | null {
    const small = vm.smallConstant(t.subOp);
    if (small !== null) return small;
    const v = t.value ?? 0;
    if (t.subOp === 0x01) return (v | 0xff00) - 0x10000;
    if (t.subOp === 0x02 || t.subOp === 0x04) return v;
    if (t.subOp === 0x03) return v - 0x10000;
    return null;
}

/** The cell variable: `arg[0]` (local word 0) or `temp[1]` (temp word 1). */
const isCellRead = (t: Term) => (t.subOp === SUB.LOCAL_WORD_SIGNED && t.value === 0) || (t.subOp === SUB.TEMP_WORD_SIGNED && t.value === 1);

/** Each term with its address. */
function termsAt(e: vm.Expression): { term: Term; at: number }[] {
    let p = e.address;
    return e.terms.map((term) => { const at = p; p = vm.advance(p, 1 + term.spec.size); return { term, at }; });
}

/**
 * The cells an expression `cell == a || cell == b ...` names, or null for any other expression.
 * Only compares joined by `||` (and `|`: vanilla's canopy list has one, `== 101 | == 137`).
 */
function cellList(e: vm.Expression): number[] | null {
    const out: number[] = [];
    const t = e.terms;
    for (let i = 0; i < t.length;) {
        const s = t[i].subOp;
        if (s === SUB.PUSH || s === SUB.OR || s === SUB.BIT_OR) { i++; continue; }
        if (!isCellRead(t[i]) || t[i + 1]?.subOp !== SUB.PUSH || t[i + 3]?.subOp !== SUB.EQ) return null;
        const c = t[i + 2] ? constOf(t[i + 2]) : null;
        if (c === null) return null;
        out.push(c);
        i += 4;
    }
    return out.length ? out : null;
}

/**
 * Every `temp[1] == c` compare in an expression, with the constant's address. Only `temp[1]`: in
 * sub 6, `arg[0]` is the enemy roll (`arg[0] == 0`: none, `== 3`: two), not a cell, and switching
 * those off spawned enemies in every cell.
 */
function compares(e: vm.Expression, trigger: boolean): CellCompare[] {
    const at = termsAt(e), out: CellCompare[] = [];
    for (let i = 0; i + 3 < at.length; i++) {
        const [r, p, c, q] = at.slice(i, i + 4).map((x) => x.term);
        const v = constOf(c);
        if (r.subOp === SUB.TEMP_WORD_SIGNED && r.value === 1 && p.subOp === SUB.PUSH && q.subOp === SUB.EQ && v !== null && v >= 0) {
            out.push({ cell: v, at: at[i + 2].at, subOp: c.subOp, size: 1 + c.spec.size, worth: trigger });
        }
    }
    // In sub 6 a test of one cell places an NPC (the vendor, the Oglin); lists of cells move the owl.
    if (!trigger && out.length === 1) out[0].worth = true;
    return out;
}

export const exprOf = (ins: Instruction) => { const o = ins.operands.find((x) => x.k === 'E'); return o && o.k === 'E' ? o.expr : null; };

/** Blocks `if cells: <action>` chained by their false branches, from `at`; stops at the first instruction that is not one. */
function blocks(sr: vm.ScriptRom, at: number, action: (ins: Instruction) => boolean): { cells: number[]; action: Instruction; jump: Instruction }[] {
    const out: { cells: number[]; action: Instruction; jump: Instruction }[] = [];
    for (let guard = 0; guard < 64; guard++) {
        const jump = vm.decodeAt(sr, at);
        const e = jump.opcode === OP.JUMP_IF_FALSE ? exprOf(jump) : null;
        const cells = e ? cellList(e) : null;
        if (!cells || jump.target === null) break;
        const act = vm.decodeAt(sr, jump.next);
        if (!action(act)) break;
        out.push({ cells, action: act, jump });
        at = jump.target;
    }
    return out;
}

const isTemplateWrite = (i: Instruction) => i.opcode === OP.WRITE_TEMP_WORD && i.operands[0].k === 'u16' && i.operands[0].value === 5;
const isCanopyWrite = (i: Instruction) => i.opcode === OP.TILE_PAIR;
/** A `call` into the extension followed by a jump or `end`: our redirect. */
const isRedirect = (sr: vm.ScriptRom, at: number) => { const i = vm.decodeAt(sr, at); return i.opcode === OP.CALL && i.target !== null && i.target >= 0xa00000; };

/** Read the forest's scripts and its maze. Throws when room 0x22 is not the forest this knows. */
export function readForest(rom: Uint8Array): ForestScripts {
    const sr = new vm.ScriptRom(rom);
    const room = vm.roomScripts(sr, FOREST_ROOM);
    const steps = room.triggers.filter((t) => t.kind === 'step');
    const calls = new Set(steps.map((t) => { const i = vm.scriptInstructions(sr, t.script).find((x) => x.opcode === OP.CALL); return i?.target ?? 0; }));
    if (calls.size !== 1 || calls.has(0)) throw new Error('room 0x22: the step triggers do not share one room-change script');
    const roomChange = [...calls][0];

    // The template chain: the first jump whose expression is a cell list, or our redirect.
    let at = roomChange, chainAt = 0;
    for (let guard = 0; guard < 80 && !chainAt; guard++) {
        const i = vm.decodeAt(sr, at);
        const e = i.opcode === OP.JUMP_IF_FALSE ? exprOf(i) : null;
        if ((e && cellList(e) && isTemplateWrite(vm.decodeAt(sr, i.next))) || isRedirect(sr, at)) chainAt = at;
        else at = i.next;
    }
    if (!chainAt) throw new Error('room 0x22: no template chain in the room-change script');
    const patched = isRedirect(sr, chainAt);
    let chainEnd: number, list: ReturnType<typeof blocks>;
    if (patched) {
        const call = vm.decodeAt(sr, chainAt), jump = vm.decodeAt(sr, call.next);
        chainEnd = jump.target!;
        list = blocks(sr, call.target!, isTemplateWrite);
    } else {
        list = blocks(sr, chainAt, isTemplateWrite);
        const goto = vm.decodeAt(sr, list[0].action.next);
        chainEnd = goto.target!;
    }
    const cells = new Map<number, number>();
    for (const b of list) {
        const k = constOf(exprOf(b.action)!.terms[0]);
        for (const c of b.cells) if (!cells.has(c) && k !== null) cells.set(c, k);
    }

    // label_19: the subs, in order.
    const subs: number[] = [];
    for (let p = chainEnd, guard = 0; guard < 12; guard++) {
        const i = vm.decodeAt(sr, p);
        if (i.opcode === OP.CALL_BACK && i.target !== null) subs.push(i.target);
        if (i.opcode === OP.END) break;
        p = i.next;
    }
    if (subs.length < 4) throw new Error('room 0x22: the room-change script does not call its four subs');
    const [camera, objects, extras, landing] = subs;
    const canopySub = vm.scriptInstructions(sr, camera).find((i) => i.opcode === OP.CALL_BACK)?.target;
    if (!canopySub) throw new Error('room 0x22: the camera sub calls no canopy sub');

    // The canopy chain: after `arg[0] = temp[1]`, or behind our redirect.
    const canopyStart = isRedirect(sr, canopySub) ? vm.decodeAt(sr, canopySub).target! : vm.decodeAt(sr, canopySub).next;
    const canopy: Canopy[] = [], canopyOf = new Map<number, number>();
    for (const b of blocks(sr, canopyStart, isCanopyWrite)) {
        const num = (o: vm.Operand) => ('value' in o ? Number(o.value) : 0);
        const x = num(b.action.operands[2]), y = num(b.action.operands[3]);
        let k = canopy.findIndex((c) => c.x === x && c.y === y);
        if (k < 0) {
            const off = fileOf(b.action.address);
            k = canopy.push({ x, y, bytes: [...rom.subarray(off, off + b.action.size)] }) - 1;
        }
        for (const c of b.cells) if (!canopyOf.has(c)) canopyOf.set(c, k);
    }

    // Per-cell extras: the sniff and sign scripts (B triggers) and sub 6.
    const bScripts = new Set(room.triggers.filter((t) => t.kind === 'b').map((t) => t.script));
    const found: CellCompare[] = [];
    for (const s of [extras, ...bScripts]) {
        for (const i of vm.scriptInstructions(sr, s)) for (const o of i.operands) if (o.k === 'E') found.push(...compares(o.expr, bScripts.has(s)));
    }

    // The enemy roll: sub 6's `arg[0] = random() & 3`.
    let enemyRoll: ForestScripts['enemyRoll'] = null;
    for (const i of vm.scriptInstructions(sr, extras)) {
        const e = i.opcode === OP.WRITE_ARG_WORD ? exprOf(i) : null;
        if (e && e.terms.map((t) => t.subOp).join() === [SUB.RANDOM, SUB.PUSH, 0x33, SUB.AND].join()) enemyRoll = { at: e.address, size: e.size };
    }

    // The exit tests and the arrival cells.
    const exitSites: ForestScripts['exitSites'] = [];
    for (let p = roomChange; p < chainAt;) {
        const i = vm.decodeAt(sr, p);
        const e = i.opcode === OP.JUMP_IF_FALSE ? exprOf(i) : null;
        const one = e ? cellList(e) : null;
        if (e && one && one.length === 1) {
            let q = i.next;
            for (let k = 0; k < 4; k++) {
                const a = vm.decodeAt(sr, q);
                if (a.opcode === OP.LOAD_MAP) {
                    const f = fileOf(a.address);
                    const c = termsAt(e)[2];
                    exitSites.push({ value: one[0], at: c.at, size: 1 + c.term.spec.size, label: exitLabel(rom[f + 3] | (rom[f + 4] << 8), rom[f + 1]) });
                    break;
                }
                q = a.next;
            }
        }
        p = i.next;
    }
    const arrivalSites: ConstSite[] = [];
    for (const i of room.enter === null ? [] : vm.scriptInstructions(sr, room.enter)) {
        const e = i.opcode === OP.WRITE_TEMP_WORD && i.operands[0].k === 'u16' && i.operands[0].value === 1 ? exprOf(i) : null;
        const v = e && e.terms.length === 1 ? constOf(e.terms[0]) : null;
        if (e && v !== null) arrivalSites.push({ value: v, at: e.address, size: e.size });
    }
    const labelOf = new Map(exitSites.map((x) => [x.value, x.label]));

    // The owl chain in sub 6.
    const owl = readOwl(sr, rom, extras, canopyOf);
    const inOwl = (at: number) => owl !== null && at >= owl.start && at < owl.hideAt;
    for (let k = found.length - 1; k >= 0; k--) if (inOwl(found[k].at)) found.splice(k, 1);

    // Exits: the open sides of the maze that lead off it, named by the cell they set.
    const exits: Exit[] = [];
    for (const [c, t] of cells) for (const d of templateOf(t)?.sides ?? '') {
        const n = neighbour(c, d as Side);
        if (n !== null && cells.has(n)) continue;
        // Off the grid's edge too: the cell number is still `temp[1]` +-1 / +-10 (cell 170 west is 169).
        const to = c + ({ N: -10, E: 1, S: 10, W: -1 } as const)[d as Side];
        exits.push({ cell: c, side: d as Side, to, label: labelOf.get(to) ?? `cell ${to}` });
    }
    return { roomChange, chainAt, chainEnd, patched, sub: { camera, objects, extras, landing, canopy: canopySub }, cells, canopy, canopyOf, extras: found, enemyRoll, exits, exitSites, arrivalSites, owl };
}

/**
 * Sub 6's owl chain: blocks `if temp[1] in {..}: teleport_tile(owl, (x, y)); goto <enemies>`, the
 * last one's false branch hiding the owl (`animate(owl, $10, 4)`); or our redirect `call; goto`.
 */
function readOwl(sr: vm.ScriptRom, rom: Uint8Array, sub6: number, canopyOf: Map<number, number>): Owl | null {
    const isTeleport = (i: Instruction) => i.opcode === OP.TELEPORT_TILE;
    let start = 0;
    for (const i of vm.scriptInstructions(sr, sub6)) {
        const e = i.opcode === OP.JUMP_IF_FALSE ? exprOf(i) : null;
        if ((e && cellList(e) && isTeleport(vm.decodeAt(sr, i.next))) || isRedirect(sr, i.address)) { start = i.address; break; }
    }
    if (!start) return null;
    const redirect = isRedirect(sr, start);
    const call = vm.decodeAt(sr, start);
    const list = blocks(sr, redirect ? call.target! : start, isTeleport);
    if (!list.length) return null;
    const hideAt = list[list.length - 1].jump.target!;
    const hideIns = vm.decodeAt(sr, hideAt);
    const after = redirect ? vm.decodeAt(sr, call.next).target! : vm.decodeAt(sr, list[0].action.next).target!;
    const spots: OwlSpot[] = [], spotOf = new Map<number, number>();
    for (const b of list) {
        const off = fileOf(b.action.address), bytes = [...rom.subarray(off, off + b.action.size)];
        const opX = b.action.operands[1];
        const opY = b.action.operands[2];
        const x = (opX && 'value' in opX ? Number(opX.value) : 0) * 8;
        const y = (opY && 'value' in opY ? Number(opY.value) : 0) * 8;
        let k = spots.findIndex((s) => s.bytes.join() === bytes.join());
        if (k < 0) k = spots.push({ bytes, x, y }) - 1;
        for (const c of b.cells) if (!spotOf.has(c)) spotOf.set(c, k);
    }
    const count = new Map<string, number>();
    for (const [c, k] of spotOf) { const key = `${canopyOf.get(c)}:${k}`; count.set(key, (count.get(key) ?? 0) + 1); }
    const spotOfCanopy = new Map<number, number>();
    const best = new Map<number, number>();
    for (const [key, n] of count) {
        const [cs, ks] = key.split(':');
        if (cs === 'undefined') continue;
        if (n > (best.get(+cs) ?? 0)) { best.set(+cs, n); spotOfCanopy.set(+cs, +ks); }
    }
    const hf = fileOf(hideAt);
    return { start: redirect ? start : start, hide: [...rom.subarray(hf, hf + hideIns.size)], hideAt: redirect ? start + 7 : hideAt, after, spots, spotOf, spotOfCanopy };
}

/** The vanilla maze of a ROM. */
export function readMaze(rom: Uint8Array): Maze {
    const f = readForest(rom);
    return { cells: f.cells, exits: f.exits };
}

// ---- Writing ---------------------------------------------------------------------------------

/** A constant term (`last`: the expression's final byte, bit 7 set). */
export function constBytes(v: number, last = false): number[] {
    const end = last ? 0x80 : 0;
    if (v >= 0 && v <= 15) return [(0x30 + v) | end];
    if (v >= -16 && v <= -1) return [(0x40 + v + 16) | end];
    if (v >= 16 && v <= 31) return [(0x60 + v - 16) | end];
    if (v >= 0 && v <= 0xff) return [SUB.BYTE | end, v];
    return [SUB.WORD | end, v & 0xff, (v >> 8) & 0xff];
}

/** `temp[v] == a || temp[v] == b ...`, postfix (`v`: the temp byte offset, 1 = the cell). */
function cellsExpr(cells: number[], variable = 1): number[] {
    const read = [SUB.TEMP_WORD_SIGNED, variable & 0xff, variable >> 8];
    const out: number[] = [];
    cells.forEach((c, i) => {
        if (i > 0) out.push(SUB.PUSH);
        out.push(...read, SUB.PUSH, ...constBytes(c), SUB.EQ);
        if (i > 0) out.push(SUB.OR);
    });
    out[out.length - 1] |= 0x80;
    return out;
}

/** Up to 16 cells per test, so no expression comes near the 256-byte limit. */
const chunks = <T>(a: T[], n = 16): T[][] => a.length ? [a.slice(0, n), ...chunks(a.slice(n), n)] : [];

/** A subroutine: for each group, `if temp[variable] in cells: <action>; end`; then `tail`, `end`. */
export function chainCode(groups: { cells: number[]; action: number[] }[], tail: number[] = [], variable = 1): number[] {
    const out: number[] = [];
    for (const g of groups) for (const cells of chunks(g.cells)) {
        const e = cellsExpr(cells, variable);
        const rel = g.action.length + 1;   // past the action and its `end`
        out.push(OP.JUMP_IF_FALSE, ...e, rel & 0xff, (rel >> 8) & 0xff, ...g.action, OP.END);
    }
    out.push(...tail, OP.END);
    return out;
}

/** Write `v` into a constant term of `size` bytes, keeping its end bit; throws when it does not fit. */
function writeConst(rom: Uint8Array, site: ConstSite, v: number): void {
    const f = fileOf(site.at), last = rom[f] & 0x80;
    if (site.size === 1) {
        const b = constBytes(v);
        if (b.length !== 1) throw new Error(`${v} does not fit a one-byte constant`);
        rom[f] = b[0] | last;
    } else if (site.size === 2) {
        if (v < 0 || v > 0xff) throw new Error(`${v} does not fit a byte constant`);
        rom[f] = SUB.BYTE | last; rom[f + 1] = v;
    } else if (site.size === 3) {
        rom[f] = SUB.WORD | last; rom[f + 1] = v & 0xff; rom[f + 2] = (v >> 8) & 0xff;
    } else throw new Error(`a ${site.size}-byte constant`);
}

export const u24 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff];
export const busOf = (file: number) => 0x800000 | (((file >> 16) & 0x3f) << 16) | (file & 0xffff);

export interface PatchReport {
    cells: number; changed: number; codeAt: number; codeBytes: number;
    /** Per-cell extras turned off because their cell changed template. */
    extrasOff: number[]; extrasKept: number[];
    enemies: boolean;
    invincible: boolean;
    /** Cells the owl shows in (the routes, filtered by owl mode). */
    owls: number[];
    /** The exits' numbers (`temp[1]` beyond the grid) as written. */
    exits: { label: string; to: number }[];
    start: { room: number; x: number; y: number };
}

export interface BuildOptions {
    /** Picks the canopy of cells that need a new one. */
    seed?: number;
    /** Default on; off: sub 6's roll is 0, no cell spawns any. */
    enemies?: boolean;
    /** Set Boy & Dog INVINCIBLE attribute when entering a cell so enemies stay active without killing a fresh Boy. */
    invincible?: boolean;
    /** Default on: the owl perches in the canopy of cells on the routes; or an explicit OwlMode. */
    owls?: boolean | OwlMode;
    /** Difficulty used when `owls` is `'auto'`. */
    difficulty?: Difficulty;
}

/**
 * The vanilla ROM extended to 4 MB with `maze` in room 0x22 and the game starting in room 0x21.
 * Throws when the maze is not playable or the result does not read back as `maze`.
 */
export function buildForestRom(vanilla: ArrayLike<number>, maze: Maze, opts: BuildOptions = {}): { rom: Uint8Array; report: PatchReport } {
    const seed = opts.seed ?? 0;
    const src = Uint8Array.from(vanilla);
    if (src.length !== VANILLA_SIZE) throw new Error(`expected the 3 MB vanilla ROM, got ${src.length} bytes`);
    const forest = readForest(src);
    if (forest.patched) throw new Error('this ROM already has a generated forest');
    // Any footprint within the parts' rows, the forest's exits (moved along their sides), no wall that disagrees.
    const bad = [...layoutProblems({ cells: forest.cells, exits: forest.exits }, maze), ...problems(maze)];
    if (bad.length) throw new Error(`the maze is not playable: ${bad.slice(0, 3).join('; ')}`);
    const rom = new Uint8Array(EXPANDED_SIZE);
    rom.set(src, 0);

    // 1. The template chain, as a call into the extension.
    const byTemplate = new Map<number, number[]>();
    for (const [c, t] of maze.cells) byTemplate.set(t, [...(byTemplate.get(t) ?? []), c]);
    const invBytes = opts.invincible ? [0xa9, 0xd0, 0xe4, 0xa9, 0xd1, 0xe4] : [];
    const templateCode = chainCode([...byTemplate].sort((a, b) => a[0] - b[0]).map(([t, cells]) => ({ cells, action: [OP.WRITE_TEMP_WORD, 0x05, 0x00, ...constBytes(t, true), ...invBytes] })));

    // 2. The canopy: a cell keeps its own while its area keeps its width (areas 1-2 wide, 3-5 narrow), else one its kind uses.
    const wide = (t: number | undefined) => (templateOf(t ?? 0)?.area ?? 0) <= 2;
    const pool = (w: boolean) => [...new Set([...forest.canopyOf].filter(([c]) => wide(forest.cells.get(c)) === w).map(([, k]) => k))].sort((a, b) => a - b);
    const groups = new Map<number, number[]>(), canopyOf = new Map<number, number>();
    for (const [c, t] of maze.cells) {
        const own = forest.canopyOf.get(c);
        const ok = own !== undefined && wide(forest.cells.get(c)) === wide(t);
        const p = pool(wide(t));
        const k = ok ? own! : p[(c * 7 + seed) % p.length];
        groups.set(k, [...(groups.get(k) ?? []), c]);
        canopyOf.set(c, k);
    }
    const canopyCode = chainCode([...groups].sort((a, b) => a[0] - b[0]).map(([k, cells]) => ({ cells, action: forest.canopy[k].bytes })));

    // 3. The owl: on every route cell (vanilla's hint: its owl sits in the canopy of each cell on the
    //    way), at the spot vanilla uses with that cell's canopy; hidden everywhere else.
    const owl = forest.owl;
    if (!owl) throw new Error('room 0x22: no owl chain in sub 6');
    //    A cell that keeps its vanilla canopy keeps its vanilla spot.
    const spotOf = (c: number): number | undefined =>
        canopyOf.get(c) === forest.canopyOf.get(c) && owl.spotOf.has(c) ? owl.spotOf.get(c) : owl.spotOfCanopy.get(canopyOf.get(c)!);
    const owlMode: OwlMode = typeof opts.owls === 'string' ? opts.owls : opts.owls === false ? 'off' : 'all';
    const routeCells = routes(maze).flatMap((r) => r.cells);
    const owlCells = selectOwlCells(maze, routeCells, seed, owlMode, opts.difficulty ?? 'medium').filter((c) => spotOf(c) !== undefined);
    const bySpot = new Map<number, number[]>();
    for (const c of owlCells) { const k = spotOf(c)!; bySpot.set(k, [...(bySpot.get(k) ?? []), c]); }
    const owlCode = chainCode([...bySpot].sort((a, b) => a[0] - b[0]).map(([k, cells]) => ({ cells, action: owl.spots[k].bytes })), owl.hide);

    const codeFile = fileOf(CODE_AT);
    const templateAt = CODE_AT, canopyAt = CODE_AT + templateCode.length, owlAt = canopyAt + canopyCode.length;
    rom.set(templateCode, codeFile);
    rom.set(canopyCode, codeFile + templateCode.length);
    rom.set(owlCode, codeFile + templateCode.length + canopyCode.length);
    const toOwlNext = vm.pack(owl.after) - (vm.pack(owl.start) + 7);
    rom.set([OP.CALL, ...u24(vm.pack(owlAt)), OP.GOTO, toOwlNext & 0xff, (toOwlNext >> 8) & 0xff], fileOf(owl.start));

    // 4. The exits: each exit test of the room-change script and each arrival `temp[1] = n` of the
    //    enter script get the exit's new number (the step in from it lands on the new exit cell).
    const exitWritten: { label: string; to: number }[] = [];
    for (const e of forest.exits) {
        const now = maze.exits.find((x) => x.label === e.label)!;
        const sites = forest.exitSites.filter((x) => x.label === e.label);
        if (!sites.length) throw new Error(`room 0x22: no exit test for ${e.label}`);
        for (const x of sites) writeConst(rom, x, now.to);
        for (const x of forest.arrivalSites) if (x.value === e.to) writeConst(rom, x, now.to);
        exitWritten.push({ label: e.label, to: now.to });
    }

    // Redirects: `call new; goto label_19` over the chain's start; `call new; end` over the canopy sub's start.
    const chain = fileOf(forest.chainAt);
    const back = vm.pack(forest.chainEnd) - (vm.pack(forest.chainAt) + 7);
    rom.set([OP.CALL, ...u24(vm.pack(templateAt)), OP.GOTO, back & 0xff, (back >> 8) & 0xff], chain);
    rom.set([OP.CALL, ...u24(vm.pack(canopyAt)), OP.END], fileOf(forest.sub.canopy));

    // 5. Extras on changed cells: the compare's constant becomes one no cell has (-1, or 255).
    const changed = new Set([...maze.cells].filter(([c, t]) => forest.cells.get(c) !== t).map(([c]) => c));
    const off = new Set<number>(), kept = new Set<number>();
    for (const x of forest.extras) {
        if (!maze.cells.has(x.cell)) continue;
        if (!changed.has(x.cell)) { kept.add(x.cell); continue; }
        const f = fileOf(x.at), last = rom[f] & 0x80;
        if (x.size === 1) rom[f] = (0x40 + 15) | last;          // -1
        else if (x.subOp === SUB.BYTE) rom[f + 1] = 0xff;         // 255
        else { rom[f + 1] = 0xff; rom[f + 2] = 0x7f; }            // 32767
        off.add(x.cell);
    }

    // 6. No enemies (a Boy fresh from the intro does not survive the forest's): the roll is 0, every
    //    term a constant 0 so the expression keeps its length.
    if (opts.enemies === false) {
        if (!forest.enemyRoll) throw new Error('room 0x22: no enemy roll in sub 6');
        const f = fileOf(forest.enemyRoll.at);
        for (let k = 0; k < forest.enemyRoll.size; k++) rom[f + k] = 0x30 | (k === forest.enemyRoll.size - 1 ? 0x80 : 0);
    }

    // 7. Start in room 0x21: the intro's first code becomes `load_map(x, y, 0x21); end`.
    rom.set([OP.LOAD_MAP, BEFORE_AT.x, BEFORE_AT.y, BEFORE_ROOM, 0x00, OP.END], fileOf(INTRO_FIRST_CODE));
    fixChecksum(rom);

    // Read back.
    const back2 = readForest(rom);
    const same = back2.patched && back2.cells.size === maze.cells.size && [...maze.cells].every(([c, t]) => back2.cells.get(c) === t);
    if (!same) throw new Error('check: the patched ROM does not read back as the maze');
    if ([...maze.cells.keys()].some((c) => !back2.canopyOf.has(c))) throw new Error('check: a cell has no canopy');
    const exitKey = (x: Exit[]) => x.map((e) => `${e.label}:${e.cell}${e.side}${e.to}`).sort().join();
    if (exitKey(back2.exits) !== exitKey(maze.exits)) throw new Error(`check: the exits read back as ${exitKey(back2.exits)}`);
    if ([...(back2.owl?.spotOf.keys() ?? [])].sort().join() !== [...owlCells].sort().join()) throw new Error('check: the owl cells do not read back');
    const intro = vm.decodeAt(new vm.ScriptRom(rom), INTRO_FIRST_CODE);
    if (intro.opcode !== OP.LOAD_MAP) throw new Error('check: the intro does not load room 0x21');
    for (const k of [...kept]) if (off.has(k)) kept.delete(k);
    return {
        rom,
        report: {
            cells: maze.cells.size, changed: changed.size, codeAt: busOf(codeFile), codeBytes: templateCode.length + canopyCode.length + owlCode.length,
            extrasOff: [...off].sort((a, b) => a - b), extrasKept: [...kept].sort((a, b) => a - b),
            enemies: opts.enemies !== false,
            invincible: Boolean(opts.invincible),
            owls: [...owlCells].sort((a, b) => a - b), exits: exitWritten,
            start: { room: BEFORE_ROOM, ...BEFORE_AT },
        },
    };
}

/** Recompute the HiROM header checksum over the whole image. */
export function fixChecksum(rom: Uint8Array) {
    rom[0xffdc] = 0xff; rom[0xffdd] = 0xff; rom[0xffde] = 0; rom[0xffdf] = 0;
    let sum = 0;
    for (let i = 0; i < rom.length; i++) sum = (sum + rom[i]) & 0xffff;
    rom[0xffde] = sum & 0xff; rom[0xffdf] = sum >> 8;
    rom[0xffdc] = ~sum & 0xff; rom[0xffdd] = (~sum >> 8) & 0xff;
}

/** Cells the owl shows in. */
export const owlCells = (f: ForestScripts): number[] => [...(f.owl?.spotOf.keys() ?? [])].sort((a, b) => a - b);

/** Decode room 0x22's 17 step-on triggers and their ±1 / ±10 cell deltas straight from the ROM. */
export function readStepTriggers(rom: Uint8Array): StepTrigger[] {
    const sr = new vm.ScriptRom(rom);
    const room = vm.roomScripts(sr, FOREST_ROOM);
    const out: StepTrigger[] = [];
    let index = 0;
    for (const t of room.triggers) {
        if (t.kind !== 'step') continue;
        let side: Side | null = null;
        for (const ins of vm.scriptInstructions(sr, t.script)) {
            if (ins.opcode !== OP.WRITE_TEMP_WORD || ins.operands[0].k !== 'u16' || ins.operands[0].value !== 1) continue;
            const e = exprOf(ins);
            if (!e || e.terms.length < 4) continue;
            if (e.terms[0].subOp !== SUB.TEMP_WORD_SIGNED || e.terms[0].value !== 1 || e.terms[1].subOp !== SUB.PUSH) continue;
            const val = constOf(e.terms[2]);
            const op = e.terms[3].subOp;
            if (val === null || (op !== 0x1a && op !== 0x1b)) continue;
            const delta = op === 0x1a ? val : -val;
            if (delta === -10) side = 'N';
            else if (delta === 10) side = 'S';
            else if (delta === -1) side = 'W';
            else if (delta === 1) side = 'E';
            if (side) break;
        }
        if (side) out.push(makeStepTrigger(index, side, t.x1, t.y1, t.x2, t.y2, room.originX, room.originY));
        index++;
    }
    return out;
}

/** Cells whose extras (sniff spot, sign, NPC; not the owl) are worth keeping when a maze is generated. */
export function extraCells(f: ForestScripts): number[] {
    return [...new Set(f.extras.filter((x) => x.worth).map((x) => x.cell))].filter((c) => f.cells.has(c)).sort((a, b) => a - b);
}

