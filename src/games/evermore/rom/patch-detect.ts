// Ownership: Evermore-specific Patcher detectors — recovers packed Everscript pointers (enter-script table,
// global script table, inline call/call_async), string key pointers, and room pointer table entries (even
// when trimmed to 1–2 delta bytes), classifies extension blocks (room blobs, Evermore LZSS, Evermore
// dictionary strings, Everscript bytecode), and describes game-memory string edits by decoded text.
// Pure (no `vscode`, no core imports — structurally matches core/patcher/annotate.ts).

import { hiromFileOffset } from '../../../platform/snes/hirom';
import { stringText } from '../localizations/strings';
import { MAX_ROOMS, mapTableOffset, parseBlobLayout } from '../maps';
import { decompressLzss } from '../maps/lzss';
import { OPCODES } from '../script-vm/spec';

type ContentKind = 'asm' | 'strings' | 'everscript' | 'map' | 'graphics' | 'pointers' | 'numbers' | 'data';
type CompressionKind = null | 'evermore-lzss' | 'evermore-markov' | 'evermore-dict' | 'evermore-chr' | 'rle' | 'compressed';

export interface EvermoreGamePointer {
    at: number; target: number; op: 'SCRIPT' | 'STRING' | 'MAP' | 'TABLE' | 'PTR24';
    label: string; trimmed: boolean; hintKind?: ContentKind; hintCompression?: CompressionKind;
}

export interface EvermoreContentAnalysis {
    kind: ContentKind; label: string; compression: CompressionKind;
    compressionLabel: string | null; confidence: 'high' | 'medium' | 'low'; detail: string;
}

export interface EvermoreHunkInsight {
    kind: ContentKind; label: string; compressionLabel: string | null; summary: string; detail?: string;
}

const STRING_KEYS = 0x11d000;
const STRING_COUNT = 3002;
const SCRIPT_BANK = 0x128000;
const MAX_PTRS = 160;
const VALID_SUB = new Set([0x00, 0x03, 0x07]);

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
const read16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const read24 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const anyOwned = (own: Uint8Array, s: number, len: number) => {
    for (let k = s; k < s + len; k++) if (k < own.length && own[k]) return true;
    return false;
};
const allOwned = (own: Uint8Array, s: number, len: number) => {
    for (let k = s; k < s + len; k++) if (k >= own.length || !own[k]) return false;
    return true;
};

/** Unpack a 24-bit Evermore script pointer (offset from $92:8000 in 32 KB upper-bank windows) to file offset. */
function unpackScriptFile(v: number): number | null {
    if (v === 0 || v > 0x7fffff) return null;
    const bus = 0x928000 + (v & 0x7fff) + ((v & 0xff8000) << 1);
    const off = hiromFileOffset(bus);
    return off >= 0 ? off : null;
}

/** Find Evermore-specific pointers (enter-script table, script table, inline 0x07/0x29 calls, string keys, map table). */
export function findEvermorePointers(
    clean: Uint8Array,
    image: Uint8Array,
    own: Uint8Array,
    blocks: Array<{ start: number; end: number }>,
): EvermoreGamePointer[] {
    const out: EvermoreGamePointer[] = [];
    const seen = new Set<string>();
    const push = (p: EvermoreGamePointer) => {
        if (out.length >= MAX_PTRS || p.target < clean.length) return;
        const key = `${p.at}:${p.target}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(p);
    };
    const blockStarts = new Set(blocks.map((b) => b.start));

    // 1. Room enter-script table ($12801B..$128000 + word[$128000]), 5-byte entries (packed u24 at +0).
    if (image.length > SCRIPT_BANK + 0x20) {
        const g = SCRIPT_BANK + read16(clean, SCRIPT_BANK);
        for (let off = SCRIPT_BANK + 0x1b; off + 3 <= Math.min(g, image.length); off += 5) {
            if (!anyOwned(own, off, 3)) continue;
            const tgt = unpackScriptFile(read24(image, off));
            if (tgt !== null && tgt >= clean.length) {
                push({ at: off, target: tgt, op: 'SCRIPT', label: 'Enter script', trimmed: !allOwned(own, off, 3), hintKind: 'everscript' });
            }
        }
        // 2. Global script pointer table ($128000 + word[$128000]), 3-byte packed entries.
        let first = clean.length;
        for (let off = g; off + 3 <= Math.min(first, SCRIPT_BANK + 0x7fff, image.length); off += 3) {
            const cVal = read24(clean, off);
            const cTgt = unpackScriptFile(cVal);
            if (cTgt !== null && cTgt > g && cTgt < first) first = cTgt;
            if (!anyOwned(own, off, 3)) continue;
            const tgt = unpackScriptFile(read24(image, off));
            if (tgt !== null && tgt >= clean.length) {
                push({ at: off, target: tgt, op: 'SCRIPT', label: `Script #${(off - g) / 3}`, trimmed: !allOwned(own, off, 3), hintKind: 'everscript' });
            }
        }
    }

    // 3. Inline Everscript call (0x29) and call_async (0x07) opcodes in script space (checking up to 3 bytes before delta).
    const scanEnd = Math.min(image.length, 0x200000) - 3;
    for (let i = SCRIPT_BANK; i < scanEnd && out.length < MAX_PTRS; i++) {
        const op = image[i];
        if (op !== 0x07 && op !== 0x29) continue;
        if (!anyOwned(own, i, 4)) continue;
        const tgt = unpackScriptFile(read24(image, i + 1));
        if (tgt !== null && tgt >= clean.length && (blockStarts.has(tgt) || tgt < image.length)) {
            push({ at: i, target: tgt, op: 'SCRIPT', label: op === 0x29 ? 'Script call' : 'Script async', trimmed: !allOwned(own, i, 4), hintKind: 'everscript' });
            i += 3;
        }
    }

    // 4. String key table ($11D000, 3002 × 3 bytes; bit 23 = Evermore dictionary compression).
    if (image.length > STRING_KEYS + STRING_COUNT * 3) {
        for (let id = 0; id < STRING_COUNT; id++) {
            const o = STRING_KEYS + id * 3;
            if (!anyOwned(own, o, 3)) continue;
            const v = read24(image, o);
            const p = v & 0x7fffff;
            const tgt = ((p >> 15) << 16) | (p & 0x7fff);
            if (tgt >= clean.length) {
                const comp = !!(v & 0x800000);
                push({ at: o, target: tgt, op: 'STRING', label: `String #${id}`, trimmed: !allOwned(own, o, 3), hintKind: 'strings', hintCompression: comp ? 'evermore-dict' : null });
            }
        }
    }

    // 5. Room pointer table (127 × 4 bytes).
    try {
        const mapTable = mapTableOffset(clean);
        for (let id = 0; id < MAX_ROOMS; id++) {
            const o = mapTable + id * 4;
            if (o + 3 > image.length || !anyOwned(own, o, 3)) continue;
            const bus = read24(image, o);
            const tgt = hiromFileOffset(bus);
            if (tgt >= clean.length && tgt < image.length + 0x10000) {
                push({ at: o, target: tgt, op: 'MAP', label: `Room 0x${hex2(id)}`, trimmed: !allOwned(own, o, 3), hintKind: 'map' });
            }
        }
    } catch { /* non-standard layout */ }

    return out;
}

/** Decode an Evermore dictionary-compressed string using clean ROM dictionary tables ($91:F32E..$91:F7D5). */
function tryDecodeEvermoreDict(clean: Uint8Array, image: Uint8Array, start: number, end: number): string | null {
    const read8c = (bus: number) => { const o = hiromFileOffset(bus); return o >= 0 && o < clean.length ? clean[o] : 0; };
    const read16c = (bus: number) => read8c(bus) | (read8c(bus + 1) << 8);
    let addr = start, nextPlain = 0, out = '', steps = 0;
    while (addr < end && out.length < 180 && steps++ < 256) {
        let d = image[addr];
        if (nextPlain) {
            nextPlain--;
            if (!d && !nextPlain) return out.length >= 6 ? out : null;
            out += String.fromCharCode(d);
        } else if (d === 0xc0) {
            addr++;
            if (addr >= end) return null;
            const wordpp = 0x91f46c + (image[addr] << 1);
            let wp = 0x91f7d5 + read16c(wordpp);
            for (let c, k = 0; k < 32 && (c = read8c(wp)); wp++, k++) out += String.fromCharCode(c);
        } else if ((d & 0xc0) === 0xc0) {
            d = (d << 1) & 0x7e;
            const wordpp = 0x91f3ec + d;
            let wp = 0x91f66c + read16c(wordpp);
            for (let c, k = 0; k < 32 && (c = read8c(wp)); wp++, k++) out += String.fromCharCode(c);
        } else if ((d & 0xc0) === 0x40) {
            nextPlain = d & 0x3f;
        } else if ((d & 0xc0) === 0x80) {
            d = (d << 1) & 0xff;
            out += String.fromCharCode(read8c(0x91f32e + d));
            const c2 = read8c(0x91f32f + d);
            if (!c2) return out.length >= 6 ? out : null;
            out += String.fromCharCode(c2);
        } else {
            const c = read8c(0x91f3ae + d);
            if (!c) return out.length >= 6 ? out : null;
            out += String.fromCharCode(c);
        }
        addr++;
    }
    return null;
}

function isGoodText(s: string): boolean {
    if (s.length < 6) return false;
    let ok = 0, letters = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if ((c >= 0x20 && c < 0x7f) || c === 0x0a || c === 0x81 || c === 0x82 || c === 0x87) ok++;
        if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) letters++;
    }
    return ok / s.length >= 0.85 && letters / s.length >= 0.4;
}

/** Check if `[start, end)` looks like a valid Evermore room blob, LZSS block, dictionary string, or Everscript. */
export function classifyEvermoreBlock(
    clean: Uint8Array,
    image: Uint8Array,
    start: number,
    end: number,
    pointers: EvermoreGamePointer[],
): EvermoreContentAnalysis | null {
    const len = end - start;
    if (len < 4 || end > image.length) return null;

    // 1. Room / Map blob layout check.
    if (len >= 0x20) {
        try {
            const layout = parseBlobLayout(image, start);
            const ok = layout.stepLen < 0x1000 && layout.bLen < 0x1000 && layout.tileCount <= 32
                && VALID_SUB.has(layout.block1.subFlag) && VALID_SUB.has(layout.block2.subFlag) && VALID_SUB.has(layout.block3.subFlag)
                && layout.block1.offset > start && layout.block2.offset > layout.block1.offset && layout.block3.offset < end;
            if (ok) {
                const comps: string[] = [];
                if ([layout.block1.subFlag, layout.block2.subFlag, layout.block3.subFlag].includes(0x03)) comps.push('LZSS');
                if ([layout.block1.subFlag, layout.block2.subFlag, layout.block3.subFlag].includes(0x07)) comps.push('Markov');
                const comp = comps.includes('LZSS') ? 'evermore-lzss' : comps.includes('Markov') ? 'evermore-markov' : null;
                return { kind: 'map', label: 'Map data', compression: comp, compressionLabel: comps.length ? `Evermore ${comps.join(' + ')}` : null, confidence: 'high', detail: `Room blob · ${layout.objectCount} objects` };
            }
        } catch { /* not a room blob */ }
    }

    // 2. Standalone Evermore LZSS block: [payloadLen:2][subFlag=0x03][decompSize:2][bitstream...]
    if (len >= 11 && image[start + 2] === 0x03) {
        const payloadLen = read16(image, start), decompSize = read16(image, start + 3);
        if (payloadLen >= 6 && payloadLen <= len + 4 && decompSize >= 8 && decompSize <= 0x10000) {
            try {
                const out = decompressLzss(image, start + 5, decompSize);
                if (out.length === decompSize) {
                    return { kind: 'data', label: 'Compressed block', compression: 'evermore-lzss', compressionLabel: 'Evermore LZSS', confidence: 'high', detail: `${payloadLen} B → ${decompSize} B` };
                }
            } catch { /* not valid LZSS */ }
        }
    }

    // 3. Dictionary-compressed string pointed to by STRING key or passing strict text validation.
    if (pointers.some((p) => p.op === 'STRING' && p.hintCompression === 'evermore-dict')) {
        const txt = tryDecodeEvermoreDict(clean, image, start, end);
        return { kind: 'strings', label: 'Strings', compression: 'evermore-dict', compressionLabel: 'Evermore dict', confidence: 'high', detail: txt ? `"${txt.slice(0, 44)}"` : 'Compressed string' };
    }
    if (len >= 8 && len <= 512 && !pointers.some((p) => p.op === 'SCRIPT')) {
        const txt = tryDecodeEvermoreDict(clean, image, start, end);
        if (txt && isGoodText(txt)) {
            return { kind: 'strings', label: 'Strings', compression: 'evermore-dict', compressionLabel: 'Evermore dict', confidence: 'medium', detail: `"${txt.slice(0, 44)}"` };
        }
    }

    // 4. Everscript pointer prior or bytecode sequence.
    const scrPtr = pointers.find((p) => p.op === 'SCRIPT');
    if (scrPtr) {
        return { kind: 'everscript', label: 'Everscript', compression: null, compressionLabel: null, confidence: 'high', detail: scrPtr.label };
    }
    if (len >= 6 && OPCODES.has(image[start])) {
        const name = OPCODES.get(image[start])?.name ?? '';
        const endsZero = image[end - 1] === 0x00 || image[end - 2] === 0x00;
        if (name && endsZero && ['fade_in', 'fade_out', 'set_flag', 'set_temp_flag', 'write_byte', 'write_word', 'call', 'call_async', 'sound', 'music'].includes(name)) {
            return { kind: 'everscript', label: 'Everscript', compression: null, compressionLabel: null, confidence: 'low', detail: `Starts with ${name}` };
        }
    }
    return null;
}

/** Describe a game-memory string hunk with decoded clean vs patched Evermore text. */
export function describeEvermoreHunk(
    clean: Uint8Array,
    image: Uint8Array,
    at: number,
    _length: number,
    region: { kind: string; name: string } | null,
    stringAt: (offset: number) => number | null,
): EvermoreHunkInsight | null {
    if (!region || region.kind !== 'Strings' || region.name !== 'Strings') return null;
    const id = stringAt(at);
    if (id === null) return null;
    const oldTxt = stringText(clean, id);
    const newTxt = stringText(image, id);
    if (oldTxt !== null && newTxt !== null && oldTxt !== newTxt) {
        return { kind: 'strings', label: `String #${id}`, compressionLabel: null, summary: `"${oldTxt.slice(0, 32)}" → "${newTxt.slice(0, 32)}"` };
    }
    return null;
}
