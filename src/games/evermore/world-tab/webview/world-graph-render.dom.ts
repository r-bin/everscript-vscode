// Ownership: World tab Graph SVG renderer & focus/edge-visual resolver (layered Act zones,
// background edges, cutscene shortcuts, room cards, foreground focused edges).
// Pure HTML/SVG builder module imported by world-tab.dom.ts and world-atlas-render.dom.ts.

import type { ConnectionKind, CutsceneChain, WorldEdge, WorldGraph } from '../../script-model/world-graph-types';
import { KIND_META, bundleVisibleEdges, edgePathInfo, isRandomisableDoor, randoAuditStyle, type GraphLayout } from './world-layout.dom';
import { seedActive, seedEdgeStyle } from './world-seed.dom';
import { edgeGatePillSvg, requirementsStyle, requirementsTip } from './world-conditions.dom';
import { debugStyle, debugTip, debugWorstEdge } from './world-debug.dom';
import { renderChainEndpointsOverlaySvg, renderCutsceneShortcutsSvg, type CutsceneShortcut } from './world-cutscenes.dom';
import { esc, roomById } from './world-inspector.dom';

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

function renderEdgesWithSlots<T extends { sourceMap: number; targetMap: number }>(
    items: readonly T[],
    lay: GraphLayout,
    draw: (item: T, d: string, mx: number, my: number) => string,
): string {
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    for (const item of items) {
        const pk = pairKey(item.sourceMap, item.targetMap);
        totals.set(pk, (totals.get(pk) ?? 0) + 1);
    }
    const parts: string[] = [];
    for (const item of items) {
        const a = lay.pos[item.sourceMap], b = lay.pos[item.targetMap];
        if (!a || !b) continue;
        const pk = pairKey(item.sourceMap, item.targetMap);
        const idx = seen.get(pk) ?? 0;
        seen.set(pk, idx + 1);
        const info = edgePathInfo(item, a, b, idx, totals.get(pk) ?? 1);
        parts.push(draw(item, info.d, info.mx, info.my));
    }
    return parts.join('');
}

export interface FocusState {
    hiRooms: Set<number>;
    hiEdgeIds: Set<number>;
    hasFocus: boolean;
    chainStepMap: Map<number, number> | null;
}

/** Compute highlighted rooms and edges for the active room, edge, or cutscene chain selection. */
export function computeWorldFocus(
    g: WorldGraph,
    enabledKinds: ReadonlySet<ConnectionKind>,
    sel: { room: number | null; edge: number | null; chain: number | null },
    randomisableOnly = false,
): FocusState {
    const hiRooms = new Set<number>();
    const hiEdgeIds = new Set<number>();
    let hasFocus = false;
    let chainStepMap: Map<number, number> | null = null;
    if (sel.chain !== null && g.cutsceneChains[sel.chain]) {
        hasFocus = true;
        const c = g.cutsceneChains[sel.chain];
        c.rooms.forEach((id) => hiRooms.add(id));
        chainStepMap = new Map();
        c.edgeIds.forEach((id, i) => { hiEdgeIds.add(id); chainStepMap!.set(id, i + 1); });
    } else if (sel.edge !== null && g.edges[sel.edge]) {
        hasFocus = true;
        const e = g.edges[sel.edge];
        hiEdgeIds.add(e.id);
        hiRooms.add(e.sourceMap);
        hiRooms.add(e.targetMap);
        if (e.pairedEdgeId !== null) hiEdgeIds.add(e.pairedEdgeId);
        // The other exits of the same trigger, so a branching exit keeps its whole fork.
        const trig = e.triggerIndices.join(',');
        for (const eid of roomById(g, e.sourceMap)?.outEdgeIds ?? []) {
            const o = g.edges[eid];
            if (!o || o.id === e.id || o.sourceKind !== e.sourceKind || o.scriptEntry !== e.scriptEntry || o.triggerIndices.join(',') !== trig) continue;
            if (!enabledKinds.has(o.kind) || (randomisableOnly && !isRandomisableDoor(o))) continue;
            hiEdgeIds.add(o.id);
            hiRooms.add(o.targetMap);
        }
    } else {
        const r = roomById(g, sel.room);
        if (r) {
            hasFocus = true;
            hiRooms.add(r.mapId);
            for (const eid of [...r.outEdgeIds, ...r.inEdgeIds]) {
                const e = g.edges[eid];
                if (!e || !enabledKinds.has(e.kind) || (randomisableOnly && !isRandomisableDoor(e))) continue;
                hiEdgeIds.add(eid);
                hiRooms.add(e.sourceMap);
                hiRooms.add(e.targetMap);
            }
        }
    }
    return { hiRooms, hiEdgeIds, hasFocus, chainStepMap };
}

export interface ViewportRenderParams {
    graph: WorldGraph;
    layout: GraphLayout;
    visRooms: ReadonlySet<number>;
    bgEdges: readonly WorldEdge[];
    hiEdges: readonly WorldEdge[];
    hiRooms: ReadonlySet<number>;
    hasFocus: boolean;
    bundleEdges: boolean;
    actFilter: string;
    selectedRoom: number | null;
    selectedEdge: number | null;
    selectedChain: number | null;
    selectedChainObj: CutsceneChain | null;
    shortcuts: readonly CutsceneShortcut[];
    chainStepMap: ReadonlyMap<number, number> | null;
    randomisableOnly?: boolean;
    requirementsMode?: boolean;
    debugMode?: boolean;
}

/** Edge colour: a shown seed (proof), else Debug mode, else Requirements mode, else the randomizer audit, else the connection kind. */
export function edgeVisual(e: WorldEdge, randomisableOnly?: boolean, requirementsMode?: boolean, debugMode?: boolean): { color: string; label: string; dash?: string } {
    return seedActive() ? seedEdgeStyle(e) : debugMode ? debugStyle(e) : requirementsMode ? requirementsStyle(e) : randomisableOnly ? randoAuditStyle(e) : KIND_META[e.kind];
}

/** Render layered Act zones, background edges, cutscene shortcuts, room cards, and foreground focused edges. */
export function renderViewportSvgHtml(p: ViewportRenderParams): string {
    const {
        graph: g, layout: lay, visRooms, bgEdges, hiEdges, hiRooms, hasFocus, bundleEdges,
        actFilter, selectedRoom, selectedEdge, selectedChain, selectedChainObj, shortcuts,
        chainStepMap, randomisableOnly, requirementsMode, debugMode,
    } = p;
    const edgeVis = (e: WorldEdge) => edgeVisual(e, randomisableOnly, requirementsMode, debugMode);
    const zones = lay.zones
        .filter((z) => !actFilter || z.act === actFilter)
        .map((z) => `<g class="wld-zone"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8"/><text x="${z.x + 12}" y="${z.y + 24}">${esc(z.act)}</text></g>`)
        .join('');

    const dim = hasFocus ? ' wld-dim' : '';
    const bgSvg = bundleEdges
        ? renderEdgesWithSlots(bundleVisibleEdges(bgEdges), lay, (b, d, mx, my) => {
            const rep = debugMode ? debugWorstEdge(g, b.edgeIds, b.primary) : b.primary;
            const m = edgeVis(rep);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            const startArr = b.bidirectional ? ' marker-start="url(#wld-arr)"' : '';
            const ids = b.edgeIds.join(',');
            const tip = `${roomById(g, b.sourceMap)?.hex} ${b.bidirectional ? '↔' : '→'} ${roomById(g, b.targetMap)?.hex} (${m.label}${b.count > 1 ? ` ×${b.count}` : ''})${debugMode ? debugTip(rep) : ''}`;
            let h = `<path class="wld-edge wld-bundled${dim}" data-wld-edge="${rep.id}" data-wld-bundle-ids="${ids}" data-src="${b.sourceMap}" data-dst="${b.targetMap}" d="${d}" stroke="${m.color}"${dash}${startArr} marker-end="url(#wld-arr)"><title>${esc(tip)}</title></path>`;
            if (b.count > 1) {
                const lbl = `×${b.count}`;
                const bw = lbl.length * 6.5 + 8;
                h += `<g class="wld-ebadge${dim}" data-wld-edge="${rep.id}" data-wld-bundle-ids="${ids}" data-src="${b.sourceMap}" data-dst="${b.targetMap}" transform="translate(${mx},${my})"><rect x="${(-bw / 2).toFixed(1)}" y="-8" width="${bw.toFixed(1)}" height="16" rx="8" stroke="${m.color}"/><text y="3.5">${lbl}</text></g>`;
            }
            return h;
        })
        : renderEdgesWithSlots(bgEdges, lay, (e, d) => {
            const m = edgeVis(e);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            return `<path class="wld-edge${dim}" data-wld-edge="${e.id}" data-src="${e.sourceMap}" data-dst="${e.targetMap}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(roomById(g, e.sourceMap)?.hex)} → ${esc(roomById(g, e.targetMap)?.hex)} (${esc(m.label)})${esc(debugMode ? debugTip(e) : requirementsTip(e))}</title></path>`;
        });

    const shortcutSvg = renderCutsceneShortcutsSvg(g, shortcuts, lay.pos, hasFocus, selectedChain, false);

    const nodes = g.rooms.map((r) => {
        const box = lay.pos[r.mapId];
        if (!box || (actFilter && r.act !== actFilter && !hiRooms.has(r.mapId))) return '';
        const visible = visRooms.has(r.mapId) || hiRooms.has(r.mapId);
        const ndim = (!visible) || (hasFocus && !hiRooms.has(r.mapId));
        const cls = `wld-node wld-role-${r.role}${selectedRoom === r.mapId ? ' wld-nsel' : ''}${ndim ? ' wld-dim' : ''}`;
        const label = r.shortName.length > 20 ? r.shortName.slice(0, 19) + '…' : r.shortName;
        return `<g class="${cls}" data-wld-node="${r.mapId}" transform="translate(${box.x},${box.y})"><rect width="${box.w}" height="${box.h}" rx="5"/><text class="wld-nhex" x="7" y="15">${r.hex}</text><text class="wld-ncnt" x="${box.w - 7}" y="15" text-anchor="end">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</text><text class="wld-nname" x="7" y="30">${esc(label)}</text></g>`;
    }).join('');

    const hiSvg = hiEdges.length > 0
        ? renderEdgesWithSlots(hiEdges, lay, (e, d, mx, my) => {
            const m = edgeVis(e);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            const sel = selectedEdge === e.id ? ' wld-esel' : '';
            let h = `<path class="wld-edge wld-lit${sel}" data-wld-edge="${e.id}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(roomById(g, e.sourceMap)?.hex)} → ${esc(roomById(g, e.targetMap)?.hex)} (${esc(m.label)})${esc(debugMode ? debugTip(e) : requirementsTip(e))}</title></path>`;
            const step = chainStepMap?.get(e.id);
            if (step !== undefined) {
                h += `<g class="wld-step-badge" data-wld-edge="${e.id}" transform="translate(${mx},${my})"><circle r="8" fill="${m.color}"/><text y="3.5">${step}</text></g>`;
            }
            return h + edgeGatePillSvg(e, mx, my);
        })
        : '';
    const epSvg = selectedChainObj ? renderChainEndpointsOverlaySvg(selectedChainObj, lay.pos) : '';

    return `<g class="wld-zones">${zones}</g><g class="wld-edges-bg">${bgSvg}${shortcutSvg}</g><g class="wld-nodes">${nodes}</g><g class="wld-edges-hi">${hiSvg}${epSvg}</g>`;
}
