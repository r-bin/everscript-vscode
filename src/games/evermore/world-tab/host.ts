// Ownership: World tab host message handler (worldInit, worldExport, worldRenderMap, worldEdgeScript,
// worldDoors, worldSeedGenerate, worldSeedPlay). Pure of VS Code: ROM loading, the JSON save dialog and
// `deliver` (the Export button's target: emulator, IPS patch, ROM file) are injected by radar-open.ts.
//
//   page -> worldSeedGenerate { seed, dogOnly, bossRooms }        host -> worldSeed { view } | { error }
//   page -> worldSeedPlay { target, chaos, seed, dogOnly, bossRooms, name } host -> worldSeedPlayed { staged, seed?, target } | { error, target }
//        the door randomizer (../door-randomizer) on the user's ROM; the last run is kept for Play

import { ScriptRom, decodeAt, facts } from '../script-vm';
import {
    buildDoorContract, buildWorldGraph, doorExclusions, doorVerdicts, extractEdgeExitScript, flagName, inspectTransitionGlobals, memoryName,
    readDarkForestLayout, splitDarkForestGraph, splitPseudoRooms,
    type DoorCompatSummary, type DoorContract, type DoorVerdict, type EdgeExitScript, type TransitionGlobalInfo, type WorldEdge, type WorldGraph,
} from '../script-model';
import { identifyEvermoreVariant } from '../variant-resolver';
import { runDoorRandomizer, seedView, type DoorRandoResult } from '../door-randomizer';
import { renderWorldMapThumbnail, type RenderedWorldMap } from './map-render';
import type { ExportTarget } from '../../../core/webview/ui/export-button';
import { exportTargetOf } from '../../../core/webview/ui/export-button';
import { journaled } from '../../../platform/snes/patch-journal';
import type { AsarPatchInput } from '../../../platform/snes/asar-patch';
import { evermoreAsar, extrasText } from '../play-start/asar';
import { playPick } from '../play-start/menu';
import { withPlayMenu } from '../play-start/host';

type RawRom = Buffer | Uint8Array;
type Rom = Uint8Array;

export interface WorldHostDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    saveJson(content: string, defaultName: string): Promise<boolean> | boolean;
    /** Hand the built `rom` to `target` (the emulator, an IPS patch, a ROM file); returns the file written. */
    deliver?(rom: Uint8Array, name: string, target: ExportTarget, asar?: Partial<Omit<AsarPatchInput, 'base' | 'rom'>>): string;
}

const COMMANDS = new Set(['worldInit', 'worldExport', 'worldRenderMap', 'worldEdgeScript', 'worldDoors', 'worldSeedGenerate', 'worldSeedPlay']);
export const handlesWorldMessage = (command: unknown): boolean => COMMANDS.has(String(command));

let _cache: {
    raw: RawRom | null;
    rom: Rom | null;
    graph: WorldGraph | null;
    splitGraph: WorldGraph | null;
    globals: Map<number, TransitionGlobalInfo> | null;
    renders: Map<number, RenderedWorldMap>;
    edgeScripts: Map<string, EdgeExitScript>;
    /** Door contracts per graph variant ('r' raw, 's' split, 'seed:<key>' a seed's) and edge id. */
    contracts: Map<string, DoorContract>;
} = { raw: null, rom: null, graph: null, splitGraph: null, globals: null, renders: new Map(), edgeScripts: new Map(), contracts: new Map() };

/** The last randomizer run (one ROM image ~4 MB): Play after Generate reuses it. */
let _seedRun: { rom: Rom; key: string; res: DoorRandoResult } | null = null;

/** One door randomizer run on the user's ROM; chaos with the seed and exclusion options of `msg`, else vanilla extraction. */
function randomize(rom: Rom, msg: { [k: string]: unknown }): DoorRandoResult {
    const chaos = msg.chaos !== false;
    const seed = Number(msg.seed) >>> 0;
    const exclude = { dogOnly: msg.dogOnly !== false, bossRooms: msg.bossRooms !== false };
    const key = chaos ? `chaos:${seed}:${exclude.dogOnly}:${exclude.bossRooms}` : 'vanilla';
    if (_seedRun?.rom === rom && _seedRun.key === key) return _seedRun.res;
    const res = runDoorRandomizer(rom, { chaos, seed, exclude });
    _seedRun = { rom, key, res };
    return res;
}

const emptyCache = (raw: RawRom | null, rom: Rom | null): typeof _cache =>
    ({ raw, rom, graph: null, splitGraph: null, globals: null, renders: new Map(), edgeScripts: new Map(), contracts: new Map() });

function stripSmcHeader(buf: RawRom | null): Rom | null {
    if (!buf) return null;
    return buf.length % 0x8000 === 0x200 ? buf.subarray(0x200) : buf;
}

function ensureCache(deps: WorldHostDeps): { rom: Rom; graph: WorldGraph | null } | null {
    const raw = deps.loadRom();
    if (!raw) {
        _cache = emptyCache(null, null);
        return null;
    }
    if (_cache.raw !== raw) _cache = emptyCache(raw, stripSmcHeader(raw)!);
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
    // Pseudo rooms (opt out in the page): the Dark Forest's two parts, then the reused maps (pseudo-rooms.ts).
    _cache.splitGraph = splitPseudoRooms(forest ? splitDarkForestGraph(graph, forest) : graph);
    for (const g of [graph, _cache.splitGraph]) if (g) markExclusions(g, entry.rom);
    return graph;
}

/**
 * The graph a page request names and its cache key: a shown seed's graph (the randomizer's, pseudo rooms
 * split: its edge ids), else the split or the raw vanilla graph.
 */
function requestGraph(msg: { [k: string]: unknown }, graph: WorldGraph): { graph: WorldGraph; variant: string; split: boolean } {
    if (msg.seed === true && _seedRun && _seedRun.rom === _cache.rom) return { graph: _seedRun.res.graph, variant: `seed:${_seedRun.key}`, split: false };
    const split = msg.splitForest !== false && Boolean(_cache.splitGraph);
    return { graph: split ? _cache.splitGraph! : graph, variant: split ? 's' : 'r', split };
}

const _verdicts = new WeakMap<WorldGraph, Map<number, DoorVerdict>>();

/** What the door walk measured, for the US ROM only (the walk ran on it). */
function verdictsFor(graph: WorldGraph, rom: Rom): Map<number, DoorVerdict> {
    let v = _verdicts.get(graph);
    if (!v) { v = identifyEvermoreVariant(rom) === 'us' ? doorVerdicts(graph) : new Map(); _verdicts.set(graph, v); }
    return v;
}

/** Doors the randomizer keeps vanilla by choice (door-exclusions.ts); the Door Rando view toggles them. */
function markExclusions(g: WorldGraph, rom: Rom): void {
    const verdicts = verdictsFor(g, rom);
    for (const e of g.edges) {
        const list = doorExclusions(g, e, verdicts);
        if (list.length) e.randoExclusions = list;
    }
}

function edgeScriptFor(variant: string, edge: WorldEdge, rom: Rom): EdgeExitScript {
    const key = `${variant}:${edge.id}`;
    let script = _cache.edgeScripts.get(key);
    if (!script) {
        if (!_cache.globals) _cache.globals = inspectTransitionGlobals(new ScriptRom(rom));
        script = extractEdgeExitScript(rom, edge, _cache.globals);
        _cache.edgeScripts.set(key, script);
    }
    return script;
}

const cellName = (cell: string): string => {
    const [a, b] = cell.split(':').map(Number);
    const name = b === undefined ? memoryName(a) : flagName(a, b);
    return name || `$${a.toString(16)}${b === undefined ? '' : ':' + b}`;
};

function contractFor(variant: string, graph: WorldGraph, edge: WorldEdge, rom: Rom): DoorContract {
    const key = `${variant}:${edge.id}`;
    let c = _cache.contracts.get(key);
    if (!c) {
        const sr = new ScriptRom(rom);
        const factsAt = (addr: number) => {
            if (!sr.contains(addr)) return null;
            try { const ins = decodeAt(sr, addr); return { opcode: ins.opcode, fact: facts(ins) }; } catch { return null; }
        };
        const target = graph.rooms[edge.targetMap]?.mapId === edge.targetMap ? graph.rooms[edge.targetMap] : graph.rooms.find((r) => r.mapId === edge.targetMap);
        const verdicts = verdictsFor(graph, rom);
        // The chaos fix (door-fixes.ts): the same plan the randomizer encodes.
        c = buildDoorContract(edge, edgeScriptFor(variant, edge, rom), target, verdicts.get(edge.id) ?? null, factsAt, cellName, { rom: sr, graph, verdicts, cellName });
        _cache.contracts.set(key, c);
    }
    return c;
}

export function handleWorldMessage(msg: { command: string; [k: string]: unknown }, deps: WorldHostDeps): void {
    if (msg.command === 'worldSeedGenerate' || msg.command === 'worldSeedPlay') {
        const answer = msg.command === 'worldSeedGenerate' ? 'worldSeed' : 'worldSeedPlayed';
        const target = exportTargetOf(msg.target);
        const entry = ensureCache(deps);
        if (!entry) { deps.post({ command: answer, target, error: 'No Secret of Evermore ROM is set up (Switch ROM).' }); return; }
        try {
            if (msg.command === 'worldSeedGenerate') {
                const view = seedView(randomize(entry.rom, { ...msg, chaos: true }));
                markExclusions(view.graph, entry.rom);
                deps.post({ command: answer, view });
            } else {
                if (!deps.deliver) throw new Error('No emulator to play in.');
                const { value: { res, image }, pieces, features } = journaled(() => {
                    const res = randomize(entry.rom, msg);
                    // The build menu's start and extras (play-start).
                    return { res, image: withPlayMenu(res.image, msg) };
                });
                const asar = evermoreAsar(`World: ${res.chaos ? `door seed ${res.seed}` : 'vanilla doors through the 4th MB'}`, ['Built by the Everscript World tab (door randomizer).', extrasText(playPick(msg))], pieces, features);
                const staged = deps.deliver(image, String(msg.name || 'evermore-doors').replace(/[^\w.-]+/g, '_'), target, asar);
                deps.post({ command: answer, staged, target, seed: res.chaos ? res.seed : undefined });
            }
        } catch (err) {
            deps.post({ command: answer, target, error: String(err instanceof Error ? err.message : err) });
        }
        return;
    }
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
            const { graph: activeGraph, variant } = requestGraph(msg, graph);
            const edge = activeGraph.edges[edgeId];
            if (!edge) {
                deps.post({ command: 'worldEdgeScript', edgeId, script: null, error: `Unknown edge #${edgeId}.` });
                return;
            }
            const script = edgeScriptFor(variant, edge, _cache.rom);
            const contract = contractFor(variant, activeGraph, edge, _cache.rom);
            deps.post({ command: 'worldEdgeScript', edgeId, script, contract });
        } catch (err) {
            deps.post({ command: 'worldEdgeScript', edgeId, script: null, error: String(err instanceof Error ? err.message : err) });
        }
        return;
    }
    if (msg.command === 'worldDoors') {
        try {
            const graph = graphFor(deps);
            if (!graph || !_cache.rom) {
                deps.post({ command: 'worldDoors', doors: null, error: 'No Evermore ROM loaded.' });
                return;
            }
            const { graph: activeGraph, variant, split: useSplit } = requestGraph(msg, graph);
            const rom = _cache.rom;
            const doors: DoorCompatSummary[] = activeGraph.edges.map((e) => {
                const c = contractFor(variant, activeGraph, e, rom);
                return { edgeId: c.edgeId, compat: c.compat, reasons: c.reasons, missing: c.missing };
            });
            deps.post({ command: 'worldDoors', splitForest: useSplit, seedGraph: msg.seed === true, measured: verdictsFor(activeGraph, rom).size > 0, doors });
        } catch (err) {
            deps.post({ command: 'worldDoors', doors: null, error: String(err instanceof Error ? err.message : err) });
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
