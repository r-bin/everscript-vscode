// Ownership: World tab host message handler (worldInit, worldExport).
// Pure of VS Code: ROM loading and JSON save dialog are injected by radar-open.ts.

import { ScriptRom } from '../script-vm';
import { buildWorldGraph } from '../script-model';
import type { WorldGraph } from '../script-model';

type Rom = Uint8Array;

export interface WorldHostDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    saveJson(content: string, defaultName: string): Promise<boolean> | boolean;
}

const COMMANDS = new Set(['worldInit', 'worldExport']);
export const handlesWorldMessage = (command: unknown): boolean => COMMANDS.has(String(command));

let _cache: { rom: Rom | null; graph: WorldGraph | null } = { rom: null, graph: null };

function stripSmcHeader(buf: Buffer | Uint8Array | null): Rom | null {
    if (!buf) return null;
    return buf.length % 0x8000 === 0x200 ? buf.subarray(0x200) : buf;
}

function graphFor(deps: WorldHostDeps): WorldGraph | null {
    const rom = stripSmcHeader(deps.loadRom());
    if (!rom) {
        _cache = { rom: null, graph: null };
        return null;
    }
    if (_cache.rom === rom && _cache.graph) return _cache.graph;
    const graph = buildWorldGraph(new ScriptRom(rom));
    _cache = { rom, graph };
    return graph;
}

export function handleWorldMessage(msg: { command: string }, deps: WorldHostDeps): void {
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
