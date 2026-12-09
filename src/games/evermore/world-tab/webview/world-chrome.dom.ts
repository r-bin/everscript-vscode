// Ownership: World tab portal ⓘ popover (on document.body) and resizable side panel splitters.
// Mirrors dark-forest-tab.dom.ts chrome behavior so popovers never clip inside overflow bars.

import type { ConnectionKind, WorldGraph } from '../../script-model/world-graph-types';
import { doorLensClick, type OpenScript } from './world-doors-bind.dom';
import { setDebugLens } from './world-doors.dom';
import { boxAround, type Box } from './world-fit.dom';
import { ALL_KINDS, EDGE_CATEGORIES, PRESET_KINDS, randoExclusions, type WorldPreset } from './world-layout.dom';
import type { FilterMenuId, RailTab, WorldState } from './world-state.dom';

export interface WorldPopoverCtrl {
    isOpen: () => boolean;
    open: (graph: WorldGraph | null, btn: HTMLElement) => void;
    close: () => void;
}

export function createWorldPopover(onStateChange?: (open: boolean) => void): WorldPopoverCtrl {
    let el: HTMLDivElement | null = null;
    let openFlag = false;

    function close(): void {
        openFlag = false;
        if (el) el.hidden = true;
        const btn = document.getElementById('wld-info-btn');
        if (btn) {
            btn.classList.remove('is-sel');
            btn.setAttribute('aria-expanded', 'false');
        }
        onStateChange?.(false);
    }

    function open(graph: WorldGraph | null, btn: HTMLElement): void {
        if (!el) {
            el = document.createElement('div');
            el.className = 'wld-popover';
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-label', 'World map legend and statistics');
            el.hidden = true;
            document.body.appendChild(el);
        }

        const statsHtml = graph
            ? `<div class="wld-popover-h">Graph Summary</div>` +
              `<div class="wld-pop-stats">` +
              `<span><b>${graph.stats.totalRooms}</b> rooms</span>` +
              `<span><b>${graph.stats.totalEdges}</b> exits</span>` +
              `<span><b>${graph.stats.totalEntrances}</b> entrances</span>` +
              `<span><b>${graph.stats.coupledPairs}</b> 1:1 pairs</span>` +
              `<span><b>${graph.stats.cutsceneChains}</b> cutscene chains</span>` +
              `<span><b class="wld-ok">${graph.stats.cleanEdges}</b> optimal · <b class="wld-bad">${graph.stats.dirtyEdges}</b> review</span>` +
              `</div>`
            : `<div class="wld-popover-h">World Map</div><p>Load an Evermore ROM to extract rooms, doors, and cutscene sequences.</p>`;

        el.innerHTML =
            statsHtml +
            `<div class="wld-popover-h">Map Atlas Markers</div>` +
            `<p>Pink rectangles = step-on triggers · Yellow rectangles = B-button triggers · Green pins = room entrances. Click any transition arrow or trigger to inspect its executed script and Door Randomizer split.</p>` +
            `<div class="wld-popover-h">Cutscenes &amp; Door Status</div>` +
            `<p>Cutscene chains draw as a single Start → End shortcut (<code>▶ N hops</code>). Click a shortcut or pick one from the left Cutscenes tab to inspect its internal steps.</p>` +
            `<p>In Exit Debug / Chaos mode: Green = works after any exit · Yellow = fixed, untested · Red = broken · Purple = kept vanilla · Blue = not walked.</p>` +
            `<div class="wld-popover-h">Navigation</div>` +
            `<p>Drag or two-finger scroll to pan · Pinch or Ctrl/⌘ + Scroll to zoom · Press <code>Esc</code> to clear focus.</p>`;

        const r = btn.getBoundingClientRect();
        el.hidden = false;
        const w = Math.min(390, (window.innerWidth || 900) - 24);
        const left = Math.max(12, Math.min(r.right - w, (window.innerWidth || 900) - w - 12));
        const top = Math.min(r.bottom + 6, (window.innerHeight || 700) - 280);
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
        openFlag = true;
        btn.classList.add('is-sel');
        btn.setAttribute('aria-expanded', 'true');
        onStateChange?.(true);
    }

    document.addEventListener('pointerdown', (ev) => {
        if (!openFlag || !el) return;
        const t = ev.target as Node | null;
        if (t && (el.contains(t) || document.getElementById('wld-info-btn')?.contains(t))) return;
        close();
    });

    return {
        isOpen: () => openFlag,
        open,
        close,
    };
}

/** Wire resizable left/right splitters via pointer drag, double-click reset, and arrow keys. */
export function bindWorldSplitters(pane: HTMLElement, onLayoutChange: () => void): void {
    const body = pane.querySelector<HTMLElement>('#wld-body');
    if (!body) return;
    let drag: { side: 'left' | 'right'; startX: number; startW: number } | null = null;

    const applyWidth = (side: 'left' | 'right', px: number): void => {
        const total = body.clientWidth || 1200;
        if (side === 'left') {
            const curRight = parseInt(getComputedStyle(pane).getPropertyValue('--wld-insp-w') || '360', 10) || 360;
            const maxL = Math.max(180, Math.min(400, total - curRight - 300));
            pane.style.setProperty('--wld-rail-w', `${Math.max(180, Math.min(maxL, Math.round(px)))}px`);
        } else {
            const curLeft = parseInt(getComputedStyle(pane).getPropertyValue('--wld-rail-w') || '248', 10) || 248;
            const maxR = Math.max(260, Math.min(620, total - curLeft - 300));
            pane.style.setProperty('--wld-insp-w', `${Math.max(260, Math.min(maxR, Math.round(px)))}px`);
        }
        onLayoutChange();
    };

    pane.querySelectorAll<HTMLElement>('[data-wld-split]').forEach((sp) => {
        sp.addEventListener('pointerdown', (ev) => {
            const side = sp.dataset.wldSplit as 'left' | 'right';
            const sibling = side === 'left'
                ? pane.querySelector<HTMLElement>('.wld-rail-pane')
                : pane.querySelector<HTMLElement>('.wld-side');
            const startW = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 248 : 360);
            drag = { side, startX: ev.clientX, startW };
            sp.classList.add('is-dragging');
            ev.preventDefault();
        });
        sp.addEventListener('dblclick', () => {
            const side = sp.dataset.wldSplit as 'left' | 'right';
            pane.style.setProperty(side === 'left' ? '--wld-rail-w' : '--wld-insp-w', side === 'left' ? '248px' : '360px');
            onLayoutChange();
        });
        sp.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault();
            const side = sp.dataset.wldSplit as 'left' | 'right';
            const sibling = side === 'left'
                ? pane.querySelector<HTMLElement>('.wld-rail-pane')
                : pane.querySelector<HTMLElement>('.wld-side');
            const cur = sibling ? sibling.getBoundingClientRect().width : (side === 'left' ? 248 : 360);
            const delta = (ev.key === 'ArrowRight' ? 16 : -16) * (side === 'right' ? -1 : 1);
            applyWidth(side, cur + delta);
        });
    });

    window.addEventListener('pointermove', (ev) => {
        if (!drag) return;
        const dx = ev.clientX - drag.startX;
        applyWidth(drag.side, drag.startW + (drag.side === 'left' ? dx : -dx));
    });
    window.addEventListener('pointerup', () => {
        if (!drag) return;
        drag = null;
        pane.querySelectorAll('.wld-split.is-dragging').forEach((s) => s.classList.remove('is-dragging'));
    });
}

export interface WorldClickCtx {
    pane: HTMLElement;
    st: WorldState;
    elWrap: HTMLElement;
    elSvg: SVGSVGElement;
    popover: WorldPopoverCtrl;
    post: (msg: object) => void;
    gotoRoom: ((id: number) => void) | null;
    openScript: OpenScript | null;
    consumeCanvasDrag: () => boolean;
    zoomByCenter: (factor: number) => void;
    syncRailTabUi: () => void;
    syncPresetButtons: () => void;
    renderRailOnly: () => void;
    renderFilters: () => void;
    renderGraph: () => void;
    renderInspector: () => void;
    refreshAll: () => void;
    clearSelection: () => void;
    requestEdgeScript: (edgeId: number | null) => void;
    requestDoors: () => void;
    fitGraph: () => void;
    fitRoomFocus: (mapId: number) => void;
    fitToBox: (box: Box) => void;
    activeLayoutPos: () => Record<number, { x: number; y: number; w: number; h: number }> | null;
}

/** Delegated click handler for World tab toolbar, bottom filters, rail tabs, and canvas/inspector links. */
export function handleWorldClick(ev: MouseEvent, ctx: WorldClickCtx): void {
    const t = ev.target as Element | null;
    if (!t) return;
    if (ctx.consumeCanvasDrag() && ctx.elWrap.contains(t)) return;
    const { pane, st } = ctx;

    if (t.closest('#wld-switch-rom')) { ctx.post({ command: 'switchRom' }); return; }

    const infoBtn = t.closest<HTMLElement>('#wld-info-btn');
    if (infoBtn) {
        if (ctx.popover.isOpen()) ctx.popover.close();
        else {
            if (st.openMenu) { st.openMenu = null; ctx.renderFilters(); }
            ctx.popover.open(st.graph, infoBtn);
        }
        return;
    }

    const railTabBtn = t.closest<HTMLElement>('[data-wld-rail-tab]');
    if (railTabBtn) {
        const next: RailTab = railTabBtn.dataset.wldRailTab === 'cutscenes' ? 'cutscenes' : 'rooms';
        if (next !== st.railTab) {
            st.railTab = next;
            ctx.syncRailTabUi();
            ctx.renderRailOnly();
        }
        return;
    }

    const openMaps = t.closest<HTMLElement>('[data-wld-open-maps]');
    if (openMaps && ctx.gotoRoom) {
        document.querySelector<HTMLElement>('.tab[data-tab="rooms"]')?.click();
        ctx.gotoRoom(Number(openMaps.dataset.wldOpenMaps));
        return;
    }

    const modeBtn = t.closest<HTMLElement>('[data-wld-mode]');
    if (modeBtn) {
        const next = modeBtn.dataset.wldMode === 'atlas' ? 'atlas' : 'graph';
        if (next !== st.viewMode) {
            st.viewMode = next;
            pane.querySelectorAll<HTMLElement>('[data-wld-mode]').forEach((b) => b.classList.toggle('is-sel', b.dataset.wldMode === next));
            ctx.renderGraph();
            if (st.selectedRoom !== null) ctx.fitRoomFocus(st.selectedRoom); else ctx.fitGraph();
        }
        return;
    }

    const presetBtn = t.closest<HTMLElement>('[data-wld-preset]');
    if (presetBtn) {
        const p = presetBtn.dataset.wldPreset as Exclude<WorldPreset, ''>;
        st.enabledKinds = new Set(PRESET_KINDS[p] ?? ALL_KINDS);
        st.randomisableOnly = p === 'rando';
        ctx.syncPresetButtons();
        ctx.refreshAll();
        return;
    }

    const catBtn = t.closest<HTMLElement>('[data-wld-cat]');
    if (catBtn) {
        const cat = EDGE_CATEGORIES.find((c) => c.id === catBtn.dataset.wldCat);
        if (cat) {
            const anyOn = cat.kinds.some((k) => st.enabledKinds.has(k));
            for (const k of cat.kinds) if (anyOn) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
            ctx.syncPresetButtons();
            ctx.refreshAll();
        }
        return;
    }

    const exBtn = t.closest<HTMLElement>('[data-wld-exclude]');
    if (exBtn) { const k = exBtn.dataset.wldExclude as 'dogOnly' | 'bossRooms'; randoExclusions[k] = !randoExclusions[k]; ctx.refreshAll(); return; }
    if (t.closest('[data-wld-rando-only]')) { st.randomisableOnly = !st.randomisableOnly; ctx.syncPresetButtons(); ctx.refreshAll(); return; }
    if (t.closest('[data-wld-req]')) { st.requirementsMode = !st.requirementsMode; if (st.requirementsMode) st.debugMode = false; ctx.refreshAll(); return; }
    const inspTabBtn = t.closest<HTMLElement>('[data-wld-insp-tab]');
    if (inspTabBtn) {
        const tab = inspTabBtn.dataset.wldInspTab;
        if (tab === 'summary') {
            st.debugMode = false;
        } else {
            setDebugLens(tab === 'quality' ? 'quality' : 'doors');
            st.debugMode = true;
            st.requirementsMode = false;
            ctx.requestEdgeScript(st.selectedEdge);
            ctx.requestDoors();
        }
        ctx.refreshAll();
        return;
    }
    if (doorLensClick(t, ctx.openScript, () => {
        if (!st.debugMode) {
            st.debugMode = true;
            st.requirementsMode = false;
            ctx.requestEdgeScript(st.selectedEdge);
        }
        ctx.requestDoors();
        ctx.refreshAll();
    })) return;
    if (t.closest('[data-wld-bundle]')) { st.bundleEdges = !st.bundleEdges; ctx.refreshAll(); return; }
    const menuBtn = t.closest<HTMLElement>('[data-wld-menu]');
    if (menuBtn) {
        const id = menuBtn.dataset.wldMenu as FilterMenuId;
        st.openMenu = st.openMenu === id ? null : id;
        if (st.openMenu) ctx.popover.close();
        ctx.renderFilters();
        return;
    }
    if (t.closest('[data-wld-reset-filters]')) {
        st.enabledKinds = new Set(PRESET_KINDS.doors);
        st.randomisableOnly = false;
        st.requirementsMode = false;
        st.debugMode = false;
        st.bundleEdges = true;
        st.openMenu = null;
        ctx.syncPresetButtons();
        ctx.refreshAll();
        return;
    }
    if (t.closest('[data-wld-clear]')) { ctx.clearSelection(); return; }

    const kindBtn = t.closest<HTMLElement>('[data-wld-kind]');
    if (kindBtn) {
        const k = kindBtn.dataset.wldKind as ConnectionKind;
        if (st.enabledKinds.has(k)) st.enabledKinds.delete(k); else st.enabledKinds.add(k);
        ctx.syncPresetButtons();
        ctx.refreshAll();
        return;
    }

    const zoomBtn = t.closest<HTMLElement>('[data-wld-zoom]');
    if (zoomBtn) {
        const z = zoomBtn.dataset.wldZoom;
        if (z === 'fit') ctx.fitGraph();
        else ctx.zoomByCenter(z === 'in' ? 1.25 : 0.8);
        return;
    }

    if (t.closest('[data-wld-export]')) { ctx.post({ command: 'worldExport', splitForest: st.splitForest }); return; }

    // Single innermost match prevents outer edge cards from shadowing nested room links!
    const hit = t.closest<HTMLElement>('[data-wld-room], [data-wld-node], [data-wld-edge], [data-wld-chain]');
    if (hit) {
        if (hit.dataset.wldRoom !== undefined || hit.dataset.wldNode !== undefined) {
            const id = Number(hit.dataset.wldRoom ?? hit.dataset.wldNode);
            st.selectedRoom = id;
            st.selectedEdge = null;
            st.selectedChain = null;
            st.selectedChainGroup = null;
            st.returnChain = null;
            st.selectedBundle = null;
            if (st.railTab !== 'rooms') { st.railTab = 'rooms'; ctx.syncRailTabUi(); }
            ctx.renderGraph();
            ctx.renderInspector();
            if (st.viewMode === 'atlas' && hit.dataset.wldRoom !== undefined) ctx.fitRoomFocus(id);
            return;
        }
        if (hit.dataset.wldEdge !== undefined) {
            st.selectedEdge = Number(hit.dataset.wldEdge);
            const rawIds = hit.dataset.wldBundleIds;
            st.selectedBundle = rawIds ? rawIds.split(',').map(Number) : null;
            st.returnChain = hit.dataset.wldFromChain !== undefined ? Number(hit.dataset.wldFromChain) : null;
            st.selectedRoom = null;
            st.selectedChain = null;
            st.selectedChainGroup = null;
            ctx.requestEdgeScript(st.selectedEdge);
            ctx.renderGraph();
            ctx.renderInspector();
            return;
        }
        if (hit.dataset.wldChain !== undefined) {
            const pos = ctx.activeLayoutPos();
            const cid = Number(hit.dataset.wldChain);
            const rawGroup = hit.dataset.wldChainIds;
            st.selectedChain = cid;
            st.selectedChainGroup = rawGroup ? rawGroup.split(',').map(Number) : null;
            st.selectedRoom = null;
            st.selectedEdge = null;
            st.returnChain = null;
            st.selectedBundle = null;
            if (st.railTab !== 'cutscenes') { st.railTab = 'cutscenes'; ctx.syncRailTabUi(); }
            if (st.graph && pos) {
                const boxes = st.graph.cutsceneChains[cid]?.rooms.map((id) => pos[id]).filter(Boolean) ?? [];
                const around = boxAround(boxes);
                if (around) ctx.fitToBox(around);
            }
            ctx.renderGraph();
            ctx.renderInspector();
            return;
        }
    }

    if (t === ctx.elSvg || t === ctx.elWrap) ctx.clearSelection();
    if (t.closest('#wld-filters')) return;
}
