// Ownership: World tab interactive browser UI (src/games/evermore/world-tab).
// Bundled by tools/bundle-pages.mts as dist/webview/world-tab.js (global WorldTab).
// Strictly follows webview-dom-safety: dataset bind guard, target walk-up, [hidden] CSS, no alerts.

import type { ConnectionKind, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { esc, renderInspectorHtml } from './world-inspector.dom';
import { KIND_META, edgePathD, layoutWorldGraph, type GraphLayout } from './world-layout.dom';

type Preset = 'all' | 'walkable' | 'cutscenes' | 'rando';

const ALL_KINDS = Object.keys(KIND_META) as ConnectionKind[];
const WALKABLE_KINDS = new Set<ConnectionKind>(['static_door', 'conditional_door', 'interactive_door', 'selector_portal', 'cutscene_door', 'windwalker_flight', 'one_way_drop', 'boss_death_exit']);
const CUTSCENE_KINDS = new Set<ConnectionKind>(['cutscene_chain', 'cutscene_door', 'boss_death_exit']);
const RANDO_KINDS = new Set<ConnectionKind>(['static_door', 'conditional_door', 'interactive_door', 'selector_portal', 'windwalker_flight', 'one_way_drop']);

const KIND_ORDER = ALL_KINDS;

function setupWorldTab(post: (msg: object) => void, activeTab: string, gotoRoom: ((id: number) => void) | null): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.wld-pane');
    if (!pane || !pane.dataset || pane.dataset.wldBound) return;
    pane.dataset.wldBound = '1';

    const st = {
        graph: null as WorldGraph | null,
        layout: null as GraphLayout | null,
        requested: false,
        error: '',
        preset: 'all' as Preset,
        enabledKinds: new Set<ConnectionKind>(ALL_KINDS),
        actFilter: '',
        query: '',
        selectedRoom: null as number | null,
        selectedEdge: null as number | null,
        selectedChain: null as number | null,
        tx: 0,
        ty: 0,
        scale: 1,
    };

    const elStats = document.getElementById('wld-stats')!;
    const elFilters = document.getElementById('wld-filters')!;
    const elRail = document.getElementById('wld-rail')!;
    const elWrap = document.getElementById('wld-canvas-wrap')!;
    const elSvg = document.getElementById('wld-svg') as unknown as SVGSVGElement;
    const elViewport = document.getElementById('wld-viewport')!;
    const elSide = document.getElementById('wld-side')!;
    const elAct = document.getElementById('wld-act') as HTMLSelectElement;
    const elSearch = document.getElementById('wld-search') as HTMLInputElement;

    function applyTransform(): void {
        elViewport.setAttribute('transform', `translate(${st.tx.toFixed(1)},${st.ty.toFixed(1)}) scale(${st.scale.toFixed(3)})`);
    }

    function fitToBox(box: { x: number; y: number; w: number; h: number }): void {
        const rect = elWrap.getBoundingClientRect();
        const vw = Math.max(300, rect.width || 900);
        const vh = Math.max(240, rect.height || 580);
        const s = Math.max(0.18, Math.min(1.8, Math.min(vw / Math.max(1, box.w), vh / Math.max(1, box.h)) * 0.92));
        st.scale = s;
        st.tx = (vw - box.w * s) / 2 - box.x * s;
        st.ty = (vh - box.h * s) / 2 - box.y * s;
        applyTransform();
    }

    function fitGraph(): void {
        if (!st.layout) return;
        fitToBox({ x: 0, y: 0, w: st.layout.width, h: st.layout.height });
    }

    function roomMatches(r: WorldNode): boolean {
        if (st.actFilter && r.act !== st.actFilter) return false;
        if (!st.query) return true;
        const q = st.query.toLowerCase();
        return `${r.hex} ${r.name} ${r.area} ${r.role}`.toLowerCase().includes(q);
    }

    function edgeVisible(e: WorldEdge, visibleRooms: ReadonlySet<number>): boolean {
        if (!st.enabledKinds.has(e.kind)) return false;
        if (st.preset === 'rando' && (e.shufflePool === 'cutscene_excluded' || e.shufflePool === 'self_loop')) return false;
        return visibleRooms.has(e.sourceMap) || visibleRooms.has(e.targetMap);
    }

    function renderFilters(): void {
        if (!st.graph) { elFilters.innerHTML = ''; return; }
        const counts = st.graph.stats.byKind;
        elFilters.innerHTML = KIND_ORDER.map((k) => {
            const m = KIND_META[k];
            const on = st.enabledKinds.has(k);
            return `<button class="scr-chip wld-kchip${on ? ' wld-kon' : ''}" data-wld-kind="${k}" title="${esc(m.desc)}" style="--kcol:${m.color}">` +
                `<span class="wld-dot"></span>${esc(m.label)} <b>${counts[k] ?? 0}</b></button>`;
        }).join('');
    }

    function renderStats(): void {
        if (!st.graph) { elStats.textContent = st.error || 'Loading…'; return; }
        const s = st.graph.stats;
        elStats.innerHTML = `<b>${s.totalRooms}</b> rooms · <b>${s.totalEdges}</b> exits · <b>${s.totalEntrances}</b> entrances · ` +
            `<b>${s.coupledPairs}</b> 1:1 pairs · <b>${s.cutsceneChains}</b> cutscene chains · ` +
            `<span class="wld-clean-stat">${s.cleanEdges} clean</span> / <span class="wld-dirty-stat">${s.dirtyEdges} dirty</span>`;
    }

    function renderRail(visibleRooms: ReadonlySet<number>): void {
        if (!st.graph) return;
        const g = st.graph;
        const out: string[] = [];
        out.push(`<div class="scr-group">Cutscene & Boss Chains (${g.cutsceneChains.length})</div>`);
        for (const c of g.cutsceneChains.slice(0, 20)) {
            const sel = st.selectedChain === c.id ? ' scr-sel' : '';
            out.push(`<div class="scr-item${sel}" data-wld-chain="${c.id}" title="${esc(c.rooms.map((id) => g.rooms[id]?.hex).join(' → '))}">` +
                `<span class="scr-item-main">${esc(c.label)}</span><span class="scr-item-sub">${c.rooms.length}r</span></div>`);
        }

        const acts = ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia', 'Other'] as const;
        for (const act of acts) {
            const list = g.rooms.filter((r) => r.act === act && visibleRooms.has(r.mapId));
            if (list.length === 0) continue;
            out.push(`<div class="scr-group">${act} (${list.length})</div>`);
            for (const r of list) {
                const sel = st.selectedRoom === r.mapId ? ' scr-sel' : '';
                out.push(`<div class="scr-item${sel}" data-wld-room="${r.mapId}">` +
                    `<code>${r.hex}</code> <span class="scr-item-main">${esc(r.shortName)}</span>` +
                    `<span class="scr-item-sub">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</span></div>`);
            }
        }
        elRail.innerHTML = out.join('') || '<div class="scr-empty">No matching rooms.</div>';
    }

    function renderGraph(): void {
        if (!st.graph || !st.layout) return;
        const g = st.graph;
        const lay = st.layout;
        const visRooms = new Set<number>(g.rooms.filter(roomMatches).map((r) => r.mapId));
        const visEdges = g.edges.filter((e) => edgeVisible(e, visRooms));

        // Highlight set when a room, edge, or cutscene chain is selected.
        const hiRooms = new Set<number>();
        const hiEdges = new Set<number>();
        let hasFocus = false;
        if (st.selectedChain !== null && g.cutsceneChains[st.selectedChain]) {
            hasFocus = true;
            const c = g.cutsceneChains[st.selectedChain];
            c.rooms.forEach((id) => hiRooms.add(id));
            c.edgeIds.forEach((id) => hiEdges.add(id));
        } else if (st.selectedEdge !== null && g.edges[st.selectedEdge]) {
            hasFocus = true;
            const e = g.edges[st.selectedEdge];
            hiEdges.add(e.id);
            hiRooms.add(e.sourceMap);
            hiRooms.add(e.targetMap);
            if (e.pairedEdgeId !== null) hiEdges.add(e.pairedEdgeId);
        } else if (st.selectedRoom !== null && g.rooms[st.selectedRoom]) {
            hasFocus = true;
            const r = g.rooms[st.selectedRoom];
            hiRooms.add(r.mapId);
            for (const eid of [...r.outEdgeIds, ...r.inEdgeIds]) {
                const e = g.edges[eid];
                if (!st.enabledKinds.has(e.kind)) continue;
                hiEdges.add(eid);
                hiRooms.add(e.sourceMap);
                hiRooms.add(e.targetMap);
            }
        }

        // Group parallel edges between same unordered room pair to separate Bezier curves.
        const pairTotals = new Map<string, number>();
        const pairSeen = new Map<string, number>();
        for (const e of visEdges) {
            const pk = e.sourceMap < e.targetMap ? `${e.sourceMap}-${e.targetMap}` : `${e.targetMap}-${e.sourceMap}`;
            pairTotals.set(pk, (pairTotals.get(pk) ?? 0) + 1);
        }

        const parts: string[] = [];
        for (const z of lay.zones) {
            if (st.actFilter && z.act !== st.actFilter) continue;
            parts.push(`<g class="wld-zone"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8"/>` +
                `<text x="${z.x + 12}" y="${z.y + 24}">${esc(z.act)}</text></g>`);
        }

        for (const e of visEdges) {
            const a = lay.pos[e.sourceMap];
            const b = lay.pos[e.targetMap];
            if (!a || !b) continue;
            const pk = e.sourceMap < e.targetMap ? `${e.sourceMap}-${e.targetMap}` : `${e.targetMap}-${e.sourceMap}`;
            const idx = pairSeen.get(pk) ?? 0;
            pairSeen.set(pk, idx + 1);
            const d = edgePathD(e, a, b, idx, pairTotals.get(pk) ?? 1);
            const m = KIND_META[e.kind];
            const lit = hiEdges.has(e.id);
            const dim = hasFocus && !lit;
            const sel = st.selectedEdge === e.id;
            const cls = `wld-edge${lit ? ' wld-lit' : ''}${dim ? ' wld-dim' : ''}${sel ? ' wld-esel' : ''}`;
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            parts.push(`<path class="${cls}" data-wld-edge="${e.id}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(g.rooms[e.sourceMap]?.hex)} → ${esc(g.rooms[e.targetMap]?.hex)} (${esc(m.label)})</title></path>`);
        }

        for (const r of g.rooms) {
            const box = lay.pos[r.mapId];
            if (!box) continue;
            if (st.actFilter && r.act !== st.actFilter) continue;
            const visible = visRooms.has(r.mapId) || hiRooms.has(r.mapId);
            const dim = (!visible) || (hasFocus && !hiRooms.has(r.mapId));
            const sel = st.selectedRoom === r.mapId;
            const cls = `wld-node wld-role-${r.role}${sel ? ' wld-nsel' : ''}${dim ? ' wld-dim' : ''}`;
            const label = r.shortName.length > 20 ? r.shortName.slice(0, 19) + '…' : r.shortName;
            parts.push(`<g class="${cls}" data-wld-node="${r.mapId}" transform="translate(${box.x},${box.y})">` +
                `<rect width="${box.w}" height="${box.h}" rx="5"/>` +
                `<text class="wld-nhex" x="7" y="15">${r.hex}</text>` +
                `<text class="wld-ncnt" x="${box.w - 7}" y="15" text-anchor="end">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</text>` +
                `<text class="wld-nname" x="7" y="30">${esc(label)}</text></g>`);
        }

        elViewport.innerHTML = parts.join('');
        elSvg.setAttribute('viewBox', `0 0 ${elWrap.clientWidth || 900} ${elWrap.clientHeight || 580}`);
        applyTransform();
        renderRail(visRooms);
    }

    function renderInspector(): void {
        if (!st.graph) { elSide.innerHTML = `<div class="scr-empty">${esc(st.error || 'No graph loaded.')}</div>`; return; }
        elSide.innerHTML = renderInspectorHtml(
            st.graph,
            { room: st.selectedRoom, edge: st.selectedEdge, chain: st.selectedChain },
            Boolean(gotoRoom),
        );
    }

    function refreshAll(): void {
        renderStats();
        renderFilters();
        renderGraph();
        renderInspector();
    }

    function applyGraph(graph: WorldGraph | null, error = ''): void {
        st.graph = graph;
        st.error = error;
        st.layout = graph ? layoutWorldGraph(graph) : null;
        refreshAll();
        if (st.layout) fitGraph();
    }

    // Pan & wheel zoom on SVG canvas
    let dragging = false;
    let moved = false;
    let dragX = 0;
    let dragY = 0;
    elWrap.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = false;
        dragX = e.clientX;
        dragY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - dragX;
        const dy = e.clientY - dragY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        dragX = e.clientX;
        dragY = e.clientY;
        st.tx += dx;
        st.ty += dy;
        applyTransform();
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    elWrap.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const rect = elWrap.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const nextScale = Math.max(0.15, Math.min(3.5, st.scale * factor));
        st.tx = mx - ((mx - st.tx) / st.scale) * nextScale;
        st.ty = my - ((my - st.ty) / st.scale) * nextScale;
        st.scale = nextScale;
        applyTransform();
    }, { passive: false });

    // Single delegated click handler on pane (walks up via closest)
    pane.addEventListener('click', (e) => {
        if (moved) { moved = false; return; }
        const t = e.target as Element | null;
        if (!t) return;

        const openMaps = t.closest<HTMLElement>('[data-wld-open-maps]');
        if (openMaps && gotoRoom) {
            const mapsBtn = document.querySelector<HTMLElement>('.tab[data-tab="rooms"]');
            if (mapsBtn) mapsBtn.click();
            gotoRoom(Number(openMaps.dataset.wldOpenMaps));
            return;
        }

        const presetBtn = t.closest<HTMLElement>('[data-wld-preset]');
        if (presetBtn) {
            const p = presetBtn.dataset.wldPreset as Preset;
            st.preset = p;
            pane.querySelectorAll('[data-wld-preset]').forEach((b) => b.classList.toggle('scr-on', b === presetBtn));
            st.enabledKinds = new Set(p === 'walkable' ? WALKABLE_KINDS : p === 'cutscenes' ? CUTSCENE_KINDS : p === 'rando' ? RANDO_KINDS : ALL_KINDS);
            refreshAll();
            return;
        }

        const kindBtn = t.closest<HTMLElement>('[data-wld-kind]');
        if (kindBtn) {
            const k = kindBtn.dataset.wldKind as ConnectionKind;
            if (st.enabledKinds.has(k)) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
            refreshAll();
            return;
        }

        const zoomBtn = t.closest<HTMLElement>('[data-wld-zoom]');
        if (zoomBtn) {
            const z = zoomBtn.dataset.wldZoom;
            if (z === 'fit') fitGraph();
            else { st.scale = Math.max(0.15, Math.min(3.5, st.scale * (z === 'in' ? 1.25 : 0.8))); applyTransform(); }
            return;
        }

        if (t.closest('[data-wld-export]')) { post({ command: 'worldExport' }); return; }

        const chainEl = t.closest<HTMLElement>('[data-wld-chain]');
        if (chainEl && st.graph && st.layout) {
            const cid = Number(chainEl.dataset.wldChain);
            st.selectedChain = cid; st.selectedRoom = null; st.selectedEdge = null;
            const boxes = st.graph.cutsceneChains[cid]?.rooms.map((id) => st.layout!.pos[id]).filter(Boolean) ?? [];
            if (boxes.length) {
                const minX = Math.min(...boxes.map((b) => b.x)) - 40, minY = Math.min(...boxes.map((b) => b.y)) - 40;
                const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 40, maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 40;
                fitToBox({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
            }
            renderGraph(); renderInspector();
            return;
        }

        const edgeEl = t.closest<HTMLElement>('[data-wld-edge]');
        if (edgeEl) {
            st.selectedEdge = Number(edgeEl.dataset.wldEdge);
            st.selectedRoom = null; st.selectedChain = null;
            renderGraph(); renderInspector();
            return;
        }

        const roomEl = t.closest<HTMLElement>('[data-wld-room], [data-wld-node]');
        if (roomEl) {
            const id = Number(roomEl.dataset.wldRoom ?? roomEl.dataset.wldNode);
            st.selectedRoom = id; st.selectedEdge = null; st.selectedChain = null;
            renderGraph(); renderInspector();
            return;
        }

        if (t === elSvg || t === elWrap) {
            st.selectedRoom = null; st.selectedEdge = null; st.selectedChain = null;
            renderGraph(); renderInspector();
        }
    });

    elAct.addEventListener('change', () => { st.actFilter = elAct.value; renderGraph(); renderInspector(); });
    elSearch.addEventListener('input', () => { st.query = elSearch.value.trim(); renderGraph(); });

    window.addEventListener('message', (ev) => {
        const msg = ev.data as { command?: string; graph?: WorldGraph | null; error?: string };
        if (!msg || msg.command !== 'worldGraph') return;
        applyGraph(msg.graph ?? null, msg.error ?? '');
    });

    function requestInit(): void {
        if (st.requested) return;
        st.requested = true;
        const preloaded = (window as unknown as { __WORLD_GRAPH__?: WorldGraph }).__WORLD_GRAPH__;
        if (preloaded) { applyGraph(preloaded); return; }
        post({ command: 'worldInit' });
    }

    // Request lazily when the user clicks the World tab, or immediately if already active.
    document.querySelectorAll('.tab[data-tab="world"]').forEach((btn) => {
        btn.addEventListener('click', () => { requestInit(); setTimeout(() => { if (st.layout) fitGraph(); }, 20); });
    });
    if (activeTab === 'world') requestInit();
}

export { setupWorldTab };
