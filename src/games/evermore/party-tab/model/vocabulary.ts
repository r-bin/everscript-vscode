// Ownership: the words a party setup is made of: roles, bodies, acts, buttons, their actions and ring menus,
// with the names the page shows. Facts only, no setup and no rule: those are setup.ts, which hands these on.

/** The two roles the game's scripts know. They decide who loots, talks and sniffs, whatever the body looks like. */
export type Role = 'boy' | 'dog';
/** A body: the Boy, a Dog form by its request value (`dog:2`-`dog:12`), or a character record (`char:89`). */
export type FormId = string;

export const ACTS = [
    { id: 'podunk', name: 'Podunk', label: 'Prologue' },
    { id: 'prehistoria', name: 'Prehistoria', label: 'Act 1' },
    { id: 'antiqua', name: 'Antiqua', label: 'Act 2' },
    { id: 'gothica', name: 'Gothica', label: 'Act 3' },
    { id: 'omnitopia', name: 'Omnitopia', label: 'Act 4' },
] as const;

/** The Dog's form request values (`DOG_FORM_REQUEST`, knowledge wram/DOG_FORM_REQUEST.md). */
export const DOG_FORMS = [
    { form: 2, name: 'Wolf' },
    { form: 4, name: 'Wolf with stick' },
    { form: 6, name: 'Greyhound' },
    { form: 8, name: 'Poodle' },
    { form: 10, name: 'Podunk dog' },
    { form: 12, name: 'Toaster' },
] as const;

export const BOY_FORM: FormId = 'boy';
/** The form each act's rooms ask for, in `ACTS` order. */
export const VANILLA_DOG: readonly FormId[] = ['dog:10', 'dog:2', 'dog:6', 'dog:8', 'dog:12'];

/**
 * Bodies that stop the game as the Dog: Tar Skull and Salabog (black screen on entering a room;
 * every character record was played as the Act 1 Dog, v0.552.0).
 */
export const CRASHING_BODIES: readonly FormId[] = ['char:105', 'char:106'];
/** Bodies that are the Boy in other colors: Bad Boy's record has the animations of the Boy with a sword. */
export const BOY_RECOLORS: readonly FormId[] = ['char:58'];
/**
 * Character records that do not move as the Dog: every record walked east and west in Act 3 with player 2's
 * pad (2026-12-22). Measured, not read: slimes and mosquitoes also have one record for standing and walking, and they do move.
 */
const STANDING = [23, 24, 25, 26, 27, 28, 46, 47, 48, 49, 50, 54, 55, 71, 72, 73, 74, 79, 83, 87, 88, 107, 108, 109, 115, 118, 119, 120, 121, 122, 123, 124, 128, 129, 130, 133, 134, 135, 141];
export const cannotWalk = (id: FormId): boolean => STANDING.includes(Number(id.slice(5))) && id.startsWith('char:');

export const BUTTONS = ['b', 'a', 'y', 'x', 'l', 'r', 'select', 'start'] as const;
export type Button = typeof BUTTONS[number];

export const ACTIONS = {
    none: 'Nothing',
    attack: 'Attack, talk, check',
    run: 'Run',
    ownRing: 'Open own ring menu',
    otherRing: "Open partner's ring menu",
    sniff: 'Send the Dog sniffing',
    camera: 'Take control / the camera',
    ai: 'Hand to the AI and back',
    recast: 'Cast the last spell again',
} as const;
export type Action = keyof typeof ACTIONS;

export const RINGS = {
    weapons: 'Weapons',
    alchemy: 'Alchemy',
    items: 'Items',
    beads: 'Call Beads',
    armor: 'Equipment',
    options: 'Options',
} as const;
export type Ring = keyof typeof RINGS;
export const RING_IDS = Object.keys(RINGS) as Ring[];
/** What the Dog's ring leads to in vanilla: its options, and the collars behind Equipment. */
export const VANILLA_DOG_RINGS: readonly Ring[] = ['armor', 'options'];
