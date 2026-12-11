// Ownership: what a built Evermore ROM starts with, for every tab that builds one (Party, World, Dark
// Forest, the map editor): the room the game begins in instead of the intro, Start skipping the intro without
// a save, and the cheat menu (hold L and R). Pure:
// the host reads the cheat menu's .asm and its names (host.ts). Facts and evidence: README.md.

import { encode, measure } from '../../../platform/snes/asm65816';
import type { AsmError } from '../../../platform/snes/asm65816';
import { hiromFileOffset as fileOf } from '../../../platform';

import { PLAY_STARTS } from './menu';
import type { PlayPick } from './menu';

export { PLAY_MENU, PLAY_STARTS, playPick } from './menu';
export type { PlayPick, PlayStart, StartChoice } from './menu';

/** Where a start puts the party: a room and a spot in 8 px units. */
export interface StartRoom { room: number; x: number; y: number }

/** The room and spot of a start; null for the game's own beginning. */
export const START_ROOMS: Record<'brian' | 'jungle', StartRoom> = {
    brian: { room: 0x15, x: 0x17, y: 0x28 },
    jungle: { room: 0x5b, x: 4, y: 55 },
};

/** The intro's first script. A start replaces it; nothing else enters there. */
export const INTRO_FIRST_CODE = 0x92e0ca;
/** Brian's room's enter script pointer: empty in the game, so the room never gives control by itself. */
const BRIAN_ENTER = 0x928084;
/** Script commands: unfreeze the Boy and the Dog, fade in; end. */
const UNFREEZE_FADE_IN = [0xc1, 0x26], END = 0x00;
/**
 * `<0x2262, 0x02> = 1` (set_flag, bit (0x2262 - 0x2258) * 8 + 1): the Jaguar Ring. The run step tests it at
 * $90:82AB and walks without it (knowledge/wram/RUN_BUTTON.md); every start has it, so the Boy can run.
 */
const JAGUAR_RING = [0x0c, 0x51, 0x00, 0xb1];
/** `load_map x, y, room` (the room a word). */
const loadMap = (at: StartRoom): number[] => [0x22, at.x, at.y, at.room, 0x00];

const word = (v: number): number[] => [v & 0xff, (v >> 8) & 0xff];

/** Writes `now` at `bus`, where the US ROM has `was`. */
function patch(rom: Uint8Array, bus: number, was: readonly number[], now: readonly number[]): void {
    if (was.some((b, i) => rom[fileOf(bus) + i] !== b)) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
    rom.set(now, fileOf(bus));
}

/**
 * The game begins in `at` instead of the intro: `prelude` (script bytes: what to hand out first), the Jaguar Ring, then the room.
 * Brian's room gets an enter script of its own, behind the start, unless the build gave it one.
 */
export function writeStart(rom: Uint8Array, at: StartRoom, prelude: readonly number[] = []): void {
    const start = [...prelude, ...JAGUAR_RING, ...loadMap(at), END];
    rom.set(start, fileOf(INTRO_FIRST_CODE));
    if (at.room !== START_ROOMS.brian.room) return;
    if (rom.subarray(fileOf(BRIAN_ENTER), fileOf(BRIAN_ENTER) + 3).some(Boolean)) return;
    const enter = INTRO_FIRST_CODE + start.length;
    rom.set([...UNFREEZE_FADE_IN, END], fileOf(enter));
    // A script pointer: the offset from $92:8000, three bytes.
    const offset = enter - 0x928000;
    patch(rom, BRIAN_ENTER, [0, 0, 0], [offset & 0xff, (offset >> 8) & 0xff, offset >> 16]);
}

/**
 * Start skips the 1965 intro without a save. Room $31's enter script arms the skip (`<0x22ea, 0x08> = 1`, which
 * lets the field tick turn Start into `<0x22ea, 0x20>`) only when `<0x22ea, 0x04>` (no save found at power-on) is
 * clear: `if (<0x22ea, 0x04>) goto $92:E4BD` at $92:E4AB. Its jump distance becomes 0, so the arming always runs.
 */
const INTRO_SKIP_GATE = 0x92e4ab;
export function letStartSkipIntro(rom: Uint8Array): void {
    patch(rom, INTRO_SKIP_GATE, [0x08, 0x85, 0x92, 0x04, 0x0c, 0x00], [0x08, 0x85, 0x92, 0x04, 0x00, 0x00]);
}

/**
 * A build with what its menu asked for: the start (with `prelude` before it), the intro skip, the cheat menu and the
 * held extras (`code`: needed for those two). A build that already begins in Brian's room (the map editor puts the
 * edited room there) keeps its spot for `brian`. Returns the ROM: `rom`, or a 4 MB copy for the added code.
 */
export function applyPlay(rom: Uint8Array, pick: PlayPick, code: PlayCode | null, prelude: readonly number[] = []): Uint8Array {
    const intro = rom.subarray(fileOf(INTRO_FIRST_CODE), fileOf(INTRO_FIRST_CODE) + 5);
    const inBrians = intro[0] === 0x22 && intro[3] === START_ROOMS.brian.room && intro[4] === 0;
    if (pick.start !== 'vanilla' && !(pick.start === 'brian' && inBrians && !prelude.length)) writeStart(rom, START_ROOMS[pick.start], prelude);
    if (pick.skipIntro && rom[fileOf(INTRO_SKIP_GATE) + 4] === 0x0c) letStartSkipIntro(rom);
    let out = pick.cheats && code ? addCheatMenu(rom, code) : rom;
    const held = { flags: (pick.invincible ? HOLD_INVINCIBLE : 0) | (pick.noclip ? HOLD_NOCLIP : 0), atlas: !!pick.atlas };
    if (code && (held.flags || held.atlas)) out = addHolds(out, code, held);
    return out;
}

/** The code a build may add (the cheat menu, the held extras), and how its names (game routines, WRAM) become addresses. */
export interface PlayCode { asm: string; holds: string; resolve(name: string): number | undefined }
/** The cheat menu's code is a `PlayCode` (its `asm`). */
export type CheatMenu = PlayCode;

/** Where the cheat menu goes: the last bank of a 4th MB, which no other build reaches. */
export const CHEAT_MENU_AT = 0xff0000;
const MB4 = 0x400000, BANK = 0x10000;
/** The field loop's call of its per-frame tick; the menu's hook calls it in turn. */
const FIELD_TICK_CALL = 0x8ee543, FIELD_TICK = 0x8ee41e;
const jsl = (bus: number): number[] => [0x22, ...word(bus), bus >> 16];

/** `asm` assembled at `at`: its bytes and labels. Throws on the first errors. */
function assemble(file: string, asm: string, at: number, resolve: (name: string) => number | undefined): { bytes: Uint8Array; labels: Map<string, number> } {
    const errors: AsmError[] = [], measured = measure(file, asm, errors), labels = new Map<string, number>();
    for (const [label, offset] of measured.labels) labels.set(label, at + offset);
    const bytes = encode(measured, at, (name) => labels.get(name) ?? resolve(name), errors);
    if (errors.length) throw new Error(errors.slice(0, 5).map((e) => `${e.file}:${e.line}: ${e.message}`).join('\n'));
    return { bytes: Uint8Array.from(bytes), labels };
}

/** `rom` with a 4th MB (a copy filled with $FF), and `bytes` written at `at` there when that space is unused. */
function intoMb4(rom: Uint8Array, bytes: Uint8Array, at: number, size: number, what: string): Uint8Array {
    let out = rom;
    if (rom.length < MB4) {
        out = new Uint8Array(MB4).fill(0xff);
        out.set(rom);
    }
    const area = out.subarray(fileOf(at), fileOf(at) + size);
    if (bytes.length > size || area.some((b) => b !== area[0])) throw new Error(`${what} needs $${at.toString(16).toUpperCase()} in the 4th MB, and this ROM uses it.`);
    out.set(bytes, fileOf(at));
    return out;
}

/** The routine the field loop's call reaches now (the game's tick, or code chained before it). */
function fieldTickNow(rom: Uint8Array): number {
    const at = fileOf(FIELD_TICK_CALL);
    if (rom[at] !== 0x22) throw new Error('This needs the unchanged US ROM: $8EE543 holds something else.');
    return rom[at + 1] | rom[at + 2] << 8 | rom[at + 3] << 16;
}

/** The cheat menu (hold L and R in the field) written into `rom` when it has 4 MB, else into a 4 MB copy; returns that ROM. Throws when its space is in use. */
export function addCheatMenu(rom: Uint8Array, menu: CheatMenu): Uint8Array {
    const { bytes, labels } = assemble('cheat_menu.asm', menu.asm, CHEAT_MENU_AT, menu.resolve);
    const out = intoMb4(rom, bytes, CHEAT_MENU_AT, HOLDS_AT - CHEAT_MENU_AT, 'The cheat menu');
    patch(out, FIELD_TICK_CALL, jsl(FIELD_TICK), jsl(labels.get('cheat_menu_hook')!));
    return out;
}

/** The held extras' bits (holds.asm `holds_flags`): +$10 bit $02 invincible, +$11 bit $04 no clip, as one word. */
const HOLD_INVINCIBLE = 0x0002, HOLD_NOCLIP = 0x0400;
/** Where holds.asm goes: the end of the cheat menu's bank. */
export const HOLDS_AT = 0xfff000;

/**
 * The held extras (holds.asm): set again every field frame for the Boy and the Dog. Chained before whatever the field
 * loop calls now (the cheat menu's hook or the game's tick). Returns the ROM, with a 4th MB when it had none.
 */
export function addHolds(rom: Uint8Array, code: PlayCode, held: { flags: number; atlas: boolean }): Uint8Array {
    const next = fieldTickNow(rom);
    const { bytes, labels } = assemble('holds.asm', code.holds, HOLDS_AT, (name) => name === 'play_holds_next' ? next : code.resolve(name));
    const set = (label: string, v: number) => { const o = labels.get(label)! - HOLDS_AT; bytes[o] = v & 0xff; bytes[o + 1] = v >> 8; };
    set('holds_flags', held.flags);
    set('holds_atlas', held.atlas ? 1 : 0);
    const out = intoMb4(rom, bytes, HOLDS_AT, BANK - (HOLDS_AT & 0xffff), 'The held extras');
    patch(out, FIELD_TICK_CALL, jsl(next), jsl(labels.get('play_holds')!));
    return out;
}
