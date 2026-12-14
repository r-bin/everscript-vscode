// Ownership: puts two-players.asm into the party ROM: the tables the rules and the layouts become,
// the code in empty ROM, and the hooks into the game's routines. Pure: the caller reads the .asm.
// What each hook site does in the game, and the evidence: docs/2p/two-player-mode.md.

import { padText, TWO_PADS_MARK } from '../../../../platform/snes/pads';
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

/**
 * A hook in words, for the Asar export: why this place, when the game runs it, what the game did, what
 * happens now. Several sites with one label share the words.
 */
interface HookWords { why: string; when: string; before: string; after: string }
/** A site: its address, the bytes the US ROM has there, the bytes that replace them, and the part (`PARTS`) it belongs to, if not the core. */
type Site = [bus: number, was: number[], label: string, now: (code: number) => number[], part?: Part];
/** Hooks that serve one goal, and why the goal needs them; the export tells them together. */
interface HookGroup { title: string; why: string; hooks: { words: HookWords; sites: Site[] }[] }

/** The game's code at a hook site, by name (the export's `was:` line; it checks them against the ROM's bytes). */
const WAS: Readonly<Record<number, string>> = {
    0x8fb06d: 'ldy.w LEADER : lda.w Character.flags,y',
    0x8cd05c: 'lda.w STEP_BOX : cmp.w ScriptSlot.box,y',
    0x8ccf44: 'lda.w #SLOT_RUNS : sta.w ScriptSlot.state,x',
    0x8cd011: 'stx.b RUN_INDEX : sty.b SCRIPT_SLOT',
    0x8cd01b: 'ldx.b RUN_INDEX : inx : inx',
    0x8cef34: 'lda.w LEADER : sta.b ARG',
    0x8cef3e: 'lda.w LEADER : beq expression_inactive_character+$B : eor.w #BOY : eor.w #DOG : sta.b ARG',
    0x8eae59: 'lda.w RING_FLAGS : bit.w #RING_OPEN : bne ring_menu_check_companion_toggle+$29',
};

const HOOK_GROUPS: readonly HookGroup[] = [
    {
        title: "Each player's buttons reach the game",
        why: 'The game reads pad 1 in about sixty places and nothing else. Instead of changing all of them, the two words '
            + 'they read (PAD_HELD held, PAD_UNUSED held, minus what an action used up) are filled with the pad of whoever acts right now (Two.ctx): the '
            + "player of the character being moved, the player who opened a menu or started a script. These hooks are "
            + 'where the pads come in and where the game decides who acts.',
        hooks: [
            { words: { why: 'The one place the game turns the hardware pad into its two words.', when: 'Every frame, in the NMI, right after the console read the pads.',
                before: "Pad 1 alone: its held buttons, and those no action used up yet.", after: "Both pads are read and kept apart; the game's words get the pad of whoever acts, or both merged when nobody does. The branch skips the game's own pad-1 update after it." },
              sites: [[0x80847a, [0xad, 0xc6, 0x0e, 0x4d, 0x04, 0x01], 'nmi_pads', (c) => [...jsl(c), 0x80, 0x29]]] },
            { words: { why: 'The field tick asks here, once a frame, for the button chords that switch characters.', when: 'Every frame on the field (not in menus or text).',
                before: 'Select switched between the Boy and the Dog.', after: "Player 2 joins, swaps or leaves with the join button; each pad's Select does what the rule says (the camera, the AI, nothing). Then the game's own check runs." },
              sites: [[0x8ee426, jsl(0x8cf121), 'field_pads', jsl]] },
            { words: { why: 'The two calls that open a ring menu the control code asked for.', when: 'A ring button was pressed and the menu opens (the game pauses).',
                before: 'Pad 1 steered the menu.', after: 'Who asked for it steers it; the other pad is ignored until it closes.' },
              sites: [[0x8ee520, jsl(0x8ea091), 'ring_open', jsl], [0x8ee53f, jsl(0x8ea091), 'ring_open', jsl]] },
        ],
    },
    {
        title: 'Both characters are played',
        why: 'The game has one played character, the leader the camera follows, and gives the other to the companion AI. '
            + 'With two players both characters are played, each by its own pad.',
        hooks: [
            { words: { why: 'The choice "the leader gets the pad, the other the AI", once in the Boy\'s behaviour and once in the Dog\'s.', when: 'Every frame, for each character.',
                before: 'Only the leader was played; the partner followed the AI.', after: "A character whose player has joined is played by that player's pad; the other still follows the AI." },
              sites: [[0x8fd05e, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0x88, 0xcd], 'party_tick', (c) => [...jml(c), ...nops(4)]],
                  [0x8fd0a8, [0xcc, 0x42, 0x0f, 0xd0, 0x03, 0x4c, 0xcc, 0xce], 'party_tick', (c) => [...jml(c), ...nops(4)]]] },
            { words: { why: 'The test "is this the leader?" in the weapon charge.', when: 'Every frame, while a character charges its attack.',
                before: 'Only the leader could charge past 100 % (the power levels of a held attack); the AI partner stopped there.', after: 'Every character a player moves charges like the leader. One the AI walks back on screen does not.' },
              sites: [[0x8fcc77, [0xc0, 0x89, 0x4e, 0x90, 0x58, 0xcc, 0x42, 0x0f, 0xf0, 0x53], 'charge_limit', (c) => [...jsl(c), 0xb0, 0x57, ...nops(4)]]] },
        ],
    },
    {
        title: 'One talk or check at a time',
        why: 'B at a person, sign or pot starts a script. Scripts hand values to each other through shared words (LOOT_MAILBOX '
            + 'and others), and the script allocator overwrites a running script when its 20 slots are full. One player '
            + 'can never start two such scripts at once; two players could, so a second one waits.',
        hooks: [
            { words: { why: 'The calls that look for what is in front of a character, in the Boy\'s and the Dog\'s control code.', when: 'A played character presses B.',
                before: 'What was in front started its script at once.', after: "It waits while the partner's own script holds the partner, a text is open, or fewer than 6 script slots are free." },
              sites: [[0x8fce49, jsl(0x8fac84), 'check_trigger', jsl], [0x8fcf7b, jsl(0x8fac84), 'check_trigger', jsl]] },
            { words: { why: 'The talk code starting the script of the character talked to.', when: 'A played character talks to someone.',
                before: 'The script started at once.', after: 'The same wait as for checking.' },
              sites: [[0x8fac5d, jsl(0x8cce4d), 'talk', jsl]] },
        ],
    },
    {
        title: 'Doors and step-on areas work for both',
        why: 'Doors and many scenes are step-on areas: walking into one starts its script. The game asks only whether the '
            + 'leader is in one. With two players either may walk into it, and the script must then mean that player\'s '
            + 'character, wherever the camera is.',
        hooks: [
            { words: { why: 'The test for the leader in the step-on area search.', when: 'Every frame on the field.',
                before: 'Only the leader set off areas: its flags (CHAR_HELD), its cell (CELL_TRIGGER), then the search for its box, to the rtl at leader_step_on_cell_test+$16 ($8F:B08E).', after: "Alone, step_on loads what the hook replaced and returns carry clear: the game's own test runs on. While both play, each played character sets off the areas it walks into, with its own \"which area am I in\" word, and the script belongs to its player. A character the AI plays sets off none, as in the game. Carry set then branches to the rtl, past the game's test." },
              sites: [[0x8fb06d, [0xac, 0x42, 0x0f, 0xb9, 0x10, 0x00], 'step_on', (c) => [...jsl(c), 0xb0, 0x1b]]] },
            { words: { why: 'A script that waits until its area is left (the desert\'s wind) compares that word here.', when: 'Every turn of such a script.',
                before: 'It waited until the leader left.', after: 'It waits until neither character is in the area.' },
              sites: [[0x8cd05c, [0xad, 0x29, 0x24, 0xd9, 0x05, 0x00], 'step_left', (c) => [...jsl(c), ...nops(2)]]] },
            { words: { why: 'The reset of the room\'s state, in entering a room and in the script command that loads one.', when: 'A new room starts.',
                before: "The room's state was reset.", after: 'Also: nobody acts, so the room\'s enter script answers to both pads; a player put into an area by the door waits until leaving it once, so nobody is thrown straight back.' },
              sites: [[0x8ee4f7, jsl(0x908e90), 'room_enter', jsl], [0x8cdb9c, jsl(0x908e90), 'room_enter', jsl]] },
        ],
    },
    {
        title: 'A script remembers who started it',
        why: 'A text, a chest or a scene runs for many frames. The buttons it waits for must be those of the player who '
            + 'started it, even while the other player walks on. So each script slot keeps its player, and the pads are '
            + 'switched around each script\'s turn.',
        hooks: [
            { words: { why: 'Where the allocator marks a new script slot as running.', when: 'A script starts.',
                before: 'The slot was marked as running.', after: 'Also notes who acts now as the script\'s player.' },
              sites: [[0x8ccf44, [0xa9, 0x02, 0x00, 0x9d, 0x03, 0x00], 'slot_new', (c) => [...jsl(c), ...nops(2)]]] },
            { words: { why: 'The scheduler, just before and just after one script\'s turn.', when: 'Every frame, for every running script.',
                before: 'Every script read pad 1.', after: 'During its turn a script reads its own player\'s pad; afterwards the pads are put back.' },
              sites: [[0x8cd011, [0x86, 0x80, 0x84, 0x7e], 'slot_turn', jsl], [0x8cd01b, [0xa6, 0x80, 0xe8, 0xe8], 'slot_done', jsl]] },
        ],
    },
    {
        title: 'Scripts ask about the right character',
        why: 'Scripts say "the active character" and mean the one the player moves, which in the game is always the '
            + 'leader. With two players it is the character of the player the script belongs to.',
        hooks: [
            { words: { why: 'The script command that puts a character in control.', when: 'A scene hands control to the Boy or the Dog.',
                before: 'The leader changed: the camera moved and the palette flashed.', after: 'The camera moves there; the script goes on as nobody\'s, so that "active" is the character it asked for.' },
              sites: [[0x8ce5a5, [0xcd, 0x42, 0x0f, 0xf0, 0x04, ...jsl(0x8cf1a7)], 'script_control', (c) => [...jsl(c), ...nops(5)]]] },
            { words: { why: 'The script values "active", "inactive" and "is the camera on the Dog".', when: 'A script reads one of them.',
                before: 'Each answered by the leader.', after: 'Each answers by who acts: the script\'s player\'s character, or the leader when nobody acts.' },
              sites: [[0x8cef34, [0xad, 0x42, 0x0f, 0x85, 0x02], 'operand_active', (c) => [...jsl(c), 0xea]],
                  [0x8cef3e, [0xad, 0x42, 0x0f, 0xf0, 0x06, 0x49, 0x89, 0x4e, 0x49, 0x37, 0x4f, 0x85, 0x02], 'operand_inactive', (c) => [...jsl(c), 0x80, 0x07, ...nops(7)]],
                  [0x8cef5e, [0xad, 0x42, 0x0f, 0xcd, 0x40, 0x0f], 'operand_on_dog', (c) => [...jsl(c), ...nops(2)]]] },
        ],
    },
    {
        title: "The partner's ring button inside an open menu",
        why: "In an open ring menu the partner's ring button (X) changes to the other character's menu. The rule for X "
            + '(PARTNER_RING) decides whether it may, and with "Partner steers" the menu goes to the partner\'s player.',
        hooks: [
            { words: { why: 'The test whether X may change the menu.', when: 'Every frame while a ring menu is open.',
                before: 'X changed the menu whenever the partner could have one.', after: 'While both play, only as the rule allows for who acts.' },
              sites: [[0x8eae59, [0xad, 0xab, 0x05, 0x89, 0x01, 0x00, 0xd0, 0x21], 'ring_switch', (c) => [...jsl(c), ...nops(2), 0xd0, 0x21], 'PARTNER']] },
            { words: { why: 'Where the menu changes and the game uses up the press.', when: 'X changed the menu.',
                before: 'The press was used up; the same pad went on steering.', after: 'With "Partner steers" the menu is handed to the partner\'s player.' },
              sites: [[0x8eae79, jsl(0x808597), 'ring_handed', jsl, 'PARTNER']] },
        ],
    },
    {
        title: 'Someone else than the Boy loots',
        why: 'Gourds, pots, chests and ingredients end in three loot scripts. They ask "is the active character the Boy?" '
            + 'and hold the Boy still while the text shows. With a loot rule other than the game\'s, the looter is whoever the '
            + 'rule names, and these are the only places that need to know.',
        hooks: [
            { words: { why: 'The script commands that freeze and unfreeze the Boy.', when: 'A loot script shows and closes its text.',
                before: 'The Boy was held.', after: 'The looter is held.' },
              sites: [[0x8cdb1b, [0xa9, 0x01, 0x00, 0x80, 0x11], 'freeze_looter', (c) => [...jml(c), 0xea], 'LOOT'],
                  [0x8cdac5, [0xa9, 0x01, 0x00, 0x80, 0x11], 'unfreeze_looter', (c) => [...jml(c), 0xea], 'LOOT']] },
            { words: { why: 'The script value "the Boy".', when: 'A loot script animates "the Boy" picking up.',
                before: 'The Boy bent down.', after: 'The looter does, when it has the Boy\'s pictures (two boys).' },
              sites: [[0x8cef20, [0xad, 0x3e, 0x0f, 0x85, 0x02], 'operand_boy', (c) => [...jsl(c), 0xea], 'TWO_BOYS']] },
        ],
    },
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
    RING_RULE: 'By character: the ring request its own ring button makes, then its partner\'s (RING_BOY, RING_DOG, 0 none).',
    PARTNER_RING: 'By character, while both play: 0 nothing, 1 who pressed steers, 2 the partner steers, 3 as 2 but not inside an open ring.',
    LOOT_RULE: 'By character: who loots for it (BOY or DOG, a character record).',
    CAMERA_BUTTON: 'Per pad: the mask of the button that takes the camera to the own character (0: none).',
    AI_BUTTON: 'Per pad: the mask of the button that hands the own character to the AI and takes it back.',
    JOIN_BUTTON: 'The mask of the button player 2 joins with.',
};

/** The characters the tables run by: player 1's Boy, Dog, player 2's Boy, Dog. */
const BY_CHARACTER = ["player 1's Boy", "player 1's Dog", "player 2's Boy", "player 2's Dog"];
const PARTNER_WORDS = ['nothing', 'who pressed steers', 'the partner steers', 'the partner steers, not inside an open ring'];
const RING_WORDS: Record<number, string> = { 0: '0', 2: 'RING_BOY', 4: 'RING_DOG' };
const LOOTER: Record<number, string> = { 0x4e89: 'BOY', 0x4f37: 'DOG' };
/** A table of `ruleTables` as Asar rows, by name (include/snes.asm, evermore.asm): one row a pad or a character. */
function tableLines(name: string, words: readonly number[]): string[] | undefined {
    const row = (dw: string, why: string) => `    ${`dw ${dw}`.padEnd(36)}; ${why}`;
    const pads = ['player 1', 'player 2'];
    const ring = (w: number) => RING_WORDS[w] ?? String(w);
    switch (name) {
        case 'LAYOUT_CHANGED': return words.map((w, k) => row(String(w), `${pads[k]}: ${w ? 'buttons of its own' : "the game's buttons"}`));
        case 'LAYOUT': return words.flatMap((w, k) => (k % 2 ? [] : [row(`${padText(w)}, ${padText(words[k + 1])}`, `${pads[k >> 4]}: this button does what that one does in the game`)]));
        case 'RING_RULE': return BY_CHARACTER.map((who, k) => row(`${ring(words[2 * k])}, ${ring(words[2 * k + 1])}`, `${who}: its own ring button, its partner's`));
        case 'PARTNER_RING': return BY_CHARACTER.map((who, k) => row(String(words[k]), `${who}: ${PARTNER_WORDS[words[k]] ?? '?'}`));
        case 'LOOT_RULE': return BY_CHARACTER.map((who, k) => row(LOOTER[words[k]] ?? `$${words[k].toString(16).toUpperCase()}`, `${who}: who loots for it`));
        case 'CAMERA_BUTTON': case 'AI_BUTTON': return words.map((w, k) => row(padText(w), pads[k]));
        default: return undefined;
    }
}

/** The rows of `ruleTables` that are the player's own choices, as settings an Asar export puts at the top. */
const CHOSEN: Record<string, (words: readonly number[]) => { name: string; value: string; why: string; who: string }[]> = {
    PARTNER_RING: (words) => BY_CHARACTER.map((who, k) => ({ name: `PARTNER_RING_${CHARACTER_KEYS[k]}`, value: String(words[k]),
        why: `${who}: the partner button: 0 nothing, 1 who pressed steers, 2 the partner steers, 3 as 2 outside an open ring`, who })),
    CAMERA_BUTTON: (words) => words.map((w, k) => ({ name: `CAMERA_BUTTON_P${k + 1}`, value: padText(w), why: `Player ${k + 1}: the button that takes the camera to the own character (0: none)`, who: `player ${k + 1}` })),
    AI_BUTTON: (words) => words.map((w, k) => ({ name: `AI_BUTTON_P${k + 1}`, value: padText(w), why: `Player ${k + 1}: the button that hands the own character to the AI and takes it back`, who: `player ${k + 1}` })),
};
const CHARACTER_KEYS = ['P1_BOY', 'P1_DOG', 'P2_BOY', 'P2_DOG'];
/** `tableLines`, with each chosen row as its setting (`dw !AI_BUTTON_P1`). */
function chosenLines(name: string, words: readonly number[]): { lines?: string[]; choices?: { name: string; value: string; why: string; who: string }[] } {
    const lines = tableLines(name, words), choices = CHOSEN[name]?.(words);
    if (!lines || !choices || lines.length !== choices.length) return { lines };
    return { lines: choices.map((c) => `    ${`dw !${c.name}`.padEnd(36)}; ${c.who}`), choices };
}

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
    const { code, source } = assembleSource('two-players.asm', text, start + data.length, symbols, asm.game, asm.library);
    const end = fill(rom, start, [...data, ...code], 'The two-player code');
    notePiece({ kind: 'data', at: start, bytes: Array.from(TWO_PADS_MARK, (c) => c.charCodeAt(0)), title: `Two players: the mark "${TWO_PADS_MARK.replace(/\0+$/, '')}"`,
        why: 'Tells an emulator to plug in a second pad. The tables after it are the rules, one per name; the code reads them.' });
    for (const [name, words] of tables)
        notePiece({ kind: 'data', at: symbols.get(name)!, bytes: words.flatMap(word), label: name, width: 2, title: `Two players: ${name}`, why: TABLE_WHY[name],
            ...chosenLines(name, words), value: name === 'JOIN_BUTTON' ? padText(words[0]) : undefined });
    notePiece({ kind: 'code', at: start + data.length, bytes: code, source, title: 'Two players: the code',
        why: 'The tables above are its names from outside.' });
    for (const { title, why: goal, hooks } of HOOK_GROUPS) for (const { words, sites } of hooks) for (const [bus, was, label, now, part] of sites) {
        if (part && !parts.has(part)) continue;
        patch(rom, bus, was, now(symbols.get(label)!));
        // Every hook site runs with A, X and Y 16 bits (two-players.asm).
        notePiece({ kind: 'hook', at: bus, bytes: now(symbols.get(label)!), title: `To ${label}`, mx: 0, group: { title, why: goal },
            why: words.why, when: words.when, before: words.before, after: words.after, was: WAS[bus] });
    }
    return end;
}
