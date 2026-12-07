// Ownership: what the door walk measured for each transition (tools/door-randomizer/walk-doors.mts,
// classified by walk-classify.mts into door-walk.json), keyed so that any build of the graph finds it.
// Pure; the data holds observed outcomes only (no ROM bytes). Rules: docs/door-randomizer/pool-decisions.md.

import type { DoorVerdict, WalkDecision, WalkGroup } from './door-contract-types';
import type { WorldEdge, WorldGraph } from './world-graph-types';
import walkData from './door-walk.json';

/** Stored form: reasons by index into `reasons`. */
interface StoredDecision { g: WalkGroup; r: number; d?: string }
/** `fr`: free way of a trapped landing [dir, px]; `fx`: the fix test [ok, runs, musicWrong, fails, plan]. */
interface StoredVerdict { x?: StoredDecision; w?: string; n?: StoredDecision & { ok: number; of: number; mw: number; fr?: [string, number]; fx?: [number, number, number, string, string] } }
export interface DoorWalkFile {
    about: string;
    measured: string;
    rom: string;
    reasons: string[];
    /** Per key, one verdict per edge sharing that key, in edge order. */
    edges: Record<string, StoredVerdict[]>;
}

const hx = (n: number): string => n.toString(16).padStart(2, '0');

/** Real room id of a node (Dark Forest parts map back to 0x22). */
function realRoom(g: WorldGraph, mapId: number): number {
    const r = g.rooms[mapId]?.mapId === mapId ? g.rooms[mapId] : g.rooms.find((x) => x.mapId === mapId);
    return r?.realMapId ?? mapId;
}

/** Key of one transition: real rooms, trigger, the load_map site and the landing tile. */
export function doorKey(g: WorldGraph, e: WorldEdge): string {
    if (e.walkKey) return e.walkKey;
    return `${hx(realRoom(g, e.sourceMap))}:${e.sourceKind}:${e.triggerIndices.join(',')}>${hx(realRoom(g, e.targetMap))}@${e.changeMapAt.toString(16)}:${e.tileX},${e.tileY}`;
}

/**
 * Key → edges in id order, so edges that share a key keep their ordinal. The ordinal counts per node pair:
 * a pseudo room's copies of one edge (the castle's two sides) share the key and the raw edge's ordinal.
 */
export function doorKeys(g: WorldGraph): Map<number, { key: string; ordinal: number }> {
    const seen = new Map<string, number>();
    const out = new Map<number, { key: string; ordinal: number }>();
    for (const e of g.edges) {
        const key = doorKey(g, e);
        const slot = `${key}|${e.sourceMap}>${e.targetMap}`;
        const ordinal = seen.get(slot) ?? 0;
        seen.set(slot, ordinal + 1);
        out.set(e.id, { key, ordinal });
    }
    return out;
}

function unpack(file: DoorWalkFile, s: StoredVerdict): DoorVerdict {
    const dec = (x: StoredDecision): WalkDecision => ({ group: x.g, reason: file.reasons[x.r] ?? '', detail: x.d ?? '' });
    return {
        exit: s.x ? dec(s.x) : null,
        walk: s.w ?? '',
        entrance: s.n ? {
            ...dec(s.n), ok: s.n.ok, runs: s.n.of, musicWrong: s.n.mw,
            free: s.n.fr ? { dir: s.n.fr[0], px: s.n.fr[1] } : null,
            fixed: s.n.fx ? { ok: s.n.fx[0], runs: s.n.fx[1], musicWrong: s.n.fx[2], fails: s.n.fx[3], plan: s.n.fx[4] ?? '' } : null,
        } : null,
    };
}

/** The measured verdict of every edge of `g` that the walk saw (US ROM only). */
export function doorVerdicts(g: WorldGraph, file: DoorWalkFile = walkData as unknown as DoorWalkFile): Map<number, DoorVerdict> {
    const out = new Map<number, DoorVerdict>();
    for (const [id, { key, ordinal }] of doorKeys(g)) {
        const list = file.edges[key];
        const s = list?.[Math.min(ordinal, list.length - 1)];
        if (s) out.set(id, unpack(file, s));
    }
    return out;
}

/** Pack verdicts for door-walk.json (walk-classify.mts). */
export function packDoorWalk(g: WorldGraph, about: { about: string; measured: string; rom: string }, verdicts: Map<number, DoorVerdict>): DoorWalkFile {
    const reasons: string[] = [];
    const ri = (r: string) => { let i = reasons.indexOf(r); if (i < 0) { i = reasons.length; reasons.push(r); } return i; };
    const pack = (x: WalkDecision): StoredDecision => ({ g: x.group, r: ri(x.reason), ...(x.detail ? { d: x.detail } : {}) });
    const edges: Record<string, StoredVerdict[]> = {};
    for (const [id, { key }] of doorKeys(g)) {
        const v = verdicts.get(id);
        const s: StoredVerdict = {};
        if (v?.exit) s.x = pack(v.exit);
        if (v?.walk) s.w = v.walk;
        if (v?.entrance) {
            const { free, fixed } = v.entrance;
            s.n = {
                ...pack(v.entrance), ok: v.entrance.ok, of: v.entrance.runs, mw: v.entrance.musicWrong,
                ...(free ? { fr: [free.dir, free.px] as [string, number] } : {}),
                ...(fixed ? { fx: [fixed.ok, fixed.runs, fixed.musicWrong, fixed.fails, fixed.plan] as [number, number, number, string, string] } : {}),
            };
        }
        (edges[key] ??= []).push(s);
    }
    return { ...about, reasons, edges };
}
