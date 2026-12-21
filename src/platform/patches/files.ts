// Ownership: turning a patch file's bytes into the clean ROM with that patch alone applied, and writing the
// merged ROM (checksum, size byte, padding). Shared by the Patcher panel (src/core/patcher/) and the
// patch:collisions CLI. Asar sources are not read here: assembling needs a process (each caller runs Asar
// and hands in the image as a built ROM). Game-neutral.

import { applyIps, readIps } from '../ips';
import { applyBps } from '../bps';
import { readHeader, stripCopierHeader } from '../roms/header';
import { writeChecksum } from '../snes/hirom';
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
        return { name, image: applyIps(clean, bytes), writes: records.map((r) => [r.at, r.at + r.bytes.length] as [number, number]) };
    }
    if (format === 'bps') return { name, image: applyBps(clean, bytes), writes: null };
    if (format === 'rom') return { name, image: new Uint8Array(stripCopierHeader(bytes)), writes: null };
    if (format === 'asar') throw new Error(`${name}: an Asar source must be assembled first`);
    throw new Error(`${name}: unknown patch type (.ips, .bps, .asm or a patched ROM)`);
}

/**
 * Makes a merged ROM loadable: its size byte grown to fit, a grown ROM padded with $00 to that size (Asar
 * stops at its last byte; the console's sum needs a real size) and the header checksum pair written.
 * Returns the ROM to use (a new array when padded); null when there is no header to write into.
 */
export function fixMergedChecksum(merged: Uint8Array, cleanLength: number): Uint8Array | null {
    const header = readHeader(merged);
    if (!header) return null;
    let log2 = header.romSizeLog2Kb;
    while (log2 < 0x10 && (1024 << log2) < merged.length) log2++;
    let out = merged;
    if (merged.length > cleanLength && merged.length < (1024 << log2)) {
        out = new Uint8Array(1024 << log2);
        out.set(merged);
    }
    out[header.offset + 0x17] = log2;
    writeChecksum(out, header.offset + 0x1c);
    return out;
}
