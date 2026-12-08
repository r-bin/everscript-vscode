// Ownership: the IPS patch format — the one writer (`ipsDiff`) and reader (`parseIps`, `applyIps`).
// Game-neutral: a patch is the difference between two byte arrays.
//
// Format: "PATCH", records, "EOF", then optionally a 3-byte size (the truncate extension most
// patchers read). A record is a 3-byte big-endian offset, a 2-byte length and the bytes; length 0
// is an RLE record (2-byte count, 1 byte value). Offsets reach 16 MiB. A record may not start at
// 0x454F46: those three bytes read as "EOF" and end the patch, so such a record starts a byte early.

const EOF_AT = 0x454f46;
const MAX_AT = 0xffffff;
const MAX_LEN = 0xffff;
/** A run of equal bytes this long or longer becomes an RLE record (shorter runs cost more as one). */
const RLE_MIN = 9;
/** Unchanged bytes between two changes that stay inside one record (a new record costs 5). */
const JOIN_GAP = 5;

export interface IpsRecord { at: number; bytes: Uint8Array }

/** The IPS patch that turns `base` into `target`; a shorter target carries the truncate size. */
export function ipsDiff(base: Uint8Array, target: Uint8Array): Uint8Array {
    if (target.length > MAX_AT + 1) throw new Error(`IPS reaches 16 MiB; this ROM is ${target.length} bytes`);
    const out: number[] = [0x50, 0x41, 0x54, 0x43, 0x48];
    const differs = (i: number) => i >= base.length || base[i] !== target[i];
    const push = (at: number, bytes: ArrayLike<number>) => {
        out.push(at >> 16, (at >> 8) & 0xff, at & 0xff, bytes.length >> 8, bytes.length & 0xff);
        for (let k = 0; k < bytes.length; k++) out.push(bytes[k]);
    };
    const pushRle = (at: number, n: number, v: number) => out.push(at >> 16, (at >> 8) & 0xff, at & 0xff, 0, 0, n >> 8, n & 0xff, v);
    let i = 0;
    while (i < target.length) {
        if (!differs(i)) { i++; continue; }
        let start = i;
        if (start === EOF_AT) start--;            // the byte before is unchanged: writing it again is harmless
        // A run of one value: RLE.
        let run = 1;
        while (start + run < target.length && run < MAX_LEN && target[start + run] === target[start]) run++;
        if (run >= RLE_MIN) { pushRle(start, run, target[start]); i = start + run; continue; }
        // A literal record: up to the next stretch of JOIN_GAP unchanged bytes, or a run worth RLE.
        let end = start + 1;
        while (end < target.length && end - start < MAX_LEN) {
            if (differs(end)) {
                let r = 1;
                while (end + r < target.length && r < RLE_MIN && target[end + r] === target[end]) r++;
                if (r >= RLE_MIN) break;
                end++;
                continue;
            }
            let gap = 0;
            while (end + gap < target.length && gap < JOIN_GAP && !differs(end + gap)) gap++;
            if (gap >= JOIN_GAP || end + gap >= target.length) break;
            end += gap;
        }
        if (end === EOF_AT) end++;                // the next record must not start there either
        push(start, target.subarray(start, Math.min(end, start + MAX_LEN)));
        i = Math.min(end, start + MAX_LEN);
    }
    out.push(0x45, 0x4f, 0x46);
    if (target.length < base.length) out.push(target.length >> 16, (target.length >> 8) & 0xff, target.length & 0xff);
    return Uint8Array.from(out);
}

/** The records of an IPS patch (RLE expanded) and its truncate size, if it has one. */
export function readIps(ips: Uint8Array): { records: IpsRecord[]; truncate: number | null } {
    const text = (a: number, n: number) => String.fromCharCode(...ips.subarray(a, a + n));
    if (text(0, 5) !== 'PATCH') throw new Error('not an IPS patch');
    const records: IpsRecord[] = [];
    let p = 5;
    for (; p + 3 <= ips.length;) {
        if (text(p, 3) === 'EOF') { p += 3; break; }
        const at = (ips[p] << 16) | (ips[p + 1] << 8) | ips[p + 2], n = (ips[p + 3] << 8) | ips[p + 4];
        p += 5;
        if (n) { records.push({ at, bytes: ips.slice(p, p + n) }); p += n; }
        else { const len = (ips[p] << 8) | ips[p + 1]; records.push({ at, bytes: new Uint8Array(len).fill(ips[p + 2]) }); p += 3; }
    }
    const truncate = p + 3 === ips.length ? (ips[p] << 16) | (ips[p + 1] << 8) | ips[p + 2] : null;
    return { records, truncate };
}

/** IPS records (offset, bytes; RLE records expanded). */
export const parseIps = (ips: Uint8Array): IpsRecord[] => readIps(ips).records;

/** `base` with `ips` applied: grown where a record writes past its end, cut to the truncate size. */
export function applyIps(base: Uint8Array, ips: Uint8Array): Uint8Array {
    const { records, truncate } = readIps(ips);
    let size = base.length;
    for (const r of records) size = Math.max(size, r.at + r.bytes.length);
    const out = new Uint8Array(size);
    out.set(base);
    for (const r of records) out.set(r.bytes, r.at);
    return truncate !== null ? out.slice(0, truncate) : out;
}
