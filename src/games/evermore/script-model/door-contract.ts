// Ownership: the door contract — for one transition, which part of its script stays with the exit,
// which part must run for the entrance whatever exit leads there, and which state the entrance's
// room reads that no command of the arrival sets (docs/door-randomizer/door-contract.md). Pure.
//
// Meaning comes from script-vm facts (addresses), never from instruction text. The cross-act
// hygiene the door randomizer prepends (tools/door-randomizer/chaos.mts) is `arrivalHygieneOps`.

import type { Fact } from '../script-vm/facts';
import type {
    ContractItem, ContractKey, ContractLine, DoorCompat, DoorContract, DoorVerdict,
} from './door-contract-types';
import type { EdgeExitScript, WorldEdge, WorldNode } from './world-graph-types';

/** Save-area cells an arrival owns ($7E bank). */
export const ARRIVAL_CELL = {
    IN_ANIMATION: 0x22EB, IN_ANIMATION_BIT: 5,
    CURRENCY: 0x2348,      // u8: $2349 is AMMO_SELECTED_TYPE
    CHANGE_MUSIC: 0x238D,  // u16
    ENTER_DIR: 0x238F,     // u16
    PACIFIED: 0x23BF,      // u16
    MAP_PALETTE: 0x2437,   // u16
    DOG_FORM: 0x2443,      // u16
} as const;

/** DOG_FORM_REQUEST value per act. */
export const ACT_DOG_FORM: Readonly<Record<string, number>> = { Prehistoria: 2, Antiqua: 6, Gothica: 8, Podunk: 10, Omnitopia: 12 };
/** CURRENCY_CURRENT value per act (u8). */
export const ACT_CURRENCY: Readonly<Record<string, number>> = { Prehistoria: 0, Antiqua: 3, Gothica: 6, Omnitopia: 9 };
const DOG_NAME: Record<number, string> = { 2: 'Wolf', 6: 'Greyhound', 8: 'Poodle', 10: 'Podunk', 12: 'Toaster' };
const CURRENCY_NAME: Record<number, string> = { 0: 'Talons', 3: 'Jewels', 6: 'Gold', 9: 'Credits' };

/** What an arrival's own prep already writes. */
export interface ArrivalWrites {
    hasEnterDir: boolean; hasChangeMusic: boolean; hasMusicVolume: boolean; hasMapPalette: boolean;
    hasDogForm: boolean; hasCurrency: boolean; hasPacified: boolean;
}
export const noArrivalWrites = (): ArrivalWrites => ({
    hasEnterDir: false, hasChangeMusic: false, hasMusicVolume: false, hasMapPalette: false,
    hasDogForm: false, hasCurrency: false, hasPacified: false,
});

/** Record what one prep instruction writes (`opcode` for the music ops, which have no write fact). */
export function noteArrivalWrite(w: ArrivalWrites, opcode: number, f: Fact): void {
    if (opcode === 0x59) w.hasChangeMusic = true;
    if (opcode === 0x86) w.hasMusicVolume = true;
    if (f.k !== 'write' || f.area !== 'save') return;
    if (f.addr === ARRIVAL_CELL.ENTER_DIR) w.hasEnterDir = true;
    if (f.addr === ARRIVAL_CELL.CHANGE_MUSIC) w.hasChangeMusic = true;
    if (f.addr === ARRIVAL_CELL.MAP_PALETTE) w.hasMapPalette = true;
    if (f.addr === ARRIVAL_CELL.DOG_FORM) w.hasDogForm = true;
    if (f.addr === ARRIVAL_CELL.CURRENCY) w.hasCurrency = true;
    if (f.addr === ARRIVAL_CELL.PACIFIED) w.hasPacified = true;
}

/** One command the hygiene adds in front of an arrival's own prep. */
export type ArrivalOp =
    | { kind: 'word'; addr: number; value: number; text: string; item: ContractKey }
    | { kind: 'byte'; addr: number; value: number; text: string; item: ContractKey }
    | { kind: 'musicFade'; text: string; item: ContractKey }
    | { kind: 'volume'; value: number; text: string; item: ContractKey };

/** The cross-act hygiene for one arrival, in the order the randomizer writes it. */
export function arrivalHygieneOps(target: WorldNode | undefined, w: ArrivalWrites, enterDirection: number | null): ArrivalOp[] {
    if (!target) return [];
    const ops: ArrivalOp[] = [];
    // The walk-in direction belongs to the arrival: door globals write it during the departure.
    if (!w.hasEnterDir) ops.push({ kind: 'word', addr: ARRIVAL_CELL.ENTER_DIR, value: enterDirection ?? 0, text: `TRANSITION_ENTER_DIRECTION = ${enterDirection ?? 0};`, item: 'direction' });
    if (!w.hasMusicVolume) ops.push({ kind: 'volume', value: 0xFF, text: 'music_volume(255);', item: 'volume' });
    if (!w.hasMapPalette) ops.push({ kind: 'word', addr: ARRIVAL_CELL.MAP_PALETTE, value: 0, text: 'MAP_PALETTE = 0;', item: 'palette' });
    if (target.checksChangeMusic && !w.hasChangeMusic) {
        ops.push({ kind: 'musicFade', text: 'music_fade();', item: 'music' });
        ops.push({ kind: 'word', addr: ARRIVAL_CELL.CHANGE_MUSIC, value: 1, text: 'CHANGE_MUSIC = True;', item: 'music' });
    }
    const dog = ACT_DOG_FORM[target.act];
    if (dog !== undefined && !target.invariants?.setsDogBreed && !w.hasDogForm) ops.push({ kind: 'word', addr: ARRIVAL_CELL.DOG_FORM, value: dog, text: `DOG_FORM_REQUEST = ${dog}; // ${DOG_NAME[dog]}`, item: 'dog_form' });
    const cur = ACT_CURRENCY[target.act];
    if (cur !== undefined && !target.invariants?.setsCurrency && !w.hasCurrency) ops.push({ kind: 'byte', addr: ARRIVAL_CELL.CURRENCY, value: cur, text: `(Byte)CURRENCY_CURRENT = ${cur}; // ${CURRENCY_NAME[cur]}`, item: 'currency' });
    if (!target.invariants?.setsPacified && !w.hasPacified) ops.push({ kind: 'word', addr: ARRIVAL_CELL.PACIFIED, value: 0, text: 'PACIFIED = 0;', item: 'pacified' });
    return ops;
}

const NOT_DOOR_POOLS = new Set(['self_loop', 'windwalker', 'special_hook']);
const cellOf = (f: Fact): string[] => {
    if (f.k === 'write' && f.area === 'save') return f.width === 2 ? [String(f.addr), String(f.addr + 1)] : [String(f.addr)];
    if (f.k === 'flag' && f.area === 'save') return [`${f.addr}:${Math.log2(f.mask)}`];
    return [];
};

/**
 * The contract of one edge. `factsAt` decodes the instruction at a bus address (null outside the ROM),
 * `selectorName` names a cell for the reader.
 */
export function buildDoorContract(
    edge: WorldEdge, ees: EdgeExitScript, target: WorldNode | undefined, verdict: DoorVerdict | null,
    factsAt: (addr: number) => { opcode: number; fact: Fact } | null, selectorName: (cell: string) => string,
): DoorContract {
    const writes = noArrivalWrites();
    const cells = new Set<string>();
    let inAnim: number | null = null;
    const prep: ContractLine[] = [];
    let load: ContractLine | null = null;
    for (const l of ees.exitScript) {
        const d = l.addr > 0 ? factsAt(l.addr) : null;
        if (d?.fact.k === 'changeMap') { load = { addr: l.addr, text: l.text, origin: 'load' }; continue; }
        prep.push({ addr: l.addr, text: l.text, origin: 'prep', ...(l.note ? { note: l.note } : {}) });
        if (!d) continue;
        noteArrivalWrite(writes, d.opcode, d.fact);
        for (const c of cellOf(d.fact)) cells.add(c);
        if (d.fact.k === 'flag' && d.fact.addr === ARRIVAL_CELL.IN_ANIMATION && d.fact.mask === 1 << ARRIVAL_CELL.IN_ANIMATION_BIT) inAnim = d.fact.value;
    }
    const hygiene = arrivalHygieneOps(target, writes, edge.enterDirection);
    const items = contractItems(edge, target, writes, hygiene, inAnim, cells, verdict, selectorName);
    const missingLines: ContractLine[] = items.filter((i) => i.status === 'missing' && i.line).map((i) => ({ addr: 0, text: i.line!, origin: 'missing', note: i.why }));
    const entrancePart: ContractLine[] = [
        ...hygiene.map((op): ContractLine => ({ addr: 0, text: op.text, origin: 'hygiene' })),
        ...missingLines, ...prep, ...(load ? [load] : []),
    ];
    // A door global the exit calls stays with the exit; the next-room writes inside it are copied above.
    const moved = prep.some((l) => l.note?.startsWith('from '));
    const exitPart = ees.blockLines.filter((l) => l.role === 'anim').map((l) => {
        const f = l.addr > 0 ? factsAt(l.addr)?.fact : null;
        return moved && f?.k === 'call' && f.global !== null ? { ...l, note: 'door global: its next-room writes are copied into the entrance' } : l;
    });
    const { compat, reasons } = doorCompat(edge, items, verdict);
    return { edgeId: edge.id, compat, reasons, missing: items.filter((i) => i.status === 'missing').length, exitPart, entrancePart, items, verdict };
}

function contractItems(
    edge: WorldEdge, target: WorldNode | undefined, w: ArrivalWrites, hygiene: ArrivalOp[], inAnim: number | null,
    cells: Set<string>, verdict: DoorVerdict | null, selectorName: (cell: string) => string,
): ContractItem[] {
    const added = (k: ContractKey) => hygiene.filter((o) => o.item === k).map((o) => o.text).join(' ');
    const item = (key: ContractKey, label: string, own: boolean, why: string, roomDoes = false): ContractItem => {
        const line = added(key);
        if (roomDoes && !own && !line) return { key, label, status: 'na', why: 'the room\'s enter script sets it itself' };
        return { key, label, status: own ? 'set' : line ? 'added' : 'na', ...(line ? { line } : {}), why };
    };
    const out: ContractItem[] = [];
    const ent = verdict?.entrance;
    if (target?.checksInAnimation) {
        out.push(inAnim !== null
            ? { key: 'in_animation', label: 'IN_ANIMATION', status: 'set', why: `the room uses load_map's spot only when it is 1; the arrival writes ${inAnim}` }
            : { key: 'in_animation', label: 'IN_ANIMATION', status: 'missing', line: 'IN_ANIMATION = 1;', why: 'the room uses load_map\'s spot only when it is 1; this arrival leaves it to the exit (door-walk §4.3)' });
    }
    out.push(item('direction', 'Walk-in direction', w.hasEnterDir, edge.enterDirection === null ? 'no direction known: the hygiene writes 0 (no walk-in)' : 'door globals write it in the departure; the arrival must write its own'));
    if (target?.checksChangeMusic) out.push(item('music', 'Music restart', w.hasChangeMusic, 'the room starts its song only when CHANGE_MUSIC is set'));
    else if (target && !target.startsMusic) out.push({ key: 'music', label: 'Music', status: 'stale', why: 'the room never starts a song: the last room\'s song keeps playing' });
    const inv = target?.invariants;
    out.push(item('volume', 'Music volume', w.hasMusicVolume, 'a dimmed hut volume would carry over', Boolean(inv?.setsMusicVolume)));
    out.push(item('palette', 'Map palette', w.hasMapPalette, 'a palette index from another area would carry over'));
    if (target && ACT_DOG_FORM[target.act] !== undefined) out.push(item('dog_form', 'Dog form', w.hasDogForm, 'the act\'s dog', Boolean(inv?.setsDogBreed)));
    if (target && ACT_CURRENCY[target.act] !== undefined) out.push(item('currency', 'Currency', w.hasCurrency, 'the act\'s money', Boolean(inv?.setsCurrency)));
    out.push(item('pacified', 'PACIFIED', w.hasPacified, 'a peaceful room\'s flag would carry over', Boolean(inv?.setsPacified)));
    for (const c of target?.selectorCellsRead ?? []) {
        const name = selectorName(c);
        out.push(cells.has(c)
            ? { key: 'selector', label: name, status: 'set', why: 'the room reads it to pick the sub-room or landing' }
            : { key: 'selector', label: name, status: 'stale', why: 'the room reads it, this arrival does not set it: it keeps what the last door left' });
    }
    if (ent && /Dog-only|Boy-only/.test(ent.reason)) {
        const who = ent.reason.startsWith('Dog') ? 'Dog' : 'Boy';
        out.push({ key: 'character', label: 'Character in control', status: 'missing', why: `measured: only the ${who} gets control here; no known command switches the character` });
    }
    return out;
}

/** Combine static gaps with the measured walk: evidence beats suspicion, a failure beats both. */
export function doorCompat(edge: WorldEdge, items: readonly ContractItem[], verdict: DoorVerdict | null): { compat: DoorCompat; reasons: string[] } {
    const ex = verdict?.exit, ent = verdict?.entrance;
    if (ex?.group === 'remove' || NOT_DOOR_POOLS.has(edge.shufflePool) || edge.sourceMap === edge.targetMap) {
        return { compat: 'not_door', reasons: [ex ? `exit: ${ex.reason}` : `pool ${edge.shufflePool}`] };
    }
    const broken: string[] = [];
    if (ex?.group === 'cutscene') broken.push(`exit: ${ex.reason}`);
    if (ex?.group === 'fix') broken.push(`exit: ${ex.reason}`);
    if (ent?.group === 'cutscene') broken.push(`entrance: ${ent.reason}`);
    // Walk-in direction (the hygiene writes it now) and IN_ANIMATION are commands an arrival can add.
    if (ent?.group === 'fix' && !/walk-in direction|needs IN_ANIMATION/.test(ent.reason)) broken.push(`entrance: ${ent.reason}`);
    if (broken.length) return { compat: 'broken', reasons: broken };
    const proven = ent?.group === 'keep' || /walk-in direction \(fixed/.test(ent?.reason ?? '');
    const fix: string[] = items.filter((i) => i.status === 'missing').map((i) => `missing: ${i.label}`);
    if (!proven) fix.push(...items.filter((i) => i.status === 'stale').map((i) => `stale: ${i.label}`));
    if (ent?.group === 'fix' && !proven) fix.push(`entrance: ${ent.reason}`);
    if (ent && ent.musicWrong > 0) fix.push(`music: another song after ${ent.musicWrong} of ${ent.runs} exits`);
    if (fix.length) return { compat: 'fixable', reasons: fix };
    if (!ex || ex.group === 'unverified' || !ent) return { compat: 'unmeasured', reasons: [ex?.group === 'unverified' ? `exit: ${ex.reason}` : 'entrance not in the walk matrix'] };
    return { compat: 'ok', reasons: ['walked, and the entrance worked after every departure class'] };
}
