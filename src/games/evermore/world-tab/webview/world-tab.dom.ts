// Ownership: World tab interactive browser UI (src/games/evermore/world-tab).
// Bundled by tools/bundle-pages.mts as dist/webview/world-tab.js (global WorldTab).
// Strictly follows webview-dom-safety: dataset bind guard, target walk-up, [hidden] CSS, no alerts.

import type { ConnectionKind, EdgeExitScript, WorldGraph } from '../../script-model/world-graph-types';
import type { EdgeScriptState } from './world-debug.dom';
import { layoutWorldAtlas, visibleAtlasRooms, type AtlasLayout } from './world-atlas-layout.dom';
import { atlasBranchGroups, branchDecision } from './world-atlas-branches.dom';
import { createAtlasRenderQueue, renderAtlasViewportSvgHtml, type AtlasSyncStatus } from './world-atlas-render.dom';
import { bindWorldCanvasInput } from './world-canvas-input.dom';
import { computeWorldFocus, esc, renderFiltersHtml, renderInspectorHtml, renderRailHtml, renderViewportSvgHtml } from './world-inspector.dom';
import {
    ALL_KINDS, EDGE_CATEGORIES, PRESET_KINDS, layoutWorldGraph, matchWorldPreset, roomFocusBox,
    worldEdgeVisible, worldRoomMatches, type GraphLayout, type WorldPreset,
} from './world-layout.dom';

type ViewMode = 'graph' | 'atlas';
const GRAPH_HUD = 'Hover room to trace · Pinch / ⌘+Scroll to zoom · Two-finger / Drag to pan · Esc clears focus';

function setupWorldTab(post: (msg: object) => void, activeTab: string, gotoRoom: ((id: number) => void) | null): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.wld-pane');
    if (!pane || !pane.dataset || pane.dataset.wldBound) return;
    pane.dataset.wldBound = '1';

    const st = {
        rawGraph: null as WorldGraph | null,
        splitGraph: null as WorldGraph | null,
        splitForest: true,
        graph: null as WorldGraph | null,
        layout: null as GraphLayout | null,
        atlasLayout: null as AtlasLayout | null,
        viewMode: 'graph' as ViewMode,
        requested: false,
        error: '',
        preset: 'doors' as WorldPreset,
        enabledKinds: new Set<ConnectionKind>(PRESET_KINDS.doors),
        bundleEdges: true,
        randomisableOnly: false,
        requirementsMode: false,
        debugMode: false,
        showDetails: false,
        chainsCollapsed: false,
        edgeScripts: new Map<number, EdgeScriptState>(),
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
    const elHud = document.getElementById('wld-hud')!;
    const elAct = document.getElementById('wld-act') as HTMLSelectElement;
    const elSearch = document.getElementById('wld-search') as HTMLInputElement;
    const atlasQueue = createAtlasRenderQueue(post);
    let atlasTimer: ReturnType<typeof setTimeout> | null = null;

    const activeLayout = () => (st.viewMode === 'atlas' ? st.atlasLayout : st.layout);
    const minZoom = () => (st.viewMode === 'atlas' ? 0.02 : 0.15);
    const maxZoom = () => (st.viewMode === 'atlas' ? 6.0 : 3.5);
    const currentViewBox = () => ({
        tx: st.tx, ty: st.ty, scale: st.scale,
        vw: Math.max(300, elWrap.clientWidth || 900),
        vh: Math.max(240, elWrap.clientHeight || 580),
    });

    function updateHud(status?: AtlasSyncStatus): void {
        const audit = st.debugMode
            ? 'Exit Debug · Green=Easily identified · Yellow=Needs review · Red=Way too much script / missed · '
            : st.requirementsMode
            ? 'Requirements · Orange 🐕=Dog only · Blue 👦=Boy only · Purple 🔒=condition · Teal ⇢=sets next room · '
            : st.randomisableOnly
            ? 'Randomisable audit · Green=1:1 Optimal · Amber=1:1 Review · Cyan dashed=One-way/Unpaired · '
            : '';
        if (st.viewMode !== 'atlas') { elHud.textContent = audit + GRAPH_HUD; return; }
        const progress = status ? ` · ${status.loaded}/${status.onScreen} maps rendered` : '';
        elHud.textContent = `${audit}Map Atlas · Pink=Step-on · Yellow=B-trig · Green=Entrance${progress} · Pinch/⌘+Scroll zoom · Two-finger/Drag pan`;
    }

    function syncAtlasNow(): void {
        if (st.viewMode !== 'atlas' || !st.atlasLayout) return;
        updateHud(atlasQueue.sync(elViewport, st.atlasLayout, currentViewBox(), st.actFilter));
    }

    function scheduleAtlasSync(): void {
        if (st.viewMode !== 'atlas') return;
        if (atlasTimer !== null) clearTimeout(atlasTimer);
        atlasTimer = setTimeout(() => { atlasTimer = null; syncAtlasNow(); }, 80);
    }

    function applyTransform(): void {
        elViewport.setAttribute('transform', `translate(${st.tx.toFixed(1)},${st.ty.toFixed(1)}) scale(${st.scale.toFixed(3)})`);
    }

    function fitToBox(box: { x: number; y: number; w: number; h: number }): void {
        const rect = elWrap.getBoundingClientRect();
        const vw = Math.max(300, rect.width || 900);
        const vh = Math.max(240, rect.height || 580);
        const minFit = st.viewMode === 'atlas' ? 0.02 : 0.18;
        const maxFit = st.viewMode === 'atlas' ? 2.5 : 1.8;
        const s = Math.max(minFit, Math.min(maxFit, Math.min(vw / Math.max(1, box.w), vh / Math.max(1, box.h)) * 0.92));
        st.scale = s;
        st.tx = (vw - box.w * s) / 2 - box.x * s;
        st.ty = (vh - box.h * s) / 2 - box.y * s;
        applyTransform();
        syncAtlasNow();
    }

    function fitGraph(): void {
        const lay = activeLayout();
        if (!lay) return;
        if (st.actFilter) {
            const z = lay.zones.find((zone) => zone.act === st.actFilter);
            if (z) { fitToBox({ x: z.x - 16, y: z.y - 16, w: z.w + 32, h: z.h + 32 }); return; }
        }
        fitToBox({ x: 0, y: 0, w: lay.width, h: lay.height });
    }

    function fitRoomFocus(mapId: number): void {
        const lay = activeLayout();
        if (!lay || !st.graph) return;
        const box = roomFocusBox(lay, st.graph, mapId, st.enabledKinds);
        if (box) fitToBox(box);
    }

    function syncPresetButtons(): void {
        const matched = matchWorldPreset(st.enabledKinds);
        st.preset = matched;
        pane!.querySelectorAll<HTMLElement>('[data-wld-preset]').forEach((b) => {
            b.classList.toggle('scr-on', b.dataset.wldPreset === matched);
        });
    }

    function renderFilters(): void {
        if (!st.graph) { elFilters.innerHTML = ''; return; }
        elFilters.innerHTML = renderFiltersHtml(
            st.graph, st.enabledKinds, st.bundleEdges, st.showDetails,
            st.randomisableOnly, st.requirementsMode, st.debugMode,
            st.splitForest, Boolean(st.splitGraph),
        );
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
        clearHover();
        const g = st.graph;
        if (st.viewMode === 'atlas' && !st.atlasLayout) st.atlasLayout = layoutWorldAtlas(g);
        const visRooms = new Set<number>(g.rooms.filter((r) => worldRoomMatches(r, st.actFilter, st.query)).map((r) => r.mapId));
        const { hiRooms, hiEdgeIds, hasFocus, chainStepMap } = computeWorldFocus(g, st.enabledKinds, {
            room: st.selectedRoom, edge: st.selectedEdge, chain: st.selectedChain,
        }, st.randomisableOnly);
        st.hasFocus = hasFocus;

        const bgEdges = g.edges.filter((e) => !hiEdgeIds.has(e.id) && worldEdgeVisible(e, st.enabledKinds, st.preset, visRooms, st.randomisableOnly));
        const hiEdges = [...hiEdgeIds].map((id) => g.edges[id]).filter(Boolean);
        const params = {
            graph: g, visRooms, bgEdges, hiEdges, hiRooms, hasFocus, bundleEdges: st.bundleEdges,
            actFilter: st.actFilter, selectedRoom: st.selectedRoom, selectedEdge: st.selectedEdge, chainStepMap,
            randomisableOnly: st.randomisableOnly,
            requirementsMode: st.requirementsMode,
            debugMode: st.debugMode,
        };
        elViewport.innerHTML = st.viewMode === 'atlas' && st.atlasLayout
            ? renderAtlasViewportSvgHtml({ ...params, layout: st.atlasLayout })
            : renderViewportSvgHtml({ ...params, layout: st.layout });
        elSvg.setAttribute('viewBox', `0 0 ${elWrap.clientWidth || 900} ${elWrap.clientHeight || 580}`);
        applyTransform();
        if (st.viewMode === 'atlas') { atlasQueue.clearMounted(); syncAtlasNow(); } else updateHud();
        elRail.innerHTML = renderRailHtml(g, visRooms, st.actFilter, st.query, st.selectedRoom, st.selectedChain, st.chainsCollapsed);
    }

    function renderInspector(): void {
        if (!st.graph) { elSide.innerHTML = `<div class="scr-empty">${esc(st.error || 'No graph loaded.')}</div>`; return; }
        elSide.innerHTML = renderInspectorHtml(
            st.graph,
            { room: st.selectedRoom, edge: st.selectedEdge, chain: st.selectedChain, bundleIds: st.selectedBundle },
            Boolean(gotoRoom),
            st.debugMode,
            st.selectedEdge !== null ? st.edgeScripts.get(st.selectedEdge) : undefined,
        );
    }

    function requestEdgeScript(edgeId: number | null): void {
        if (!st.debugMode || edgeId === null || !st.graph?.edges[edgeId]) return;
        const cur = st.edgeScripts.get(edgeId);
        if (cur && (cur.loading || cur.script)) return;
        st.edgeScripts.set(edgeId, { loading: true, script: null });
        post({ command: 'worldEdgeScript', edgeId, splitForest: st.splitForest });
    }

    function clearSelection(): void {
        st.selectedRoom = null; st.selectedEdge = null; st.selectedChain = null; st.selectedBundle = null;
        renderGraph(); renderInspector();
    }

    function refreshAll(): void {
        renderStats(); renderFilters(); renderGraph(); renderInspector();
    }

    function applyGraph(graph: WorldGraph | null, error = ''): void {
        st.graph = graph;
        st.error = error;
        st.layout = graph ? layoutWorldGraph(graph) : null;
        st.atlasLayout = null;
        st.edgeScripts.clear();
        atlasQueue.reset();
        refreshAll();
        if (activeLayout()) fitGraph();
    }

    function clearHover(): void {
        elViewport.classList.remove('wld-hovering');
        elViewport.querySelectorAll('.wld-hlit').forEach((el) => el.classList.remove('wld-hlit'));
    }

    const canvasInput = bindWorldCanvasInput({
        elWrap, elSvg, elViewport,
        getTransform: () => ({ tx: st.tx, ty: st.ty, scale: st.scale }),
        setTransform: (next) => { st.tx = next.tx; st.ty = next.ty; st.scale = next.scale; applyTransform(); },
        getZoomBounds: () => ({ min: minZoom(), max: maxZoom() }),
        getHasFocus: () => st.hasFocus,
        clearHover,
        onPanChange: scheduleAtlasSync,
        onZoomChange: scheduleAtlasSync,
        onResize: scheduleAtlasSync,
    });

    pane.addEventListener('click', (e) => {
        const t = e.target as Element | null;
        if (!t) return;
        if (canvasInput.consumeCanvasDrag() && elWrap.contains(t)) return;

        const openMaps = t.closest<HTMLElement>('[data-wld-open-maps]');
        if (openMaps && gotoRoom) {
            document.querySelector<HTMLElement>('.tab[data-tab="rooms"]')?.click();
            gotoRoom(Number(openMaps.dataset.wldOpenMaps));
            return;
        }

        const modeBtn = t.closest<HTMLElement>('[data-wld-mode]');
        if (modeBtn) {
            const next = modeBtn.dataset.wldMode === 'atlas' ? 'atlas' : 'graph';
            if (next !== st.viewMode) {
                st.viewMode = next;
                pane.querySelectorAll<HTMLElement>('[data-wld-mode]').forEach((b) => b.classList.toggle('scr-on', b.dataset.wldMode === next));
                renderGraph();
                if (st.selectedRoom !== null) fitRoomFocus(st.selectedRoom); else fitGraph();
            }
            return;
        }

        const presetBtn = t.closest<HTMLElement>('[data-wld-preset]');
        if (presetBtn) {
            const p = presetBtn.dataset.wldPreset as Exclude<WorldPreset, ''>;
            st.enabledKinds = new Set(PRESET_KINDS[p] ?? ALL_KINDS);
            st.randomisableOnly = p === 'rando';
            syncPresetButtons(); refreshAll();
            return;
        }

        const catBtn = t.closest<HTMLElement>('[data-wld-cat]');
        if (catBtn) {
            const cat = EDGE_CATEGORIES.find((c) => c.id === catBtn.dataset.wldCat);
            if (cat) {
                const anyOn = cat.kinds.some((k) => st.enabledKinds.has(k));
                for (const k of cat.kinds) if (anyOn) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
                syncPresetButtons(); refreshAll();
            }
            return;
        }

        if (t.closest('[data-wld-rando-only]')) { st.randomisableOnly = !st.randomisableOnly; syncPresetButtons(); refreshAll(); return; }
        if (t.closest('[data-wld-req]')) { st.requirementsMode = !st.requirementsMode; if (st.requirementsMode) st.debugMode = false; refreshAll(); return; }
        if (t.closest('[data-wld-debug]')) {
            st.debugMode = !st.debugMode;
            if (st.debugMode) { st.requirementsMode = false; requestEdgeScript(st.selectedEdge); }
            refreshAll();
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
            syncPresetButtons(); refreshAll();
            return;
        }

        const zoomBtn = t.closest<HTMLElement>('[data-wld-zoom]');
        if (zoomBtn) {
            const z = zoomBtn.dataset.wldZoom;
            if (z === 'fit') fitGraph();
            else canvasInput.zoomByCenter(z === 'in' ? 1.25 : 0.8);
            return;
        }

        if (t.closest('[data-wld-export]')) { post({ command: 'worldExport', splitForest: st.splitForest }); return; }

        const chainEl = t.closest<HTMLElement>('[data-wld-chain]');
        const lay = activeLayout();
        if (chainEl && st.graph && lay) {
            const cid = Number(chainEl.dataset.wldChain);
            st.selectedChain = cid; st.selectedRoom = null; st.selectedEdge = null; st.selectedBundle = null;
            const boxes = st.graph.cutsceneChains[cid]?.rooms.map((id) => lay.pos[id]).filter(Boolean) ?? [];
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
            requestEdgeScript(st.selectedEdge);
            renderGraph(); renderInspector();
            return;
        }

        const roomEl = t.closest<HTMLElement>('[data-wld-room], [data-wld-node]');
        if (roomEl) {
            const id = Number(roomEl.dataset.wldRoom ?? roomEl.dataset.wldNode);
            st.selectedRoom = id; st.selectedEdge = null; st.selectedChain = null; st.selectedBundle = null;
            renderGraph(); renderInspector();
            if (st.viewMode === 'atlas' && roomEl.dataset.wldRoom !== undefined) fitRoomFocus(id);
            return;
        }

        if (t === elSvg || t === elWrap) clearSelection();
    });

    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.hasFocus) clearSelection(); });
    elFilters.addEventListener('change', (e) => {
        const cb = (e.target as HTMLElement | null)?.closest<HTMLInputElement>('#wld-split-forest');
        if (!cb) return;
        st.splitForest = cb.checked;
        st.selectedRoom = null; st.selectedEdge = null; st.selectedChain = null; st.selectedBundle = null;
        applyGraph((st.splitForest && st.splitGraph) ? st.splitGraph : st.rawGraph, st.error);
    });
    elAct.addEventListener('change', () => {
        st.actFilter = elAct.value;
        renderGraph(); renderInspector();
        if (st.viewMode === 'atlas') fitGraph();
    });
    elSearch.addEventListener('input', () => { st.query = elSearch.value.trim(); renderGraph(); });

    window.addEventListener('message', (ev) => {
        const msg = ev.data as { command?: string; graph?: WorldGraph | null; splitGraph?: WorldGraph | null; error?: string; mapId?: number; imageUri?: string | null; edgeId?: number; script?: EdgeExitScript | null };
        if (!msg) return;
        if (msg.command === 'worldGraph') {
            st.rawGraph = msg.graph ?? null;
            st.splitGraph = msg.splitGraph ?? null;
            applyGraph((st.splitForest && st.splitGraph) ? st.splitGraph : st.rawGraph, msg.error ?? '');
            return;
        }
        if (msg.command === 'worldEdgeScript' && typeof msg.edgeId === 'number') {
            st.edgeScripts.set(msg.edgeId, { loading: false, script: msg.script ?? null, error: msg.error });
            if (st.debugMode && st.selectedEdge === msg.edgeId) renderInspector();
            return;
        }
        if (msg.command === 'worldMapRender' && typeof msg.mapId === 'number') {
            const status = atlasQueue.onMapRendered(msg.mapId, msg.imageUri ?? null, elViewport, st.atlasLayout, currentViewBox(), st.actFilter, st.viewMode === 'atlas');
            if (st.viewMode === 'atlas') updateHud(status);
        }
    });

    function requestInit(): void {
        if (st.requested) return;
        st.requested = true;
        const preloaded = (window as unknown as { __WORLD_GRAPH__?: WorldGraph }).__WORLD_GRAPH__;
        if (preloaded) { applyGraph(preloaded); return; }
        post({ command: 'worldInit' });
    }

    document.querySelectorAll('.tab[data-tab="world"]').forEach((btn) => {
        btn.addEventListener('click', () => { requestInit(); setTimeout(() => { if (activeLayout()) fitGraph(); }, 20); });
    });
    if (activeTab === 'world') requestInit();
}

export { setupWorldTab, layoutWorldAtlas, visibleAtlasRooms, atlasBranchGroups, branchDecision };
