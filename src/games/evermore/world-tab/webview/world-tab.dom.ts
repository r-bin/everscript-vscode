// Ownership: World tab interactive browser UI (src/games/evermore/world-tab).
// Bundled by tools/bundle-pages.mts as dist/webview/world-tab.js (global WorldTab).
// Strictly follows webview-dom-safety: dataset bind guard, target walk-up, [hidden] CSS, no alerts.

import type { ConnectionKind, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { esc, renderFiltersHtml, renderInspectorHtml, renderRailHtml, renderViewportSvgHtml } from './world-inspector.dom';
import { EDGE_CATEGORIES, KIND_META, layoutWorldGraph, type GraphLayout } from './world-layout.dom';

type Preset = 'doors' | 'cutscenes' | 'rando' | 'all' | '';

const ALL_KINDS = Object.keys(KIND_META) as ConnectionKind[];
const DOORS_KINDS = new Set<ConnectionKind>(EDGE_CATEGORIES[0].kinds);
const CUTSCENE_KINDS = new Set<ConnectionKind>(EDGE_CATEGORIES[1].kinds);
const RANDO_KINDS = new Set<ConnectionKind>(['static_door', 'conditional_door', 'interactive_door', 'selector_portal', 'windwalker_flight', 'one_way_drop']);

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
        preset: 'doors' as Preset,
        enabledKinds: new Set<ConnectionKind>(DOORS_KINDS),
        bundleEdges: true,
        showDetails: false,
        chainsCollapsed: false,
        actFilter: '',
        query: '',
        selectedRoom: null as number | null,
        selectedEdge: null as number | null,
        selectedChain: null as number | null,
        selectedBundle: null as number[] | null,
        hasFocus: false,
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

    function sameSet(a: ReadonlySet<ConnectionKind>, b: ReadonlySet<ConnectionKind>): boolean {
        if (a.size !== b.size) return false;
        for (const k of a) if (!b.has(k)) return false;
        return true;
    }

    function syncPresetButtons(): void {
        const sets: Record<string, ReadonlySet<ConnectionKind>> = {
            doors: DOORS_KINDS, cutscenes: CUTSCENE_KINDS, rando: RANDO_KINDS, all: new Set(ALL_KINDS),
        };
        let matched: Preset = '';
        for (const [k, s] of Object.entries(sets)) if (sameSet(st.enabledKinds, s)) { matched = k as Preset; break; }
        st.preset = matched;
        pane!.querySelectorAll<HTMLElement>('[data-wld-preset]').forEach((b) => {
            b.classList.toggle('scr-on', b.dataset.wldPreset === matched);
        });
    }

    function renderFilters(): void {
        if (!st.graph) { elFilters.innerHTML = ''; return; }
        elFilters.innerHTML = renderFiltersHtml(st.graph, st.enabledKinds, st.bundleEdges, st.showDetails);
    }

    function renderStats(): void {
        if (!st.graph) { elStats.textContent = st.error || 'Loading…'; return; }
        const s = st.graph.stats;
        elStats.innerHTML = `<b>${s.totalRooms}</b> rooms · <b>${s.totalEdges}</b> exits · <b>${s.totalEntrances}</b> entrances · ` +
            `<b>${s.coupledPairs}</b> 1:1 pairs · <b>${s.cutsceneChains}</b> cutscene chains · ` +
            `<span class="wld-clean-stat">${s.cleanEdges} clean</span> / <span class="wld-dirty-stat">${s.dirtyEdges} dirty</span>`;
    }

    function renderGraph(): void {
        if (!st.graph || !st.layout) return;
        const g = st.graph;
        const visRooms = new Set<number>(g.rooms.filter(roomMatches).map((r) => r.mapId));

        // Highlight set when a room, edge, or cutscene chain is selected.
        const hiRooms = new Set<number>();
        const hiEdgeIds = new Set<number>();
        let hasFocus = false;
        let chainStepMap: Map<number, number> | null = null;
        if (st.selectedChain !== null && g.cutsceneChains[st.selectedChain]) {
            hasFocus = true;
            const c = g.cutsceneChains[st.selectedChain];
            c.rooms.forEach((id) => hiRooms.add(id));
            chainStepMap = new Map();
            c.edgeIds.forEach((id, i) => { hiEdgeIds.add(id); chainStepMap!.set(id, i + 1); });
        } else if (st.selectedEdge !== null && g.edges[st.selectedEdge]) {
            hasFocus = true;
            const e = g.edges[st.selectedEdge];
            hiEdgeIds.add(e.id);
            hiRooms.add(e.sourceMap);
            hiRooms.add(e.targetMap);
            if (e.pairedEdgeId !== null) hiEdgeIds.add(e.pairedEdgeId);
        } else if (st.selectedRoom !== null && g.rooms[st.selectedRoom]) {
            hasFocus = true;
            const r = g.rooms[st.selectedRoom];
            hiRooms.add(r.mapId);
            for (const eid of [...r.outEdgeIds, ...r.inEdgeIds]) {
                const e = g.edges[eid];
                if (!st.enabledKinds.has(e.kind)) continue;
                hiEdgeIds.add(eid);
                hiRooms.add(e.sourceMap);
                hiRooms.add(e.targetMap);
            }
        }
        st.hasFocus = hasFocus;

        const bgEdges = g.edges.filter((e) => !hiEdgeIds.has(e.id) && edgeVisible(e, visRooms));
        const hiEdges = [...hiEdgeIds].map((id) => g.edges[id]).filter(Boolean);
        elViewport.innerHTML = renderViewportSvgHtml({
            graph: g,
            layout: st.layout,
            visRooms,
            bgEdges,
            hiEdges,
            hiRooms,
            hasFocus,
            bundleEdges: st.bundleEdges,
            actFilter: st.actFilter,
            selectedRoom: st.selectedRoom,
            selectedEdge: st.selectedEdge,
            chainStepMap,
        });
        elSvg.setAttribute('viewBox', `0 0 ${elWrap.clientWidth || 900} ${elWrap.clientHeight || 580}`);
        applyTransform();
        elRail.innerHTML = renderRailHtml(g, visRooms, st.actFilter, st.query, st.selectedRoom, st.selectedChain, st.chainsCollapsed);
    }

    function renderInspector(): void {
        if (!st.graph) { elSide.innerHTML = `<div class="scr-empty">${esc(st.error || 'No graph loaded.')}</div>`; return; }
        elSide.innerHTML = renderInspectorHtml(
            st.graph,
            { room: st.selectedRoom, edge: st.selectedEdge, chain: st.selectedChain, bundleIds: st.selectedBundle },
            Boolean(gotoRoom),
        );
    }

    function clearSelection(): void {
        st.selectedRoom = null;
        st.selectedEdge = null;
        st.selectedChain = null;
        st.selectedBundle = null;
        renderGraph();
        renderInspector();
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

    // Hover focus highlighting without rebuilding SVG
    function clearHover(): void {
        elViewport.classList.remove('wld-hovering');
        elViewport.querySelectorAll('.wld-hlit').forEach((el) => el.classList.remove('wld-hlit'));
    }
    elSvg.addEventListener('pointerover', (e) => {
        if (dragging || st.hasFocus) return;
        const node = (e.target as Element | null)?.closest<HTMLElement>('[data-wld-node]');
        if (!node) { clearHover(); return; }
        const id = node.dataset.wldNode!;
        clearHover();
        elViewport.classList.add('wld-hovering');
        node.classList.add('wld-hlit');
        elViewport.querySelectorAll<HTMLElement>(`[data-src="${id}"], [data-dst="${id}"]`).forEach((el) => {
            el.classList.add('wld-hlit');
            const peer = el.dataset.src === id ? el.dataset.dst : el.dataset.src;
            if (peer) elViewport.querySelector(`[data-wld-node="${peer}"]`)?.classList.add('wld-hlit');
        });
    });
    elSvg.addEventListener('pointerleave', clearHover);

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
            st.enabledKinds = new Set(p === 'doors' ? DOORS_KINDS : p === 'cutscenes' ? CUTSCENE_KINDS : p === 'rando' ? RANDO_KINDS : ALL_KINDS);
            syncPresetButtons();
            refreshAll();
            return;
        }

        const catBtn = t.closest<HTMLElement>('[data-wld-cat]');
        if (catBtn) {
            const cat = EDGE_CATEGORIES.find((c) => c.id === catBtn.dataset.wldCat);
            if (cat) {
                const anyOn = cat.kinds.some((k) => st.enabledKinds.has(k));
                for (const k of cat.kinds) if (anyOn) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
                syncPresetButtons();
                refreshAll();
            }
            return;
        }

        if (t.closest('[data-wld-bundle]')) { st.bundleEdges = !st.bundleEdges; refreshAll(); return; }
        if (t.closest('[data-wld-details]')) { st.showDetails = !st.showDetails; renderFilters(); return; }
        if (t.closest('[data-wld-toggle-chains]')) { st.chainsCollapsed = !st.chainsCollapsed; renderGraph(); return; }
        if (t.closest('[data-wld-clear]')) { clearSelection(); return; }

        const kindBtn = t.closest<HTMLElement>('[data-wld-kind]');
        if (kindBtn) {
            const k = kindBtn.dataset.wldKind as ConnectionKind;
            if (st.enabledKinds.has(k)) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
            syncPresetButtons();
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
            st.selectedChain = cid; st.selectedRoom = null; st.selectedEdge = null; st.selectedBundle = null;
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
            const rawIds = edgeEl.dataset.wldBundleIds;
            st.selectedBundle = rawIds ? rawIds.split(',').map(Number) : null;
            st.selectedRoom = null; st.selectedChain = null;
            renderGraph(); renderInspector();
            return;
        }

        const roomEl = t.closest<HTMLElement>('[data-wld-room], [data-wld-node]');
        if (roomEl) {
            const id = Number(roomEl.dataset.wldRoom ?? roomEl.dataset.wldNode);
            st.selectedRoom = id; st.selectedEdge = null; st.selectedChain = null; st.selectedBundle = null;
            renderGraph(); renderInspector();
            return;
        }

        if (t === elSvg || t === elWrap) clearSelection();
    });

    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.hasFocus) clearSelection(); });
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
