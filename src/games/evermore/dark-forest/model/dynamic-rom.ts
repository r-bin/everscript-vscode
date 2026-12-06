// Ownership: the Play ROM whose Dark Forest the game generates itself (docs/scripts/dark-forest.md §6).
// The generator is Everscript (evs/dark-forest.evs): room 0x22's enter script checks the maze block in
// the temp area and, when it is empty, fills it. This module writes the per-ROM header that completes
// that source (hook addresses and data read from the user's ROM), and builds the ROM from the
// compiler's IPS. Pure: compiling is evs-compile.ts's.
//
//   1. `forestEvsSource(rom, body, cfg)`: the header + the body, for the Everscript compiler
//   2. evs-compile.ts runs the compiler: an IPS (the hooks as `@inject`, the functions in the 4th MB)
//   3. `buildDynamicForestRom(rom, ips, cfg)`: the 4 MB copy, the data patches below, the IPS on top
//
// Data patches (not code, so not in the .evs): every `temp[1] == cell` of sub 5, sub 6 and the B triggers
// reads the block's EXTRA word instead (the vanilla cell whose sniff spot, vendor or Oglin this cell
// hosts); enemies off; the game starts in room 0x21.

import * as vm from '../../script-vm';
import { hiromFileOffset as fileOf } from '../../../../platform';
import { TEMPLATES, templateOf } from './maze';
import { BEFORE_AT, BEFORE_ROOM, EXPANDED_SIZE, FOREST_ROOM, INTRO_FIRST_CODE, OP, SUB, VANILLA_SIZE, fixChecksum, readForest } from './rom';
import type { ForestScripts } from './rom';
import { BLOCK, MAX_HOSTS, MAZE_AT, MAZE_TEMP, SIDES_OF, configProblems } from './shifting';
import type { CanopyTables, DynamicConfig, Extra } from './shifting';
import type { WanderPart } from './wander';

/** What the generator and the model need from the vanilla forest. */
export interface DynamicInputs {
    extras: Extra[];
    tables: CanopyTables;
    /** Vanilla's exit numbers: entrance, doubles, bridge, boss. */
    vexit: number[];
    /** Cells whose extras stay off: the signs (their texts were written for the vanilla layout). */
    signs: number[];
}

/**
 * The generator's VM work between pauses (units ~ one neighbour checked; evs `spend`): small keeps the
 * game at speed, large finishes the maze sooner. Measured with walk.mts --dynamic (docs/scripts/dark-forest.md §6 Cost).
 */
export const VM_BUDGET = 2;
/** The same while a room change waits for the generator (PHASE.HURRY: the screen is black, lag does not show). */
export const VM_HURRY = 16;

/** The vanilla script addresses the .evs hooks (enum FSITE) and the instruction the enter hook replaces. */
export interface ForestSites {
    ENTER: number; STEP_1: number; STEP_2: number; STEP_3: number; STEP_4: number;
    ROOM_CHANGE: number; CHAIN: number; SUBS: number; CANOPY: number; OWL: number; ENEMIES: number;
    /** The 4-byte instruction at ENTER (where the arrivals join), replayed by forest_enter. */
    join: number[];
}

/** The B trigger script that shows texts (the signs). */
function signScript(sr: vm.ScriptRom): number | null {
    for (const t of vm.roomScripts(sr, FOREST_ROOM).triggers) if (t.kind === 'b' && vm.scriptInstructions(sr, t.script).some((i) => i.opcode === OP.TEXT)) return t.script;
    return null;
}

/** `temp[1] == c` compares in a script (c a cell): the address of the `temp[1]` term, and c. */
function cellReads(sr: vm.ScriptRom, script: number, skip: (at: number) => boolean = () => false): { at: number; cell: number }[] {
    const out: { at: number; cell: number }[] = [];
    for (const ins of vm.scriptInstructions(sr, script)) {
        if (skip(ins.address)) continue;
        for (const o of ins.operands) {
            if (o.k !== 'E') continue;
            let p = o.expr.address;
            const at = o.expr.terms.map((t) => { const a = p; p = vm.advance(p, 1 + t.spec.size); return a; });
            const t = o.expr.terms;
            for (let i = 0; i + 3 < t.length; i++) {
                const c = t[i + 2], v = vm.smallConstant(c.subOp) ?? (c.subOp === SUB.BYTE || c.subOp === SUB.WORD ? c.value ?? -1 : -1);
                if (t[i].subOp === SUB.TEMP_WORD_SIGNED && t[i].value === 1 && t[i + 1].subOp === SUB.PUSH && t[i + 3].subOp === SUB.EQ && v >= 0) out.push({ at: at[i], cell: v });
            }
        }
    }
    return out;
}

export function dynamicInputs(rom: Uint8Array, forest: ForestScripts = readForest(rom)): DynamicInputs {
    const sr = new vm.ScriptRom(rom);
    const signs = signScript(sr);
    const signCells = new Set(signs === null ? [] : cellReads(sr, signs).map((x) => x.cell));
    const hosted = [...new Set(forest.extras.filter((x) => x.worth).map((x) => x.cell))].filter((c) => forest.cells.has(c) && !signCells.has(c)).sort((a, b) => a - b);
    if (hosted.length > MAX_HOSTS) throw new Error(`room 0x22: ${hosted.length} per-cell extras, the block holds ${MAX_HOSTS}`);
    const extras: Extra[] = hosted.map((cell) => ({ cell, template: forest.cells.get(cell)!, part: cell < 140 ? 1 : 2 }));
    const wide = (c: number) => (templateOf(forest.cells.get(c) ?? 0)?.area ?? 0) <= 2;
    const pool = (w: boolean) => [...new Set([...forest.canopyOf].filter(([c]) => wide(c) === w).map(([, k]) => k))].sort((a, b) => a - b);
    const owlSpot = forest.canopy.map((_, k) => (forest.owl?.spotOfCanopy.get(k) ?? -1) + 1);
    const vexit = ['entrance', 'doubles', 'bridge', 'boss'].map((l) => {
        const s = forest.exitSites.find((x) => x.label === l);
        if (!s) throw new Error(`room 0x22: no exit test for ${l}`);
        return s.value;
    });
    return { extras, tables: { wide: pool(true), narrow: pool(false), owlSpot }, vexit, signs: [...signCells].sort((a, b) => a - b) };
}

/** The hook sites, found from the room's scripts (docs/scripts/dark-forest.md §2). */
export function forestSites(rom: Uint8Array, forest: ForestScripts = readForest(rom)): ForestSites {
    const sr = new vm.ScriptRom(rom);
    const room = vm.roomScripts(sr, FOREST_ROOM);
    if (!forest.owl) throw new Error('room 0x22: no owl chain in sub 6');
    // Where the arrivals join in the enter script: the target of the gotos after `temp[1] = n`.
    const joins = new Set<number>();
    for (const ins of room.enter === null ? [] : vm.scriptInstructions(sr, room.enter)) {
        if (ins.opcode === OP.GOTO && ins.target !== null && forest.arrivalSites.some((a) => a.at < ins.address && ins.address - a.at < 32)) joins.add(ins.target);
    }
    if (joins.size !== 1) throw new Error(`room 0x22: the arrivals join at ${joins.size} places`);
    const enter = [...joins][0], first = vm.decodeAt(sr, enter);
    if (first.size !== 4 || vm.successors(first).join() !== String(first.next) || vm.callee(first) !== null) throw new Error('room 0x22: the arrivals do not join at a plain 4-byte instruction');
    // Each step trigger's `call` of the room change.
    const steps: number[] = [];
    for (const s of new Set(room.triggers.filter((t) => t.kind === 'step').map((t) => t.script))) {
        const call = vm.scriptInstructions(sr, s).find((i) => i.opcode === OP.CALL && i.target === forest.roomChange);
        if (call) steps.push(call.address);
    }
    if (steps.length !== 4) throw new Error(`room 0x22: ${steps.length} step scripts call the room change`);
    steps.sort((a, b) => a - b);
    const f = fileOf(enter);
    return {
        ENTER: enter, STEP_1: steps[0], STEP_2: steps[1], STEP_3: steps[2], STEP_4: steps[3],
        ROOM_CHANGE: forest.roomChange, CHAIN: forest.chainAt, SUBS: forest.chainEnd, CANOPY: forest.sub.canopy,
        OWL: forest.owl.start, ENEMIES: forest.owl.after, join: [...rom.subarray(f, f + 4)],
    };
}

// ---- the header ------------------------------------------------------------------------------

const dec = (v: number) => (v < 0 ? `-0d${-v}` : `0d${v}`);
const hex = (v: number) => `0x${v.toString(16)}`;
const bytes = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join(' ');
/** `if(v == k0) { body(k0) } else if ... else { otherwise }` (one line per branch). */
function chain(v: string, cases: [number, string][], otherwise = ''): string {
    if (!cases.length) return otherwise;
    return '    ' + cases.map(([k, body]) => `if(${v} == ${dec(k)}) { ${body} }`).join(' else ') + (otherwise ? ` else { ${otherwise} }` : '') + '\n';
}

/**
 * The header that completes evs/dark-forest.evs for this ROM: where the compiler may place code, the
 * config (enum FCFG), the hook sites (enum FSITE), and macros for data read from the ROM (the canopy
 * and owl instructions, the extras, the side mask -> template table).
 */
export function forestEvsHeader(rom: Uint8Array, cfg: DynamicConfig): string {
    const forest = readForest(rom);
    const inp = dynamicInputs(rom, forest), sites = forestSites(rom, forest);
    const [p1, p2] = cfg.parts;
    const fcfg: [string, number][] = [
        ['W1', p1.w], ['H1', p1.h], ['L1', p1.loops], ['S1', p1.shiftMoves],
        ['W2', p2.w], ['H2', p2.h], ['L2', p2.loops], ['S2', p2.shiftMoves],
        ['TWISTY', cfg.twisty ? 1 : 0], ['BUDGET', cfg.budget ?? VM_BUDGET], ['HURRY', cfg.hurry ?? VM_HURRY], ['STRAIGHT', cfg.shape.straight], ['TOWARD', cfg.shape.toward], ['BRANCH', cfg.shape.branch],
        ['LOOPS', p1.loops + p2.loops], ['OWLS', cfg.owls ? 1 : 0], ['SHIFT', cfg.shifting ? 1 : 0], ['SEED', cfg.seed],
        ['V_ENTRANCE', inp.vexit[0]], ['V_DOUBLES', inp.vexit[1]], ['V_BRIDGE', inp.vexit[2]], ['V_BOSS', inp.vexit[3]],
        ['NEXTRA', inp.extras.length],
        ['WANDER', cfg.wander ? 1 : 0], ['NR1', cfg.wander?.[0].routes.length ?? 1], ['NR2', cfg.wander?.[1].routes.length ?? 1],
        ['NB1', cfg.wander ? blockCount(cfg.wander[0]) : 1], ['NB2', cfg.wander ? blockCount(cfg.wander[1]) : 1],
        ['NBX1', cfg.wander ? cfg.wander[0].xs.length - 1 : 1], ['NBX2', cfg.wander ? cfg.wander[1].xs.length - 1 : 1],
        ['WBRANCH', cfg.blockBranch], ['WJOIN', cfg.blockJoin],
    ];
    const fsite = Object.entries(sites).filter(([k]) => k !== 'join') as [string, number][];
    const wideTemplates = TEMPLATES.filter((t) => t.area <= 2).map((t) => t.id);
    const pick = (pool: number[]) => `v = ((cell * 0d7) + (MAZE.SEED & 0xff)); v = (v - ((v / ${dec(pool.length)}) * ${dec(pool.length)}));\n` +
        chain('v', pool.map((k, i) => [i, `dst = ${dec(k)};`]));
    const L: string[] = [];
    L.push('// Generated by the Forest tab for one ROM (dark-forest/model/dynamic-rom.ts): constants, hook sites');
    L.push('// and data read from that ROM. The generator itself follows: evs/dark-forest.evs.');
    L.push('#memory(\n    0x3c0000..0x3cffff // the 4th MB: the forest\'s functions\n)');
    L.push('#include("in/core")');
    const at = (k: keyof typeof BLOCK) => hex((MAZE_AT + BLOCK[k]) & 0xffff);
    const maze: [string, string][] = [
        ['STATE', `(Byte) <${at('STATE')}>`], ['W', `(Byte) <${at('W')}>`], ['H', `(Byte) <${at('H')}>`], ['PHASE', `(Byte) <${at('PHASE')}>`],
        ...(['BASE', 'ORIGIN', 'ENTRY', 'EXIT', 'RNG', 'SEED', 'EXTRA'] as const).map((k): [string, string] => [k, `<${at(k)}>`]),
        ...(['LOOPS', 'HOSTS', 'TREE'] as const).map((k): [string, string] => [k, at(k)]),
    ];
    L.push(`enum MAZE {\n${maze.map(([k, v]) => `    ${k} = ${v}`).join(',\n')}\n}`);
    L.push(`enum FCFG {\n${fcfg.map(([k, v]) => `    ${k} = ${dec(v)}`).join(',\n')}\n}`);
    L.push(`enum FSITE {\n${fsite.map(([k, v]) => `    ${k} = ${hex(v)}`).join(',\n')}\n}`);
    L.push(`fun forest_join() {\n    eval("${bytes(sites.join)}");\n}`);
    L.push(`fun template_of(dst, m) {\n${chain('m', SIDES_OF.map((t, m) => [m, t] as [number, number]).filter(([, t]) => t).map(([m, t]) => [m, `dst = ${dec(t)};`]), 'dst = 0d0;')}}`);
    L.push(`fun canopy_pick(dst, t, cell, v) {\n    if(${wideTemplates.map((t) => `(t == ${dec(t)})`).reduce((a, b) => `(${a} || ${b})`)}) {\n${pick(inp.tables.wide)}    } else {\n${pick(inp.tables.narrow)}    }\n}`);
    L.push(`fun canopy_apply(k) {\n${chain('k', forest.canopy.map((c, k) => [k, `eval("${bytes(c.bytes)}");`]))}}`);
    L.push(`fun owl_spot(dst, k) {\n${chain('k', inp.tables.owlSpot.map((s, k) => [k, `dst = ${dec(s)};`]))}}`);
    L.push(`fun owl_apply(s) {\n${chain('s', forest.owl!.spots.map((x, k) => [k + 1, `eval("${bytes(x.bytes)}");`]), `eval("${bytes(forest.owl!.hide)}");`)}}`);
    // dst = the first extra of this part with template t that has no cell yet ($FF: none).
    L.push(`fun extra_unplaced(dst, t, tmp) {\n    dst = 0xff;\n${inp.extras.map((x, i) =>
        `    if((dst == 0xff) && ((t == ${dec(x.template)}) && (MAZE.STATE == ${dec(x.part)}))) { tmp = (MAZE.HOSTS + ${dec(i)}); if((tmp[0x00] & 0xff) == 0xff) { dst = ${dec(i)}; } }\n`).join('')}}`);
    for (const [name, get] of [['extra_template', (x: Extra) => x.template], ['extra_cell', (x: Extra) => x.cell]] as const) {
        L.push(`fun ${name}(dst, i) {\n${chain('i', inp.extras.map((x, i) => [i, `dst = ${dec(get(x))};`]), 'dst = 0d0;')}}`);
    }
    L.push(...wanderMacros(cfg.wander));
    return L.join('\n\n') + '\n\n';
}

const blockCount = (p: WanderPart): number => (p.xs.length - 1) * (p.ys.length - 1);

/**
 * Wandering's tables as macros (model/wander.ts; stubs without it, so the body compiles alike). Flat
 * `if`s under the part's: no deep nesting (compile time doubles per level).
 * - wblock_of(dst, c, r, k): the block of local cell c.
 * - wblock_rect(x0, y0, x1, y1, b): block b's first and last column and row.
 * - wroute_ends(lo, n, step, exit, r): route r's entrance cells (lo + k * step, k below n) and exit cell.
 * - wroute_load(w0..w4, r): route r's block codes, 3 a word (5 bits each: corner | door << 2).
 */
function wanderMacros(plan: [WanderPart, WanderPart] | null): string[] {
    const byPart = (body: (p: WanderPart) => string): string => plan
        ? plan.map((p, k) => `    if(MAZE.STATE == ${dec(k + 1)}) {\n${body(p)}    }\n`).join('')
        : '';
    const flat = (v: string, cases: [number, string][], indent = '        ') => cases.map(([k, b]) => `${indent}if(${v} == ${dec(k)}) { ${b} }\n`).join('');
    const out: string[] = [];
    out.push(`fun wblock_of(dst, c, r, k) {\n    r = (c / 0d10);\n    k = (c - (r * 0d10));\n    dst = 0d0;\n${byPart((p) => {
        const cols = p.xs.length - 1;
        return p.xs.slice(1, -1).map((x, i) => `        if(k >= ${dec(x)}) { dst = ${dec(i + 1)}; }\n`).join('') +
            p.ys.slice(1, -1).map((y) => `        if(r >= ${dec(y)}) { dst = (dst + ${dec(cols)}); }\n`).join('');
    })}}`);
    out.push(`fun wblock_rect(x0, y0, x1, y1, b) {\n    x0 = 0d0;\n    y0 = 0d0;\n    x1 = 0d0;\n    y1 = 0d0;\n${byPart((p) => {
        const cols = p.xs.length - 1, rows = p.ys.length - 1;
        return flat('b', Array.from({ length: cols * rows }, (_, b): [number, string] => {
            const bx = b % cols, by = Math.floor(b / cols);
            return [b, `x0 = ${dec(p.xs[bx])}; y0 = ${dec(p.ys[by])}; x1 = ${dec(p.xs[bx + 1] - 1)}; y1 = ${dec(p.ys[by + 1] - 1)};`];
        }));
    })}}`);
    out.push(`fun wroute_ends(lo, n, step, exit, r) {\n    lo = 0d1;\n    n = 0d1;\n    step = 0d1;\n    exit = 0d0;\n${byPart((p) =>
        flat('r', p.routes.map((x, i): [number, string] => [i, `lo = ${dec(x.entryLo)}; n = ${dec(x.entryN)}; step = ${dec(x.entryStep)}; exit = ${dec(x.exit)};`])))}}`);
    out.push(`fun wroute_load(w0, w1, w2, w3, w4, r) {\n    w0 = 0d0;\n    w1 = 0d0;\n    w2 = 0d0;\n    w3 = 0d0;\n    w4 = 0d0;\n${byPart((p) =>
        flat('r', p.routes.map((x, i): [number, string] => {
            const words = [0, 1, 2, 3, 4].map((k) => [0, 1, 2].reduce((v, j) => v | ((x.code[k * 3 + j] ?? 0) << (5 * j)), 0));
            return [i, words.map((v, k) => `w${k} = ${dec(v)};`).join(' ')];
        })))}}`);
    return out;
}

/** The whole source the compiler gets: the header for this ROM, then the generator (`body`, evs/dark-forest.evs). */
export function forestEvsSource(rom: Uint8Array, body: string, cfg: DynamicConfig): string {
    const bad = configProblems(cfg);
    if (bad.length) throw new Error(bad.join('; '));
    return forestEvsHeader(rom, cfg) + body;
}

// ---- the ROM ---------------------------------------------------------------------------------

/** IPS records (offset, bytes; RLE records expanded). */
export function parseIps(ips: Uint8Array): { at: number; bytes: Uint8Array }[] {
    const text = (a: number, n: number) => String.fromCharCode(...ips.subarray(a, a + n));
    if (text(0, 5) !== 'PATCH') throw new Error('not an IPS patch');
    const out: { at: number; bytes: Uint8Array }[] = [];
    for (let p = 5; p + 3 <= ips.length;) {
        if (text(p, 3) === 'EOF') break;
        const at = (ips[p] << 16) | (ips[p + 1] << 8) | ips[p + 2], n = (ips[p + 3] << 8) | ips[p + 4];
        p += 5;
        if (n) { out.push({ at, bytes: ips.slice(p, p + n) }); p += n; }
        else { const len = (ips[p] << 8) | ips[p + 1]; out.push({ at, bytes: new Uint8Array(len).fill(ips[p + 2]) }); p += 3; }
    }
    return out;
}

export interface DynamicReport {
    block: { at: number; bytes: number };
    hosted: number[]; signsOff: number[];
    /** IPS records and bytes the compiler wrote. */
    ips: { records: number; bytes: number };
    config: DynamicConfig; enemies: boolean;
    start: { room: number; x: number; y: number };
}

/**
 * The vanilla ROM extended to 4 MB with the compiled generator (`ips`, from {@link forestEvsSource}),
 * the extras reading the block, the game starting in room 0x21. Throws when a hook is not in place.
 */
export function buildDynamicForestRom(vanilla: ArrayLike<number>, ips: Uint8Array, cfg: DynamicConfig, opts: { enemies?: boolean } = {}): { rom: Uint8Array; report: DynamicReport } {
    const src = Uint8Array.from(vanilla);
    if (src.length !== VANILLA_SIZE) throw new Error(`expected the 3 MB vanilla ROM, got ${src.length} bytes`);
    const forest = readForest(src);
    if (forest.patched) throw new Error('this ROM already has a generated forest');
    const inp = dynamicInputs(src, forest), sites = forestSites(src, forest);
    const sr = new vm.ScriptRom(src);
    const rom = new Uint8Array(EXPANDED_SIZE);
    rom.set(src, 0);
    const put = (bus: number, b: number[]) => rom.set(b, fileOf(bus));

    // Extras: `temp[1] == cell` in sub 5, sub 6 (not the owl chain) and the B triggers read EXTRA.
    const extraVar = MAZE_TEMP + BLOCK.EXTRA;
    const bScripts = vm.roomScripts(sr, FOREST_ROOM).triggers.filter((t) => t.kind === 'b').map((t) => t.script);
    const owl = forest.owl!;
    const inOwl = (at: number) => at >= owl.start && at < owl.hideAt;
    for (const s of new Set([forest.sub.objects, forest.sub.extras, ...bScripts])) {
        for (const r of cellReads(sr, s, inOwl)) put(r.at, [SUB.TEMP_WORD_SIGNED | (rom[fileOf(r.at)] & 0x80), extraVar & 0xff, extraVar >> 8]);
    }
    // Enemies off, as the baked build.
    if (opts.enemies === false) {
        if (!forest.enemyRoll) throw new Error('room 0x22: no enemy roll in sub 6');
        for (let k = 0; k < forest.enemyRoll.size; k++) rom[fileOf(forest.enemyRoll.at) + k] = 0x30 | (k === forest.enemyRoll.size - 1 ? 0x80 : 0);
    }
    // Start in room 0x21.
    put(INTRO_FIRST_CODE, [OP.LOAD_MAP, BEFORE_AT.x, BEFORE_AT.y, BEFORE_ROOM, 0x00, OP.END]);

    // The compiled generator.
    const recs = parseIps(ips);
    for (const r of recs) {
        if (r.at + r.bytes.length > rom.length) throw new Error(`IPS record at ${r.at.toString(16)} runs past 4 MB`);
        rom.set(r.bytes, r.at);
    }
    fixChecksum(rom);

    // Check: every hook is a call into the extension.
    const back = new vm.ScriptRom(rom);
    for (const [name, at] of Object.entries(sites)) {
        if (!['ENTER', 'STEP_1', 'STEP_2', 'STEP_3', 'STEP_4', 'CHAIN', 'CANOPY', 'OWL'].includes(name)) continue;
        const i = vm.decodeAt(back, at as number);
        if (i.opcode !== OP.CALL || (i.target ?? 0) < 0xb00000) throw new Error(`check: ${name} ($${(at as number).toString(16)}) is not hooked`);
    }
    return {
        rom,
        report: {
            block: { at: MAZE_AT, bytes: BLOCK.SIZE },
            hosted: inp.extras.map((x) => x.cell), signsOff: inp.signs,
            ips: { records: recs.length, bytes: recs.reduce((n, r) => n + r.bytes.length, 0) },
            config: cfg, enemies: opts.enemies !== false, start: { room: BEFORE_ROOM, ...BEFORE_AT },
        },
    };
}
