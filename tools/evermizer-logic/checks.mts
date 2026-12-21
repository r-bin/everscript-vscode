// Where each row of an Evermizer spoiler log is in the world: a room and a spot in it.
// The log says what each place holds; the ROM's own scripts and spawns say where the place is
// (docs/door-randomizer/evermizer-logic.md §4.3). Nothing here is taken from Evermizer's data.

import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alignGourds } from './gourds.mts';
import type { EvermizerLog, Rect, Spot } from './types.mts';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const vm = require(join(ROOT, 'dist/games/evermore/script-vm'));
const model = require(join(ROOT, 'dist/games/evermore/script-model'));

export type CheckKind = 'gourd' | 'boss' | 'alchemist';

/** One log row placed in the world. `room` null when the tool could not place it. */
export interface Check {
    kind: CheckKind;
    row: number;
    place: string;
    item: string;
    room: number | null;
    spot: Spot | null;
    /** The trigger that gives it, when it is one (gourds). */
    rect?: Rect | null;
    /** How the place was found, for the report. */
    how: string;
    confidence: 'measured' | 'picked' | 'unplaced';
}

/**
 * The boss rows of a v051 log, by row number: the enemy our spawn decoder names in the fight room
 * (script-model names), and that room. `picked` rows were chosen by hand among several rooms
 * spawning the enemy and want an in-game check (evermizer-logic.md §5).
 */
const BOSSES_V051: Record<number, { enemy: string; room: number; picked?: string }> = {
    0: { enemy: 'THRAXX_HEART', room: 0x18 },
    1: { enemy: 'THRAXX2_HEART', room: 0x18 },
    2: { enemy: 'LIZARD_BLACK', room: 0x27 },
    3: { enemy: 'RAPTOR_GREEN', room: 0x35, picked: 'raptors spawn in the caves hub; which cave is the fight unchecked' },
    4: { enemy: 'SALABOG', room: 0x01 },
    5: { enemy: 'VIGOR', room: 0x1d },
    6: { enemy: 'MEGATAUR', room: 0x2a },
    7: { enemy: 'RIMSALA_GOLD', room: 0x58 },
    8: { enemy: 'AQUAGOTH_ENTITY', room: 0x6d },
    9: { enemy: 'BOY_BLACK', room: 0x1f },
    10: { enemy: 'FORESTDRAKE', room: 0x20 },
    11: { enemy: 'VERMINATOR', room: 0x5e },
    12: { enemy: 'TINY', room: 0x57, picked: 'Tiny also spawns in Nobilia (0x08, 0x1c, 0x1e); the basement is the fight' },
    13: { enemy: 'MUNGOLA_ENTITY', room: 0x77 },
    14: { enemy: 'PYRAMID_GUARDIAN_1', room: 0x06, picked: 'Sons of Anhur also spawn inside the pyramid (0x55, 0x56)' },
    15: { enemy: 'LIZARD_BLACK', room: 0x3b },
    16: { enemy: 'MAGMAR', room: 0x3f },
    17: { enemy: 'MONK', room: 0x2b, picked: 'Mad Monks spawn in six rooms; the Halls outside is a guess' },
    18: { enemy: 'FOOTKNIGHT', room: 0x19 },
};

/** Learned-formula bits: `$2258` bit 0 upward, one per formula (knowledge wram/ALCHEMY_KNOWN_FLAGS). */
const FORMULA_FLAGS = 0x2258;
const FORMULA_FLAG_END = 0x225c;

/** Opcodes that hand an NPC its talk script by id: spawn with script (0x3d, 0x3f) and attach (0x51, 0x52). */
const TALK_OPCODES = new Set([0x3d, 0x3f, 0x51, 0x52]);

const tileOf = (x8: number, y8: number): Spot => ({ x: x8 >> 1, y: y8 >> 1 });

function spawnsOf(bytes: Uint8Array, room: number): Array<{ name: string; x: number; y: number; at: number }> {
    const m = model.buildRoomScriptModel(bytes, room);
    return [m.enter, ...m.stepOn, ...m.bTrigger].flatMap((s: { spawns: never[] }) => s.spawns);
}

function bossChecks(log: EvermizerLog, bytes: Uint8Array): Check[] {
    return (log.tables.bosses ?? []).map((row) => {
        const known = log.version === 'v051' ? BOSSES_V051[row.index] : undefined;
        const base = { kind: 'boss' as const, row: row.index, place: row.place, item: row.values[0] ?? '' };
        if (!known) return { ...base, room: null, spot: null, how: `no boss table for ${log.version}`, confidence: 'unplaced' as const };
        const spawn = spawnsOf(bytes, known.room).find((s) => s.name === known.enemy);
        return {
            ...base, room: known.room, spot: spawn ? tileOf(spawn.x, spawn.y) : null,
            how: spawn ? `spawns ${known.enemy}${known.picked ? `; ${known.picked}` : ''}` : `${known.enemy} not spawned in this ROM's room`,
            confidence: known.picked ? 'picked' as const : 'measured' as const,
        };
    });
}

/** Where a formula is learned; rank 0 an NPC's talk script, 1 a trigger, 2 an enter script, 3 an attach elsewhere. */
interface Setter { room: number; spot: Spot | null; rect: Rect | null; how: string; rank: number }

/** Every script that sets a learned-formula bit, and the rooms (with a spot) that run it. */
function formulaSetters(bytes: Uint8Array): Map<number, Array<Setter>> {
    const rom = new vm.ScriptRom(bytes);
    const writes = new Map<number, number>(); // instruction → bit
    const seen = new Set<number>();
    for (const entry of vm.allEntries(rom)) {
        for (const ins of vm.walk(rom, [entry], true).instructions.values()) {
            if (seen.has(ins.address)) continue;
            seen.add(ins.address);
            const f = vm.facts(ins);
            if (f.k === 'flag' && f.area === 'save' && f.value === 1 && f.addr >= FORMULA_FLAGS && f.addr <= FORMULA_FLAG_END) {
                writes.set(ins.address, (f.addr - FORMULA_FLAGS) * 8 + 31 - Math.clz32(f.mask));
            }
        }
    }
    // A talk script: a pointer-table script an NPC spawn (or attach) names by its id.
    const idsOf = new Map<number, number[]>();
    for (const off of rom.tableOffsets()) {
        const e = rom.triggerScript(off);
        if (!rom.contains(e)) continue;
        const w = vm.walk(rom, [e], true);
        for (const at of writes.keys()) if (w.instructions.has(at)) (idsOf.get(at) ?? idsOf.set(at, []).get(at)!).push(off);
    }
    // Writes some room's own scripts reach: their talk-script ids are not searched for.
    const direct = new Set<number>();
    for (let room = 0; room < vm.roomCount(rom); room++) {
        let rs;
        try { rs = vm.roomScripts(rom, room); } catch { continue; }
        for (const e of [rs.enter, ...rs.triggers.map((t: { script: number }) => t.script)]) {
            if (e === null || !rom.contains(e)) continue;
            const w = vm.walk(rom, [e], true);
            for (const at of writes.keys()) if (w.instructions.has(at)) direct.add(at);
        }
    }
    const out = new Map<number, Array<Setter>>();
    const add = (bit: number, v: Setter): void => {
        const l = out.get(bit) ?? out.set(bit, []).get(bit)!;
        if (!l.some((x) => x.room === v.room && x.how === v.how)) l.push(v);
    };
    for (let room = 0; room < vm.roomCount(rom); room++) {
        let rs;
        try { rs = vm.roomScripts(rom, room); } catch { continue; }
        const origin = { x: rs.originX, y: rs.originY };
        const spawns = spawnsOf(bytes, room);
        const sources: Array<[number | null, Rect | null, string]> = [[rs.enter, null, 'enter script']];
        rs.triggers.forEach((t: { kind: string; script: number; x1: number; y1: number; x2: number; y2: number }) =>
            sources.push([t.script, { x1: t.x1 - origin.x, y1: t.y1 - origin.y, x2: t.x2 - origin.x, y2: t.y2 - origin.y }, `${t.kind} trigger`]));
        for (const [entry, rect, what] of sources) {
            if (entry === null || !rom.contains(entry)) continue;
            const w = vm.walk(rom, [entry], true);
            for (const [at, bit] of writes) if (w.instructions.has(at)) add(bit, { room, spot: null, rect, rank: rect ? 1 : 2, how: `${what} sets the bit` });
            for (const ins of w.instructions.values()) {
                if (!TALK_OPCODES.has(ins.opcode)) continue;
                for (const op of ins.operands ?? []) {
                    if (op.value === undefined) continue;
                    for (const [at, bit] of writes) {
                        if (direct.has(at) || !idsOf.get(at)?.includes(op.value)) continue;
                        const spawn = spawns.find((s) => s.at === ins.address);
                        const npc = ins.opcode === 0x3d || ins.opcode === 0x3f;
                        add(bit, {
                            room, spot: spawn ? tileOf(spawn.x, spawn.y) : null, rect: spawn ? null : rect, rank: npc ? 0 : 3,
                            how: npc ? `an NPC spawned by the ${what} talks` : `talk script attached by the ${what}`,
                        });
                    }
                }
            }
        }
    }
    return out;
}

function alchemistChecks(log: EvermizerLog, vanilla: Uint8Array): Check[] {
    const setters = formulaSetters(vanilla);
    const idOf = new Map(log.formulas.map((f) => [f.formula, f.index]));
    return (log.tables.alchemists ?? []).map((row) => {
        const base = { kind: 'alchemist' as const, row: row.index, place: row.place, item: row.values[0] ?? '' };
        const bit = idOf.get(row.place);
        const at = bit === undefined ? undefined : setters.get(bit);
        if (!at?.length) return { ...base, room: null, spot: null, how: `no script sets formula ${bit ?? '?'}'s learned bit`, confidence: 'unplaced' as const };
        // An NPC spawn is the alchemist; an attach elsewhere is a reuse of the talk script.
        const best = [...at].sort((a, b) => a.rank - b.rank)[0];
        const others = at.filter((x) => x !== best).map((x) => `0x${x.room.toString(16)}`);
        return {
            ...base, room: best.room, spot: best.spot ?? (best.rect ? { x: best.rect.x1, y: best.rect.y1 } : null),
            how: `formula ${bit}: ${best.how}${others.length ? `; also run in ${others.join(', ')}` : ''}`,
            confidence: others.length && best.rank > 0 ? 'picked' as const : 'measured' as const,
        };
    });
}

/** All rows of the log, each placed: gourds by aligning the ROM's pickups, bosses by spawn, alchemists by formula bit. */
export function placeChecks(log: EvermizerLog, evermizerRom: Uint8Array, vanillaRom: Uint8Array): Check[] {
    return [...alignGourds(log, evermizerRom), ...bossChecks(log, evermizerRom), ...alchemistChecks(log, vanillaRom)];
}
