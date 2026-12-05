// Ownership: World tab host message handler (worldInit, worldExport).
// Pure of VS Code: ROM loading and JSON save dialog are injected by radar-open.ts.

import { ScriptRom } from '../script-vm';
import { buildWorldGraph } from '../script-model';
import type { WorldGraph } from '../script-model';
import { renderWorldMapThumbnail, type RenderedWorldMap } from './map-render';

type RawRom = Buffer | Uint8Array;
type Rom = Uint8Array;

export interface WorldHostDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    saveJson(content: string, defaultName: string): Promise<boolean> | boolean;
}

const COMMANDS = new Set(['worldInit', 'worldExport', 'worldRenderMap']);
export const handlesWorldMessage = (command: unknown): boolean => COMMANDS.has(String(command));

let _cache: {
    raw: RawRom | null;
    rom: Rom | null;
    graph: WorldGraph | null;
    renders: Map<number, RenderedWorldMap>;
} = { raw: null, rom: null, graph: null, renders: new Map() };

function stripSmcHeader(buf: RawRom | null): Rom | null {
    if (!buf) return null;
    return buf.length % 0x8000 === 0x200 ? buf.subarray(0x200) : buf;
}

function ensureCache(deps: WorldHostDeps): { rom: Rom; graph: WorldGraph | null } | null {
    const raw = deps.loadRom();
    if (!raw) {
        _cache = { raw: null, rom: null, graph: null, renders: new Map() };
        return null;
    }
    if (_cache.raw !== raw) {
        const rom = stripSmcHeader(raw)!;
        _cache = { raw, rom, graph: null, renders: new Map() };
    }
    return { rom: _cache.rom!, graph: _cache.graph };
}

function graphFor(deps: WorldHostDeps): WorldGraph | null {
    const entry = ensureCache(deps);
    if (!entry) return null;
    if (_cache.graph) return _cache.graph;
    const graph = buildWorldGraph(new ScriptRom(entry.rom));
    _cache.graph = graph;
    return graph;
}

export function handleWorldMessage(msg: { command: string; mapId?: unknown }, deps: WorldHostDeps): void {
    if (msg.command === 'worldInit') {
        try {
            const graph = graphFor(deps);
            if (!graph) {
                deps.post({ command: 'worldGraph', graph: null, rom: false, error: 'No Evermore ROM loaded.' });
                return;
            }
            deps.post({ command: 'worldGraph', graph, rom: true });
        } catch (err) {
            deps.post({ command: 'worldGraph', graph: null, rom: false, error: String(err instanceof Error ? err.message : err) });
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
    if (msg.command === 'worldExport') {
        const graph = graphFor(deps);
        if (!graph) {
            deps.post({ command: 'worldExported', ok: false, error: 'No Evermore ROM loaded.' });
            return;
        }
        Promise.resolve(deps.saveJson(JSON.stringify(graph, null, 2), 'evermore-door-graph.json'))
            .then((ok) => deps.post({ command: 'worldExported', ok }))
            .catch((err) => deps.post({ command: 'worldExported', ok: false, error: String(err instanceof Error ? err.message : err) }));
    }
}
