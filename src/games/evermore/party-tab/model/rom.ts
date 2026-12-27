// Ownership: the party setup in the user's ROM: what of it is a change of tables and constants is
// written in place, read against what the US ROM holds there first. New code is in
// boy-body.ts (the Boy's body per act) and two-players.ts.
// Pure. What stays out is said by `assess.ts` (`Note.play`); where each address comes from: ../README.md.

import { busU16, fixHiromChecksum, hiromFileOffset as fileOf } from '../../../../platform';
import { featureOrder, inFeature, notePiece } from '../../../../platform/snes/patch-journal';
import { colorRows } from '../../../../platform/snes/asar-pieces';
import type { PatchPiece } from '../../../../platform/snes/asar-patch';
import { ACTS, BOY_COLOR_COUNT, BOY_FORM, BOY_RECOLORS, BUTTONS, buttonsFor, CRASHING_BODIES, DOG_COLOR_COUNT, DOG_FORMS, partySize, withoutAction, RULES, VANILLA_DOG } from './setup';
import type { Action, Button, FormId, PartnerButton, PartySetup, Ring } from './setup';
import { bodyTable, putBoyLooks } from './boy-body';
import type { BodySource, BoyLooks } from './boy-body';
import { EMPTY_ROM, fill, FOURTH_MB, withFourthMb, word } from './patch';
import { partsOf, putTwoPlayers } from './two-players';
import { disassembleScript, opcode } from '../../maps/animation-opcodes';
import { ANIMATION_TABLE, facingScript } from '../../maps/animation-table';
import { applyPlay, START_ROOMS, writeStart } from '../../play-start';
import type { StartKit } from '../../play-start';
import type { CheatMenu, PlayPick } from '../../play-start';
import { attributeBit, writeByte, writeBytes, writeWord } from '../../play-start/script';
import type { ScriptCommand } from '../../play-start/script';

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
/** The animation the Boy lies on the ground with once his HP are gone (read from play: script $C7:339F). */
const BOY_LYING = 0x41ba;
/** The Boy's own sprite records (word, bank): his marker on the Action screen (`boy_load_weapon`, $8F:92B8) and his face beside the HP (`hud_portraits_init`). */
const BOY_MARKER = [0x65, 0x01, 0xca], BOY_FACE = [0xac, 0x37, 0xcc];
/** The Boy's weapons (knowledge BOY_WEAPON_TABLE): 15 entries of 36 bytes, +4 the palette he wears with it (bank $90). */
const WEAPONS = 0xc438e6, WEAPON_COUNT = 15, WEAPON_SIZE = 36, PALETTE_BANK = 0x900000;

/** The Boy's palettes: the one without a weapon, then each weapon's, once each (eight in the US ROM). */
export function boyPalettes(rom: Uint8Array): number[] {
    const out = [BOY_PALETTE];
    for (let w = 0; w < WEAPON_COUNT; w++) {
        const p = busU16(rom, WEAPONS + WEAPON_SIZE * w + 4);
        if (!out.includes(p)) out.push(p);
    }
    return out;
}
/** Colors 1-11 of a palette in bank $90 (`BOY_COLOR_COUNT`): the Boy's body, without the weapon's 12-14. */
export const bodyColors = (rom: Uint8Array, palette: number): number[] =>
    Array.from({ length: BOY_COLOR_COUNT }, (_, i) => busU16(rom, PALETTE_BANK + palette + 2 * (i + 1)));
/** The Boy's own colors (unarmed), Bad Boy's (a recolor of him), and those of each of his palettes. */
export function boyColorSets(rom: Uint8Array): { own: number[]; badBoy: number[]; all: number[][] } {
    return {
        own: bodyColors(rom, BOY_PALETTE), badBoy: bodyColors(rom, busU16(rom, CHARACTERS + BOY_BODY * CHARACTER_SIZE + FIELD.palette)),
        all: boyPalettes(rom).map((p) => bodyColors(rom, p)),
    };
}
/** The form's 15 animation records start here; a character record's fields for the same. */
const FORM_ANIMS = 0x0a;
const FIELD = { palette: 0x09, reach: 0x13, stand: 0x32, walk: 0x34, run: 0x36, attack: 0x38, knockback: 0x40 } as const;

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

/** What the build menu asked for (`play-start`), and the cheat menu's code when it is wanted. */
export interface PartyPlay { pick: PlayPick; cheats: CheatMenu | null }
/** The Dog's form request (`DOG_FORM_REQUEST`): a start outside the act's rooms still gets the act's Dog. */
const DOG_FORM_REQUEST = 0x2443;

/** A Dog form by its name in evermore.asm (FORM_*). */
const FORM_NAMES: Record<number, string> = { 2: 'FORM_WOLF', 4: 'FORM_WOLF_STICK', 6: 'FORM_GREYHOUND', 8: 'FORM_POODLE', 10: 'FORM_PODUNK', 12: 'FORM_TOASTER' };
const formName = (form: number): [number, string] | number => (FORM_NAMES[form] ? [form, FORM_NAMES[form]] : form);
/** What the partner's ring button does, as a sentence for the export's summary. */
const PARTNER_WORDS: Record<PartnerButton, string> = {
    handOver: "the partner's ring button hands the partner's menu to the partner's player",
    steer: "the partner's ring button opens the partner's menu for who pressed it",
    boyOnly: "the partner's ring button opens only the Boy's menu",
    nothing: "the partner's ring button does nothing",
};
/** A character record for a comment: its name from the ROM, and its number. */
const charText = (asm: PartyAsm, rom: Uint8Array, id: number): string => { const n = asm.characterName?.(rom, id); return n ? `${n} (character #${id})` : `character #${id}`; };

/** The test kit as a switch of the export's start: what it hands out, by name. */
const TEST_KIT = { id: 'TEST_KIT', about: "before the start: every weapon, the Laser Lance in hand, Cure, Flash and Heal known and on the alchemy ring, two of each consumable (the Call Beads too; their capacity stays), twenty of each ingredient, the names Boy and Dog (the naming screens are skipped; Boy 2 for a second boy), and both invincible (0: the start hands out nothing)" };
/** A name into `at`, zero-ended, two letters a word. */
function nameWrites([at, label]: [number, string], name: string, why: string): ScriptCommand[] {
    const letters = [...name].map((c) => c.charCodeAt(0));
    return Array.from({ length: (name.length >> 1) + 1 }, (_, k) =>
        writeWord([at + 2 * k, k ? `${label}+${2 * k}` : label], (letters[2 * k] ?? 0) | (letters[2 * k + 1] ?? 0) << 8, k ? undefined : `${why}: ${name}`));
}
/** What a start in an act hands out, so every button and menu has something to do: script commands. */
function testKit(noDamage: boolean, twoBoys: boolean): ScriptCommand[] {
    const out = [
        writeWord([0x22da, 'WEAPONS_OWNED'], [0x3ffe, 'ALL_WEAPONS'], 'every weapon'),
        writeWord([0x2441, 'WEAPON_REQUEST'], [8, 'WEAPON_LASER_LANCE'], 'the Laser Lance in hand'),
        writeWord([0x2258, 'ALCHEMY_KNOWN'], [0x8040, '(1<<FORMULA_CURE)|(1<<FORMULA_FLASH)'], 'formulas known: a bit each'),
        writeWord([0x225a, 'ALCHEMY_KNOWN+2'], [0x0004, '1<<(FORMULA_HEAL-16)']),
        // The game fills the ring from its last slot (alchemy_ring_put); the Alchemy Formulas screen draws the ingredient icons by
        // slot from there, so formulas in the first slots stand apart from their icons.
        writeByte([0x0ada, 'ALCHEMY_RING+8'], [36, 'FORMULA_HEAL*2'], 'the alchemy ring (2·formula a slot), filled from the last slot: Heal'),
        writeByte([0x0ad9, 'ALCHEMY_RING+7'], [30, 'FORMULA_FLASH*2'], 'Flash'),
        writeByte([0x0ad8, 'ALCHEMY_RING+6'], [12, 'FORMULA_CURE*2'], 'Cure'),
        writeBytes([0x2315, 'CONSUMABLES'], [8, 'CONSUMABLE_COUNT'], 2, 'two of each consumable'),
        writeBytes([0x22ff, 'INGREDIENTS'], [22, 'INGREDIENT_COUNT'], [20, '20'], 'twenty of each ingredient'),
        // The naming screens are skipped, so the stats pages would read "'s Stats".
        ...nameWrites([0x2210, 'BOY_NAME'], 'Boy', "the Boy's name"),
        ...nameWrites([0x2234, 'DOG_NAME'], twoBoys ? 'Boy 2' : 'Dog', twoBoys ? "the second boy's (the Dog's)" : "the Dog's name"),
    ];
    return noDamage ? [...out, attributeBit('boy', [0x14, 'ATTR_INVINCIBLE'], 'the Boy and the Dog take no damage'), attributeBit('dog', [0x14, 'ATTR_INVINCIBLE'])] : out;
}

export interface PartyReport {
    /** Acts (index in `ACTS`) whose Dog has another body now, and whose Boy has. */
    dogs: number[]; boys: number[];
    buttons: Button[]; rings: Ring[];
    /** How many pads play: more than two are left out. */
    players: number;
    /** Where it starts; null for a new game. */
    start: { act: number; room: number } | null;
    /** The cheat menu is in. */
    cheats: boolean;
}

/** The masks player 1's buttons give, by action; several buttons may share one. */
export function masksOf(buttons: Record<Button, Action>): Record<Action, number> {
    const out = { none: 0, attack: 0, run: 0, ownRing: 0, otherRing: 0, sniff: 0, camera: 0, join: 0, ai: 0, recast: 0 };
    for (const b of BUTTONS) out[buttons[b]] |= MASK[b];
    // Taking control compares the whole pad, so only one button can do it.
    const first = BUTTONS.find((b) => buttons[b] === 'camera');
    out.camera = first ? MASK[first] : NO_CHORD;
    return out;
}

/** The texts of the tab's .asm files. */
/** What the Party tab's ROM is made of, as the switches of its Asar export. */
const FEATURES = {
    secondBoy: { id: 'DOG_IS_A_BOY', name: "The Dog's place gets a boy's body", about: "the Dog's form of each act gets the Boy's pictures, face and animations (its entry in dog_load_form's table)" },
    dogBody: { id: 'DOG_BODY', name: "The Dog's body per act", about: "an act's Dog form becomes another form or a creature (its entry in dog_load_form's table)" },
    twoPlayers: { id: 'TWO_PLAYERS', name: 'Two players' },
    boyBody: { id: 'BOY_BODY', name: "The Boy's body per act", about: "his own pictures in other colors, or another character's" },
    rings: { id: 'LOCKED_RINGS', name: 'Locked rings', about: "a ring the Boy may not open becomes the always empty one in the ring flow" },
    buttons: { id: 'BUTTONS', name: "Player 1's buttons", about: "the masks the game's control code tests, as the tab's button layout" },
    colors: { id: 'COLORS', name: "The party's colors", about: "the Boy's and the Dog's colors as picked, written over their palettes in bank $90 (the Boy's weapon keeps its own)" },
    testKit: { id: 'TOUCH_HURTS', name: 'Touch hurts with the test kit', about: "the act's start makes the party take no damage by the friendly bit; body contact ignores that bit, so a creature Dog's touch still hurts" },
} as const;

/** The tab's .asm texts, and the names they share with every Evermore patch (play-start asar/evermore.asm). */
export interface PartyAsm {
    boyBody: string; twoPlayers: string; shared: ReadonlyMap<string, number>;
    /** A game routine, table or RAM word by our records, for names the headers do not hold. */
    game?: (name: string) => number | undefined;
    /** The headers' macros, for the code to use as Asar would. */
    library?: string;
    /** A character's name in the ROM, for the export's comments. */
    characterName?: (rom: Uint8Array, id: number) => string;
}

/** The names of evermore.asm a Dog form with the Boy's body holds. */
const BOY_FORM_NAMES = ['PALETTE_BOY', 'BOY_ANIM_STAND', 'BOY_ANIM_WALK', 'BOY_ANIM_RUN', 'BOY_ANIM_ATTACK_1', 'BOY_ANIM_ATTACK_2', 'BOY_ANIM_ATTACK_3', 'BOY_ANIM_ATTACK_4', 'BOY_ANIM_KNOCKBACK', 'BOY_ANIM_LYING', 'BOY_MARKER', 'BOY_FACE'];
/** A form's 40-byte entry as Asar lines, field by field (knowledge routines/dog_load_form); a value one of `names` has is written by it. */
function entryLines(e: Uint8Array, names: ReadonlyMap<number, string>): string[] {
    const h = (v: number, n: number) => names.get(v) ?? '$' + v.toString(16).toUpperCase().padStart(n, '0'), w = (k: number) => h(e[k] | e[k + 1] << 8, 4), l = (k: number) => h(e[k] | e[k + 1] << 8 | e[k + 2] << 16, 6);
    const words = (from: number, n: number) => Array.from({ length: n }, (_, i) => w(from + 2 * i)).join(', ');
    const row = (asm: string, what: string) => (what ? `    ${asm.padEnd(56)}; ${what}` : `    ${asm}`);
    return [
        row(`dl ${l(0)}`, '+0: his picture on the behaviour menu page'),
        row(`dl ${l(3)}`, '+3: his face beside the HP (HUD portrait)'),
        row(`dw ${w(6)}`, '+6: his palette, in bank $90'),
        row(`dw ${w(8) === '$0020' ? 'BOY_AI_REACH' : w(8)}`, '+8: attack reach: the AI attacks a target lined up within it'),
        row(`dw ${words(10, 3)}`, '+$0A: animations: stand, walk, run'),
        row(`dw ${words(16, 2)}`, '+$10: animations: to the record +$48, knocked back'),
        row(`dw ${words(20, 2)}`, '+$14: animations: the four attacks'),
        row(`dw ${words(24, 2)}`, ''),
        row(`dw ${words(28, 3)}`, '+$1C: animations the Dog\'s AI starts; the third: no HP left'),
        row(`dw ${words(34, 3)}`, ''),
    ];
}

/**
 * The four scripts of an animation that walks on its own (its `step` commands), with every distance zero, or null when it
 * does not. Some enemies never stand: their standing record is their walk, and the game plays a character's standing
 * record whenever it has nothing to do, so such a Dog would drift away.
 */
function stillScripts(rom: Uint8Array, record: number): number[][] | null {
    let walks = false;
    const scripts = FACES.map((facing) => {
        const lines = disassembleScript(rom, facingScript(rom, record, facing));
        return lines.flatMap(({ bytes }) => {
            if (opcode(bytes[0])?.kind !== 'step') return bytes;
            walks ||= bytes[1] !== 0;
            return [bytes[0], 0];
        });
    });
    return walks ? scripts : null;
}
/** The facings an animation with four pictures has: up, right, down, left. */
const FACES = [0, 4, 8, 12] as const;
/** The flag of an animation record with four of them. */
const FOUR_FACINGS = 0x40;

/** A creature as a Dog form: the act's own entry with the creature's palette, reach and animations (`still`: its standing one, `lying`: with no HP left). */
function creatureEntry(rom: Uint8Array, own: Uint8Array, id: number, still?: number, lying?: number): Uint8Array {
    const at = CHARACTERS + id * CHARACTER_SIZE, get = (field: number) => busU16(rom, at + field);
    const stand = still ?? get(FIELD.stand), walk = get(FIELD.walk) || stand, bite = get(FIELD.attack) || stand;
    if (!stand) throw new Error(`character #${id} has no standing picture`);
    const attacks = [0, 2, 4, 6].map((k) => get(FIELD.attack + k) || bite);
    const anims = [stand, walk, get(FIELD.run) || walk, stand, get(FIELD.knockback) || stand, ...attacks,
        stand, walk, lying ?? stand, stand, stand, stand];
    const entry = own.slice();
    entry.set(word(get(FIELD.palette)), 6);
    entry.set(word(get(FIELD.reach)), 8);
    entry.set(anims.flatMap(word), FORM_ANIMS);
    return entry;
}

/** Where a body for the Boy finds its pictures: a Dog form's entry, or a character record. */
function bodySource(rom: Uint8Array, id: FormId): BodySource {
    if (id.startsWith('dog:')) {
        const at = 0x8f0000 | busU16(rom, FORM_TABLE + Number(id.slice(4))), anim = (k: number) => busU16(rom, at + FORM_ANIMS + 2 * k);
        return { palette: busU16(rom, at + 6), stand: anim(0), walk: anim(1), attack: anim(5), hurt: anim(4) };
    }
    const at = CHARACTERS + Number(id.slice(5)) * CHARACTER_SIZE, get = (field: number) => busU16(rom, at + field);
    return { palette: get(FIELD.palette), stand: get(FIELD.stand), walk: get(FIELD.walk), attack: get(FIELD.attack), hurt: get(FIELD.knockback) };
}

/**
 * `vanilla` with what of `setup` the game can do by tables and constants. `act` is the act it is played in.
 * `play` is the build menu's pick: its start gets the test kit and the act's Dog, 'vanilla' leaves the beginning
 * alone. Without `play` (the emulator tests) the game begins in the act's own room with the kit; with a null `act`,
 * nothing is handed out. Throws on any ROM but the US one.
 * `asm` holds the texts of boy-body.asm and two-players.asm, needed for another body and for a second player.
 */
export function buildPartyRom(base: Uint8Array, asked: PartySetup, act: number | null, asm: PartyAsm, play: PartyPlay | null = null): { rom: Uint8Array; report: PartyReport } {
    // The build menu's Start button (alchemy selection) was asked for by hand: Start then does not take the camera.
    const setup = play?.pick.startAlchemy ? withoutAction(asked, 'start', 'camera') : asked;
    // Our own copy: the host passes its cached ROM, a Node Buffer, whose slice() is a view, so an entry read
    // with slice() and then changed would change the cached ROM, and every later build with it (v0.587.0).
    const vanilla = Uint8Array.from(base);
    let rom: Uint8Array = Uint8Array.from(vanilla);
    // The export reads the two-player mode first, then the buttons and rings, then the looks: bodies, then colors.
    featureOrder(['TWO_PLAYERS', 'BUTTONS', 'LOCKED_RINGS', 'BOY_BODY', 'DOG_IS_A_BOY', 'DOG_BODY', 'COLORS', 'TOUCH_HURTS']);
    const report: PartyReport = { dogs: [], boys: [], buttons: [], rings: [], players: Math.min(2, setup.players), start: null, cheats: false };
    const put = (bus: number, was: number, now: number, title = '', kind: 'data' | 'hook' = 'data') => {
        if (busU16(vanilla, bus) !== was) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
        rom.set(word(now), fileOf(bus));
        if (title && now !== was) notePiece({ kind, at: bus, bytes: word(now), title });
    };

    // The Dog's body per act: its form's entry is replaced where it stands.
    const entryAt = (form: number) => 0x8f0000 | busU16(vanilla, FORM_TABLE + form);
    const entryOf = (form: number) => vanilla.slice(fileOf(entryAt(form)), fileOf(entryAt(form)) + FORM_SIZE);
    const formNumber = (id: FormId) => Number(id.slice(4));
    const origPal = (a: number) => busU16(vanilla, entryAt(formNumber(VANILLA_DOG[a])) + 6);
    const party = setup.members.slice(0, partySize(setup)), boys = party.filter((m) => m.role === 'boy');
    // With two boys the second one lives in the Dog's place.
    const boy = boys[0];
    const dog = party.find((m) => m.role === 'dog') ?? (party.length === 2 ? boys[1] : undefined);
    const stills: { record: number; scripts: number[][]; name: string }[] = [];
    // Two players in the Boy's own body: the two-player code puts the second one's colors on as they load, over his weapon's palette.
    const paintedLive = setup.players > 1 && partsOf(setup, MASK).has('SECOND_BOY_PAINT');
    const dogColors = paintedLive ? setup.dogColors.map(() => null) : setup.dogColors;
    const writtenPals = new Set<number>([
        ...dogColors.flatMap((c, a) => (c && dog ? [origPal(a)] : [])),
        ...(setup.boyColors && boy && !paintedLive ? [BOY_PALETTE] : []),
    ]);
    /** The palette each act's painted body has in the game, for the colors the choice does not cover. */
    const painted: number[] = [];
    const boyForm = (id: FormId) => id === BOY_FORM || BOY_RECOLORS.includes(id), entries: { at: number; entry: Uint8Array; title: string; where: string; boy: boolean }[] = [];
    const isSecondBoy = !!dog?.forms.every(boyForm);
    inFeature(isSecondBoy ? FEATURES.secondBoy : FEATURES.dogBody, () => { dog?.forms.forEach((id, a) => {
        if (id === VANILLA_DOG[a] || CRASHING_BODIES.includes(id)) return;
        const form = formNumber(VANILLA_DOG[a]), own = entryOf(form);
        const isBoy = boyForm(id), body = id === BOY_FORM ? BOY_BODY : Number(id.slice(5));
        // Nothing stands with this act's own Dog's record now, unless another act wears that Dog: room for a standing creature.
        const still = id.startsWith('char:') && !dog.forms.includes(VANILLA_DOG[a]) ? stillScripts(vanilla, busU16(vanilla, CHARACTERS + body * CHARACTER_SIZE + FIELD.stand)) : null;
        const record = busU16(own, FORM_ANIMS);
        if (still) stills.push({ record, scripts: still, name: `${charText(asm, vanilla, body)} in ${ACTS[a].name}` });
        const entry = id.startsWith('dog:') ? entryOf(formNumber(id)) : creatureEntry(vanilla, own, body, still ? record : undefined, isBoy ? BOY_LYING : undefined);
        if (id === BOY_FORM) entry.set(word(BOY_PALETTE), 6);
        // A second boy: the Boy's marker on the Action screen and the Boy's face beside the HP.
        if (isBoy) entry.set([...BOY_MARKER, ...BOY_FACE], 0);
        const actPal = origPal(a);
        const copiedPal = entry[6] | (entry[7] << 8);
        if (dogColors[a]) {
            painted[a] = copiedPal;
            // Point the replaced body at this act's own Dog palette slot so custom colors stay local to this act.
            entry.set(word(actPal), 6);
        } else if (writtenPals.has(copiedPal) && !writtenPals.has(actPal)) {
            // Preserve the copied form's vanilla palette in this act's slot if another act overwrote `copiedPal`.
            const srcAt = PALETTE_BANK + copiedPal, dstAt = PALETTE_BANK + actPal;
            const origBytes = Array.from({ length: DOG_COLOR_COUNT }, (_, i) => busU16(vanilla, srcAt + 2 * (i + 1)));
            origBytes.forEach((c, i) => put(dstAt + 2 * (i + 1), busU16(vanilla, dstAt + 2 * (i + 1)), c));
            entry.set(word(actPal), 6);
        }
        // The prologue's form has no picture for the behavior menu; any other act needs one.
        if (!entry[0] && !entry[1]) entry.set(own.subarray(0, 3), 0);
        rom.set(entry, fileOf(entryAt(form)));
        const title = `The Dog's form ${form} (${ACTS[a].name}) becomes ${id === BOY_FORM ? 'the Boy' : id}: its 40-byte entry in dog_load_form's table (palette, reach, 15 animations)`;
        const where = `form ${form}, ${ACTS[a].name}`;
        entries.push({ at: entryAt(form), entry, title, where, boy: isBoy });
        // Act 1's wolf also has a form that carries the stick.
        if (form === 2) { rom.set(entry, fileOf(entryAt(4))); entries.push({ at: entryAt(4), entry, title: title.replace('form 2', 'form 4, the wolf with the stick,'), where: `form 4, ${ACTS[a].name}, with the stick`, boy: isBoy }); }
        report.dogs.push(a);
    });
        // The export: a boy's entry that comes more than once is a macro, before the first place that has it.
        entries.sort((x, y) => x.at - y.at);
        // Six boys side by side: one heading, a line each.
        if (entries.length > 1 && entries.every((o, k) => o.boy && o.at === entries[0].at + k * o.entry.length && Buffer.from(o.entry).equals(Buffer.from(entries[0].entry)))) {
            const lines = entryLines(entries[0].entry, new Map(BOY_FORM_NAMES.map((n) => [asm.shared.get(n) ?? -1, n])));
            notePiece({ kind: 'data', at: entries[0].at, bytes: entries.flatMap((o) => [...o.entry]), title: "The Dog's forms become the Boy: their entries in dog_load_form's table",
                why: "was: each act's own Dog: his picture, face, palette, reach and animations",
                prelude: ["; A Dog form's 40-byte entry that is the Boy, armed with a sword.", 'macro dog_form_boy()', ...lines, 'endmacro'],
                lines: ['DOG_FORMS:', ...entries.map((o) => `    %dog_form_boy()     ; ${o.where}`)] });
            return;
        }
        entries.forEach(({ at, entry, title, boy: isBoy }, k) => {
            const lines = entryLines(entry, new Map(isBoy ? BOY_FORM_NAMES.map((n) => [asm.shared.get(n) ?? -1, n]) : []));
            const alike = isBoy ? entries.filter((o) => o.boy && Buffer.from(o.entry).equals(Buffer.from(entry))) : [], first = entries.find((o) => alike.includes(o));
            const call = alike.length > 1 && alike.length === entries.filter((o) => o.boy).length;
            notePiece({ kind: 'data', at, bytes: [...entry], title, why: "was: the act's own Dog: his picture, face, palette, reach and animations",
                ...(call && entries[k] === first ? { prelude: ["; A Dog form's entry that is the Boy, armed with a sword.", 'macro dog_form_boy()', ...lines, 'endmacro'] } : {}),
                lines: call ? ['    %dog_form_boy()'] : lines });
        });
    });

    // The Boy's body per act: his own in other colors, or somebody else's pictures.
    const hasCustomBoyBody = !!boy?.forms.some((id) => id !== BOY_FORM);
    const looks: BoyLooks = { colors: [0, ...DOG_FORMS.map(() => 0)], bodies: [null, ...DOG_FORMS.map(() => null)], bodySpeed: setup.bodySpeed,
        gait: { walk: busU16(vanilla, CHARACTERS + BOY_BODY * CHARACTER_SIZE + FIELD.walk), run: setup.bodyRuns ? busU16(vanilla, CHARACTERS + BOY_BODY * CHARACTER_SIZE + FIELD.run) : 0 } };
    // By DOG_FORM_INDEX / 2: the act each Dog form belongs to, for the export's labels.
    looks.names = ['no_form', ...DOG_FORMS.map(({ form }) => {
        const act = VANILLA_DOG.indexOf(`dog:${form === 4 ? 2 : form}` as FormId);
        return act < 0 ? `form_${form}` : ACTS[act].id + (form === 4 ? '_stick' : '');
    })];
    const about: string[] = looks.names.map(() => '');
    looks.about = about;
    boy?.forms.forEach((id, a) => {
        if (id === BOY_FORM) return;
        const source = bodySource(vanilla, id), recolor = BOY_RECOLORS.includes(id);
        if (setup.boyColors) source.palette = BOY_PALETTE;
        if (!recolor && !bodyTable(vanilla, source)) return;
        const form = formNumber(VANILLA_DOG[a]);
        // The stick wolf's rooms are Act 1 too.
        for (const k of form === 2 ? [1, 2] : [form / 2]) {
            if (recolor) looks.colors[k] = source.palette; else looks.bodies[k] = source;
            about[k] = `${ACTS[a].name}: the pictures of ${id.startsWith('char:') ? charText(asm, vanilla, Number(id.slice(5))) : id.startsWith('dog:') ? `the Dog's form ${id.slice(4)}` : id}`;
        }
        report.boys.push(a);
    });
    const { loot, rings, partner } = setup.rules;
    // What differs from the game's rules, in words; nothing when nothing does.
    const differs = [loot !== 'role' && `loot: ${RULES[loot]}`, rings !== 'role' && `rings: ${RULES[rings]}`,
        partner !== 'steer' && PARTNER_WORDS[partner], setup.leash && 'on a leash'].filter(Boolean);
    const twoPlayers = { ...FEATURES.twoPlayers, about: (boys.length > 1 ? "each player plays a boy, player 2's in the Dog's place" : 'player 1 plays the Boy, player 2 the Dog') + (differs.length ? '; ' + differs.join(', ') : '') };
    // The two-player code goes into the empty ROM; when that cannot hold it (two boys with many things of their own), into a 4th
    // MB, and the empty ROM stays for the Boy's bodies (behind the code there when they need the 4th MB too).
    let free: number = EMPTY_ROM.start, fourth: number = FOURTH_MB.start;
    if (setup.players > 1) inFeature(twoPlayers, () => {
        try {
            free = putTwoPlayers(rom, setup, MASK, asm, EMPTY_ROM.start);
        } catch (e) {
            if (!/does not fit/.test(String(e))) throw e;
            rom = withFourthMb(rom);
            fourth = putTwoPlayers(rom, setup, MASK, asm, FOURTH_MB.start, FOURTH_MB.end);
        }
    });
    // Behind the code: the standing animations of creatures that never stand.
    if (stills.length) inFeature(FEATURES.dogBody, () => stills.forEach(({ record, scripts, name }) => {
        const bytes = scripts.flat(), fits = free + bytes.length <= EMPTY_ROM.end;
        if (!fits) rom = withFourthMb(rom);
        let at = fits ? free : fourth;
        notePiece({ kind: 'data', at, bytes, title: `${name}, standing: its animation, up, right, down and left, with every step 0`,
            why: 'Its own standing animation is its walk: left alone, it would drift off.' });
        const table = scripts.flatMap((script) => { const from = at; at = fill(rom, at, script, 'A standing creature', FOURTH_MB.end); return [...word(from & 0xffff), from >> 16, FOUR_FACINGS]; });
        const bus = ANIMATION_TABLE + record;
        rom.set(table, fileOf(bus));
        notePiece({ kind: 'data', at: bus, bytes: table, title: `The standing record of the Dog it replaces: now ${name}`, why: 'Per facing the script and the flag for four facings.' });
        if (fits) free = at; else fourth = at;
    }));
    if (report.boys.length) rom = inFeature(FEATURES.boyBody, () => putBoyLooks(rom, looks, asm, free, fourth));

    // The colors, the Boy's and the Dog's together: a palette is 16 words in bank $90, color 0 see-through.
    // `paint` writes colors 1, 2, ... of one palette and tells it as `%palette(address)` and `rgb` rows (or `lines`).
    const paint = (palette: number, list: readonly number[], title: string, told: Pick<PatchPiece, 'prelude' | 'lines'> = {}) => {
        const at = PALETTE_BANK + palette + 2, old = list.map((_, i) => busU16(vanilla, at + 2 * i));
        if (old.every((c, i) => c === list[i])) return;
        list.forEach((c, i) => put(at + 2 * i, old[i], c));
        const hexed = palette.toString(16).toUpperCase();
        notePiece({ kind: 'data', at, bytes: list.flatMap(word), width: 2, format: 'colors', org: `%palette(${palette === BOY_PALETTE ? 'PALETTE_BOY' : '$' + hexed})`, title: `${title}: colors 1-${list.length} of palette ${palette === BOY_PALETTE ? 'PALETTE_BOY' : '$90:' + hexed}`, ...told });
    };
    const colors = setup.boyColors, paintsDog = !!dog && dogColors.some(Boolean);
    if ((colors && boy) || paintsDog) inFeature(FEATURES.colors, () => {
        // In another body the Boy is drawn with his unarmed palette, all 15 colors his.
        if (colors && boy && hasCustomBoyBody) paint(BOY_PALETTE, colors.slice(0, DOG_COLOR_COUNT), "The Boy's body");
        if (colors && boy && boy.forms.includes(BOY_FORM)) {
            // In his own body (in every act, or in some with the rule Boy body: Per act) he has a palette unarmed and
            // one per kind of weapon: the same colors 1-11 go over each, 12-14 stay the weapon's. Told once, as a macro.
            const list = colors.slice(0, BOY_COLOR_COUNT);
            const all = boyPalettes(vanilla).filter((p) => !(hasCustomBoyBody && p === BOY_PALETTE) && !bodyColors(vanilla, p).every((c, i) => c === list[i])).sort((a, b) => a - b);
            const prelude = ["; The Boy's colors 1-11 as picked, the same in each of his palettes:", 'macro boy_colors()', ...colorRows(list.flatMap(word)), 'endmacro'];
            all.forEach((palette, k) => paint(palette, list, palette === BOY_PALETTE ? 'The Boy without a weapon' : 'The Boy with a weapon',
                { prelude: k ? undefined : prelude, lines: ['    %boy_colors()'] }));
        }
        // The Dog: each act's form has a palette of its own; Act 1's wolf with the stick has one more.
        if (paintsDog) dogColors.forEach((chosen, a) => {
            if (!chosen) return;
            // A Boy's choice ends at color 11: 12-15, the weapon's, are his palette's.
            const from = PALETTE_BANK + (painted[a] ?? origPal(a)), picked = dog?.forms[a] === BOY_FORM ? chosen.slice(0, BOY_COLOR_COUNT) : chosen;
            const list = Array.from({ length: DOG_COLOR_COUNT }, (_, i) => picked[i] ?? busU16(vanilla, from + 2 * (i + 1)));
            paint(origPal(a), list, `The Dog in ${ACTS[a].name}`);
            const stick = busU16(vanilla, entryAt(4) + 6);
            if (a === 1 && stick !== origPal(a)) paint(stick, list, `The Dog in ${ACTS[a].name}, the wolf with the stick`);
        });
    });

    // The ring menus. A locked ring becomes the empty one; with none left, the buttons stay dead.
    let boyRings = true, dogRings = true;
    put(RING_FLOW.boy, 5, 5);
    put(RING_FLOW.dog, 1, 1);
    if (boy) inFeature(FEATURES.rings, () => {
        const flow = Object.entries(BOY_FLOW) as [Ring, number][];
        boyRings = flow.some(([r]) => boy.rings.includes(r));
        for (const [ring, k] of flow) {
            if (boy.rings.includes(ring)) continue;
            const at = RING_FLOW.boy + 2 + 2 * k;
            put(at, busU16(vanilla, at), EMPTY_RING, `The Boy's ring flow: ${ring} is locked (the always empty ring takes its place)`);
            report.rings.push(ring);
        }
    });
    if (dog?.role === 'dog' && !dog.rings.includes('options')) dogRings = false;

    // Player 1's buttons, whoever is controlled.
    // With two pads the game's code keeps its own, and the mode translates each pad before it.
    // While the AI has player 2's character the game's words are pad 1's; the matcher (Select) then only starts a room's
    // own Select script, never the switch (two-players.asm field_pads).
    const pad = setup.members[0].buttons, own = masksOf(pad), ai = BUTTONS.find((b) => pad[b] === 'ai'), alone = MASK[ai ?? 'select'];
    const m = setup.players > 1 ? { ...masksOf(buttonsFor(0)), sniff: own.sniff, camera: alone } : own;
    const pad1 = (what: string) => `Player 1's buttons: ${what} (a pad mask, $4218 order)`;
    inFeature(FEATURES.buttons, () => {
    put(BUTTON_AT.attack, 0x8000, m.attack, pad1('attack, configuration 1')); put(BUTTON_AT.attack + 2, 0x0080, m.run, pad1('run, configuration 1'));
    put(BUTTON_AT.run, 0x0080, m.run, pad1('run, configuration 2')); put(BUTTON_AT.run + 2, 0x8000, m.attack, pad1('attack, configuration 2'));
    put(BUTTON_AT.boyOwnRing, 0x4000, boyRings ? m.ownRing : 0, pad1("the Boy's own ring"));
    put(BUTTON_AT.dogOtherRing, 0x0040, boyRings ? m.otherRing : 0, pad1("the Boy's ring, from the Dog"));
    put(BUTTON_AT.dogOwnRing, 0x4000, dogRings ? m.ownRing : 0, pad1("the Dog's own ring"));
    put(BUTTON_AT.boyOtherRing, 0x0040, dogRings ? m.otherRing : 0, pad1("the Dog's ring, from the Boy"));
    put(BUTTON_AT.sniff, 0x0030, m.sniff, pad1('sniff'));
    put(BUTTON_AT.control, 0x2000, m.camera, pad1('switch characters'));
    });
    report.buttons = BUTTONS.filter((b) => pad[b] !== 'none' && pad[b] !== 'ai' && pad[b] !== 'recast');

    // Two players with God mode: the Atlas glitch is the invincibility (below), so the kit leaves out its "no damage", the
    // friendly bit, which drops a character from the target list of Heal and Cure ($8C:8658).
    const atlasGod = !!play?.pick.god && report.players > 1;
    const start = act === null ? null : !play ? STARTS[act] : play.pick.start === 'vanilla' ? null : START_ROOMS[play.pick.start];
    let prelude: ScriptCommand[] = [], kit: StartKit | undefined;
    if (act !== null && start) {
        // Contact always has the party on one side, and the bit still protects it: only the party gains.
        // Only a Dog in a creature's body hurts by touch, so only then is it needed.
        if (!atlasGod && dog?.forms.some((id) => !id.startsWith('dog:') && !CRASHING_BODIES.includes(id)))
            inFeature(FEATURES.testKit, () => { for (const at of FRIENDLY_TOUCH) put(at, BNE_OUT, NOPS, 'Body contact hurts a friendly toucher too: its bne skip becomes nop nop (the test kit makes the party friendly)', 'hook'); });
        // Outside the act's own rooms, the act's Dog is asked for.
        prelude = play ? [writeWord([DOG_FORM_REQUEST, 'DOG_FORM_REQUEST'], formName(Number(VANILLA_DOG[act].slice(4))), "the act's own Dog form")] : [];
        kit = { ...TEST_KIT, commands: testKit(!atlasGod, !!boy && dog?.role === 'boy') };
        if (!play) writeStart(rom, start, prelude, kit);
        report.start = { act, room: start.room };
    }
    if (play) {
        // Two players: God mode also holds the Atlas glitch. Its invincibility (+$14 bit $08) still lets magic target the
        // party (Heal, Cure, the partner's spells), which the plain Invincible flag (+$10 bit $02) hides it from.
        const pick = atlasGod ? { ...play.pick, atlas: true } : play.pick;
        rom = applyPlay(rom, pick, play.cheats, prelude, kit);
        report.cheats = play.pick.cheats && !!play.cheats;
    }
    fixHiromChecksum(rom);
    return { rom, report };
}
