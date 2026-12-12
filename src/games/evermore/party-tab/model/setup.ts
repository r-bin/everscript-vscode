// Ownership: what a party setup is: who is in it, the form each one wears (one for the Boy, one per
// act for the Dog), the buttons of each pad and the ring menus each one may open; its defaults,
// presets and the reader of a stored one. Pure (no ROM, no DOM): the host and the page both use it.
// Vanilla's facts and their evidence: ../README.md.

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
    /** One body per act, in `ACTS` order (a Boy role uses one body across every act). */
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
export const VANILLA_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'steer' };
/** Ours: as the game, but the partner's menu goes to the partner, so the Dog's player can call up the Boy's while he casts. */
export const RECOMMENDED_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'handOver' };

/**
 * How much of the game a setup may change:
 * *Vanilla*: the game's rules and minimal 2P code, while still letting the user swap the Dog or theme characters.
 * *Default*: convenience features on top of Vanilla (Select hands to AI, Partner steers X, direction+Start leaves).
 * *Custom*: experimental choices — rules, buttons, ring menus, roles, and other bodies for the Boy.
 */
export const RULE_SETS = {
    vanilla: { name: 'Vanilla', tip: "The game's rules and minimal two-player code (Select takes the camera, you steer X). Still allows Dog bodies and character colors" },
    default: { name: 'Default', tip: 'Vanilla plus convenience: Select hands to the AI, partner steers the menu X opens, direction + Start leaves' },
    custom: { name: 'Custom', tip: 'Experimental: custom loot/ring rules, button remapping, locked rings, swapped roles, and other bodies for the Boy' },
} as const;
export type RuleSet = keyof typeof RULE_SETS;
export const RULE_SET_IDS = Object.keys(RULE_SETS) as RuleSet[];

/** What a rule set lets the page change. */
export interface Allowed { rules: boolean; dogBody: boolean; colors: boolean; boyBody: boolean; roles: boolean; buttons: boolean; rings: boolean }
export function allowed(set: RuleSet): Allowed {
    const custom = set === 'custom';
    return { rules: custom, dogBody: true, colors: true, boyBody: custom, roles: custom, buttons: custom, rings: custom };
}

/** The Boy's colors 1-11 (BGR555), written over each of his palettes; 12-14 are the weapon's and stay. */
export const BOY_COLOR_COUNT = 11;
/** The Dog's colors 1-15 (BGR555), written over an act's Dog palette in bank $90. */
export const DOG_COLOR_COUNT = 15;

/** Two-player party setup (`members` always holds 2: P1 and P2). */
export interface PartySetup {
    ruleSet: RuleSet;
    players: number;
    members: [Member, Member];
    rules: PartyRules;
    /** With two players: whoever leaves the screen walks back on their own, as the AI partner does. */
    leash: boolean;
    /** The Boy in another body walks at that body's speed (its walk script's steps), not his own. */
    bodySpeed: boolean;
    /** With `bodySpeed`: he runs as much faster than that walk as the Boy runs faster than his own. False (purist): running moves him at the body's walk. */
    bodyRuns: boolean;
    /** The Boy's colors 1-11 in every act (`BOY_COLOR_COUNT`), or null for his own. */
    boyColors: number[] | null;
    /** The Dog's colors 1-15 per act (`DOG_COLOR_COUNT`, in `ACTS` order), or null for the form's own. */
    dogColors: (number[] | null)[];
    /** With two players: player 2's join button, pressed while walking, leaves, and the Dog walks on. */
    walkOn: boolean;
}

export const MAX_PLAYERS = 2;
export const TAB_PLAYERS = 2;
export const partySize = (s: PartySetup): number => Math.min(MAX_PLAYERS, Math.max(2, s.players));
export const isHuman = (s: PartySetup, i: number): boolean => i < s.players;

export const formsFor = (role: Role): FormId[] => (role === 'boy' ? ACTS.map(() => BOY_FORM) : [...VANILLA_DOG]);
export const ringsFor = (role: Role): Ring[] => (role === 'boy' ? [...RING_IDS] : [...VANILLA_DOG_RINGS]);

/** Sets a member's body: the Boy wears one body across all acts; the Dog can wear a different one per act. */
export function setMemberForm(m: Member, act: number, form: FormId): void {
    if (m.role === 'boy') m.forms = ACTS.map(() => form);
    else m.forms[act] = form;
}

/** Pad 1 as in vanilla (Configuration 1); Pad 2 the same, and Start to join. */
export function buttonsFor(pad: number): Record<Button, Action> {
    return {
        b: 'attack', a: 'run', y: 'ownRing', x: 'otherRing', l: 'sniff', r: 'sniff',
        select: 'camera', start: pad === 0 ? 'none' : 'join',
    };
}
/** What Select does in each rule set but Custom, where it is the pad's own choice. */
const SELECT: Record<Exclude<RuleSet, 'custom'>, Action> = { vanilla: 'camera', default: 'ai' };

const member = (role: Role, pad: number, forms = formsFor(role)): Member => ({ role, forms, buttons: buttonsFor(pad), rings: ringsFor(role) });
const emptyDogColors = (): (number[] | null)[] => ACTS.map(() => null);

const bare = (players: number, second: Member = member('dog', 1)): PartySetup => ({
    ruleSet: 'vanilla',
    players,
    members: [member('boy', 0), second],
    rules: { ...VANILLA_RULES },
    leash: false,
    bodySpeed: true,
    bodyRuns: true,
    boyColors: null,
    dogColors: emptyDogColors(),
    walkOn: false,
});
/** The game as it is: one player, the AI plays the partner. Builds the vanilla ROM byte for byte. */
export const vanillaSetup = (): PartySetup => bare(1);

const copy = (s: PartySetup): PartySetup => JSON.parse(JSON.stringify(s)) as PartySetup;

/**
 * `s` under the rule set `set`: what the set does not let change goes back to what the set says.
 * Vanilla & Default keep the Dog's bodies and character colors while locking experimental rules, roles,
 * Boy bodies, buttons, and ring locks; Custom keeps everything.
 */
export function withRuleSet(s: PartySetup, set: RuleSet): PartySetup {
    const out = copy(s);
    out.ruleSet = set;
    if (set === 'custom') return out;
    out.rules = { ...(set === 'vanilla' ? VANILLA_RULES : RECOMMENDED_RULES) };
    out.leash = false;
    out.walkOn = set === 'default';
    out.bodySpeed = true;
    out.bodyRuns = true;
    const p2Forms = out.members[1].role === 'dog' ? out.members[1].forms : formsFor('dog');
    out.members = [
        { role: 'boy', forms: formsFor('boy'), buttons: { ...buttonsFor(0), select: SELECT[set] }, rings: ringsFor('boy') },
        { role: 'dog', forms: p2Forms, buttons: { ...buttonsFor(1), select: SELECT[set] }, rings: ringsFor('dog') },
    ];
    return out;
}

/** `s` with Select doing `action` on both pads (a rule of Custom). */
export function withSelect(s: PartySetup, action: Action): PartySetup {
    const out = copy(s);
    out.members.forEach((m) => { m.buttons.select = action; });
    return out;
}

/** Two players under a rule set. */
const party = (set: RuleSet, second?: Member): PartySetup => withRuleSet(bare(TAB_PLAYERS, second), set);

/** Bodies of the creature preset, by character record: a different creature as the Dog in each act. */
const CREATURES: FormId[] = ['dog:10', 'char:89', 'char:98', 'char:62', 'char:85'];

/** Who is in the party and what they wear, and the rule sets that allow it. */
export const PRESETS = [
    { id: 'coop', name: 'Boy and Dog', tip: 'The vanilla pair, one player each', sets: RULE_SET_IDS, make: () => party('default') },
    { id: 'creatures', name: 'Creature Dog', tip: 'The Dog is another creature in every act', sets: RULE_SET_IDS, make: () => party('default', member('dog', 1, [...CREATURES])) },
    { id: 'boys', name: 'Two boys', tip: "A second boy in the Dog's place", sets: ['custom'] as RuleSet[], make: () => party('custom', member('boy', 1)) },
] as const;

/** The preset a setup's party equals (roles, bodies, ring menus), or null once any of it was changed. */
export function presetOf(s: PartySetup): string | null {
    const text = (x: PartySetup) => JSON.stringify(readSetup(x).members.map((m) => [m.role, m.forms, m.rings]));
    const own = text(s);
    return PRESETS.find((p) => text(p.make()) === own)?.id ?? null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {});
const isForm = (v: unknown): v is FormId => typeof v === 'string'
    && (v === BOY_FORM || DOG_FORMS.some((f) => v === 'dog:' + f.form) || /^char:\d{1,3}$/.test(v));
const isColor = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0x7fff;

/** A setup from storage: anything missing or unknown becomes its default, and the rule set's locks hold. */
export function readSetup(raw: unknown): PartySetup {
    const base = bare(1), r = obj(raw), list = Array.isArray(r.members) ? r.members : [];
    const n = Number(r.players), rules = obj(r.rules);
    const rule = (v: unknown): Rule => (Object.keys(RULES).includes(String(v)) ? v as Rule : 'role');
    if (raw === null || raw === undefined) return party('default');
    const set: RuleSet = RULE_SET_IDS.includes(r.ruleSet as RuleSet) ? r.ruleSet as RuleSet : 'custom';
    const colors = Array.isArray(r.boyColors) && r.boyColors.length === BOY_COLOR_COUNT && r.boyColors.every(isColor) ? [...r.boyColors as number[]] : null;
    const rawDogColors = Array.isArray(r.dogColors) ? r.dogColors : [];
    const dogColors = ACTS.map((_, a) => {
        const entry = rawDogColors[a];
        return Array.isArray(entry) && entry.length === DOG_COLOR_COUNT && entry.every(isColor) ? [...entry as number[]] : null;
    });
    const readMember = (d: Member, i: number): Member => {
        const m = obj(list[i]), forms = Array.isArray(m.forms) ? m.forms : [], pads = obj(m.buttons);
        const role: Role = m.role === 'boy' || m.role === 'dog' ? m.role : d.role;
        const fallback = formsFor(role), buttons = buttonsFor(i);
        for (const b of BUTTONS) if (Object.keys(ACTIONS).includes(String(pads[b]))) buttons[b] = pads[b] as Action;
        let resolved = ACTS.map((_, a) => (isForm(forms[a]) ? forms[a] : fallback[a]));
        if (role === 'boy') {
            const single = resolved.find((f) => f !== BOY_FORM) ?? BOY_FORM;
            resolved = ACTS.map(() => single);
        }
        return {
            role,
            buttons,
            forms: resolved,
            rings: Array.isArray(m.rings) ? RING_IDS.filter((x) => (m.rings as unknown[]).includes(x)) : ringsFor(role),
        };
    };
    return withRuleSet({
        ruleSet: set,
        players: Number.isInteger(n) && n >= 1 && n <= MAX_PLAYERS ? n : TAB_PLAYERS,
        rules: {
            loot: rule(rules.loot), rings: rule(rules.rings),
            partner: Object.keys(PARTNER_BUTTONS).includes(String(rules.partner)) ? rules.partner as PartnerButton : VANILLA_RULES.partner,
        },
        leash: r.leash === true,
        walkOn: r.walkOn !== false,
        bodySpeed: r.bodySpeed !== false,
        bodyRuns: r.bodyRuns !== false,
        boyColors: colors,
        dogColors,
        members: [readMember(base.members[0], 0), readMember(base.members[1], 1)],
    }, set);
}
