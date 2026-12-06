// Ownership: World tab host message handler (worldInit, worldExport).
// Pure of VS Code: ROM loading and JSON save dialog are injected by radar-open.ts.

import { ScriptRom } from '../script-vm';
import {
    buildWorldGraph, extractEdgeExitScript, inspectTransitionGlobals, readDarkForestLayout, splitDarkForestGraph,
    type EdgeExitScript, type TransitionGlobalInfo, type WorldGraph,
} from '../script-model';
import { renderWorldMapThumbnail, type RenderedWorldMap } from './map-render';

type RawRom = Buffer | Uint8Array;
type Rom = Uint8Array;

export interface WorldHostDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    saveJson(content: string, defaultName: string): Promise<boolean> | boolean;
}

const COMMANDS = new Set(['worldInit', 'worldExport', 'worldRenderMap', 'worldEdgeScript']);
export const handlesWorldMessage = (command: unknown): boolean => COMMANDS.has(String(command));

let _cache: {
    raw: RawRom | null;
    rom: Rom | null;
    graph: WorldGraph | null;
    splitGraph: WorldGraph | null;
    globals: Map<number, TransitionGlobalInfo> | null;
    renders: Map<number, RenderedWorldMap>;
    edgeScripts: Map<string, EdgeExitScript>;
} = { raw: null, rom: null, graph: null, splitGraph: null, globals: null, renders: new Map(), edgeScripts: new Map() };

function stripSmcHeader(buf: RawRom | null): Rom | null {
    if (!buf) return null;
    return buf.length % 0x8000 === 0x200 ? buf.subarray(0x200) : buf;
}

function ensureCache(deps: WorldHostDeps): { rom: Rom; graph: WorldGraph | null } | null {
    const raw = deps.loadRom();
    if (!raw) {
        _cache = { raw: null, rom: null, graph: null, splitGraph: null, globals: null, renders: new Map(), edgeScripts: new Map() };
        return null;
    }
    if (_cache.raw !== raw) {
        const rom = stripSmcHeader(raw)!;
        _cache = { raw, rom, graph: null, splitGraph: null, globals: null, renders: new Map(), edgeScripts: new Map() };
    }
    return { rom: _cache.rom!, graph: _cache.graph };
}

function graphFor(deps: WorldHostDeps): WorldGraph | null {
    const entry = ensureCache(deps);
    if (!entry) return null;
    if (_cache.graph) return _cache.graph;
    const sr = new ScriptRom(entry.rom);
    const graph = buildWorldGraph(sr);
    _cache.graph = graph;
    const forest = readDarkForestLayout(sr);
    _cache.splitGraph = forest ? splitDarkForestGraph(graph, forest) : null;
    return graph;
}

export function handleWorldMessage(msg: { command: string; mapId?: unknown; edgeId?: unknown; splitForest?: unknown }, deps: WorldHostDeps): void {
    if (msg.command === 'worldInit') {
        try {
            const graph = graphFor(deps);
            if (!graph) {
                deps.post({ command: 'worldGraph', graph: null, splitGraph: null, rom: false, error: 'No Evermore ROM loaded.' });
                return;
            }
            deps.post({ command: 'worldGraph', graph, splitGraph: _cache.splitGraph, rom: true });
        } catch (err) {
            deps.post({ command: 'worldGraph', graph: null, splitGraph: null, rom: false, error: String(err instanceof Error ? err.message : err) });
        }
        return;
    }
    if (msg.command === 'worldRenderMap') {
        const mapId = Number(msg.mapId);
        if (!Number.isInteger(mapId) || mapId < 0) {
            deps.post({ command: 'worldMapRender', mapId: msg.mapId, imageUri: null, error: 'Invalid mapId.' });
            return;
        }
        const entry = ensureCache(deps);
        if (!entry) {
            deps.post({ command: 'worldMapRender', mapId, imageUri: null, error: 'No Evermore ROM loaded.' });
            return;
        }
        let rendered = _cache.renders.get(mapId);
        if (!rendered) {
            rendered = renderWorldMapThumbnail(entry.rom, mapId);
            _cache.renders.set(mapId, rendered);
        }
        deps.post({ command: 'worldMapRender', ...rendered });
        return;
    }
    if (msg.command === 'worldEdgeScript') {
        const edgeId = Number(msg.edgeId);
        if (!Number.isInteger(edgeId) || edgeId < 0) {
            deps.post({ command: 'worldEdgeScript', edgeId: msg.edgeId, script: null, error: 'Invalid edgeId.' });
            return;
        }
        try {
            const graph = graphFor(deps);
            if (!graph || !_cache.rom) {
                deps.post({ command: 'worldEdgeScript', edgeId, script: null, error: 'No Evermore ROM loaded.' });
                return;
            }
            const useSplit = msg.splitForest !== false && Boolean(_cache.splitGraph);
            const activeGraph = useSplit ? _cache.splitGraph! : graph;
            const edge = activeGraph.edges[edgeId];
            if (!edge) {
                deps.post({ command: 'worldEdgeScript', edgeId, script: null, error: `Unknown edge #${edgeId}.` });
                return;
            }
            const cacheKey = `${useSplit ? 's' : 'r'}:${edgeId}`;
            let script = _cache.edgeScripts.get(cacheKey);
            if (!script) {
                if (!_cache.globals) _cache.globals = inspectTransitionGlobals(new ScriptRom(_cache.rom));
                script = extractEdgeExitScript(_cache.rom, edge, _cache.globals);
                _cache.edgeScripts.set(cacheKey, script);
            }
            deps.post({ command: 'worldEdgeScript', edgeId, script });
        } catch (err) {
            deps.post({ command: 'worldEdgeScript', edgeId, script: null, error: String(err instanceof Error ? err.message : err) });
        }
        return;
    }
    if (msg.command === 'worldExport') {
        const graph = graphFor(deps);
        if (!graph) {
            deps.post({ command: 'worldExported', ok: false, error: 'No Evermore ROM loaded.' });
            return;
        }
        const activeGraph = msg.splitForest !== false && _cache.splitGraph ? _cache.splitGraph : graph;
        Promise.resolve(deps.saveJson(JSON.stringify(activeGraph, null, 2), 'evermore-door-graph.json'))
            .then((ok) => deps.post({ command: 'worldExported', ok }))
            .catch((err) => deps.post({ command: 'worldExported', ok: false, error: String(err instanceof Error ? err.message : err) }));
    }
}
