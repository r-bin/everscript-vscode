// Ownership: what the World tab shows of one door randomizer run — the graph as the seed wires it
// (every shuffled exit pointed at the arrival it now runs) and one connection per extracted exit with
// the workarounds the run added and whether the door walk proves it (docs/door-randomizer/world-tab-seeds.md).
// Pure: reads a `DoorRandoResult` and the walk's verdicts, writes nothing.

import { arrivalHygieneOps, doorVerdicts, hasFix, musicContinueOps, pseudoRoomPlaceOps, worldRoom, type DoorFix, type DoorVerdict, type WorldEdge, type WorldGraph } from '../script-model';
import { isUsRom } from './extract';
import type { DoorRandoResult, ExtractedExit } from './types';
import type { ConnectionProof, SeedConnection, SeedMode, SeedView } from './seed-types';

const RANK: Record<ConnectionProof, number> = { failed: 4, untested: 3, unmeasured: 2, proven: 1, vanilla: 0 };

/**
 * Whether the walk proves exit → arrival. The walk drives every exit once and every arrival after each
 * departure class (door-walk.md), so a connection is proven by its exit's verdict and its arrival's.
 * A fix counts only for the plan the fix test ran (as in doorCompat).
 */
export function proveConnection(exit: DoorVerdict | null, arrival: DoorVerdict | null, fix: DoorFix | null): { proof: ConnectionProof; why: string[] } {
    const parts: Array<{ proof: ConnectionProof; why: string }> = [];
    const ex = exit?.exit;
    if (!ex || ex.group === 'unverified') parts.push({ proof: 'unmeasured', why: ex ? `exit not walked: ${ex.reason}` : 'exit not walked' });
    else if (ex.group === 'keep') parts.push({ proof: 'proven', why: 'exit walked: it fires and leaves' });
    else parts.push({ proof: 'failed', why: `exit: ${ex.reason}` });
    const ent = arrival?.entrance ?? null;
    if (fix && hasFix(fix)) {
        const plan = fix.notes.join('; ');
        const test = ent?.fixed && ent.fixed.plan === plan ? ent.fixed : null;
        if (!test) parts.push({ proof: 'untested', why: `workarounds not walked as they are: ${plan}` });
        else if (test.ok < test.runs) parts.push({ proof: 'failed', why: `walked with its workarounds: control after ${test.ok} of ${test.runs} departure classes${test.fails ? ` (${test.fails})` : ''}` });
        else parts.push({ proof: 'proven', why: `walked with its workarounds after all ${test.runs} departure classes${test.musicWrong ? ` (another song after ${test.musicWrong})` : ''}` });
    } else if (!ent) parts.push({ proof: 'unmeasured', why: 'arrival not walked' });
    else if (ent.group === 'keep' || /walk-in direction \(fixed/.test(ent.reason)) parts.push({ proof: 'proven', why: `arrival walked after all ${ent.runs} departure classes` });
    else parts.push({ proof: 'failed', why: `arrival: ${ent.reason}` });
    const worst = parts.reduce((a, b) => (RANK[b.proof] > RANK[a.proof] ? b : a)).proof;
    return { proof: worst, why: parts.map((p) => p.why) };
}

const zero = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/** The seed as the World tab draws it. `res` must come from runDoorRandomizer on the same ROM. */
export function seedView(res: DoorRandoResult): SeedView {
    const verdicts: Map<number, DoorVerdict> = isUsRom(res.base) ? doorVerdicts(res.graph) : new Map();
    const graph = JSON.parse(JSON.stringify(res.graph)) as SeedView['graph'];
    const byId = new Map<number, ExtractedExit>(res.extracted.map((e) => [e.edgeId, e]));
    const alloc = new Map(res.allocations.map((a) => [a.arrivalEdgeId, a]));
    const exclusion = new Map(res.excluded.map((x) => [x.edgeId, x.reason]));
    const returns = new Map<number, number>();
    for (const p of res.wiring?.coupledPairs ?? []) { returns.set(p.doorA, p.doorB); returns.set(p.doorB, p.doorA); }
    const oneWay = new Set((res.wiring?.oneWayLinks ?? []).map((l) => l.exitEdgeId));
    const connections: SeedConnection[] = [];

    for (const ex of res.extracted) {
        const arrivalId = res.wiring?.exitToArrivalEdge.get(ex.edgeId) ?? ex.edgeId;
        const arr = byId.get(arrivalId)!;
        const a = alloc.get(arrivalId);
        const fix = res.fixes.get(arrivalId) ?? null;
        const landing = fix?.landing ?? null;
        const target = worldRoom(res.graph, arr.targetMap);
        const music = res.music?.get(arrivalId) ?? 'restart';
        const hygiene = res.chaos && res.crossActFix
            ? [...arrivalHygieneOps(target, arr.existingWrites, landing?.enterDirection ?? arr.enterDirection, music), ...(music === 'continue' ? musicContinueOps(target) : [])].map((o) => o.text)
            : [];
        // The place of a pseudo room (the castle side, the fire pit): chaos writes its selector.
        if (res.chaos) hygiene.push(...pseudoRoomPlaceOps(arr.targetMap).map((o) => o.text));
        const lead = res.detours?.get(ex.edgeId) ?? null;
        const kept = lead !== null ? null : res.lockedWhy.get(ex.edgeId) ?? exclusion.get(ex.edgeId) ?? null;
        const partnerKept = arrivalId === ex.edgeId && res.chaos && !kept;
        const mode: SeedMode = !res.chaos ? 'vanilla' : lead !== null ? 'follower' : exclusion.has(ex.edgeId) ? 'excluded' : kept || partnerKept ? 'vanilla' : returns.has(ex.edgeId) ? 'two_way' : oneWay.has(ex.edgeId) ? 'one_way' : 'vanilla';
        const shuffled = mode === 'two_way' || mode === 'one_way' || mode === 'follower';
        const proved = shuffled ? proveConnection(verdicts.get(ex.edgeId) ?? null, verdicts.get(arrivalId) ?? null, fix) : null;
        const detour = lead !== null ? [`the room is a detour on #${lead}'s door (${exclusion.get(ex.edgeId) ?? 'kept'}): its way out follows #${lead}`] : [];
        const why = [...detour, ...(proved?.why ?? [kept ?? (partnerKept ? `kept vanilla with its partner #${ex.pairedEdgeId} (its way back would be taken)` : 'vanilla extraction: every door leads where it did')])];
        const conn: SeedConnection = {
            exitEdgeId: ex.edgeId, arrivalEdgeId: arrivalId, mode, returnEdgeId: returns.get(ex.edgeId) ?? null, fromMap: ex.sourceMap,
            vanillaTo: { map: ex.targetMap, tileX: ex.tileX, tileY: ex.tileY },
            to: { map: arr.targetMap, tileX: a?.tileX ?? arr.tileX, tileY: a?.tileY ?? arr.tileY },
            hygiene, fix: fix?.notes ?? [], fixOps: fix?.ops.map((o) => o.text) ?? [],
            proof: proved?.proof ?? 'vanilla', why,
        };
        connections.push(conn);
        for (const id of [ex.edgeId, ...ex.followers]) {
            const c = id === ex.edgeId ? conn : { ...conn, exitEdgeId: id, mode: shuffled ? 'follower' as const : conn.mode, why: [`another trigger of #${ex.edgeId}'s load_map: goes where it goes`, ...conn.why] };
            if (id !== ex.edgeId) connections.push(c);
            rewire(graph, id, c, arr, res.graph.edges[arrivalId]);
        }
    }

    const proofs = zero<ConnectionProof>(['proven', 'untested', 'failed', 'unmeasured', 'vanilla']);
    const modes = zero<SeedMode>(['two_way', 'one_way', 'follower', 'vanilla', 'excluded']);
    for (const c of connections) { proofs[c.proof]++; modes[c.mode]++; }
    return {
        seed: res.seed, chaos: res.chaos, graph, connections, proofs, modes,
        extracted: res.extracted.length, skipped: res.skipped.filter((s) => s.reason !== 'duplicate_branch_load_map').length,
        fixed: res.fixes.size, measured: verdicts.size > 0, checksumValid: res.checksum.valid, extensionBytes: res.extensionBytesUsed,
    };
}

/** Point one edge of the copied graph where the seed sends it, and keep the rooms' edge lists true. */
function rewire(graph: SeedView['graph'], edgeId: number, c: SeedConnection, arr: ExtractedExit, arrEdge: WorldEdge | undefined): void {
    const e = graph.edges[edgeId];
    if (!e) return;
    e.rando = c;
    if (c.mode === 'vanilla' || c.mode === 'excluded') return;
    const oldRoom = worldRoom(graph, e.targetMap), newRoom = worldRoom(graph, c.to.map);
    if (oldRoom) oldRoom.inEdgeIds = oldRoom.inEdgeIds.filter((id) => id !== edgeId);
    if (newRoom && !newRoom.inEdgeIds.includes(edgeId)) newRoom.inEdgeIds.push(edgeId);
    for (const ent of graph.entrances) {
        const at = ent.mapId === c.to.map && ent.tileX === c.to.tileX && ent.tileY === c.to.tileY;
        ent.incomingEdgeIds = ent.incomingEdgeIds.filter((id) => id !== edgeId);
        if (at) ent.incomingEdgeIds.push(edgeId);
    }
    e.targetMap = c.to.map;
    e.tileX = c.to.tileX;
    e.tileY = c.to.tileY;
    e.enterDirection = arr.enterDirection;
    e.pairedEdgeId = c.returnEdgeId;
    e.bidirectional = c.returnEdgeId !== null;
    // The next-room selectors are moved prep: they run with the arrival (HUT_HOUSE_TO_ENTER goes with the hut).
    if (arrEdge?.roomSelectors?.length) e.roomSelectors = arrEdge.roomSelectors; else delete e.roomSelectors;
    if (arrEdge?.roomSelectorWrites?.length) e.roomSelectorWrites = arrEdge.roomSelectorWrites; else delete e.roomSelectorWrites;
}
