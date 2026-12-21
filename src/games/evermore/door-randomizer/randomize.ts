// Ownership: one door randomizer run — extract every door, wire it (identity or chaos), write the
// arrivals into the 4th MB, patch every load_map site, verify the image, and list the spoiler. Pure:
// takes the user's ROM bytes, returns a new image.

import { ScriptRom, decodeAt, facts, walk, type RoomScripts } from '../script-vm';
import {
    DEFAULT_DOOR_EXCLUSIONS, buildWorldGraph, doorExclusion, doorVerdicts, inspectTransitionGlobals, pseudoRoomPart,
    realMapOf, splitPseudoRooms, worldRoom,
    type DoorExclusion, type DoorExclusionOptions, type DoorFix, type DoorVerdict, type TransitionGlobalInfo, type WorldEdge, type WorldGraph,
} from '../script-model';
import { hiromFileOffset } from '../../../platform/snes/hirom';
import {
    ExtensionAllocator, OPCODE_END, encodeCallAndEnd, encodeDispatcher, encodeNops, extendRomTo4Mb, finalizeHiRom, findSafeNopPreps,
    parseExtensionOffset, readHiRomChecksum,
} from './bytecode';
import { readEvermizerRomHeader } from './evermizer';
import { buildChaosWiring, detourFollowers, hashSeed, planArrivalMusic } from './chaos';
import {
    arrivalScript, buildExtractedEdge, collectExcludedLoadMapAddrs, formatTriggerLabel, isUsRom, matchesPool, planArrivalFixes,
    resolveCallSites, walkLocalInstructions,
} from './extract';
import type {
    CallSite, ChaosWiring, DoorRandoOptions, DoorRandoResult, ExtractedExit, PoolFilter, RelocatedAllocation, SkippedExit, SpoilerEntry,
} from './types';

function verifyPatchedRom(
    image: Uint8Array,
    extracted: readonly ExtractedExit[],
    exitToArrival: ReadonlyMap<number, number>,
    arrivalMap: ReadonlyMap<number, { ex: ExtractedExit; busAddr: number; tileX: number; tileY: number }>,
    chaos: boolean,
    wiring: ChaosWiring | null,
    dispatchers: ReadonlyMap<number, number>,
): { verifiedSites: number; verifiedExtScripts: number } {
    const patchedRom = new ScriptRom(image);
    let verifiedSites = 0;

    for (const ex of extracted) {
        const arrId = exitToArrival.get(ex.edgeId) ?? ex.edgeId;
        const arrInfo = arrivalMap.get(arrId);
        if (!arrInfo) throw new Error(`Missing relocated arrival script for edge #${arrId}`);
        // A shared site calls its dispatcher, which must call this exit's arrival.
        const dispatcher = dispatchers.get(ex.siteGroup) ?? null;
        if (dispatcher !== null) {
            const calls = [...walk(patchedRom, [dispatcher], false).instructions.values()].filter((i) => i.opcode === 0x29).map((i) => i.target);
            if (!calls.includes(arrInfo.busAddr)) throw new Error(`Dispatcher $${dispatcher.toString(16)} does not call #${ex.edgeId}'s arrival $${arrInfo.busAddr.toString(16)}`);
        }
        const expect = dispatcher ?? arrInfo.busAddr;

        for (const site of ex.callSites) {
            const callIns = decodeAt(patchedRom, site.changeMapAt);
            if (callIns.opcode !== 0x29 || callIns.target !== expect) {
                throw new Error(
                    `Verification failed at $${site.changeMapAt.toString(16)}: expected call $${expect.toString(16)}, got op=0x${callIns.opcode.toString(16)} target=${callIns.target}`,
                );
            }
            const endIns = decodeAt(patchedRom, callIns.next);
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
        const wExt = walk(patchedRom, [arrInfo.busAddr], false);
        let foundLoad = false;
        for (const ins of wExt.instructions.values()) {
            const f = facts(ins);
            if (f.k === 'changeMap' && f.map === realMapOf(arrInfo.ex.targetMap) && f.x === arrInfo.tileX && f.y === arrInfo.tileY) {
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

/** Extract randomisable door exit code to the 4th MB extension and optionally shuffle in Chaos Mode. */
export function runDoorRandomizer(romBytes: Uint8Array, options: DoorRandoOptions = {}): DoorRandoResult {
    const extStart = parseExtensionOffset(options.offset);
    const chaos = Boolean(options.chaos);
    const pool: PoolFilter = options.pool ?? 'all';
    const crossActFix = options.crossActFix ?? true;
    const numericSeed = hashSeed(options.seed ?? (chaos ? 1 : 0));
    const roomFilter = options.rooms && options.rooms.length ? new Set(options.rooms) : null;

    // An Evermizer ROM's 4th MB holds its code, where the allocator starts (evermizer-logic.md §3.2, E0).
    const evermizer = readEvermizerRomHeader(romBytes);
    if (evermizer) {
        throw new Error(
            `This is an Evermizer ROM (v${evermizer.version}, seed ${evermizer.seed}): its code fills the 4th MB the door randomizer ` +
            'writes to. Door seeds on Evermizer ROMs are not supported yet (docs/door-randomizer/evermizer-logic.md).',
        );
    }
    const { base, image } = extendRomTo4Mb(romBytes);
    const rom = new ScriptRom(base);
    // Pseudo rooms (the castle sides, the fire pits, the waterfall halves) are rooms of their own.
    const rawGraph = buildWorldGraph(rom);
    const graph: WorldGraph = options.pseudoRooms === false ? rawGraph : splitPseudoRooms(rawGraph);
    const globals: Map<number, TransitionGlobalInfo> = inspectTransitionGlobals(rom);
    const excluded = collectExcludedLoadMapAddrs(rom, graph);
    const rsCache = new Map<number, RoomScripts>();

    const candidates: Array<{ edge: WorldEdge; callSites: CallSite[] }> = [];
    const skipped: SkippedExit[] = [];
    const siteOwners = new Map<number, WorldEdge[]>();

    for (const edge of graph.edges) {
        if (!matchesPool(edge, pool)) continue;
        if (roomFilter && !roomFilter.has(edge.sourceMap) && !roomFilter.has(realMapOf(edge.sourceMap))) continue;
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
        // One door: every member lands on the same real map and tile. Members leaving from different places of
        // a selector split (the castle sides) are one exit per place; the site dispatches on the selector.
        const sameDoor = members.every(({ edge: o }) => realMapOf(o.sourceMap) === realMapOf(first.sourceMap)
            && realMapOf(o.targetMap) === realMapOf(first.targetMap) && o.tileX === first.tileX && o.tileY === first.tileY);
        const places = new Map<number, typeof members>();
        for (const m of members) {
            const list = places.get(m.edge.sourceMap);
            if (list) list.push(m); else places.set(m.edge.sourceMap, [m]);
        }
        const selector = (m: number) => pseudoRoomPart(m)?.spec.cell ?? null;
        const dispatchable = places.size === 1 || [...places.keys()].every((m) => selector(m) !== null && pseudoRoomPart(m)?.part.value !== undefined);
        const onePlaceOneLanding = [...places.values()].every((ms) => ms.every(({ edge: o }) => o.targetMap === ms[0].edge.targetMap));
        if (!sameDoor || !dispatchable || !onePlaceOneLanding) {
            const detail = !sameDoor ? '0x22 shared by different landings' : '0x22 shared by pseudo rooms the selector cannot tell apart';
            for (const { edge } of members) skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'shared_load_map_subroutine', detail });
            continue;
        }
        const sites = new Map<number, CallSite>();
        for (const m of members) for (const cs of m.callSites) if (!sites.has(cs.changeMapAt)) sites.set(cs.changeMapAt, cs);
        const built: ExtractedExit[] = [];
        let failed: { reason: string; detail: string } | null = null;
        for (const [place, ms] of [...places].sort((a, b) => a[0] - b[0])) {
            const primary = [...ms].sort((x, y) => Number(mutual(y.edge)) - Number(mutual(x.edge)) || x.edge.id - y.edge.id)[0];
            const b = buildExtractedEdge(base, rom, primary.edge, [...sites.values()], globals);
            if (b.ok === false) { failed = { reason: b.reason, detail: b.detail }; break; }
            for (const { edge } of ms) {
                if (edge.id === primary.edge.id) continue;
                b.value.followers.push(edge.id);
                skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: 'duplicate_branch_load_map', detail: `coalesced into edge #${primary.edge.id}` });
            }
            if (places.size > 1) {
                const p = pseudoRoomPart(place)!;
                b.value.dispatchOn = { addr: p.spec.cell!.addr, ...(p.spec.cell!.bit !== undefined ? { bit: p.spec.cell!.bit } : {}), value: p.part.value! };
            }
            built.push(b.value);
        }
        if (failed) {
            for (const { edge } of members) skipped.push({ edgeId: edge.id, sourceMap: edge.sourceMap, targetMap: edge.targetMap, reason: failed.reason, detail: failed.detail });
            continue;
        }
        const group = Math.min(...built.map((b) => b.edgeId));
        for (const b of built) { b.siteGroup = group; extracted.push(b); }
    }
    extracted.sort((x, y) => x.edgeId - y.edgeId);
    const threadShared = extracted.filter((ex) => ex.callSites.some((cs) => excluded.thread.has(cs.changeMapAt))).length;

    // Chaos fixes (door-fixes.ts): what each arrival adds so it works after any exit, and the scenes kept vanilla.
    const { fixes, locked, lockedWhy } = chaos && (options.fixes ?? true)
        ? planArrivalFixes(base, graph, extracted)
        : { fixes: new Map<number, DoorFix>(), locked: [] as number[], lockedWhy: new Map<number, string>() };

    // Doors kept vanilla by choice (door-exclusions.ts): Dog-only doors and boss rooms, unless turned off.
    const byChoice: Array<{ edgeId: number } & DoorExclusion> = [];
    if (chaos) {
        const exOpts: DoorExclusionOptions = { ...DEFAULT_DOOR_EXCLUSIONS, ...options.exclude };
        const verdicts: Map<number, DoorVerdict> = isUsRom(base) ? doorVerdicts(graph) : new Map();
        const lockedSet = new Set(locked);
        for (const ex of extracted) {
            const hit = [ex.edgeId, ...ex.followers]
                .map((id) => doorExclusion(graph, graph.edges[id], verdicts, exOpts))
                .find((x) => x !== null);
            if (!hit) continue;
            byChoice.push({ edgeId: ex.edgeId, ...hit });
            if (!lockedSet.has(ex.edgeId)) { lockedSet.add(ex.edgeId); locked.push(ex.edgeId); }
        }
    }

    const extractedIds = extracted.map((e) => e.edgeId);
    const extractedById = new Map(extracted.map((e) => [e.edgeId, e]));
    const wiring = chaos ? buildChaosWiring(extractedIds, graph, numericSeed, new Set(locked)) : null;
    // A kept exit of a detour room (the raptors fight on 0x38's way to the village) follows the shuffled branch it ends on.
    const detours = wiring ? detourFollowers(graph, extractedIds, wiring.exitToArrivalEdge) : new Map<number, number>();
    for (const [id, lead] of detours) wiring!.exitToArrivalEdge.set(id, wiring!.exitToArrivalEdge.get(lead)!);
    const exitToArrival = new Map<number, number>();
    for (const id of extractedIds) {
        exitToArrival.set(id, wiring?.exitToArrivalEdge.get(id) ?? id);
    }

    // Same song on both sides and no fade on the way: the arrival keeps it playing (door-music.ts, P4).
    const music = chaos && crossActFix ? planArrivalMusic(rom, graph, extracted, exitToArrival) : new Map();

    // Allocate one extension script for every unique arrival needed by the wiring.
    const allocator = new ExtensionAllocator(extStart.fileOffset);
    const arrivalMap = new Map<number, { ex: ExtractedExit; busAddr: number; tileX: number; tileY: number }>();
    const allocations: RelocatedAllocation[] = [];
    const neededArrivals = new Set<number>(exitToArrival.values());

    for (const arrId of [...neededArrivals].sort((a, b) => a - b)) {
        const arrEx = extractedById.get(arrId);
        if (!arrEx) continue;
        const fix = fixes.get(arrId) ?? null;
        const a = arrivalScript(arrEx, worldRoom(graph, arrEx.targetMap), { hygiene: chaos && crossActFix, fix, music: music.get(arrId), place: chaos });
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

    // Exits that share load_map sites (one per pseudo room of a reused map) are patched once, as a group.
    const siteGroups = new Map<number, ExtractedExit[]>();
    for (const ex of extracted) {
        const list = siteGroups.get(ex.siteGroup);
        if (list) list.push(ex); else siteGroups.set(ex.siteGroup, [ex]);
    }

    // Determine shared prep addresses across ALL site groups so we never NOP shared code.
    const prepUseCount = new Map<number, number>();
    for (const group of siteGroups.values()) {
        for (const addr of new Set(group.flatMap((ex) => [...ex.directPrepAddrs]))) {
            prepUseCount.set(addr, (prepUseCount.get(addr) ?? 0) + 1);
        }
    }
    const sharedPrepAddrs = new Set<number>();
    for (const [addr, count] of prepUseCount) {
        if (count > 1) sharedPrepAddrs.add(addr);
    }

    // A group of several places gets a dispatcher: the site calls it, it runs the arrival of the place the
    // selector holds (pseudo-rooms.ts). The default place (its first part) goes last, so a stray value lands there.
    const dispatchers = new Map<number, number>();
    const arrivalBus = (ex: ExtractedExit) => arrivalMap.get(exitToArrival.get(ex.edgeId)!)!.busAddr;
    for (const [id, group] of siteGroups) {
        if (group.length < 2) continue;
        const ordered = [...group].sort((a, b) => (pseudoRoomPart(b.sourceMap)?.spec.parts.findIndex((p) => p.part === (b.sourceMap & 0xff)) ?? 0)
            - (pseudoRoomPart(a.sourceMap)?.spec.parts.findIndex((p) => p.part === (a.sourceMap & 0xff)) ?? 0));
        const fallback = ordered[ordered.length - 1];
        const bytes = encodeDispatcher(ordered.slice(0, -1).map((ex) => ({ ...ex.dispatchOn!, targetBus: arrivalBus(ex) })), arrivalBus(fallback));
        const { fileOffset, busAddr } = allocator.allocate(bytes);
        image.set(bytes, fileOffset);
        dispatchers.set(id, busAddr);
    }

    // Patch original scripts: NOP safe linear prep instructions and overwrite 0x22 -> 0x29 u24 0x00.
    for (const [id, group] of siteGroups) {
        const lead = group[0];
        const callBytes = encodeCallAndEnd(dispatchers.get(id) ?? arrivalBus(lead));
        const preps = new Set(group.flatMap((ex) => [...ex.directPrepAddrs]));
        for (const site of lead.callSites) {
            const safeNops = findSafeNopPreps(rom, site.scriptEntry, site.changeMapAt, preps, sharedPrepAddrs);
            for (const np of safeNops) {
                image.set(encodeNops(np.size), hiromFileOffset(np.addr));
                for (const ex of group) ex.noppedPreps.push(np);
            }
            image.set(callBytes, hiromFileOffset(site.changeMapAt));
        }
    }

    finalizeHiRom(image, base);
    const checksum = readHiRomChecksum(image);
    const { verifiedSites, verifiedExtScripts } = verifyPatchedRom(image, extracted, exitToArrival, arrivalMap, chaos, wiring, dispatchers);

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
            const srcRoom = worldRoom(graph, edge.sourceMap);
            const vanDst = worldRoom(graph, edge.targetMap);
            const newDst = worldRoom(graph, arrEx.targetMap);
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
        lockedWhy,
        excluded: byChoice,
        threadShared,
        detours,
        music,
        dispatchers,
    };
}
