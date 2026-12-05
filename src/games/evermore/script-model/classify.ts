// Ownership: pure script-reason classifier and structural profiler for Secret of Evermore room
// scripts. Extracts trigger metadata, entry guards, WRAM/object reads & writes, opcode/global
// usage, and inferred script purpose (loot, exit, cutscene, etc.). Pure: takes ScriptRom or decoded instructions.

import {
    Expression, Fact, Instruction, Names, SAVE_AREA, ScriptRom, TEMP_AREA, Term,
    constantValue, facts, tree, walk,
} from '../script-vm';
import { doorsOf, TransitionFacts } from './doors';
import { LOOT_CELLS, LootFacts, lootOf } from './loot';
import { flagName, globalScriptName, memoryName } from './names';
import { paths, Step } from './paths';

/** Verified inter-room handshake RAM addresses (16-bit offsets from SAVE_AREA). */
export const HANDSHAKE_CELLS = new Set<number>([
    0x234B, 0x234D, 0x234E, 0x2357, 0x2358, // HUT_HOUSE_TO_ENTER, CAVE_ENTRANCE/EXIT_ID, PYRAMID_LEVEL/SECTOR
    0x237B, 0x237D,                         // WINDWALKER_LOCATION, WINDWALKER_LOCATION_HELPER (MODE7_FLIGHT_STATUS_FLAG)
    0x238D, 0x238F, 0x24C3, 0x24FD, 0x2551, // CHANGE_MUSIC, ENTER_DIR, PIPE_DEST, DUCT_SECTOR, WARP_RETURN
]);

/** Verified inter-room handshake flags (`addr:bit`). */
export const HANDSHAKE_FLAGS = new Set<string>([
    `${0x22DD}:6`, `${0x22E5}:3`, `${0x22EB}:4`, `${0x22EB}:5`, // LOAD_EAST_CASTLE, WW_LANDING_..., quicksand handoff, IN_ANIMATION
    `${0x22EB}:6`, `${0x22EC}:4`, `${0x22F8}:2`, // DOORWAY_ARRIVAL, CASTLE_DOORWAY_ARRIVAL, DUCT_EXIT_ARRIVAL
]);

export const DEBUG_FLAG_ADDR = 0x22EB;
export const DEBUG_FLAG_BIT = 3;
const DEBUG_FLAG_ID = (DEBUG_FLAG_ADDR - SAVE_AREA) * 8 + DEBUG_FLAG_BIT;

/** Cross-act invariant RAM addresses and party-split flags. */
export const INVARIANT_CELLS = new Set<number>([0x2261, 0x2348, 0x23BF, 0x2437, 0x2443]);

/** Scripted camera focus/pan & transit registers (CAMERA_SCRIPTED_TARGET_X/Y, CAMERA_PAN_VELOCITY, TRANSIT_DEST_X/Y). */
export const SCENE_CAMERA_CELLS = new Set<number>([0x242B, 0x242D, 0x242F, 0x24A1, 0x24A3]);

/** Spawn modifier registers (NEXT_ENEMY_FOLLOWS_ENTITY) paired with entity spawn instructions. */
export const SPAWN_PARAM_CELLS = new Set<number>([0x2533]);

export const MARKET_ITEM_ID = 0x2463;
export const DIALOGUE_SELECTION_ADDR = 0x2545;
export const SNIFF_GLOBAL = 0x39;
export const CONTAINER_GLOBALS = new Set([0x3A, 0x3B]);
export const SHOP_GLOBALS = new Set([0x47, 0x48, 0x49, 0x4B, 0x50, 0x53, 0x54, 0x55]);
export const SAVE_GLOBALS = new Set([0x4D, 0x4E, 0x4F]);
export const DIALOGUE_GLOBALS = new Set([0x32, 0x33]);
export const TEXTBOX_GLOBALS = new Set([0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x09, 0x0A, 0x0B, 0x0D, 0x0E, 0x13, 0x18]);

export type ScriptKind = 'enter' | 'step-on' | 'b-trigger';
export type ScriptReason =
    | 'enter' | 'enter_redirect' | 'loot_sniff' | 'loot_container'
    | 'exit_door' | 'exit_conditional' | 'exit_special' | 'cutscene_transition'
    | 'cutscene' | 'shop_or_trade' | 'save_point' | 'dialog'
    | 'puzzle_or_switch' | 'noop' | 'other';

export interface ScriptTriggerMeta {
    mapId: number; mapName: string; kind: ScriptKind; index: number;
    scriptId?: number; rect?: { x1: number; y1: number; x2: number; y2: number }; entry: number;
}

export type MemoryWriteRole = 'handshake' | 'loot' | 'invariant' | 'progress' | 'other';
export interface SaveAccess { addr: number; name: string; bits?: number[]; role: MemoryWriteRole; values: Array<number | null>; }

export interface MemoryProfile {
    saveReads: Array<{ addr: number; name: string; bits: number[] }>;
    saveWrites: SaveAccess[];
    tempReads: number[]; tempWrites: number[]; localReads: number[]; localWrites: number[]; objectsMutated: number[];
}

export interface GuardProfile {
    characterGate: 'boy-only' | 'dog-only' | null;
    selectorGates: string[]; storyFlagGates: string[]; alreadyTakenFlag: string | null;
}

export interface OpcodeSummary {
    counts: Array<{ opcode: number; opcodeHex: string; name: string; count: number }>;
    tags: string[]; globalCalls: Array<{ id: number; name: string }>; localCalls: number[]; asyncStarts: number[];
}

export interface ScriptProfile {
    meta: ScriptTriggerMeta; reason: ScriptReason; confidence: 'high' | 'medium' | 'low'; evidence: string[];
    guards: GuardProfile; memory: MemoryProfile; opcodes: OpcodeSummary;
    transitions: TransitionFacts[]; loot: LootFacts[]; instructionCount: number; hasErrors: boolean;
}

export const OPCODE_TAGS: Record<number, string> = {
    0x21: 'transition', 0x22: 'transition',
    0x50: 'text', 0x51: 'text', 0x52: 'text', 0x54: 'text', 0x55: 'text', 0x5A: 'text', 0x5B: 'text', 0x80: 'text',
    0x6C: 'movement', 0x6D: 'movement', 0x6E: 'movement', 0x6F: 'movement', 0x73: 'movement', 0x9D: 'movement',
    0x74: 'movement', 0x75: 'movement', 0x76: 'movement', 0x77: 'movement',
    0x78: 'animation', 0x79: 'animation', 0x62: 'animation',
    0x3C: 'spawn', 0x9B: 'spawn', 0xA2: 'spawn', 0xBA: 'spawn', 0xC2: 'spawn',
    0x88: 'shop', 0x89: 'shop', 0x8A: 'shop',
    0x0A: 'currency', 0x0B: 'currency', 0x7C: 'currency', 0x7D: 'currency', 0x7E: 'currency',
    0x84: 'currency', 0x85: 'currency', 0x8E: 'currency', 0x8F: 'currency',
    0x8C: 'save_menu',
    0x30: 'audio', 0x31: 'audio', 0x32: 'audio', 0x33: 'audio', 0x58: 'audio', 0x59: 'audio', 0x86: 'audio', 0x87: 'audio',
    0x5C: 'object', 0x5D: 'object', 0x5E: 'object', 0x5F: 'object', 0x60: 'object', 0x61: 'object',
    0x81: 'cutscene_lock', 0x2A: 'freeze', 0x2B: 'freeze', 0x2C: 'freeze', 0x2D: 'freeze',
    0xBC: 'freeze', 0xBD: 'freeze', 0xBE: 'freeze', 0xBF: 'freeze', 0xC0: 'freeze', 0xC1: 'freeze',
    0x26: 'fade', 0x27: 'fade', 0x90: 'fade', 0x91: 'fade', 0x97: 'fade',
    0x99: 'mode7',
    0x92: 'combat', 0x93: 'combat', 0xBB: 'combat',
    0x63: 'alchemy', 0x9E: 'alchemy', 0xAC: 'alchemy',
};

const EXTRA_PREAMBLE_OPCODES = new Set([0x00, 0x04, 0x05, 0x20, 0x2E, 0x38, 0x39, 0x3A, 0x3B, 0x42, 0x43, 0x80, 0x9C, 0xA7, 0xA8, 0xB9]);
const PREAMBLE_TAGS = new Set(['text', 'movement', 'animation', 'spawn', 'audio', 'object', 'cutscene_lock', 'freeze', 'fade', 'mode7']);

/** Whether an opcode is pure source-room presentation, flow, or animation work before a transition. */
export function isSourcePreambleOpcode(opcode: number): boolean {
    if (EXTRA_PREAMBLE_OPCODES.has(opcode)) return true;
    const tag = OPCODE_TAGS[opcode];
    return tag !== undefined && PREAMBLE_TAGS.has(tag) && opcode !== 0x27 && opcode !== 0x59;
}

const SIDE_EFFECT_FACTS = new Set(['write', 'flag', 'tilePair', 'call', 'start', 'changeMap', 'spawn', 'text', 'music', 'sound']);
const SIDE_EFFECT_OPCODES = new Set([0x5C, 0x5D, 0x5E, 0x5F, 0x60, 0x61, 0x8C, 0x8A, 0x20, 0x42, 0x43, 0x99]);
const OBJECT_OPCODES = new Set([0x5C, 0x5D, 0x5E, 0x5F, 0x60, 0x61]);
const CUTSCENE_TEXT_OR_SCENE = new Set([0x6C, 0x6D, 0x6E, 0x6F, 0x73, 0x9D, 0x78, 0x79]);
const PUZZLE_OR_EFFECT_OPCODES = new Set([0x20, 0x42, 0x43, 0x92, 0x93, 0x94, 0x95, 0x9E, 0xAA, 0xAC, 0xB9, 0xBB]);

export function defaultClassifyNames(): Names {
    return {
        memory: (a: number) => memoryName(a) || `0x${a.toString(16)}`,
        flag: (a: number, m: number) => {
            const bit = 31 - Math.clz32(m);
            return flagName(a, bit) || `$${a.toString(16)}&0x${m.toString(16).padStart(2, '0')}`;
        },
        global: (id: number) => globalScriptName(id) || `global_0x${id.toString(16)}`,
    };
}

function exprTerms(ins: Instruction): Term[] {
    const out: Term[] = [];
    for (const o of ins.operands) {
        if (o.k === 'E') out.push(...o.expr.terms);
        else if (o.k === 'A') for (const e of o.args) out.push(...e.terms);
        else if (o.k === 'Z') for (const e of o.list) out.push(...e.terms);
    }
    return out;
}

function termAddr(t: Term): number {
    const base = t.spec.area === 'save' ? SAVE_AREA : t.spec.area === 'temp' ? TEMP_AREA : 0;
    return base + (t.spec.kind === 'flag' ? ((t.value ?? 0) >> 3) : (t.value ?? 0));
}

function classifyWriteRole(addr: number, bit?: number): MemoryWriteRole {
    if (LOOT_CELLS.has(addr)) return 'loot';
    if (HANDSHAKE_CELLS.has(addr)) return 'handshake';
    if (bit !== undefined && HANDSHAKE_FLAGS.has(`${addr}:${bit}`)) return 'handshake';
    if (INVARIANT_CELLS.has(addr)) return 'invariant';
    return 'progress';
}

export function detectCharacterGate(expr: Expression): 'boy-only' | 'dog-only' | null {
    const n = tree(expr);
    if (n.k !== 'binary' || (n.op !== '==' && n.op !== '!=')) return null;
    if (n.left.k !== 'value' || n.right.k !== 'value') return null;
    const a = n.left.term.spec.name;
    const b = n.right.term.spec.name;
    if (a !== 'active' && a !== 'script_owner' && b !== 'active' && b !== 'script_owner') return null;
    const who = a === 'boy' || a === 'dog' ? a : b === 'boy' || b === 'dog' ? b : null;
    if (!who) return null;
    if (n.op === '==') return who === 'boy' ? 'boy-only' : 'dog-only';
    return who === 'boy' ? 'dog-only' : 'boy-only';
}

/** True when a conditional branch tests the DEBUG flag ($7E:22EB bit 3). */
export function isDebugBranch(ins: Instruction): boolean {
    if ((ins.opcode !== 0x08 && ins.opcode !== 0x09) || ins.operands[0]?.k !== 'E') return false;
    return ins.operands[0].expr.terms.some((t) => t.spec.kind === 'flag' && t.spec.area === 'save' && t.value === DEBUG_FLAG_ID);
}

const PLAYER_TERMS = new Set(['boy', 'dog', 'active', 'inactive']);

/** True when 0x3F attach_script hooks a DAMAGE ($0100) or DEATH ($0200) handler onto a spawned boss/entity. */
export function isBossAttachScript(ins: Instruction): boolean {
    if (ins.opcode !== 0x3F || ins.operands[1]?.k !== 'u16' || (ins.operands[1].value & 0x0300) === 0) return false;
    if (ins.operands[0]?.k !== 'E' || constantValue(ins.operands[0].expr) !== null) return false;
    return !ins.operands[0].expr.terms.some((t) => t.spec.name !== undefined && PLAYER_TERMS.has(t.spec.name));
}

function extractGuards(instructions: Instruction[], loot: LootFacts[], names: Names): GuardProfile {
    let characterGate: GuardProfile['characterGate'] = null;
    const selectorGates = new Set<string>();
    const storyFlagGates = new Set<string>();

    for (const ins of instructions) {
        const f: Fact = facts(ins);
        if (SIDE_EFFECT_FACTS.has(f.k) || SIDE_EFFECT_OPCODES.has(ins.opcode)) break;
        if ((ins.opcode === 0x08 || ins.opcode === 0x09) && ins.operands[0]?.k === 'E') {
            const expr = ins.operands[0].expr;
            const charGate = detectCharacterGate(expr);
            if (charGate && !characterGate) characterGate = charGate;
            for (const t of expr.terms) {
                if (t.spec.area !== 'save') continue;
                const addr = termAddr(t);
                if (t.spec.kind === 'flag') {
                    const bit = (t.value ?? 0) & 7;
                    const label = names.flag?.(addr, 1 << bit) ?? `$${addr.toString(16)}:${bit}`;
                    if (HANDSHAKE_FLAGS.has(`${addr}:${bit}`)) selectorGates.add(label);
                    else storyFlagGates.add(label);
                } else if (t.spec.kind === 'read' && HANDSHAKE_CELLS.has(addr)) {
                    selectorGates.add(names.memory?.(addr) ?? `0x${addr.toString(16)}`);
                }
            }
        }
    }

    const firstLoot = loot.find((l) => l.checkFlag);
    const alreadyTakenFlag = firstLoot?.checkFlag
        ? (names.flag?.(firstLoot.checkFlag.addr, 1 << firstLoot.checkFlag.bit) ?? `$${firstLoot.checkFlag.addr.toString(16)}:${firstLoot.checkFlag.bit}`)
        : null;

    return { characterGate, selectorGates: [...selectorGates], storyFlagGates: [...storyFlagGates], alreadyTakenFlag };
}

function extractMemory(instructions: Instruction[], names: Names): MemoryProfile {
    const saveReads = new Map<number, { addr: number; name: string; bits: Set<number> }>();
    const saveWrites = new Map<number, { addr: number; name: string; bits: Set<number>; role: MemoryWriteRole; values: Array<number | null> }>();
    const tempReads = new Set<number>(), tempWrites = new Set<number>();
    const localReads = new Set<number>(), localWrites = new Set<number>();
    const objectsMutated = new Set<number>();

    const noteSaveRead = (addr: number, bit?: number) => {
        let entry = saveReads.get(addr);
        if (!entry) { entry = { addr, name: names.memory?.(addr) ?? `0x${addr.toString(16)}`, bits: new Set() }; saveReads.set(addr, entry); }
        if (bit !== undefined) entry.bits.add(bit);
    };
    const noteSaveWrite = (addr: number, bit: number | undefined, value: number | null) => {
        let entry = saveWrites.get(addr);
        if (!entry) { entry = { addr, name: names.memory?.(addr) ?? `0x${addr.toString(16)}`, bits: new Set(), role: classifyWriteRole(addr, bit), values: [] }; saveWrites.set(addr, entry); }
        if (bit !== undefined) entry.bits.add(bit);
        if (!entry.values.includes(value)) entry.values.push(value);
    };

    for (const ins of instructions) {
        for (const t of exprTerms(ins)) {
            if (t.spec.kind !== 'read' && t.spec.kind !== 'flag') continue;
            const addr = termAddr(t);
            const bit = t.spec.kind === 'flag' ? ((t.value ?? 0) & 7) : undefined;
            if (t.spec.area === 'save') noteSaveRead(addr, bit);
            else if (t.spec.area === 'temp') tempReads.add(addr);
            else if (t.spec.area === 'local') localReads.add(addr);
        }
        const f: Fact = facts(ins);
        if (f.k === 'write') {
            if (f.area === 'save') noteSaveWrite(f.addr, undefined, f.value);
            else if (f.area === 'temp') tempWrites.add(f.addr);
            else localWrites.add(f.addr);
        } else if (f.k === 'flag') {
            const bit = 31 - Math.clz32(f.mask);
            if (f.area === 'save') noteSaveWrite(f.addr, bit, f.value);
            else if (f.area === 'temp') tempWrites.add(f.addr);
            else localWrites.add(f.addr);
        } else if (f.k === 'tilePair') {
            for (const addr of [f.xAddr, f.yAddr]) {
                if (f.area === 'save') noteSaveWrite(addr, undefined, null);
                else if (f.area === 'temp') tempWrites.add(addr);
                else localWrites.add(addr);
            }
        }
        if (OBJECT_OPCODES.has(ins.opcode) && ins.operands[0]?.k === 'E') {
            const c = constantValue(ins.operands[0].expr);
            if (c !== null) objectsMutated.add(c);
        }
    }

    return {
        saveReads: [...saveReads.values()].sort((a, b) => a.addr - b.addr).map((r) => ({ addr: r.addr, name: r.name, bits: [...r.bits].sort((a, b) => a - b) })),
        saveWrites: [...saveWrites.values()].sort((a, b) => a.addr - b.addr).map((w) => ({
            addr: w.addr, name: w.name, ...(w.bits.size ? { bits: [...w.bits].sort((a, b) => a - b) } : {}), role: w.role, values: w.values,
        })),
        tempReads: [...tempReads].sort((a, b) => a - b),
        tempWrites: [...tempWrites].sort((a, b) => a - b),
        localReads: [...localReads].sort((a, b) => a - b),
        localWrites: [...localWrites].sort((a, b) => a - b),
        objectsMutated: [...objectsMutated].sort((a, b) => a - b),
    };
}

function summarizeOpcodes(instructions: Instruction[], names: Names): OpcodeSummary {
    const counts = new Map<number, { opcode: number; opcodeHex: string; name: string; count: number }>();
    const tags = new Set<string>(), globals = new Map<number, string>();
    const localCalls = new Set<number>(), asyncStarts = new Set<number>();

    for (const ins of instructions) {
        const cur = counts.get(ins.opcode);
        if (cur) cur.count++;
        else counts.set(ins.opcode, {
            opcode: ins.opcode, opcodeHex: `0x${ins.opcode.toString(16).padStart(2, '0')}`,
            name: ins.spec.name || `op_${ins.opcode.toString(16).padStart(2, '0')}`, count: 1,
        });
        const tag = OPCODE_TAGS[ins.opcode];
        if (tag) tags.add(tag);
        const f: Fact = facts(ins);
        if (f.k === 'call') {
            if (f.global !== null) {
                globals.set(f.global, names.global?.(f.global) ?? `global_0x${f.global.toString(16)}`);
                if (f.global === SNIFF_GLOBAL || CONTAINER_GLOBALS.has(f.global)) tags.add('loot');
                if (SHOP_GLOBALS.has(f.global)) tags.add('shop');
                if (SAVE_GLOBALS.has(f.global)) tags.add('save_menu');
                if (TEXTBOX_GLOBALS.has(f.global)) tags.add('text');
            } else if (ins.target !== null) localCalls.add(ins.target);
        } else if (f.k === 'start' && ins.target !== null) asyncStarts.add(ins.target);
    }

    return {
        counts: [...counts.values()].sort((a, b) => b.count - a.count || a.opcode - b.opcode),
        tags: [...tags].sort(),
        globalCalls: [...globals.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.id - b.id),
        localCalls: [...localCalls].sort((a, b) => a - b),
        asyncStarts: [...asyncStarts].sort((a, b) => a - b),
    };
}

function inferReason(
    meta: ScriptTriggerMeta, instructions: Instruction[], guards: GuardProfile,
    memory: MemoryProfile, opcodes: OpcodeSummary, transitions: TransitionFacts[],
): { reason: ScriptReason; confidence: 'high' | 'medium' | 'low'; evidence: string[] } {
    const tagSet = new Set(opcodes.tags);
    const globalIds = new Set(opcodes.globalCalls.map((g) => g.id));
    const opSet = new Set(opcodes.counts.map((c) => c.opcode));
    const writesAddr = (a: number) => memory.saveWrites.some((w) => w.addr === a);
    const hit = (reason: ScriptReason, confidence: 'high' | 'medium' | 'low', ev: string) => ({ reason, confidence, evidence: [ev] });

    if (meta.kind === 'enter') {
        return transitions.length > 0 || opSet.has(0x22)
            ? hit('enter_redirect', 'high', `enter script reaches load_map (${transitions.length} transitions)`)
            : hit('enter', 'high', 'room enter script');
    }
    if (globalIds.has(SNIFF_GLOBAL)) return hit('loot_sniff', 'high', 'calls global 0x39 (LOOT_NATURE)');
    if ([...CONTAINER_GLOBALS].some((id) => globalIds.has(id))) return hit('loot_container', 'high', 'calls global 0x3a/0x3b (gourd/pot/chest shared driver)');

    const hasWarpInRoom = opSet.has(0x21);
    if (transitions.length > 0 || opSet.has(0x22) || hasWarpInRoom) {
        const hasCutsceneSignal = opSet.has(0x81) || tagSet.has('text') || tagSet.has('spawn')
            || (instructions.some((i) => CUTSCENE_TEXT_OR_SCENE.has(i.opcode)) && (opSet.has(0x2E) || opSet.has(0x39) || opSet.has(0xA7) || opSet.has(0xA8)));
        if (hasCutsceneSignal) return hit('cutscene_transition', 'high', 'plays cutscene/dialog/movement before map change');
        if (meta.kind === 'b-trigger' || hasWarpInRoom || opSet.has(0x99)) {
            return hit('exit_special', 'high', opSet.has(0x99) ? 'mode7 flight transition' : hasWarpInRoom ? 'uses 0x21 restart_room_at' : 'B-button transition (duct/pipe/ladder/warp)');
        }
        const uniqueTargets = new Set(transitions.map((t) => `${t.mapId}:${t.x}:${t.y}`));
        if (uniqueTargets.size > 1 || guards.selectorGates.length > 0 || guards.storyFlagGates.length > 0) {
            return hit('exit_conditional', 'high', `${uniqueTargets.size} target(s), ${guards.selectorGates.length} selector gate(s), ${guards.storyFlagGates.length} flag gate(s)`);
        }
        return hit('exit_door', 'high', 'clean transition to single map coordinate');
    }

    if (opSet.has(0x8C) || [...SAVE_GLOBALS].some((id) => globalIds.has(id))) return hit('save_point', 'high', 'invokes save menu or save dialog global');
    if (tagSet.has('shop') || tagSet.has('currency') || writesAddr(MARKET_ITEM_ID)) return hit('shop_or_trade', 'high', 'uses shop/currency opcodes or MARKET_ITEM_ID');
    if (opSet.has(0x81) || tagSet.has('spawn') || tagSet.has('movement') || tagSet.has('animation')) {
        return hit('cutscene', opSet.has(0x81) || tagSet.has('spawn') || tagSet.has('text') ? 'high' : 'medium', 'locks cutscene, spawns NPCs, or scripts movement/animation without map change');
    }
    if (tagSet.has('text')) return hit('dialog', 'high', 'displays dialogue text without transition/shop/cutscene actors');
    if (memory.objectsMutated.length > 0 || memory.saveWrites.length > 0 || instructions.some((i) => PUZZLE_OR_EFFECT_OPCODES.has(i.opcode))) {
        return hit('puzzle_or_switch', 'medium', 'mutates room objects, save WRAM, or party/combat state');
    }
    if (instructions.length <= 1 && (instructions.length === 0 || instructions[0].opcode === 0x00)) return hit('noop', 'high', 'empty or bare return');
    return hit('other', 'low', 'no transition, loot, dialog, cutscene, shop, or state mutation matched');
}

/** Classify a script from pre-decoded instructions and paths (ROM-free for unit tests). */
export function classifyInstructions(
    meta: ScriptTriggerMeta,
    instructions: Instruction[],
    pathList: Step[][],
    names: Names = defaultClassifyNames(),
    hasErrors = false,
): ScriptProfile {
    const transitions: TransitionFacts[] = doorsOf(pathList);
    const loot: LootFacts[] = lootOf(pathList);
    const guards = extractGuards(instructions, loot, names);
    const memory = extractMemory(instructions, names);
    const opcodes = summarizeOpcodes(instructions, names);
    const { reason, confidence, evidence } = inferReason(meta, instructions, guards, memory, opcodes, transitions);
    return { meta, reason, confidence, evidence, guards, memory, opcodes, transitions, loot, instructionCount: instructions.length, hasErrors };
}

/** Walk a ROM script (following local calls and async starts, not shared global drivers) and classify it. */
export function classifyRomScript(rom: ScriptRom, meta: ScriptTriggerMeta, names: Names = defaultClassifyNames()): ScriptProfile {
    const seenScripts = new Set<number>([meta.entry]);
    const instructions = new Map<number, Instruction>();
    let hasErrors = false;
    const queue = [meta.entry];
    while (queue.length) {
        const entry = queue.pop()!;
        const w = walk(rom, [entry], false);
        if (w.errors.size > 0) hasErrors = true;
        for (const [addr, ins] of w.instructions) {
            if (!instructions.has(addr)) instructions.set(addr, ins);
            const f: Fact = facts(ins);
            const isLocalSub = (f.k === 'call' && f.global === null) || f.k === 'start';
            if (isLocalSub && ins.target !== null && !seenScripts.has(ins.target) && rom.contains(ins.target)) {
                seenScripts.add(ins.target);
                queue.push(ins.target);
            }
        }
    }
    const sorted = [...instructions.values()].sort((a, b) => a.address - b.address);
    const pathResult = paths(rom, meta.entry);
    return classifyInstructions(meta, sorted, pathResult.paths, names, hasErrors);
}
