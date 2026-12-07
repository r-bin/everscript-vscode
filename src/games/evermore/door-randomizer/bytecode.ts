// Ownership: the door randomizer's bytecode — encoders for the commands it writes, relocatability
// checks, safe-NOP analysis, and the 4th-MB HiROM extension allocator. Pure.

import * as crypto from 'crypto';
import { SAVE_AREA, advance, decodeAt, facts, pack, successors, walk, type Instruction, type ScriptRom } from '../script-vm';
import { fileU16 } from '../../../platform/snes/hirom';
import { writeDerivedMarker } from '../derived';

export const MB3 = 0x300000;
export const MB4 = 0x400000;
export const DEFAULT_EXTENSION_OFFSET = 0x318000; // $B1:8000 (upper half, past $B0 OOB zone)
export const DERIVED_MARKER_OFFSET = 0x310000;    // lower half of $B1, outside script space

// $80:D113 reads 32 bytes from bank $B0 ($B0:E293..$B0:E6D1 -> file 0x30E293..0x30E6D1).
// Never allocate scripts inside this range; mirror vanilla wrap bytes there on 3->4 MB extension.
export const BANK_B0_OOB_START = 0x30E293;
export const BANK_B0_OOB_END = 0x30E6D2; // exclusive

/** WRAM save-area addresses used across room transitions (all documented in knowledge/wram). */
export const SAVE_WRAM = {
    IN_ANIMATION_ADDR: 0x22EB,
    IN_ANIMATION_BIT: 5,
    CURRENCY_ADDR: 0x2348,     // u8! ($7E:2349 is AMMO_SELECTED_TYPE)
    CHANGE_MUSIC_ADDR: 0x238D, // u16
    ENTER_DIR_ADDR: 0x238F,    // u16
    PACIFIED_ADDR: 0x23BF,     // u16
    MAP_PALETTE_ADDR: 0x2437,  // u16
    DOG_FORM_ADDR: 0x2443,     // u16
} as const;

export const OPCODE_END = 0x00;
export const OPCODE_LOAD_MAP = 0x22;
export const OPCODE_CALL = 0x29;
export const OPCODE_NOP = 0x4D;

function encodeSmallOrByteConst(val: number): number[] {
    const v = val & 0xFF;
    if (v <= 15) return [0x80 | (0x30 + v)];
    if (v <= 31) return [0x80 | (0x60 + (v - 16))];
    return [0x82, v];
}

/** Encode opcode 0x10 (write_byte to save area $2258 + offset). */
export function encodeSaveByte(addr: number, val: number): number[] {
    const off = addr - SAVE_AREA;
    if (off < 0 || off > 0xFFFF) throw new Error(`save byte address out of range: 0x${addr.toString(16)}`);
    return [0x10, off & 0xFF, (off >> 8) & 0xFF, ...encodeSmallOrByteConst(val)];
}

/** Encode opcode 0x17 (write_word_const to save area $2258 + offset). */
export function encodeSaveWord(addr: number, val: number): number[] {
    const off = addr - SAVE_AREA;
    if (off < 0 || off > 0xFFFF) throw new Error(`save word address out of range: 0x${addr.toString(16)}`);
    const w = val & 0xFFFF;
    return [0x17, off & 0xFF, (off >> 8) & 0xFF, w & 0xFF, (w >> 8) & 0xFF];
}

/** Encode opcode 0x0C (set_flag in save area $2258 + bit). */
export function encodeSaveFlag(addr: number, bit: number, val: 0 | 1): number[] {
    const off = addr - SAVE_AREA;
    if (off < 0 || off > 0xFFFF || bit < 0 || bit > 7) {
        throw new Error(`save flag out of range: 0x${addr.toString(16)}:${bit}`);
    }
    const bitNum = (off << 3) | (bit & 7);
    return [0x0C, bitNum & 0xFF, (bitNum >> 8) & 0xFF, 0x80 | (0x30 + (val ? 1 : 0))];
}

/** Encode opcode 0x98 player_control(boy | dog): switch control when another character has it (knowledge opcodes/98.md). */
export function encodePlayerControl(who: 'boy' | 'dog'): number[] {
    return [0x98, who === 'dog' ? 0xD1 : 0xD0];
}

/** Encode opcode 0x86 (music_volume 0..255). */
export function encodeMusicVolume(vol: number): number[] {
    return [0x86, 0x82, vol & 0xFF];
}

/** Encode opcode 0x59 (music_fade_out). */
export function encodeMusicFadeOut(): number[] {
    return [0x59];
}

/** Encode 5-byte in-place replacement for 0x22 load_map: call(u24) + end. */
export function encodeCallAndEnd(targetBus: number): number[] {
    const packed = pack(targetBus);
    return [OPCODE_CALL, packed & 0xFF, (packed >> 8) & 0xFF, (packed >> 16) & 0xFF, OPCODE_END];
}

/**
 * A pseudo room dispatcher: one load_map site left from several places of a reused map (the castle's two
 * sides) runs the arrival of the place the selector holds. Per case `if! (cell == value) goto next;
 * call arrival; end`, then the default's `call; end` (a value no case names lands there too).
 * A flag tests the bit (`0x85` flag read), a word compares (`0x09` read, push, constant, `==`).
 */
export function encodeDispatcher(cases: ReadonlyArray<{ addr: number; bit?: number; value: number; targetBus: number }>, defaultBus: number): number[] {
    const bytes: number[] = [];
    const call = encodeCallAndEnd;
    for (const c of cases) {
        const off = c.addr - SAVE_AREA;
        if (off < 0 || off > 0xFFFF) throw new Error(`dispatch cell out of range: 0x${c.addr.toString(16)}`);
        const skip = call(c.targetBus).length;
        if (c.bit !== undefined) {
            const idx = (off << 3) | (c.bit & 7);
            // jump_if_false (0x09) when the case wants the bit set, jump_if_true (0x08) when it wants it clear.
            bytes.push(c.value ? 0x09 : 0x08, 0x85, idx & 0xFF, (idx >> 8) & 0xFF, skip & 0xFF, skip >> 8);
        } else {
            const v = c.value & 0xFFFF;
            const k = v <= 15 ? [0x30 + v] : v <= 0xFF ? [0x02, v] : [0x04, v & 0xFF, v >> 8];
            bytes.push(0x09, 0x09, off & 0xFF, (off >> 8) & 0xFF, 0x29, ...k, 0x80 | 0x22, skip & 0xFF, skip >> 8);
        }
        bytes.push(...call(c.targetBus));
    }
    bytes.push(...call(defaultBus));
    return bytes;
}

/** Encode `len` 1-byte 0x4D nop instructions. */
export function encodeNops(len: number): number[] {
    return new Array<number>(len).fill(OPCODE_NOP);
}

/** Decode instruction at `addr` and copy its exact bytecode across 32 KB window boundaries. */
export function copyInstructionBytes(rom: ScriptRom, addr: number): { bytes: number[]; ins: Instruction } {
    const ins = decodeAt(rom, addr);
    const bytes: number[] = [];
    for (let i = 0; i < ins.size; i++) {
        bytes.push(rom.u8(advance(addr, i)));
    }
    return { bytes, ins };
}

/** True when an instruction can safely move to the 4th-MB extension verbatim. */
export function isRelocatableInstruction(ins: Instruction): { ok: boolean; reason?: string } {
    for (const op of ins.operands) {
        if (op.k === 'r16' || op.k === 'rb' || op.k === 'cb' || op.k === 'c16') {
            return { ok: false, reason: `relative operand ${op.k} in ${ins.spec.name || ins.opcode}` };
        }
        if (op.k === 'E') {
            for (const t of op.expr.terms) {
                if (t.spec.area === 'local') {
                    return { ok: false, reason: `slot-local expression read in ${ins.spec.name || ins.opcode}` };
                }
            }
        }
        if (op.k === 'A') {
            for (const e of op.args) {
                for (const t of e.terms) {
                    if (t.spec.area === 'local') {
                        return { ok: false, reason: `slot-local arg expression in ${ins.spec.name || ins.opcode}` };
                    }
                }
            }
        }
        if (op.k === 'Z') {
            for (const e of op.list) {
                for (const t of e.terms) {
                    if (t.spec.area === 'local') {
                        return { ok: false, reason: `slot-local list expression in ${ins.spec.name || ins.opcode}` };
                    }
                }
            }
        }
    }
    const f = facts(ins);
    if ((f.k === 'write' || f.k === 'flag' || f.k === 'tilePair') && f.area === 'local') {
        return { ok: false, reason: `slot-local write in ${ins.spec.name || ins.opcode}` };
    }
    if (f.k === 'call' && f.back) {
        return { ok: false, reason: `relative call_back in ${ins.spec.name || ins.opcode}` };
    }
    return { ok: true };
}

/** Convert a 4th-MB HiROM file offset (0x308000..0x3FFFFF, upper half) to execution bus address ($B0..$BF:8000..FFFF). */
export function fileOffsetToScriptBus(fileOffset: number): number {
    return 0x800000 | fileOffset;
}

/** Parse user `--offset` (file offset like `0x318000` or bus address like `$B1:8000`, `0xB18000`, `$F1:8000`). */
export function parseExtensionOffset(spec?: string): { fileOffset: number; busAddr: number } {
    if (!spec || !spec.trim()) {
        return { fileOffset: DEFAULT_EXTENSION_OFFSET, busAddr: fileOffsetToScriptBus(DEFAULT_EXTENSION_OFFSET) };
    }
    const cleaned = spec.trim().replace(/^\$/, '').replace(/:/g, '').replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{5,6}$/.test(cleaned)) {
        throw new Error(`Invalid --offset "${spec}": expected hex address like 0x318000 or $B1:8000`);
    }
    const raw = parseInt(cleaned, 16);
    const fileOffset = raw >= 0x800000 ? (raw & 0x3FFFFF) : raw;
    if (fileOffset < MB3 || fileOffset >= MB4) {
        throw new Error(`Extension offset 0x${fileOffset.toString(16)} must lie in the 4th MB (0x308000..0x3FFFFF)`);
    }
    if ((fileOffset & 0x8000) === 0) {
        throw new Error(
            `Extension offset 0x${fileOffset.toString(16)} is in a lower bank half ($0000-$7FFF); script bytecode requires an upper half ($8000-$FFFF), e.g. 0x${(fileOffset | 0x8000).toString(16)}`,
        );
    }
    return { fileOffset, busAddr: fileOffsetToScriptBus(fileOffset) };
}

/** Sequential allocator inside 4th-MB upper bank halves, keeping scripts contiguous and avoiding $B0 OOB. */
export class ExtensionAllocator {
    cursor: number;
    startOffset: number;
    bytesUsed: number;
    bankSkips: number;
    oobSkips: number;

    constructor(startFileOffset: number = DEFAULT_EXTENSION_OFFSET) {
        if (startFileOffset < MB3 || startFileOffset >= MB4 || (startFileOffset & 0x8000) === 0) {
            throw new Error(`Invalid extension start offset 0x${startFileOffset.toString(16)}`);
        }
        this.startOffset = startFileOffset;
        this.cursor = startFileOffset;
        this.bytesUsed = 0;
        this.bankSkips = 0;
        this.oobSkips = 0;
    }

    allocate(bytes: readonly number[]): { fileOffset: number; busAddr: number } {
        const size = bytes.length;
        if (size <= 0 || size > 0x8000) {
            throw new Error(`Script allocation size ${size} out of bounds (1..32768)`);
        }
        for (;;) {
            if ((this.cursor & 0x8000) === 0) {
                this.cursor = (this.cursor & 0xFF0000) | 0x8000;
                this.bankSkips++;
            }
            const bankEnd = (this.cursor & 0xFF0000) + 0x10000;
            if (this.cursor + size > bankEnd) {
                this.cursor = bankEnd + 0x8000;
                this.bankSkips++;
                continue;
            }
            // Avoid $80:D113 Mode 2 OOB read region in bank $B0.
            if (this.cursor < BANK_B0_OOB_END && this.cursor + size > BANK_B0_OOB_START) {
                this.cursor = BANK_B0_OOB_END;
                this.oobSkips++;
                continue;
            }
            if (this.cursor + size > MB4) {
                throw new Error(`4th-MB extension overflow at 0x${this.cursor.toString(16)} (needed ${size} bytes)`);
            }
            const fileOffset = this.cursor;
            this.cursor += size;
            this.bytesUsed += size;
            return { fileOffset, busAddr: fileOffsetToScriptBus(fileOffset) };
        }
    }
}

/**
 * Walk linear predecessor chain backwards from `changeMapAt` inside `scriptEntry` and return
 * prep instructions safe to NOP (0x4D) in place because control enters them on a single fallthrough
 * path to `changeMapAt` and no other edge shares them.
 */
export function findSafeNopPreps(
    rom: ScriptRom,
    scriptEntry: number,
    changeMapAt: number,
    candidatePrepAddrs: ReadonlySet<number>,
    sharedAddrs: ReadonlySet<number>,
): Array<{ addr: number; size: number }> {
    if (candidatePrepAddrs.size === 0) return [];
    const w = walk(rom, [scriptEntry], false);
    if (!w.instructions.has(changeMapAt)) return [];

    const preds = new Map<number, number[]>();
    for (const [addr, ins] of w.instructions) {
        for (const succ of successors(ins)) {
            const list = preds.get(succ);
            if (list) list.push(addr);
            else preds.set(succ, [addr]);
        }
    }

    const safe: Array<{ addr: number; size: number }> = [];
    const seen = new Set<number>([changeMapAt]);
    let cur = changeMapAt;
    for (;;) {
        if (cur === scriptEntry) break;
        const pList = preds.get(cur);
        if (!pList || pList.length !== 1) break;
        const prevAddr = pList[0];
        if (seen.has(prevAddr)) break;
        seen.add(prevAddr);
        const prevIns = w.instructions.get(prevAddr);
        if (!prevIns) break;
        if (prevIns.flow !== 'next' && prevIns.flow !== 'yield' && prevIns.flow !== 'call') break;
        if (candidatePrepAddrs.has(prevAddr) && !sharedAddrs.has(prevAddr)) {
            safe.push({ addr: prevAddr, size: prevIns.size });
        }
        cur = prevAddr;
    }
    return safe;
}

/** Strip optional 512-byte SMC copier header and extend a 3 MB HiROM to a 4 MB HiROM buffer. */
export function extendRomTo4Mb(source: Uint8Array): { base: Uint8Array; image: Uint8Array } {
    const base = source.length % 1024 === 512 ? source.subarray(512) : source;
    if (base.length !== MB3 && base.length !== MB4) {
        throw new Error(`Expected 3 MB or 4 MB Evermore HiROM, got ${base.length} bytes`);
    }
    const image = new Uint8Array(MB4);
    image.set(base);
    if (base.length === MB3) {
        image.fill(0xFF, MB3, MB4);
        // Preserve $80:D113 Mode 2 OOB read bytes from the 3 MB wrap mirror.
        for (let off = BANK_B0_OOB_START; off < BANK_B0_OOB_END; off++) {
            image[off] = base[off % base.length];
        }
    }
    return { base: Uint8Array.from(base), image };
}

/** Set ROM size header ($FFD7 = 4 MB), write EVSX derived marker, and recompute SNES checksum. */
export function finalizeHiRom(image: Uint8Array, base: Uint8Array): void {
    image[0xFFD7] = 0x0C;
    writeDerivedMarker(image, DERIVED_MARKER_OFFSET, { baseSha1: crypto.createHash('sha1').update(base).digest('hex'), kind: 'door-randomizer' });
    image[0xFFDC] = 0xFF;
    image[0xFFDD] = 0xFF;
    image[0xFFDE] = 0x00;
    image[0xFFDF] = 0x00;
    let sum = 0;
    for (let i = 0; i < image.length; i++) sum += image[i];
    const cs = sum & 0xFFFF;
    const comp = cs ^ 0xFFFF;
    image[0xFFDE] = cs & 0xFF;
    image[0xFFDF] = (cs >> 8) & 0xFF;
    image[0xFFDC] = comp & 0xFF;
    image[0xFFDD] = (comp >> 8) & 0xFF;
}

/** Read the 16-bit SNES checksum & complement from a HiROM image. */
export function readHiRomChecksum(image: Uint8Array): { checksum: number; complement: number; valid: boolean } {
    const complement = fileU16(image, 0xFFDC);
    const checksum = fileU16(image, 0xFFDE);
    return { checksum, complement, valid: (checksum ^ complement) === 0xFFFF };
}
