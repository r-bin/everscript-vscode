// Full-ROM door randomizer extractor, 4th-MB script relocator, Chaos Mode patcher,
// and post-patch verification for Secret of Evermore (US HiROM).

import { createRequire } from 'node:module';
import type { Instruction, RoomScripts, ScriptRom } from '../../src/games/evermore/script-vm';
import type {
    DoorExclusion, DoorExclusionOptions, DoorFix, DoorVerdict, EdgeExitScript, PrepState, TransitionGlobalInfo, WorldEdge, WorldGraph, WorldNode,
} from '../../src/games/evermore/script-model';
import {
    DEFAULT_EXTENSION_OFFSET,
    ExtensionAllocator,
    OPCODE_END,
    OPCODE_LOAD_MAP,
    copyInstructionBytes,
    encodeCallAndEnd,
    encodeNops,
    extendRomTo4Mb,
    finalizeHiRom,
    findSafeNopPreps,
    isRelocatableInstruction,
    parseExtensionOffset,
    readHiRomChecksum,
} from './bytecode.mts';
import {
    type ChaosWiring,
    type ExistingPrepWrites,
    type SpoilerEntry,
    buildChaosWiring,
    buildCrossActHygiene,
    encodeArrivalOps,
    formatSpoilerMarkdown,
    hashSeed,
} from './chaos.mts';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');
const hirom = require('../../dist/platform/snes/hirom');
const variants = require('../../dist/games/evermore/variant-resolver');

export const RANDOMISABLE_POOLS = new Set(['coupled_door', 'shared_interior', 'selector_hub', 'one_way']);

export type PoolFilter = 'all' | 'coupled' | 'clean';

export interface DoorRandoOptions {
    offset?: string;
    chaos?: boolean;
    seed?: number | string;
    pool?: PoolFilter;
    crossActFix?: boolean;
    /** Chaos mode: add each arrival's fix and keep scenes vanilla (door-fixes.ts). Default true. */
    fixes?: boolean;
    rooms?: number[] | null;
    /** Chaos mode: doors kept vanilla by choice (door-exclusions.ts); both on by default. */
    exclude?: Partial<DoorExclusionOptions>;
}

export interface CallSite {
    scriptEntry: number;
    changeMapAt: number;
}

export interface ExtractedExit {
    edgeId: number;
    sourceMap: number;
    targetMap: number;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    bidirectional: boolean;
    pairedEdgeId: number | null;
    shufflePool: string;
    quality: string;
    callSites: CallSite[];
    prepBytes: number[];
    loadMapBytes: number[];
    directPrepAddrs: Set<number>;
    noppedPreps: Array<{ addr: number; size: number }>;
    existingWrites: ExistingPrepWrites;
    /** IN_ANIMATION and the cells the prep writes (door-fixes.ts reads them). */
    prepState: PrepState;
    prepTexts: string[];
    /** Other trigger edges whose triggers reach the same load_map (one door counted twice, or several triggers with one landing). */
    followers: number[];
}

export interface SkippedExit {
    edgeId: number;
    sourceMap: number;
    targetMap: number;
    reason: string;
    detail: string;
}

export interface RelocatedAllocation {
    arrivalEdgeId: number;
    targetMap: number;
    tileX: number;
    tileY: number;
    fileOffset: number;
    busAddr: number;
    bytesLength: number;
    hygieneBytesLength: number;
    fixBytesLength: number;
}

export interface DoorRandoResult {
    image: Uint8Array;
    base: Uint8Array;
    graph: WorldGraph;
    chaos: boolean;
    seed: number;
    pool: PoolFilter;
    crossActFix: boolean;
    extensionStartOffset: number;
    extensionStartBus: number;
    extensionEndOffset: number;
    extensionBytesUsed: number;
    bankSkips: number;
    oobSkips: number;
    checksum: { checksum: number; complement: number; valid: boolean };
    extracted: ExtractedExit[];
    skipped: SkippedExit[];
    allocations: RelocatedAllocation[];
    wiring: ChaosWiring | null;
    spoiler: SpoilerEntry[];
    verifiedSites: number;
    verifiedExtScripts: number;
    /** Chaos fixes per arrival edge (empty without chaos or with fixes off). */
    fixes: Map<number, DoorFix>;
    /** Edges kept vanilla in chaos mode. */
    locked: number[];
    /** Chaos mode: doors kept vanilla by choice (Dog-only, boss rooms), with why. Part of `locked`. */
    excluded: Array<{ edgeId: number } & DoorExclusion>;
    /** load_map sites the trigger owns although a thread the room's enter script starts reaches them too. */
    threadShared: number;
}

export function isRandomisableDoor(edge: Pick<WorldEdge, 'shufflePool'>): boolean {
    return RANDOMISABLE_POOLS.has(edge.shufflePool);
}

function matchesPool(edge: WorldEdge, pool: PoolFilter): boolean {
    if (!isRandomisableDoor(edge)) return false;
    if (pool === 'coupled') return edge.bidirectional && edge.pairedEdgeId !== null;
    if (pool === 'clean') return edge.splitClean && edge.exitBlock?.quality === 'good';
    return true;
}

function formatTriggerLabel(e: WorldEdge): string {
    return e.triggerIndices.length
        ? `${e.sourceKind}#${e.triggerIndices.join(',')}`
        : e.sourceKind;
}

const walkLocalInstructions = (rom: ScriptRom, entry: number): Map<number, Instruction> => walkScript(rom, entry, true);

/** Instructions of a script with local calls inlined; `reuse: false` leaves trigger scripts it calls (`0xA4`) alone. */
function walkScript(rom: ScriptRom, entry: number, reuse: boolean): Map<number, Instruction> {
    const out = new Map<number, Instruction>();
    const seen = new Set<number>([entry]);
    const queue = [entry];
    while (queue.length) {
        const w = vm.walk(rom, [queue.pop()!], false);
        for (const [addr, ins] of w.instructions) {
            const typed = ins as Instruction;
            out.set(addr, typed);
            const f = vm.facts(typed);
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
function collectExcludedLoadMapAddrs(rom: ScriptRom, graph: WorldGraph): { hard: Set<number>; thread: Set<number> } {
    const hard = new Set<number>();
    const direct = new Set<number>();
    const thread = new Set<number>();
    const totalRooms = vm.roomCount(rom) as number;
    for (let r = 0; r < totalRooms; r++) {
        const entry = (vm.roomScripts(rom, r) as RoomScripts).enter;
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

function resolveCallSites(rom: ScriptRom, edge: WorldEdge, rsCache: Map<number, RoomScripts>): CallSite[] {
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
        let rs = rsCache.get(edge.sourceMap);
        if (!rs) {
            rs = vm.roomScripts(rom, edge.sourceMap) as RoomScripts;
            rsCache.set(edge.sourceMap, rs);
        }
        const wantKind = edge.sourceKind === 'step-on' ? 'step' : 'b';
        const filtered = rs.triggers.filter((t) => t.kind === wantKind);
        const visitedScripts = new Set<number>();
        for (const idx of edge.triggerIndices) {
            const trig = filtered[idx];
            if (!trig || !rom.contains(trig.script) || visitedScripts.has(trig.script)) continue;
            visitedScripts.add(trig.script);
            for (const [addr, ins] of walkLocalInstructions(rom, trig.script)) {
                const f = vm.facts(ins);
                if (f.k === 'changeMap' && ins.opcode === OPCODE_LOAD_MAP
                    && f.map === edge.targetMap && f.x === edge.tileX && f.y === edge.tileY) {
                    addSite(trig.script, addr);
                }
            }
        }
    }
    return sites;
}

/** What the prep already writes: the door contract's rule (script-model/door-contract.ts). */
function scanExistingWrites(ins: Instruction, state: ExistingPrepWrites): void {
    model.noteArrivalWrite(state, ins.opcode, vm.facts(ins));
}

function buildExtractedEdge(
    base: Uint8Array,
    rom: ScriptRom,
    edge: WorldEdge,
    callSites: CallSite[],
    globals: Map<number, TransitionGlobalInfo>,
): { ok: true; value: ExtractedExit } | { ok: false; reason: string; detail: string } {
    const ees: EdgeExitScript = model.extractEdgeExitScript(base, edge, globals);
    const prepBytes: number[] = [];
    const prepTexts: string[] = [];
    const directPrepAddrs = new Set<number>();
    const seenAddrs = new Set<number>();
    const existingWrites: ExistingPrepWrites = model.noArrivalWrites();
    const prepCells = new Set<string>();
    let inAnim: number | null = null;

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
        scanExistingWrites(ins, existingWrites);
        const f = vm.facts(ins);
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
        },
    };
}

function verifyPatchedRom(
    image: Uint8Array,
    extracted: readonly ExtractedExit[],
    exitToArrival: ReadonlyMap<number, number>,
    arrivalMap: ReadonlyMap<number, { ex: ExtractedExit; busAddr: number; tileX: number; tileY: number }>,
    chaos: boolean,
    wiring: ChaosWiring | null,
): { verifiedSites: number; verifiedExtScripts: number } {
    const patchedRom = new vm.ScriptRom(image) as ScriptRom;
    let verifiedSites = 0;

    for (const ex of extracted) {
        const arrId = exitToArrival.get(ex.edgeId) ?? ex.edgeId;
        const arrInfo = arrivalMap.get(arrId);
        if (!arrInfo) throw new Error(`Missing relocated arrival script for edge #${arrId}`);

        for (const site of ex.callSites) {
            const callIns = vm.decodeAt(patchedRom, site.changeMapAt) as Instruction;
            if (callIns.opcode !== 0x29 || callIns.target !== arrInfo.busAddr) {
                throw new Error(
                    `Verification failed at $${site.changeMapAt.toString(16)}: expected call $${arrInfo.busAddr.toString(16)}, got op=0x${callIns.opcode.toString(16)} target=${callIns.target}`,
                );
            }
            const endIns = vm.decodeAt(patchedRom, callIns.next) as Instruction;
            if (endIns.opcode !== OPCODE_END) {
                throw new Error(`Verification failed after call at $${site.changeMapAt.toString(16)}: expected 0x00 end`);
            }
            const localIns = walkLocalInstructions(patchedRom, site.scriptEntry);
            if (!localIns.has(site.changeMapAt)) {
                throw new Error(`Trigger entry $${site.scriptEntry.toString(16)} no longer reaches patched site $${site.changeMapAt.toString(16)}`);
            }
            verifiedSites++;
        }
    }

    for (const [, arrInfo] of arrivalMap) {
        const wExt = vm.walk(patchedRom, [arrInfo.busAddr], false);
        let foundLoad = false;
        for (const ins of wExt.instructions.values()) {
            const f = vm.facts(ins as Instruction);
            if (f.k === 'changeMap' && f.map === arrInfo.ex.targetMap && f.x === arrInfo.tileX && f.y === arrInfo.tileY) {
                foundLoad = true;
            }
        }
        if (!foundLoad) {
            throw new Error(`Extension script $${arrInfo.busAddr.toString(16)} did not reach load_map(0x${arrInfo.ex.targetMap.toString(16)}, ${arrInfo.tileX}, ${arrInfo.tileY})`);
        }
    }

    if (chaos && wiring) {
        const byId = new Map(extracted.map((e) => [e.edgeId, e]));
        for (const pair of wiring.coupledPairs) {
            const a = byId.get(pair.doorA);
            const b = byId.get(pair.doorB);
            const arrA = arrivalMap.get(wiring.exitToArrivalEdge.get(pair.doorA)!)?.ex;
            const arrB = arrivalMap.get(wiring.exitToArrivalEdge.get(pair.doorB)!)?.ex;
            if (!a || !b || !arrA || !arrB) throw new Error('Chaos verification missing paired edge');
            if (arrA.targetMap !== b.sourceMap || arrB.targetMap !== a.sourceMap) {
                throw new Error(`Chaos symmetry broken for pair (#${pair.doorA}, #${pair.doorB})`);
            }
        }
    }

    return { verifiedSites, verifiedExtScripts: arrivalMap.size };
}

const isUsRom = (rom: Uint8Array): boolean => variants.identifyEvermoreVariant(rom) === 'us';

/** A cell's name for fix texts (`"addr"` or `"addr:bit"`). */
function cellName(cell: string): string {
    const [a, b] = cell.split(':').map(Number);
    const name = b === undefined ? model.memoryName(a) : model.flagName(a, b);
    return name || `$${a.toString(16)}${b === undefined ? '' : ':' + b}`;
}

/**
 * The chaos fix of every extracted arrival (door-fixes.ts): `fixes` holds the ones that add or change
 * something, `locked` the transitions kept vanilla. The walk's verdicts (landings, Dog-only, scenes)
 * exist for the US ROM only; the static fixes (IN_ANIMATION, carried cells) apply to any ROM.
 */
export function planArrivalFixes(base: Uint8Array, graph: WorldGraph, extracted: readonly ExtractedExit[]): { fixes: Map<number, DoorFix>; locked: number[]; verdicts: Map<number, DoorVerdict> } {
    const rom = new vm.ScriptRom(base) as ScriptRom;
    const verdicts: Map<number, DoorVerdict> = isUsRom(base) ? model.doorVerdicts(graph) : new Map();
    const ctx = { rom, graph, verdicts, cellName };
    const fixes = new Map<number, DoorFix>();
    const locked: number[] = [];
    for (const ex of extracted) {
        const fix: DoorFix = model.planDoorFix(graph.edges[ex.edgeId], graph.rooms[ex.targetMap], ex.prepState, verdicts.get(ex.edgeId) ?? null, ctx);
        if (fix.vanilla) locked.push(ex.edgeId);
        else if (model.hasFix(fix)) fixes.set(ex.edgeId, fix);
    }
    return { fixes, locked, verdicts };
}

/**
 * One arrival script: hygiene (chaos), the moved prep, the chaos fix's commands (after the prep, so a
 * door global's walk-in direction cannot undo them), load_map (at the fixed landing), end.
 */
export function arrivalScript(ex: ExtractedExit, target: WorldNode | undefined, opts: { hygiene: boolean; fix: DoorFix | null }):
    { bytes: number[]; tileX: number; tileY: number; hygieneLength: number; fixLength: number } {
    const landing = opts.fix?.landing ?? null;
    const hygiene = opts.hygiene ? buildCrossActHygiene(target, ex.existingWrites, landing?.enterDirection ?? ex.enterDirection) : [];
    const fixBytes = opts.fix ? encodeArrivalOps(opts.fix.ops) : [];
    const load = [...ex.loadMapBytes];
    if (landing) { load[1] = landing.tileX; load[2] = landing.tileY; }
    return {
        bytes: [...hygiene, ...ex.prepBytes, ...fixBytes, ...load, OPCODE_END],
        tileX: load[1], tileY: load[2], hygieneLength: hygiene.length, fixLength: fixBytes.length,
    };
}

/** Extract randomisable door exit code to the 4th MB extension and optionally shuffle in Chaos Mode. */
export function runDoorRandomizer(romBytes: Uint8Array, options: DoorRandoOptions = {}): DoorRandoResult {
    const extStart = parseExtensionOffset(options.offset);
    const chaos = Boolean(options.chaos);
    const pool: PoolFilter = options.pool ?? 'all';
    const crossActFix = options.crossActFix ?? true;
    const numericSeed = hashSeed(options.seed ?? (chaos ? 1 : 0));
    const roomFilter = options.rooms && options.rooms.length ? new Set(options.rooms) : null;

    const { base, image } = extendRomTo4Mb(romBytes);
    const rom = new vm.ScriptRom(base) as ScriptRom;
    const graph: WorldGraph = model.buildWorldGraph(rom);
    const globals: Map<number, TransitionGlobalInfo> = model.inspectTransitionGlobals(rom);
    const excluded = collectExcludedLoadMapAddrs(rom, graph);
    const rsCache = new Map<number, RoomScripts>();

    const candidates: Array<{ edge: WorldEdge; callSites: CallSite[] }> = [];
    const skipped: SkippedExit[] = [];
    const siteOwners = new Map<number, WorldEdge[]>();

    for (const edge of graph.edges) {
        if (!matchesPool(edge, pool)) continue;
        if (roomFilter && !roomFilter.has(edge.sourceMap)) continue;
        if (edge.sourceKind !== 'step-on' && edge.sourceKind !== 'b-trigger') {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'non_trigger_edge', detail: edge.sourceKind });
            continue;
        }
        const callSites = resolveCallSites(rom, edge, rsCache);
        if (callSites.length === 0) {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'no_load_map_site', detail: 'no 0x22 address found' });
            continue;
        }
        if (callSites.some((s) => excluded.hard.has(s.changeMapAt))) {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'shared_with_excluded', detail: '0x22 also reachable from enter/excluded script' });
            continue;
        }
        candidates.push({ edge, callSites });
        for (const s of callSites) {
            const list = siteOwners.get(s.changeMapAt);
            if (list) list.push(edge);
            else siteOwners.set(s.changeMapAt, [edge]);
        }
    }

    // Candidates that reach one load_map are one door: the same trigger counted once per state branch
    // (one edge paired, its twin not), or several triggers with one landing. Group them; the primary
    // (a mutually paired edge first) owns every member's sites, the rest follow it.
    const parent = new Map<number, number>(candidates.map(({ edge }) => [edge.id, edge.id]));
    const find = (id: number): number => { let r = id; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(id, r); return r; };
    for (const owners of siteOwners.values()) for (const o of owners.slice(1)) parent.set(find(o.id), find(owners[0].id));
    const groups = new Map<number, Array<{ edge: WorldEdge; callSites: CallSite[] }>>();
    for (const c of candidates) {
        const root = find(c.edge.id);
        const list = groups.get(root);
        if (list) list.push(c); else groups.set(root, [c]);
    }
    const mutual = (e: WorldEdge) => e.pairedEdgeId !== null && graph.edges[e.pairedEdgeId]?.pairedEdgeId === e.id;

    const extracted: ExtractedExit[] = [];
    for (const members of groups.values()) {
        const first = members[0].edge;
        const oneLanding = members.every(({ edge: o }) => o.sourceMap === first.sourceMap && o.targetMap === first.targetMap && o.tileX === first.tileX && o.tileY === first.tileY);
        if (!oneLanding) {
            for (const { edge } of members) skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'shared_load_map_subroutine', detail: '0x22 shared by different landings' });
            continue;
        }
        const primary = [...members].sort((x, y) => Number(mutual(y.edge)) - Number(mutual(x.edge)) || x.edge.id - y.edge.id)[0];
        const sites = new Map<number, CallSite>();
        for (const m of [primary, ...members]) for (const cs of m.callSites) if (!sites.has(cs.changeMapAt)) sites.set(cs.changeMapAt, cs);
        const built = buildExtractedEdge(base, rom, primary.edge, [...sites.values()], globals);
        if (!built.ok) {
            for (const { edge } of members) skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: built.reason, detail: built.detail });
            continue;
        }
        for (const { edge } of members) {
            if (edge.id === primary.edge.id) continue;
            built.value.followers.push(edge.id);
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'duplicate_branch_load_map', detail: `coalesced into edge #${primary.edge.id}` });
        }
        extracted.push(built.value);
    }
    extracted.sort((x, y) => x.edgeId - y.edgeId);
    const threadShared = extracted.filter((ex) => ex.callSites.some((cs) => excluded.thread.has(cs.changeMapAt))).length;

    // Chaos fixes (door-fixes.ts): what each arrival adds so it works after any exit, and the scenes kept vanilla.
    const { fixes, locked } = chaos && (options.fixes ?? true) ? planArrivalFixes(base, graph, extracted) : { fixes: new Map<number, DoorFix>(), locked: [] as number[] };

    // Doors kept vanilla by choice (door-exclusions.ts): Dog-only doors and boss rooms, unless turned off.
    const byChoice: Array<{ edgeId: number } & DoorExclusion> = [];
    if (chaos) {
        const exOpts: DoorExclusionOptions = { ...model.DEFAULT_DOOR_EXCLUSIONS, ...options.exclude };
        const verdicts: Map<number, DoorVerdict> = isUsRom(base) ? model.doorVerdicts(graph) : new Map();
        const lockedSet = new Set(locked);
        for (const ex of extracted) {
            const hit = [ex.edgeId, ...ex.followers]
                .map((id) => model.doorExclusion(graph, graph.edges[id], verdicts, exOpts) as DoorExclusion | null)
                .find((x) => x !== null);
            if (!hit) continue;
            byChoice.push({ edgeId: ex.edgeId, ...hit });
            if (!lockedSet.has(ex.edgeId)) { lockedSet.add(ex.edgeId); locked.push(ex.edgeId); }
        }
    }

    const extractedIds = extracted.map((e) => e.edgeId);
    const extractedById = new Map(extracted.map((e) => [e.edgeId, e]));
    const wiring = chaos ? buildChaosWiring(extractedIds, graph, numericSeed, new Set(locked)) : null;
    const exitToArrival = new Map<number, number>();
    for (const id of extractedIds) {
        exitToArrival.set(id, wiring?.exitToArrivalEdge.get(id) ?? id);
    }

    // Allocate one extension script for every unique arrival needed by the wiring.
    const allocator = new ExtensionAllocator(extStart.fileOffset);
    const arrivalMap = new Map<number, { ex: ExtractedExit; busAddr: number; tileX: number; tileY: number }>();
    const allocations: RelocatedAllocation[] = [];
    const neededArrivals = new Set<number>(exitToArrival.values());

    for (const arrId of [...neededArrivals].sort((a, b) => a - b)) {
        const arrEx = extractedById.get(arrId);
        if (!arrEx) continue;
        const fix = fixes.get(arrId) ?? null;
        const a = arrivalScript(arrEx, graph.rooms[arrEx.targetMap], { hygiene: chaos && crossActFix, fix });
        const { fileOffset, busAddr } = allocator.allocate(a.bytes);
        image.set(a.bytes, fileOffset);
        arrivalMap.set(arrId, { ex: arrEx, busAddr, tileX: a.tileX, tileY: a.tileY });
        allocations.push({
            arrivalEdgeId: arrId,
            targetMap: arrEx.targetMap,
            tileX: a.tileX,
            tileY: a.tileY,
            fileOffset,
            busAddr,
            bytesLength: a.bytes.length,
            hygieneBytesLength: a.hygieneLength,
            fixBytesLength: a.fixLength,
        });
    }

    // Determine shared prep addresses across ALL extracted edges so we never NOP shared code.
    const prepUseCount = new Map<number, number>();
    for (const ex of extracted) {
        for (const addr of ex.directPrepAddrs) {
            prepUseCount.set(addr, (prepUseCount.get(addr) ?? 0) + 1);
        }
    }
    const sharedPrepAddrs = new Set<number>();
    for (const [addr, count] of prepUseCount) {
        if (count > 1) sharedPrepAddrs.add(addr);
    }

    // Patch original scripts: NOP safe linear prep instructions and overwrite 0x22 -> 0x29 u24 0x00.
    for (const ex of extracted) {
        const arrId = exitToArrival.get(ex.edgeId)!;
        const targetBus = arrivalMap.get(arrId)!.busAddr;
        const callBytes = encodeCallAndEnd(targetBus);
        for (const site of ex.callSites) {
            const safeNops = findSafeNopPreps(rom, site.scriptEntry, site.changeMapAt, ex.directPrepAddrs, sharedPrepAddrs);
            for (const np of safeNops) {
                image.set(encodeNops(np.size), hirom.hiromFileOffset(np.addr) as number);
                ex.noppedPreps.push(np);
            }
            image.set(callBytes, hirom.hiromFileOffset(site.changeMapAt) as number);
        }
    }

    finalizeHiRom(image, base);
    const checksum = readHiRomChecksum(image);
    const { verifiedSites, verifiedExtScripts } = verifyPatchedRom(image, extracted, exitToArrival, arrivalMap, chaos, wiring);

    const spoiler: SpoilerEntry[] = [];
    if (chaos && wiring) {
        const pairLookup = new Map<number, number>();
        for (const p of wiring.coupledPairs) {
            pairLookup.set(p.doorA, p.doorB);
            pairLookup.set(p.doorB, p.doorA);
        }
        for (const ex of extracted) {
            const edge = graph.edges[ex.edgeId];
            const arrEx = extractedById.get(exitToArrival.get(ex.edgeId)!)!;
            const srcRoom = graph.rooms[edge.sourceMap];
            const vanDst = graph.rooms[edge.targetMap];
            const newDst = graph.rooms[arrEx.targetMap];
            const retId = pairLookup.get(ex.edgeId) ?? null;
            spoiler.push({
                exitEdgeId: ex.edgeId,
                fromRoomHex: srcRoom?.hex ?? `0x${edge.sourceMap.toString(16)}`,
                fromRoomName: srcRoom?.shortName ?? '',
                fromTrigger: formatTriggerLabel(edge),
                vanillaToHex: vanDst?.hex ?? `0x${edge.targetMap.toString(16)}`,
                vanillaToName: vanDst?.shortName ?? '',
                newToHex: newDst?.hex ?? `0x${arrEx.targetMap.toString(16)}`,
                newToName: newDst?.shortName ?? '',
                newTileX: arrEx.tileX,
                newTileY: arrEx.tileY,
                bidirectional: retId !== null,
                returnEdgeId: retId,
            });
        }
    }

    return {
        image,
        base,
        graph,
        chaos,
        seed: numericSeed,
        pool,
        crossActFix,
        extensionStartOffset: extStart.fileOffset,
        extensionStartBus: extStart.busAddr,
        extensionEndOffset: allocator.cursor,
        extensionBytesUsed: allocator.bytesUsed,
        bankSkips: allocator.bankSkips,
        oobSkips: allocator.oobSkips,
        checksum,
        extracted,
        skipped,
        allocations,
        wiring,
        spoiler,
        verifiedSites,
        verifiedExtScripts,
        fixes,
        locked,
        excluded: byChoice,
        threadShared,
    };
}

/** Format summary extraction & patch report in Markdown. */
export function formatReportMarkdown(res: DoorRandoResult): string {
    const skipCounts = new Map<string, number>();
    for (const s of res.skipped) {
        skipCounts.set(s.reason, (skipCounts.get(s.reason) ?? 0) + 1);
    }
    const noppedCount = res.extracted.reduce((n, e) => n + e.noppedPreps.length, 0);
    const lines: string[] = [
        `# Evermore Door Randomizer — Extraction Report`,
        '',
        `- Mode: **${res.chaos ? `Chaos (seed ${res.seed})` : 'Identity Extract (vanilla wiring)'}** · Pool: \`${res.pool}\` · Cross-act hygiene: \`${res.crossActFix}\``,
        `- Extension range: \`0x${res.extensionStartOffset.toString(16)}\` (\`$${res.extensionStartBus.toString(16).toUpperCase()}\`) .. \`0x${res.extensionEndOffset.toString(16)}\` (**${res.extensionBytesUsed}** bytes used, ${res.bankSkips} bank skips, ${res.oobSkips} OOB skips)`,
        `- Extracted doors: **${res.extracted.length}** (${res.verifiedSites} \`0x22\` sites patched → \`0x29 u24 0x00\`, ${noppedCount} inline preps NOPed)`,
        `- Relocated extension scripts: **${res.verifiedExtScripts}** · Skipped candidates: **${res.skipped.length}** (${res.skipped.filter((x) => x.reason === 'duplicate_branch_load_map').length} of them follow another edge's load_map) · Thread-shared sites owned by their trigger: **${res.threadShared}**`,
        ...(res.chaos ? [`- Chaos fixes: **${res.fixes.size}** arrivals fixed (${[...res.fixes.values()].filter((f) => f.landing).length} landings moved) · **${res.locked.length}** transitions kept vanilla, the choices below included (\`--no-fixes\` turns the fixes off)`] : []),
        ...(res.chaos ? [`- Kept vanilla by choice: **${res.excluded.filter((x) => x.kind === 'dog_only').length}** Dog-only doors (\`--shuffle-dog-doors\`), **${res.excluded.filter((x) => x.kind === 'boss_room').length}** boss-room doors (\`--shuffle-boss-rooms\`)`] : []),
        `- ROM Checksum: \`0x${res.checksum.checksum.toString(16).padStart(4, '0').toUpperCase()}\` (complement \`0x${res.checksum.complement.toString(16).padStart(4, '0').toUpperCase()}\`, valid=${res.checksum.valid})`,
        '',
    ];
    if (res.wiring) {
        lines.push(
            `## Chaos Pairing Summary`,
            `- Bidirectional 2-way pairs: **${res.wiring.coupledPairs.length}** (${res.wiring.coupledPairs.length * 2} exits)`,
            `- One-way shuffled exits: **${res.wiring.oneWayLinks.length}**`,
            '',
        );
    }
    if (skipCounts.size > 0) {
        lines.push('## Skipped Candidates', '| Reason | Count |', '|---|---:|');
        for (const [k, v] of [...skipCounts.entries()].sort((a, b) => b[1] - a[1])) {
            lines.push(`| \`${k}\` | ${v} |`);
        }
        lines.push('');
    }
    if (res.chaos && res.spoiler.length > 0) {
        lines.push(formatSpoilerMarkdown(res.seed, res.spoiler, res.wiring?.coupledPairs.length ?? 0, res.wiring?.oneWayLinks.length ?? 0));
    }
    return lines.join('\n');
}
