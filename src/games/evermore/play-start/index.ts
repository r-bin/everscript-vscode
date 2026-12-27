// Ownership: what a built Evermore ROM starts with, for every tab that builds one (Party, World, Dark
// Forest, the map editor): the room the game begins in instead of the intro, Start skipping the intro without
// a save, and the cheat menu (hold L and R). Pure:
// the host reads the cheat menu's .asm and its names (host.ts). Facts and evidence: README.md.

import { hiromFileOffset as fileOf } from '../../../platform';
import { assembleTold, inFeature, notePiece, noteSwitches } from '../../../platform/snes/patch-journal';

import { PLAY_STARTS } from './menu';
import { end, fadeIn, loadMap, scriptBytes, scriptPointer, setFlag, unfreezeBoyAndDog, callId } from './script';
import type { ScriptCommand } from './script';
import type { PlayPick } from './menu';

export { PLAY_MENU, PLAY_STARTS, playPick } from './menu';
export type { PlayPick, PlayStart, StartChoice } from './menu';

/** Where a start puts the party: a room and a spot in 8 px units; `name` is the room's in the Asar headers; `story`:
 *  script commands run just before the room loads, for the version of the room the start wants. */
export interface StartRoom { room: number; x: number; y: number; name?: string; story?: readonly ScriptCommand[] }

/** The room and spot of a start; null for the game's own beginning. */
export const START_ROOMS: Record<'brian' | 'jungle' | 'blimp' | 'crustaciaWest', StartRoom> = {
    brian: { room: 0x15, x: 0x17, y: 0x28, name: 'ROOM_BRIAN' },
    jungle: { room: 0x5b, x: 4, y: 55, name: 'ROOM_JUNGLE' },
    // The game's own west entrance: Crustacia's outside ($68) walks in with load_map($4F, 1, 75). The Boy alone: the
    // room's enter script parks a Dog marked unavailable at tile (1, 1), the top-left corner, frozen ($95:BBFC).
    blimp: { room: 0x4f, x: 1, y: 75, name: 'ROOM_BLIMP_SHORE',
        story: [setFlag([0x2261, 'PARTY_UNAVAILABLE'], 0, true, 'the Dog unavailable: the room parks him top left'),
            callId([0x1d, 'GLOBAL_WEST_ENTRANCE'], "the game's own door does it ($94:EBFD): the walk-in east, the arrival state")] },
    // The game's own east entrance: Crustacia's outside ($68) walks in with load_map($07, 68, 68), with the Dog.
    crustaciaWest: { room: 0x07, x: 68, y: 68, name: 'ROOM_CRUSTACIA_WEST',
        story: [callId([0x19, 'GLOBAL_EAST_ENTRANCE'], "the game's own door does it ($94:EC15): the walk-in west, the arrival state")] },
};

/** The intro's first script. A start replaces it; nothing else enters there. */
export const INTRO_FIRST_CODE = 0x92e0ca;
/** Brian's room's enter script pointer: empty in the game, so the room never gives control by itself. */
const BRIAN_ENTER = 0x928084;
/** Where room $61's enter script ends (its `return` at $92:E3AC): a start must fit before it. */
const INTRO_FIRST_END = 0x92e3ad;
/** Script commands a start runs first that a reader may switch off in the export (`PatchFeature.switches`): what they
 *  hand out, by name. They run before the prelude, which the start needs. */
export interface StartKit { id: string; about: string; commands: readonly ScriptCommand[] }

/** Writes `now` at `bus`, where the US ROM has `was`. */
function patch(rom: Uint8Array, bus: number, was: readonly number[], now: readonly number[]): void {
    if (was.some((b, i) => rom[fileOf(bus) + i] !== b)) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
    rom.set(now, fileOf(bus));
}

/**
 * The game begins in `at` instead of the intro: `kit` and `prelude` (script commands: what to hand out first), then the
 * room. Brian's room gets an enter script of its own, behind the start, unless the build gave it one. Throws when it
 * all outgrows room $61's enter script.
 */
export function writeStart(rom: Uint8Array, at: StartRoom, prelude: readonly ScriptCommand[] = [], kit?: StartKit): void {
    const go = loadMap(at.x, at.y, at.name ? [at.room, at.name] : at.room, 'x, y in 8-pixel cells; ends the script');
    const gifts = kit?.commands ?? [], story = at.story ?? [], bytes = scriptBytes([...gifts, ...prelude, ...story, go]);
    const brian = at.room === START_ROOMS.brian.room && !rom.subarray(fileOf(BRIAN_ENTER), fileOf(BRIAN_ENTER) + 3).some(Boolean);
    const script = [unfreezeBoyAndDog(), fadeIn(), end()];
    if (INTRO_FIRST_CODE + bytes.length + (brian ? scriptBytes(script).length : 0) > INTRO_FIRST_END) throw new Error("The start does not fit in room $61's enter script.");
    rom.set(bytes, fileOf(INTRO_FIRST_CODE));
    const switched = gifts.length > 0 && noteSwitches([{ id: kit!.id, about: kit!.about }]);
    const kitLines = gifts.map((c) => c.line);
    const lines = [...(switched ? [`if !${kit!.id}`, ...kitLines, 'endif'] : kitLines), ...prelude.map((c) => c.line), ...story.map((c) => c.line), go.line, 'warnpc SCRIPT_INTRO_END'];
    notePiece({ kind: 'data', at: INTRO_FIRST_CODE, bytes, org: 'org SCRIPT_INTRO', lines,
        title: `The start: the intro's first script becomes a load_map to ${at.name ?? `room $${at.room.toString(16).toUpperCase()}`}`,
        why: `Written over the intro's first script (room $61's enter script); nothing else enters there.${gifts.length ? `\nFirst it hands out a test kit (!${kit!.id}).` : ''}${prelude.length ? '\nThen what the start itself needs.' : ''}${story.length ? '\nThen the story state the room should be in.' : ''}` });
    if (!brian) return;
    const enter = INTRO_FIRST_CODE + bytes.length, label = 'brian_enter_script';
    const pointer = scriptPointer(enter, label);
    rom.set(scriptBytes(script), fileOf(enter));
    // Its own switch: the start and the room's new enter script are two things a reader may want apart.
    const condition = noteSwitches([{ id: 'BRIAN_ENTER', about: "Brian's room gets an enter script that unfreezes the Boy and the Dog and fades in (0: none, as in the game: the start stays frozen and dark)" }]) ? '!BRIAN_ENTER' : undefined;
    notePiece({ kind: 'data', at: enter, bytes: scriptBytes(script), label, lines: [...script.map((c) => c.line), 'warnpc SCRIPT_INTRO_END'], title: "Brian's room's enter script: unfreeze the Boy and the Dog, fade in",
        why: 'The room has none in the game, so it would never hand over control.', condition });
    patch(rom, BRIAN_ENTER, [0, 0, 0], pointer.bytes);
    notePiece({ kind: 'data', at: BRIAN_ENTER, bytes: [...pointer.bytes], org: 'org SCRIPT_ENTER_BRIAN', lines: [pointer.line], title: "Brian's room's enter script pointer: to its new enter script, behind the start", condition });
}

/**
 * Start skips the 1965 intro without a save. Room $31's enter script arms the skip (`<0x22ea, 0x08> = 1`, which
 * lets the field tick turn Start into `<0x22ea, 0x20>`) only when `<0x22ea, 0x04>` (no save found at power-on) is
 * clear: `if (<0x22ea, 0x04>) goto $92:E4BD` at $92:E4AB. Its jump distance becomes 0, so the arming always runs.
 */
const INTRO_SKIP_GATE = 0x92e4ab;
export function letStartSkipIntro(rom: Uint8Array): void {
    patch(rom, INTRO_SKIP_GATE, [0x08, 0x85, 0x92, 0x04, 0x0c, 0x00], [0x08, 0x85, 0x92, 0x04, 0x00, 0x00]);
    notePiece({ kind: 'data', at: INTRO_SKIP_GATE + 4, bytes: [0x00, 0x00], org: 'org SCRIPT_SKIP_INTRO_DISTANCE', lines: ["    dw 0                                        ; the jump's distance: 0 lands on the next command"],
        title: 'Start skips the intro without a save: one jump distance becomes 0',
        why: "Room $31's enter script arms the skip only when a save exists: a jump_if_true (no save) over the arming.\nWith distance 0 the jump lands on the next command, so the arming always runs." });
}

/**
 * A build with what its menu asked for: the start (with `prelude` before it), the intro skip, the cheat menu and the
 * held extras (`code`: needed for those two). A build that already begins in Brian's room (the map editor puts the
 * edited room there) keeps its spot for `brian`. Returns a new ROM: `rom` is never changed (a host may keep it, as
 * the World tab keeps its seed, and build from it again).
 */
export function applyPlay(source: Uint8Array, pick: PlayPick, code: PlayCode | null, prelude: readonly ScriptCommand[] = [], kit?: StartKit): Uint8Array {
    const rom = Uint8Array.from(source);
    const intro = rom.subarray(fileOf(INTRO_FIRST_CODE), fileOf(INTRO_FIRST_CODE) + 5);
    const inBrians = intro[0] === 0x22 && intro[3] === START_ROOMS.brian.room && intro[4] === 0;
    if (pick.start !== 'vanilla' && !(pick.start === 'brian' && inBrians && !prelude.length && !kit?.commands.length)) {
        const name = PLAY_STARTS.find((s) => s.id === pick.start)?.name ?? pick.start;
        inFeature({ id: 'START', name: `Start: ${name}`, about: `a new game begins in ${name} instead of the intro${kit?.commands.length ? '; a test kit first' : prelude.length ? '; a script hands things out first' : ''}` },
            () => writeStart(rom, START_ROOMS[pick.start as keyof typeof START_ROOMS], prelude, kit));
    }
    if (pick.skipIntro && rom[fileOf(INTRO_SKIP_GATE) + 4] === 0x0c) inFeature({ id: 'SKIP_INTRO', name: 'Start skips the intro', about: 'also without a save' }, () => letStartSkipIntro(rom));
    let out = pick.cheats && code ? inFeature({ id: 'CHEAT_MENU', name: 'Cheat menu', about: 'hold L and R in the field' }, () => addCheatMenu(rom, code)) : rom;
    const held = { flags: (pick.invincible ? HOLD_INVINCIBLE : 0) | (pick.noclip ? HOLD_NOCLIP : 0), atlas: !!pick.atlas, ring: pick.jaguar === true, noclipL: pick.noclipL === true };
    if (code && (held.flags || held.atlas || held.ring || held.noclipL)) out = inFeature({ id: 'HOLDS', name: 'Held extras', about: `${heldText(held)}, set again every field frame` }, () => addHolds(out, code, held));
    if (code && pick.god) out = inFeature({ id: 'GOD', name: 'God mode', about: 'everything at its top once a game, the key items left alone' }, () => addGod(out, code, !pick.cheats));
    if (code && pick.startAlchemy) out = inFeature({ id: 'START_ALCHEMY', name: 'Start button: alchemy selection', about: "Start in the field opens the alchemists' selection for the character that pressed it" }, () => addStartAlchemy(out, code));
    return out;
}

/** The code a build may add (the cheat menu, the held extras), and how its names (game routines, WRAM) become addresses. */
export interface PlayCode {
    asm: string; holds: string; god: string; start: string; resolve(name: string): number | undefined;
    /** The headers' macros (`%sprite_chunk`), for the code to use as Asar would. */
    library?: string;
}
/** The cheat menu's code is a `PlayCode` (its `asm`). */
export type CheatMenu = PlayCode;

/** Where the cheat menu goes: the last bank of a 4th MB, which no other build reaches. */
export const CHEAT_MENU_AT = 0xff0000;
const MB4 = 0x400000, BANK = 0x10000;
/** The field loop's call of its per-frame tick; the menu's hook calls it in turn. */
const FIELD_TICK_CALL = 0x8ee543, FIELD_TICK = 0x8ee41e;
const jsl = (bus: number): number[] => [0x22, bus & 0xff, (bus >> 8) & 0xff, bus >> 16];

/** `asm` assembled at `at`: its bytes and labels, and its source as an Asar export tells it. Throws on the first errors. */
function assemble(file: string, asm: string, at: number, resolve: (name: string) => number | undefined, library?: string) {
    const told = assembleTold(file, asm, at, resolve, library);
    const source = { file, text: asm, symbols: told.symbols, labels: Object.fromEntries(told.labels), assembled: told.bytes };
    return { bytes: Uint8Array.from(told.bytes), labels: told.labels, source };
}

/** The field loop's call now goes to `to`. */
function hookFieldTick(rom: Uint8Array, was: number, to: number, why: string): void {
    patch(rom, FIELD_TICK_CALL, jsl(was), jsl(to));
    notePiece({ kind: 'hook', at: FIELD_TICK_CALL, bytes: jsl(to), title: 'The field loop calls the new code first', why });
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

/** The cheat menu (hold L and R in the field) written into `rom` when it has 4 MB, else into a 4 MB copy; returns that ROM. Throws when its space is in use.
 *  `hook` false: its code only, for God mode (cheat_god_mode), and the field loop calls no menu. */
export function addCheatMenu(rom: Uint8Array, menu: CheatMenu, hook = true): Uint8Array {
    const { bytes, labels, source } = assemble('cheat_menu.asm', menu.asm, CHEAT_MENU_AT, menu.resolve, menu.library);
    const out = intoMb4(rom, bytes, CHEAT_MENU_AT, HOLDS_AT - CHEAT_MENU_AT, 'The cheat menu');
    notePiece({ kind: 'code', at: CHEAT_MENU_AT, bytes: [...bytes], source, title: hook ? 'The cheat menu: hold L and R in the field' : "The cheat menu's code, for God mode's fill (no L and R)",
        why: `In the last bank of the 4th MB, which no other build uses. ${hook ? "Its hook runs the game's field tick as before when the menu is closed." : 'Nothing opens the menu: God mode calls its fill, cheat_god_mode, which sets each category through the menu\'s own load and store.'}` });
    if (hook) hookFieldTick(out, FIELD_TICK, labels.get('cheat_menu_hook')!, "cheat_menu_hook opens the menu on L+R, then runs the game's per-frame field tick.");
    return out;
}

/** The held extras' bits (holds.asm `holds_flags`): +$10 bit $02 invincible, +$11 bit $04 no clip, as one word. */
const HOLD_INVINCIBLE = 0x0002, HOLD_NOCLIP = 0x0400;
/** The held extras' bits by their names in evermore.asm. */
const flagsText = (flags: number): string =>
    [flags & HOLD_INVINCIBLE && 'CHAR_INVINCIBLE', flags & HOLD_NOCLIP && 'CHAR_NO_CLIP'].filter(Boolean).join('|') || '0';
/** What addHolds holds: character flags (HOLD_*), the Atlas glitch, the Jaguar Ring, no clip while L is held. */
export interface Held { flags: number; atlas: boolean; ring?: boolean; noclipL?: boolean }
/** The held extras in words. */
const heldText = (held: Held): string =>
    [held.ring && 'the Jaguar Ring', held.flags & HOLD_INVINCIBLE && 'invincible', held.flags & HOLD_NOCLIP && 'no clip', held.noclipL && 'no clip while L is held', held.atlas && 'the Atlas glitch'].filter(Boolean).join(', ');
/** Where holds.asm goes: the end of the cheat menu's bank. */
export const HOLDS_AT = 0xfff000;
/** Where god.asm goes: behind the held extras. */
const GOD_AT = 0xfff800;
/** Where start_alchemy.asm goes: behind God mode, to the bank's end (its script must lie in the bank's upper half). */
const START_AT = 0xfffc00;

/**
 * The held extras (holds.asm): set again every field frame (the Jaguar Ring; for the Boy and the Dog the rest). Chained before whatever the field
 * loop calls now (the cheat menu's hook or the game's tick). Returns the ROM, with a 4th MB when it had none.
 */
export function addHolds(rom: Uint8Array, code: PlayCode, held: Held): Uint8Array {
    const next = fieldTickNow(rom);
    const { bytes, labels, source } = assemble('holds.asm', code.holds, HOLDS_AT, (name) => name === 'play_holds_next' ? next : code.resolve(name), code.library);
    const set = (label: string, v: number) => { const o = labels.get(label)! - HOLDS_AT; bytes[o] = v & 0xff; bytes[o + 1] = v >> 8; };
    set('holds_flags', held.flags);
    set('holds_atlas', held.atlas ? 1 : 0);
    set('holds_ring', held.ring ? 1 : 0);
    set('holds_l', held.noclipL ? 1 : 0);
    const out = intoMb4(rom, bytes, HOLDS_AT, GOD_AT - HOLDS_AT, 'The held extras');
    const told = {
        ...source,
        settings: { holds_flags: { why: 'ORed into the Boy\'s and the Dog\'s flags: CHAR_INVINCIBLE, CHAR_NO_CLIP (evermore.asm), 0 for none', value: flagsText(held.flags) }, holds_atlas: '1: the Atlas glitch (stats overflowed, invincible)', holds_ring: '1: the Jaguar Ring (run without it in the inventory)', holds_l: '1: no clip while L is held on either pad' },
        // Chained before the cheat menu: without it, the game's tick.
        otherwise: (next === FIELD_TICK ? {} : { play_holds_next: FIELD_TICK }) as Record<string, number>,
    };
    notePiece({ kind: 'code', at: HOLDS_AT, bytes: [...bytes], source: told, title: `The held extras (${heldText(held)}): set again every field frame`,
        why: 'The game rebuilds these bits and stats, so holding them once is not enough.' });
    hookFieldTick(out, next, labels.get('play_holds')!, 'play_holds sets the extras, then goes on to what the loop called before (play_holds_next).');
    return out;
}

/**
 * God mode (god.asm): while the Boy is below level 99, the cheat menu's fill (cheat_god_mode) sets everything once,
 * which lifts him there. The fill reuses the menu's code: `withMenuCode` writes it first, without its L+R hook, when
 * the build has no cheat menu. Chained before whatever the field loop calls now. Returns the ROM, with a 4th MB.
 */
export function addGod(rom: Uint8Array, code: PlayCode, withMenuCode: boolean): Uint8Array {
    const menu = withMenuCode ? addCheatMenu(rom, code, false) : rom;
    const fill = assemble('cheat_menu.asm', code.asm, CHEAT_MENU_AT, code.resolve, code.library).labels.get('cheat_god_mode')!;
    const next = fieldTickNow(menu);
    const resolve = (name: string) => name === 'play_god_next' ? next : name === 'cheat_god_mode' ? fill : code.resolve(name);
    const { bytes, labels, source } = assemble('god.asm', code.god, GOD_AT, resolve, code.library);
    const out = intoMb4(menu, bytes, GOD_AT, START_AT - GOD_AT, 'God mode');
    notePiece({ kind: 'code', at: GOD_AT, bytes: [...bytes], source: { ...source, otherwise: (next === FIELD_TICK ? {} : { play_god_next: FIELD_TICK }) as Record<string, number> },
        title: 'God mode: everything at its top, once a game', why: 'A new game starts at level 1: below 99 the fill runs, and it leaves the Boy at 99, so it runs once.' });
    hookFieldTick(out, next, labels.get('play_god')!, 'play_god fills everything while the Boy is below level 99, then goes on to what the loop called before (play_god_next).');
    return out;
}

/** The entries of the Boy's and the Dog's control code (player_human_control_boy, _dog), which the game runs only for
 *  a character a player steers, and the instructions there that the Start button's hooks take over. */
const CONTROL_BOY = 0x8fcd88, CONTROL_DOG = 0x8fcecc;
const CONTROL_BOY_WAS = [0xad, 0x64, 0x14, 0x85, 0x10], CONTROL_DOG_WAS = [0xad, 0xb8, 0x0e, 0x89, 0x00, 0x08];
/** What the Start button leaves open (the export's Limits). */
const START_LIMITS = [
    'Each press takes one of the 20 script slots until the screen closes; both players pressing in the same frame queue two screens, one after the other.',
    'Not checked: Start during a door fade, a running scene, a boss fight or on the Windwalker (the control code may not run there, then Start does nothing).',
];

/**
 * The Start button's "Alchemy selection" (start_alchemy.asm): Start in the field starts a script that opens the alchemists'
 * selection (opcode $63) for the character whose player pressed it. Hooked at the entry of both characters' control
 * code, so the press is the steering player's and the two-player patch gives the script to that player. Returns the
 * ROM, with a 4th MB.
 */
export function addStartAlchemy(rom: Uint8Array, code: PlayCode): Uint8Array {
    const { bytes, labels, source } = assemble('start_alchemy.asm', code.start, START_AT, code.resolve, code.library);
    noteSwitches([], [], START_LIMITS);
    const out = intoMb4(rom, bytes, START_AT, BANK - (START_AT & 0xffff), 'The Start button');
    notePiece({ kind: 'code', at: START_AT, bytes: [...bytes], source, title: "Start opens the alchemists' selection for the character that pressed it",
        why: "A new Start press in a character's control code starts a two-command script: select_alchemy, end. The control code runs only for a character a player steers, with that player's pad: the press is that player's, and so is the script.\nIn the 4th MB: a script must lie in a bank from $92 on, where the 3 MB game has no free space." });
    for (const [at, was, label, who] of [[CONTROL_BOY, CONTROL_BOY_WAS, 'boy', "the Boy's"], [CONTROL_DOG, CONTROL_DOG_WAS, 'dog', "the Dog's"]] as const) {
        const now = [...jsl(labels.get(label)!), ...Array<number>(was.length - 4).fill(0xea)];
        patch(out, at, was, now);
        notePiece({ kind: 'hook', at, bytes: now, title: `${who} control code first looks for Start`, why: 'A new Start press starts the script; then the instructions the hook took (nop: the rest of their bytes).' });
    }
    return out;
}
