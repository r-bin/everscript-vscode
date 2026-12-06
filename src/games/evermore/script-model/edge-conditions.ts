// Ownership: what must hold for a transition to be taken (character, flags, values, money) and which
// memory it leaves for the next room to read (the room selectors of 1:N maps). Pure.
//
// Read per path (`paths.ts`, local calls inline), with constant propagation along the path: a value
// written earlier on the path decides later branches on it, so a gate that returns its verdict
// through a cell (the Ivor Dog holes: `$98:819B` writes $7E:24B3, the trigger tests it) prunes the
// paths that cannot happen. A condition on a cell the path wrote itself is not a precondition.

import {
    Fact, Instruction, Names, Node, ScriptRom, SAVE_AREA, TEMP_AREA, facts, nodeExpressionText, tree, walk,
} from '../script-vm';
import { Step, paths } from './paths';

export type CharacterRequirement = 'boy' | 'dog';
export type PreconditionKind = 'flag' | 'value' | 'room' | 'currency';

export interface EdgePrecondition {
    kind: PreconditionKind;
    /** The condition as it must hold, in listing notation (`!QUEEN_S_KEY_ON_DOG`, `CAVE_ENTRANCE_ID == 3`). */
    text: string;
}

export interface RoomSelectorWrite {
    addr: number;
    bit?: number;
    /** `PIPE_DESTINATION_ID = 1`. */
    text: string;
    value: number | null;
}

export interface EdgeConditions {
    /** False when no path through the script reaches the load (truncated paths, or a load found only by walking). */
    known: boolean;
    /**
     * Who must be active: every way to the load names this character, or — with the party together and
     * the room as on arrival — only this character reaches the load (the Ivor holes refuse the Boy).
     */
    character: CharacterRequirement | null;
    /** Conditions that hold on every way to the load. */
    preconditions: EdgePrecondition[];
    /** Conditions that hold on some ways only (one of several alternatives), deduplicated. */
    alternatives: EdgePrecondition[];
    /** Writes on the way that the destination's enter script reads before writing (one list per distinct set). */
    roomSelectors: RoomSelectorWrite[][];
}

/** Transition machinery every door touches: shown elsewhere (arrive/depart), never a precondition or selector. */
const MACHINERY = new Set([
    `f:${0x22EB}:3`, `f:${0x22EB}:2`, `f:${0x22EB}:5`, // DEBUG, RUNNING_SHOWCASE, IN_ANIMATION
    `f:${0x22F1}:6`,                                  // INSIDE_OUTRO
    `c:${0x238D}`, `c:${0x238F}`,                      // CHANGE_MUSIC, TRANSITION_ENTER_DIRECTION
]);
const BOY_UNAVAILABLE = `f:${0x2261}:1`;
const DOG_UNAVAILABLE = `f:${0x2261}:0`;
const PLAYER_CONTROL = 0x98;
const CURRENCY_BRANCHES = new Map([[0x0A, true], [0x8E, true], [0x0B, false], [0x8F, false]]); // true: jumps when at least
const ENTITY_BOY = -0x10001;
const ENTITY_DOG = -0x10002;

const bitOf = (mask: number): number => 31 - Math.clz32(mask);

interface TermKey { key: string; addr: number; bit?: number; area: 'save' | 'temp' }

function termKey(t: { spec: { kind: string; area?: string }; value?: number }): TermKey | null {
    const area = t.spec.area;
    if (area !== 'save' && area !== 'temp') return null;
    const base = area === 'save' ? SAVE_AREA : TEMP_AREA;
    if (t.spec.kind === 'flag') {
        const id = t.value ?? 0;
        const addr = base + (id >> 3);
        return { key: `f:${addr}:${id & 7}`, addr, bit: id & 7, area };
    }
    if (t.spec.kind === 'read') {
        const addr = base + (t.value ?? 0);
        return { key: `c:${addr}`, addr, area };
    }
    return null;
}

/** Every save/temp cell or flag a value tree reads. */
function readsOf(n: Node, out: TermKey[] = []): TermKey[] {
    if (n.k === 'read') { const k = termKey(n.term); if (k) out.push(k); }
    else if (n.k === 'unary') readsOf(n.arg, out);
    else if (n.k === 'binary') { readsOf(n.left, out); readsOf(n.right, out); }
    return out;
}

/** Whether a tree reads anything the path cannot know (local slot bytes, entity fields, randomness). */
function readsOpaque(n: Node): boolean {
    if (n.k === 'read') return termKey(n.term) === null;
    if (n.k === 'value') return !['boy', 'dog', 'active', 'inactive', 'script_owner', 'camera_on_dog'].includes(n.term.spec.name);
    if (n.k === 'unary') return n.op === 'deref' || n.op === 'deref_byte' || n.op === 'random_below' || readsOpaque(n.arg);
    if (n.k === 'binary') return readsOpaque(n.left) || readsOpaque(n.right);
    return n.k === 'unknown';
}

/** A party the path is tried with: who is active, both available, room state as on arrival (temp area 0). */
interface Scenario { active: CharacterRequirement }

class PathState {
    constructor(readonly scenario: Scenario | null = null) {
        if (scenario) {
            this.character = scenario.active;
            this.known.set(BOY_UNAVAILABLE, 0);
            this.known.set(DOG_UNAVAILABLE, 0);
        }
    }

    readonly known = new Map<string, number>();
    readonly written = new Set<string>();
    character: CharacterRequirement | null = null;
    /** After `player_control` the active character is someone else: later tests say nothing about who took the exit. */
    controlSwitched = false;
    readonly literals = new Map<string, EdgePrecondition>();
    readonly selectorWrites = new Map<string, { addr: number; bit?: number; value: number | null; ins: Instruction }>();

    activeValue(): number | null { return this.character === 'boy' ? ENTITY_BOY : this.character === 'dog' ? ENTITY_DOG : null; }

    evaluate(n: Node): number | null {
        switch (n.k) {
            case 'const': return n.value;
            case 'read': {
                const k = termKey(n.term);
                if (!k) return null;
                const v = this.known.get(k.key);
                if (v !== undefined) return v;
                // reset_per_room_state clears the temp area: on arrival it reads 0 until the room writes it.
                return this.scenario && k.area === 'temp' && !this.written.has(k.key) ? 0 : null;
            }
            case 'value': {
                const name = n.term.spec.name;
                if (name === 'boy') return ENTITY_BOY;
                if (name === 'dog') return ENTITY_DOG;
                if (name === 'active' || name === 'script_owner') return this.activeValue();
                if (name === 'inactive') { const a = this.activeValue(); return a === null ? null : a === ENTITY_BOY ? ENTITY_DOG : ENTITY_BOY; }
                if (name === 'camera_on_dog') return this.character === null ? null : this.character === 'dog' ? 1 : 0;
                return null;
            }
            case 'unary': {
                const v = this.evaluate(n.arg);
                if (v === null) return null;
                if (n.op === '!') return v === 0 ? 1 : 0;
                if (n.op === '-') return -v;
                if (n.op === '~') return ~v;
                return null;
            }
            case 'binary': {
                if (n.op === '&&' || n.op === '||') {
                    const l = this.evaluate(n.left);
                    const r = this.evaluate(n.right);
                    if (n.op === '&&') { if (l === 0 || r === 0) return 0; return l !== null && r !== null ? 1 : null; }
                    if ((l !== null && l !== 0) || (r !== null && r !== 0)) return 1;
                    return l === 0 && r === 0 ? 0 : null;
                }
                const l = this.evaluate(n.left);
                const r = this.evaluate(n.right);
                if (l === null || r === null) return null;
                switch (n.op) {
                    case '==': return l === r ? 1 : 0;
                    case '!=': return l !== r ? 1 : 0;
                    case '<': return l < r ? 1 : 0;
                    case '>': return l > r ? 1 : 0;
                    case '<=': return l <= r ? 1 : 0;
                    case '>=': return l >= r ? 1 : 0;
                    case '&': return l & r;
                    case '|': return l | r;
                    case '^': return l ^ r;
                    case '+': return l + r;
                    case '-': return l - r;
                    case '*': return l * r;
                    default: return null;
                }
            }
            default: return null;
        }
    }

    /** Which character a test pins down when it holds as `want`; null when it says nothing about who. */
    characterOf(n: Node, want: boolean): CharacterRequirement | null {
        if (n.k === 'value' && n.term.spec.name === 'camera_on_dog') return want ? 'dog' : 'boy';
        if (n.k === 'read' && want) {
            const k = termKey(n.term)?.key;
            if (k === BOY_UNAVAILABLE) return 'dog';
            if (k === DOG_UNAVAILABLE) return 'boy';
        }
        if (n.k === 'binary' && (n.op === '==' || n.op === '!=') && n.left.k === 'value' && n.right.k === 'value') {
            const a = n.left.term.spec.name;
            const b = n.right.term.spec.name;
            const self = (x: string) => x === 'active' || x === 'script_owner';
            const who = self(a) && (b === 'boy' || b === 'dog') ? b : self(b) && (a === 'boy' || a === 'dog') ? a : null;
            if (!who) return null;
            const isWho = (n.op === '==') === want;
            return (isWho ? who : who === 'boy' ? 'dog' : 'boy') as CharacterRequirement;
        }
        return null;
    }

    /** Record that `n` held as `want`. Returns false when that contradicts what the path already knows. */
    learn(n: Node, want: boolean, names: Names): boolean {
        if (n.k === 'unary' && n.op === '!') return this.learn(n.arg, !want, names);
        if (n.k === 'binary' && ((n.op === '&&' && want) || (n.op === '||' && !want))) {
            return this.learn(n.left, want, names) && this.learn(n.right, want, names);
        }
        if (n.k === 'binary' && (n.op === '&&' || n.op === '||')) {
            // A disjunction (`a || b` true, `a && b` false): settle it when one side is already known.
            const l = this.evaluate(n.left);
            const r = this.evaluate(n.right);
            if (n.op === '||' && l === 0) return this.learn(n.right, true, names);
            if (n.op === '||' && r === 0) return this.learn(n.left, true, names);
            if (n.op === '&&' && l !== null && l !== 0) return this.learn(n.right, false, names);
            if (n.op === '&&' && r !== null && r !== 0) return this.learn(n.left, false, names);
        }
        const who = this.characterOf(n, want);
        if (who) {
            if (this.controlSwitched) return true;
            if (this.character && this.character !== who) return false;
            this.character = who;
            return true;
        }
        this.literal(n, want, names);
        // What the test teaches later branches.
        if (n.k === 'read') { const k = termKey(n.term); if (k && (k.key.startsWith('f:') || !want)) this.known.set(k.key, want ? 1 : 0); }
        if (n.k === 'binary' && n.op === (want ? '==' : '!=') && n.left.k === 'read' && n.right.k === 'const') {
            const k = termKey(n.left.term);
            if (k) this.known.set(k.key, n.right.value);
        }
        return true;
    }

    /** Cells a path has pinned with `cell == k`: its `cell != j` tests on the way there are a ladder, not conditions. */
    readonly pinned = new Set<string>();
    readonly literalCell = new Map<string, string>();

    literal(n: Node, want: boolean, names: Names): void {
        if (readsOpaque(n)) return;
        const reads = readsOf(n);
        if (!reads.length) return;
        if (reads.some((r) => this.written.has(r.key) || MACHINERY.has(r.key))) return;
        const kind: PreconditionKind = reads.some((r) => r.area === 'temp') ? 'room' : reads.every((r) => r.key.startsWith('f:')) ? 'flag' : 'value';
        let text: string;
        if (n.k === 'binary' && (n.op === '==' || n.op === '!=') && !want) {
            text = nodeExpressionText({ ...n, op: n.op === '==' ? '!=' : '==' }, names, true);
        } else {
            const body = nodeExpressionText(n, names, true);
            text = want ? body : n.k === 'read' || n.k === 'value' ? `!${body}` : `!(${body})`;
        }
        if (n.k === 'binary' && (n.op === '==' || n.op === '!=') && reads.length === 1 && (n.left.k === 'const' || n.right.k === 'const')) {
            const positive = (n.op === '==') === want;
            if (positive) this.pinned.add(reads[0].key);
            else this.literalCell.set(text, reads[0].key);
        }
        this.literals.set(text, { kind, text });
    }

    /** The literals, without the `!=` rungs of a ladder that ends in `==` on the same cell. */
    conditions(): EdgePrecondition[] {
        return [...this.literals.values()].filter((l) => !this.pinned.has(this.literalCell.get(l.text) ?? ''));
    }

    write(f: Fact, ins: Instruction): void {
        if (f.k === 'write') {
            const key = `c:${f.addr}`;
            this.written.add(key);
            if (f.value === null) this.known.delete(key); else this.known.set(key, f.value);
            if (f.area === 'save') this.selectorWrites.set(key, { addr: f.addr, value: f.value, ins });
        } else if (f.k === 'flag') {
            const bit = bitOf(f.mask);
            const key = `f:${f.addr}:${bit}`;
            this.written.add(key);
            if (f.value === null) this.known.delete(key); else this.known.set(key, f.value ? 1 : 0);
            if (f.area === 'save') this.selectorWrites.set(key, { addr: f.addr, bit, value: f.value, ins });
        } else if (f.k === 'tilePair') {
            for (const a of [f.xAddr, f.yAddr]) { this.written.add(`c:${a}`); this.known.delete(`c:${a}`); }
        }
    }
}

interface PathReading {
    character: CharacterRequirement | null;
    literals: EdgePrecondition[];
    selectorWrites: Array<{ key: string; addr: number; bit?: number; value: number | null; ins: Instruction }>;
}

/** Read one path up to (not including) step `end`; null when the path cannot happen. */
function readPath(steps: readonly Step[], end: number, names: Names, scenario: Scenario | null = null): PathReading | null {
    const st = new PathState(scenario);
    for (let i = 0; i < end; i++) {
        const { ins, fact } = steps[i];
        if (ins.opcode === PLAYER_CONTROL) st.controlSwitched = true;
        if (ins.flow === 'branch' && ins.target !== null && ins.target !== ins.next) {
            const next = steps[i + 1];
            const taken = next !== undefined && next.ins.address === ins.target;
            const atLeast = CURRENCY_BRANCHES.get(ins.opcode);
            if (atLeast !== undefined) {
                const holds = taken === atLeast; // money ≥ amount
                const amount = ins.operands[0]?.k === 'E' ? nodeExpressionText(tree(ins.operands[0].expr), names) : '?';
                const text = `${holds ? 'money ≥' : 'money <'} ${amount}`;
                st.literals.set(text, { kind: 'currency', text });
                continue;
            }
            const op = ins.operands[0];
            if ((ins.opcode === 0x08 || ins.opcode === 0x09) && op?.k === 'E') {
                const n = tree(op.expr);
                const want = taken === (ins.opcode === 0x08);
                const v = st.evaluate(n);
                if (v !== null && (v !== 0) !== want) return null;
                if (!st.learn(n, want, names)) return null;
            }
            continue;
        }
        st.write(fact, ins);
    }
    return {
        character: st.character,
        literals: st.conditions(),
        selectorWrites: [...st.selectorWrites.entries()].map(([key, w]) => ({ key, ...w })),
    };
}

/**
 * The cells and flags a room's enter script reads before it writes them (local calls followed, in
 * address order within each script — an approximation of execution order). A value an exit leaves
 * in one of these is read by the next room: a room selector or arrival state.
 */
export function arrivalReads(rom: ScriptRom, enter: number | null): Set<string> {
    const out = new Set<string>();
    if (enter === null || !rom.contains(enter)) return out;
    const writtenFirst = new Set<string>();
    const seen = new Set([enter]);
    const queue = [enter];
    while (queue.length) {
        const entry = queue.shift()!;
        let w: ReturnType<typeof walk>;
        try { w = walk(rom, [entry], false); } catch { continue; }
        for (const [, ins] of [...w.instructions].sort((a, b) => a[0] - b[0])) {
            const f = facts(ins);
            if (((f.k === 'call' && f.global === null) || f.k === 'start') && ins.target !== null && !seen.has(ins.target) && rom.contains(ins.target)) {
                seen.add(ins.target);
                queue.push(ins.target);
            }
            for (const o of ins.operands) {
                if (o.k !== 'E') continue;
                for (const r of readsOf(tree(o.expr))) if (!writtenFirst.has(r.key) && r.area === 'save') out.add(r.key);
            }
            if (f.k === 'write') writtenFirst.add(`c:${f.addr}`);
            else if (f.k === 'flag') writtenFirst.add(`f:${f.addr}:${bitOf(f.mask)}`);
        }
    }
    for (const k of MACHINERY) out.delete(k);
    return out;
}

function selectorText(w: { addr: number; bit?: number; value: number | null }, names: Names): string {
    const name = w.bit !== undefined
        ? names.flag?.(w.addr, 1 << w.bit) || `<0x${w.addr.toString(16)}, 0x${(1 << w.bit).toString(16)}>`
        : names.memory?.(w.addr) || `<0x${w.addr.toString(16)}>`;
    const value = w.value === null ? '?' : (w.bit === undefined && names.value?.(w.addr, w.value)) || String(w.value);
    return `${name} = ${value}`;
}

/** Conditions and room selectors of the transition at `changeMapAt`, read from every path of the script at `entry`. */
export function edgeConditions(
    pathList: readonly Step[][], changeMapAt: number, destinationReads: ReadonlySet<string>, names: Names,
): EdgeConditions {
    const readings: PathReading[] = [];
    let reached = 0;
    for (const p of pathList) {
        const end = p.findIndex((s) => s.ins.address === changeMapAt);
        if (end < 0) continue;
        reached++;
        const r = readPath(p, end, names);
        if (r) readings.push(r);
    }
    if (!readings.length) {
        return { known: false, character: null, preconditions: [], alternatives: [], roomSelectors: [] };
    }
    const chars = new Set(readings.map((r) => r.character));
    let character = chars.size === 1 ? [...chars][0] : null;
    if (character === null) {
        // Try the party as it usually stands: who can reach the load with both characters available?
        const can = (active: CharacterRequirement) => pathList.some((p) => {
            const end = p.findIndex((s) => s.ins.address === changeMapAt);
            return end >= 0 && readPath(p, end, names, { active }) !== null;
        });
        const boy = can('boy');
        const dog = can('dog');
        if (boy !== dog) character = boy ? 'boy' : 'dog';
    }
    const counts = new Map<string, { p: EdgePrecondition; n: number }>();
    for (const r of readings) {
        for (const l of r.literals) {
            const c = counts.get(l.text);
            if (c) c.n++; else counts.set(l.text, { p: l, n: 1 });
        }
    }
    const preconditions = [...counts.values()].filter((c) => c.n === readings.length).map((c) => c.p);
    const alternatives = [...counts.values()].filter((c) => c.n < readings.length).map((c) => c.p);
    const selectorSets = new Map<string, RoomSelectorWrite[]>();
    for (const r of readings) {
        const set = r.selectorWrites
            .filter((w) => destinationReads.has(w.key))
            .map((w) => ({ addr: w.addr, ...(w.bit !== undefined ? { bit: w.bit } : {}), value: w.value, text: selectorText(w, names) }))
            .sort((a, b) => a.addr - b.addr || (a.bit ?? -1) - (b.bit ?? -1));
        const sig = set.map((w) => w.text).join('|');
        if (!selectorSets.has(sig)) selectorSets.set(sig, set);
    }
    const roomSelectors = [...selectorSets.values()].filter((s) => s.length > 0);
    return { known: reached > 0, character, preconditions, alternatives, roomSelectors };
}

/** Cache of paths per script entry for one ROM. */
export function pathCache(rom: ScriptRom): (entry: number) => Step[][] {
    const cache = new Map<number, Step[][]>();
    return (entry) => {
        let p = cache.get(entry);
        if (!p) { p = paths(rom, entry).paths; cache.set(entry, p); }
        return p;
    };
}
