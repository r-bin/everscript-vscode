// Ownership: a patch's hooks and pointers into extension memory — read from the soft-patched image so
// trimmed hooks (where the patch only writes 1–3 operand bytes after an existing opcode like JSL/JML/LDA.l)
// are still recovered. Pure, game-neutral.

import { fileOf } from '../../platform/patches';
import type { MapKind } from '../../platform/roms/header';
import { OPCODES } from '../../platform/snes/opcodes-65816';
import type { CompressionKind, ContentKind, RegionIndex } from './annotate';

export interface Hook {
    /** File offset of the JSL/JML, and of the byte it jumps to. */
    at: number; target: number;
    op: 'JSL' | 'JML';
    /** No enabled patch writes the target byte. */
    broken: boolean;
}

export type PointerOp = 'JSL' | 'JML' | 'LONG' | 'PTR24' | 'SCRIPT' | 'STRING' | 'MAP' | 'TABLE';

export interface ExtensionPointer {
    at: number;
    target: number;
    op: PointerOp;
    label: string;
    broken: boolean;
    /** True when the patch only changed part of the instruction/pointer bytes (soft-patch recovered). */
    trimmed: boolean;
    /** True when `target` lands at the exact beginning of a segmented extension block. */
    toBlockStart: boolean;
    hintKind?: ContentKind;
    hintCompression?: CompressionKind;
}

/** At most this many legacy hooks per patch. */
const MAX_HOOKS = 64;
/** At most this many rich extension pointers per patch. */
const MAX_POINTERS = 160;

const isLongOp = (op: number): boolean => {
    const m = OPCODES[op]?.mode;
    return m === 'long' || m === 'longx';
};

/** Legacy `findHooks`: JSL ($22) / JML ($5C) written into clean memory targeting extension space. */
export function findHooks(image: Uint8Array, own: Uint8Array, cleanLength: number, map: MapKind | null, filled: (i: number) => boolean): Hook[] {
    const out: Hook[] = [];
    for (let i = 0; i + 3 < cleanLength && out.length < MAX_HOOKS; i++) {
        const op = image[i];
        if (op !== 0x22 && op !== 0x5c) continue;
        if (!own[i] && !own[i + 1] && !own[i + 2] && !own[i + 3]) continue;
        const bus = image[i + 1] | (image[i + 2] << 8) | (image[i + 3] << 16);
        const target = fileOf(bus, map);
        if (target === null || target < cleanLength) continue;
        out.push({ at: i, target, op: op === 0x22 ? 'JSL' : 'JML', broken: !filled(target) });
        i += 3;
    }
    return out;
}

/**
 * Rich pointer/hook scan over the soft-patched `image`:
 * 1. All 4-byte 65c816 long instructions (JSL, JML, LDA.l, STA.l, ...) anywhere an owned byte touches [i..i+3].
 * 2. Game-specific pointers from `index` (Evermore script tables, inline script calls, string keys, map table).
 * 3. Raw 24-bit pointers outside claimed instructions that land at an exact extension block start.
 */
export function findExtensionPointers(
    clean: Uint8Array,
    image: Uint8Array,
    own: Uint8Array,
    map: MapKind | null,
    blocks: Array<{ start: number; end: number }>,
    filled: (i: number) => boolean,
    index: RegionIndex | null = null,
): ExtensionPointer[] {
    const blockStarts = new Set(blocks.map((b) => b.start));
    const seen = new Set<string>();
    const claimed = new Uint8Array(image.length);
    const out: ExtensionPointer[] = [];
    const push = (p: ExtensionPointer, width: number) => {
        const key = `${p.at}:${p.target}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(p);
        for (let k = p.at; k < Math.min(claimed.length, p.at + width); k++) claimed[k] = 1;
    };

    const lim4 = Math.min(image.length, own.length) - 3;
    const anyOwned = (s: number, len: number) => {
        for (let k = s; k < s + len; k++) if (own[k]) return true;
        return false;
    };
    const allOwned = (s: number, len: number) => {
        for (let k = s; k < s + len; k++) if (!own[k]) return false;
        return true;
    };

    // 1. Game-specific pointers first (they carry semantic hints and claim table entries).
    const gamePtrs = index ? index.findPointers(clean, image, own, blocks) : [];
    for (const gp of gamePtrs) {
        if (gp.target < clean.length) continue;
        push({
            at: gp.at,
            target: gp.target,
            op: gp.op,
            label: gp.label,
            broken: !filled(gp.target),
            trimmed: gp.trimmed,
            toBlockStart: blockStarts.has(gp.target),
            hintKind: gp.hintKind,
            hintCompression: gp.hintCompression,
        }, 3);
    }

    // 2. 4-byte 65c816 long instructions in both game memory and extension memory.
    for (let i = 0; i < lim4; i++) {
        if (claimed[i]) continue;
        const opByte = image[i];
        if (!isLongOp(opByte)) continue;
        if (!anyOwned(i, 4)) continue;
        const bus = image[i + 1] | (image[i + 2] << 8) | (image[i + 3] << 16);
        const target = fileOf(bus, map);
        if (target === null || target < clean.length || target >= image.length + 0x10000) continue;
        // Outside JSL/JML, require either targeting a block start or being in clean ROM to cut data noise.
        const isFlow = opByte === 0x22 || opByte === 0x5c;
        if (!isFlow && i >= clean.length && !blockStarts.has(target)) continue;
        if (!isFlow && !filled(target)) continue;
        const op: PointerOp = opByte === 0x22 ? 'JSL' : opByte === 0x5c ? 'JML' : 'LONG';
        push({
            at: i,
            target,
            op,
            label: op === 'LONG' ? `${OPCODES[opByte].mnemonic}.l` : op,
            broken: !filled(target),
            trimmed: !allOwned(i, 4),
            toBlockStart: blockStarts.has(target),
        }, 4);
        i += 3;
    }

    // 3. Raw 24-bit pointers outside claimed ranges (only when landing at an exact block start).
    if (blockStarts.size) {
        const lim3 = Math.min(image.length, own.length) - 2;
        for (let i = 0; i < lim3; i++) {
            if (claimed[i] || !anyOwned(i, 3)) continue;
            const bus = image[i] | (image[i + 1] << 8) | (image[i + 2] << 16);
            const target = fileOf(bus, map);
            if (target === null || !blockStarts.has(target)) continue;
            // Avoid a pointer inside a block pointing to its own start as the only self-reference.
            if (i >= target && i < target + 4) continue;
            push({
                at: i,
                target,
                op: 'PTR24',
                label: '24-bit ptr',
                broken: !filled(target),
                trimmed: !allOwned(i, 3),
                toBlockStart: true,
            }, 3);
            i += 2;
        }
    }

    const rank = (p: ExtensionPointer) =>
        (p.toBlockStart ? 4 : 0) + (p.op === 'JSL' || p.op === 'JML' ? 3 : p.op === 'SCRIPT' || p.op === 'STRING' || p.op === 'MAP' ? 2 : p.op === 'LONG' ? 1 : 0);
    return out.sort((a, b) => rank(b) - rank(a) || a.at - b.at).slice(0, MAX_POINTERS);
}
