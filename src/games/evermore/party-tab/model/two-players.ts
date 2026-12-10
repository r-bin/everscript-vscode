// Ownership: puts two-players.asm into the party ROM: the tables the rules and the layouts become,
// the code in empty ROM, and the hooks into the game's routines. Pure: the caller reads the .asm.
// What each hook site does in the game, and the evidence: docs/2p/two-player-mode.md.

import { encode, evaluate, measure } from '../../../../platform/snes/asm65816';
import { hiromFileOffset as fileOf } from '../../../../platform';
import { TWO_PADS_MARK } from '../../../../platform/snes/pads';
import type { AsmError } from '../../../../platform/snes/asm65816';
import { BOY_FORM, BOY_RECOLORS, BUTTONS } from './setup';
import type { Action, Button, PartySetup, Rule } from './setup';

const BOY = 0x4e89, DOG = 0x4f37;

/** Empty ROM after the Boy's colors (`BOY_COLORS.code`), and where that filler ends. */
const TWO_PLAYERS = { code: 0x819cdc, end: 0x81a758, filler: 0x57 } as const;
/** The WRAM the mode keeps its state in: words from `state`, and a word per script slot. */
export const TWO_PLAYERS_RAM = { state: 0xae00, p2: 0xae0c, ctx: 0xae08, away: 0xae14, slots: 0xb000 } as const;

/** What the control code asks for in the pad word, when the layouts are translated before it. */
const CANONICAL: Partial<Record<Action, number>> = { attack: 0x8000, run: 0x0080, ownRing: 0x4000, otherRing: 0x0040, sniff: 0x0020 };

const NOP = 0xea;
const long = (bus: number): number[] => [bus & 0xff, (bus >> 8) & 0xff, bus >> 16];
const jsl = (bus: number): number[] => [0x22, ...long(bus)];
const jml = (bus: number): number[] => [0x5c, ...long(bus)];

/** Every hook: its address, the bytes the US ROM has there, and the bytes that replace them. */
type Hook = [bus: number, was: number[], label: string, now: (code: number) => number[]];
const nops = (n: number): number[] => new Array(n).fill(NOP);
const HOOKS: readonly Hook[] = [
    // NMI: the pad read. 47 bytes: the call, and a branch over the rest.
    [0x80847a, [0xad, 0xc6, 0x0e, 0x4d, 0x04, 0x01], 'nmi_pads', (c) => [...jsl(c), 0x80, 0x29]],
    // The two party behaviours: leader or AI.
    [0x8fd05e, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0x88, 0xcd], 'party_tick', (c) => [...jml(c), ...nops(4)]],
    [0x8fd0a8, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0xcc, 0xce], 'party_tick', (c) => [...jml(c), ...nops(4)]],
    [0x8fcc77, [0xc0, 0x89, 0x4e, 0x90, 0x58, 0xcc, 0x42, 0x0f, 0xf0, 0x53], 'charge_limit', (c) => [...jsl(c), 0xb0, 0x57, ...nops(4)]],
    // Triggers and talk from the control code.
    [0x8fce49, jsl(0x8fac84), 'check_trigger', jsl],
    [0x8fcf7b, jsl(0x8fac84), 'check_trigger', jsl],
    [0x8fac5d, jsl(0x8cce4d), 'talk', jsl],
    // The field loop: the pads, the rings, a new room.
    [0x8ee426, jsl(0x8cf121), 'field_pads', jsl],
    [0x8ee520, jsl(0x8ea091), 'ring_open', jsl],
    [0x8ee53f, jsl(0x8ea091), 'ring_open', jsl],
    [0x8ee4f7, jsl(0x908e90), 'room_enter', jsl],
    // The script engine.
    [0x8ccf44, [0xa9, 0x02, 0x00, 0x9d, 0x03, 0x00], 'slot_new', (c) => [...jsl(c), ...nops(2)]],
    [0x8cd011, [0x86, 0x80, 0x84, 0x7e], 'slot_turn', jsl],
    [0x8cd01b, [0xa6, 0x80, 0xe8, 0xe8], 'slot_done', jsl],
    [0x8ce5a5, [0xcd, 0x42, 0x0f, 0xf0, 0x04, ...jsl(0x8cf1a7)], 'script_control', (c) => [...jsl(c), ...nops(5)]],
    [0x8cef34, [0xad, 0x42, 0x0f, 0x85, 0x02], 'operand_active', (c) => [...jsl(c), NOP]],
    [0x8cef3e, [0xad, 0x42, 0x0f, 0xf0, 0x06, 0x49, 0x89, 0x4e, 0x49, 0x37, 0x4f, 0x85, 0x02], 'operand_inactive', (c) => [...jsl(c), 0x80, 0x07, ...nops(7)]],
    [0x8cef5e, [0xad, 0x42, 0x0f, 0xcd, 0x40, 0x0f], 'operand_on_dog', (c) => [...jsl(c), ...nops(2)]],
    [0x8cef20, [0xad, 0x3e, 0x0f, 0x85, 0x02], 'operand_boy', (c) => [...jsl(c), NOP]],
    [0x8cdb1b, [0xa9, 0x01, 0x00, 0x80, 0x11], 'freeze_looter', (c) => [...jml(c), NOP]],
    [0x8cdac5, [0xa9, 0x01, 0x00, 0x80, 0x11], 'unfreeze_looter', (c) => [...jml(c), NOP]],
];

const maskOf = (pad: Record<Button, Action>, action: Action, mask: Record<Button, number>): number =>
    BUTTONS.reduce((m, b) => (pad[b] === action ? m | mask[b] : m), 0);

/** Does the Dog's slot look like the Boy in every act? Then it can play the Boy's looting. */
const looksLikeBoy = (forms: readonly string[]): boolean => forms.every((f) => f === BOY_FORM || BOY_RECOLORS.includes(f));

/**
 * The words the code reads. Characters by whose they are: player 1's Boy and Dog, player 2's Boy and
 * Dog. A "Boy" in the Dog's place counts as a Boy for the rule by role.
 */
export function ruleTables(setup: PartySetup, mask: Record<Button, number>): Record<string, number[]> {
    const [one, two] = setup.members;
    const firstIsDog = one.role === 'dog' && two.role === 'boy';
    const twoBoys = one.role === 'boy' && two.role === 'boy';
    const dogs = setup.members.slice(0, 2).filter((m) => m.role === 'dog');
    const boyRing = one.rings.some((r) => r !== 'armor' && r !== 'beads') || one.role === 'dog' ? 2 : 0;
    const dogRing = dogs.length && !dogs[0].rings.includes('options') ? 0 : 4;
    const rings = (rule: Rule, player: number, dog: boolean): number[] => {
        const own = rule === 'role' ? (dog && !twoBoys ? dogRing : boyRing)
            : rule === 'player' ? (player ? dogRing : boyRing) : boyRing;
        return [own, own === boyRing ? dogRing : boyRing];
    };
    const loots = (rule: Rule, player: number, dog: boolean): number =>
        (rule === 'role' ? !dog || twoBoys : rule === 'player' ? !player : true) ? BOY : DOG;
    const who: [number, boolean][] = [[0, false], [0, true], [1, false], [1, true]];
    const pads = [one.buttons, two.buttons];
    const layout = pads.map((pad) => BUTTONS.map((b) => [mask[b], CANONICAL[pad[b]] ?? 0]));
    return {
        // Select and Start mean nothing to the control code, and R is as good as L there.
        LAYOUT_CHANGED: layout.map((l) => Number(l.some(([from, to]) => to !== (from === 0x2000 || from === 0x1000 ? 0 : from === 0x10 ? 0x20 : from)))),
        LAYOUT: layout.flat(2),
        RING_RULE: who.flatMap(([p, dog]) => rings(setup.rules.rings, p, dog)),
        LOOT_RULE: who.map(([p, dog]) => loots(setup.rules.loot, p, dog)),
        CAMERA_BUTTON: pads.map((pad) => maskOf(pad, 'camera', mask)),
        // Without a button for it player 2 could never come in.
        JOIN_BUTTON: [maskOf(two.buttons, 'join', mask) || mask.start],
        FIRST_IS_DOG: [Number(firstIsDog)],
        DOG_HAS_BOY_BODY: [Number(looksLikeBoy((twoBoys ? two : dogs[0] ?? two).forms))],
    };
}

/** Writes the two-player mode into `rom` (changed by the party setup already, hook sites untouched). */
export function putTwoPlayers(rom: Uint8Array, setup: PartySetup, mask: Record<Button, number>, asm: string): void {
    const patch = (bus: number, was: number[], now: number[]) => {
        if (was.some((b, i) => rom[fileOf(bus) + i] !== b)) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
        rom.set(now, fileOf(bus));
    };
    // The mark tells the built-in emulator to use a second controller.
    const symbols = new Map<string, number>(), data = Array.from(TWO_PADS_MARK, (c) => c.charCodeAt(0));
    for (const [name, words] of Object.entries(ruleTables(setup, mask))) {
        symbols.set(name, TWO_PLAYERS.code + data.length);
        data.push(...words.flatMap((w) => [w & 0xff, w >> 8]));
    }
    const errors: AsmError[] = [], at = TWO_PLAYERS.code + data.length;
    const measured = measure('two-players.asm', asm, errors);
    for (const [label, offset] of measured.labels) symbols.set(label, at + offset);
    const code = encode(measured, at, (name) => symbols.get(name), errors);
    if (errors.length) throw new Error(errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join('\n'));
    if (at + code.length > TWO_PLAYERS.end) throw new Error('The two-player code does not fit into the empty ROM.');
    const bytes = [...data, ...code];
    patch(TWO_PLAYERS.code, bytes.map(() => TWO_PLAYERS.filler), bytes);
    for (const [bus, was, label, now] of HOOKS) {
        const target = evaluate(label, (name) => symbols.get(name));
        if (typeof target === 'string') throw new Error(target);
        patch(bus, was, now(target));
    }
}
