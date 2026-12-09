// Ownership: deterministic Act-zoned, Area-grouped layout and SVG Bezier edge paths for WorldGraph.
// Pure DOM-free geometry module bundled with world-tab.dom.ts.

import type { ConnectionKind, WorldAct, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { RANDOMISABLE_POOLS } from '../../script-model/world-graph-types';

export interface NodeBox {
    x: number;
    y: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
}

export interface ActZone {
    act: WorldAct;
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface GraphLayout {
    width: number;
    height: number;
    zones: ActZone[];
    pos: Record<number, NodeBox>;
}

const ACT_ORDER: WorldAct[] = ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia', 'Other'];
const NODE_W = 156;
const NODE_H = 40;
const GAP_X = 52;
const GAP_Y = 36;
const ZONE_PAD_X = 24;
const ZONE_PAD_TOP = 42;
const ZONE_PAD_BOT = 24;
const ZONE_GAP_X = 84;
const OUTER_PAD = 28;

export type EdgeCategory = 'doors' | 'cutscenes' | 'special' | 'loops';

export interface EdgeCategoryMeta {
    id: EdgeCategory;
    label: string;
    color: string;
    kinds: readonly ConnectionKind[];
}

export const EDGE_CATEGORIES: readonly EdgeCategoryMeta[] = [
    { id: 'doors', label: 'Doors', color: '#3fb950', kinds: ['static_door', 'conditional_door', 'interactive_door', 'cutscene_door', 'selector_portal', 'one_way_drop', 'boss_death_exit'] },
    { id: 'cutscenes', label: 'Cutscenes', color: '#f472b6', kinds: ['cutscene_chain'] },
    { id: 'special', label: 'Warps & Hooks', color: '#38bdf8', kinds: ['windwalker_flight', 'escape_hook', 'character_switch'] },
    { id: 'loops', label: 'Intra-Room', color: '#e879f9', kinds: ['self_loop'] },
];

const KIND_CATEGORY: Record<ConnectionKind, EdgeCategory> = {
    static_door: 'doors',
    conditional_door: 'doors',
    interactive_door: 'doors',
    selector_portal: 'doors',
    cutscene_door: 'doors',
    cutscene_chain: 'cutscenes',
    boss_death_exit: 'doors',
    windwalker_flight: 'special',
    one_way_drop: 'doors',
    escape_hook: 'special',
    character_switch: 'special',
    self_loop: 'loops',
};

export const categoryOfKind = (kind: ConnectionKind): EdgeCategory => KIND_CATEGORY[kind];

export const KIND_META: Record<ConnectionKind, { label: string; color: string; dash?: string; desc: string }> = {
    static_door: { label: 'Static Door (1:1)', color: '#3fb950', desc: 'Permanent bidirectional step-on door between 2 rooms' },
    conditional_door: { label: 'Conditional Door', color: '#2dd4bf', desc: 'Story/flag/selector-gated step-on door' },
    interactive_door: { label: 'Interactive (B-trig)', color: '#60a5fa', desc: 'B-button doorway, hatch, transporter, or ladder' },
    selector_portal: { label: 'Selector Portal', color: '#a78bfa', desc: 'Multi-subroom portal staged via WRAM selector ($234B/$24C3/$24FD/...)' },
    cutscene_door: { label: 'Cutscene Door', color: '#f59e0b', desc: 'Playable doorway with a cutscene/animation preamble (shown under Doors)' },
    cutscene_chain: { label: 'Cutscene Chain', color: '#f472b6', dash: '6 4', desc: 'Enter-script auto-redirect (string of cutscene rooms)' },
    windwalker_flight: { label: 'Windwalker', color: '#38bdf8', dash: '8 4', desc: 'Mode 7 Windwalker flight destination' },
    one_way_drop: { label: 'One-Way Door', color: '#38bdf8', dash: '6 3', desc: 'Playable one-way exit/drop with no reverse doorway (shown under Doors)' },
    boss_death_exit: { label: 'Boss Death Exit', color: '#fb7185', dash: '3 3', desc: '0x3F attach_script (hook 0x0200/0x0300) boss defeat warp (shown under Doors)' },
    escape_hook: { label: 'Escape / Wings', color: '#94a3b8', dash: '2 4', desc: '0x3F attach_script Escape/Wings exit to dungeon entrance' },
    character_switch: { label: 'Select Switch', color: '#facc15', dash: '4 3', desc: 'Pyramid Boy/Dog Select-button room swap' },
    self_loop: { label: 'Intra-Room / Pseudo', color: '#e879f9', dash: '5 3', desc: 'Same-room doorway, chamber warp, or pseudo-transition (0x22/0x20/0x1B+0x43/0x42)' },
};

function orderActRooms(actRooms: readonly WorldNode[], edges: readonly WorldEdge[]): WorldNode[] {
    const byArea = new Map<string, WorldNode[]>();
    for (const r of actRooms) {
        const list = byArea.get(r.area) ?? [];
        list.push(r);
        byArea.set(r.area, list);
    }
    const degree = (r: WorldNode) => r.outEdgeIds.length + r.inEdgeIds.length;
    const areaScore = (list: WorldNode[]) => {
        const maxDeg = Math.max(...list.map(degree));
        const minId = Math.min(...list.map((r) => r.mapId));
        return -maxDeg * 1000 + minId;
    };
    const areas = [...byArea.entries()].sort((a, b) => areaScore(a[1]) - areaScore(b[1]));
    const ordered: WorldNode[] = [];
    const adj = new Map<number, number[]>();
    for (const e of edges) {
        if (e.sourceMap === e.targetMap) continue;
        (adj.get(e.sourceMap) ?? (() => { const l: number[] = []; adj.set(e.sourceMap, l); return l; })()).push(e.targetMap);
        (adj.get(e.targetMap) ?? (() => { const l: number[] = []; adj.set(e.targetMap, l); return l; })()).push(e.sourceMap);
    }
    for (const [, list] of areas) {
        const areaSet = new Set(list.map((r) => r.mapId));
        const sorted = [...list].sort((a, b) => degree(b) - degree(a) || a.mapId - b.mapId);
        const seen = new Set<number>();
        for (const seed of sorted) {
            if (seen.has(seed.mapId)) continue;
            const q = [seed];
            seen.add(seed.mapId);
            while (q.length) {
                const cur = q.shift()!;
                ordered.push(cur);
                for (const nid of adj.get(cur.mapId) ?? []) {
                    if (!areaSet.has(nid) || seen.has(nid)) continue;
                    const node = list.find((r) => r.mapId === nid);
                    if (node) { seen.add(nid); q.push(node); }
                }
            }
        }
    }
    return ordered;
}

/** Lay out all rooms into Act columns and compute bounding coordinates. */
export function layoutWorldGraph(graph: WorldGraph): GraphLayout {
    const byAct = new Map<WorldAct, WorldNode[]>();
    for (const r of graph.rooms) {
        const list = byAct.get(r.act) ?? [];
        list.push(r);
        byAct.set(r.act, list);
    }

    const pos: Record<number, NodeBox> = {};
    const zones: ActZone[] = [];
    let curX = OUTER_PAD;
    let maxH = 420;

    for (const act of ACT_ORDER) {
        const list = byAct.get(act);
        if (!list || list.length === 0) continue;
        const ordered = orderActRooms(list, graph.edges);
        const cols = list.length <= 8 ? 1 : list.length <= 20 ? 2 : 3;
        const rows = Math.ceil(ordered.length / cols);
        const zoneW = ZONE_PAD_X * 2 + cols * NODE_W + (cols - 1) * GAP_X;
        const zoneH = ZONE_PAD_TOP + ZONE_PAD_BOT + rows * NODE_H + Math.max(0, rows - 1) * GAP_Y;
        zones.push({ act, x: curX, y: OUTER_PAD, w: zoneW, h: zoneH });

        ordered.forEach((node, idx) => {
            const c = idx % cols;
            const r = Math.floor(idx / cols);
            const x = curX + ZONE_PAD_X + c * (NODE_W + GAP_X);
            const y = OUTER_PAD + ZONE_PAD_TOP + r * (NODE_H + GAP_Y);
            pos[node.mapId] = { x, y, w: NODE_W, h: NODE_H, cx: x + NODE_W / 2, cy: y + NODE_H / 2 };
        });

        curX += zoneW + ZONE_GAP_X;
        if (OUTER_PAD + zoneH + OUTER_PAD > maxH) maxH = OUTER_PAD + zoneH + OUTER_PAD;
    }

    return { width: Math.max(800, curX - ZONE_GAP_X + OUTER_PAD), height: maxH, zones, pos };
}

export interface EdgePathInfo {
    d: string;
    mx: number;
    my: number;
}

/** Compute SVG path `d` plus Bezier curve midpoint `(mx, my)` for badges/step numbers. */
export function edgePathInfo(
    e: Pick<WorldEdge, 'sourceMap' | 'targetMap'>,
    a: NodeBox,
    b: NodeBox,
    slotIndex: number,
    slotCount: number,
): EdgePathInfo {
    if (e.sourceMap === e.targetMap) {
        const x0 = a.x + a.w - 14;
        const y0 = a.y + 4;
        return {
            d: `M${x0},${y0} C${x0 + 36},${y0 - 34} ${x0 + 44},${y0 + 28} ${a.x + a.w},${a.cy + 4}`,
            mx: Math.round(a.x + a.w + 20),
            my: Math.round(y0 - 6),
        };
    }
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const step = slotCount <= 1 ? 0 : Math.min(18, 120 / Math.max(1, slotCount - 1));
    const spread = slotCount <= 1 ? (e.sourceMap < e.targetMap ? 12 : -12) : (slotIndex - (slotCount - 1) / 2) * step;
    const crossBoost = Math.abs(dx) > 360 ? Math.min(80, Math.abs(dx) * 0.08) * (e.sourceMap < e.targetMap ? -1 : 1) : 0;
    const curve = spread + crossBoost;
    const cx = (a.cx + b.cx) / 2 + nx * curve;
    const cy = (a.cy + b.cy) / 2 + ny * curve;

    // Trim endpoints to node box edges along direction toward control point.
    const trim = (box: NodeBox, tx: number, ty: number) => {
        const vx = tx - box.cx;
        const vy = ty - box.cy;
        const sx = vx === 0 ? 1e9 : (box.w / 2 + 2) / Math.abs(vx);
        const sy = vy === 0 ? 1e9 : (box.h / 2 + 2) / Math.abs(vy);
        const t = Math.min(1, Math.min(sx, sy));
        return [Math.round(box.cx + vx * t), Math.round(box.cy + vy * t)];
    };
    const [x1, y1] = trim(a, cx, cy);
    const [x2, y2] = trim(b, cx, cy);
    return {
        d: `M${x1},${y1} Q${Math.round(cx)},${Math.round(cy)} ${x2},${y2}`,
        mx: Math.round(0.25 * x1 + 0.5 * cx + 0.25 * x2),
        my: Math.round(0.25 * y1 + 0.5 * cy + 0.25 * y2),
    };
}

/** Backwards-compatible wrapper returning only the SVG path string. */
export function edgePathD(
    e: Pick<WorldEdge, 'sourceMap' | 'targetMap'>,
    a: NodeBox,
    b: NodeBox,
    slotIndex: number,
    slotCount: number,
): string {
    return edgePathInfo(e, a, b, slotIndex, slotCount).d;
}

export interface BundledEdge {
    primary: WorldEdge;
    kind: ConnectionKind;
    category: EdgeCategory;
    sourceMap: number;
    targetMap: number;
    bidirectional: boolean;
    edgeIds: number[];
    count: number;
}

const KIND_PRIORITY: Partial<Record<ConnectionKind, number>> = {
    static_door: 1,
    conditional_door: 2,
    interactive_door: 3,
    selector_portal: 4,
    cutscene_chain: 5,
    cutscene_door: 6,
};

/** Collapse parallel edges between the same unordered room pair & category into a single clean arrow. */
export function bundleVisibleEdges(edges: readonly WorldEdge[]): BundledEdge[] {
    const groups = new Map<string, WorldEdge[]>();
    for (const e of edges) {
        const cat = categoryOfKind(e.kind);
        const a = e.sourceMap;
        const b = e.targetMap;
        const key = a === b ? `loop-${a}` : (a < b ? `${a}-${b}-${cat}` : `${b}-${a}-${cat}`);
        const list = groups.get(key);
        if (list) list.push(e); else groups.set(key, [e]);
    }
    const out: BundledEdge[] = [];
    for (const list of groups.values()) {
        let primary = list[0];
        let bestPri = KIND_PRIORITY[primary.kind] ?? 99;
        let hasFwd = false;
        let hasRev = false;
        const s0 = primary.sourceMap;
        for (const e of list) {
            if (e.sourceMap === s0) hasFwd = true; else hasRev = true;
            const pri = KIND_PRIORITY[e.kind] ?? 99;
            if (pri < bestPri) { bestPri = pri; primary = e; }
        }
        out.push({
            primary,
            kind: primary.kind,
            category: categoryOfKind(primary.kind),
            sourceMap: primary.sourceMap,
            targetMap: primary.targetMap,
            bidirectional: hasFwd && hasRev && primary.sourceMap !== primary.targetMap,
            edgeIds: list.map((e) => e.id),
            count: list.length,
        });
    }
    return out;
}

/** Compute bounding box around a room and up to 5 connected neighbors for focus fitting. */
export function roomFocusBox(
    lay: Pick<GraphLayout, 'pos'>,
    graph: WorldGraph,
    mapId: number,
    enabledKinds: ReadonlySet<ConnectionKind>,
): { x: number; y: number; w: number; h: number } | null {
    const box = lay.pos[mapId];
    if (!box) return null;
    const boxes = [box];
    const r = graph.rooms[mapId]?.mapId === mapId ? graph.rooms[mapId] : graph.rooms.find((x) => x.mapId === mapId);
    if (r) {
        for (const eid of [...r.outEdgeIds, ...r.inEdgeIds]) {
            const e = graph.edges[eid];
            if (!e || !enabledKinds.has(e.kind)) continue;
            const peer = e.sourceMap === mapId ? lay.pos[e.targetMap] : lay.pos[e.sourceMap];
            if (peer && boxes.length < 6) boxes.push(peer);
        }
    }
    const minX = Math.min(...boxes.map((b) => b.x)) - 60;
    const minY = Math.min(...boxes.map((b) => b.y)) - 60;
    const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 60;
    const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 60;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export type WorldPreset = 'doors' | 'cutscenes' | 'rando' | 'all' | '';
export const ALL_KINDS = Object.keys(KIND_META) as ConnectionKind[];
export const PRESET_KINDS: Record<Exclude<WorldPreset, ''>, ReadonlySet<ConnectionKind>> = {
    doors: new Set<ConnectionKind>([...EDGE_CATEGORIES[0].kinds, 'self_loop']),
    cutscenes: new Set<ConnectionKind>(EDGE_CATEGORIES[1].kinds),
    rando: new Set<ConnectionKind>(EDGE_CATEGORIES[0].kinds),
    all: new Set<ConnectionKind>(ALL_KINDS),
};

export { RANDOMISABLE_POOLS } from '../../script-model/world-graph-types';

type RandoEdge = Pick<WorldEdge, 'shufflePool' | 'randoExclusions'>;

/** Doors the randomizer keeps vanilla by choice (script-model/door-exclusions.ts); on by default, as in the CLI. */
export const randoExclusions = { dogOnly: true, bossRooms: true };

/** The exclusion the Door Rando toggles turn on for this edge, or null. */
export function randoExclusionOf(e: RandoEdge): { kind: string; reason: string } | null {
    return e.randoExclusions?.find((x) => (x.kind === 'dog_only' ? randoExclusions.dogOnly : randoExclusions.bossRooms)) ?? null;
}

/** Whether an edge belongs to a doorway pool eligible for door randomization and is not excluded by choice. */
export function isRandomisableDoor(e: RandoEdge): boolean {
    return RANDOMISABLE_POOLS.has(e.shufflePool) && !randoExclusionOf(e);
}

/** Audit color/stroke for judging door randomizer detection (1:1 Optimal vs Review vs One-way). */
export function randoAuditStyle(e: Pick<WorldEdge, 'bidirectional' | 'splitClean' | 'shufflePool' | 'randoExclusions'>): { color: string; dash?: string; label: string } {
    const choice = randoExclusionOf(e);
    if (choice) return { color: '#94a3b8', dash: '3 3', label: `Kept vanilla: ${choice.reason}` };
    if (!isRandomisableDoor(e)) return { color: '#94a3b8', dash: '3 3', label: `Excluded (${e.shufflePool})` };
    if (e.bidirectional) {
        return e.splitClean
            ? { color: '#3fb950', label: '1:1 Optimal' }
            : { color: '#f59e0b', label: '1:1 Needs review' };
    }
    return { color: '#38bdf8', dash: '6 3', label: 'One-way / Unpaired' };
}

export function matchWorldPreset(enabled: ReadonlySet<ConnectionKind>): WorldPreset {
    for (const [k, s] of Object.entries(PRESET_KINDS)) {
        if (enabled.size === s.size && [...enabled].every((x) => s.has(x))) return k as WorldPreset;
    }
    return '';
}

export function worldRoomMatches(r: WorldNode, actFilter: string, query: string): boolean {
    if (actFilter && r.act !== actFilter) return false;
    if (!query) return true;
    return `${r.hex} ${r.name} ${r.area} ${r.role}`.toLowerCase().includes(query.toLowerCase());
}

export function worldEdgeVisible(
    e: WorldEdge,
    enabledKinds: ReadonlySet<ConnectionKind>,
    preset: WorldPreset,
    visibleRooms: ReadonlySet<number>,
    randomisableOnly = false,
): boolean {
    if (!enabledKinds.has(e.kind)) return false;
    if ((randomisableOnly || preset === 'rando') && !isRandomisableDoor(e)) return false;
    return visibleRooms.has(e.sourceMap) || visibleRooms.has(e.targetMap);
}
