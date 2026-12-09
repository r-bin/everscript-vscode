// Ownership: the World tab page's state `st` (world-tab.dom.ts owns and mutates it): the graphs, the
// layouts, the view mode, filters, rail tab, selection and the pan/zoom transform. Split out of world-tab.dom.ts
// (file size).

import type { ConnectionKind, WorldGraph } from '../../script-model/world-graph-types';
import type { EdgeScriptState } from './world-debug.dom';
import type { AtlasLayout } from './world-atlas-layout.dom';
import { PRESET_KINDS, type GraphLayout, type WorldPreset } from './world-layout.dom';

export type ViewMode = 'graph' | 'atlas';
export type RailTab = 'rooms' | 'cutscenes';
export type FilterMenuId = 'kinds' | 'rando' | 'debug' | 'more';

export interface WorldStateStore {
    get: () => unknown;
    set: (value: unknown) => void;
}

export interface SavedWorldView {
    tx: number;
    ty: number;
    scale: number;
    viewMode: ViewMode;
    actFilter: string;
    splitForest: boolean;
}

export function newWorldState() {
    return {
        rawGraph: null as WorldGraph | null,
        splitGraph: null as WorldGraph | null,
        splitForest: true,
        graph: null as WorldGraph | null,
        layout: null as GraphLayout | null,
        atlasLayout: null as AtlasLayout | null,
        viewMode: 'atlas' as ViewMode, // the Map Atlas is the default view (owner, 2026-12-07)
        railTab: 'rooms' as RailTab,
        requested: false,
        error: '',
        preset: 'doors' as WorldPreset,
        enabledKinds: new Set<ConnectionKind>(PRESET_KINDS.doors),
        bundleEdges: true,
        randomisableOnly: false,
        requirementsMode: false,
        debugMode: false,
        openMenu: null as FilterMenuId | null,
        infoOpen: false,
        edgeScripts: new Map<number, EdgeScriptState>(),
        doorsRequested: false,
        actFilter: '',
        query: '',
        selectedRoom: null as number | null,
        selectedEdge: null as number | null,
        selectedChain: null as number | null,
        selectedChainGroup: null as number[] | null,
        returnChain: null as number | null,
        selectedBundle: null as number[] | null,
        hasFocus: false,
        hasFitted: false,
        tx: 0,
        ty: 0,
        scale: 1,
    };
}

export type WorldState = ReturnType<typeof newWorldState>;

export function readSavedWorldView(store?: WorldStateStore | null): SavedWorldView | null {
    if (!store) return null;
    try {
        const raw = store.get();
        if (!raw || typeof raw !== 'object') return null;
        const v = (raw as { worldTabView?: unknown }).worldTabView;
        if (!v || typeof v !== 'object') return null;
        const r = v as Record<string, unknown>;
        if (typeof r.tx !== 'number' || !Number.isFinite(r.tx)) return null;
        if (typeof r.ty !== 'number' || !Number.isFinite(r.ty)) return null;
        if (typeof r.scale !== 'number' || !Number.isFinite(r.scale) || r.scale <= 0) return null;
        if (r.viewMode !== 'atlas' && r.viewMode !== 'graph') return null;
        if (typeof r.actFilter !== 'string' || typeof r.splitForest !== 'boolean') return null;
        return {
            tx: r.tx,
            ty: r.ty,
            scale: r.scale,
            viewMode: r.viewMode,
            actFilter: r.actFilter,
            splitForest: r.splitForest,
        };
    } catch {
        return null;
    }
}

export function resetWorldSelection(st: WorldState): void {
    st.selectedRoom = null;
    st.selectedEdge = null;
    st.selectedChain = null;
    st.selectedChainGroup = null;
    st.returnChain = null;
    st.selectedBundle = null;
}

export function createWorldViewPersister(store: WorldStateStore | null | undefined, st: WorldState) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const saveNow = (): void => {
        if (timer !== null) { clearTimeout(timer); timer = null; }
        writeSavedWorldView(store, st);
    };
    const scheduleSave = (): void => {
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => { timer = null; writeSavedWorldView(store, st); }, 120);
    };
    return { saveNow, scheduleSave };
}

export function writeSavedWorldView(store: WorldStateStore | null | undefined, st: WorldState): void {
    if (!store || !st.hasFitted || !Number.isFinite(st.scale) || st.scale <= 0) return;
    try {
        const prev = store.get();
        const base = prev && typeof prev === 'object' ? (prev as Record<string, unknown>) : {};
        store.set({
            ...base,
            worldTabView: {
                tx: st.tx,
                ty: st.ty,
                scale: st.scale,
                viewMode: st.viewMode,
                actFilter: st.actFilter,
                splitForest: st.splitForest,
            },
        });
    } catch {
        // Ignore storage errors in restricted webview contexts.
    }
}
