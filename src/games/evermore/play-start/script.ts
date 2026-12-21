// Ownership: event-script commands a build writes into the ROM (the start, an enter script, a test kit), each with
// its bytes and the line an Asar export prints for it: a macro of asar/evermore-script.asm, named as Everscript
// names the command. The macros and these bytes must agree; the Party export's Asar round trip checks it. Pure.

/** One command: what goes into the ROM, and how the export says it. */
export interface ScriptCommand { bytes: readonly number[]; line: string }
/** A number, or a number with the header name the export writes for it (`[0x22da, 'WEAPONS_OWNED']`). */
export type Named = number | readonly [number, string];

/** Where `write_word` addresses count from (SCRIPT_VARS). */
const SCRIPT_VARS = 0x2258;
const value = (n: Named): number => (typeof n === 'number' ? n : n[0]);
const text = (n: Named): string => (typeof n !== 'number' ? n[1] : n < 10 ? String(n) : '$' + n.toString(16).toUpperCase().padStart(n > 0xff ? 4 : 2, '0'));
const word = (v: number): number[] => [v & 0xff, (v >> 8) & 0xff];
const line = (macro: string, args: readonly string[], why?: string): string => {
    const call = `    %${macro}(${args.join(', ')})`;
    return why ? `${call.padEnd(47)} ; ${why}` : call;
};
/** A constant as the last part of an expression, as `%value` writes it. */
function constant(v: number): number[] {
    if (v >= 0 && v < 16) return [0xb0 + v];
    if (v >= 16 && v < 32) return [0xe0 + v - 16];
    if (v >= 0 && v < 256) return [0x82, v];
    return [0x84, ...word(v)];
}

/** `write_word`: the word at `address` becomes `v` (opcode $18). */
export const writeWord = (address: Named, v: Named, why?: string): ScriptCommand =>
    ({ bytes: [0x18, ...word(value(address) - SCRIPT_VARS), 0x84, ...word(value(v))], line: line('write_word', [text(address), text(v)], why) });

/** `write_byte`: the byte at `address` becomes `v` (opcode $14, the game's form for byte-sized save variables). */
export const writeByte = (address: Named, v: Named, why?: string): ScriptCommand =>
    ({ bytes: [0x14, ...word(value(address) - SCRIPT_VARS), ...constant(value(v))], line: line('write_byte', [text(address), text(v)], why) });

/** `write_bytes`: `count` bytes from `address` each become `v` (a `write_byte` each). */
export const writeBytes = (address: Named, count: Named, v: Named, why?: string): ScriptCommand =>
    ({ bytes: Array.from({ length: value(count) }, (_, k) => writeByte(value(address) + k, v).bytes).flat(), line: line('write_bytes', [text(address), text(count), text(v)], why) });

/** `set_flag`: bit `bit` (0-7) of the byte at `address` (SCRIPT_VARS + a byte) becomes `on` (opcode $0C; the operand
 *  counts bits from SCRIPT_VARS, so the game's own `<0x2261, 0x01> = 1` is `$0C $48 $00 $B1`). */
export const setFlag = (address: Named, bit: number, on: boolean, why?: string): ScriptCommand =>
    ({ bytes: [0x0c, ...word((value(address) - SCRIPT_VARS) * 8 + bit), on ? 0xb1 : 0xb0], line: line('set_flag', [text(address), String(bit), on ? '1' : '0'], why) });

/** `call_id`: runs the game's global script `id` (opcode $A3, the id a byte), as the game's doors call their room-change setup. */
export const callId = (id: Named, why?: string): ScriptCommand => ({ bytes: [0xa3, value(id)], line: line('call_id', [text(id)], why) });

/** `attribute_bit`: the Boy or the Dog gets the switch `selector` (opcode $A9). */
export const attributeBit = (who: 'boy' | 'dog', selector: Named, why?: string): ScriptCommand =>
    ({ bytes: [0xa9, who === 'boy' ? 0xd0 : 0xd1, ...constant(value(selector))], line: line('attribute_bit', [who === 'boy' ? 'EXPR_BOY' : 'EXPR_DOG', text(selector)], why) });

/** `load_map`: the party goes to `room` at (x, y) in 8-pixel units; ends the script (opcode $22). */
export const loadMap = (x: number, y: number, room: Named, why?: string): ScriptCommand =>
    ({ bytes: [0x22, x, y, ...word(value(room))], line: line('load_map', [String(x), String(y), text(room)], why) });

export const fadeIn = (why?: string): ScriptCommand => ({ bytes: [0x26], line: line('fade_in', [], why) });
export const unfreezeBoyAndDog = (why?: string): ScriptCommand => ({ bytes: [0xc1], line: line('unfreeze_boy_and_dog', [], why) });
export const end = (why?: string): ScriptCommand => ({ bytes: [0x00], line: line('end', [], why) });

/** A script pointer to `label` at `at`: three bytes, the offset from $92:8000. */
export const scriptPointer = (at: number, label: string): ScriptCommand =>
    ({ bytes: [...word(at - 0x928000), (at - 0x928000) >> 16], line: line('script_pointer', [label]) });

export const scriptBytes = (list: readonly ScriptCommand[]): number[] => list.flatMap((c) => [...c.bytes]);
