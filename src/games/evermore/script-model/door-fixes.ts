// Ownership: the chaos fix of a connection — the commands its arrival adds so it works after any exit,
// where it puts the player down when the vanilla landing traps them, or the decision to keep it vanilla
// (docs/door-randomizer/door-fixes.md). Pure. Vanilla extraction applies none of it; the randomizer's
// chaos mode encodes the ops (tools/door-randomizer/chaos.mts) and the World tab shows them.
//
// Meaning comes from script-vm facts and the door walk's verdicts, never from instruction text.

import { facts, roomScripts, walk, type ScriptRom } from '../script-vm';
import type { ArrivalOp, DoorFix, DoorVerdict, LandingFix } from './door-contract-types';
import { paths } from './paths';
import type { WorldEdge, WorldGraph, WorldNode } from './world-graph-types';

/** IN_ANIMATION: `$7E:22EB` bit 5. The room uses load_map's spot only when it is 1. */
const IN_ANIM = { addr: 0x22EB, bit: 5 } as const;
/** `$7E:2261` bit 1: the Boy stays behind (set by the Dog-maze exits). */
const BOY_UNAVAILABLE = { addr: 0x2261, bit: 1 } as const;
/** Cells the hygiene and the handshake own: never carried (door-contract.ts ARRIVAL_CELL). */
const OWNED = new Set([0x22EB, 0x2348, 0x238D, 0x238E, 0x238F, 0x2390, 0x23BF, 0x23C0, 0x2437, 0x2438, 0x2443, 0x2444]);
/** Short walk-ins (`$238F` 0x0A–0x0D) and their long forms (docs/door-randomizer/world-tab-audit.md §2). */
export const SHORT_TO_LONG: Readonly<Record<number, number>> = { 0x0A: 1, 0x0B: 2, 0x0C: 3, 0x0D: 4 };
/** One 16-px tile in load_map's 8-px units. */
const TILE = 2;
const STEP: Readonly<Record<string, [number, number]>> = { UP: [0, -TILE], DOWN: [0, TILE], LEFT: [-TILE, 0], RIGHT: [TILE, 0] };

export interface FixContext {
    /** The ROM, for the vanilla exit's writes; null: no carry (webview tests). */
    rom: ScriptRom | null;
    graph: WorldGraph;
    verdicts: ReadonlyMap<number, DoorVerdict>;
    cellName(cell: string): string;
}

/** What the arrival's own prep already decides, read by buildDoorContract. */
export interface PrepState {
    /** IN_ANIMATION value the prep writes, or null. */
    inAnim: number | null;
    /** Cells the prep writes (`"addr"` / `"addr:bit"`). */
    cells: ReadonlySet<string>;
}

/** Exits and entrances the walk found to be scenes, fights or story branches: the randomizer keeps them in place. */
export function vanillaReason(verdict: DoorVerdict | null): string | null {
    if (verdict?.exit?.group === 'remove') return `kept vanilla: not a door (${verdict.exit.reason})`;
    if (verdict?.exit?.group === 'cutscene') return `kept vanilla: the exit is a ${verdict.exit.reason}`;
    if (verdict?.entrance?.group === 'cutscene') return `kept vanilla: the entrance is a scene (${verdict.entrance.reason})`;
    return null;
}

type Carry = { op: ArrivalOp; key: string };

/**
 * The constant save writes the vanilla trigger makes on its way to this load_map, to cells the target's
 * enter script reads, that the moved prep does not already make. Only values every path agrees on:
 * a cell some path leaves alone is history, not the exit's.
 */
export function vanillaCarry(rom: ScriptRom, edge: WorldEdge, target: WorldNode | undefined, prep: ReadonlySet<string>, cellName: (cell: string) => string): ArrivalOp[] {
    const reads = new Set(target?.cellsRead ?? []);
    if (!reads.size || !edge.scriptEntry || !rom.contains(edge.scriptEntry)) return [];
    let found: Map<string, Carry>[] = [];
    try {
        for (const path of paths(rom, edge.scriptEntry).paths) {
            const at = path.findIndex((s) => s.ins.address === edge.changeMapAt && s.fact.k === 'changeMap');
            if (at < 0) continue;
            const seen = new Map<string, Carry>();
            for (const { fact: f } of path.slice(0, at)) {
                if (f.k === 'write' && f.area === 'save' && f.value !== null && !OWNED.has(f.addr) && reads.has(String(f.addr)) && !prep.has(String(f.addr))) {
                    const cell = String(f.addr), name = cellName(cell);
                    const op: ArrivalOp = f.width === 2
                        ? { kind: 'word', addr: f.addr, value: f.value, text: `${name} = ${f.value};`, item: 'carry' }
                        : { kind: 'byte', addr: f.addr, value: f.value, text: `(Byte)${name} = ${f.value};`, item: 'carry' };
                    seen.set(cell, { op, key: `${f.width}:${f.value}` });
                } else if (f.k === 'flag' && f.area === 'save' && f.value !== null && !OWNED.has(f.addr)) {
                    const bit = 31 - Math.clz32(f.mask), cell = `${f.addr}:${bit}`;
                    if (!(reads.has(cell) || reads.has(String(f.addr))) || prep.has(cell)) continue;
                    const v = f.value ? 1 : 0;
                    seen.set(cell, { op: { kind: 'flag', addr: f.addr, bit, value: v, text: `${cellName(cell)} = ${v ? 'True' : 'False'};`, item: 'carry' }, key: String(v) });
                }
            }
            found.push(seen);
        }
    } catch { found = []; }
    if (!found.length) return [];
    const out: ArrivalOp[] = [];
    for (const [cell, c] of found[0]) if (found.every((m) => m.get(cell)?.key === c.key)) out.push(c.op);
    return out;
}

type Rest = Map<string, ArrivalOp>;
const _rest = new WeakMap<ScriptRom, Map<number, Rest>>();
const _signals = new WeakMap<WorldGraph, Map<number, Set<string>>>();

/** The constant one cell always gets from the room's enter script: the value it rests at after a visit. */
function restingValues(rom: ScriptRom, graph: WorldGraph, mapId: number, cellName: (cell: string) => string): Rest {
    const real = graph.rooms.find((r) => r.mapId === mapId)?.realMapId ?? mapId;
    let byRoom = _rest.get(rom);
    if (!byRoom) { byRoom = new Map(); _rest.set(rom, byRoom); }
    const cached = byRoom.get(real);
    if (cached) return cached;
    const values = new Map<string, Set<string>>();
    const ops = new Map<string, ArrivalOp>();
    let entry: number | null = null;
    try { entry = roomScripts(rom, real).enter; } catch { entry = null; }
    if (entry !== null && rom.contains(entry)) {
        for (const ins of walk(rom, [entry], true).instructions.values()) {
            const f = facts(ins);
            let cell = '', key = '', op: ArrivalOp | null = null;
            if (f.k === 'write' && f.area === 'save') {
                cell = String(f.addr); key = f.value === null ? 'x' : `${f.width}:${f.value}`;
                if (f.value !== null) op = f.width === 2
                    ? { kind: 'word', addr: f.addr, value: f.value, text: `${cellName(cell)} = ${f.value};`, item: 'carry' }
                    : { kind: 'byte', addr: f.addr, value: f.value, text: `(Byte)${cellName(cell)} = ${f.value};`, item: 'carry' };
            } else if (f.k === 'flag' && f.area === 'save') {
                const bit = 31 - Math.clz32(f.mask);
                cell = `${f.addr}:${bit}`; key = f.value === null ? 'x' : String(f.value ? 1 : 0);
                if (f.value !== null) op = { kind: 'flag', addr: f.addr, bit, value: f.value ? 1 : 0, text: `${cellName(cell)} = ${f.value ? 'True' : 'False'};`, item: 'carry' };
            }
            if (!cell) continue;
            (values.get(cell) ?? values.set(cell, new Set()).get(cell)!).add(key);
            if (op) ops.set(cell, op);
        }
    }
    const rest: Rest = new Map();
    for (const [cell, keys] of values) if (keys.size === 1 && !keys.has('x') && ops.has(cell)) rest.set(cell, ops.get(cell)!);
    byRoom.set(real, rest);
    return rest;
}

/** Cells some exit into the room writes before its load_map and the room reads: the "came from" signals. */
function signalCells(rom: ScriptRom, graph: WorldGraph, target: WorldNode, cellName: (cell: string) => string): Set<string> {
    let byRoom = _signals.get(graph);
    if (!byRoom) { byRoom = new Map(); _signals.set(graph, byRoom); }
    const cached = byRoom.get(target.mapId);
    if (cached) return cached;
    const out = new Set<string>(target.selectorCellsRead ?? []);
    for (const e of graph.edges) {
        if (e.targetMap !== target.mapId || e.sourceMap === e.targetMap || (e.sourceKind !== 'step-on' && e.sourceKind !== 'b-trigger')) continue;
        for (const op of vanillaCarry(rom, e, target, new Set(), cellName)) out.add(op.kind === 'flag' ? `${op.addr}:${op.bit}` : String((op as { addr: number }).addr));
    }
    byRoom.set(target.mapId, out);
    return out;
}

/**
 * Signals other exits into the room leave behind, reset to the value the room's enter script leaves
 * them at. A departure that signals one room keeps writing it in chaos mode, wherever it now leads; the
 * next arrival into that room would read it as its own. Only cells the enter script always writes one
 * constant to are reset (a value it consumes); others stay as the contract's `stale` items.
 */
export function signalResets(rom: ScriptRom, graph: WorldGraph, target: WorldNode | undefined, own: ReadonlySet<string>, cellName: (cell: string) => string): ArrivalOp[] {
    if (!target) return [];
    const rest = restingValues(rom, graph, target.mapId, cellName);
    if (!rest.size) return [];
    const out: ArrivalOp[] = [];
    for (const cell of signalCells(rom, graph, target, cellName)) {
        const op = rest.get(cell);
        if (op && !own.has(cell) && !OWNED.has(Number(cell.split(':')[0]))) out.push(op);
    }
    return out;
}

/**
 * Landings that may not trap the player, best first: the long form of a short walk-in, one tile toward
 * the free way the walk measured, the nearest landing in the room that works after any exit.
 */
export function landingCandidates(edge: WorldEdge, verdict: DoorVerdict | null, ctx: Pick<FixContext, 'graph' | 'verdicts'>): LandingFix[] {
    const ent = verdict?.entrance;
    if (!ent || ent.group !== 'fix' || !/trapped landing|lands on a trigger/.test(ent.reason)) return [];
    const out: LandingFix[] = [];
    const dir = edge.enterDirection ?? 0;
    const trapped = /trapped/.test(ent.reason);
    if (trapped && SHORT_TO_LONG[dir] !== undefined) {
        out.push({ tileX: edge.tileX, tileY: edge.tileY, enterDirection: SHORT_TO_LONG[dir], why: `the short walk-in 0x${dir.toString(16)} stops too early: the long one (${SHORT_TO_LONG[dir]})` });
    }
    const step = trapped && ent.free && ent.free.px > 0 ? STEP[ent.free.dir] : undefined;
    if (step) {
        out.push({ tileX: edge.tileX + step[0], tileY: edge.tileY + step[1], enterDirection: SHORT_TO_LONG[dir] ?? dir, why: `one tile ${ent.free!.dir.toLowerCase()}, where the walk found ${ent.free!.px} px of room` });
    }
    // Every way leads out (or the spot is a trigger): land where another entrance of the room is proven.
    let best: WorldEdge | null = null, bestD = Infinity;
    for (const o of ctx.graph.edges) {
        if (o.id === edge.id || o.targetMap !== edge.targetMap || ctx.verdicts.get(o.id)?.entrance?.group !== 'keep') continue;
        const d = Math.hypot(o.tileX - edge.tileX, o.tileY - edge.tileY);
        if (d > 0 && d < bestD) { best = o; bestD = d; }
    }
    if (best) out.push({ tileX: best.tileX, tileY: best.tileY, enterDirection: best.enterDirection ?? 0, why: `the landing of #${best.id}, ${Math.round(bestD / TILE)} tiles away, which works after any exit` });
    return out;
}

/** The first landing candidate (kept for callers that want one). */
export function landingFix(edge: WorldEdge, verdict: DoorVerdict | null, ctx: Pick<FixContext, 'graph' | 'verdicts'>): LandingFix | null {
    return landingCandidates(edge, verdict, ctx)[0] ?? null;
}

const landingNote = (l: LandingFix): string => `land at (${l.tileX}, ${l.tileY}) walking in ${l.enterDirection}: ${l.why}`;
const REJOIN_BOY = 'bring the Boy back and switch control to him';

/**
 * The chaos fix of one connection. Fixing is iterative: the fix test (walk-doors.mts --cross fixed) records
 * the plan it ran; when that plan failed, the next landing strategy replaces the failed one, and when no
 * strategy is left the connection is kept vanilla with the failure as its reason.
 */
export function planDoorFix(edge: WorldEdge, target: WorldNode | undefined, prep: PrepState, verdict: DoorVerdict | null, ctx: FixContext | null): DoorFix {
    const vanilla = vanillaReason(verdict);
    if (vanilla) return { ops: [], landing: null, vanilla, notes: [vanilla] };
    const keepVanilla = (why: string): DoorFix => ({ ops: [], landing: null, vanilla: why, notes: [why] });
    const ent = verdict?.entrance;
    const test = ent?.fixed ?? null;
    const failedPlan = test && test.ok < test.runs ? test.plan : null;
    const ops: ArrivalOp[] = [];
    const notes: string[] = [];
    if (target?.checksInAnimation && prep.inAnim === null) {
        ops.push({ kind: 'flag', addr: IN_ANIM.addr, bit: IN_ANIM.bit, value: 1, text: 'IN_ANIMATION = True;', item: 'in_animation' });
        notes.push('IN_ANIMATION = 1');
    }
    if (ctx?.rom) {
        const carry = vanillaCarry(ctx.rom, edge, target, prep.cells, ctx.cellName);
        ops.push(...carry);
        const label = (os: ArrivalOp[]) => os.map((o) => o.text.replace(/ = .*$/, '').replace('(Byte)', '')).join(', ');
        if (carry.length) notes.push(`carry ${label(carry)} from the vanilla exit`);
        const own = new Set([...prep.cells, ...carry.map((o) => (o.kind === 'flag' ? `${o.addr}:${o.bit}` : String((o as { addr: number }).addr)))]);
        const resets = signalResets(ctx.rom, ctx.graph, target, own, ctx.cellName).map((o): ArrivalOp => ({ ...o, item: 'selector' }));
        ops.push(...resets);
        if (resets.length) notes.push(`reset ${label(resets)} to the value the room leaves (another exit's signal)`);
    }
    if (ent && /^Dog-only/.test(ent.reason)) {
        ops.push({ kind: 'control', who: 'dog', text: 'player_control(dog);', item: 'character' });
        notes.push('switch control to the Dog');
    } else if (ent && /^Boy-only|fails after Dog departures/.test(ent.reason)) {
        // A Dog-maze departure leaves the Boy behind ($2261 bit 1): rejoin him before switching to him.
        ops.push({ kind: 'flag', addr: BOY_UNAVAILABLE.addr, bit: BOY_UNAVAILABLE.bit, value: 0, text: `${ctx?.cellName(`${BOY_UNAVAILABLE.addr}:${BOY_UNAVAILABLE.bit}`) ?? 'BOY_UNAVAILABLE'} = False;`, item: 'character' });
        ops.push({ kind: 'control', who: 'boy', text: 'player_control(boy);', item: 'character' });
        notes.push(REJOIN_BOY);
    }
    let landing: LandingFix | null = null;
    if (ctx) {
        const all = landingCandidates(edge, verdict, ctx);
        // Strategies run in order: a failure at one means every earlier one failed too (an earlier round).
        const failedAt = failedPlan ? all.findIndex((l) => failedPlan.includes(landingNote(l))) : -1;
        const left = all.slice(failedAt + 1);
        landing = left[0] ?? null;
        // A trapped landing with nowhere better in the room: no exit can arrive there safely, so it stays vanilla.
        if (!landing && ent?.group === 'fix' && /trapped landing|lands on a trigger/.test(ent.reason)) {
            return keepVanilla(all.length
                ? `kept vanilla: every landing the tool tried still traps the player (${test!.fails})`
                : 'kept vanilla: the landing traps the player and no other landing in the room works after any exit');
        }
    }
    // After the prep, so a door global's own walk-in direction does not undo it.
    if (landing) ops.push({ kind: 'word', addr: 0x238F, value: landing.enterDirection, text: `TRANSITION_ENTER_DIRECTION = ${landing.enterDirection};`, item: 'landing' });
    if (landing) notes.push(landingNote(landing));
    // The same plan failed before and nothing is left to try: keep it vanilla rather than ship a known failure.
    if (failedPlan !== null && failedPlan === notes.join('; ')) {
        return keepVanilla(`kept vanilla: its fix failed the test (${test!.fails})`);
    }
    const plan: DoorFix = { ops, landing, vanilla: null, notes };
    return test && test.ok === test.runs && test.runs > 0 && test.plan !== notes.join('; ') ? keepPassed(plan, test.plan, ctx) ?? plan : plan;
}

const LANDING_NOTE = /^land at \((\d+), (\d+)\) walking in (\d+): (.*)$/;

/**
 * A plan that passed every run of its test is kept, even when the verdicts it was planned from have moved
 * on: a passing later landing strategy leaves no failure to step past (the cascade would start over), and a
 * fix tested in place makes its own entrance look fine (the character switch would be dropped). Rebuilt
 * from the passed plan's notes on top of the static part, which never changes; null when a note is not one
 * this function can rebuild (the current plan stands).
 */
function keepPassed(now: DoorFix, passed: string, ctx: FixContext | null): DoorFix | null {
    const isOwn = (n: string) => LANDING_NOTE.test(n) || n === 'switch control to the Dog' || n === REJOIN_BOY;
    const ops = now.ops.filter((o) => o.item !== 'landing' && o.item !== 'character');
    const notes = now.notes.filter((n) => !isOwn(n));
    let landing: LandingFix | null = null;
    for (const n of passed.split('; ')) {
        if (notes.includes(n)) continue;
        const m = LANDING_NOTE.exec(n);
        if (m) { landing = { tileX: Number(m[1]), tileY: Number(m[2]), enterDirection: Number(m[3]), why: m[4] }; continue; }
        if (n === 'switch control to the Dog') { ops.push({ kind: 'control', who: 'dog', text: 'player_control(dog);', item: 'character' }); notes.push(n); continue; }
        if (n === REJOIN_BOY) {
            ops.push({ kind: 'flag', addr: BOY_UNAVAILABLE.addr, bit: BOY_UNAVAILABLE.bit, value: 0, text: `${ctx?.cellName(`${BOY_UNAVAILABLE.addr}:${BOY_UNAVAILABLE.bit}`) ?? 'BOY_UNAVAILABLE'} = False;`, item: 'character' });
            ops.push({ kind: 'control', who: 'boy', text: 'player_control(boy);', item: 'character' });
            notes.push(n);
            continue;
        }
        return null;
    }
    if (landing) {
        ops.push({ kind: 'word', addr: 0x238F, value: landing.enterDirection, text: `TRANSITION_ENTER_DIRECTION = ${landing.enterDirection};`, item: 'landing' });
        notes.push(landingNote(landing));
    }
    return notes.join('; ') === passed ? { ops, landing, vanilla: null, notes } : null;
}

/** A fix is something to add or change; a vanilla decision is not. */
export const hasFix = (f: DoorFix): boolean => f.ops.length > 0 || f.landing !== null;
