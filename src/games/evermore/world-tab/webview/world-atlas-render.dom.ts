// Ownership: Map Atlas SVG renderer (Act zones, header-sized room cards, triggers, entrances, edges,
// cutscene shortcuts) and bounded on-screen lazy <image> mount/unmount queue. Bundled with world-tab.dom.ts.

import type { CutsceneChain, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { pseudoRoomPart } from '../../script-model/pseudo-rooms';
import {
    ACT_STYLE, ATLAS_HEADER_H, atlasEdgeItems, atlasEdgePathInfo, entrancePointInAtlas,
    triggerRectInAtlas, visibleAtlasRooms, type AtlasLayout, type AtlasNodeBox,
} from './world-atlas-layout.dom';
import { esc, roomById } from './world-inspector.dom';
import { edgeVisual } from './world-graph-render.dom';
import { KIND_META } from './world-layout.dom';
import { edgeGatePillSvg, requirementsTip, triggerGateClass, triggerGateSvg } from './world-conditions.dom';
import { debugTip, debugWorstEdge, triggerDebugClass } from './world-debug.dom';
import { atlasBranchGroups, branchGroupSvg } from './world-atlas-branches.dom';
import {
    renderChainEndpointsOverlaySvg, renderCutsceneShortcutsSvg,
    type CutsceneShortcut,
} from './world-cutscenes.dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CACHE_MAX = 48;
const MAX_IN_FLIGHT = 2;

export interface AtlasRenderParams {
    graph: WorldGraph;
    layout: AtlasLayout;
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

export interface AtlasViewBox {
    tx: number;
    ty: number;
    scale: number;
    vw: number;
    vh: number;
}

export interface AtlasSyncStatus {
    onScreen: number;
    loaded: number;
    pending: number;
}

/**
 * What makes a pseudo room that place, for its header: the selector and the value that picks it
 * (`LOAD_EAST_CASTLE = 1`), the window of a position split, the palette set; '' for a real room.
 */
function pseudoRoomProperty(r: Pick<WorldNode, 'mapId' | 'realMapId' | 'palette'>): string {
    const p = pseudoRoomPart(r.mapId);
    const out: string[] = [];
    if (p?.spec.cell && p.part.value !== undefined) out.push(`${p.spec.cell.name} = ${p.part.value}`);
    if (p?.part.window) out.push(`x ${p.part.window.x1 * 8}–${p.part.window.x2 * 8} px`);
    if (r.palette !== undefined) out.push(`pal ${r.palette}`);
    if (!out.length && r.realMapId !== undefined) out.push(`part of 0x${r.realMapId.toString(16).padStart(2, '0')}`);
    return out.join(' · ');
}

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

function renderAtlasEdgesWithSlots<T extends { primary: Pick<WorldEdge, 'sourceMap' | 'targetMap' | 'rectSvg' | 'tileX' | 'tileY'> }>(
    items: readonly T[],
    pos: Record<number, AtlasNodeBox>,
    draw: (item: T, d: string, mx: number, my: number) => string,
): string {
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    for (const item of items) {
        const pk = pairKey(item.primary.sourceMap, item.primary.targetMap);
        totals.set(pk, (totals.get(pk) ?? 0) + 1);
    }
    const parts: string[] = [];
    for (const item of items) {
        const p = item.primary;
        if (!pos[p.sourceMap] || !pos[p.targetMap]) continue;
        const pk = pairKey(p.sourceMap, p.targetMap);
        const idx = seen.get(pk) ?? 0;
        seen.set(pk, idx + 1);
        const info = atlasEdgePathInfo(p, pos, idx, totals.get(pk) ?? 1);
        if (info.d) parts.push(draw(item, info.d, info.mx, info.my));
    }
    return parts.join('');
}

/** Render Act-highlighted zones, ROM-header-sized map placeholders, triggers, entrances, edges, and cutscene shortcuts. */
export function renderAtlasViewportSvgHtml(p: AtlasRenderParams): string {
    const {
        graph: g, layout: lay, visRooms, bgEdges, hiEdges, hiRooms, hasFocus, bundleEdges,
        actFilter, selectedRoom, selectedEdge, selectedChain, selectedChainObj, shortcuts,
        chainStepMap, randomisableOnly, requirementsMode, debugMode,
    } = p;
    const edgeVis = (e: WorldEdge) => edgeVisual(e, randomisableOnly, requirementsMode, debugMode);
    const zones = lay.zones
        .filter((z) => !actFilter || z.act === actFilter)
        .map((z) => {
            const st = ACT_STYLE[z.act];
            return `<g class="wld-zone wld-atlas-zone" data-wld-act="${z.act}">` +
                `<rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="12" fill="${st.fill}" stroke="${st.stroke}"/>` +
                `<text x="${z.x + 14}" y="${z.y + 28}" fill="${st.text}">${esc(z.act)} (${z.count})</text></g>`;
        }).join('');

    const trigByRoom = new Map<number, WorldEdge[]>();
    const pushTrig = (e: WorldEdge) => {
        if (!e.rectSvg || (e.sourceKind !== 'step-on' && e.sourceKind !== 'b-trigger')) return;
        const list = trigByRoom.get(e.sourceMap) ?? [];
        list.push(e);
        trigByRoom.set(e.sourceMap, list);
    };
    for (const e of bgEdges) pushTrig(e);
    for (const e of hiEdges) pushTrig(e);

    const orderedRooms = selectedRoom !== null
        ? [...g.rooms].sort((a, b) => (a.mapId === selectedRoom ? 1 : 0) - (b.mapId === selectedRoom ? 1 : 0))
        : g.rooms;
    const nodes = orderedRooms.map((r) => {
        const box = lay.pos[r.mapId];
        if (!box || (actFilter && r.act !== actFilter && !hiRooms.has(r.mapId))) return '';
        const visible = visRooms.has(r.mapId) || hiRooms.has(r.mapId);
        const ndim = (!visible) || (hasFocus && !hiRooms.has(r.mapId));
        const cls = `wld-node wld-atlas-node wld-role-${r.role}${selectedRoom === r.mapId ? ' wld-nsel' : ''}${ndim ? ' wld-dim' : ''}`;
        const st = ACT_STYLE[r.act];
        const dims = `${box.widthTiles}×${box.heightTiles}`;
        const prop = pseudoRoomProperty(r);
        const propW = prop ? prop.length * 5.8 + 10 : 0;
        const maxChars = Math.max(6, Math.floor((box.w - 58 - propW) / 6.2));
        const label = r.shortName.length > maxChars ? r.shortName.slice(0, maxChars - 1) + '…' : r.shortName;

        const trigSeen = new Map<string, { e: WorldEdge; all: WorldEdge[] }>();
        for (const e of trigByRoom.get(r.mapId) ?? []) {
            const k = `${e.sourceKind}:${e.triggerIndices.join(',')}`;
            const cur = trigSeen.get(k);
            if (cur) cur.all.push(e);
            else trigSeen.set(k, { e, all: [e] });
        }
        const trigs = [...trigSeen.values()].map(({ e, all }) => {
            const tr = triggerRectInAtlas(box, e.rectSvg!);
            const tcls = (e.sourceKind === 'step-on' ? 'wld-trig wld-trig-step' : 'wld-trig wld-trig-b') + (debugMode ? triggerDebugClass(all) : triggerGateClass(all));
            const dst = roomById(g, e.targetMap);
            const tip = `${e.sourceKind} → ${dst?.hex ?? '?'} ${dst?.shortName ?? ''} (${KIND_META[e.kind].label}${all.length > 1 ? ` · ${all.length} targets` : ''})${debugMode ? debugTip(e) : requirementsTip(e)}`;
            const tx = tr.x - box.x, ty = tr.y - box.y;
            return `<rect class="${tcls}" data-wld-edge="${e.id}" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tr.w.toFixed(1)}" height="${tr.h.toFixed(1)}"><title>${esc(tip)}</title></rect>` +
                triggerGateSvg(all, tx, ty);
        }).join('');

        const ents = r.entranceIds.map((eid) => {
            const ent = g.entrances[eid];
            if (!ent) return '';
            const ep = entrancePointInAtlas(box, ent.tileX, ent.tileY);
            const tip = `Entrance (${ent.tileX}, ${ent.tileY})${ent.enterDirection !== null ? ` · dir=${ent.enterDirection}` : ''} · ${ent.incomingEdgeIds.length} in`;
            const ecls = ent.coordCollision ? 'wld-ent-pin wld-ent-multi' : 'wld-ent-pin';
            return `<circle class="${ecls}" cx="${(ep.x - box.x).toFixed(1)}" cy="${(ep.y - box.y).toFixed(1)}" r="3.4"><title>${esc(tip)}</title></circle>`;
        }).join('');

        return `<g class="${cls}" data-wld-node="${r.mapId}" transform="translate(${box.x},${box.y})">` +
            `<rect class="wld-atlas-card" width="${box.w}" height="${box.h}" rx="5" stroke="${st.stroke}"/>` +
            `<rect class="wld-atlas-hdr" width="${box.w}" height="${ATLAS_HEADER_H}" rx="4" fill="${st.header}"/>` +
            `<rect class="wld-atlas-stripe" width="4" height="${ATLAS_HEADER_H}" rx="2" fill="${st.stroke}"/>` +
            `<text class="wld-nhex" x="8" y="15">${r.hex}</text>` +
            `<text class="wld-atlas-title" x="42" y="15">${esc(label)}</text>` +
            `<text class="wld-ncnt" x="${box.w - 6}" y="15" text-anchor="end">${dims}</text>` +
            (prop ? `<text class="wld-atlas-prop" x="${(box.w - 12 - dims.length * 6).toFixed(1)}" y="15" text-anchor="end"><title>${esc(`pseudo room of ${r.realMapId !== undefined ? '0x' + r.realMapId.toString(16).padStart(2, '0') : 'a reused map'}: ${prop}`)}</title>${esc(prop)}</text>` : '') +
            `<g class="wld-atlas-ph">` +
            `<rect class="wld-atlas-ph-bg" x="0" y="${ATLAS_HEADER_H}" width="${box.w}" height="${box.imgH}"/>` +
            `<text class="wld-atlas-ph-id" x="${box.w / 2}" y="${ATLAS_HEADER_H + box.imgH / 2 - 4}" text-anchor="middle">${r.hex}</text>` +
            `<text class="wld-atlas-ph-dim" x="${box.w / 2}" y="${ATLAS_HEADER_H + box.imgH / 2 + 12}" text-anchor="middle">${box.widthTiles}×${box.heightTiles} tiles</text>` +
            `</g>` +
            `<g class="wld-atlas-img-slot" data-wld-img-slot="${r.mapId}"></g>` +
            trigs + ents + `</g>`;
    }).join('');

    const dim = hasFocus ? ' wld-dim' : '';
    const roomHex = (id: number): string => roomById(g, id)?.hex ?? '?';
    const bgBranch = atlasBranchGroups(bgEdges);
    const bgBranchSvg = bgBranch.groups.map((grp) => branchGroupSvg(grp, lay.pos, { vis: edgeVis, roomHex, cls: dim, selectedEdge: null, chainStepMap: null })).join('');
    const bgItems = atlasEdgeItems(bgBranch.rest, bundleEdges);
    const bgSvg = renderAtlasEdgesWithSlots(bgItems, lay.pos, (item, d) => {
        const e = debugMode ? debugWorstEdge(g, item.edgeIds, item.primary) : item.primary;
        const m = edgeVis(e);
        const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
        const startArr = item.bidirectional ? ' marker-start="url(#wld-arr)"' : '';
        const ids = item.edgeIds.join(',');
        const tip = `${roomById(g, e.sourceMap)?.hex} ${item.bidirectional ? '↔' : '→'} ${roomById(g, e.targetMap)?.hex} (${m.label})${debugMode ? debugTip(e) : requirementsTip(e)}`;
        return `<path class="wld-edge wld-atlas-edge${item.bidirectional ? ' wld-bundled' : ''}${dim}" data-wld-edge="${e.id}" data-wld-bundle-ids="${ids}" data-src="${e.sourceMap}" data-dst="${e.targetMap}" d="${d}" stroke="${m.color}"${dash}${startArr} marker-end="url(#wld-arr)"><title>${esc(tip)}</title></path>`;
    });
    const shortcutSvg = renderCutsceneShortcutsSvg(g, shortcuts, lay.pos, hasFocus, selectedChain, true);

    const hiBranch = atlasBranchGroups(hiEdges);
    const hiBranchSvg = hiBranch.groups.map((grp) => branchGroupSvg(grp, lay.pos, { vis: edgeVis, roomHex, cls: ' wld-lit', selectedEdge, chainStepMap })).join('');
    const hiItems = hiBranch.rest.map((e) => ({ primary: e }));
    const hiSvg = hiItems.length > 0
        ? renderAtlasEdgesWithSlots(hiItems, lay.pos, (item, d, mx, my) => {
            const e = item.primary;
            const m = edgeVis(e);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            const sel = selectedEdge === e.id ? ' wld-esel' : '';
            let h = `<path class="wld-edge wld-atlas-edge wld-lit${sel}" data-wld-edge="${e.id}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(roomById(g, e.sourceMap)?.hex)} → ${esc(roomById(g, e.targetMap)?.hex)} (${esc(m.label)})${esc(debugMode ? debugTip(e) : requirementsTip(e))}</title></path>`;
            const step = chainStepMap?.get(e.id);
            if (step !== undefined) {
                h += `<g class="wld-step-badge" data-wld-edge="${e.id}" transform="translate(${mx},${my})"><circle r="8" fill="${m.color}"/><text y="3.5">${step}</text></g>`;
            }
            const box = lay.pos[e.sourceMap], tbox = lay.pos[e.targetMap];
            const tr = box && e.rectSvg && e.sourceKind !== 'enter' ? triggerRectInAtlas(box, e.rectSvg) : null;
            const land = tbox ? entrancePointInAtlas(tbox, e.tileX, e.tileY) : null;
            const gate = tr ? edgeGatePillSvg(e, tr.x + tr.w / 2, tr.y + tr.h, land ? 'gate' : 'all') : edgeGatePillSvg(e, mx, my, land ? 'gate' : 'all');
            return h + gate + (land ? edgeGatePillSvg(e, land.x, land.y + 4, 'select') : '');
        })
        : '';
    const epSvg = selectedChainObj ? renderChainEndpointsOverlaySvg(selectedChainObj, lay.pos) : '';

    return `<g class="wld-zones">${zones}</g><g class="wld-nodes">${nodes}</g><g class="wld-edges-bg">${bgSvg}${bgBranchSvg}${shortcutSvg}</g><g class="wld-edges-hi">${hiSvg}${hiBranchSvg}${epSvg}</g>`;
}

export interface AtlasRenderQueue {
    sync(elViewport: Element, layout: AtlasLayout, view: AtlasViewBox, actFilter: string): AtlasSyncStatus;
    onMapRendered(mapId: number, imageUri: string | null, elViewport: Element, layout: AtlasLayout | null, view: AtlasViewBox, actFilter: string, active: boolean): AtlasSyncStatus;
    clearMounted(): void;
    reset(): void;
}

/** Lazy viewport-culled map thumbnail requester with bounded LRU cache and DOM mount/unmount. */
export function createAtlasRenderQueue(post: (msg: object) => void): AtlasRenderQueue {
    const cache = new Map<number, string | null>();
    const inFlight = new Set<number>();
    const mounted = new Set<number>();
    let pendingQueue: number[] = [];

    function mountImage(elViewport: Element, mapId: number, box: AtlasNodeBox, uri: string): void {
        const slot = elViewport.querySelector(`[data-wld-img-slot="${mapId}"]`);
        const node = elViewport.querySelector(`[data-wld-node="${mapId}"]`);
        if (!slot || !node) return;
        const img = document.createElementNS(SVG_NS, 'image');
        img.setAttribute('x', '0');
        img.setAttribute('y', String(ATLAS_HEADER_H));
        img.setAttribute('width', String(box.imgW));
        img.setAttribute('height', String(box.imgH));
        img.setAttribute('preserveAspectRatio', 'none');
        img.setAttribute('class', 'wld-atlas-img');
        img.setAttribute('href', uri);
        slot.replaceChildren(img);
        node.classList.add('wld-has-img');
        mounted.add(mapId);
    }

    function unmountImage(elViewport: Element, mapId: number): void {
        const slot = elViewport.querySelector(`[data-wld-img-slot="${mapId}"]`);
        const node = elViewport.querySelector(`[data-wld-node="${mapId}"]`);
        if (slot) slot.replaceChildren();
        if (node) node.classList.remove('wld-has-img');
        mounted.delete(mapId);
    }

    function pump(): void {
        while (inFlight.size < MAX_IN_FLIGHT && pendingQueue.length > 0) {
            const id = pendingQueue.shift()!;
            if (cache.has(id) || inFlight.has(id)) continue;
            inFlight.add(id);
            post({ command: 'worldRenderMap', mapId: id });
        }
    }

    function sync(elViewport: Element, layout: AtlasLayout, view: AtlasViewBox, actFilter: string): AtlasSyncStatus {
        const onScreenIds = visibleAtlasRooms(layout, view, { actFilter, minScreenPx: 16, maxCount: 32 });
        const activeSet = new Set(onScreenIds);

        for (const id of [...mounted]) {
            if (!activeSet.has(id)) unmountImage(elViewport, id);
        }

        pendingQueue = [];
        let loaded = 0;
        for (const id of onScreenIds) {
            if (cache.has(id)) {
                const uri = cache.get(id)!;
                cache.delete(id);
                cache.set(id, uri);
                loaded++;
                if (uri && !mounted.has(id) && layout.pos[id]) mountImage(elViewport, id, layout.pos[id], uri);
            } else if (!inFlight.has(id)) {
                pendingQueue.push(id);
            }
        }
        pump();
        return { onScreen: onScreenIds.length, loaded, pending: pendingQueue.length + inFlight.size };
    }

    function onMapRendered(
        mapId: number, imageUri: string | null, elViewport: Element,
        layout: AtlasLayout | null, view: AtlasViewBox, actFilter: string, active: boolean,
    ): AtlasSyncStatus {
        inFlight.delete(mapId);
        cache.delete(mapId);
        cache.set(mapId, imageUri);
        while (cache.size > CACHE_MAX) {
            const oldest = cache.keys().next().value;
            if (oldest === undefined) break;
            cache.delete(oldest);
        }
        if (active && layout) return sync(elViewport, layout, view, actFilter);
        return { onScreen: 0, loaded: 0, pending: 0 };
    }

    return {
        sync,
        onMapRendered,
        clearMounted() { mounted.clear(); },
        reset() {
            cache.clear();
            inFlight.clear();
            mounted.clear();
            pendingQueue = [];
        },
    };
}
