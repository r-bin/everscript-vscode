// Ownership: the BPS patch format, reader only (`applyBps`). Game-neutral: a patch turns one byte array
// into another and names both by CRC-32, so a patch made for another ROM is caught before it is used.
//
// Format (written from the public BPS specification): "BPS1", then three numbers (source size, target size,
// metadata size), the metadata, the actions, and a 12-byte footer: CRC-32 of source, target and the patch
// before that last CRC. Numbers are variable-length: 7 bits a byte, low first, the top bit ends the number,
// and every continuation adds one more step (`value += shift` after each byte) so no number has two spellings.
// An action is one number: its low 2 bits the kind, the rest length - 1.
//   0 SourceRead  copy `length` bytes of the source at the output position
//   1 TargetRead  `length` literal bytes follow
//   2 SourceCopy  a signed relative move of the source cursor (low bit = sign), then copy from the source
//   3 TargetCopy  the same against the output written so far (may overlap itself: a run)

import { crc32 } from './crc32';

/** `source` turned into the patch's target; throws when the patch or its source does not match its CRCs. */
export function applyBps(source: Uint8Array, bps: Uint8Array): Uint8Array {
    if (bps.length < 4 + 12 || String.fromCharCode(...bps.subarray(0, 4)) !== 'BPS1') throw new Error('not a BPS patch');
    const footer = bps.length - 12;
    const u32 = (at: number) => (bps[at] | (bps[at + 1] << 8) | (bps[at + 2] << 16) | (bps[at + 3] << 24)) >>> 0;
    if (crc32(bps.subarray(0, bps.length - 4)) !== u32(footer + 8)) throw new Error('BPS patch is damaged (patch CRC)');
    let p = 4;
    const num = () => {
        let value = 0, shift = 1;
        for (;;) {
            if (p >= footer) throw new Error('BPS patch is damaged (number past the actions)');
            const b = bps[p++];
            value += (b & 0x7f) * shift;
            if (b & 0x80) return value;
            shift *= 128;
            value += shift;
        }
    };
    const sourceSize = num(), targetSize = num(), metaSize = num();
    p += metaSize;
    if (source.length !== sourceSize || crc32(source) !== u32(footer)) {
        throw new Error(`BPS patch is for another ROM (wants ${sourceSize} bytes, CRC ${u32(footer).toString(16).padStart(8, '0')})`);
    }
    const out = new Uint8Array(targetSize);
    let o = 0, sourceAt = 0, targetAt = 0;
    const room = (n: number) => { if (o + n > targetSize) throw new Error('BPS patch is damaged (writes past the target)'); };
    while (p < footer) {
        const action = num(), kind = action & 3, length = (action >> 2) + 1;
        room(length);
        if (kind === 0) { out.set(source.subarray(o, o + length), o); o += length; }
        else if (kind === 1) { out.set(bps.subarray(p, p + length), o); p += length; o += length; }
        else {
            const d = num(), move = (d & 1 ? -1 : 1) * Math.floor(d / 2);
            if (kind === 2) { sourceAt += move; out.set(source.subarray(sourceAt, sourceAt + length), o); sourceAt += length; o += length; }
            else { targetAt += move; for (let k = 0; k < length; k++) out[o++] = out[targetAt++]; }
        }
    }
    if (o !== targetSize || crc32(out) !== u32(footer + 4)) throw new Error('BPS patch is damaged (target CRC)');
    return out;
}
