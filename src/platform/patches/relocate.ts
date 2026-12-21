// Autocorrect (CLI --autocorrect, the Patcher's Autocorrect button): moves what a patch put in extension memory out of another patch's way. Extension memory is
// space the clean ROM does not use: past its end, and ranges the caller declares free (CLI `--free`). Bytes in the
// game's own memory never move: the game reaches them by addresses we cannot see, and reordering them breaks it.
//
// How a move stays correct:
// - A patch's footprint in one bank (its extension bytes there, gaps of fill inside included) moves as one
//   piece and by whole banks, so every 16-bit address inside that bank (JSR, JMP, branch, table, data read
//   with the bank set by PHK : PLB) still points at the same byte.
// - Every 24-bit value in the bytes the patch writes (JSL, JML, long loads, pointer tables, its hooks in the
//   game's code) that points into the moved piece gets the new bank.
// - Bank bytes the patch sets up by hand get the new bank too: LDA #bank : PHA : PLB, PEA + PLB, MVN / MVP.
// - What cannot be told apart is reported, not guessed: another LDA #bank. Not seen: a later patch calling into
//   a moved piece of another (the earlier patch's own code sits at the old address; the bytes cannot say whose).
// The earlier patch (command-line order) stays; later ones move. A move is listed with every rewrite, to be read.

import { bankSizeOf, fileOf, GROW_FILL, GROW_GAP, ownership, romLimitOf } from './collisions';
import type { AppliedPatch } from './collisions';
import type { MapKind } from '../roms/header';

export interface Rewrite { at: number; kind: 'long' | 'bank'; was: number; now: number }

export interface Move {
    patch: string;
    /** File offsets of the piece's first byte, before and after; the piece's span in bytes. */
    from: number;
    to: number;
    span: number;
    rewrites: Rewrite[];
    /** Things the move could not settle; the patch may need a hand fix there. */
    warnings: string[];
}

export interface Correction {
    patches: AppliedPatch[];
    moves: Move[];
    /** Pieces in another patch's way that found no free bank, or that sit in the game's own memory. */
    stuck: string[];
}


const hex6 = (n: number, w = 6) => '$' + n.toString(16).toUpperCase().padStart(w, '0');

/** Moves later patches' extension pieces off bytes earlier patches own. `free`: extra [start, end) file ranges. */
export function autocorrect(clean: Uint8Array, patches: AppliedPatch[], map: MapKind | null, free: Array<[number, number]>): Correction {
    const bank = bankSizeOf(map), limit = romLimitOf(map);
    const isFree = (i: number) => i >= clean.length || free.some(([s, e]) => i >= s && i < e);
    const size = Math.max(limit, clean.length, ...patches.map((p) => p.image.length));
    const taken = new Uint8Array(size), takenValue = new Uint8Array(size);
    const out: AppliedPatch[] = [], moves: Move[] = [], stuck: string[] = [];

    for (const original of patches) {
        let p = original;
        let own = ownership(clean, p, size);
        for (const piece of pieces(own, isFree, bank)) {
            const [start, end] = piece;
            // Identical bytes (a shared include) stay shared; only a piece that differs somewhere moves.
            let clash = false;
            for (let i = start; i < end && !clash; i++) clash = taken[i] === 1 && own[i] > 0 && takenValue[i] !== p.image[i];
            if (!clash) continue;
            const target = findBank(start, end, own, bank, limit, (i) => isFree(i) && !taken[i] && !own[i]);
            if (target === null) { stuck.push(`${p.name}: ${hex6(start)}-${hex6(end - 1)} has no free bank at the same offsets`); continue; }
            const move = relocate(clean, p, own, start, end, target - start, map, bank);
            p = { name: p.name, image: move.image, writes: null };
            own = ownership(clean, p, size);
            moves.push(move.move);
        }
        // Collisions in the game's own memory are not ours to move.
        for (let i = 0; i < Math.min(size, p.image.length); i++) {
            if (own[i] && taken[i] && !isFree(i) && takenValue[i] !== p.image[i]) { stuck.push(`${p.name}: ${hex6(i)} is in the game's own memory, used by an earlier patch too`); break; }
        }
        for (let i = 0; i < size; i++) if (own[i] && !taken[i]) { taken[i] = 1; takenValue[i] = p.image[i] ?? 0; }
        out.push(p);
    }
    return { patches: out, moves, stuck };
}

/** A patch's extension footprint as pieces [start, end), one bank at most each, small fill gaps inside. */
function pieces(own: Uint8Array, isFree: (i: number) => boolean, bank: number): Array<[number, number]> {
    const list: Array<[number, number]> = [];
    let start = -1, last = -1;
    for (let i = 0; i < own.length; i++) {
        if (!own[i] || !isFree(i)) continue;
        const sameBank = start >= 0 && Math.floor(i / bank) === Math.floor(start / bank);
        if (start >= 0 && (!sameBank || i - last > GROW_GAP)) { list.push([start, last + 1]); start = -1; }
        if (start < 0) start = i;
        last = i;
    }
    if (start >= 0) list.push([start, last + 1]);
    // Pieces of one bank move together: 16-bit addresses can reach across them.
    const byBank = new Map<number, [number, number]>();
    for (const [s, e] of list) {
        const b = Math.floor(s / bank), had = byBank.get(b);
        byBank.set(b, had ? [had[0], e] : [s, e]);
    }
    return [...byBank.values()];
}

/** A file offset for `start` a whole number of banks away where every byte the piece owns lands free: upward first. */
function findBank(start: number, end: number, own: Uint8Array, bank: number, limit: number, ok: (i: number) => boolean): number | null {
    const owned: number[] = [];
    for (let i = start; i < end; i++) if (own[i]) owned.push(i);
    const tries: number[] = [];
    for (let d = bank; end + d <= limit; d += bank) tries.push(d);
    for (let d = -bank; start + d >= 0; d -= bank) tries.push(d);
    for (const d of tries) {
        let fits = true;
        for (let k = 0; k < owned.length && fits; k++) fits = ok(owned[k] + d);
        if (fits) return start + d;
    }
    return null;
}

function relocate(clean: Uint8Array, p: AppliedPatch, own: Uint8Array, start: number, end: number, delta: number,
    map: MapKind | null, bank: number): { image: Uint8Array; move: Move } {
    const image = new Uint8Array(Math.max(p.image.length, end + delta));
    image.set(p.image);
    // Only the bytes the patch owns move; holes in the piece keep whatever is there.
    const moved: Array<[number, number]> = [];
    for (let i = start; i < end; i++) if (own[i]) { moved.push([i, image[i]]); image[i] = i < clean.length ? clean[i] : GROW_FILL; }
    for (const [i, v] of moved) image[i + delta] = v;
    // What the patch writes now: its old bytes outside the piece, and the piece at its new place.
    const writes = (i: number) => (i >= start + delta && i < end + delta && own[i - delta] > 0) || (own[i] > 0 && (i < start || i >= end));
    const move: Move = { patch: p.name, from: start, to: start + delta, span: end - start, rewrites: [], warnings: [] };
    const banks = delta / bank;
    const inPiece = (f: number | null) => f !== null && f >= start && f <= end;
    const shifted = (busBank: number) => busBank + banks;
    const pieceBanks = new Set<number>();
    const low = map === 'lorom' ? 0x8000 | (start & 0x7fff) : start & 0xffff;
    for (let b = 0; b < 0x100; b++) if (fileOf((b << 16) | low, map) === start) pieceBanks.add(b);
    const lastWindow = image.length - 2;
    for (let i = 0; i < lastWindow; i++) {
        if (!writes(i) && !writes(i + 1) && !writes(i + 2)) continue;
        const v = image[i] | (image[i + 1] << 8) | (image[i + 2] << 16);
        const f = fileOf(v, map);
        if (inPiece(f)) {
            const now = v + (banks << 16);
            if (fileOf(now, map) !== f! + delta) { move.warnings.push(`${hex6(i)}: ${hex6(v)} points into the piece, but its mirror has no bank ${banks > 0 ? '+' : ''}${banks}`); continue; }
            image.set([now & 0xff, (now >> 8) & 0xff, now >> 16], i);
            move.rewrites.push({ at: i, kind: 'long', was: v, now });
            i += 2;
            continue;
        }
        bankByte(image, i, pieceBanks, shifted, move);
    }
    return { image, move };
}

/** LDA #bank : PHA : PLB (8- or 16-bit A), PEA + PLB, MVN / MVP with the piece's bank: shifted. Another LDA #bank: a warning. */
function bankByte(image: Uint8Array, i: number, banks: Set<number>, shifted: (b: number) => number, move: Move) {
    const op = image[i], a = image[i + 1], b = image[i + 2];
    const set = (at: number) => { const was = image[at]; image[at] = shifted(was); move.rewrites.push({ at, kind: 'bank', was, now: image[at] }); };
    if (op === 0xa9 && banks.has(a)) {
        // 8-bit A (A9 bb 48 AB) or 16-bit A (A9 bb 00 48 AB: PLB pulls the low byte).
        if ((b === 0x48 && image[i + 3] === 0xab) || (b === 0x00 && image[i + 3] === 0x48 && image[i + 4] === 0xab)) set(i + 1);
        else move.warnings.push(`${hex6(i)}: LDA #$${a.toString(16).toUpperCase()} may be the piece's bank (not changed)`);
    } else if (op === 0xf4 && image[i + 3] === 0xab && (banks.has(a) || banks.has(b))) {
        if (banks.has(a)) set(i + 1);
        if (banks.has(b)) set(i + 2);
    } else if ((op === 0x54 || op === 0x44) && (banks.has(a) || banks.has(b))) {
        if (banks.has(a)) set(i + 1);
        if (banks.has(b)) set(i + 2);
    }
}
