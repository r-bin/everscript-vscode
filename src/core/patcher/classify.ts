// Ownership: game-neutral patch content & compression classification — segments extension blocks,
// classifies extension payloads (ASM, strings, pointer tables, graphics, compressed/RLE data), analyzes
// soft-patched game-memory hunks (including trimmed 4-byte hooks and numeric diffs), and builds concise
// plain-English summaries for Normal mode. Pure (no `vscode`, no game imports).

import { fileOf, GROW_GAP } from '../../platform/patches';
import type { MapKind } from '../../platform/roms/header';
import { endsFlow, instructionLength, OPCODES } from '../../platform/snes/opcodes-65816';
import { UNMAPPED } from './annotate';
import type { CompressionKind, ContentAnalysis, ContentKind, GamePointer, HunkInsight, RegionIndex } from './annotate';
import type { ExtensionPointer } from './hooks';

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
const hex6 = (n: number) => n.toString(16).toUpperCase().padStart(6, '0');
const isPrintable = (b: number) => b >= 0x20 && b < 0x7f;
const isLetter = (b: number) => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a);

/** Contiguous extension blocks [start, end), splitting on gaps > GROW_GAP or bank boundaries. */
export function segmentExtensionBlocks(own: Uint8Array, cleanLength: number, bankBytes: number): Array<{ start: number; end: number }> {
    const out: Array<{ start: number; end: number }> = [];
    let start = -1, last = -1;
    for (let i = cleanLength; i < own.length; i++) {
        if (!own[i]) continue;
        const sameBank = start >= 0 && Math.floor(i / bankBytes) === Math.floor(start / bankBytes);
        if (start >= 0 && (!sameBank || i - last > GROW_GAP)) { out.push({ start, end: last + 1 }); start = -1; }
        if (start < 0) start = i;
        last = i;
    }
    if (start >= 0) out.push({ start, end: last + 1 });
    return out;
}

function shannonEntropy(bytes: Uint8Array): number {
    if (!bytes.length) return 0;
    const freq = new Uint32Array(256);
    for (let i = 0; i < bytes.length; i++) freq[bytes[i]]++;
    let h = 0;
    for (let i = 0; i < 256; i++) {
        if (!freq[i]) continue;
        const p = freq[i] / bytes.length;
        h -= p * Math.log2(p);
    }
    return h;
}

function asciiPreview(bytes: Uint8Array, maxLen = 40): string {
    let s = '';
    for (let i = 0; i < bytes.length && s.length < maxLen; i++) {
        const b = bytes[i];
        if (isPrintable(b)) s += String.fromCharCode(b);
        else if (b === 0 || b === 0x0a || b === 0x0d) { if (s && !s.endsWith(' ')) s += ' '; }
    }
    return s.trim();
}

function isPlainAscii(bytes: Uint8Array): { ok: boolean; preview: string } {
    if (bytes.length < 6) return { ok: false, preview: '' };
    let okCount = 0, nonZero = 0, letters = 0;
    for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        if (b !== 0) nonZero++;
        if (isPrintable(b) || b === 0 || b === 0x0a || b === 0x0d) okCount++;
        if (isLetter(b)) letters++;
    }
    const ok = nonZero >= 4 && okCount / bytes.length >= 0.8 && letters / nonZero >= 0.35;
    return { ok, preview: ok ? asciiPreview(bytes) : '' };
}

function isPointerTable(bytes: Uint8Array, map: MapKind | null, imageLength: number): boolean {
    if (!map || bytes.length < 9 || bytes.length % 3 !== 0) return false;
    const n = bytes.length / 3;
    let valid = 0;
    for (let i = 0; i < bytes.length; i += 3) {
        const v = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
        const f = fileOf(v, map);
        if (f !== null && f < imageLength) valid++;
    }
    return valid / n >= 0.8;
}

const BAD_ASM = new Set([0x00, 0x02, 0x42, 0xdb]);
const COMMON_ASM = new Set([0x08, 0x20, 0x22, 0x28, 0x48, 0x4b, 0x5a, 0x60, 0x68, 0x6b, 0x7a, 0x85, 0x8d, 0x8f, 0xa2, 0xa5, 0xa9, 0xad, 0xaf, 0xab, 0xc2, 0xda, 0xe2, 0xfa]);

function scoreAsm(bytes: Uint8Array): { ok: boolean; count: number; ended: string | null } {
    let i = 0, count = 0, common = 0, m8 = true, x8 = true;
    while (i < bytes.length && count < 48) {
        const op = bytes[i];
        if (BAD_ASM.has(op)) return { ok: false, count, ended: null };
        const len = instructionLength(op, m8, x8);
        if (i + len > bytes.length) break;
        if (op === 0xc2) { const imm = bytes[i + 1]; if (imm & 0x20) m8 = false; if (imm & 0x10) x8 = false; }
        else if (op === 0xe2) { const imm = bytes[i + 1]; if (imm & 0x20) m8 = true; if (imm & 0x10) x8 = true; }
        if (COMMON_ASM.has(op)) common++;
        count++;
        if (endsFlow(op)) return { ok: count >= 2 && common >= 1, count, ended: OPCODES[op].mnemonic };
        i += len;
    }
    return { ok: count >= 4 && common >= 2, count, ended: null };
}

function isGraphicsLike(bytes: Uint8Array): boolean {
    if (bytes.length < 64 || bytes.length % 32 !== 0) return false;
    let same = 0, total = 0;
    for (let t = 0; t + 32 <= bytes.length; t += 32) {
        for (let row = 0; row < 16; row += 2) {
            const p0 = bytes[t + row], p1 = bytes[t + row + 1];
            const pop0 = p0.toString(2).replace(/0/g, '').length;
            const pop1 = p1.toString(2).replace(/0/g, '').length;
            if ((pop0 === 0 && pop1 === 0) || Math.abs(pop0 - pop1) <= 2) same++;
            total++;
        }
    }
    return total > 0 && same / total >= 0.7;
}

function runRatio(bytes: Uint8Array): number {
    if (bytes.length < 16) return 0;
    let runs = 0;
    for (let i = 1; i < bytes.length; i++) if (bytes[i] === bytes[i - 1]) runs++;
    return runs / (bytes.length - 1);
}

/** Classify a single extension block `[start, end)` using pointers, game annotator, and generic heuristics. */
export function classifyExtensionBlock(
    clean: Uint8Array,
    image: Uint8Array,
    start: number,
    end: number,
    map: MapKind | null,
    incoming: ExtensionPointer[],
    index: RegionIndex | null,
): ContentAnalysis {
    const bytes = image.subarray(start, Math.min(end, image.length));
    const toStart = incoming.filter((p) => p.toBlockStart);
    const gamePtrs: GamePointer[] = toStart
        .filter((p) => p.op === 'SCRIPT' || p.op === 'STRING' || p.op === 'MAP' || p.op === 'TABLE' || p.op === 'PTR24')
        .map((p) => ({ at: p.at, target: p.target, op: p.op as GamePointer['op'], label: p.label, trimmed: p.trimmed, hintKind: p.hintKind, hintCompression: p.hintCompression }));

    const gameHit = index?.classifyBlock(clean, image, start, end, gamePtrs);
    if (gameHit && gameHit.confidence !== 'low') return gameHit;

    // Strong pointer priors
    if (toStart.some((p) => p.op === 'JSL' || p.op === 'JML')) {
        const sc = scoreAsm(bytes);
        return {
            kind: 'asm', label: '65c816 ASM', compression: null, compressionLabel: null,
            confidence: sc.ok ? 'high' : 'medium',
            detail: sc.ended ? `${sc.count} ops · ends with ${sc.ended}` : `Called via ${toStart.find((p) => p.op === 'JSL' || p.op === 'JML')!.op}`,
        };
    }
    const strPtr = toStart.find((p) => p.op === 'STRING' || p.hintKind === 'strings');
    if (strPtr) {
        const comp: CompressionKind = strPtr.hintCompression ?? null;
        return {
            kind: 'strings', label: 'Strings', compression: comp,
            compressionLabel: comp === 'evermore-dict' ? 'Evermore dict' : null,
            confidence: 'high', detail: asciiPreview(bytes) || strPtr.label,
        };
    }
    const scrPtr = toStart.find((p) => p.op === 'SCRIPT' || p.hintKind === 'everscript');
    if (scrPtr) return { kind: 'everscript', label: 'Everscript', compression: null, compressionLabel: null, confidence: 'high', detail: scrPtr.label };
    const mapPtr = toStart.find((p) => p.op === 'MAP' || p.hintKind === 'map');
    if (mapPtr) return { kind: 'map', label: 'Map data', compression: mapPtr.hintCompression ?? null, compressionLabel: mapPtr.hintCompression === 'evermore-lzss' ? 'Evermore LZSS' : null, confidence: 'high', detail: mapPtr.label };

    // Generic byte heuristics (check high entropy before ASM so compressed payloads never masquerade as short code)
    const asc = isPlainAscii(bytes);
    if (asc.ok) return { kind: 'strings', label: 'Strings', compression: null, compressionLabel: null, confidence: 'medium', detail: asc.preview ? `"${asc.preview}"` : 'Plain ASCII' };
    if (isPointerTable(bytes, map, image.length)) return { kind: 'pointers', label: 'Pointer table', compression: null, compressionLabel: null, confidence: 'medium', detail: `${bytes.length / 3} × 24-bit entries` };
    if (bytes.length >= 48) {
        const h = shannonEntropy(bytes);
        const compThresh = bytes.length >= 512 ? 7.2 : bytes.length >= 128 ? 6.85 : 9;
        if (h >= compThresh) return { kind: 'data', label: 'Compressed data', compression: 'compressed', compressionLabel: `High entropy (${h.toFixed(1)} b/B)`, confidence: 'medium', detail: 'Likely compressed payload' };
        const rr = runRatio(bytes);
        if (h < 3.8 && rr >= 0.45 && !isGraphicsLike(bytes)) return { kind: 'data', label: 'RLE / sparse data', compression: 'rle', compressionLabel: 'RLE-like runs', confidence: 'low', detail: `Entropy ${h.toFixed(1)} b/B` };
    }
    const sc = scoreAsm(bytes);
    if (sc.ok) return { kind: 'asm', label: '65c816 ASM', compression: null, compressionLabel: null, confidence: 'medium', detail: sc.ended ? `${sc.count} ops · ends with ${sc.ended}` : `${sc.count}+ valid ops` };
    if (isGraphicsLike(bytes)) return { kind: 'graphics', label: 'Tile graphics', compression: null, compressionLabel: null, confidence: 'low', detail: `${Math.floor(bytes.length / 32)} × 32B tiles` };
    return gameHit ?? { kind: 'data', label: 'Binary data', compression: null, compressionLabel: null, confidence: 'low', detail: `${bytes.length} bytes` };
}

function formatInsn(buf: Uint8Array, at: number, m8 = true, x8 = true): string | null {
    if (at < 0 || at >= buf.length) return null;
    const op = buf[at], spec = OPCODES[op];
    if (!spec) return null;
    const len = instructionLength(op, m8, x8);
    if (at + len > buf.length) return null;
    const b = (k: number) => buf[at + k];
    if (len === 1) return spec.mnemonic;
    if (len === 2) return spec.mode.startsWith('imm') ? `${spec.mnemonic} #$${hex2(b(1))}` : `${spec.mnemonic} $${hex2(b(1))}`;
    if (len === 3) {
        const w = b(1) | (b(2) << 8);
        return spec.mode.startsWith('imm') ? `${spec.mnemonic} #$${hex4(w)}` : `${spec.mnemonic} $${hex4(w)}`;
    }
    const l = b(1) | (b(2) << 8) | (b(3) << 16);
    return `${spec.mnemonic} $${hex6(l)}`;
}

function signedDelta(a: number, b: number): string {
    const d = b - a;
    return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`;
}

function numericSummary(clean: Uint8Array, image: Uint8Array, at: number, length: number): string | null {
    if (at >= clean.length || length < 1 || length > 16) return null;
    const end = Math.min(at + length, clean.length, image.length);
    const n = end - at;
    if (n === 1) return `u8: ${clean[at]} → ${image[at]} (${signedDelta(clean[at], image[at])})`;
    if (n === 2) {
        const a = clean[at] | (clean[at + 1] << 8), b = image[at] | (image[at + 1] << 8);
        return `u16: ${a} → ${b} (${signedDelta(a, b)})`;
    }
    if (n % 2 === 0 && n <= 8) {
        const parts: string[] = [];
        for (let k = 0; k < n; k += 2) {
            const a = clean[at + k] | (clean[at + k + 1] << 8), b = image[at + k] | (image[at + k + 1] << 8);
            if (a !== b) parts.push(`${a}→${b}`);
        }
        return parts.length ? `u16: ${parts.join(', ')}` : null;
    }
    const parts: string[] = [];
    for (let k = 0; k < Math.min(n, 4); k++) if (clean[at + k] !== image[at + k]) parts.push(`${clean[at + k]}→${image[at + k]}`);
    return parts.length ? `u8: ${parts.join(', ')}${n > 4 ? ' …' : ''}` : null;
}

const NUMERIC_KINDS = new Set(['Characters', 'Weapons', 'Alchemy', 'Dog', 'Tables', 'Ring menu', UNMAPPED]);

/** Analyze a game-memory hunk on the soft-patched image, checking up to 3 bytes before for trimmed hooks. */
export function analyzeGameHunk(
    clean: Uint8Array,
    image: Uint8Array,
    at: number,
    length: number,
    map: MapKind | null,
    index: RegionIndex | null,
): HunkInsight {
    const region = index?.region(at) ?? null;
    const gameHit = index?.describeHunk(clean, image, at, length, region);
    if (gameHit) return gameHit;

    // 1. Trimmed or full 4-byte long instruction check (up to 3 bytes before hunk start).
    for (let s = Math.max(0, at - 3); s <= at; s++) {
        if (s + 4 > image.length || s + 4 <= at) continue;
        const op = image[s], mode = OPCODES[op]?.mode;
        if (mode !== 'long' && mode !== 'longx') continue;
        const bus = image[s + 1] | (image[s + 2] << 8) | (image[s + 3] << 16);
        const tgt = fileOf(bus, map);
        if (tgt === null || (tgt < clean.length && op !== 0x22 && op !== 0x5c)) continue;
        if (tgt >= clean.length || (op === 0x22 || op === 0x5c)) {
            const was = formatInsn(clean, s) ?? `$${hex6(s)}`;
            const now = formatInsn(image, s) ?? `${OPCODES[op].mnemonic} $${hex6(bus)}`;
            const trimmed = s < at;
            return { kind: 'asm', label: trimmed ? 'Trimmed hook' : 'Long jump / op', compressionLabel: null, summary: `${was} → ${now}`, detail: tgt >= clean.length ? `Targets extension $${hex6(tgt)}` : undefined };
        }
    }

    // 2. Plain ASCII string edit with surrounding context.
    const ctxStart = Math.max(0, at - 8), ctxEnd = Math.min(clean.length, image.length, at + length + 8);
    if (region?.kind === 'Strings' || (isPlainAscii(image.subarray(ctxStart, ctxEnd)).ok && isPlainAscii(clean.subarray(ctxStart, ctxEnd)).ok)) {
        const oldTxt = asciiPreview(clean.subarray(ctxStart, ctxEnd), 32);
        const newTxt = asciiPreview(image.subarray(ctxStart, ctxEnd), 32);
        if (oldTxt !== newTxt) return { kind: 'strings', label: 'Text edit', compressionLabel: null, summary: `"${oldTxt}" → "${newTxt}"` };
    }

    // 3. Numeric diff for tables / stats / unknown small edits.
    const isNum = !region || NUMERIC_KINDS.has(region.kind);
    if (isNum && length <= 16) {
        const num = numericSummary(clean, image, at, length);
        if (num && (!region || region.kind !== 'Code')) {
            const insnNote = region?.kind === UNMAPPED && length <= 4 ? (() => { const a = formatInsn(clean, at), b = formatInsn(image, at); return a && b && a !== b ? `${a} → ${b}` : null; })() : null;
            if (insnNote && (image[at] === 0xea || clean[at] === 0x60 || clean[at] === 0x6b)) {
                return { kind: 'asm', label: 'Code edit', compressionLabel: null, summary: insnNote };
            }
            return { kind: 'numbers', label: 'Numeric values', compressionLabel: null, summary: num, detail: insnNote ?? undefined };
        }
    }

    // 4. Short 65c816 code edit.
    if ((region?.kind === 'Code' || !region || region.kind === UNMAPPED) && length <= 8) {
        const was = formatInsn(clean, at), now = formatInsn(image, at);
        if (was && now && was !== now) return { kind: 'asm', label: 'Code edit', compressionLabel: null, summary: `${was} → ${now}` };
    }

    return { kind: 'data', label: region?.kind || 'Data edit', compressionLabel: null, summary: `${length} byte${length === 1 ? '' : 's'} changed` };
}

const BLOCK_PLAIN: Record<ContentKind, string> = {
    asm: 'Custom code',
    strings: 'Text & dialogue',
    everscript: 'Events & scripts',
    map: 'Maps',
    graphics: 'Graphics',
    pointers: 'Extra data',
    numbers: 'Balance & stats',
    data: 'Extra data',
};

const TOUCH_PLAIN: Record<string, string> = {
    Strings: 'Text & dialogue',
    Scripts: 'Events & scripts',
    Maps: 'Maps',
    Characters: 'Characters',
    Weapons: 'Weapons',
    Alchemy: 'Alchemy',
    Dog: 'Dog',
    'Ring menu': 'Menus',
    Music: 'Music',
    Graphics: 'Graphics',
    Sprites: 'Graphics',
    Animations: 'Graphics',
    Palettes: 'Colors',
};

/** Build a concise, jargon-free summary for Normal mode (max 3 clauses). */
export function summarizePatchIntent(
    touches: Array<{ kind: string; bytes: number }>,
    blocks: Array<{ kind: ContentKind; label: string; compressionLabel: string | null; suspicious: boolean }>,
    _pointerCount: number,
    hunkKinds: Map<ContentKind, number>,
): string {
    const out: string[] = [];
    const add = (label: string) => {
        if (label && !out.includes(label) && out.length < 3) out.push(label);
    };
    for (const b of blocks) add(BLOCK_PLAIN[b.kind] ?? 'Extra data');
    for (const t of touches) {
        if (t.kind === 'Extension') continue;
        if (t.kind === UNMAPPED || t.kind === 'Header' || t.kind === 'Tables' || t.kind === 'Code') {
            const asm = hunkKinds.get('asm') ?? 0, nums = hunkKinds.get('numbers') ?? 0;
            add(nums > asm ? 'Balance & stats' : asm > 0 ? 'Gameplay tweaks' : 'Game tweaks');
        } else {
            add(TOUCH_PLAIN[t.kind] ?? 'Game tweaks');
        }
    }
    return out.join(' · ') || 'No changes';
}
