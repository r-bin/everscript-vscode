// Ownership: per-instruction usage classification for Secret of Evermore scripts.
// Maps individual instructions (and optional door-transition path phases) to human-readable
// usage tags so script viewers and randomizer audits see what every line does. Pure.

import { Fact, Instruction, Names, ScriptRom, decodeAt, facts } from '../script-vm';
import { LOOT_CELLS } from './loot';
import {
    CONTAINER_GLOBALS, DIALOGUE_GLOBALS, DIALOGUE_SELECTION_ADDR, HANDSHAKE_CELLS, HANDSHAKE_FLAGS, INVARIANT_CELLS,
    MARKET_ITEM_ID, OPCODE_TAGS, SAVE_GLOBALS, SCENE_CAMERA_CELLS, SHOP_GLOBALS, SNIFF_GLOBAL, SPAWN_PARAM_CELLS, TEXTBOX_GLOBALS,
    defaultClassifyNames, detectCharacterGate, isBossAttachScript, isDebugBranch, type ScriptKind, type ScriptReason,
} from './classify';
import type { DecomposedExit, DoorPhase, TransitionGlobalInfo } from './transition-audit';

export const REASON_LABELS: Record<ScriptReason, string> = {
    enter: 'Room enter', enter_redirect: 'Enter redirect', loot_sniff: 'Sniff spot', loot_container: 'Gourd / chest',
    exit_door: 'Exit door', exit_conditional: 'Conditional exit', exit_special: 'Special exit', cutscene_transition: 'Cutscene exit',
    cutscene: 'Cutscene', shop_or_trade: 'Shop / trade', save_point: 'Save point', dialog: 'Dialog',
    puzzle_or_switch: 'Puzzle / switch', noop: 'No-op', other: 'Other',
};

export function reasonToRole(reason: ScriptReason): string | null {
    switch (reason) {
        case 'enter': case 'enter_redirect': return 'init';
        case 'exit_door': case 'exit_conditional': case 'exit_special': case 'cutscene_transition': return 'exit';
        case 'loot_container': return 'loot';
        case 'loot_sniff': return 'sniff';
        case 'cutscene': return 'cutscene';
        case 'dialog': return 'dialog';
        case 'shop_or_trade': return 'shop';
        case 'save_point': return 'save';
        case 'puzzle_or_switch': return 'puzzle';
        default: return null;
    }
}

export type LineCategory =
    | 'debug' | 'guard' | 'departure' | 'destination_prep' | 'handshake' | 'invariant' | 'camera'
    | 'boss' | 'loot' | 'spawn' | 'dialog' | 'scene' | 'object' | 'audio' | 'shop' | 'save'
    | 'combat' | 'progress' | 'flow' | 'temp' | 'unknown_pre_op' | 'other';

export interface LineUsage {
    category: LineCategory;
    label: string;
    detail: string;
    doorPhase?: DoorPhase;
}

const BOUND_START = 0x23E9;
const BOUND_END = 0x23ED;
const FLOW_OPCODES = new Set([0x00, 0x04, 0x05, 0x20, 0x2E, 0x38, 0x39, 0x3A, 0x3B, 0xA7, 0xA8]);

const PHASE_PRIORITY: Record<DoorPhase, number> = {
    unknown_pre_op: 5,
    destination_prep: 4,
    departure: 3,
    guard: 2,
    source_preamble: 1,
};

function make(category: LineCategory, label: string, detail: string, doorPhase?: DoorPhase): LineUsage {
    return doorPhase ? { category, label, detail, doorPhase } : { category, label, detail };
}

/** Classify a single decoded instruction by its semantic role in a script. */
export function classifyInstruction(
    ins: Instruction,
    opts?: { kind?: ScriptKind; globals?: Map<number, TransitionGlobalInfo>; names?: Names },
): LineUsage {
    const names = opts?.names ?? defaultClassifyNames();
    const kind = opts?.kind;
    const f: Fact = facts(ins);

    if (ins.opcode === 0x08 || ins.opcode === 0x09) {
        if (isDebugBranch(ins)) return make('debug', 'debug', 'Debug-only branch guard (DEBUG flag $7E:22EB:3)');
        const expr = ins.operands[0]?.k === 'E' ? ins.operands[0].expr : null;
        const gate = expr ? detectCharacterGate(expr) : null;
        if (gate) return make('guard', 'guard', `Character gate (${gate})`);
        return make('guard', 'guard', 'Conditional branch / entry guard');
    }

    if (f.k === 'changeMap' || ins.opcode === 0x21) {
        return make('destination_prep', 'load map', f.k === 'changeMap' && f.map !== null
            ? `Load room 0x${f.map.toString(16).padStart(2, '0')} at (${f.x}, ${f.y})`
            : 'Room transition / restart');
    }

    if (f.k === 'tilePair' && f.area === 'save' && (f.xAddr === BOUND_START || f.xAddr === BOUND_END)) {
        return make('camera', 'camera', f.xAddr === BOUND_START ? 'Set camera start bounds' : 'Set camera end bounds');
    }

    if (f.k === 'call') {
        if (f.global !== null) {
            const gName = opts?.globals?.get(f.global)?.name || names.global?.(f.global) || `global_0x${f.global.toString(16)}`;
            if (f.global === SNIFF_GLOBAL) return make('loot', 'sniff', `Calls ${gName} (sniff driver)`);
            if (CONTAINER_GLOBALS.has(f.global)) return make('loot', 'loot', `Calls ${gName} (container driver)`);
            if (SHOP_GLOBALS.has(f.global)) return make('shop', 'shop', `Calls ${gName}`);
            if (SAVE_GLOBALS.has(f.global)) return make('save', 'save', `Calls ${gName}`);
            if (TEXTBOX_GLOBALS.has(f.global) || DIALOGUE_GLOBALS.has(f.global)) return make('dialog', 'dialog', `Calls ${gName}`);
            const info = opts?.globals?.get(f.global);
            if (info?.isPrepareRoomChange) {
                const dir = info.enterDirection !== null ? `, dir=${info.enterDirection}` : '';
                return make('departure', 'departure', `Transition helper ${gName} (sets IN_ANIMATION${dir})`);
            }
            if (info?.stopsMusic) return make('departure', 'departure', `Transition helper ${gName} (fade/music stop)`);
            if (info?.startsMusic) return make('audio', 'audio', `Starts music (${gName})`);
            return make('flow', 'call', `Calls global ${gName}`);
        }
        return make('flow', 'call', `Calls local script $${(ins.target ?? 0).toString(16)}`);
    }

    if (ins.opcode === 0x27 || ins.opcode === 0x59) {
        return make('departure', 'departure', ins.opcode === 0x27 ? 'Fade out screen' : 'Stop music for transition');
    }

    if (f.k === 'music' || ins.opcode === 0x58) {
        return kind && kind !== 'enter'
            ? make('destination_prep', 'dest prep', `Start room music (${f.k === 'music' ? f.index : ''})`)
            : make('audio', 'audio', 'Start music track');
    }

    if (ins.opcode === 0x86) return make('invariant', 'invariant', 'Set music volume (enter-script invariant)');

    if (f.k === 'write' || f.k === 'flag' || f.k === 'tilePair') {
        if (f.area !== 'save') return make('temp', 'temp', `Writes ${f.area} scratch memory`);
        const addr = f.k === 'tilePair' ? f.xAddr : f.addr;
        const bit = f.k === 'flag' ? (31 - Math.clz32(f.mask)) : undefined;
        const label = f.k === 'flag'
            ? (names.flag?.(addr, f.mask) ?? `$${addr.toString(16)}:${bit}`)
            : (names.memory?.(addr) ?? `0x${addr.toString(16)}`);
        if (LOOT_CELLS.has(addr)) return make('loot', 'loot', `Stages loot mailbox ${label}`);
        if (addr === 0x238D) {
            return kind && kind !== 'enter'
                ? make('departure', 'departure', `Writes ${label} for departure`)
                : make('handshake', 'handshake', `Writes ${label}`);
        }
        if (addr === 0x238F || (addr === 0x22EB && bit === 5) || HANDSHAKE_CELLS.has(addr) || (bit !== undefined && HANDSHAKE_FLAGS.has(`${addr}:${bit}`))) {
            return make('handshake', 'handshake', `Transition handshake ${label}`);
        }
        if (INVARIANT_CELLS.has(addr)) return make('invariant', 'invariant', `Cross-act invariant ${label}`);
        if (SCENE_CAMERA_CELLS.has(addr)) return make('scene', 'scene', `Scripted camera pan ${label}`);
        if (SPAWN_PARAM_CELLS.has(addr)) return make('spawn', 'spawn', `Spawn parameter ${label}`);
        if (addr === MARKET_ITEM_ID) return make('shop', 'shop', `Writes ${label}`);
        if (addr === DIALOGUE_SELECTION_ADDR) return make('dialog', 'dialog', `Stores dialogue choice ${label}`);
        return make('progress', 'state', `Mutates save state ${label}`);
    }

    if (f.k === 'spawn') return make('spawn', 'spawn', `Spawn entity (${f.spawner ? 'spawner' : 'actor'})`);
    if (f.k === 'text') return make('dialog', 'dialog', 'Display dialog text');

    if (isBossAttachScript(ins)) return make('boss', 'boss', 'Attaches boss damage/death script');

    const tag = OPCODE_TAGS[ins.opcode];
    if (tag === 'text') return make('dialog', 'dialog', 'Dialog / text UI operation');
    if (tag === 'spawn') return make('spawn', 'spawn', 'Spawn / entity lifecycle');
    if (tag === 'object') return make('object', 'object', 'Mutate room object state');
    if (tag === 'shop' || tag === 'currency') return make('shop', 'shop', 'Shop / currency operation');
    if (tag === 'save_menu') return make('save', 'save', 'Save menu operation');
    if (tag === 'mode7') return make('scene', 'mode7', 'Mode 7 flight / scene');
    if (tag === 'combat' || tag === 'alchemy') return make('combat', tag, `${tag} operation`);
    if (tag === 'audio') return make('audio', 'audio', 'Audio / sound effect');
    if (tag === 'cutscene_lock' || tag === 'movement' || tag === 'animation' || tag === 'freeze' || tag === 'fade') {
        return make('scene', 'scene', `Presentation / ${tag}`);
    }
    if (f.k === 'start' || FLOW_OPCODES.has(ins.opcode)) return make('flow', 'flow', 'Control flow / wait / yield');
    return make('other', 'other', ins.spec.name || `op_0x${ins.opcode.toString(16)}`);
}

const PHASE_META: Record<Exclude<DoorPhase, 'source_preamble'>, { category: LineCategory; label: string }> = {
    unknown_pre_op: { category: 'unknown_pre_op', label: 'unknown!' },
    destination_prep: { category: 'destination_prep', label: 'dest prep' },
    departure: { category: 'departure', label: 'departure' },
    guard: { category: 'guard', label: 'guard' },
};

/** Classify every instruction address in a script, merging semantic tags with door-transition path phases. */
export function classifyScriptLines(
    rom: ScriptRom,
    addresses: Iterable<number>,
    opts?: {
        kind?: ScriptKind;
        globals?: Map<number, TransitionGlobalInfo>;
        exitPaths?: readonly DecomposedExit[];
        names?: Names;
    },
): Map<number, LineUsage> {
    const phaseByAddr = new Map<number, { phase: DoorPhase; details: string[] }>();
    for (const ex of opts?.exitPaths ?? []) {
        for (const lp of ex.linePhases) {
            const cur = phaseByAddr.get(lp.addr);
            if (!cur || PHASE_PRIORITY[lp.phase] > PHASE_PRIORITY[cur.phase]) {
                phaseByAddr.set(lp.addr, { phase: lp.phase, details: [lp.detail] });
            } else if (PHASE_PRIORITY[lp.phase] === PHASE_PRIORITY[cur.phase] && !cur.details.includes(lp.detail)) {
                cur.details.push(lp.detail);
            }
        }
    }

    const out = new Map<number, LineUsage>();
    for (const addr of addresses) {
        if (addr < 0 || out.has(addr)) continue;
        let ins: Instruction;
        try { ins = decodeAt(rom, addr); } catch { continue; }
        let usage = classifyInstruction(ins, opts);
        const phaseInfo = phaseByAddr.get(addr);
        if (phaseInfo) {
            const detailList = phaseInfo.details.join('; ');
            if (phaseInfo.phase === 'source_preamble') {
                usage = { ...usage, doorPhase: 'source_preamble', detail: `${usage.detail} (source preamble)` };
            } else if (phaseInfo.phase === 'guard' && usage.category === 'debug') {
                usage = { ...usage, doorPhase: 'guard', detail: `${usage.detail} (${detailList})` };
            } else {
                const pm = PHASE_META[phaseInfo.phase];
                const prefix = phaseInfo.phase === 'unknown_pre_op'
                    ? 'Unknown pre-transition op (blocks clean door split): '
                    : `Door ${phaseInfo.phase.replace('_', ' ')}: `;
                const preserveRich = phaseInfo.phase === 'unknown_pre_op'
                    && (usage.category === 'dialog' || usage.category === 'scene' || usage.category === 'spawn'
                        || usage.category === 'loot' || usage.category === 'shop' || usage.category === 'save'
                        || usage.category === 'object' || usage.category === 'debug' || usage.category === 'audio'
                        || usage.category === 'camera' || usage.category === 'invariant' || usage.category === 'handshake'
                        || usage.category === 'flow' || usage.category === 'temp' || usage.category === 'other');
                usage = preserveRich
                    ? { category: usage.category, label: usage.label, detail: prefix + detailList, doorPhase: phaseInfo.phase }
                    : { category: pm.category, label: pm.label, detail: prefix + detailList, doorPhase: phaseInfo.phase };
            }
        }
        out.set(addr, usage);
    }
    return out;
}
