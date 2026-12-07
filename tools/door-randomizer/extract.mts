// Full-ROM door randomizer extractor, 4th-MB script relocator, Chaos Mode patcher,
// and post-patch verification for Secret of Evermore (US HiROM).

import { createRequire } from 'node:module';
import type { Instruction, RoomScripts, ScriptRom } from '../../src/games/evermore/script-vm';
import type {
    EdgeExitScript, TransitionGlobalInfo, WorldEdge, WorldGraph, WorldNode,
} from '../../src/games/evermore/script-model';
import {
    DEFAULT_EXTENSION_OFFSET,
    ExtensionAllocator,
    OPCODE_END,
    OPCODE_LOAD_MAP,
    SAVE_WRAM,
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
    formatSpoilerMarkdown,
    hashSeed,
} from './chaos.mts';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');
const hirom = require('../../dist/platform/snes/hirom');

export const RANDOMISABLE_POOLS = new Set(['coupled_door', 'shared_interior', 'selector_hub', 'one_way']);

export type PoolFilter = 'all' | 'coupled' | 'clean';

export interface DoorRandoOptions {
    offset?: string;
    chaos?: boolean;
    seed?: number | string;
    pool?: PoolFilter;
    crossActFix?: boolean;
    rooms?: number[] | null;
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
    prepTexts: string[];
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

function walkLocalInstructions(rom: ScriptRom, entry: number): Map<number, Instruction> {
    const out = new Map<number, Instruction>();
    const seen = new Set<number>([entry]);
    const queue = [entry];
    while (queue.length) {
        const cur = queue.pop()!;
        const w = vm.walk(rom, [cur], false);
        for (const [addr, ins] of w.instructions) {
            const typed = ins as Instruction;
            out.set(addr, typed);
            const f = vm.facts(typed);
            if (((f.k === 'call' && f.global === null) || f.k === 'start')
                && typed.target !== null && !seen.has(typed.target) && rom.contains(typed.target)) {
                seen.add(typed.target);
                queue.push(typed.target);
            }
        }
    }
    return out;
}

function collectExcludedLoadMapAddrs(rom: ScriptRom, graph: WorldGraph): Set<number> {
    const excluded = new Set<number>();
    const addWalkLoads = (entry: number | null) => {
        if (entry === null || !rom.contains(entry)) return;
        for (const [addr, ins] of walkLocalInstructions(rom, entry)) {
            if (ins.opcode === OPCODE_LOAD_MAP) excluded.add(addr);
        }
    };
    const totalRooms = vm.roomCount(rom) as number;
    for (let r = 0; r < totalRooms; r++) {
        const rs = vm.roomScripts(rom, r) as RoomScripts;
        addWalkLoads(rs.enter);
    }
    for (const e of graph.edges) {
        if (!isRandomisableDoor(e) && e.changeMapAt > 0) {
            excluded.add(e.changeMapAt);
        }
        if (e.sourceKind === 'attach_script') {
            addWalkLoads(e.scriptEntry);
        }
    }
    return excluded;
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

function scanExistingWrites(rom: ScriptRom, ins: Instruction, state: ExistingPrepWrites): void {
    if (ins.opcode === 0x59) state.hasChangeMusic = true;
    if (ins.opcode === 0x86) state.hasMusicVolume = true;
    const f = vm.facts(ins);
    if (f.k === 'write' && f.area === 'save') {
        if (f.addr === SAVE_WRAM.ENTER_DIR_ADDR) state.hasEnterDir = true;
        if (f.addr === SAVE_WRAM.CHANGE_MUSIC_ADDR) state.hasChangeMusic = true;
        if (f.addr === SAVE_WRAM.MAP_PALETTE_ADDR) state.hasMapPalette = true;
        if (f.addr === SAVE_WRAM.DOG_FORM_ADDR) state.hasDogForm = true;
        if (f.addr === SAVE_WRAM.CURRENCY_ADDR) state.hasCurrency = true;
        if (f.addr === SAVE_WRAM.PACIFIED_ADDR) state.hasPacified = true;
    }
    void rom;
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
    const existingWrites: ExistingPrepWrites = {
        hasEnterDir: false,
        hasChangeMusic: false,
        hasMusicVolume: false,
        hasMapPalette: false,
        hasDogForm: false,
        hasCurrency: false,
        hasPacified: false,
    };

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
        scanExistingWrites(rom, ins, existingWrites);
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
            prepTexts,
        },
    };
}

function verifyPatchedRom(
    image: Uint8Array,
    extracted: readonly ExtractedExit[],
    exitToArrival: ReadonlyMap<number, number>,
    arrivalMap: ReadonlyMap<number, { ex: ExtractedExit; busAddr: number }>,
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
            if (f.k === 'changeMap' && f.map === arrInfo.ex.targetMap && f.x === arrInfo.ex.tileX && f.y === arrInfo.ex.tileY) {
                foundLoad = true;
            }
        }
        if (!foundLoad) {
            throw new Error(`Extension script $${arrInfo.busAddr.toString(16)} did not reach load_map(0x${arrInfo.ex.targetMap.toString(16)}, ${arrInfo.ex.tileX}, ${arrInfo.ex.tileY})`);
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
    const excludedLoadMapAddrs = collectExcludedLoadMapAddrs(rom, graph);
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
        if (callSites.some((s) => excludedLoadMapAddrs.has(s.changeMapAt))) {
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

    // Check shared changeMapAt conflicts across candidate edges.
    const conflictSites = new Set<number>();
    const coalescedPrimary = new Map<number, number>();
    for (const [addr, owners] of siteOwners) {
        if (owners.length <= 1) continue;
        const first = owners[0];
        const allIdentical = owners.every((o) =>
            o.sourceMap === first.sourceMap
            && o.targetMap === first.targetMap
            && o.tileX === first.tileX
            && o.tileY === first.tileY
            && o.pairedEdgeId === first.pairedEdgeId,
        );
        if (allIdentical) coalescedPrimary.set(addr, first.id);
        else conflictSites.add(addr);
    }

    const extracted: ExtractedExit[] = [];
    for (const { edge, callSites } of candidates) {
        if (callSites.some((s) => conflictSites.has(s.changeMapAt))) {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'shared_load_map_subroutine', detail: '0x22 shared by conflicting destinations/pairs' });
            continue;
        }
        const primaryOwner = coalescedPrimary.get(edge.changeMapAt);
        if (primaryOwner !== undefined && primaryOwner !== edge.id) {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'duplicate_branch_load_map', detail: `coalesced into edge #${primaryOwner}` });
            continue;
        }
        const built = buildExtractedEdge(base, rom, edge, callSites, globals);
        if (!built.ok) {
            skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: built.reason, detail: built.detail });
            continue;
        }
        extracted.push(built.value);
    }

    const extractedIds = extracted.map((e) => e.edgeId);
    const extractedById = new Map(extracted.map((e) => [e.edgeId, e]));
    const wiring = chaos ? buildChaosWiring(extractedIds, graph, numericSeed) : null;
    const exitToArrival = new Map<number, number>();
    for (const id of extractedIds) {
        exitToArrival.set(id, wiring?.exitToArrivalEdge.get(id) ?? id);
    }

    // Allocate one extension script for every unique arrival needed by the wiring.
    const allocator = new ExtensionAllocator(extStart.fileOffset);
    const arrivalMap = new Map<number, { ex: ExtractedExit; busAddr: number }>();
    const allocations: RelocatedAllocation[] = [];
    const neededArrivals = new Set<number>(exitToArrival.values());

    for (const arrId of [...neededArrivals].sort((a, b) => a - b)) {
        const arrEx = extractedById.get(arrId);
        if (!arrEx) continue;
        const targetRoom: WorldNode | undefined = graph.rooms[arrEx.targetMap];
        const hygieneBytes = chaos && crossActFix ? buildCrossActHygiene(targetRoom, arrEx.existingWrites, arrEx.enterDirection) : [];
        const scriptBytes = [...hygieneBytes, ...arrEx.prepBytes, ...arrEx.loadMapBytes, OPCODE_END];
        const { fileOffset, busAddr } = allocator.allocate(scriptBytes);
        image.set(scriptBytes, fileOffset);
        arrivalMap.set(arrId, { ex: arrEx, busAddr });
        allocations.push({
            arrivalEdgeId: arrId,
            targetMap: arrEx.targetMap,
            tileX: arrEx.tileX,
            tileY: arrEx.tileY,
            fileOffset,
            busAddr,
            bytesLength: scriptBytes.length,
            hygieneBytesLength: hygieneBytes.length,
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
        `- Relocated extension scripts: **${res.verifiedExtScripts}** · Skipped candidates: **${res.skipped.length}**`,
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
