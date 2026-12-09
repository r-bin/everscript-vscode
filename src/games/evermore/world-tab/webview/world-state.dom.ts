// Ownership: the World tab page's state `st` (world-tab.dom.ts owns and mutates it): the graphs, the
// layouts, the view mode, filters, rail tab, selection and the pan/zoom transform. Split out of world-tab.dom.ts
// (file size).

import type { ConnectionKind, WorldGraph } from '../../script-model/world-graph-types';
import type { EdgeScriptState } from './world-debug.dom';
import type { AtlasLayout } from './world-atlas-layout.dom';
import { PRESET_KINDS, type GraphLayout, type WorldPreset } from './world-layout.dom';

export type ViewMode = 'graph' | 'atlas';
export type RailTab = 'rooms' | 'cutscenes';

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
        showDetails: false,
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
        tx: 0,
        ty: 0,
        scale: 1,
    };
}

export type WorldState = ReturnType<typeof newWorldState>;
