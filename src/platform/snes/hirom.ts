// HiROM addressing and little-endian reads (SNES hardware facts, no game). One owner for what used to be
// copied per domain (docs/cleanup.md 5.1).
//
// In a HiROM image (map mode $21/$31) banks $C0-$FF map the file linearly and $00-$3F / $80-$BF mirror their
// upper halves, so the top two bank bits drop out: $93:84D9, $D3:84D9 and file offset $1384D9 are one byte.
// ExHiROM (banks $40-$7D for the upper 4 MB) is not covered here; see tools/exhirom.

/** File offset of a HiROM bus address (any mirror). */
export function hiromFileOffset(bus: number): number {
    return bus & 0x3fffff;
}

/** 16-bit little-endian value at a file offset (0 past the end). */
export function fileU16(bytes: ArrayLike<number>, offset: number): number {
    return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

/** 24-bit little-endian value at a file offset (0 past the end). */
export function fileU24(bytes: ArrayLike<number>, offset: number): number {
    return fileU16(bytes, offset) | ((bytes[offset + 2] ?? 0) << 16);
}

/** Byte at a HiROM bus address (0 past the end). */
export function busU8(rom: ArrayLike<number>, bus: number): number {
    return rom[hiromFileOffset(bus)] ?? 0;
}

/** 16-bit little-endian value at a HiROM bus address. */
export function busU16(rom: ArrayLike<number>, bus: number): number {
    return fileU16(rom, hiromFileOffset(bus));
}

/** 24-bit little-endian value at a HiROM bus address. */
export function busU24(rom: ArrayLike<number>, bus: number): number {
    return fileU24(rom, hiromFileOffset(bus));
}

/** Write the header checksum of a HiROM image (`$FFDC` complement, `$FFDE` sum); see `writeChecksum`. */
export function fixHiromChecksum(rom: Uint8Array): void {
    writeChecksum(rom, 0xffdc);
}

/**
 * Write a cartridge checksum pair at file offset `at` (complement, then sum; any map) over the whole image.
 * The part past the largest power of two counts as often as the cartridge mirrors it (3 MB: the last
 * MB twice), as the console's own sum does.
 */
export function writeChecksum(rom: Uint8Array, at: number): void {
    rom.set([0xff, 0xff, 0x00, 0x00], at);
    let base = 1;
    while (base * 2 <= rom.length) base *= 2;
    const times = rom.length > base ? base / (rom.length - base) : 1;
    let sum = 0;
    for (let i = 0; i < rom.length; i++) sum = (sum + (i < base ? rom[i] : rom[i] * times)) & 0xffff;
    const inverse = sum ^ 0xffff;
    rom.set([inverse & 0xff, inverse >> 8, sum & 0xff, sum >> 8], at);
}
