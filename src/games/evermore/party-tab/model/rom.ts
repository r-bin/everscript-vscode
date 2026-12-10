// Ownership: the party setup in the user's ROM: what of it is a change of tables and constants is
// written in place (no expansion), read against what the US ROM holds there first. The one piece of
// new code here is the Boy's colors per act (`putBoyColors`); the two-player mode is two-players.ts.
// Pure. What stays out is said by `assess.ts` (`Note.play`); where each address comes from: ../README.md.

import { busU16, fixHiromChecksum, hiromFileOffset as fileOf } from '../../../../platform';
import { BOY_FORM, BOY_RECOLORS, BUTTONS, buttonsFor, CRASHING_BODIES, DOG_FORMS, partySize, VANILLA_DOG } from './setup';
import type { Action, Button, FormId, PartySetup, Ring } from './setup';
import { putTwoPlayers } from './two-players';

/** Button masks in the order of the pad register ($4218). */
export const MASK: Record<Button, number> = { b: 0x8000, y: 0x4000, select: 0x2000, start: 0x1000, a: 0x0080, x: 0x0040, l: 0x0020, r: 0x0010 };
/** Up and Down together: a chord no pad gives, for "no button" where the game compares the whole chord. */
const NO_CHORD = 0x0c00;

/** Where the game keeps player 1's buttons: two-word tables by control configuration, and masks inside the code. */
export const BUTTON_AT = {
    attack: 0x8da091, run: 0x8da095,
    boyOwnRing: 0x8fcdde, boyOtherRing: 0x8fcdfa, dogOwnRing: 0x8fcf11, dogOtherRing: 0x8fcf2d,
    sniff: 0x8fd0cb, control: 0x8cf21a,
} as const;

/** The Boy's and the Dog's ring flow: a count, then the rings in cycling order. */
export const RING_FLOW = { boy: 0x8e998c, dog: 0x8e9998 } as const;
/** Place of each menu in the Boy's flow. Equipment and Call Beads are not rings of their own. */
const BOY_FLOW: Partial<Record<Ring, number>> = { options: 0, alchemy: 1, weapons: 2, items: 4 };
/** A ring that is always empty, so cycling skips it. */
const EMPTY_RING = 6;

/** `dog_load_form`'s table: a pointer per form request value, then 40 bytes per form. */
const FORM_TABLE = 0x8f945d, FORM_SIZE = 40;
/** The Boy's animations as a character record of their own: Bad Boy's, the Boy with a sword; and the Boy's colors without a weapon. */
const BOY_BODY = 58, BOY_PALETTE = 0xad0b;
const CHARACTERS = 0x8eb678, CHARACTER_SIZE = 74;
/** The form's 15 animation records start here; a character record's fields for the same. */
const FORM_ANIMS = 0x0a;
const FIELD = { palette: 0x09, reach: 0x13, stand: 0x32, walk: 0x34, run: 0x36, attack: 0x38, knockback: 0x40 } as const;

/**
 * The Boy's colors. The weapon loader takes them from the weapon held, so a body in other colors needs
 * a choice by act there; the act is the Dog form loaded last (`DOG_FORM_INDEX`). `armed` and `unarmed`
 * are the two places that choose, `formLoad` is where the Dog's form changes. `code` is empty ROM.
 */
export const BOY_COLORS = { armed: 0x8f8251, unarmed: 0x8f9342, formLoad: 0x8f9471, code: 0x819bdc } as const;
const FILLER = 0x57;

/** The intro's first script code. A start in an act replaces it; nothing else enters there. */
const INTRO_FIRST_CODE = 0x92e0ca;
/**
 * Rooms that hand over control on their own when entered first, in `ACTS` order, with a spot in 8px
 * units (their enter scripts may move the party). The prologue is the new game itself.
 */
export const STARTS: readonly ({ room: number; x: number; y: number } | null)[] = [
    null,
    { room: 0x5c, x: 29, y: 39 },
    { room: 0x08, x: 44, y: 58 },
    { room: 0x62, x: 50, y: 38 },
    { room: 0x54, x: 25, y: 25 },
];

/**
 * Body contact skips a toucher that is friendly (`+$10` bit 1): the two `bne`s behind that test. The
 * kit's "no damage" is that same bit, so without this a creature Dog that hurts by touch hurts nobody.
 */
const FRIENDLY_TOUCH = [0x8fb56a, 0x8fb5c8] as const;
const BNE_OUT = 0x1bd0, NOPS = 0xeaea;

const word = (v: number): number[] => [v & 0xff, (v >> 8) & 0xff];
/** `write_word addr, value`. */
const write = (addr: number, value: number): number[] => [0x18, ...word(addr - 0x2258), 0x84, ...word(value)];

/** What a start in an act hands out, so every button and menu has something to do. */
function testKit(): number[] {
    const out = [
        ...write(0x22da, 0x3ffe),                                        // every weapon
        ...write(0x2441, 8),                                             // the Laser Lance in hand
        ...write(0x2258, 0x8040), ...write(0x225a, 0x0004),              // Cure, Flash, Heal
        ...write(0x0ad2, 0x1e0c), ...write(0x0ad4, 0xff24),              // ... on the alchemy ring, as 2 x formula
        ...write(0x2262, 0x0002),                                        // the Jaguar Ring: running
    ];
    for (let a = 0x2315; a < 0x231d; a += 2) out.push(...write(a, 0x0202)); // consumables
    for (let a = 0x22ff; a < 0x2315; a += 2) out.push(...write(a, 0x1414)); // ingredients
    return [...out, 0xa9, 0xd0, 0xe4, 0xa9, 0xd1, 0xe4];                     // Boy and Dog: no damage
}

export interface PartyReport {
    /** Acts (index in `ACTS`) whose Dog has another body now, and whose Boy has other colors. */
    dogs: number[]; boys: number[];
    buttons: Button[]; rings: Ring[];
    /** How many pads play: more than two are left out. */
    players: number;
    /** Where it starts; null for a new game. */
    start: { act: number; room: number } | null;
}

/** The masks player 1's buttons give, by action; several buttons may share one. */
export function masksOf(buttons: Record<Button, Action>): Record<Action, number> {
    const out = { none: 0, attack: 0, run: 0, ownRing: 0, otherRing: 0, sniff: 0, camera: 0, join: 0, recast: 0 };
    for (const b of BUTTONS) out[buttons[b]] |= MASK[b];
    // Taking control compares the whole pad, so only one button can do it.
    const first = BUTTONS.find((b) => buttons[b] === 'camera');
    out.camera = first ? MASK[first] : NO_CHORD;
    return out;
}

/** A creature as a Dog form: the act's own entry with the creature's palette, reach and animations. */
function creatureEntry(rom: Uint8Array, own: Uint8Array, id: number): Uint8Array {
    const at = CHARACTERS + id * CHARACTER_SIZE, get = (field: number) => busU16(rom, at + field);
    const stand = get(FIELD.stand), walk = get(FIELD.walk) || stand, bite = get(FIELD.attack) || stand;
    if (!stand) throw new Error(`character #${id} has no standing picture`);
    const attacks = [0, 2, 4, 6].map((k) => get(FIELD.attack + k) || bite);
    const anims = [stand, walk, get(FIELD.run) || walk, stand, get(FIELD.knockback) || stand, ...attacks,
        stand, walk, stand, stand, stand, stand];
    const entry = own.slice();
    entry.set(word(get(FIELD.palette)), 6);
    entry.set(word(get(FIELD.reach)), 8);
    entry.set(anims.flatMap(word), FORM_ANIMS);
    return entry;
}

const long = (bus: number): number[] => [...word(bus), bus >> 16];

/**
 * The Boy's colors by Dog form: `colors[form / 2]` is a palette in bank $90, 0 for the game's own
 * choice. A script's palette (`WEAPON_PALETTE`, dark rooms) still comes first, as in the game.
 */
function putBoyColors(rom: Uint8Array, colors: number[]): void {
    const patch = (bus: number, was: number[], now: number[]) => {
        if (was.some((b, i) => rom[fileOf(bus) + i] !== b)) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
        rom.set(now, fileOf(bus));
    };
    const table = BOY_COLORS.code;
    const pick = [0xae, 0x63, 0x23, 0xbf, ...long(table)];              // ldx DOG_FORM_INDEX : lda.l table,x
    const armed = [
        0xda, ...pick, 0xd0, 6,                                         // phx : pick : bne own
        0xfa, 0xbf, 0x04, 0x00, 0xc4, 0x6b,                             // plx : lda.l $C40004,x (the weapon's) : rtl
        0xfa, 0x6b,                                                     // own: plx : rtl
    ];
    const unarmed = [
        0xad, 0xcd, 0x23, 0xf0, 5, 0x18, 0x69, 0xcb, 0xa7, 0x6b,        // the script's palette, if set : rtl
        ...pick, 0xd0, 3, 0xa9, 0x0b, 0xad, 0x6b,                       // pick, else lda #$AD0B : rtl
    ];
    // Another act: choose again. Armed, the loader runs on its own once it forgets the weapon it
    // loaded; without a weapon that would load record 0 and hang, so the unarmed choice is run here.
    const formLoad = [
        0xec, 0x63, 0x23, 0x8e, 0x63, 0x23, 0x9c, 0x43, 0x24,           // cpx, stx DOG_FORM_INDEX : stz DOG_FORM_REQUEST
        0xf0, 18, 0xad, 0xba, 0x0a, 0xf0, 7,                            // beq out : lda EQUIPPED_WEAPON : beq bare
        0xa9, 0xff, 0xff, 0x8d, 0x34, 0x14, 0x6b,                       // lda #$FFFF : sta the loaded weapon : rtl
        0xda, 0x22, ...long(BOY_COLORS.unarmed), 0xfa, 0x6b,            // bare: phx : jsl unarmed : plx : out: rtl
    ];
    const atArmed = table + 2 * colors.length, atUnarmed = atArmed + armed.length, atForm = atUnarmed + unarmed.length;
    const code = [...colors.flatMap(word), ...armed, ...unarmed, ...formLoad];
    patch(table, code.map(() => FILLER), code);
    patch(BOY_COLORS.armed, [0xbf, 0x04, 0x00, 0xc4], [0x22, ...long(atArmed)]);
    patch(BOY_COLORS.unarmed, [0xad, 0xcd, 0x23, 0xf0, 6, 0x18, 0x69, 0xcb, 0xa7, 0x80, 3, 0xa9, 0x0b, 0xad],
        [0x22, ...long(atUnarmed), 0x80, 8, 0xea, 0xea, 0xea, 0xea, 0xea, 0xea, 0xea, 0xea]);
    patch(BOY_COLORS.formLoad, [0x8e, 0x63, 0x23, 0x9c, 0x43, 0x24], [0x22, ...long(atForm), 0xea, 0xea]);
}

/**
 * `vanilla` with what of `setup` the game can do by tables and constants. `act` starts it in that
 * act with the test kit; null leaves the game's beginning alone. Throws on any ROM but the US one.
 * `twoPlayersAsm` is the text of two-players.asm, needed for more than one player.
 */
export function buildPartyRom(vanilla: Uint8Array, setup: PartySetup, act: number | null, twoPlayersAsm = ''): { rom: Uint8Array; report: PartyReport } {
    const rom = Uint8Array.from(vanilla), report: PartyReport = { dogs: [], boys: [], buttons: [], rings: [], players: Math.min(2, setup.players), start: null };
    const put = (bus: number, was: number, now: number) => {
        if (busU16(vanilla, bus) !== was) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
        rom.set(word(now), fileOf(bus));
    };

    // The Dog's body per act: its form's entry is replaced where it stands.
    const entryAt = (form: number) => 0x8f0000 | busU16(vanilla, FORM_TABLE + form);
    const entryOf = (form: number) => vanilla.slice(fileOf(entryAt(form)), fileOf(entryAt(form)) + FORM_SIZE);
    const formNumber = (id: FormId) => Number(id.slice(4));
    const party = setup.members.slice(0, partySize(setup)), boys = party.filter((m) => m.role === 'boy');
    // With two boys the second one lives in the Dog's place.
    const dog = party.find((m) => m.role === 'dog') ?? (party.length === 2 ? boys[1] : undefined);
    dog?.forms.forEach((id, a) => {
        if (id === VANILLA_DOG[a] || CRASHING_BODIES.includes(id)) return;
        const form = formNumber(VANILLA_DOG[a]), own = entryOf(form);
        const entry = id.startsWith('dog:') ? entryOf(formNumber(id)) : creatureEntry(vanilla, own, id === BOY_FORM ? BOY_BODY : Number(id.slice(5)));
        if (id === BOY_FORM) entry.set(word(BOY_PALETTE), 6);
        // The prologue's form has no picture for the behavior menu; any other act needs one.
        if (!entry[0] && !entry[1]) entry.set(own.subarray(0, 3), 0);
        rom.set(entry, fileOf(entryAt(form)));
        // Act 1's wolf also has a form that carries the stick.
        if (form === 2) rom.set(entry, fileOf(entryAt(4)));
        report.dogs.push(a);
    });

    // The Boy's body per act, as far as it is his own in other colors.
    const boy = boys[0];
    const colors = [0, ...DOG_FORMS.map(() => 0)];
    boy?.forms.forEach((id, a) => {
        if (!BOY_RECOLORS.includes(id)) return;
        const form = formNumber(VANILLA_DOG[a]), color = busU16(vanilla, CHARACTERS + Number(id.slice(5)) * CHARACTER_SIZE + FIELD.palette);
        colors[form / 2] = color;
        if (form === 2) colors[2] = color; // the stick wolf's rooms are Act 1 too
        report.boys.push(a);
    });
    if (report.boys.length) putBoyColors(rom, colors);

    // The ring menus. A locked ring becomes the empty one; with none left, the buttons stay dead.
    let boyRings = true, dogRings = true;
    put(RING_FLOW.boy, 5, 5);
    put(RING_FLOW.dog, 1, 1);
    if (boy) {
        const flow = Object.entries(BOY_FLOW) as [Ring, number][];
        boyRings = flow.some(([r]) => boy.rings.includes(r));
        for (const [ring, k] of flow) {
            if (boy.rings.includes(ring)) continue;
            const at = RING_FLOW.boy + 2 + 2 * k;
            put(at, busU16(vanilla, at), EMPTY_RING);
            report.rings.push(ring);
        }
    }
    if (dog?.role === 'dog' && !dog.rings.includes('options')) dogRings = false;

    // Player 1's buttons, whoever is controlled.
    // With two pads the game's code keeps its own, and the mode translates each pad before it.
    const pad = setup.members[0].buttons, own = masksOf(pad), m = setup.players > 1 ? { ...masksOf(buttonsFor(0)), sniff: own.sniff, camera: own.camera } : own;
    put(BUTTON_AT.attack, 0x8000, m.attack); put(BUTTON_AT.attack + 2, 0x0080, m.run);
    put(BUTTON_AT.run, 0x0080, m.run); put(BUTTON_AT.run + 2, 0x8000, m.attack);
    put(BUTTON_AT.boyOwnRing, 0x4000, boyRings ? m.ownRing : 0);
    put(BUTTON_AT.dogOtherRing, 0x0040, boyRings ? m.otherRing : 0);
    put(BUTTON_AT.dogOwnRing, 0x4000, dogRings ? m.ownRing : 0);
    put(BUTTON_AT.boyOtherRing, 0x0040, dogRings ? m.otherRing : 0);
    put(BUTTON_AT.sniff, 0x0030, m.sniff);
    put(BUTTON_AT.control, 0x2000, m.camera);
    report.buttons = BUTTONS.filter((b) => pad[b] !== 'none' && pad[b] !== 'join' && pad[b] !== 'recast');

    if (setup.players > 1) putTwoPlayers(rom, setup, MASK, twoPlayersAsm);

    const start = act === null ? null : STARTS[act];
    if (act !== null && start) {
        // Contact always has the party on one side, and the bit still protects it: only the party gains.
        for (const at of FRIENDLY_TOUCH) put(at, BNE_OUT, NOPS);
        rom.set([...testKit(), 0x22, start.x, start.y, start.room, 0x00, 0x00], fileOf(INTRO_FIRST_CODE));
        report.start = { act, room: start.room };
    }
    fixHiromChecksum(rom);
    return { rom, report };
}
