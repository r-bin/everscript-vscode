// Where patches meant to go into one ROM write the same bytes. Each patch is applied to the clean ROM on its
// own; a byte belongs to a patch when the patch changes it (or, for formats that say which bytes they write,
// writes it at all). A byte two patches own is a collision. No game: file offsets, the header from
// roms/header.ts, bus addresses from the map the header names. Used by the Patcher panel (src/core/patcher/) and
// the patch:collisions CLI (tools/patch-collisions/).

import { readHeader } from '../roms/header';
import type { MapKind } from '../roms/header';

/** One patch, applied alone to the clean ROM. */
export interface AppliedPatch {
    name: string;
    /** The clean ROM with this patch alone applied. */
    image: Uint8Array;
    /** Byte ranges [start, end) the format says it writes (IPS records), unchanged bytes included; null: only what changed counts. */
    writes: Array<[number, number]> | null;
    /** Bytes of growth fill ($00 past the clean end, after its last own byte) taken out when it was read (files.ts). */
    removedFill?: number;
}

/**
 * conflict: two patches leave different values (one patch loses, whichever goes last wins).
 * revert: one patch changes the byte, another writes the clean value back (order decides whether the change survives).
 * same: every patch writes the same new value (harmless, but they depend on the same byte; worth knowing).
 * checksum: the header checksum and its complement, which every patcher and Asar rewrite; recompute after merging.
 */
export type CollisionKind = 'conflict' | 'revert' | 'same' | 'checksum';

export interface Collision {
    kind: CollisionKind;
    /** File offset (no copier header) and length of a run of bytes with the same patches and kind. */
    at: number;
    length: number;
    /** The patches involved, in the order given, and the bytes each leaves there. */
    patches: Array<{ name: string; bytes: number[] }>;
    /** The clean ROM's bytes there (empty past its end). */
    clean: number[];
}

export interface Report {
    collisions: Collision[];
    /** Per patch: how many bytes it owns, and its size when it grows the ROM. */
    patches: Array<{ name: string; bytes: number; size: number }>;
    map: MapKind | null;
}

/** Bytes a patch writes past the clean ROM's end count only when not this fill (what patchers pad a grown ROM with). */
export const GROW_FILL = 0x00;
/** Fill bytes between a patch's bytes past the clean end that still belong to it (most code has a $00 within this). */
export const GROW_GAP = 32;

/** The bytes a patch owns, as a mask over `size` bytes: 1 changes the byte (or fills a short gap past the clean end), 2 writes the clean value back. */
export function ownership(clean: Uint8Array, p: AppliedPatch, size: number): Uint8Array {
    const own = new Uint8Array(size);
    const changes = (i: number) => (i < clean.length ? p.image[i] !== clean[i] : i < p.image.length && p.image[i] !== GROW_FILL);
    if (p.writes) {
        for (const [start, end] of p.writes) {
            // Past the clean end there is no clean value to write back: a record's fill there (growing the ROM) is not the patch's.
            for (let i = start; i < Math.min(end, size); i++) own[i] = changes(i) ? 1 : i < clean.length ? 2 : 0;
        }
    } else {
        for (let i = 0; i < Math.min(p.image.length, size); i++) if (changes(i)) own[i] = 1;
    }
    // Past the clean end a $00 inside the patch's code (an operand) is its byte too: short fill gaps belong to it.
    let last = -1;
    for (let i = clean.length; i < Math.min(p.image.length, size); i++) {
        if (!own[i]) continue;
        if (last >= 0 && i - last > 1 && i - last <= GROW_GAP) own.fill(1, last + 1, i);
        last = i;
    }
    return own;
}

/** Rank of a byte's kind inside a run: a run is as bad as its worst byte. */
const RANK: Record<CollisionKind, number> = { same: 0, revert: 1, conflict: 2, checksum: 3 };

/** Every byte two or more patches own, in runs of one set of patches (a run takes its worst byte's kind). */
export function findCollisions(clean: Uint8Array, patches: AppliedPatch[]): Report {
    const header = readHeader(clean);
    const size = Math.max(clean.length, ...patches.map((p) => p.image.length));
    const owns = patches.map((p) => ownership(clean, p, size));
    const checksumAt = header ? header.offset + 0x1c : -1;
    const collisions: Collision[] = [];
    let open: Collision | null = null;
    let openKey = '';
    const count = new Uint8Array(size);
    for (const own of owns) for (let i = 0; i < size; i++) if (own[i]) count[i]++;
    for (let i = 0; i < size; i++) {
        if (count[i] < 2) { open = null; continue; }
        const who: number[] = [];
        for (let k = 0; k < patches.length; k++) if (owns[k][i]) who.push(k);
        const changers = who.filter((k) => owns[k][i] === 1);
        if (changers.length === 0) { open = null; continue; }
        const values = new Set(changers.map((k) => patches[k].image[i]));
        const checksum = checksumAt >= 0 && i >= checksumAt && i < checksumAt + 4;
        const kind: CollisionKind = checksum ? 'checksum' : values.size > 1 ? 'conflict' : changers.length < who.length ? 'revert' : 'same';
        const key = `${checksum}:${who.join(',')}`;
        if (!open || key !== openKey || open.at + open.length !== i) {
            open = { kind, at: i, length: 0, patches: who.map((k) => ({ name: patches[k].name, bytes: [] })), clean: [] };
            openKey = key;
            collisions.push(open);
        }
        if (RANK[kind] > RANK[open.kind]) open.kind = kind;
        open.length++;
        who.forEach((k, n) => open!.patches[n].bytes.push(patches[k].image[i] ?? 0));
        if (i < clean.length) open.clean.push(clean[i]);
    }
    return {
        collisions,
        patches: patches.map((p, k) => ({ name: p.name, bytes: owns[k].reduce((n, b) => n + (b ? 1 : 0), 0), size: p.image.length })),
        map: header?.kind ?? null,
    };
}

/** The bus address the console reads a file offset at, in the map the header names. */
export function busOf(offset: number, map: MapKind | null): number | null {
    if (map === 'hirom') return offset < 0x400000 ? 0xc00000 | offset : null;
    if (map === 'exhirom') return offset < 0x400000 ? 0xc00000 | offset : offset < 0x7e0000 ? offset : null;
    if (map === 'lorom') return offset < 0x400000 ? ((0x80 | (offset >> 15)) << 16) | 0x8000 | (offset & 0x7fff) : null;
    return null;
}

/** The file offset a bus address reads (null: not ROM, e.g. WRAM, registers, a lower half in a HiROM system bank). */
export function fileOf(bus: number, map: MapKind | null): number | null {
    const bank = bus >>> 16, addr = bus & 0xffff;
    if (bank === 0x7e || bank === 0x7f || bank > 0xff) return null;
    if (map === 'lorom') return addr >= 0x8000 ? ((bank & 0x7f) << 15) | (addr & 0x7fff) : null;
    if (map !== 'hirom' && map !== 'exhirom') return null;
    const full = (bank & 0x7f) >= 0x40;                  // $40-$7D, $C0-$FF: the whole bank is ROM
    if (!full && addr < 0x8000) return null;             // $00-$3F, $80-$BF: only the upper half
    const low4 = ((bank & 0x3f) << 16) | addr;
    // ExHiROM: $C0-$FF and $80-$BF read the first 4 MB, $40-$7D and $00-$3F the second.
    return map === 'exhirom' && bank < 0x80 ? 0x400000 + low4 : low4;
}

/** Bytes of file per bank in the map: a move by whole banks keeps every 16-bit address inside the bank. */
export const bankSizeOf = (map: MapKind | null) => (map === 'lorom' ? 0x8000 : 0x10000);

/** The largest file the map can address (HiROM, LoROM: 4 MB; ExHiROM: up to the banks WRAM shadows). */
export const romLimitOf = (map: MapKind | null) => (map === 'exhirom' ? 0x7e0000 : 0x400000);

/** The clean ROM with every patch applied in order (later patches win where they collide). */
export function mergePatches(clean: Uint8Array, patches: AppliedPatch[]): Uint8Array {
    const size = Math.max(clean.length, ...patches.map((p) => p.image.length));
    const out = new Uint8Array(size);
    out.set(clean);
    for (const p of patches) {
        const own = ownership(clean, p, size);
        for (let i = 0; i < size; i++) if (own[i]) out[i] = p.image[i];
    }
    return out;
}
