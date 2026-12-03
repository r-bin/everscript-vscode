// Door-randomizer decomposition and invariant audit built on classify.mts.
// Inspects transition globals, slices exit paths into guard / source preamble / departure /
// destination prep / unknown ops, merges wide doorways into logical exit_ids, deduplicates
// incoming arrivals into enter_ids (flagging coordinate collisions), and audits enter invariants.

import { createRequire } from 'node:module';
import type { Fact, Instruction, ScriptRom } from '../../src/games/evermore/script-vm';
import type { Step } from '../../src/games/evermore/script-model';
import {
    HANDSHAKE_CELLS, HANDSHAKE_FLAGS, LOOT_CELLS, isSourcePreambleOpcode,
    type ScriptProfile, type ScriptTriggerMeta,
} from './classify.mts';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');

export interface TransitionGlobalInfo {
    id: number; name: string; stopsMusic: boolean; startsMusic: boolean;
    setsInAnimation: boolean; enterDirection: number | null; fadesOut: boolean; isPrepareRoomChange: boolean;
}

export interface SelectorWrite { addr: number; bit?: number; name: string; value: number | null; }

export interface DecomposedExit {
    sourceMap: number; sourceMapName: string; kind: 'enter' | 'step-on' | 'b-trigger'; triggerIndex: number;
    rect?: { x1: number; y1: number; x2: number; y2: number }; scriptEntry: number; changeMapAt: number;
    targetMap: number; targetMapName: string; tileX: number; tileY: number; enterDirection: number | null;
    prepareGlobals: number[]; guards: string[]; sourcePreamble: string[]; departure: string[];
    destinationPrep: string[]; unknownPreOps: string[]; selectorWrites: SelectorWrite[]; splitClean: boolean;
}

export interface ExitGroup {
    exitId: number; sourceMap: number; kind: 'enter' | 'step-on' | 'b-trigger'; triggerIndices: number[];
    targetMap: number; tileX: number; tileY: number; enterDirection: number | null;
    selectorWrites: SelectorWrite[]; splitClean: boolean; unknownPreOps: string[];
}

export interface EntranceCandidate {
    enterId: number; targetMap: number; targetMapName: string; tileX: number; tileY: number;
    enterDirection: number | null; selectorWrites: SelectorWrite[];
    sources: Array<{ sourceMap: number; kind: string; triggerIndex: number }>; coordCollision: boolean;
}

export interface EnterInvariantAudit {
    mapId: number; mapName: string; entry: number;
    checksInAnimation: boolean; checksChangeMusic: boolean; hasOwnLoadMap: boolean; selectorsRead: string[];
    invariants: { setsDogBreed: boolean; setsCurrency: boolean; setsPacified: boolean; setsMapPalette: boolean; setsMusicVolume: boolean; touchesPartySplit: boolean };
}

/** Inspect global scripts 0x00..0x38 to learn departure vs arrival side-effects from ROM bytes. */
export function inspectTransitionGlobals(rom: ScriptRom, maxGlobal = 0x38): Map<number, TransitionGlobalInfo> {
    const out = new Map<number, TransitionGlobalInfo>();
    for (let id = 0; id <= maxGlobal; id++) {
        let entry: number;
        try { entry = rom.globalScript(id); } catch { continue; }
        if (!rom.contains(entry)) continue;
        const w = vm.walk(rom, [entry], false);
        let stopsMusic = false;
        let startsMusic = false;
        let setsInAnimation = false;
        let enterDirection: number | null = null;
        let fadesOut = false;

        for (const ins of w.instructions.values() as Iterable<Instruction>) {
            if (ins.opcode === 0x59) stopsMusic = true;
            if (ins.opcode === 0x58) startsMusic = true;
            if (ins.opcode === 0x27) fadesOut = true;
            const f: Fact = vm.facts(ins);
            if (f.k === 'write' && f.area === 'save' && f.addr === 0x238D) {
                if (f.value === 0) startsMusic = true;
                else stopsMusic = true;
            } else if (f.k === 'write' && f.area === 'save' && f.addr === 0x238F && f.value !== null) {
                enterDirection = f.value;
            } else if (f.k === 'flag' && f.area === 'save' && f.addr === 0x22EB && (f.mask & 0x20) !== 0 && f.value !== 0) {
                setsInAnimation = true;
            }
        }
        const isPrepareRoomChange = setsInAnimation || (fadesOut && enterDirection !== null);
        out.set(id, {
            id,
            name: model.globalScriptName(id) || `global_0x${id.toString(16)}`,
            stopsMusic,
            startsMusic,
            setsInAnimation,
            enterDirection,
            fadesOut,
            isPrepareRoomChange,
        });
    }
    return out;
}

function selectorKey(writes: readonly SelectorWrite[]): string {
    return writes
        .slice()
        .sort((a, b) => a.addr - b.addr || (a.bit ?? -1) - (b.bit ?? -1))
        .map((w) => `${w.addr}:${w.bit ?? ''}=${w.value ?? '?'}`)
        .join(',');
}

/** Decompose every path in `pathList` that reaches a `0x22 load_map` instruction. */
export function decomposeExitPaths(
    meta: ScriptTriggerMeta,
    pathList: Step[][],
    globals: Map<number, TransitionGlobalInfo>,
): DecomposedExit[] {
    const out: DecomposedExit[] = [];
    const seen = new Set<string>();

    for (const path of pathList) {
        const guards: string[] = [];
        const sourcePreamble: string[] = [];
        const departure: string[] = [];
        const destinationPrep: string[] = [];
        const unknownPreOps: string[] = [];
        const selectorWrites: SelectorWrite[] = [];
        const prepareGlobals: number[] = [];
        let enterDirection: number | null = null;

        for (const { ins, fact } of path) {
            if (ins.opcode === 0x08 || ins.opcode === 0x09) {
                const condText = vm.printed(ins, {
                    memory: (a: number) => model.memoryName(a) || `0x${a.toString(16)}`,
                    flag: (a: number, m: number) => model.flagName(a, 31 - Math.clz32(m)) || `$${a.toString(16)}`,
                }).text;
                guards.push(condText);
                continue;
            }

            if (fact.k === 'changeMap' && fact.map !== null) {
                const line = `load_map(0x${fact.map.toString(16).padStart(2, '0')}, ${fact.x}, ${fact.y})`;
                destinationPrep.push(line);
                const sig = `${ins.address}:${fact.map}:${fact.x}:${fact.y}:${selectorKey(selectorWrites)}:${enterDirection ?? ''}`;
                if (!seen.has(sig)) {
                    seen.add(sig);
                    out.push({
                        sourceMap: meta.mapId,
                        sourceMapName: meta.mapName,
                        kind: meta.kind,
                        triggerIndex: meta.index,
                        ...(meta.rect ? { rect: meta.rect } : {}),
                        scriptEntry: meta.entry,
                        changeMapAt: ins.address,
                        targetMap: fact.map,
                        targetMapName: model.mapName(fact.map) || `room_0x${fact.map.toString(16)}`,
                        tileX: fact.x,
                        tileY: fact.y,
                        enterDirection,
                        prepareGlobals,
                        guards,
                        sourcePreamble,
                        departure,
                        destinationPrep,
                        unknownPreOps,
                        selectorWrites,
                        splitClean: unknownPreOps.length === 0,
                    });
                }
                break;
            }

            if (fact.k === 'call') {
                if (fact.global !== null) {
                    const info = globals.get(fact.global);
                    const gName = info?.name || model.globalScriptName(fact.global) || `global_0x${fact.global.toString(16)}`;
                    if (info?.isPrepareRoomChange) {
                        departure.push(`call_id(${gName})`);
                        prepareGlobals.push(fact.global);
                        if (info.enterDirection !== null) enterDirection = info.enterDirection;
                    } else if (info?.stopsMusic) {
                        departure.push(`call_id(${gName})`);
                    } else {
                        unknownPreOps.push(`call_id(${gName})`);
                    }
                } else {
                    // Local call was inlined by paths(); track nothing extra unless it failed to inline.
                    sourcePreamble.push(`call $${(ins.target ?? 0).toString(16)}`);
                }
                continue;
            }

            if (fact.k === 'start') {
                unknownPreOps.push(`call_async $${(ins.target ?? 0).toString(16)}`);
                continue;
            }

            if (ins.opcode === 0x27 || ins.opcode === 0x59) {
                departure.push(ins.spec.name || `op_0x${ins.opcode.toString(16)}`);
                continue;
            }

            if (fact.k === 'music') {
                destinationPrep.push(`music(${fact.index})`);
                continue;
            }

            if (fact.k === 'write') {
                if (fact.area !== 'save' || LOOT_CELLS.has(fact.addr)) {
                    sourcePreamble.push(`write ${fact.area} 0x${fact.addr.toString(16)}`);
                } else if (fact.addr === 0x238D) {
                    departure.push(`CHANGE_MUSIC = ${fact.value ?? '?'}`);
                } else if (fact.addr === 0x238F) {
                    if (fact.value !== null) enterDirection = fact.value;
                    destinationPrep.push(`TRANSITION_ENTER_DIRECTION = ${fact.value ?? '?'}`);
                } else if (HANDSHAKE_CELLS.has(fact.addr)) {
                    const name = model.memoryName(fact.addr) || `0x${fact.addr.toString(16)}`;
                    selectorWrites.push({ addr: fact.addr, name, value: fact.value });
                    destinationPrep.push(`${name} = ${fact.value ?? '?'}`);
                } else {
                    const name = model.memoryName(fact.addr) || `0x${fact.addr.toString(16)}`;
                    unknownPreOps.push(`${name} = ${fact.value ?? '?'}`);
                }
                continue;
            }

            if (fact.k === 'flag') {
                const bit = 31 - Math.clz32(fact.mask);
                if (fact.area !== 'save') {
                    sourcePreamble.push(`flag ${fact.area} 0x${fact.addr.toString(16)}:${bit}`);
                } else if (fact.addr === 0x22EB && bit === 5) {
                    destinationPrep.push(`IN_ANIMATION = ${fact.value ?? '?'}`);
                } else if (HANDSHAKE_FLAGS.has(`${fact.addr}:${bit}`)) {
                    const name = model.flagName(fact.addr, bit) || `$${fact.addr.toString(16)}:${bit}`;
                    selectorWrites.push({ addr: fact.addr, bit, name, value: fact.value });
                    destinationPrep.push(`${name} = ${fact.value ?? '?'}`);
                } else {
                    const name = model.flagName(fact.addr, bit) || `$${fact.addr.toString(16)}:${bit}`;
                    unknownPreOps.push(`${name} = ${fact.value ?? '?'}`);
                }
                continue;
            }

            if (fact.k === 'tilePair') {
                if (fact.area === 'save') unknownPreOps.push(`tilePair 0x${fact.xAddr.toString(16)}`);
                else sourcePreamble.push(`tilePair ${fact.area}`);
                continue;
            }

            if (isSourcePreambleOpcode(ins.opcode)) {
                sourcePreamble.push(ins.spec.name || `op_0x${ins.opcode.toString(16)}`);
            } else {
                unknownPreOps.push(ins.spec.name || `op_0x${ins.opcode.toString(16)}`);
            }
        }
    }

    return out;
}

function rectsAdjacent(a?: DecomposedExit['rect'], b?: DecomposedExit['rect']): boolean {
    if (!a || !b) return false;
    const dx = Math.max(0, Math.max(a.x1, b.x1) - Math.min(a.x2, b.x2));
    const dy = Math.max(0, Math.max(a.y1, b.y1) - Math.min(a.y2, b.y2));
    return dx <= 2 && dy <= 2;
}

/** Merge wide doorway trigger rects with identical destinations into logical exit_ids. */
export function groupWideDoorways(exits: readonly DecomposedExit[]): ExitGroup[] {
    const groups: Array<{ exits: DecomposedExit[]; targetSig: string }> = [];

    for (const ex of exits) {
        const targetSig = `${ex.sourceMap}:${ex.kind}:${ex.targetMap}:${ex.tileX}:${ex.tileY}:${ex.enterDirection ?? ''}:${selectorKey(ex.selectorWrites)}`;
        const match = groups.find((g) => g.targetSig === targetSig && g.exits.some((other) =>
            other.scriptEntry === ex.scriptEntry || rectsAdjacent(other.rect, ex.rect),
        ));
        if (match) match.exits.push(ex);
        else groups.push({ exits: [ex], targetSig });
    }

    return groups.map((g, i) => {
        const first = g.exits[0];
        const triggerIndices = [...new Set(g.exits.map((e) => e.triggerIndex))].sort((a, b) => a - b);
        const unknownPreOps = [...new Set(g.exits.flatMap((e) => e.unknownPreOps))];
        return {
            exitId: i,
            sourceMap: first.sourceMap,
            kind: first.kind,
            triggerIndices,
            targetMap: first.targetMap,
            tileX: first.tileX,
            tileY: first.tileY,
            enterDirection: first.enterDirection,
            selectorWrites: first.selectorWrites,
            splitClean: unknownPreOps.length === 0,
            unknownPreOps,
        };
    });
}

/** Deduplicate incoming arrivals into logical enter_ids and flag coordinate collisions. */
export function extractEntrances(exits: readonly DecomposedExit[]): EntranceCandidate[] {
    const byKey = new Map<string, EntranceCandidate>();
    let nextId = 0;

    for (const ex of exits) {
        const key = `${ex.targetMap}:${ex.tileX}:${ex.tileY}:${ex.enterDirection ?? ''}:${selectorKey(ex.selectorWrites)}`;
        let ent = byKey.get(key);
        if (!ent) {
            ent = {
                enterId: nextId++,
                targetMap: ex.targetMap,
                targetMapName: ex.targetMapName,
                tileX: ex.tileX,
                tileY: ex.tileY,
                enterDirection: ex.enterDirection,
                selectorWrites: ex.selectorWrites,
                sources: [],
                coordCollision: false,
            };
            byKey.set(key, ent);
        }
        if (!ent.sources.some((s) => s.sourceMap === ex.sourceMap && s.kind === ex.kind && s.triggerIndex === ex.triggerIndex)) {
            ent.sources.push({ sourceMap: ex.sourceMap, kind: ex.kind, triggerIndex: ex.triggerIndex });
        }
    }

    const list = [...byKey.values()];
    const coordCount = new Map<string, number>();
    for (const ent of list) {
        const ck = `${ent.targetMap}:${ent.tileX}:${ent.tileY}`;
        coordCount.set(ck, (coordCount.get(ck) ?? 0) + 1);
    }
    for (const ent of list) {
        if ((coordCount.get(`${ent.targetMap}:${ent.tileX}:${ent.tileY}`) ?? 0) > 1) {
            ent.coordCollision = true;
        }
    }
    return list;
}

/** Audit an enter script for transition handshake reads and cross-act invariants. */
export function auditEnterScript(profile: ScriptProfile): EnterInvariantAudit {
    const readMap = new Map(profile.memory.saveReads.map((r) => [r.addr, r]));
    const writeMap = new Map(profile.memory.saveWrites.map((w) => [w.addr, w]));
    const opSet = new Set(profile.opcodes.counts.map((c) => c.opcode));

    const checksInAnimation = readMap.get(0x22EB)?.bits.includes(5) ?? false;
    const checksChangeMusic = readMap.has(0x238D);
    const selectorsRead: string[] = [];

    for (const r of profile.memory.saveReads) {
        if (HANDSHAKE_CELLS.has(r.addr) && r.addr !== 0x238D && r.addr !== 0x238F) {
            selectorsRead.push(r.name);
        }
        for (const bit of r.bits) {
            if (HANDSHAKE_FLAGS.has(`${r.addr}:${bit}`) && !(r.addr === 0x22EB && bit === 5)) {
                const name = model.flagName(r.addr, bit) || `$${r.addr.toString(16)}:${bit}`;
                selectorsRead.push(name);
            }
        }
    }

    return {
        mapId: profile.meta.mapId,
        mapName: profile.meta.mapName,
        entry: profile.meta.entry,
        checksInAnimation,
        checksChangeMusic,
        hasOwnLoadMap: profile.reason === 'enter_redirect',
        selectorsRead: [...new Set(selectorsRead)],
        invariants: {
            setsDogBreed: writeMap.has(0x2443),
            setsCurrency: writeMap.has(0x2348),
            setsPacified: writeMap.has(0x23BF),
            setsMapPalette: writeMap.has(0x2437),
            setsMusicVolume: opSet.has(0x86),
            touchesPartySplit: writeMap.has(0x2261) || readMap.has(0x2261),
        },
    };
}
