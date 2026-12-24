// The bindings manifest: one row per SOE_BIND in reconstructed-c/, with what the recomp needs to bind it without hand
// code (SecretOfEvermoreRecomp tools/bindings.mts writes its SOE_LEAVES rows, `hle` lines and CMake list from it) and
// what keeps a binding from being exact (missing marks, I/O not through soe_io_*). The generic helper takes the entry's
// X width from m8/x8, and the host's soe_stp hands over to the ROM at the STP (recomp src/soe_bindings.c).
// Facts only (addresses, widths, counts): no ROM bytes. Read from the user's ROM, its CDL library and the C.
//
//   node tools/c-to-rom/manifest.mts [--out <file>] [--rom <file>] [--summary]
//
// Default output: out/recomp/asar/recomp/bindings.json, beside the seeds `npm run recomp` writes (it runs this), which
// the recomp's tools/import.mts copies to src/bound-c/bindings.json.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { REPO, stripHeader } from './emu.mts';
import { walk, cdlFor, type Line } from './disasm.mts';
import { bindings, sourceFiles } from './build.mts';

const require = createRequire(import.meta.url);
const hex6 = (v: number) => v.toString(16).toUpperCase().padStart(6, '0');

const COND = new Set([0x10, 0x30, 0x50, 0x70, 0x90, 0xB0, 0xD0, 0xF0]);
const PUSHES: Record<number, string> = { 0x48: 'PHA', 0xDA: 'PHX', 0x5A: 'PHY', 0x08: 'PHP', 0x8B: 'PHB', 0x0B: 'PHD', 0x4B: 'PHK', 0xF4: 'PEA', 0xD4: 'PEI', 0x62: 'PER' };
/** Opcodes whose operand is DB-relative: absolute, absolute indexed and the (dp) indirect modes. */
export function dbRelative(op: number): boolean {
    const g = op & 0x03, mode = op & 0x1F;
    if ((g === 0x01 || g === 0x03) && op !== 0x89 && [0x0D, 0x19, 0x1D, 0x01, 0x11, 0x13].includes(mode)) return true;
    if ((op & 0x1F) === 0x12 && (op & 0x03) === 0x02) return true;                           // (dp)
    return [0x0E, 0x2E, 0x4E, 0x6E, 0xCE, 0xEE, 0x0C, 0x1C, 0x1E, 0x3E, 0x5E, 0x7E, 0xDE, 0xFE, 0x2C, 0x3C, 0x8C, 0x8E,
        0x9C, 0x9E, 0xAC, 0xAE, 0xBC, 0xBE, 0xCC, 0xEC].includes(op);
}
/** A DB-relative operand at a fixed address: absolute, not indexed or indirect. */
function dbFixed(l: Line): number | null {
    const op = l.bytes[0], g = op & 0x03, mode = op & 0x1F;
    const fixed = (g === 0x01 || g === 0x03) ? mode === 0x0D
        : [0x0E, 0x2E, 0x4E, 0x6E, 0xCE, 0xEE, 0x0C, 0x1C, 0x2C, 0x8C, 0x8E, 0x9C, 0xAC, 0xAE, 0xCC, 0xEC].includes(op);
    return fixed ? l.bytes[1] | l.bytes[2] << 8 : null;
}
/** A DB-relative operand whose address the bank can move into a system bank's I/O area ($2000-$7FFF): indexed and
 * indirect modes, or a fixed address inside that area that is no I/O register. A fixed address below $2000 or from
 * $8000 is WRAM or ROM in every bank soe_bus maps, so it needs no DB gate; a fixed I/O register is dbIo. */
/** A fixed DB-relative operand that is memory with DB $7E alone: $2000-$7FFF, no I/O register. */
export function dbUnmapped(l: Line): boolean {
    const a = dbFixed(l);
    return a !== null && a >= 0x2000 && a < 0x8000 && !isIo(a);
}
export function dbRisky(l: Line): boolean {
    const a = dbFixed(l);
    if (a === null) return !lowIndexed(l);
    return a >= 0x2000 && a < 0x8000 && !isIo(a);
}
/** abs,X and abs,Y: the 16-bit base plus an index register. */
/** abs,Y: the ALU group's abs,y and LDX abs,y. */
const ABS_Y = new Set([0x19, 0x39, 0x59, 0x79, 0x99, 0xB9, 0xD9, 0xF9, 0xBE]);
const ABS_INDEXED = new Set([0x19, 0x1D, 0x39, 0x3D, 0x59, 0x5D, 0x79, 0x7D, 0x99, 0x9D, 0xB9, 0xBD, 0xD9, 0xDD, 0xF9, 0xFD,
    0x1E, 0x3E, 0x5E, 0x7E, 0xDE, 0xFE, 0x9E, 0xBC, 0xBE, 0x3C]);
/** An indexed operand on a table in the low WRAM ($0AD2,x: base below $2000), the same memory under DB $7E and a system
 * bank as long as base + index stays below $2000. The index is not known here: should it reach $2000-$7FFF under a
 * system bank (I/O or open bus on the hardware), the recomp's soe_bus stops the run loudly, it never goes on silently.
 * Indirect operands and a register used as the pointer itself ($0000,y) stay risky. */
function lowIndexed(l: Line): boolean {
    if (!ABS_INDEXED.has(l.bytes[0]) || l.bytes.length !== 3) return false;
    const base = l.bytes[1] | l.bytes[2] << 8;
    return base >= 0x0100 && base < 0x2000;
}
/** A DB-relative operand that names an I/O register (`STA $2116`): I/O only while DB is a system bank ($00-$3F,
 * $80-$BF), WRAM with DB $7E. The C reaches it through soe_io_*, so the C runs only with DB in a system bank. */
export function dbIo(l: Line): boolean {
    const a = dbFixed(l);
    return a !== null && isIo(a);
}
/** The DB a routine sets for itself before anything can read it, or null: at its entry a straight-line PHB; PEA $hhll;
 * PLB; PLB (DB $hh) or PHB; PHK; PLB (its own bank), after nothing but pushes and REP/SEP, and every other PLB right
 * before its RTL/RTS (the caller's DB back). Its DB-relative operands and callees then never see the entry DB, so the
 * row needs no DB gate (combat_hitbox_tables_and_collision_init, vram_tile_lru_queues_reset: entered with DB $80; G1
 * runs each C from real entries with their own DB). */
export function ownDb(lines: Line[], entry: number): number | null {
    const at = new Map(lines.map(l => [l.pc, l]));
    const next = (l: Line) => at.get((l.pc & 0xFF0000) | ((l.pc + l.bytes.length) & 0xFFFF));
    let l = at.get(entry);
    while (l && [0x08, 0x48, 0xDA, 0x5A, 0xC2, 0xE2].includes(l.bytes[0])) l = next(l);
    if (!l || l.bytes[0] !== 0x8B) return null;                                      // PHB
    const prologue = new Set<number>();
    let db: number;
    const a = next(l), b = a && next(a), c = b && next(b);
    if (a?.bytes[0] === 0xF4 && b?.bytes[0] === 0xAB && c?.bytes[0] === 0xAB) { db = a.bytes[2]; prologue.add(b.pc).add(c.pc); }
    else if (a?.bytes[0] === 0x4B && b?.bytes[0] === 0xAB) { db = (entry >> 16) & 0xFF; prologue.add(b.pc); }
    else return null;
    for (const x of lines) {
        if (x.bytes[0] !== 0xAB || prologue.has(x.pc)) continue;
        const r = next(x);
        if (!r || (r.bytes[0] !== 0x6B && r.bytes[0] !== 0x60)) return null;           // PLB not right before RTL/RTS
    }
    return db;
}
const LONG = (op: number) => (op & 0x03) === 0x03 && ((op & 0x1F) === 0x0F || (op & 0x1F) === 0x1F);
const isIo = (a: number) => (a >= 0x2100 && a < 0x2200) || a === 0x4016 || a === 0x4017 || (a >= 0x4200 && a < 0x4400);

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
/** File offsets of the fixed soe_call_* targets in (comment-free) C: code the C runs as ROM. A computed target
 * (`0x900000u | handler`, a dispatch through a table) is walked to the next mark instead. */
export function romCallTargets(code: string): Set<number> {
    return new Set([...code.matchAll(/soe_call_(?:rtl|rts|rom)\(\s*0x([0-9A-Fa-f]{6})[uUlL]*\s*,/g)].map(m => parseInt(m[1], 16) & 0x3FFFFF));
}
/** Where each non-static C function of reconstructed-c/ is defined (a helper one file shares with others). */
let definedIn: Map<string, string> | null = null;
function functionFiles(all: { file: string }[]): Map<string, string> {
    if (definedIn) return definedIn;
    definedIn = new Map();
    for (const f of new Set(all.map(b => b.file))) {
        const code = stripComments(readFileSync(join(REPO, f), 'utf8'));
        for (const m of code.matchAll(/^(?!static\b)[A-Za-z_][\w \t*]*?\b(\w+)\s*\([^;{}()]*\)\s*\{/gm)) definedIn.set(m[1], f);
    }
    return definedIn;
}
/** The C of a file (comments stripped), the headers it includes from its own folder, and every file whose C it calls:
 * another binding's C (`<name>_bind(r)`) or a shared helper defined there, transitively. That C runs on the same walk. */
function withCalledC(file: string, all: { name: string; file: string }[]): string[] {
    const fileOf = new Map(functionFiles(all));
    for (const b of all) fileOf.set(b.name + '_bind', b.file);
    const out: string[] = [], seen = new Set<string>(), todo = [file];
    while (todo.length) {
        const f = todo.pop()!;
        if (seen.has(f)) continue;
        seen.add(f);
        let text: string;
        try { text = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
        for (const m of text.matchAll(/^#include\s+"([\w.-]+\.h)"/gm)) todo.push(join(dirname(f), m[1]));
        const code = stripComments(text);
        out.push(code);
        for (const m of code.matchAll(/\b(\w+)\s*\(/g)) { const d = fileOf.get(m[1]); if (d) todo.push(d); }
    }
    return out;
}
/** The SOE_AT marks of a file and of the C it calls (withCalledC): they run their marks on the same walk
 * (entity_set_flag_0040 falls into anim_start_record; script_jump_relative ends in soe_script_jump_back_tail). */
export function marksWithCalledC(file: string, all: { name: string; file: string }[]): Set<number> {
    const marks = new Set<number>();
    for (const code of withCalledC(file, all))
        for (const m of code.matchAll(/SOE_AT(?:_LOOP)?\(\s*0x([0-9A-Fa-f]{1,4})\s*[,)]/g)) marks.add(parseInt(m[1], 16));
    return marks;
}

export interface ManifestRow {
    name: string; file: string; source_sha1: string;
    entry: string; body: string; ret: 'RTL' | 'RTS';
    /** Entry widths as the CDL recorded them (null: the entry was never recorded). */
    m8: boolean | null; x8: boolean | null;
    /** The code sets both widths itself before anything depends on them ([JML,] REP #$30 first: an interrupt handler): the C
     * runs with any entry widths. */
    any_mx: boolean;
    /** The asm (callees included) has a DB-relative operand that DB could move into I/O (dbRisky): the C runs only with
     * DB $7E/$7F. */
    wdb: boolean;
    /** The operands behind wdb (`$bank:pc text`, callees included): what a DB gate would have to prove instead. */
    db_risky: string[];
    /** Every risky operand is abs,Y on a 16-bit Y that nothing in the closure changes (sub_8CA58A: ADC $0000,y with Y a
     * pointer into the low WRAM): base + width of the highest. With DB in a system bank the recomp runs the C when
     * Y + this stays at or below $2000, where those operands are the same WRAM as under DB $7E. 0: no such gate. */
    y_ptr_span: number;
    /** The asm (callees included) names an I/O register DB-relative (dbIo): the C, which reaches it through soe_io_*,
     * runs only with DB in a system bank, where those operands are I/O (with DB $7E they are WRAM). It overrides wdb:
     * the C's other DB-relative accesses go through soe_bus, which stops the run loudly if one lands in $2000-$7FFF. */
    sdb: boolean;
    /** A drafted C without a gate although its asm has operands that DB moves: it follows DB itself (ABS*, soe_db_*). */
    any_db: boolean;
    /** The body is tools/c-to-rom/draft.mts's. */
    drafted: boolean;
    /** The C declares SOE_DB_GATE(name): its own check, at the entry, that a DB outside $7E/$7F is safe for it. */
    db_gate: boolean;
    insns: number;
    /** A backward branch or jump inside the routine: no static bound on its path. */
    loop: boolean;
    /** Master clocks the longest loop-free path can take (instructions x 10 cycles x 8 clocks), its callees included
     * (a C may inline them, and a call through soe_call_* is checked again on return); null with a loop anywhere. */
    bound: number | null;
    /** Instructions of the routine and every routine it calls (JSR/JSL with a fixed target), and whether one loops. */
    closure_insns: number; closure_loop: boolean;
    branches: number; entry_marked: boolean; unmarked_targets: string[];
    calls: string[]; c_calls_rom: number;
    io: string[]; c_soe_io: number; c_raw_io: number;
    pushes: string[]; c_soe_push: number;
    indirect_jumps: number;
    /** Other bindings whose C this C calls directly (`<name>_bind(r)`): compiled with it, and their blockers are its own. */
    c_deps: string[];
    /** The C uses the asm's stack past its own pushes (soe_pull*, soe_tcs, soe_own_return): it may return to its caller's
     * caller, so no C calls it directly (soe_call_* does: the helper then follows its return). */
    moves_stack: boolean;
    /** Why the recomp cannot bind it as it stands (empty: it can). */
    blockers: string[];
}

/** The value of a `#define NAME 0x...` in reconstructed-c/include/soe_ram.h (an address name the C uses), or NaN. */
let ramDefines: Map<string, number> | null = null;
function ramAddr(name: string): number {
    if (!ramDefines) {
        ramDefines = new Map();
        const text = readFileSync(join(REPO, 'reconstructed-c/include/soe_ram.h'), 'utf8');
        for (const m of text.matchAll(/^#define\s+(\w+)\s+0x([0-9A-Fa-f]+)u?\b/gm)) ramDefines.set(m[1], parseInt(m[2], 16));
    }
    return ramDefines.get(name) ?? NaN;
}
/** Can the code run in a circle that passes no SOE_AT_LOOP mark (`heads`)? At such a mark the recomp checks the slice again, so
 * a loop with one costs at most one pass between two checks. A jump back to code that does not come round again is no loop. */
function loops(lines: Line[], heads: Set<number>): boolean {
    const at = new Map(lines.map(l => [l.pc & 0xFFFF, l])), state = new Map<number, 1 | 2>();
    const next = (l: Line): number[] => {
        const op = l.bytes[0], pc = l.pc & 0xFFFF, abs = l.bytes[1] | l.bytes[2] << 8, on = (pc + l.bytes.length) & 0xFFFF;
        const rel = (pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF;
        if (COND.has(op)) return [rel, on];
        if (op === 0x80) return [rel];
        if (op === 0x82) return [(pc + 3 + abs) & 0xFFFF];
        if (op === 0x4C) return [abs];
        if (op === 0x7C) return (l.to ?? []).map(t => t & 0xFFFF);
        const jump = /^RTS to \$..([0-9A-F]{4})$/.exec(l.text);
        if (jump) return [parseInt(jump[1], 16)];
        return [0x60, 0x6B, 0x40, 0x5C, 0x6C, 0xDC, 0xDB, 0x00, 0x02].includes(op) ? [] : [on];
    };
    for (const l of lines) {
        const st: [number, number][] = [[l.pc & 0xFFFF, 0]];
        while (st.length) {
            const top = st[st.length - 1], me = at.get(top[0]);
            if (top[1] === 0) { if (!me || state.get(top[0]) === 2 || heads.has(top[0])) { st.pop(); continue; } state.set(top[0], 1); }
            const n = next(me!);
            if (top[1] >= n.length) { state.set(top[0], 2); st.pop(); continue; }
            const to = n[top[1]++];
            if (state.get(to) === 1 && !heads.has(to)) return true;
            if (!state.has(to)) st.push([to, 0]);
        }
    }
    return false;
}
/** The loop heads the C marks with SOE_AT_LOOP: its own and those of the C it calls. */
const loopMarks = (code: string): Set<number> => new Set([...code.matchAll(/SOE_AT_LOOP\(\s*0x([0-9A-Fa-f]+)/g)].map(m => parseInt(m[1], 16) & 0xFFFF));
/** The routine and everything it calls with a fixed target (callees walked with the CDL's widths at their entry),
 * except the callees the C runs as ROM code through soe_call_*: those run on the clock and the recomp checks the
 * slice again after each (SecretOfEvermoreRecomp call_rom), so their time is not the C's. */
function calleeClosure(rom: Uint8Array, cdl: Uint8Array, entry: number, m8: boolean, x8: boolean, asRom: Set<number>, heads: Set<number>, marks: Set<number>) {
    const seen = new Set<number>();
    let insns = 0, loop = false, wdb = false, sdb = false, yWritten = false, ySpan = 0, yOnly = true;
    const risky: string[] = [];
    // ownDbAbove: a caller on this path set its own DB first (ownDb): the entry DB never reaches this code
    const visit = (pc: number, pm: boolean, px: boolean, depth: number, ownDbAbove = false) => {
        if (depth > 0 && asRom.has(pc & 0x3FFFFF)) return;
        if (seen.has(pc)) { loop ||= depth > 0 && pc === entry; return; }
        seen.add(pc);
        if (depth > 8) { loop = true; yWritten = true; return; } // deeper than the cost walk follows: no bound, nor a known Y
        const f = cdl[pc & 0x3FFFFF];
        const lines = walk(rom, pc, cdl, f & 0x01 ? !!(f & 0x20) : pm, f & 0x01 ? !!(f & 0x10) : px, 4000, asRom, false, marks);
        insns += lines.length;
        if (loops(lines, heads)) loop = true;
        // a callee that sets its own DB (math_vector_2d_angle_and_distance_calc: PHB; PHK; PLB) needs no gate on the caller
        const free = ownDbAbove || (depth > 0 && ownDb(lines, pc) !== null);
        for (const l of lines) {
            const op = l.bytes[0];
            if (!free && dbRelative(op) && dbRisky(l)) {
                wdb = true; risky.push(`${hex6(l.pc)} ${l.text}`);
                if (ABS_Y.has(op) && l.bytes.length === 3 && !l.x8) ySpan = Math.max(ySpan, (l.bytes[1] | l.bytes[2] << 8) + (l.m8 && op !== 0xBE ? 1 : 2));
                else yOnly = false;
            }
            // Y changes: loads, transfers, steps, pulls, an 8-bit index (SEP with bit 4), XCE
            if ([0xA0, 0xA4, 0xAC, 0xB4, 0xBC, 0xA8, 0x9B, 0xC8, 0x88, 0x7A, 0xFB].includes(op) || (op === 0xE2 && (l.bytes[1] & 0x10))) yWritten = true;
            if (!free && dbRelative(op) && dbIo(l)) sdb = true;
            if (op === 0xFC || (op === 0x7C && !l.to?.length) || op === 0x6C || op === 0xDC) { loop = true; yWritten = true; }   // through a table: no static closure
            if (op === 0x5C) visit(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1, free);   // JML: a tail
            if (op === 0x20) visit((l.pc & 0xFF0000) | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1, free);
            if (op === 0x22) visit(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1, free);
        }
    };
    visit(entry, m8, x8, 0);
    return { insns, loop, wdb, sdb, risky, ySpan: yOnly && !yWritten && ySpan <= 0x2000 ? ySpan : 0 };
}

/** Every file offset the routine's code or the code it calls (JSR/JSL with a fixed target, 8 deep) runs, jumps, branches
 * or calls to. soe_call_* is walked to the asm's JSL/JSR to its target, its JMP/JML/BRA/BRL there or the target itself
 * (a tail: the ROM code finishes the routine; recomp soe_cost_call): a target outside this set would stop the walk. */
function reachable(rom: Uint8Array, cdl: Uint8Array | null, entry: number, m8: boolean, x8: boolean, marks: Set<number>): Set<number> {
    const out = new Set<number>(), seen = new Set<number>();
    const visit = (pc: number, pm: boolean, px: boolean, depth: number) => {
        if (seen.has(pc) || depth > 8) return;
        seen.add(pc);
        const f = cdl ? cdl[pc & 0x3FFFFF] : 0;
        for (const l of walk(rom, pc, cdl, f & 0x01 ? !!(f & 0x20) : pm, f & 0x01 ? !!(f & 0x10) : px, 4000, new Set(), false, marks)) {
            const op = l.bytes[0], bank = l.pc & 0xFF0000, abs = l.bytes[1] | l.bytes[2] << 8;
            out.add(l.pc & 0x3FFFFF);
            if (op === 0x4C) out.add((bank | abs) & 0x3FFFFF);
            if (op === 0x5C) { out.add((l.bytes[3] << 16 | abs) & 0x3FFFFF); visit(l.bytes[3] << 16 | abs, l.m8, l.x8, depth + 1); }
            if (op === 0x80) out.add((bank | ((l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF)) & 0x3FFFFF);
            if (op === 0x82) out.add((bank | ((l.pc + 3 + abs) & 0xFFFF)) & 0x3FFFFF);
            if (op === 0x20) { out.add((bank | abs) & 0x3FFFFF); visit(bank | abs, l.m8, l.x8, depth + 1); }
            if (op === 0x22) { out.add((l.bytes[3] << 16 | abs) & 0x3FFFFF); visit(l.bytes[3] << 16 | abs, l.m8, l.x8, depth + 1); }
        }
    };
    visit(entry, m8, x8, 0);
    return out;
}

/** Per row: the soe_call_* targets of its file and what its asm reaches (calls, jumps, its own code). */
const reachedBy = new Map<ManifestRow, { asRom: Set<number>; reached: Set<number> }>();

/** Is this binding's body the generator's: a file of its own, or a body replaced in a hand-written file. */
const isDraft = (text: string, name: string): boolean => /^ \* Drafted from the asm by tools\/c-to-rom\/draft\.mts/m.test(text)
    || new RegExp(`The body is a draft \\(tools/c-to-rom/draft\\.mts --replace\\)[^/]*\\*/\\s*SOE_BIND\\(\\s*${name}\\s*,`).test(text);

function rowFor(rom: Uint8Array, cdl: Uint8Array | null, b: { name: string; addr: number; ret: 'RTL' | 'RTS'; file: string },
    all: { name: string; file: string }[]): ManifestRow {
    const text = readFileSync(join(REPO, b.file), 'utf8');
    // the file and the headers it includes from its own folder (tilemap_viewport.h: code two bindings share)
    const headers = [...text.matchAll(/^#include\s+"([\w.-]+\.h)"/gm)].map(m => join(REPO, dirname(b.file), m[1]))
        .filter(h => existsSync(h)).map(h => readFileSync(h, 'utf8'));
    const code = stripComments([text, ...headers].join('\n'));
    // The marks of this binding's function, the static helpers in its file and the binding C it calls (a mark per file
    // is an approximation check-marks.mts shares: two bindings in one file see each other's marks).
    const marks = marksWithCalledC(b.file, all);
    const flags = cdl ? cdl[b.addr & 0x3FFFFF] : 0;
    const recorded = !!(flags & 0x01);
    const m8 = recorded ? !!(flags & 0x20) : null, x8 = recorded ? !!(flags & 0x10) : null;
    const asRom = romCallTargets(code);
    // code the C hands to the ROM through soe_call_* is not the C's: the walk stops there (its branches need no marks)
    const lines: Line[] = walk(rom, b.addr, cdl, !!m8, !!x8, 4000, asRom, false, marks);
    // the C it calls hands its own soe_call_* targets to the ROM as well: their I/O and time are not this C's either
    const asRomAll = romCallTargets(withCalledC(b.file, all).join('\n'));
    const closure = calleeClosure(rom, cdl, b.addr, !!m8, !!x8, asRomAll, loopMarks(withCalledC(b.file, all).join('\n')), marks);
    const calls = new Set<string>(), io = new Set<string>(), pushes: string[] = [], unmarked: string[] = [];
    let branches = 0, indirect = 0, wdb = false, sdb = false, loop = false;
    const unmapped = new Set<number>();   // fixed DB-relative operands in $2000-$7FFF that are no I/O register
    for (const l of lines) {
        const op = l.bytes[0];
        const bank = l.pc & 0xFF0000;
        if (COND.has(op) || op === 0x80) {
            const t = (l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF;
            if (t <= (l.pc & 0xFFFF)) loop = true;
            if (COND.has(op)) { branches++; if (!marks.has(t)) unmarked.push(hex6(bank | t)); }
        }
        if (op === 0x82) { const t = (l.pc + 3 + (l.bytes[1] | l.bytes[2] << 8)) & 0xFFFF; if (t <= (l.pc & 0xFFFF)) loop = true; }
        if (op === 0x4C) { const t = l.bytes[1] | l.bytes[2] << 8; if (t <= (l.pc & 0xFFFF)) loop = true; }
        if (op === 0x20) calls.add(hex6(bank | l.bytes[1] | l.bytes[2] << 8));
        if (op === 0xFC) calls.add('(' + hex6(bank | l.bytes[1] | l.bytes[2] << 8) + ',x)');
        if (op === 0x22) calls.add(hex6(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8));
        if (op === 0x6C || op === 0x7C || op === 0xDC) indirect++;
        if (PUSHES[op]) pushes.push(PUSHES[op]);
        if (dbRelative(op)) {
            if (dbRisky(l)) wdb = true;
            if (dbIo(l)) sdb = true;
            const a = dbFixed(l);
            if (a !== null && a >= 0x2000 && a < 0x8000 && !isIo(a)) unmapped.add(a);
            if (l.bytes.length === 3 && isIo(l.bytes[1] | l.bytes[2] << 8)) io.add((l.bytes[1] | l.bytes[2] << 8).toString(16).toUpperCase());
        }
        if (LONG(op) && !(l.bytes[3] & 0x40) && isIo(l.bytes[1] | l.bytes[2] << 8)) io.add((l.bytes[1] | l.bytes[2] << 8).toString(16).toUpperCase());
    }
    if (closure.wdb) wdb = true;
    if (closure.sdb) sdb = true;
    const first = lines.find(l => l.pc === b.addr);
    const body = first ? (b.addr & 0xFF0000) | ((b.addr + first.bytes.length) & 0xFFFF) : b.addr;
    const stub = first?.bytes[0] === 0x5C ? first.bytes[3] << 16 | first.bytes[2] << 8 | first.bytes[1] : 0;   // a vector's JML: what it jumps to counts
    const head = stub ? walk(rom, stub, cdl, !!m8, !!x8, 1).find(l => l.pc === stub) : first;
    const any_mx = head?.bytes[0] === 0xC2 && (head.bytes[1] & 0x30) === 0x30;
    const count = (re: RegExp) => (code.match(re) || []).length;
    const row: ManifestRow = {
        name: b.name, file: b.file, source_sha1: createHash('sha1').update(text).digest('hex').slice(0, 16),
        entry: hex6(b.addr), body: hex6(body), ret: b.ret, m8, x8, any_mx, wdb, db_risky: closure.risky, y_ptr_span: asRomAll.size ? 0 : closure.ySpan, sdb,
        any_db: false, drafted: false, db_gate: new RegExp(`\\bSOE_DB_GATE\\(\\s*${b.name}\\s*\\)`).test(text),
        insns: lines.length, loop, bound: closure.loop ? null : closure.insns * 80,
        closure_insns: closure.insns, closure_loop: closure.loop,
        branches, entry_marked: marks.has(b.addr & 0xFFFF), unmarked_targets: unmarked,
        calls: [...calls], c_calls_rom: count(/soe_call_(rtl|rts|rom)\(/g),
        io: [...io], c_soe_io: (withCalledC(b.file, all).join('\n').match(/soe_(io|db)_(read|write)(8|16)\(|\bsoe_multiply\(/g) || []).length,   // a tail into bound C: its I/O is that C's c_raw_io: count(/\bIO(8|16)\(/g),
        pushes, c_soe_push: count(/SOE_PUSH\(/g), indirect_jumps: indirect,
        moves_stack: withCalledC(b.file, all).some(c => /\bsoe_(tcs|txs|pull8|pull16|own_return)\(/.test(c)),
        c_deps: [...new Set([...code.matchAll(/\b(\w+)_bind\s*\(/g)].map(m => m[1]).filter(n => n !== b.name))], blockers: [],
    };
    // a C that still reaches those registers through ABS8/ABS16 is right only where they are WRAM: the old DB gate.
    // The I/O may be in a C it calls (sprite_tile_vram_dma_enqueue: cgram_palette_dma_enqueue_or_immediate's soe_io_*).
    const ioInC = withCalledC(b.file, all).some(c => /soe_(io|db)_(read|write)(8|16)\(/.test(c));
    if (row.sdb && !ioInC) { row.sdb = false; row.wdb = true; }
    // the only DB risks are fixed unmapped addresses the C reaches through soe_io_* (screen_shake_init_light_profile:
    // STZ $2417 under DB $90, a dead write): the C is right only where they are unmapped, so in a system bank
    const ioAddrs = new Set([...code.matchAll(/soe_(?:io_(?:read|write)(?:8|16)\(\s*|db_(?:read|write)(?:8|16)\(\s*r,\s*)(0x[0-9A-Fa-f]+|[A-Z_][A-Z0-9_]*)/g)]
        .map(m => m[1].startsWith('0x') ? parseInt(m[1], 16) : ramAddr(m[1])));
    const fixedOnly = closure.risky.every(t => { const m = /\$([0-9A-F]{4})$/.exec(t); return !!m && unmapped.has(parseInt(m[1], 16)); });
    if (row.wdb && unmapped.size && fixedOnly && [...unmapped].every(a => ioAddrs.has(a))) { row.wdb = false; row.sdb = true; }
    // a routine that sets its own DB first needs no gate (ownDb), unless that DB is a system bank and the routine names
    // an address that is open bus there (then the sdb blocker below must see it)
    // and the C must switch r->db as the asm does, or touch nothing DB follows (a ROM callee gets r->db; ABS* reads it):
    // script_spawn_room_enter_script called script_allocate_slot with the entry DB
    const own = ownDb(lines, b.addr);
    const cFollowsDb = /\br->db\s*=[^=]/.test(code) || !/\bsoe_call_(rtl|rts|rom)\(|\bABSI?(8|16)\(/.test(code);
    if (own !== null && cFollowsDb && (own === 0x7E || own === 0x7F || !unmapped.size)) { row.wdb = false; row.sdb = false; }
    // the C says so itself (draft.mts follows DB through every path): no operand of the routine sees the entry DB where it matters
    const ownMark = new RegExp(`\\bSOE_OWN_DB\\(\\s*${b.name}\\b([^)]*)\\)`).exec(code);
    if (ownMark) {
        row.wdb = row.sdb = false; row.db_risky = [];
        for (const m of ownMark[1].matchAll(/0x([0-9A-Fa-f]{6})/g)) {             // but for the callees named: they run under the entry DB
            const at = parseInt(m[1], 16), f = cdl ? cdl[at & 0x3FFFFF] : 0;
            const c = calleeClosure(rom, cdl!, at, !!(f & 0x20), !!(f & 0x10), asRomAll, new Set(), marks);
            row.wdb ||= c.wdb; row.sdb ||= c.sdb; row.db_risky.push(...c.risky);
        }
        if (row.sdb) unmapped.clear();
    }
    // a drafted C reads every operand that follows DB through DB (ABS*, soe_bus; soe_db_* for a register), so it is the ROM's under any
    // DB, as long as no index reaches I/O ($2000-$7FFF of a system bank: soe_bus stops the run there, as for the rows with sdb and
    // lowIndexed). The wdb gate would keep the menus' C out for good (ring_options_loop: always DB $80). It stays where an operand
    // is WRAM with DB $7E alone (SOE_WRAM_DB).
    row.drafted = isDraft(text, b.name);
    if (row.drafted) {
        const needs = new RegExp(`\\bSOE_WRAM_DB\\(\\s*${b.name}\\s*\\)`).test(code);
        row.any_db = !needs && (row.wdb || row.sdb);
        row.wdb = needs; row.sdb = false; unmapped.clear();
    }
    const bl = row.blockers;
    if (m8 === null) bl.push('entry never recorded in the CDL (widths unknown)');
    if (branches && marks.size === 0) bl.push(`${branches} branches and no SOE_AT marks`);
    else if (unmarked.length) bl.push('branch targets without a mark: ' + unmarked.join(' '));
        const reached = reachable(rom, cdl, b.addr, !!m8, !!x8, marks);
    reachedBy.set(row, { asRom, reached });   // checked per file in manifest(): the targets are read per file
    if (row.c_raw_io) bl.push('raw IO8/IO16 in the C (use soe_io_*)');
    // with DB in a system bank such an operand is no WRAM (open bus: wram_game_state_dma_zero_fill's STZ $2F28); the
    // recomp's host bus aborts on it, soe_io_* does the access as the hardware does
    if (row.sdb) for (const a of unmapped) {
        if (!ioAddrs.has(a))
            bl.push(`$${a.toString(16).toUpperCase()} is unmapped while DB is a system bank (sdb): reach it through soe_io_*`);
    }
    if (io.size && !row.c_soe_io && !ownMark) bl.push('I/O registers ' + [...io].join(' ') + ' not through soe_io_*');
    return row;
}

export function manifest(romPath?: string): ManifestRow[] {
    const rom = stripHeader(new Uint8Array(readFileSync(romPath || require('../rom').baseRomOrExit('evermore'))));
    const cdl = cdlFor(rom);
    if (!cdl) throw new Error('manifest: no CDL library for this ROM (record one: cdl-recorder skill)');
    const all = bindings(sourceFiles());
    const rows = all.map(b => rowFor(rom, cdl, b, all));
    // a soe_call_* target that no binding of the file calls, jumps to or runs into would stop the recomp's walk
    for (const r of rows) {
        const own = reachedBy.get(r)!, sibling = rows.filter(o => o.file === r.file).map(o => reachedBy.get(o)!.reached);
        const unreached = [...own.asRom].filter(t => !sibling.some(s => s.has(t)));
        if (unreached.length) r.blockers.push('soe_call_* to ' + unreached.map(t => hex6(t)).join(' ') + ', which the asm neither calls nor jumps to');
    }
    // a C that calls another binding's C inlines it: that C is charged by the same walk, so its blockers are this one's
    const byName = new Map(rows.map(r => [r.name, r]));
    const own = new Map(rows.map(r => [r.name, [...r.blockers]]));
    for (const r of rows) {
        const seen = new Set<string>(), todo = [...r.c_deps];
        while (todo.length) {
            const n = todo.pop()!;
            if (seen.has(n) || n === r.name) continue;
            seen.add(n);
            const d = byName.get(n);
            if (!d) { r.blockers.push(`calls ${n}_bind, which no SOE_BIND defines`); continue; }
            for (const b of own.get(n)!) r.blockers.push(`through ${n}: ${b}`);
            todo.push(...d.c_deps);
        }
        r.c_deps = [...seen];
    }
    // What a drafted C calls directly under the DB it was entered with (SOE_ENTRY_DB, SOE_OWN_DB name them) must take that DB too: a
    // hand-written C may need $7E/$7F (wdb) or a system bank (sdb).
    const byEntry = new Map(rows.map(r => [parseInt(r.entry, 16) & 0x3FFFFF, r]));
    const under = new Map(rows.filter(r => r.drafted).map(r => {
        const m = new RegExp(`\\bSOE_(?:ENTRY|OWN)_DB\\(\\s*${r.name}\\b([^)]*)\\)`).exec(readFileSync(join(REPO, 'reconstructed-c', r.file.replace(/^reconstructed-c\//, '')), 'utf8'));
        const at = [...(m?.[1] ?? '').matchAll(/0x([0-9A-Fa-f]{6})/g)].map(x => byEntry.get(parseInt(x[1], 16) & 0x3FFFFF));
        return [r, at.filter((d): d is ManifestRow => !!d && !d.db_gate && r.c_deps.includes(d.name))];
    }));
    for (let again = true; again;) {
        again = false;
        for (const [r, deps] of under) {
            const wdb = r.wdb || deps.some(d => d.wdb), sdb = r.sdb || (!wdb && deps.some(d => d.sdb));
            if (wdb !== r.wdb || sdb !== r.sdb) { r.wdb = wdb; r.sdb = sdb; r.any_db = false; again = true; }
        }
    }
    return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), opt = (n: string) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
    const out = opt('--out') || join(REPO, 'out/recomp/asar/recomp/bindings.json');
    const rows = manifest(opt('--rom'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ format: 1, bindings: rows }, null, 1) + '\n');
    const ok = rows.filter(r => !r.blockers.length);
    console.log(`bindings manifest: ${rows.length} bindings, ${ok.length} bindable as they stand, ${rows.length - ok.length} with blockers -> ${out}`);
    if (a.includes('--summary')) {
        const why = new Map<string, number>();
        for (const r of rows) for (const b of r.blockers) { const k = b.replace(/:.*$/, '').replace(/^\d+ /, 'N '); why.set(k, (why.get(k) || 0) + 1); }
        for (const [k, n] of [...why].sort((x, y) => y[1] - x[1])) console.log(`  ${String(n).padStart(4)}  ${k}`);
    }
}
