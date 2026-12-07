// Ownership: the door contract — for one transition, which part of its script stays with the exit,
// which part must run for the entrance whatever exit leads there, and which state the entrance's
// room reads that no command of the arrival sets (docs/door-randomizer/door-contract.md). Pure.
//
// Meaning comes from script-vm facts (addresses), never from instruction text. The cross-act
// hygiene the door randomizer prepends (tools/door-randomizer/chaos.mts) is `arrivalHygieneOps`.

import type { Fact } from '../script-vm/facts';
import type {
    ArrivalOp, ContractItem, ContractKey, ContractLine, DoorCompat, DoorContract, DoorFix, DoorVerdict,
} from './door-contract-types';
import { hasFix, planDoorFix, type FixContext } from './door-fixes';
import type { MusicPlan } from './door-music';
import type { EdgeExitScript, ExitScriptLine, WorldEdge, WorldNode } from './world-graph-types';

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

export type { ArrivalOp } from './door-contract-types';

/**
 * The cross-act hygiene for one arrival, in the order the randomizer writes it. `music` is the
 * connection's plan (door-music.ts): `continue` drops the fade and the restart; `musicContinueOps`
 * then goes after the prep.
 */
export function arrivalHygieneOps(target: WorldNode | undefined, w: ArrivalWrites, enterDirection: number | null, music: MusicPlan = 'restart'): ArrivalOp[] {
    if (!target) return [];
    const ops: ArrivalOp[] = [];
    // The walk-in direction belongs to the arrival: door globals write it during the departure.
    if (!w.hasEnterDir) ops.push({ kind: 'word', addr: ARRIVAL_CELL.ENTER_DIR, value: enterDirection ?? 0, text: `TRANSITION_ENTER_DIRECTION = ${enterDirection ?? 0};`, item: 'direction' });
    if (!w.hasMusicVolume) ops.push({ kind: 'volume', value: 0xFF, text: 'music_volume(255);', item: 'volume' });
    if (!w.hasMapPalette) ops.push({ kind: 'word', addr: ARRIVAL_CELL.MAP_PALETTE, value: 0, text: 'MAP_PALETTE = 0;', item: 'palette' });
    if (target.checksChangeMusic && !w.hasChangeMusic && music === 'restart') {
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

/**
 * A connection that keeps its song: CHANGE_MUSIC = 0 after the moved prep (whose CHANGE_MUSIC = True
 * was for the vanilla exit's room), so the room's enter script does not start the song again.
 */
export function musicContinueOps(target: WorldNode | undefined): ArrivalOp[] {
    if (!target?.checksChangeMusic) return [];
    return [{ kind: 'word', addr: ARRIVAL_CELL.CHANGE_MUSIC, value: 0, text: 'CHANGE_MUSIC = False; // same song: keep it playing', item: 'music' }];
}

const NOT_DOOR_POOLS = new Set(['self_loop', 'windwalker', 'special_hook']);
const cellOf = (f: Fact): string[] => {
    if (f.k === 'write' && f.area === 'save') return f.width === 2 ? [String(f.addr), String(f.addr + 1)] : [String(f.addr)];
    if (f.k === 'flag' && f.area === 'save') return [`${f.addr}:${Math.log2(f.mask)}`];
    return [];
};

/**
 * The contract of one edge. `factsAt` decodes the instruction at a bus address (null outside the ROM),
 * `selectorName` names a cell for the reader. With `fixCtx` the contract carries the chaos fix
 * (door-fixes.ts); without it, the gaps stay `missing` / `stale`.
 */
export function buildDoorContract(
    edge: WorldEdge, ees: EdgeExitScript, target: WorldNode | undefined, verdict: DoorVerdict | null,
    factsAt: (addr: number) => { opcode: number; fact: Fact } | null, selectorName: (cell: string) => string,
    fixCtx: FixContext | null = null,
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
    const fix: DoorFix = fixCtx ? planDoorFix(edge, target, { inAnim, cells }, verdict, fixCtx) : { ops: [], landing: null, vanilla: null, notes: [] };
    const hygiene = arrivalHygieneOps(target, writes, fix.landing?.enterDirection ?? edge.enterDirection);
    const items = contractItems(edge, target, writes, hygiene, inAnim, cells, verdict, selectorName, fixCtx ? fix : null);
    const missingLines: ContractLine[] = items.filter((i) => i.status === 'missing' && i.line).map((i) => ({ addr: 0, text: i.line!, origin: 'missing', note: i.why }));
    const fixLines: ContractLine[] = fix.ops.map((op) => ({ addr: 0, text: op.text, origin: 'fix' }));
    if (fix.landing && load) {
        // Display only: the bytes are rewritten by the randomizer (arrivalScript in tools/door-randomizer/extract.mts).
        const text = load.text.replace(/load_map\(([^,]+), \d+, \d+\)/, `load_map($1, ${fix.landing.tileX}, ${fix.landing.tileY})`);
        load = { ...load, text, origin: 'fix', note: `landing ${fix.landing.why}` };
    }
    // Fixes run after the prep: a prep write of the walk-in direction or a selector must not undo them.
    const entrancePart: ContractLine[] = [
        ...hygiene.map((op): ContractLine => ({ addr: 0, text: op.text, origin: 'hygiene' })),
        ...missingLines, ...prep, ...fixLines, ...(load ? [load] : []),
    ];
    // A door global the exit calls stays with the exit; the next-room writes inside it are copied above.
    const moved = prep.some((l) => l.note?.startsWith('from '));
    // The trigger's own lines the randomizer leaves in place: the walk-out, and the writes the arrival
    // carries (ON_BUG_LEGS = 1 before the bug's door global), which still run on leaving, wherever it leads.
    const kept: ExitScriptLine[] = fix.ops.filter((o) => o.item === 'carry').map((o, i) => ({
        line: -1 - i, addr: 0, indent: 0, text: o.text, role: 'excluded',
        note: 'stays at the trigger, before the door: runs on leaving; the arrival writes it too (chaos fix)',
    }));
    const exitPart = [...kept, ...ees.blockLines.filter((l) => l.role === 'anim').map((l) => {
        const f = l.addr > 0 ? factsAt(l.addr)?.fact : null;
        return moved && f?.k === 'call' && f.global !== null ? { ...l, note: 'door global: its next-room writes are copied into the entrance' } : l;
    })];
    const { compat, reasons } = doorCompat(edge, items, verdict, fixCtx ? fix : undefined);
    return { edgeId: edge.id, compat, reasons, missing: items.filter((i) => i.status === 'missing').length, exitPart, entrancePart, items, verdict, fix };
}

function contractItems(
    edge: WorldEdge, target: WorldNode | undefined, w: ArrivalWrites, hygiene: ArrivalOp[], inAnim: number | null,
    cells: Set<string>, verdict: DoorVerdict | null, selectorName: (cell: string) => string, fix: DoorFix | null,
): ContractItem[] {
    const fixed = (k: ContractKey, cell?: string) => fix?.ops.find((o) => o.item === k && (cell === undefined || opCell(o) === cell));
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
            : fixed('in_animation')
                ? { key: 'in_animation', label: 'IN_ANIMATION', status: 'fixed', line: fixed('in_animation')!.text, why: 'the room uses load_map\'s spot only when it is 1: the fix sets it' }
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
        const carried = fixed('carry', c) ?? fixed('selector', c);
        out.push(cells.has(c)
            ? { key: 'selector', label: name, status: 'set', why: 'the room reads it to pick the sub-room or landing' }
            : carried
                ? { key: 'selector', label: name, status: 'fixed', line: carried.text, why: 'the room reads it: the fix writes the value its vanilla exit leaves' }
                : { key: 'selector', label: name, status: 'stale', why: 'the room reads it, this arrival does not set it, and its vanilla exit does not either: it keeps what the last door left' });
    }
    const handshake = new Set(target?.selectorCellsRead ?? []);
    for (const o of fix?.ops ?? []) {
        if (o.item === 'carry' && !handshake.has(opCell(o))) out.push({ key: 'carry', label: o.text.replace(/ = .*$/, '').replace('(Byte)', ''), status: 'fixed', line: o.text, why: 'the room reads it and its vanilla exit writes it before load_map, outside the moved prep' });
    }
    if (fix?.landing) out.push({ key: 'landing', label: 'Landing', status: 'fixed', line: `(${fix.landing.tileX}, ${fix.landing.tileY}) walk-in ${fix.landing.enterDirection}`, why: fix.landing.why });
    if (ent && /Dog-only|Boy-only|fails after Dog departures/.test(ent.reason)) {
        const who = ent.reason.startsWith('Dog') ? 'Dog' : 'Boy';
        const sw = fixed('character');
        out.push(sw
            ? { key: 'character', label: 'Character in control', status: 'fixed', line: (fix?.ops ?? []).filter((o) => o.item === 'character').map((o) => o.text).join(' '), why: `measured: only the ${who} gets control here; opcode 0x98 switches to them` }
            : { key: 'character', label: 'Character in control', status: 'missing', line: `player_control(${who.toLowerCase()});`, why: `measured: only the ${who} gets control here` });
    }
    return out;
}

/** The cell an op writes, as contract items name cells. */
function opCell(o: ArrivalOp): string {
    if (o.kind === 'flag') return `${o.addr}:${o.bit}`;
    return o.kind === 'word' || o.kind === 'byte' ? String(o.addr) : '';
}

/**
 * Combine static gaps with the measured walk and the fix test: evidence beats suspicion, a failure beats
 * both. A connection with a fix is `ok` only once the fix test has run it after every departure class.
 */
export function doorCompat(edge: WorldEdge, items: readonly ContractItem[], verdict: DoorVerdict | null, fix?: DoorFix): { compat: DoorCompat; reasons: string[] } {
    const ex = verdict?.exit, ent = verdict?.entrance;
    if (ex?.group === 'remove' || NOT_DOOR_POOLS.has(edge.shufflePool) || edge.sourceMap === edge.targetMap) {
        return { compat: 'not_door', reasons: [ex ? `exit: ${ex.reason}` : `pool ${edge.shufflePool}`] };
    }
    if (fix?.vanilla) return { compat: 'vanilla', reasons: [fix.vanilla] };
    // The randomizer never extracts a scene chain (RANDOMISABLE_POOLS): its exit and arrival stay as they are.
    if (edge.shufflePool === 'cutscene_excluded') return { compat: 'vanilla', reasons: [`kept vanilla: a scene chain (${edge.reason}), the randomizer does not shuffle it`] };
    const fixes = fix ? hasFix(fix) : false;
    // A test counts only for the plan it ran: a changed plan (the next strategy after a failure) is untested.
    // A follower (same load_map as its primary) runs the primary's arrival bytes: the primary's test is its own.
    // A test counts only for the plan it ran (a follower inherits its primary's test, so the same rule holds).
    const test = fixes && ent?.fixed && ent.fixed.plan === fix!.notes.join('; ') ? ent.fixed : null;
    const broken: string[] = [];
    if (!fix && ex?.group === 'cutscene') broken.push(`exit: ${ex.reason}`);
    if (ex?.group === 'fix') broken.push(`exit: ${ex.reason}`);
    if (!fix && ent?.group === 'cutscene') broken.push(`entrance: ${ent.reason}`);
    if (test && test.ok < test.runs) broken.push(`fix tested: control after ${test.ok} of ${test.runs} departure classes${test.fails ? ` (${test.fails})` : ''}`);
    // Walk-in direction (the hygiene writes it now) and IN_ANIMATION are commands an arrival can add.
    else if (!test && ent?.group === 'fix' && !fixes && !/walk-in direction|needs IN_ANIMATION/.test(ent.reason)) broken.push(`entrance: ${ent.reason}`);
    if (broken.length) return { compat: 'broken', reasons: broken };
    if (test) {
        const notes = `fixed and tested after ${test.runs} departure classes: ${fix!.notes.join('; ')}`;
        return test.musicWrong > 0 ? { compat: 'fixable', reasons: [notes, `music: another song after ${test.musicWrong} of ${test.runs} exits`] } : { compat: 'ok', reasons: [notes] };
    }
    const proven = ent?.group === 'keep' || /walk-in direction \(fixed/.test(ent?.reason ?? '');
    const todo: string[] = items.filter((i) => i.status === 'missing').map((i) => `missing: ${i.label}`);
    if (fixes) todo.push(`fix not tested yet: ${fix!.notes.join('; ')}`);
    if (!proven) todo.push(...items.filter((i) => i.status === 'stale').map((i) => `stale: ${i.label}`));
    if (ent?.group === 'fix' && !proven && !fixes) todo.push(`entrance: ${ent.reason}`);
    if (ent && ent.musicWrong > 0) todo.push(`music: another song after ${ent.musicWrong} of ${ent.runs} exits`);
    if (todo.length) return { compat: 'fixable', reasons: todo };
    if (!ex || ex.group === 'unverified' || !ent) return { compat: 'unmeasured', reasons: [ex?.group === 'unverified' ? `exit: ${ex.reason}` : 'entrance not in the walk matrix'] };
    return { compat: 'ok', reasons: ['walked, and the entrance worked after every departure class'] };
}
