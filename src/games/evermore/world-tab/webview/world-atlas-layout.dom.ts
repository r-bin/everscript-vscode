// Ownership: ROM-header-sized, trigger-aware Map Atlas layout and viewport culling for WorldGraph.
// Pure DOM-free geometry module bundled with world-tab.dom.ts.

import type { SvgRect, WorldAct, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import type { ActZone, NodeBox } from './world-layout.dom';

export const ATLAS_TILE_UNITS = 8;
export const ATLAS_UNIT_8PX = 4;
export const ATLAS_HEADER_H = 22;
const ATLAS_GAP = 64;
const ATLAS_MIN_GAP = 36;
const ZONE_PAD = 36;
const ZONE_HEADER_H = 44;
const ZONE_GAP_X = 110;
const OUTER_PAD = 36;
const ACT_ORDER: WorldAct[] = ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia', 'Other'];

export const ACT_STYLE: Record<WorldAct, { stroke: string; fill: string; header: string; text: string }> = {
    Podunk: { stroke: '#38bdf8', fill: 'rgba(56,189,248,0.06)', header: 'rgba(56,189,248,0.18)', text: '#7dd3fc' },
    Prehistoria: { stroke: '#4ade80', fill: 'rgba(74,222,128,0.06)', header: 'rgba(74,222,128,0.18)', text: '#86efac' },
    Antiqua: { stroke: '#f59e0b', fill: 'rgba(245,158,11,0.06)', header: 'rgba(245,158,11,0.18)', text: '#fcd34d' },
    Gothica: { stroke: '#c084fc', fill: 'rgba(192,132,252,0.06)', header: 'rgba(192,132,252,0.18)', text: '#d8b4fe' },
    Omnitopia: { stroke: '#22d3ee', fill: 'rgba(34,211,238,0.06)', header: 'rgba(34,211,238,0.18)', text: '#67e8f9' },
    Other: { stroke: '#94a3b8', fill: 'rgba(148,163,184,0.06)', header: 'rgba(148,163,184,0.18)', text: '#cbd5e1' },
};

export interface AtlasNodeBox extends NodeBox {
    imgY: number;
    imgW: number;
    imgH: number;
    widthTiles: number;
    heightTiles: number;
    act: WorldAct;
}

export interface AtlasZone extends ActZone {
    count: number;
}

export interface AtlasLayout {
    width: number;
    height: number;
    zones: AtlasZone[];
    pos: Record<number, AtlasNodeBox>;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function makeBox(r: WorldNode, x: number, y: number): AtlasNodeBox {
    const wt = r.widthTiles && r.widthTiles > 0 ? r.widthTiles : 16;
    const ht = r.heightTiles && r.heightTiles > 0 ? r.heightTiles : 12;
    const imgW = wt * ATLAS_TILE_UNITS;
    const imgH = ht * ATLAS_TILE_UNITS;
    const h = ATLAS_HEADER_H + imgH;
    return { x, y, w: imgW, h, cx: x + imgW / 2, cy: y + h / 2, imgY: y + ATLAS_HEADER_H, imgW, imgH, widthTiles: wt, heightTiles: ht, act: r.act };
}

function overlapsAny(x: number, y: number, w: number, h: number, placed: readonly AtlasNodeBox[]): boolean {
    for (const b of placed) {
        if (x < b.x + b.w + ATLAS_MIN_GAP && x + w + ATLAS_MIN_GAP > b.x && y < b.y + b.h + ATLAS_MIN_GAP && y + h + ATLAS_MIN_GAP > b.y) {
            return true;
        }
    }
    return false;
}

function preferredSide(uBox: AtlasNodeBox, edge: WorldEdge | undefined, uIsSource: boolean): 'east' | 'west' | 'south' | 'north' {
    let nx = 0.5;
    let ny = 0.5;
    if (edge) {
        if (uIsSource && edge.rectSvg) {
            nx = clamp(((edge.rectSvg.x1 + edge.rectSvg.x2) / 2) / Math.max(1, uBox.widthTiles * 2), 0, 1);
            ny = clamp(((edge.rectSvg.y1 + edge.rectSvg.y2) / 2) / Math.max(1, uBox.heightTiles * 2), 0, 1);
        } else if (!uIsSource) {
            nx = clamp(edge.tileX / Math.max(1, uBox.widthTiles * 2), 0, 1);
            ny = clamp(edge.tileY / Math.max(1, uBox.heightTiles * 2), 0, 1);
        }
    }
    const dLeft = nx;
    const dRight = 1 - nx;
    const dTop = ny;
    const dBot = 1 - ny;
    const m = Math.min(dLeft, dRight, dTop, dBot);
    if (m === dRight) return 'east';
    if (m === dLeft) return 'west';
    if (m === dBot) return 'south';
    return 'north';
}

function anchorPoint(box: AtlasNodeBox, edge: WorldEdge | undefined, isSource: boolean): { x: number; y: number } {
    if (edge && isSource && edge.rectSvg) return triggerRectInAtlas(box, edge.rectSvg);
    if (edge && !isSource) return entrancePointInAtlas(box, edge.tileX, edge.tileY);
    return { x: box.cx, y: box.imgY + box.imgH / 2 };
}

function placeNeighbor(uBox: AtlasNodeBox, vNode: WorldNode, edge: WorldEdge | undefined, uIsSource: boolean, placed: readonly AtlasNodeBox[]): AtlasNodeBox {
    const vBase = makeBox(vNode, 0, 0);
    const side = preferredSide(uBox, edge, uIsSource);
    const uPt = anchorPoint(uBox, edge, uIsSource);
    const vPt = anchorPoint(vBase, edge, !uIsSource);
    let idealX = uBox.x;
    let idealY = uBox.y;
    if (side === 'east') {
        idealX = uBox.x + uBox.w + ATLAS_GAP;
        idealY = Math.round(uPt.y - vPt.y);
    } else if (side === 'west') {
        idealX = uBox.x - vBase.w - ATLAS_GAP;
        idealY = Math.round(uPt.y - vPt.y);
    } else if (side === 'south') {
        idealX = Math.round(uPt.x - vPt.x);
        idealY = uBox.y + uBox.h + ATLAS_GAP;
    } else {
        idealX = Math.round(uPt.x - vPt.x);
        idealY = uBox.y - vBase.h - ATLAS_GAP;
    }
    if (!overlapsAny(idealX, idealY, vBase.w, vBase.h, placed)) return makeBox(vNode, idealX, idealY);

    const step = 48;
    const dirVec = side === 'east' ? [1, 0] : side === 'west' ? [-1, 0] : side === 'south' ? [0, 1] : [0, -1];
    const perpVec = dirVec[0] !== 0 ? [0, 1] : [1, 0];
    for (let ring = 1; ring <= 24; ring++) {
        for (let k = -ring; k <= ring; k++) {
            const cx = idealX + dirVec[0] * ring * step + perpVec[0] * k * step;
            const cy = idealY + dirVec[1] * ring * step + perpVec[1] * k * step;
            if (!overlapsAny(cx, cy, vBase.w, vBase.h, placed)) return makeBox(vNode, cx, cy);
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            const cx = idealX + dx * ring * step;
            const cy = idealY + dy * ring * step;
            if (!overlapsAny(cx, cy, vBase.w, vBase.h, placed)) return makeBox(vNode, cx, cy);
        }
    }
    return makeBox(vNode, idealX, idealY);
}

/** Lay out all rooms sized by their ROM header inside Act-highlighted zones. */
export function layoutWorldAtlas(graph: WorldGraph): AtlasLayout {
    const byId = new Map<number, WorldNode>(graph.rooms.map((r) => [r.mapId, r]));
    const byAct = new Map<WorldAct, WorldNode[]>();
    for (const r of graph.rooms) {
        const list = byAct.get(r.act) ?? [];
        list.push(r);
        byAct.set(r.act, list);
    }

    const pos: Record<number, AtlasNodeBox> = {};
    const zones: AtlasZone[] = [];
    let curX = OUTER_PAD;
    let maxH = 420;

    for (const act of ACT_ORDER) {
        const list = byAct.get(act);
        if (!list || list.length === 0) continue;
        const actSet = new Set(list.map((r) => r.mapId));
        const adj = new Map<number, Array<{ peer: number; edge: WorldEdge; isSource: boolean }>>();
        for (const e of graph.edges) {
            if (e.sourceMap === e.targetMap || !actSet.has(e.sourceMap) || !actSet.has(e.targetMap)) continue;
            const l1 = adj.get(e.sourceMap) ?? [];
            l1.push({ peer: e.targetMap, edge: e, isSource: true });
            adj.set(e.sourceMap, l1);
            const l2 = adj.get(e.targetMap) ?? [];
            l2.push({ peer: e.sourceMap, edge: e, isSource: false });
            adj.set(e.targetMap, l2);
        }

        const deg = (r: WorldNode) => r.outEdgeIds.length + r.inEdgeIds.length;
        const sorted = [...list].sort((a, b) => deg(b) - deg(a) || a.mapId - b.mapId);
        const seen = new Set<number>();
        const components: Array<{ boxes: Array<{ id: number; box: AtlasNodeBox }>; w: number; h: number }> = [];

        for (const seed of sorted) {
            if (seen.has(seed.mapId)) continue;
            seen.add(seed.mapId);
            const placedMap = new Map<number, AtlasNodeBox>([[seed.mapId, makeBox(seed, 0, 0)]]);
            const placedList: AtlasNodeBox[] = [placedMap.get(seed.mapId)!];
            const queue = [seed.mapId];
            while (queue.length) {
                const uid = queue.shift()!;
                const uBox = placedMap.get(uid)!;
                const nbrs = (adj.get(uid) ?? []).slice().sort((a, b) => deg(byId.get(b.peer)!) - deg(byId.get(a.peer)!) || a.peer - b.peer);
                for (const { peer, edge, isSource } of nbrs) {
                    if (seen.has(peer)) continue;
                    seen.add(peer);
                    const vNode = byId.get(peer);
                    if (!vNode) continue;
                    const vBox = placeNeighbor(uBox, vNode, edge, isSource, placedList);
                    placedMap.set(peer, vBox);
                    placedList.push(vBox);
                    queue.push(peer);
                }
            }
            const minX = Math.min(...placedList.map((b) => b.x));
            const minY = Math.min(...placedList.map((b) => b.y));
            const maxX = Math.max(...placedList.map((b) => b.x + b.w));
            const maxY = Math.max(...placedList.map((b) => b.y + b.h));
            const boxes = [...placedMap.entries()].map(([id, b]) => {
                const r = byId.get(id)!;
                return { id, box: makeBox(r, b.x - minX, b.y - minY) };
            });
            components.push({ boxes, w: maxX - minX, h: maxY - minY });
        }

        components.sort((a, b) => b.boxes.length - a.boxes.length || b.w * b.h - a.w * a.h);
        const maxShelfW = Math.max(900, components[0]?.w ?? 900);
        let sx = 0;
        let sy = 0;
        let shelfH = 0;
        let zoneContentW = 0;
        for (const comp of components) {
            if (sx > 0 && sx + comp.w > maxShelfW) {
                sx = 0;
                sy += shelfH + ATLAS_GAP;
                shelfH = 0;
            }
            for (const { id, box } of comp.boxes) {
                const r = byId.get(id)!;
                pos[id] = makeBox(r, curX + ZONE_PAD + sx + box.x, OUTER_PAD + ZONE_HEADER_H + sy + box.y);
            }
            zoneContentW = Math.max(zoneContentW, sx + comp.w);
            sx += comp.w + ATLAS_GAP;
            shelfH = Math.max(shelfH, comp.h);
        }

        const zoneW = Math.max(260, zoneContentW + ZONE_PAD * 2);
        const zoneH = ZONE_HEADER_H + sy + shelfH + ZONE_PAD;
        zones.push({ act, x: curX, y: OUTER_PAD, w: zoneW, h: zoneH, count: list.length });
        curX += zoneW + ZONE_GAP_X;
        maxH = Math.max(maxH, OUTER_PAD + zoneH + OUTER_PAD);
    }

    return { width: Math.max(900, curX - ZONE_GAP_X + OUTER_PAD), height: maxH, zones, pos };
}

export function triggerRectInAtlas(box: AtlasNodeBox, rect: SvgRect): { x: number; y: number; w: number; h: number; cx: number; cy: number } {
    const max8X = box.widthTiles * 2;
    const max8Y = box.heightTiles * 2;
    const ax1 = clamp(Math.min(rect.x1, rect.x2), 0, max8X) * ATLAS_UNIT_8PX;
    const ay1 = clamp(Math.min(rect.y1, rect.y2), 0, max8Y) * ATLAS_UNIT_8PX;
    const ax2 = clamp(Math.max(rect.x1, rect.x2), 0, max8X) * ATLAS_UNIT_8PX;
    const ay2 = clamp(Math.max(rect.y1, rect.y2), 0, max8Y) * ATLAS_UNIT_8PX;
    const w = Math.max(4, ax2 - ax1);
    const h = Math.max(4, ay2 - ay1);
    const x = box.x + ax1;
    const y = box.imgY + ay1;
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

export function entrancePointInAtlas(box: AtlasNodeBox, tileX: number, tileY: number): { x: number; y: number } {
    return {
        x: box.x + clamp(tileX, 0, box.widthTiles * 2) * ATLAS_UNIT_8PX,
        y: box.imgY + clamp(tileY, 0, box.heightTiles * 2) * ATLAS_UNIT_8PX,
    };
}

export interface AtlasEdgeItem {
    primary: WorldEdge;
    bidirectional: boolean;
    edgeIds: number[];
}

/** Collapse coupled 1:1 pairs when `bundleEdges` is on while keeping distinct doorways separate. */
export function atlasEdgeItems(edges: readonly WorldEdge[], bundleEdges: boolean): AtlasEdgeItem[] {
    if (!bundleEdges) return edges.map((e) => ({ primary: e, bidirectional: false, edgeIds: [e.id] }));
    const byId = new Map<number, WorldEdge>(edges.map((e) => [e.id, e]));
    const consumed = new Set<number>();
    const out: AtlasEdgeItem[] = [];
    for (const e of edges) {
        if (consumed.has(e.id)) continue;
        if (e.pairedEdgeId !== null && byId.has(e.pairedEdgeId) && e.sourceMap !== e.targetMap) {
            consumed.add(e.id);
            consumed.add(e.pairedEdgeId);
            out.push({ primary: e, bidirectional: true, edgeIds: [e.id, e.pairedEdgeId] });
        } else {
            consumed.add(e.id);
            out.push({ primary: e, bidirectional: false, edgeIds: [e.id] });
        }
    }
    return out;
}

export function atlasEdgePathInfo(
    e: Pick<WorldEdge, 'sourceMap' | 'targetMap' | 'rectSvg' | 'tileX' | 'tileY'>,
    pos: Record<number, AtlasNodeBox>,
    slotIndex: number,
    slotCount: number,
): { d: string; mx: number; my: number } {
    const a = pos[e.sourceMap];
    const b = pos[e.targetMap];
    if (!a || !b) return { d: '', mx: 0, my: 0 };
    const sPt = e.rectSvg ? triggerRectInAtlas(a, e.rectSvg) : { cx: a.cx, cy: a.imgY + a.imgH / 2 };
    const tPt = entrancePointInAtlas(b, e.tileX, e.tileY);
    const x1 = Math.round(sPt.cx);
    const y1 = Math.round(sPt.cy);
    const x2 = Math.round(tPt.x);
    const y2 = Math.round(tPt.y);

    if (e.sourceMap === e.targetMap) {
        const cx = Math.round((x1 + x2) / 2 + 34);
        const cy = Math.round(Math.min(y1, y2) - 36);
        return { d: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`, mx: Math.round(0.25 * x1 + 0.5 * cx + 0.25 * x2), my: Math.round(0.25 * y1 + 0.5 * cy + 0.25 * y2) };
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const step = slotCount <= 1 ? 0 : Math.min(20, 100 / Math.max(1, slotCount - 1));
    const spread = slotCount <= 1 ? Math.min(28, len * 0.08) : (slotIndex - (slotCount - 1) / 2) * step;
    const cx = Math.round((x1 + x2) / 2 + nx * spread);
    const cy = Math.round((y1 + y2) / 2 + ny * spread);
    return {
        d: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`,
        mx: Math.round(0.25 * x1 + 0.5 * cx + 0.25 * x2),
        my: Math.round(0.25 * y1 + 0.5 * cy + 0.25 * y2),
    };
}

/** Return mapIds currently intersecting the viewport, sorted closest-to-center first. */
export function visibleAtlasRooms(
    layout: AtlasLayout,
    view: { tx: number; ty: number; scale: number; vw: number; vh: number },
    opts: { actFilter?: string; minScreenPx?: number; maxCount?: number } = {},
): number[] {
    const minPx = opts.minScreenPx ?? 16;
    const maxCount = opts.maxCount ?? 32;
    const scale = Math.max(0.001, view.scale);
    const vx0 = -view.tx / scale;
    const vy0 = -view.ty / scale;
    const vx1 = (view.vw - view.tx) / scale;
    const vy1 = (view.vh - view.ty) / scale;
    const vcx = (vx0 + vx1) / 2;
    const vcy = (vy0 + vy1) / 2;

    const hits: Array<{ id: number; dist: number }> = [];
    for (const [idStr, b] of Object.entries(layout.pos)) {
        if (opts.actFilter && b.act !== opts.actFilter) continue;
        if (Math.max(b.w, b.h) * scale < minPx) continue;
        if (b.x + b.w < vx0 || b.x > vx1 || b.y + b.h < vy0 || b.y > vy1) continue;
        hits.push({ id: Number(idStr), dist: Math.hypot(b.cx - vcx, b.cy - vcy) });
    }
    hits.sort((a, b) => a.dist - b.dist || a.id - b.id);
    return hits.slice(0, maxCount).map((h) => h.id);
}
