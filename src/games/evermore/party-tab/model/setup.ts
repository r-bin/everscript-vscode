// Ownership: what a party setup is: who is in it, the form each one wears per act, the buttons of
// each pad and the ring menus each one may open; its defaults, presets and the reader of a stored
// one. Pure (no ROM, no DOM): the host and the page both use it. Vanilla's facts and their evidence: ../README.md.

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
 * Character records that did not move as the Dog in the same run. Measured, not read: slimes and
 * mosquitoes also have one record for standing and walking, and they do move.
 */
const STANDING = [23, 24, 46, 47, 48, 49, 50, 54, 55, 79, 83, 87, 88, 107, 108, 109, 116, 117, 118, 119, 120, 121, 122, 123, 128, 135, 141];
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
    join: 'Join, swap, leave',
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

export interface Member {
    role: Role;
    /** One body per act, in `ACTS` order. */
    forms: FormId[];
    buttons: Record<Button, Action>;
    rings: Ring[];
}
/** What decides who loots and whose ring menu opens, with two players. */
export const RULES = {
    role: 'Boy or Dog',
    player: 'Player 1 or 2',
    everyone: 'Everyone',
} as const;
export type Rule = keyof typeof RULES;
/** What the partner's ring menu button does while both play. Alone with the AI it is always the game's own. */
export const PARTNER_BUTTONS = {
    handOver: 'Partner steers',
    steer: 'You steer',
    boyOnly: "Only the Boy's",
    nothing: 'Nothing',
} as const;
export type PartnerButton = keyof typeof PARTNER_BUTTONS;
export interface PartyRules { loot: Rule; rings: Rule; partner: PartnerButton }
/** As in the game: the Boy loots, each opens the menu of the character played, and X opens the partner's, which you steer. */
export const DEFAULT_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'steer' };

/** `members` always holds four; `players` of them have a pad, and the party shows at least two. */
export interface PartySetup {
    players: number; members: Member[]; rules: PartyRules;
    /** With two players: whoever leaves the screen walks back on their own, as the AI partner does. */
    leash: boolean;
    /** The Boy in another body walks at that body's speed (its walk script's steps), not his own. */
    bodySpeed: boolean;
    /** With `bodySpeed`: he runs as much faster than that walk as the Boy runs faster than his own. False (purist): running moves him at the body's walk. */
    bodyRuns: boolean;
}

export const MAX_PLAYERS = 4;
/** The tab is for two players; the model still builds one (the vanilla ROM) and more. */
export const TAB_PLAYERS = 2;
/** The party on screen: every player, and the AI partner when only one plays. */
export const partySize = (s: PartySetup): number => Math.max(2, s.players);
export const isHuman = (s: PartySetup, i: number): boolean => i < s.players;

export const formsFor = (role: Role): FormId[] => (role === 'boy' ? ACTS.map(() => BOY_FORM) : [...VANILLA_DOG]);
export const ringsFor = (role: Role): Ring[] => (role === 'boy' ? [...RING_IDS] : [...VANILLA_DOG_RINGS]);

/** Pad 1 as in vanilla (Configuration 1); the others the same, and Start to join. */
export function buttonsFor(pad: number): Record<Button, Action> {
    return {
        b: 'attack', a: 'run', y: 'ownRing', x: 'otherRing', l: 'sniff', r: 'sniff',
        select: 'camera', start: pad === 0 ? 'none' : 'join',
    };
}

const member = (role: Role, pad: number, forms = formsFor(role)): Member => ({ role, forms, buttons: buttonsFor(pad), rings: ringsFor(role) });
const bare = (players: number, second: Member = member('dog', 1)): PartySetup =>
    ({ players, members: [member('boy', 0), second, member('boy', 2), member('boy', 3)], rules: { ...DEFAULT_RULES }, leash: false, bodySpeed: true, bodyRuns: true });
/** The game as it is: one player, the AI plays the partner. Builds the vanilla ROM byte for byte. */
export const vanillaSetup = (): PartySetup => bare(1);

/**
 * The buttons of both pads and the partner's ring button, as one choice. *Vanilla*: the game's buttons,
 * X opens the partner's menu and you steer it, and Select hands your character to the AI, which follows
 * and walks back like the game's partner, instead of switching characters.
 */
export const CONTROLS = [
    { id: 'vanilla', name: 'Vanilla', tip: "The game's buttons. X opens the partner's menu, Select hands your character to the AI and takes it back", select: 'ai', x: 'otherRing', partner: 'steer' },
    { id: 'camera', name: 'Shared camera', tip: "Select takes the camera to your character; X hands the partner's menu to the partner", select: 'camera', x: 'otherRing', partner: 'handOver' },
    { id: 'own', name: 'Own menus', tip: "Nobody opens the other's menu; Select hands your character to the AI and takes it back", select: 'ai', x: 'none', partner: 'nothing' },
] as const satisfies readonly { id: string; name: string; tip: string; select: Action; x: Action; partner: PartnerButton }[];

/** `s` with the controls `id` on both pads; the bodies, rings and other rules stay. */
export function withControls(s: PartySetup, id: string): PartySetup {
    const c = CONTROLS.find((x) => x.id === id) ?? CONTROLS[0];
    const out = readSetup(s);
    out.members.forEach((m, i) => { m.buttons = { ...buttonsFor(i), select: c.select, x: c.x }; });
    out.rules.partner = c.partner;
    return out;
}
/** The controls a setup's two pads and partner button equal, or null. */
export function controlsOf(s: PartySetup): string | null {
    const key = (x: PartySetup) => JSON.stringify([x.members.slice(0, 2).map((m) => m.buttons), x.rules.partner]);
    return CONTROLS.find((c) => key(withControls(s, c.id)) === key(s))?.id ?? null;
}

/** Two players with the vanilla controls. */
const party = (second?: Member): PartySetup => withControls(bare(TAB_PLAYERS, second), 'vanilla');

/** Bodies of the creature preset, by character record: a different creature as the Dog in each act. */
const CREATURES: FormId[] = ['dog:10', 'char:89', 'char:98', 'char:62', 'char:85'];

/** Who is in the party and what they wear; the controls are their own choice (`CONTROLS`). */
export const PRESETS = [
    { id: 'coop', name: 'Boy and Dog', tip: 'The vanilla pair, one player each', make: () => party() },
    { id: 'boys', name: 'Two boys', tip: "A second boy in the Dog's place", make: () => party(member('boy', 1)) },
    { id: 'creatures', name: 'Creature Dog', tip: 'The Dog is another creature in every act', make: () => party(member('dog', 1, [...CREATURES])) },
] as const;

/** The preset a setup's party equals (roles, bodies, ring menus), or null once any of it was changed. */
export function presetOf(s: PartySetup): string | null {
    // `readSetup` gives both sides one key and ring order.
    const text = (x: PartySetup) => JSON.stringify(readSetup(x).members.map((m) => [m.role, m.forms, m.rings]));
    const own = text(s);
    return PRESETS.find((p) => text(p.make()) === own)?.id ?? null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {});
const isForm = (v: unknown): v is FormId => typeof v === 'string'
    && (v === BOY_FORM || DOG_FORMS.some((f) => v === 'dog:' + f.form) || /^char:\d{1,3}$/.test(v));

/** A setup from storage: anything missing or unknown becomes its default. */
export function readSetup(raw: unknown): PartySetup {
    const base = bare(1), r = obj(raw), list = Array.isArray(r.members) ? r.members : [];
    const n = Number(r.players), rules = obj(r.rules);
    const rule = (v: unknown): Rule => (Object.keys(RULES).includes(String(v)) ? v as Rule : 'role');
    // Nothing stored yet: two players with the vanilla controls.
    if (raw === null || raw === undefined) return party();
    return {
        players: Number.isInteger(n) && n >= 1 && n <= MAX_PLAYERS ? n : TAB_PLAYERS,
        rules: {
            loot: rule(rules.loot), rings: rule(rules.rings),
            partner: Object.keys(PARTNER_BUTTONS).includes(String(rules.partner)) ? rules.partner as PartnerButton : DEFAULT_RULES.partner,
        },
        leash: r.leash === true,
        bodySpeed: r.bodySpeed !== false,
        bodyRuns: r.bodyRuns !== false,
        members: base.members.map((d, i) => {
            const m = obj(list[i]), forms = Array.isArray(m.forms) ? m.forms : [], pads = obj(m.buttons);
            const role: Role = m.role === 'boy' || m.role === 'dog' ? m.role : d.role;
            const fallback = formsFor(role), buttons = buttonsFor(i);
            for (const b of BUTTONS) if (Object.keys(ACTIONS).includes(String(pads[b]))) buttons[b] = pads[b] as Action;
            return {
                role, buttons,
                forms: ACTS.map((_, a) => (isForm(forms[a]) ? forms[a] : fallback[a])),
                rings: Array.isArray(m.rings) ? RING_IDS.filter((x) => (m.rings as unknown[]).includes(x)) : ringsFor(role),
            };
        }),
    };
}
