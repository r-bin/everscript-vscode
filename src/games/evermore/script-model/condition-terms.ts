// Ownership: the terms a script condition reads (save / temp cells and flags), and the write that makes a
// simple condition hold. Shared by edge-conditions.ts; pure.

import { Node, SAVE_AREA, TEMP_AREA } from '../script-vm';

export interface TermKey { key: string; addr: number; bit?: number; area: 'save' | 'temp' }

export function termKey(t: { spec: { kind: string; area?: string }; value?: number }): TermKey | null {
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
export function readsOf(n: Node, out: TermKey[] = []): TermKey[] {
    if (n.k === 'read') { const k = termKey(n.term); if (k) out.push(k); }
    else if (n.k === 'unary') readsOf(n.arg, out);
    else if (n.k === 'binary') { readsOf(n.left, out); readsOf(n.right, out); }
    return out;
}

/** Whether a tree reads anything the path cannot know (local slot bytes, entity fields, randomness). */
export function readsOpaque(n: Node): boolean {
    if (n.k === 'read') return termKey(n.term) === null;
    if (n.k === 'value') return !['boy', 'dog', 'active', 'inactive', 'script_owner', 'camera_on_dog'].includes(n.term.spec.name);
    if (n.k === 'unary') return n.op === 'deref' || n.op === 'deref_byte' || n.op === 'random_below' || readsOpaque(n.arg);
    if (n.k === 'binary') return readsOpaque(n.left) || readsOpaque(n.right);
    return n.k === 'unknown';
}

/** `$7E:addr` (bit `bit`, or `width` bytes) = value. */
export interface PreconditionWrite { addr: number; bit?: number; width?: 1 | 2; value: number }

/**
 * The write that makes `n` hold as `want`, when it is one flag or one cell `==` / `!=` a constant (the door
 * walk sets gates with it); null for anything else.
 */
export function preconditionWrite(n: Node, want: boolean, reads: TermKey[]): PreconditionWrite | null {
    if (reads.length !== 1) return null;
    const k = reads[0];
    if (n.k === 'read' && k.bit !== undefined) return { addr: k.addr, bit: k.bit, value: want ? 1 : 0 };
    if (n.k !== 'binary' || (n.op !== '==' && n.op !== '!=') || (n.op === '==') !== want) return null;
    const [cell, c] = n.left.k === 'read' && n.right.k === 'const' ? [n.left, n.right] : n.right.k === 'read' && n.left.k === 'const' ? [n.right, n.left] : [null, null];
    if (!cell || !c || k.bit !== undefined) return null;
    const width = (cell.term.spec as { width?: number }).width === 1 ? 1 : 2;
    return { addr: k.addr, width, value: c.value & (width === 1 ? 0xFF : 0xFFFF) };
}
