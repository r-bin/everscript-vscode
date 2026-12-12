// Ownership: puts two-players.asm into the party ROM: the tables the rules and the layouts become,
// the code in empty ROM, and the hooks into the game's routines. Pure: the caller reads the .asm.
// What each hook site does in the game, and the evidence: docs/2p/two-player-mode.md.

import { TWO_PADS_MARK } from '../../../../platform/snes/pads';
import { notePiece } from '../../../../platform/snes/patch-journal';
import { assembleSource, fill, jml, jsl, nops, patch, selectBlocks, word } from './patch';
import { BOY_FORM, BOY_RECOLORS, BUTTONS } from './setup';
import type { Action, Button, PartnerButton, PartySetup, Rule } from './setup';
import type { PartyAsm } from './rom';

const BOY = 0x4e89, DOG = 0x4f37;

/** The WRAM the mode keeps its state in: words from `state`, and a word per script slot. */
export const TWO_PLAYERS_RAM = { state: 0xae00, p2: 0xae0c, ctx: 0xae08, away: 0xae14, latch: 0xae3a, ai1: 0xae4e, slots: 0xb000 } as const;

/** What the control code asks for in the pad word, when the layouts are translated before it. */
const CANONICAL: Partial<Record<Action, number>> = { attack: 0x8000, run: 0x0080, ownRing: 0x4000, otherRing: 0x0040, sniff: 0x0020 };

/** Every hook: its address, the bytes the US ROM has there, the bytes that replace them, and the part (`PARTS`) it belongs to, if not the core. */
type Hook = [bus: number, was: number[], label: string, now: (code: number) => number[], part?: Part];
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
    [0x8eae59, [0xad, 0xab, 0x05, 0x89, 0x01, 0x00, 0xd0, 0x21], 'ring_switch', (c) => [...jsl(c), ...nops(2), 0xd0, 0x21], 'PARTNER'],
    [0x8eae79, jsl(0x808597), 'ring_handed', jsl, 'PARTNER'],
    [0x8ee4f7, jsl(0x908e90), 'room_enter', jsl],
    [0x8cdb9c, jsl(0x908e90), 'room_enter', jsl],
    // Step-on boxes: 33 bytes, the call and a branch over the rest; and the wait for one to be left.
    [0x8fb06d, [0xac, 0x42, 0x0f, 0xb9, 0x10, 0x00], 'step_on', (c) => [...jsl(c), 0x80, 0x1b]],
    [0x8cd05c, [0xad, 0x29, 0x24, 0xd9, 0x05, 0x00], 'step_left', (c) => [...jsl(c), ...nops(2)]],
    // The script engine.
    [0x8ccf44, [0xa9, 0x02, 0x00, 0x9d, 0x03, 0x00], 'slot_new', (c) => [...jsl(c), ...nops(2)]],
    [0x8cd011, [0x86, 0x80, 0x84, 0x7e], 'slot_turn', jsl],
    [0x8cd01b, [0xa6, 0x80, 0xe8, 0xe8], 'slot_done', jsl],
    [0x8ce5a5, [0xcd, 0x42, 0x0f, 0xf0, 0x04, ...jsl(0x8cf1a7)], 'script_control', (c) => [...jsl(c), ...nops(5)]],
    [0x8cef34, [0xad, 0x42, 0x0f, 0x85, 0x02], 'operand_active', (c) => [...jsl(c), 0xea]],
    [0x8cef3e, [0xad, 0x42, 0x0f, 0xf0, 0x06, 0x49, 0x89, 0x4e, 0x49, 0x37, 0x4f, 0x85, 0x02], 'operand_inactive', (c) => [...jsl(c), 0x80, 0x07, ...nops(7)]],
    [0x8cef5e, [0xad, 0x42, 0x0f, 0xcd, 0x40, 0x0f], 'operand_on_dog', (c) => [...jsl(c), ...nops(2)]],
    [0x8cef20, [0xad, 0x3e, 0x0f, 0x85, 0x02], 'operand_boy', (c) => [...jsl(c), 0xea], 'TWO_BOYS'],
    [0x8cdb1b, [0xa9, 0x01, 0x00, 0x80, 0x11], 'freeze_looter', (c) => [...jml(c), 0xea], 'LOOT'],
    [0x8cdac5, [0xa9, 0x01, 0x00, 0x80, 0x11], 'unfreeze_looter', (c) => [...jml(c), 0xea], 'LOOT'],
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
    const twoBoys = one.role === 'boy' && two.role === 'boy';
    const dogs = setup.members.slice(0, 2).filter((m) => m.role === 'dog');
    const boyRing = one.rings.some((r) => r !== 'armor' && r !== 'beads') || one.role === 'dog' ? 2 : 0;
    const dogRing = dogs.length && !dogs[0].rings.includes('options') ? 0 : 4;
    const { rings, partner } = setup.rules;
    const opensBoys = (player: number, dog: boolean): boolean => (rings === 'role' ? !dog || twoBoys : rings === 'player' ? !player : true);
    // Two boys by role both have the Boy's menus, so the partner's are the Boy's as well: handed over, his second player gets those.
    const sameMenus = rings === 'role' && twoBoys;
    const ringRule = (player: number, dog: boolean): number[] => {
        const own = opensBoys(player, dog);
        return [own ? boyRing : dogRing, own && !(sameMenus && partner === 'handOver') ? dogRing : boyRing];
    };
    const PARTNER: Record<PartnerButton, (player: number, dog: boolean) => number> = {
        handOver: () => (sameMenus ? 3 : 2),
        steer: () => 1,
        boyOnly: (player, dog) => Number(!opensBoys(player, dog)),
        nothing: () => 0,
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
        RING_RULE: who.flatMap(([p, dog]) => ringRule(p, dog)),
        // While both play: 0 nothing, 1 who pressed steers, 2 the partner steers, 3 as 2 but not inside an open ring.
        PARTNER_RING: who.map(([p, dog]) => PARTNER[partner](p, dog)),
        LOOT_RULE: who.map(([p, dog]) => loots(setup.rules.loot, p, dog)),
        CAMERA_BUTTON: pads.map((pad) => maskOf(pad, 'camera', mask)),
        // Hands the own character to the AI and takes it back; player 2's also joins.
        AI_BUTTON: pads.map((pad) => maskOf(pad, 'ai', mask)),
        // Without a button for it player 2 could never come in.
        JOIN_BUTTON: [maskOf(two.buttons, 'join', mask) || mask.start],
    };
}

/** The parts of two-players.asm (its `if` blocks) a setup runs; everything else stays out of the ROM. */
export const PARTS = ['LAYOUT', 'LEASH', 'CAMERA', 'AI', 'PARTNER', 'LOOT', 'TWO_BOYS', 'FIRST_IS_DOG', 'WALK_ON'] as const;
export type Part = typeof PARTS[number];

export function partsOf(setup: PartySetup, mask: Record<Button, number>): Set<Part> {
    const t = ruleTables(setup, mask), [one, two] = setup.members;
    const twoBoys = one.role === 'boy' && two.role === 'boy', dogs = setup.members.slice(0, 2).filter((m) => m.role === 'dog');
    // By role, as in the game, each character loots for itself, and the Dog never does.
    const loot = t.LOOT_RULE.some((who, k) => who !== (k % 2 ? DOG : BOY));
    const on: [Part, boolean][] = [
        ['LAYOUT', t.LAYOUT_CHANGED.some(Boolean)],
        ['LEASH', setup.leash],
        ['CAMERA', t.CAMERA_BUTTON.some(Boolean)],
        ['AI', t.AI_BUTTON.some(Boolean)],
        ['PARTNER', setup.rules.partner !== 'steer'],
        ['LOOT', loot],
        ['TWO_BOYS', loot && looksLikeBoy((twoBoys ? two : dogs[0] ?? two).forms)],
        ['FIRST_IS_DOG', one.role === 'dog' && two.role === 'boy'],
        ['WALK_ON', setup.walkOn],
    ];
    return new Set(on.filter(([, yes]) => yes).map(([part]) => part));
}

/** What each of `ruleTables` holds, for the Asar export. "By character": player 1's Boy, Dog, player 2's Boy, Dog. */
const TABLE_WHY: Record<string, string> = {
    LAYOUT_CHANGED: 'Per pad: 1 when its buttons differ from the game\'s, so the code translates them.',
    LAYOUT: 'Per pad, per button: its mask in the pad word, and the action\'s mask the control code expects.',
    RING_RULE: 'By character: the ring request its own ring button makes, then its partner\'s (2 the Boy\'s rings, 4 the Dog\'s, 0 none).',
    PARTNER_RING: 'By character, while both play: 0 nothing, 1 who pressed steers, 2 the partner steers, 3 as 2 but not inside an open ring.',
    LOOT_RULE: 'By character: who loots for it (the Boy\'s or the Dog\'s record address).',
    CAMERA_BUTTON: 'Per pad: the mask of the button that takes the camera to the own character (0: none).',
    AI_BUTTON: 'Per pad: the mask of the button that hands the own character to the AI and takes it back.',
    JOIN_BUTTON: 'The mask of the button player 2 joins with.',
};

/** Writes the two-player mode into `rom` at `start` in the empty ROM (hook sites untouched so far); returns the first address after it. */
export function putTwoPlayers(rom: Uint8Array, setup: PartySetup, mask: Record<Button, number>, asm: PartyAsm, start: number): number {
    // The mark tells the built-in emulator to use a second controller.
    const symbols = new Map<string, number>(asm.shared), data = Array.from(TWO_PADS_MARK, (c) => c.charCodeAt(0));
    const parts = partsOf(setup, mask), text = selectBlocks(asm.twoPlayers, parts);
    // Only the tables the kept code reads.
    const tables = Object.entries(ruleTables(setup, mask)).filter(([name]) => new RegExp(`\\b${name}\\b`).test(text.replace(/;.*$/gm, '')));
    for (const [name, words] of tables) {
        symbols.set(name, start + data.length);
        data.push(...words.flatMap(word));
    }
    const { code, source } = assembleSource('two-players.asm', text, start + data.length, symbols);
    const end = fill(rom, start, [...data, ...code], 'The two-player code');
    notePiece({ kind: 'data', at: start, bytes: Array.from(TWO_PADS_MARK, (c) => c.charCodeAt(0)), title: `Two players: the mark "${TWO_PADS_MARK.replace(/\0+$/, '')}"`,
        why: 'Tells an emulator to plug in a second pad. The tables after it are the rules, one per name; the code reads them.' });
    for (const [name, words] of tables)
        notePiece({ kind: 'data', at: symbols.get(name)!, bytes: words.flatMap(word), label: name, width: 2, title: `Two players: ${name}`, why: TABLE_WHY[name] });
    notePiece({ kind: 'code', at: start + data.length, bytes: code, source, title: 'Two players: the code (docs/2p/two-player-mode.md)',
        why: 'The tables above are its names from outside.' });
    for (const [bus, was, label, now, part] of HOOKS) {
        if (part && !parts.has(part)) continue;
        patch(rom, bus, was, now(symbols.get(label)!));
        // Every hook site runs with A, X and Y 16 bits (two-players.asm).
        notePiece({ kind: 'hook', at: bus, bytes: now(symbols.get(label)!), title: `Two players: to ${label}`, mx: 0 });
    }
    return end;
}
