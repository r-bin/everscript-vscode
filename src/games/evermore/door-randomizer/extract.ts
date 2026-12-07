// Ownership: the door randomizer's extraction — which triggers are doors, their load_map sites,
// the prep each arrival moves to the 4th MB, the chaos fix per arrival, and one arrival's script. Pure.

import { ScriptRom, facts, roomCount, roomScripts, walk, type Instruction, type RoomScripts } from '../script-vm';
import {
    doorVerdicts, extractEdgeExitScript, flagName, hasFix, memoryName, musicContinueOps, noArrivalWrites, noteArrivalWrite, planDoorFix,
    pseudoRoomPlaceOps, realMapOf, worldRoom,
    type DoorFix, type MusicPlan, type DoorVerdict, type EdgeExitScript, type TransitionGlobalInfo, type WorldEdge, type WorldGraph, type WorldNode,
} from '../script-model';
import { identifyEvermoreVariant } from '../variant-resolver';
import { OPCODE_LOAD_MAP, OPCODE_END, copyInstructionBytes, isRelocatableInstruction } from './bytecode';
import { buildCrossActHygiene, encodeArrivalOps, type ExistingPrepWrites } from './chaos';

/** `music_fade_out`. */
const OPCODE_MUSIC_FADE = 0x59;
import type { CallSite, ExtractedExit, PoolFilter } from './types';

/** The graph's doorway pools the randomizer may shuffle (world-graph-pairing.ts). */
export const RANDOMISABLE_POOLS: ReadonlySet<string> = new Set(['coupled_door', 'shared_interior', 'selector_hub', 'one_way']);

export function isRandomisableDoor(edge: Pick<WorldEdge, 'shufflePool'>): boolean {
    return RANDOMISABLE_POOLS.has(edge.shufflePool);
}

export function matchesPool(edge: WorldEdge, pool: PoolFilter): boolean {
    if (!isRandomisableDoor(edge)) return false;
    if (pool === 'coupled') return edge.bidirectional && edge.pairedEdgeId !== null;
    if (pool === 'clean') return edge.splitClean && edge.exitBlock?.quality === 'good';
    return true;
}

export function formatTriggerLabel(e: WorldEdge): string {
    return e.triggerIndices.length
        ? `${e.sourceKind}#${e.triggerIndices.join(',')}`
        : e.sourceKind;
}

export const walkLocalInstructions = (rom: ScriptRom, entry: number): Map<number, Instruction> => walkScript(rom, entry, true);

/** Instructions of a script with local calls inlined; `reuse: false` leaves trigger scripts it calls (`0xA4`) alone. */
function walkScript(rom: ScriptRom, entry: number, reuse: boolean): Map<number, Instruction> {
    const out = new Map<number, Instruction>();
    const seen = new Set<number>([entry]);
    const queue = [entry];
    while (queue.length) {
        const w = walk(rom, [queue.pop()!], false);
        for (const [addr, ins] of w.instructions) {
            const typed = ins;
            out.set(addr, typed);
            const f = facts(typed);
            if (((f.k === 'call' && f.global === null && (reuse || f.trigger === null)) || f.k === 'start')
                && typed.target !== null && !seen.has(typed.target) && rom.contains(typed.target)) {
                seen.add(typed.target);
                queue.push(typed.target);
            }
        }
    }
    return out;
}

/**
 * load_map sites the randomizer must leave alone (`hard`), and those the room's enter script reaches only
 * by calling one of the room's trigger scripts (`0xA4`, `thread`): the enter script runs the door itself
 * (it sends the party out through it under a story condition), so the trigger owns the site and the
 * automatic exit follows the shuffled door.
 */
export function collectExcludedLoadMapAddrs(rom: ScriptRom, graph: WorldGraph): { hard: Set<number>; thread: Set<number> } {
    const hard = new Set<number>();
    const direct = new Set<number>();
    const thread = new Set<number>();
    const totalRooms = roomCount(rom);
    for (let r = 0; r < totalRooms; r++) {
        const entry = (roomScripts(rom, r)).enter;
        if (entry === null || !rom.contains(entry)) continue;
        const own = walkScript(rom, entry, false);
        for (const [addr, ins] of own) if (ins.opcode === OPCODE_LOAD_MAP) direct.add(addr);
        for (const [addr, ins] of walkScript(rom, entry, true)) if (ins.opcode === OPCODE_LOAD_MAP && !own.has(addr)) thread.add(addr);
    }
    for (const a of direct) { hard.add(a); thread.delete(a); }
    for (const e of graph.edges) {
        if (!isRandomisableDoor(e) && e.changeMapAt > 0 && !(e.sourceKind === 'enter' && thread.has(e.changeMapAt))) hard.add(e.changeMapAt);
        if (e.sourceKind === 'attach_script' && e.scriptEntry && rom.contains(e.scriptEntry)) {
            for (const [addr, ins] of walkScript(rom, e.scriptEntry, true)) if (ins.opcode === OPCODE_LOAD_MAP) hard.add(addr);
        }
    }
    for (const a of hard) thread.delete(a);
    return { hard, thread };
}

export function resolveCallSites(rom: ScriptRom, edge: WorldEdge, rsCache: Map<number, RoomScripts>): CallSite[] {
    const sites: CallSite[] = [];
    const seen = new Set<number>();
    const addSite = (scriptEntry: number, changeMapAt: number) => {
        if (changeMapAt <= 0 || seen.has(changeMapAt)) return;
        seen.add(changeMapAt);
        sites.push({ scriptEntry, changeMapAt });
    };

    if (edge.changeMapAt > 0 && rom.contains(edge.changeMapAt)) {
        addSite(edge.scriptEntry, edge.changeMapAt);
    }

    if (edge.triggerIndices.length > 0 && (edge.sourceKind === 'step-on' || edge.sourceKind === 'b-trigger')) {
        const real = realMapOf(edge.sourceMap);
        let rs = rsCache.get(real);
        if (!rs) {
            rs = roomScripts(rom, real);
            rsCache.set(real, rs);
        }
        const wantKind = edge.sourceKind === 'step-on' ? 'step' : 'b';
        const filtered = rs.triggers.filter((t) => t.kind === wantKind);
        const visitedScripts = new Set<number>();
        for (const idx of edge.triggerIndices) {
            const trig = filtered[idx];
            if (!trig || !rom.contains(trig.script) || visitedScripts.has(trig.script)) continue;
            visitedScripts.add(trig.script);
            for (const [addr, ins] of walkLocalInstructions(rom, trig.script)) {
                const f = facts(ins);
                if (f.k === 'changeMap' && ins.opcode === OPCODE_LOAD_MAP
                    && f.map === realMapOf(edge.targetMap) && f.x === edge.tileX && f.y === edge.tileY) {
                    addSite(trig.script, addr);
                }
            }
        }
    }
    return sites;
}

/** What the prep already writes: the door contract's rule (script-model/door-contract.ts). */
function scanExistingWrites(ins: Instruction, state: ExistingPrepWrites): void {
    noteArrivalWrite(state, ins.opcode, facts(ins));
}

export function buildExtractedEdge(
    base: Uint8Array,
    rom: ScriptRom,
    edge: WorldEdge,
    callSites: CallSite[],
    globals: Map<number, TransitionGlobalInfo>,
): { ok: true; value: ExtractedExit } | { ok: false; reason: string; detail: string } {
    const ees: EdgeExitScript = extractEdgeExitScript(base, edge, globals);
    const prepBytes: number[] = [];
    const prepTexts: string[] = [];
    const directPrepAddrs = new Set<number>();
    const seenAddrs = new Set<number>();
    const existingWrites: ExistingPrepWrites = noArrivalWrites();
    const prepCells = new Set<string>();
    let inAnim: number | null = null;
    let prepFadesMusic = false;

    for (const line of ees.exitScript) {
        if (line.addr <= 0 || !rom.contains(line.addr) || seenAddrs.has(line.addr)) continue;
        seenAddrs.add(line.addr);
        const { bytes, ins } = copyInstructionBytes(rom, line.addr);
        if (ins.opcode === OPCODE_LOAD_MAP) continue;
        const reloc = isRelocatableInstruction(ins);
        if (!reloc.ok) {
            return { ok: false, reason: 'non_relocatable_instruction', detail: reloc.reason ?? line.text };
        }
        prepBytes.push(...bytes);
        prepTexts.push(line.text);
        if (ins.opcode === OPCODE_MUSIC_FADE) prepFadesMusic = true;
        scanExistingWrites(ins, existingWrites);
        const f = facts(ins);
        if (f.k === 'write' && f.area === 'save') { prepCells.add(String(f.addr)); if (f.width === 2) prepCells.add(String(f.addr + 1)); }
        if (f.k === 'flag' && f.area === 'save') {
            const bit = 31 - Math.clz32(f.mask);
            prepCells.add(`${f.addr}:${bit}`);
            if (f.addr === 0x22EB && bit === 5) inAnim = f.value;
        }
        if (!line.note?.startsWith('from ')) {
            directPrepAddrs.add(line.addr);
        }
    }

    const loadCopy = copyInstructionBytes(rom, edge.changeMapAt);
    if (loadCopy.ins.opcode !== OPCODE_LOAD_MAP || loadCopy.bytes.length !== 5) {
        return {
            ok: false,
            reason: 'invalid_load_map_opcode',
            detail: `expected 5-byte 0x22 at $${edge.changeMapAt.toString(16)}, got 0x${loadCopy.ins.opcode.toString(16)}`,
        };
    }

    return {
        ok: true,
        value: {
            edgeId: edge.id,
            sourceMap: edge.sourceMap,
            targetMap: edge.targetMap,
            tileX: edge.tileX,
            tileY: edge.tileY,
            enterDirection: edge.enterDirection,
            bidirectional: edge.bidirectional,
            pairedEdgeId: edge.pairedEdgeId,
            shufflePool: edge.shufflePool,
            quality: edge.exitBlock?.quality ?? 'na',
            callSites,
            prepBytes,
            loadMapBytes: loadCopy.bytes,
            directPrepAddrs,
            noppedPreps: [],
            existingWrites,
            prepState: { inAnim, cells: prepCells },
            prepTexts,
            followers: [],
            prepFadesMusic,
            siteGroup: edge.id,
            dispatchOn: null,
        },
    };
}

export const isUsRom = (rom: Uint8Array): boolean => identifyEvermoreVariant(rom) === 'us';

/** A cell's name for fix texts (`"addr"` or `"addr:bit"`). */
function cellName(cell: string): string {
    const [a, b] = cell.split(':').map(Number);
    const name = b === undefined ? memoryName(a) : flagName(a, b);
    return name || `$${a.toString(16)}${b === undefined ? '' : ':' + b}`;
}

/**
 * The chaos fix of every extracted arrival (door-fixes.ts): `fixes` holds the ones that add or change
 * something, `locked` the transitions kept vanilla. The walk's verdicts (landings, Dog-only, scenes)
 * exist for the US ROM only; the static fixes (IN_ANIMATION, carried cells) apply to any ROM.
 */
export function planArrivalFixes(base: Uint8Array, graph: WorldGraph, extracted: readonly ExtractedExit[]):
    { fixes: Map<number, DoorFix>; locked: number[]; lockedWhy: Map<number, string>; verdicts: Map<number, DoorVerdict> } {
    const rom = new ScriptRom(base);
    const verdicts: Map<number, DoorVerdict> = isUsRom(base) ? doorVerdicts(graph) : new Map();
    const ctx = { rom, graph, verdicts, cellName };
    const fixes = new Map<number, DoorFix>();
    const locked: number[] = [];
    const lockedWhy = new Map<number, string>();
    for (const ex of extracted) {
        const fix: DoorFix = planDoorFix(graph.edges[ex.edgeId], worldRoom(graph, ex.targetMap), ex.prepState, verdicts.get(ex.edgeId) ?? null, ctx);
        if (fix.vanilla) { locked.push(ex.edgeId); lockedWhy.set(ex.edgeId, fix.vanilla); }
        else if (hasFix(fix)) fixes.set(ex.edgeId, fix);
    }
    return { fixes, locked, lockedWhy, verdicts };
}

/**
 * One arrival script: hygiene (chaos), the moved prep, the place of a pseudo room (chaos: the selector
 * that makes the map that place, pseudo-rooms.ts), the chaos fix's commands (after the prep, so a door
 * global's walk-in direction cannot undo them), the music hold when the song continues (after the
 * prep, whose CHANGE_MUSIC = True came from the vanilla exit), load_map (at the fixed landing), end.
 */
export function arrivalScript(ex: ExtractedExit, target: WorldNode | undefined, opts: { hygiene: boolean; fix: DoorFix | null; music?: MusicPlan; place?: boolean }):
    { bytes: number[]; tileX: number; tileY: number; hygieneLength: number; fixLength: number } {
    const landing = opts.fix?.landing ?? null;
    const music: MusicPlan = opts.music ?? 'restart';
    const hygiene = opts.hygiene ? buildCrossActHygiene(target, ex.existingWrites, landing?.enterDirection ?? ex.enterDirection, music) : [];
    const hold = opts.hygiene && music === 'continue' ? encodeArrivalOps(musicContinueOps(target)) : [];
    const place = opts.place ? encodeArrivalOps(pseudoRoomPlaceOps(ex.targetMap)) : [];
    const fixBytes = [...place, ...(opts.fix ? encodeArrivalOps(opts.fix.ops) : []), ...hold];
    const load = [...ex.loadMapBytes];
    if (landing) { load[1] = landing.tileX; load[2] = landing.tileY; }
    return {
        bytes: [...hygiene, ...ex.prepBytes, ...fixBytes, ...load, OPCODE_END],
        tileX: load[1], tileY: load[2], hygieneLength: hygiene.length, fixLength: fixBytes.length,
    };
}
