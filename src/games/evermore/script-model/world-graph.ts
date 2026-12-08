// Ownership: unified Evermore World Map & Door Connection Graph builder (pure; zero VS Code/DOM).
// Scans all rooms, triggers, enter redirects, and 0x3F attach_script hooks; normalizes selectors,
// delegates pairing/classification/chain tracing to world-graph-pairing.ts, and builds WorldGraph.

import { Fact, Operand, ScriptRom, facts, roomCount, roomScripts, walk } from '../script-vm';
import { classifyRomScript, type ScriptReason, type ScriptTriggerMeta } from './classify';
import { mapName } from './names';
import { paths, type Step } from './paths';
import { annotateExitBlockAudits } from './exit-block-audit';
import {
    auditEnterScript, decomposeExitPaths, groupWideDoorways, inspectTransitionGlobals,
    type DecomposedExit, type EnterInvariantAudit, type SelectorWrite, type TransitionGlobalInfo,
} from './transition-audit';
import {
    MULTI_SUBROOM_HUBS,
    classifyConnectionKind, findCutsceneDetourEdgeIds, pairDoorEdges, shufflePoolOf, traceCutsceneChains,
} from './world-graph-pairing';
import { collectPseudoTransitions } from './world-graph-pseudo';
import { arrivalReads, edgeConditions, pathCache } from './edge-conditions';
import { displayNames } from './names';
import { ARRIVAL_CELL } from './door-contract';
import { hiromFileOffset } from '../../../platform/snes/hirom';
import {
    WORLD_ACTS, type ConnectionKind, type EdgeSourceKind, type RoomRole, type ShufflePool,
    type SvgRect, type WorldAct, type WorldEdge, type WorldEntrance, type WorldGraph, type WorldNode,
} from './world-graph-types';

/** Mode-7 flight (`windwalker`): the opcode that flies the Windwalker between landing pads. */
const OP_MODE7_FLIGHT = 0x99;
const hex2 = (n: number): string => '0x' + n.toString(16).padStart(2, '0').toUpperCase();
const u16Op = (op: Operand | undefined): number | undefined => (op?.k === 'u16' ? op.value : undefined);

function actOf(fullName: string): WorldAct {
    const head = fullName.split(' › ')[0] ?? '';
    return (WORLD_ACTS as readonly string[]).includes(head) ? (head as WorldAct) : 'Other';
}

function areaAndShortOf(fullName: string): { area: string; shortName: string } {
    const parts = fullName.split(' › ').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 3) return { area: parts[1], shortName: parts.slice(2).join(' › ') };
    if (parts.length === 2) return { area: parts[0], shortName: parts[1] };
    return { area: 'Other', shortName: fullName };
}

/** Keep only the last write per (addr, bit) along a path so duplicate selector staging collapses. */
export function normalizeSelectorWrites(writes: readonly SelectorWrite[]): SelectorWrite[] {
    const byKey = new Map<string, SelectorWrite>();
    for (const w of writes) byKey.set(`${w.addr}:${w.bit ?? ''}`, w);
    return [...byKey.values()];
}

interface RawFallbackExit {
    exit: DecomposedExit;
    reason: ScriptReason;
    sourceKind: EdgeSourceKind;
    hookMask?: number;
}

function walkScriptExitsFallback(
    rom: ScriptRom, meta: ScriptTriggerMeta, reason: ScriptReason,
    existingLmAddrs: ReadonlySet<number>, sourceKind: EdgeSourceKind, hookMask?: number,
): RawFallbackExit[] {
    const out: RawFallbackExit[] = [];
    const seen = new Set<number>([meta.entry]);
    const queue = [meta.entry];
    const lmSeen = new Set<number>();
    while (queue.length) {
        const entry = queue.pop()!;
        const w = walk(rom, [entry], false);
        for (const [addr, ins] of w.instructions) {
            const f: Fact = facts(ins);
            if (((f.k === 'call' && f.global === null) || f.k === 'start') && ins.target !== null && !seen.has(ins.target) && rom.contains(ins.target)) {
                seen.add(ins.target);
                queue.push(ins.target);
            }
            if (f.k === 'changeMap' && f.map !== null && !existingLmAddrs.has(addr) && !lmSeen.has(addr)) {
                lmSeen.add(addr);
                out.push({
                    reason, sourceKind, hookMask,
                    exit: {
                        sourceMap: meta.mapId, sourceMapName: meta.mapName, kind: meta.kind, triggerIndex: meta.index,
                        ...(meta.rect ? { rect: meta.rect } : {}), scriptEntry: meta.entry, changeMapAt: addr,
                        targetMap: f.map, targetMapName: mapName(f.map) || `room_0x${f.map.toString(16)}`,
                        tileX: f.x, tileY: f.y, enterDirection: null, prepareGlobals: [], guards: [],
                        sourcePreamble: [], departure: [], destinationPrep: [],
                        unknownPreOps: sourceKind === 'attach_script' ? [] : ['paths_fallback'],
                        selectorWrites: [], splitClean: sourceKind === 'attach_script', linePhases: [],
                    },
                });
            }
        }
    }
    return out;
}

function collectAttachExits(
    rom: ScriptRom, mapId: number, mapNameStr: string, entries: readonly number[],
    globals: Map<number, TransitionGlobalInfo>, seenAttach: Set<string>,
): RawFallbackExit[] {
    const out: RawFallbackExit[] = [];
    const seenScripts = new Set<number>(entries);
    const queue = [...entries];
    while (queue.length) {
        const entry = queue.pop()!;
        const w = walk(rom, [entry], false);
        for (const ins of w.instructions.values()) {
            const f = facts(ins);
            if (((f.k === 'call' && f.global === null) || f.k === 'start') && ins.target !== null && !seenScripts.has(ins.target) && rom.contains(ins.target)) {
                seenScripts.add(ins.target);
                queue.push(ins.target);
            }
            if (ins.opcode !== 0x3E && ins.opcode !== 0x3F) continue;
            const sid = ins.opcode === 0x3F ? u16Op(ins.operands[2]) : u16Op(ins.operands[1]);
            const hookMask = ins.opcode === 0x3F ? u16Op(ins.operands[1]) : undefined;
            if (sid === undefined) continue;
            let target = -1;
            try { target = rom.triggerScript(sid); } catch { continue; }
            if (!rom.contains(target)) continue;
            const key = `${mapId}:${target}:${hookMask ?? ''}`;
            if (seenAttach.has(key)) continue;
            seenAttach.add(key);
            const meta: ScriptTriggerMeta = { mapId, mapName: mapNameStr, kind: 'b-trigger', index: -1, scriptId: sid, entry: target };
            const pathExits = decomposeExitPaths(meta, paths(rom, target).paths, globals);
            const lmSet = new Set(pathExits.map((e) => e.changeMapAt));
            for (const ex of pathExits) {
                ex.selectorWrites = normalizeSelectorWrites(ex.selectorWrites);
                out.push({ exit: ex, reason: 'exit_special', sourceKind: 'attach_script', hookMask });
            }
            out.push(...walkScriptExitsFallback(rom, meta, 'exit_special', lmSet, 'attach_script', hookMask));
        }
    }
    return out;
}

/** Character requirement, preconditions and room selectors of every edge (`edge-conditions.ts`). */
function annotateConditions(
    rom: ScriptRom,
    edges: WorldEdge[],
    rooms: ReadonlyMap<number, ReturnType<typeof roomScripts>>,
    pathsOf: (entry: number) => Step[][],
): void {
    const names = displayNames(hiromFileOffset);
    const reads = new Map<number, Set<string>>();
    const readsOf = (mapId: number): Set<string> => {
        let r = reads.get(mapId);
        if (!r) { r = arrivalReads(rom, rooms.get(mapId)?.enter ?? null); reads.set(mapId, r); }
        return r;
    };
    for (const e of edges) {
        if (!e.changeMapAt || !rom.contains(e.scriptEntry)) { e.conditionsKnown = false; continue; }
        const c = edgeConditions(pathsOf(e.scriptEntry), e.changeMapAt, readsOf(e.targetMap), names);
        e.conditionsKnown = c.known;
        e.character = c.character;
        e.preconditions = c.preconditions;
        e.alternativeConditions = c.alternatives;
        e.roomSelectors = c.roomSelectors.map((set) => set.map((w) => w.text));
        if (c.roomSelectors.length) e.roomSelectorWrites = c.roomSelectors.map((set) => set.map((w) => ({ addr: w.addr, ...(w.bit !== undefined ? { bit: w.bit } : {}), value: w.value })));
    }
}

/** The steps on the ways from `entry` to the `load_map` at `at` (each way up to that instruction). */
function waysTo(pathsOf: (entry: number) => Step[][], entry: number, at: number): Step[][] {
    const out: Step[][] = [];
    for (const p of pathsOf(entry)) {
        const i = p.findIndex((s) => s.ins.address === at);
        if (i >= 0) out.push(p.slice(0, i));
    }
    return out;
}

/**
 * The act's own dog form and currency: the value most enter scripts of the act write to DOG_FORM_REQUEST
 * (`$2443`) and CURRENCY_CURRENT (`$2348`). An act no enter script writes one for gets none.
 */
function actStates(rom: ScriptRom, rooms: ReadonlyMap<number, ReturnType<typeof roomScripts>>, actOfRoom: (mapId: number) => WorldAct): Map<WorldAct, { dogForm?: number; currency?: number }> {
    const votes = new Map<string, Map<number, number>>();
    const vote = (key: string, v: number): void => {
        const m = votes.get(key) ?? votes.set(key, new Map()).get(key)!;
        m.set(v, (m.get(v) ?? 0) + 1);
    };
    for (const [mapId, rs] of rooms) {
        if (rs.enter === null || !rom.contains(rs.enter)) continue;
        const act = actOfRoom(mapId);
        for (const ins of walk(rom, [rs.enter], true).instructions.values()) {
            const f = facts(ins);
            if (f.k !== 'write' || f.area !== 'save' || typeof f.value !== 'number') continue;
            if (f.addr === ARRIVAL_CELL.DOG_FORM) vote(`${act}:dog`, f.value);
            if (f.addr === ARRIVAL_CELL.CURRENCY) vote(`${act}:cur`, f.value);
        }
    }
    const top = (key: string): number | undefined => {
        const m = votes.get(key);
        if (!m) return undefined;
        return [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    };
    const out = new Map<WorldAct, { dogForm?: number; currency?: number }>();
    for (const act of WORLD_ACTS) {
        const dogForm = top(`${act}:dog`);
        const currency = top(`${act}:cur`);
        out.set(act, { ...(dogForm !== undefined ? { dogForm } : {}), ...(currency !== undefined ? { currency } : {}) });
    }
    return out;
}

/**
 * Rooms only scenes pass through: the room has an enter script, and no trigger leads into it or out of it
 * (its ways in and out are enter scripts and death hooks), e.g. Podunk 1965 / 1995, the opening over the machine.
 */
function sceneOnlyRooms(edges: readonly WorldEdge[], hasEnter: (mapId: number) => boolean, totalRooms: number): Set<number> {
    const byTrigger = new Set<number>();
    for (const e of edges) {
        if (e.sourceMap === e.targetMap || (e.sourceKind !== 'step-on' && e.sourceKind !== 'b-trigger')) continue;
        byTrigger.add(e.sourceMap);
        byTrigger.add(e.targetMap);
    }
    const out = new Set<number>();
    for (let mapId = 0; mapId < totalRooms; mapId++) if (hasEnter(mapId) && !byTrigger.has(mapId)) out.add(mapId);
    return out;
}

/** Build the complete Evermore World Map & Door Connection Graph from a ROM. */
export function buildWorldGraph(rom: ScriptRom): WorldGraph {
    const totalRooms = roomCount(rom);
    const globals = inspectTransitionGlobals(rom);
    const rawTriggerExits: DecomposedExit[] = [];
    const reasonByExitSig = new Map<string, { reason: ScriptReason; guards: string[] }>();
    const attachRecords: RawFallbackExit[] = [];
    const roomRects = new Map<number, Map<string, SvgRect>>();
    const enterAudits = new Map<number, EnterInvariantAudit>();
    const roomMeta = new Map<number, { originX: number; originY: number; widthTiles: number; heightTiles: number; hasEnter: boolean }>();
    const roomScriptsCache = new Map<number, ReturnType<typeof roomScripts>>();
    const seenAttach = new Set<string>();
    const sigOf = (e: DecomposedExit) => `${e.sourceMap}:${e.kind}:${e.triggerIndex}:${e.changeMapAt}`;

    for (let mapId = 0; mapId < totalRooms; mapId++) {
        const rs = roomScripts(rom, mapId);
        roomScriptsCache.set(mapId, rs);
        const fullName = mapName(mapId) || `room_${hex2(mapId)}`;
        roomMeta.set(mapId, { originX: rs.originX, originY: rs.originY, widthTiles: rs.widthTiles, heightTiles: rs.heightTiles, hasEnter: rs.enter !== null && rom.contains(rs.enter) });
        const tRectMap = new Map<string, SvgRect>();
        roomRects.set(mapId, tRectMap);

        const scripts: ScriptTriggerMeta[] = [];
        if (rs.enter !== null && rom.contains(rs.enter)) scripts.push({ mapId, mapName: fullName, kind: 'enter', index: -1, entry: rs.enter });
        let stepIdx = 0;
        let bIdx = 0;
        for (const t of rs.triggers) {
            if (!rom.contains(t.script)) continue;
            const kind = t.kind === 'step' ? 'step-on' : 'b-trigger';
            const index = t.kind === 'step' ? stepIdx++ : bIdx++;
            tRectMap.set(`${kind}:${index}`, {
                x1: (t.x1 - rs.originX) * 2, y1: (t.y1 - rs.originY) * 2,
                x2: (t.x2 - rs.originX) * 2, y2: (t.y2 - rs.originY) * 2,
            });
            scripts.push({ mapId, mapName: fullName, kind, index, scriptId: t.id, rect: { x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2 }, entry: t.script });
        }

        for (const meta of scripts) {
            const p = classifyRomScript(rom, meta);
            if (meta.kind === 'enter') enterAudits.set(mapId, auditEnterScript(p));
            const pathExits = decomposeExitPaths(meta, paths(rom, meta.entry).paths, globals);
            const seenLm = new Set(pathExits.map((e) => e.changeMapAt));
            const allForScript = [...pathExits, ...walkScriptExitsFallback(rom, meta, p.reason, seenLm, meta.kind).map((f) => f.exit)];
            for (const ex of allForScript) {
                ex.selectorWrites = normalizeSelectorWrites(ex.selectorWrites);
                rawTriggerExits.push(ex);
                reasonByExitSig.set(sigOf(ex), { reason: p.reason, guards: ex.guards });
            }
        }
        attachRecords.push(...collectAttachExits(rom, mapId, fullName, scripts.map((s) => s.entry), globals, seenAttach));
    }

    const groups = groupWideDoorways(rawTriggerExits);
    const edges: WorldEdge[] = [];
    const selectorAddrsByEdge = new Map<number, number[]>();

    for (const g of groups) {
        const matching = rawTriggerExits.filter((e) =>
            e.sourceMap === g.sourceMap && e.kind === g.kind && g.triggerIndices.includes(e.triggerIndex)
            && e.targetMap === g.targetMap && e.tileX === g.tileX && e.tileY === g.tileY && e.enterDirection === g.enterDirection,
        );
        const metaInfo = matching.length ? reasonByExitSig.get(sigOf(matching[0])) : undefined;
        let rectSvg: SvgRect | undefined;
        if (g.kind !== 'enter') {
            const srcRects = roomRects.get(g.sourceMap);
            const firstRect = srcRects?.get(`${g.kind}:${g.triggerIndices[0]}`);
            if (firstRect) {
                rectSvg = { ...firstRect };
                for (const idx of g.triggerIndices) {
                    const r = srcRects?.get(`${g.kind}:${idx}`);
                    if (!r) continue;
                    // Only union adjacent tiles of one doorway (prevents shared router scripts from merging distant pads).
                    const adjacent = r.x1 <= rectSvg.x2 + 6 && r.x2 >= rectSvg.x1 - 6 && r.y1 <= rectSvg.y2 + 6 && r.y2 >= rectSvg.y1 - 6;
                    if (!adjacent) continue;
                    rectSvg = { x1: Math.min(rectSvg.x1, r.x1), y1: Math.min(rectSvg.y1, r.y1), x2: Math.max(rectSvg.x2, r.x2), y2: Math.max(rectSvg.y2, r.y2) };
                }
            }
        }
        const id = edges.length;
        selectorAddrsByEdge.set(id, g.selectorWrites.map((s) => s.addr));
        edges.push({
            id, sourceMap: g.sourceMap, targetMap: g.targetMap, kind: 'static_door', sourceKind: g.kind,
            triggerIndices: g.triggerIndices, scriptEntry: matching[0]?.scriptEntry ?? 0, changeMapAt: matching[0]?.changeMapAt ?? 0,
            ...(rectSvg ? { rectSvg } : {}), tileX: g.tileX, tileY: g.tileY, enterDirection: g.enterDirection,
            selectors: g.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`),
            guards: [...new Set(matching.flatMap((m) => m.guards))],
            splitClean: g.splitClean, unknownPreOps: g.unknownPreOps,
            sourcePreamble: matching[0]?.sourcePreamble ?? [],
            departure: matching[0]?.departure ?? [],
            destinationPrep: matching[0]?.destinationPrep ?? [],
            bidirectional: false, pairedEdgeId: null, pairMethod: null, shufflePool: 'one_way',
            reason: metaInfo?.reason ?? 'exit_door',
        });
    }

    for (const rec of attachRecords) {
        const ex = rec.exit;
        const id = edges.length;
        selectorAddrsByEdge.set(id, ex.selectorWrites.map((s) => s.addr));
        edges.push({
            id, sourceMap: ex.sourceMap, targetMap: ex.targetMap, kind: 'escape_hook', sourceKind: 'attach_script',
            triggerIndices: [], scriptEntry: ex.scriptEntry, changeMapAt: ex.changeMapAt,
            tileX: ex.tileX, tileY: ex.tileY, enterDirection: ex.enterDirection,
            selectors: ex.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`), guards: ex.guards,
            splitClean: ex.splitClean, unknownPreOps: ex.unknownPreOps,
            sourcePreamble: ex.sourcePreamble,
            departure: ex.departure,
            destinationPrep: ex.destinationPrep,
            bidirectional: false, pairedEdgeId: null, pairMethod: null, shufflePool: 'special_hook',
            reason: rec.reason, hookMask: rec.hookMask,
        });
    }

    const existingIntraSigs = new Set<string>();
    for (const e of edges) {
        if (e.sourceMap === e.targetMap) {
            for (const idx of e.triggerIndices) existingIntraSigs.add(`${e.sourceMap}:${e.sourceKind}:${idx}:${e.tileX}:${e.tileY}`);
        }
    }
    const extraRouterLandings: Array<{ mapId: number; tileX: number; tileY: number }> = [];
    for (let mapId = 0; mapId < totalRooms; mapId++) {
        const rs = roomScriptsCache.get(mapId);
        const tRects = roomRects.get(mapId);
        if (!rs || !tRects) continue;
        const pseudo = collectPseudoTransitions(rom, mapId, rs, tRects, existingIntraSigs);
        for (const pe of pseudo.edges) {
            const id = edges.length;
            selectorAddrsByEdge.set(id, []);
            edges.push({
                id, sourceMap: pe.sourceMap, targetMap: pe.sourceMap, kind: 'self_loop', sourceKind: pe.kind,
                triggerIndices: [pe.triggerIndex], scriptEntry: pe.scriptEntry, changeMapAt: pe.changeMapAt,
                ...(pe.rectSvg ? { rectSvg: pe.rectSvg } : {}), tileX: pe.tileX, tileY: pe.tileY,
                enterDirection: null, selectors: [], guards: [], splitClean: true, unknownPreOps: [],
                sourcePreamble: [], departure: [], destinationPrep: [pe.prepNote ?? `pseudo_warp(${pe.tileX}, ${pe.tileY})`],
                bidirectional: false, pairedEdgeId: null, pairMethod: null, shufflePool: 'self_loop', reason: pe.reason,
            });
        }
        extraRouterLandings.push(...pseudo.extraLandings);
    }

    const pathsOf = pathCache(rom);
    annotateConditions(rom, edges, roomScriptsCache, pathsOf);
    annotateExitBlockAudits(rom, edges, globals, pathsOf);
    const doorPairs = pairDoorEdges(edges, roomRects);
    const flights = new Set(edges.filter((e) => e.changeMapAt && rom.contains(e.scriptEntry)
        && waysTo(pathsOf, e.scriptEntry, e.changeMapAt).some((w) => w.some((s) => s.ins.opcode === OP_MODE7_FLIGHT))).map((e) => e.id));
    const cutsceneDetours = findCutsceneDetourEdgeIds(edges, flights);
    const roomPairSet = new Set(edges.filter((e) => e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger').map((e) => `${e.sourceMap}->${e.targetMap}`));
    const sceneRooms = sceneOnlyRooms(edges, (id) => roomMeta.get(id)?.hasEnter ?? false, totalRooms);
    const enterReads = new Map<number, Set<string>>();
    for (const [mapId, ea] of enterAudits) enterReads.set(mapId, new Set(ea.selectorCells));
    for (const e of edges) {
        const runsFlight = flights.has(e.id);
        const both = (c: string): boolean => Boolean(enterReads.get(e.sourceMap)?.has(c) && enterReads.get(e.targetMap)?.has(c));
        const written = [
            ...(selectorAddrsByEdge.get(e.id) ?? []).map(String),
            ...(e.roomSelectorWrites ?? []).flat().map((w) => (w.bit !== undefined ? `${w.addr}:${w.bit}` : String(w.addr))),
        ];
        const sharesSplitState = e.sourceMap !== e.targetMap && written.some(both);
        e.kind = classifyConnectionKind({
            sourceMap: e.sourceMap, targetMap: e.targetMap, sourceKind: e.sourceKind, reason: e.reason,
            bidirectional: e.bidirectional, hasReverseRoom: roomPairSet.has(`${e.targetMap}->${e.sourceMap}`),
            selectorAddrs: selectorAddrsByEdge.get(e.id) ?? [], selectorStrings: e.selectors,
            pairMethod: e.pairMethod, isCutsceneDetour: cutsceneDetours.has(e.id), hookMask: e.hookMask,
            runsFlight, sharesSplitState,
        });
        e.shufflePool = shufflePoolOf(e, sceneRooms);
    }

    const entByKey = new Map<string, WorldEntrance>();
    for (const e of edges) {
        const key = `${e.targetMap}:${e.tileX}:${e.tileY}:${e.enterDirection ?? ''}:${e.selectors.slice().sort().join(',')}`;
        let ent = entByKey.get(key);
        if (!ent) {
            ent = { id: entByKey.size, mapId: e.targetMap, tileX: e.tileX, tileY: e.tileY, enterDirection: e.enterDirection, selectors: e.selectors, coordCollision: false, incomingEdgeIds: [] };
            entByKey.set(key, ent);
        }
        ent.incomingEdgeIds.push(e.id);
    }
    for (const l of extraRouterLandings) {
        const prefix = `${l.mapId}:${l.tileX}:${l.tileY}:`;
        if (![...entByKey.keys()].some((k) => k.startsWith(prefix))) {
            entByKey.set(`${prefix}:`, { id: entByKey.size, mapId: l.mapId, tileX: l.tileX, tileY: l.tileY, enterDirection: null, selectors: [], coordCollision: false, incomingEdgeIds: [] });
        }
    }
    const entrances = [...entByKey.values()];
    const coordFreq = new Map<string, number>();
    for (const ent of entrances) coordFreq.set(`${ent.mapId}:${ent.tileX}:${ent.tileY}`, (coordFreq.get(`${ent.mapId}:${ent.tileX}:${ent.tileY}`) ?? 0) + 1);
    for (const ent of entrances) if ((coordFreq.get(`${ent.mapId}:${ent.tileX}:${ent.tileY}`) ?? 0) > 1) ent.coordCollision = true;

    const nameLookup = (id: number) => mapName(id) || `room_${hex2(id)}`;
    const cutsceneChains = traceCutsceneChains(edges, nameLookup, sceneRooms);

    // A Windwalker landing pad: a flight leaves it, and its enter script picks where you land by a selector cell.
    const flightPads = new Set(edges.filter((e) => e.kind === 'windwalker_flight' && (enterAudits.get(e.sourceMap)?.selectorCells.length ?? 0) > 0).map((e) => e.sourceMap));
    const acts = actStates(rom, roomScriptsCache, (id) => actOf(nameLookup(id)));
    const rooms: WorldNode[] = [];
    for (let mapId = 0; mapId < totalRooms; mapId++) {
        const name = nameLookup(mapId);
        const { area, shortName } = areaAndShortOf(name);
        const orig = roomMeta.get(mapId) ?? { originX: 0, originY: 0, widthTiles: 0, heightTiles: 0, hasEnter: false };
        const ea = enterAudits.get(mapId);
        const outEdgeIds = edges.filter((e) => e.sourceMap === mapId).map((e) => e.id);
        const inEdgeIds = edges.filter((e) => e.targetMap === mapId).map((e) => e.id);
        const entranceIds = entrances.filter((ent) => ent.mapId === mapId).map((ent) => ent.id);
        let role: RoomRole = 'normal';
        if (!orig.hasEnter && outEdgeIds.length === 0 && inEdgeIds.length === 0) role = 'test_unused';
        else if (flightPads.has(mapId)) role = 'windwalker_hub';
        else if (MULTI_SUBROOM_HUBS.has(mapId)) role = 'multi_subroom_hub';
        else if (sceneRooms.has(mapId)) role = 'cutscene_only';
        else if (outEdgeIds.some((id) => edges[id].kind === 'boss_death_exit')) role = 'boss_arena';

        rooms.push({
            mapId, hex: hex2(mapId), name, shortName, act: actOf(name), actState: acts.get(actOf(name)) ?? {}, area, role, hasEnter: orig.hasEnter,
            originX: orig.originX, originY: orig.originY,
            widthTiles: orig.widthTiles, heightTiles: orig.heightTiles,
            selectorsRead: ea?.selectorsRead ?? [], selectorCellsRead: ea?.selectorCells ?? [], cellsRead: ea?.cellsRead ?? [], startsMusic: ea?.startsMusic ?? false,
            invariants: ea?.invariants ?? null,
            checksInAnimation: ea?.checksInAnimation ?? false, checksChangeMusic: ea?.checksChangeMusic ?? false,
            outEdgeIds, inEdgeIds, entranceIds, coupledCount: outEdgeIds.filter((id) => edges[id].bidirectional).length,
        });
    }

    const byKind = {} as Record<ConnectionKind, number>;
    const byAct = {} as Record<WorldAct, number>;
    const byShufflePool = {} as Record<ShufflePool, number>;
    for (const r of rooms) byAct[r.act] = (byAct[r.act] ?? 0) + 1;
    let cleanEdges = 0;
    let dirtyEdges = 0;
    for (const e of edges) {
        byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
        byShufflePool[e.shufflePool] = (byShufflePool[e.shufflePool] ?? 0) + 1;
        if (e.splitClean) cleanEdges++; else dirtyEdges++;
    }

    return {
        rooms, edges, entrances, doorPairs, cutsceneChains,
        stats: {
            totalRooms: rooms.length, totalEdges: edges.length, totalEntrances: entrances.length,
            coupledPairs: doorPairs.length, cutsceneChains: cutsceneChains.length,
            cleanEdges, dirtyEdges, byKind, byAct, byShufflePool,
        },
    };
}
