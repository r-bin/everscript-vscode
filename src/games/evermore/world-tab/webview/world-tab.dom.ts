// Ownership: World tab interactive browser UI (src/games/evermore/world-tab).
// Bundled by tools/bundle-pages.mts as dist/webview/world-tab.js (global WorldTab).
// Strictly follows webview-dom-safety: dataset bind guard, target walk-up, [hidden] CSS, no alerts.

import type { WorldGraph } from '../../script-model/world-graph-types';
import { debugLens, setDoorSummaries } from './world-doors.dom';
import { createWorldViewPersister, newWorldState, readSavedWorldView, resetWorldSelection, type WorldStateStore } from './world-state.dom';
import { bindSeedBar, seedActive, seedEdgeHtml, seedGraph, seedOverviewHtml } from './world-seed.dom';
import { hudLegend, onDoorsMessage, type OpenScript, type WorldMessage } from './world-doors-bind.dom';
import { fitTransform, layoutFitBox, type Box } from './world-fit.dom';
import { layoutWorldAtlas, visibleAtlasRooms } from './world-atlas-layout.dom';
import { atlasBranchGroups, branchDecision } from './world-atlas-branches.dom';
import { createAtlasRenderQueue, renderAtlasViewportSvgHtml, type AtlasSyncStatus } from './world-atlas-render.dom';
import { bindWorldCanvasInput } from './world-canvas-input.dom';
import { bindWorldSplitters, createWorldPopover, handleWorldClick } from './world-chrome.dom';
import { collectChainEdgeIds, visibleCutsceneShortcuts } from './world-cutscenes.dom';
import { computeWorldFocus, renderViewportSvgHtml } from './world-graph-render.dom';
import { esc, renderFiltersHtml, renderInspectorHtml, renderRailHtml } from './world-inspector.dom';
import { layoutWorldGraph, matchWorldPreset, roomFocusBox, worldEdgeVisible, worldRoomMatches } from './world-layout.dom';

const GRAPH_HUD = 'Hover room to trace · Pinch / ⌘+Scroll to zoom · Two-finger / Drag to pan · Esc clears focus';

function setupWorldTab(
    post: (msg: object) => void,
    activeTab: string,
    gotoRoom: ((id: number) => void) | null,
    openScript: OpenScript | null = null,
    stateStore: WorldStateStore | null = null,
): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.wld-pane');
    if (!pane || !pane.dataset || pane.dataset.wldBound) return;
    pane.dataset.wldBound = '1';

    const st = newWorldState();

    const elFilters = document.getElementById('wld-filters')!;
    const elRail = document.getElementById('wld-rail')!;
    const elCntRooms = document.getElementById('wld-cnt-rooms');
    const elCntChains = document.getElementById('wld-cnt-chains');
    const elWrap = document.getElementById('wld-canvas-wrap')!;
    const elSvg = document.getElementById('wld-svg') as unknown as SVGSVGElement;
    const elViewport = document.getElementById('wld-viewport')!;
    const elSide = document.getElementById('wld-side')!;
    const elHud = document.getElementById('wld-hud')!;
    const elZoomLvl = document.getElementById('wld-zoom-lvl');
    const elAct = document.getElementById('wld-act') as HTMLSelectElement;
    const elSearch = document.getElementById('wld-search') as HTMLInputElement;
    const atlasQueue = createAtlasRenderQueue(post);
    const popover = createWorldPopover((open) => { st.infoOpen = open; });
    let atlasTimer: ReturnType<typeof setTimeout> | null = null;
    let shownTimer: ReturnType<typeof setTimeout> | null = null;
    const { saveNow: saveViewNow, scheduleSave: scheduleSaveView } = createWorldViewPersister(stateStore, st);

    const savedView = readSavedWorldView(stateStore);
    if (savedView) {
        Object.assign(st, savedView, { hasFitted: true });
        pane.querySelectorAll<HTMLElement>('[data-wld-mode]').forEach((b) => b.classList.toggle('is-sel', b.dataset.wldMode === st.viewMode));
        elAct.value = st.actFilter;
    }

    /** The vanilla graph shown (Dark Forest split or not); a seed's graph replaces it while shown. */
    const vanillaGraph = () => ((st.splitForest && st.splitGraph) ? st.splitGraph : st.rawGraph);
    /** Host requests name the graph their edge ids belong to: a seed's (pseudo rooms split), else split or raw. */
    const splitShown = () => !seedActive() && st.splitForest && Boolean(st.splitGraph);
    const activeLayout = () => (st.viewMode === 'atlas' ? st.atlasLayout : st.layout);
    const minZoom = () => (st.viewMode === 'atlas' ? 0.02 : 0.15);
    const maxZoom = () => (st.viewMode === 'atlas' ? 6.0 : 3.5);
    const currentViewBox = () => ({
        tx: st.tx, ty: st.ty, scale: st.scale,
        vw: Math.max(300, elWrap.clientWidth || 900),
        vh: Math.max(240, elWrap.clientHeight || 580),
    });

    function updateHud(status?: AtlasSyncStatus): void {
        const audit = hudLegend(st);
        if (st.viewMode !== 'atlas') { elHud.textContent = audit + GRAPH_HUD; return; }
        const progress = status ? ` · ${status.loaded}/${status.onScreen} maps rendered` : '';
        elHud.textContent = `${audit}Map Atlas · Pink=Step-on · Yellow=B-trig · Green=Entrance${progress}`;
    }

    function syncAtlasNow(): void {
        if (st.viewMode !== 'atlas' || !st.atlasLayout) return;
        if (!elWrap.clientWidth || !elWrap.clientHeight) return;
        updateHud(atlasQueue.sync(elViewport, st.atlasLayout, currentViewBox(), st.actFilter));
    }

    function scheduleAtlasSync(): void {
        if (st.viewMode !== 'atlas') return;
        if (atlasTimer !== null) clearTimeout(atlasTimer);
        atlasTimer = setTimeout(() => { atlasTimer = null; syncAtlasNow(); }, 80);
    }

    function applyTransform(): void {
        elViewport.setAttribute('transform', `translate(${st.tx.toFixed(1)},${st.ty.toFixed(1)}) scale(${st.scale.toFixed(3)})`);
        if (elZoomLvl) elZoomLvl.textContent = `${Math.round(st.scale * 100)}%`;
    }

    function fitToBox(box: Box): void {
        const rect = elWrap.getBoundingClientRect();
        Object.assign(st, fitTransform(box, rect, st.viewMode === 'atlas'));
        if (rect.width > 0 && rect.height > 0) st.hasFitted = true;
        applyTransform();
        saveViewNow();
        syncAtlasNow();
    }

    function fitGraph(): void {
        const lay = activeLayout();
        if (lay) fitToBox(layoutFitBox(lay, st.actFilter));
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
            const on = b.dataset.wldPreset === matched;
            b.classList.toggle('on', on);
            b.classList.toggle('is-sel', on);
        });
    }

    function syncRailTabUi(): void {
        pane!.querySelectorAll<HTMLElement>('[data-wld-rail-tab]').forEach((b) => {
            const on = b.dataset.wldRailTab === st.railTab;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        elSearch.placeholder = st.railTab === 'cutscenes' ? 'Filter cutscenes, room…' : 'Filter rooms, 0xid…';
    }

    function renderFilters(): void {
        if (!st.graph) { elFilters.innerHTML = ''; return; }
        elFilters.innerHTML = renderFiltersHtml(
            st.graph, st.enabledKinds, st.bundleEdges, st.openMenu,
            st.randomisableOnly, st.requirementsMode, st.debugMode,
            st.splitForest, Boolean(st.splitGraph),
        );
    }

    function renderRailOnly(): void {
        if (!st.graph) return;
        const g = st.graph;
        const visRooms = new Set<number>(g.rooms.filter((r) => worldRoomMatches(r, st.actFilter, st.query)).map((r) => r.mapId));
        const res = renderRailHtml(g, visRooms, st.actFilter, st.query, st.selectedRoom, st.selectedChain, st.railTab);
        elRail.innerHTML = res.html;
        if (elCntRooms) elCntRooms.textContent = String(res.roomCount);
        if (elCntChains) elCntChains.textContent = String(res.chainCount);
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

        const chainEdgeIds = collectChainEdgeIds(g);
        const shortcuts = visibleCutsceneShortcuts(g, st.enabledKinds, visRooms, st.bundleEdges, st.randomisableOnly);
        const bgEdges = g.edges.filter((e) =>
            !hiEdgeIds.has(e.id) &&
            !chainEdgeIds.has(e.id) &&
            worldEdgeVisible(e, st.enabledKinds, st.preset, visRooms, st.randomisableOnly),
        );
        const hiEdges = [...hiEdgeIds].map((id) => g.edges[id]).filter(Boolean);
        const selectedChainObj = st.selectedChain !== null ? (g.cutsceneChains[st.selectedChain] ?? null) : null;
        const params = {
            graph: g, visRooms, bgEdges, hiEdges, hiRooms, hasFocus, bundleEdges: st.bundleEdges,
            actFilter: st.actFilter, selectedRoom: st.selectedRoom, selectedEdge: st.selectedEdge,
            selectedChain: st.selectedChain, selectedChainObj, shortcuts, chainStepMap,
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
        renderRailOnly();
    }

    function renderInspector(): void {
        if (!st.graph) {
            const noRom = !st.error || /no .*rom/i.test(st.error);
            elSide.innerHTML = noRom
                ? `<div class="wld-empty-state"><div class="wld-empty-msg">Load a Secret of Evermore ROM to explore rooms, transitions, and cutscene sequences.</div>` +
                  `<button type="button" class="wld-btn wld-btn-primary" id="wld-switch-rom">Switch ROM…</button></div>`
                : `<div class="wld-empty">${esc(st.error)}</div>`;
            return;
        }
        const sel = {
            room: st.selectedRoom,
            edge: st.selectedEdge,
            chain: st.selectedChain,
            chainGroup: st.selectedChainGroup,
            returnChain: st.returnChain,
            bundleIds: st.selectedBundle,
        };
        const script = st.selectedEdge !== null ? st.edgeScripts.get(st.selectedEdge) : undefined;
        const none = st.selectedRoom === null && st.selectedEdge === null && st.selectedChain === null;
        elSide.innerHTML = seedActive() && none ? seedOverviewHtml(st.graph)
            : (st.selectedEdge !== null ? seedEdgeHtml(st.graph, st.selectedEdge) : '') +
              renderInspectorHtml(st.graph, sel, Boolean(gotoRoom), st.debugMode, script, Boolean(openScript));
    }

    function requestEdgeScript(edgeId: number | null): void {
        if (edgeId === null || !st.graph?.edges[edgeId]) return;
        const cur = st.edgeScripts.get(edgeId);
        if (cur && (cur.loading || cur.script)) return;
        st.edgeScripts.set(edgeId, { loading: true, script: null });
        post({ command: 'worldEdgeScript', edgeId, splitForest: splitShown(), seed: seedActive() });
    }

    /** Every edge's door verdict, once per graph, when the door lens is shown. */
    function requestDoors(): void {
        if (!st.debugMode || debugLens() !== 'doors' || st.doorsRequested || !st.graph) return;
        st.doorsRequested = true;
        post({ command: 'worldDoors', splitForest: splitShown(), seed: seedActive() });
    }

    function clearSelection(): void {
        resetWorldSelection(st);
        renderGraph();
        renderInspector();
    }

    function refreshAll(): void {
        renderFilters();
        renderGraph();
        renderInspector();
    }

    function applyGraph(graph: WorldGraph | null, error = '', resetView = false): void {
        st.graph = graph;
        st.error = error;
        st.layout = graph ? layoutWorldGraph(graph) : null;
        st.atlasLayout = null;
        st.edgeScripts.clear();
        st.doorsRequested = false;
        setDoorSummaries(null);
        requestDoors();
        atlasQueue.reset();
        refreshAll();
        if (activeLayout()) {
            if (resetView || !st.hasFitted) fitGraph();
            else { applyTransform(); syncAtlasNow(); }
        }
    }

    function clearHover(): void {
        elViewport.classList.remove('wld-hovering');
        elViewport.querySelectorAll('.wld-hlit').forEach((el) => el.classList.remove('wld-hlit'));
    }

    const canvasInput = bindWorldCanvasInput({
        elWrap, elSvg, elViewport,
        getTransform: () => ({ tx: st.tx, ty: st.ty, scale: st.scale }),
        setTransform: (next) => { st.tx = next.tx; st.ty = next.ty; st.scale = next.scale; st.hasFitted = true; applyTransform(); scheduleSaveView(); },
        getZoomBounds: () => ({ min: minZoom(), max: maxZoom() }),
        getHasFocus: () => st.hasFocus,
        clearHover,
        onPanChange: scheduleAtlasSync,
        onZoomChange: scheduleAtlasSync,
        onResize: scheduleAtlasSync,
    });

    bindWorldSplitters(pane, () => {
        elSvg.setAttribute('viewBox', `0 0 ${elWrap.clientWidth || 900} ${elWrap.clientHeight || 580}`);
        scheduleAtlasSync();
    });

    pane.addEventListener('click', (e) => handleWorldClick(e, {
        pane, st, elWrap, elSvg, popover, post, gotoRoom, openScript,
        consumeCanvasDrag: canvasInput.consumeCanvasDrag,
        zoomByCenter: canvasInput.zoomByCenter,
        syncRailTabUi, syncPresetButtons, renderRailOnly, renderFilters,
        renderGraph, renderInspector, refreshAll, clearSelection,
        requestEdgeScript, requestDoors, fitGraph, fitRoomFocus, fitToBox,
        activeLayoutPos: () => activeLayout()?.pos ?? null,
    }));

    const onSeed = bindSeedBar(pane, {
        post,
        show: (g) => {
            resetWorldSelection(st);
            applyGraph(g ?? vanillaGraph(), st.error, true);
        },
    });

    window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (pane.style.display === 'none' || !pane.offsetParent) return;
        if (popover.isOpen()) { popover.close(); return; }
        if (st.openMenu) { st.openMenu = null; renderFilters(); return; }
        if (st.hasFocus) clearSelection();
    });

    document.addEventListener('pointerdown', (e) => {
        if (!st.openMenu) return;
        const tgt = e.target as Node | null;
        if (tgt && elFilters.contains(tgt)) return;
        st.openMenu = null;
        renderFilters();
    });

    elFilters.addEventListener('change', (e) => {
        const cb = (e.target as HTMLElement | null)?.closest<HTMLInputElement>('#wld-split-forest');
        if (!cb) return;
        st.splitForest = cb.checked;
        resetWorldSelection(st);
        applyGraph(seedGraph() ?? vanillaGraph(), st.error, true);
        saveViewNow();
    });

    elAct.addEventListener('change', () => {
        st.actFilter = elAct.value;
        renderGraph();
        renderInspector();
        if (st.viewMode === 'atlas') fitGraph();
        else saveViewNow();
    });

    elSearch.addEventListener('input', () => {
        st.query = elSearch.value.trim();
        renderGraph();
    });

    window.addEventListener('message', (ev) => {
        const msg = ev.data as WorldMessage;
        if (!msg || onSeed(msg)) return;
        if (msg.command === 'worldGraph') {
            st.rawGraph = msg.graph ?? null;
            st.splitGraph = msg.splitGraph ?? null;
            applyGraph(seedGraph() ?? vanillaGraph(), msg.error ?? '');
            return;
        }
        if (msg.command === 'worldEdgeScript' && typeof msg.edgeId === 'number') {
            st.edgeScripts.set(msg.edgeId, { loading: false, script: msg.script ?? null, contract: msg.contract ?? null, error: msg.error });
            if (st.selectedEdge === msg.edgeId) renderInspector();
            return;
        }
        if (msg.command === 'worldDoors') {
            if (onDoorsMessage(msg, splitShown(), seedActive()) && st.debugMode) { renderFilters(); renderGraph(); renderInspector(); }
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

    function onWorldTabShown(): void {
        requestInit();
        if (shownTimer !== null) clearTimeout(shownTimer);
        shownTimer = setTimeout(() => {
            shownTimer = null;
            if (!activeLayout()) return;
            const w = elWrap.clientWidth, h = elWrap.clientHeight;
            if (w > 0 && h > 0) elSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
            if (!st.hasFitted) fitGraph();
            else { applyTransform(); syncAtlasNow(); }
        }, 20);
    }

    document.querySelectorAll('.tab[data-tab="world"]').forEach((btn) => {
        btn.addEventListener('click', onWorldTabShown);
    });
    document.addEventListener('ui:tabchange', (ev) => {
        if ((ev as CustomEvent<{ id?: string }>).detail?.id === 'world') onWorldTabShown();
    });
    if (activeTab === 'world') requestInit();
}

export { setupWorldTab, layoutWorldAtlas, visibleAtlasRooms, atlasBranchGroups, branchDecision };
