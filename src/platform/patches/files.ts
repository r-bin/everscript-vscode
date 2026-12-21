// Ownership: turning a patch file's bytes into the clean ROM with that patch alone applied, and writing the
// merged ROM (checksum, size byte, padding). Shared by the Patcher panel (src/core/patcher/) and the
// patch:collisions CLI. Asar sources are not read here: assembling needs a process (each caller runs Asar
// and hands in the image as a built ROM). Game-neutral.

import { applyIps, readIps } from '../ips';
import { applyBps } from '../bps';
import { readHeader, stripCopierHeader } from '../roms/header';
import { writeChecksum } from '../snes/hirom';
import { GROW_FILL, ownership } from './collisions';
import type { AppliedPatch } from './collisions';

/** How a file is read, by its extension: IPS, BPS, an Asar source (assembled by the caller) or a built ROM. */
export type PatchFormat = 'ips' | 'bps' | 'asar' | 'rom';

export function patchFormatOf(name: string): PatchFormat | null {
    const ext = (/\.[^./\\]+$/.exec(name)?.[0] ?? '').toLowerCase();
    if (ext === '.ips') return 'ips';
    if (ext === '.bps') return 'bps';
    if (ext === '.asm' || ext === '.asar') return 'asar';
    if (['.sfc', '.smc', '.bin', '.rom'].includes(ext)) return 'rom';
    return null;
}

/**
 * The clean ROM with the patch in `bytes` applied alone. IPS records count every byte they cover; a BPS is
 * checked against the clean ROM's CRC-32 (throws for another ROM); a built ROM is its difference from the
 * clean one (copier header dropped). An Asar source throws: assemble it first and pass the image as 'rom'.
 */
export function applyPatchFile(clean: Uint8Array, name: string, bytes: Uint8Array, format = patchFormatOf(name)): AppliedPatch {
    if (format === 'ips') {
        const { records } = readIps(bytes);
        return withoutGrowthFill(clean, { name, image: applyIps(clean, bytes), writes: records.map((r) => [r.at, r.at + r.bytes.length] as [number, number]) });
    }
    if (format === 'bps') return withoutGrowthFill(clean, { name, image: applyBps(clean, bytes), writes: null });
    if (format === 'rom') return withoutGrowthFill(clean, { name, image: new Uint8Array(stripCopierHeader(bytes)), writes: null });
    if (format === 'asar') throw new Error(`${name}: an Asar source must be assembled first`);
    throw new Error(`${name}: unknown patch type (.ips, .bps, .asm or a patched ROM)`);
}

/**
 * Takes out a patch's growth fill: the $00 bytes past the clean end that are not its own (a patch that grows
 * the ROM to its new size by writing zeros, e.g. RLE records over a whole MB). Those bytes say nothing: the merged
 * ROM is padded to a real size anyway (padGrown). The image ends at the patch's last own byte; past the clean end
 * its IPS record ranges become its own runs only. `removedFill` counts the zeros taken out.
 */
export function withoutGrowthFill(clean: Uint8Array, p: AppliedPatch): AppliedPatch {
    if (p.image.length <= clean.length) return p;
    // Its own bytes past the end: not fill, and short $00 gaps between them (operands) — ownership() decides.
    const own = ownership(clean, p, p.image.length);
    let end = p.image.length, removed = 0;
    while (end > clean.length && !own[end - 1]) end--;
    // Counted: zeros it writes (IPS records); a built ROM or BPS says nothing about writes, so its zero tail.
    const fill = (i: number) => !own[i] && p.image[i] === GROW_FILL;
    if (p.writes) { for (const [s, e] of p.writes) for (let i = Math.max(s, clean.length); i < e; i++) if (fill(i)) removed++; }
    else for (let i = end; i < p.image.length; i++) if (fill(i)) removed++;
    if (!removed && end === p.image.length) return p;
    // What it writes past the end: only its own runs, so no range claims the fill.
    const writes = p.writes && [
        ...p.writes.filter(([s]) => s < clean.length).map(([s, e]) => [s, Math.min(e, clean.length)] as [number, number]),
        ...ownRuns(own, clean.length, end),
    ];
    return { ...p, image: p.image.slice(0, end), writes, ...(removed ? { removedFill: removed } : {}) };
}

function ownRuns(own: Uint8Array, from: number, to: number): Array<[number, number]> {
    const runs: Array<[number, number]> = [];
    for (let i = from; i < to; i++) {
        if (!own[i]) continue;
        const s = i;
        while (i < to && own[i]) i++;
        runs.push([s, i]);
    }
    return runs;
}

/** A ROM grown past the clean one, padded with $00 to the next size the header's size byte can name; that size code. */
export function padGrown(merged: Uint8Array, cleanLength: number): { rom: Uint8Array; log2: number | null } {
    const header = readHeader(merged);
    let log2 = header ? header.romSizeLog2Kb : 0;
    while (log2 < 0x10 && (1024 << log2) < merged.length) log2++;
    if (merged.length <= cleanLength || merged.length >= (1024 << log2)) return { rom: merged, log2: header ? log2 : null };
    const rom = new Uint8Array(1024 << log2);
    rom.set(merged);
    return { rom, log2: header ? log2 : null };
}

/**
 * Makes a merged ROM loadable: its size byte grown to fit, a grown ROM padded with $00 to that size (Asar
 * stops at its last byte; the console's sum needs a real size) and the header checksum pair written.
 * Returns the ROM to use (a new array when padded); null when there is no header to write into.
 */
export function fixMergedChecksum(merged: Uint8Array, cleanLength: number): Uint8Array | null {
    const header = readHeader(merged);
    if (!header) return null;
    const { rom: out, log2 } = padGrown(merged, cleanLength);
    out[header.offset + 0x17] = log2!;
    writeChecksum(out, header.offset + 0x1c);
    return out;
}
