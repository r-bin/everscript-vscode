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
/** Where the camera stays while both players play. */
export const CAMERA_MODES = { boy: 'Boy', auto: 'Auto' } as const;
export type CameraMode = keyof typeof CAMERA_MODES;
export interface PartyRules { loot: Rule; rings: Rule; partner: PartnerButton }
/** As in the game: the Boy loots, each opens the menu of the character played, and X opens the partner's, which the partner steers (the game has no partner to hand it to; alone with the AI it is the game's own). */
export const VANILLA_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'handOver' };
/** Ours: as the game, but the partner's menu goes to the partner, so the Dog's player can call up the Boy's while he casts. */
export const RECOMMENDED_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'handOver' };

/**
 * Rule sets act as one-click presets and reflect whether the current setup matches them;
 * every setting stays editable at all times.
 */
export const RULE_SETS = {
    vanilla: { name: 'Vanilla', tip: "Reset to minimal two-player rules (game bodies and buttons; player 1 the Boy, player 2 the Dog from the start; Select hands your character to the AI and back, Start does nothing; the partner steers the menu X opens)" },
    default: { name: 'Default', tip: 'Reset to recommended convenience rules (as Vanilla today)' },
    custom: { name: 'Custom', tip: 'Your own setup: pick it to keep every choice as it is; changing anything under Vanilla or Default lands here too' },
} as const;
export type RuleSet = keyof typeof RULE_SETS;
export const RULE_SET_IDS = Object.keys(RULE_SETS) as RuleSet[];

/** The Boy's colors 1-11 (BGR555), written over each of his palettes; 12-14 are the weapon's and stay. */
export const BOY_COLOR_COUNT = 11;
/** The Dog's colors 1-15 (BGR555), written over an act's Dog palette in bank $90 (and custom Boy bodies). */
export const DOG_COLOR_COUNT = 15;

/** Two-player party setup (`members` always holds 2: P1 and P2). */
/** A saved setup older than this may have Select on "take the camera", so player 1 had no AI button: readSetup gives
 *  that Select the AI toggle. The join button and walking on, removed (v0.576, v0.577), are dropped as unknown. */
export const SETUP_VERSION = 3;
export interface PartySetup {
    /** SETUP_VERSION when saved. */
    version: number;
    ruleSet: RuleSet;
    /** Custom was picked by hand: it stays even while the setup equals Vanilla or Default. */
    customPicked: boolean;
    players: number;
    members: [Member, Member];
    rules: PartyRules;
    /** With two players: whoever leaves the screen walks back on their own, as the AI partner does. */
    leash: boolean;
    /** With two players: player 1's Select between opening a container and its loot question makes the other character the looter, as the game's own Select (on by default, for the game's glitches); off, whoever opened it loots. */
    lootHandOver: boolean;
    /** With two players: `boy` (the game's) puts the camera back on player 1's character whenever both play; `auto` leaves it where a scene, a load or a hand-over put it. */
    camera: CameraMode;
    /** The Boy in another body walks at that body's speed (its walk script's steps), not his own. */
    bodySpeed: boolean;
    /** With `bodySpeed`: he runs as much faster than that walk as the Boy runs faster than his own. False (purist): running moves him at the body's walk. */
    bodyRuns: boolean;
    /** P1's custom colors (11 for Boy's body, 15 for a custom body), or null for own. */
    boyColors: number[] | null;
    /** P2's colors 1-15 per act (`DOG_COLOR_COUNT`, in `ACTS` order), or null for the form's own. */
    dogColors: (number[] | null)[];
    /** A Boy wears one body in every act (on by default); off, each act has its own, as the Dog's. */
    boyOneBody: boolean;
    /** With two boys: what each boy has his own of (`OWN`); none: they share it, as the game's one Boy has it. */
    own: Own[];
}

/** What two boys may each have their own of (docs/2p/two-boys.md, "Split per boy"), in the order they were built. */
export const OWN = ['ring', 'ingredients', 'consumables', 'weapon'] as const;
export type Own = typeof OWN[number];

export const MAX_PLAYERS = 2;
export const TAB_PLAYERS = 2;
export const partySize = (s: PartySetup): number => Math.min(MAX_PLAYERS, Math.max(2, s.players));
export const isHuman = (s: PartySetup, i: number): boolean => i < s.players;

export const formsFor = (role: Role): FormId[] => (role === 'boy' ? ACTS.map(() => BOY_FORM) : [...VANILLA_DOG]);
export const ringsFor = (role: Role): Ring[] => (role === 'boy' ? [...RING_IDS] : [...VANILLA_DOG_RINGS]);

/** Does member `m` wear one body in every act? A Boy does under the rule `boyOneBody`; a Dog never. */
export const oneBody = (s: PartySetup, m: Member): boolean => m.role === 'boy' && s.boyOneBody;

/** Sets a member's body in `act`: in every act when it wears one body (`oneBody`). */
export function setMemberForm(s: PartySetup, m: Member, act: number, form: FormId): void {
    if (oneBody(s, m)) m.forms = ACTS.map(() => form);
    else m.forms[act] = form;
}

/** `s` with the rule `boyOneBody` set; turned on, each Boy keeps the body of `act` in every act. */
export function withBoyOneBody(s: PartySetup, on: boolean, act: number): PartySetup {
    const out = copy(s);
    out.boyOneBody = on;
    if (on) for (const m of out.members) if (m.role === 'boy') m.forms = ACTS.map(() => m.forms[act]);
    out.ruleSet = settledRuleSet(out);
    return out;
}

/** Both pads as in vanilla (Configuration 1). Start does nothing on the field; player 2 plays the Dog from the start and Select hands it to the AI and back (`SELECT`);
 *  any other button for it is only ever a choice of the user's (an `ai` action on pad 2). */
export function buttonsFor(_pad: number): Record<Button, Action> {
    return {
        b: 'attack', a: 'run', y: 'ownRing', x: 'otherRing', l: 'sniff', r: 'sniff',
        select: 'camera', start: 'none',
    };
}
/** What Select does in both rule sets: hands the own character to the AI and back, so the AI's leash takes over a
 *  character as in the game. Nobody switches characters. */
const SELECT: Record<Exclude<RuleSet, 'custom'>, Action> = { vanilla: 'ai', default: 'ai' };

const member = (role: Role, pad: number, forms = formsFor(role)): Member => ({ role, forms, buttons: buttonsFor(pad), rings: ringsFor(role) });
const emptyDogColors = (): (number[] | null)[] => ACTS.map(() => null);

const bare = (players: number, second: Member = member('dog', 1)): PartySetup => ({
    version: SETUP_VERSION,
    ruleSet: 'vanilla',
    customPicked: false,
    players,
    members: [{ ...member('boy', 0), buttons: { ...buttonsFor(0), select: SELECT.vanilla } }, second.role === 'dog' && second.buttons.select === 'camera' ? { ...second, buttons: { ...second.buttons, select: SELECT.vanilla } } : second],
    rules: { ...VANILLA_RULES },
    leash: false,
    lootHandOver: true,
    camera: 'boy',
    bodySpeed: true,
    bodyRuns: true,
    boyColors: null,
    dogColors: emptyDogColors(),
    boyOneBody: true,
    own: [],

});

/** The game as it is: one player, the AI plays the partner. Builds the vanilla ROM byte for byte. */
export const vanillaSetup = (): PartySetup => {
    const s = bare(1);
    s.members[0].buttons.select = 'camera';
    s.members[1].buttons.select = 'camera';
    return s;
};

const copy = (s: PartySetup): PartySetup => JSON.parse(JSON.stringify(s)) as PartySetup;

const resetForSet = (set: Exclude<RuleSet, 'custom'>, players: number): PartySetup => ({
    version: SETUP_VERSION,
    ruleSet: set,
    customPicked: false,
    players,
    members: [
        { role: 'boy', forms: formsFor('boy'), buttons: { ...buttonsFor(0), select: SELECT[set] }, rings: ringsFor('boy') },
        { role: 'dog', forms: formsFor('dog'), buttons: { ...buttonsFor(1), select: SELECT[set] }, rings: ringsFor('dog') },
    ],
    rules: { ...(set === 'vanilla' ? VANILLA_RULES : RECOMMENDED_RULES) },
    leash: false,
    lootHandOver: true,
    camera: 'boy',
    boyOneBody: true,
    bodySpeed: true,
    bodyRuns: true,
    boyColors: null,
    dogColors: emptyDogColors(),
    own: [],

});

const signature = (s: PartySetup): string => JSON.stringify({
    members: s.members.map((m) => ({
        role: m.role,
        forms: m.forms,
        buttons: BUTTONS.map((b) => m.buttons[b]),
        rings: m.rings,
    })),
    rules: {
        loot: s.rules.loot,
        rings: s.rules.rings,
        partner: s.rules.partner,
    },
    leash: s.leash,
    lootHandOver: s.lootHandOver,
    camera: s.camera,
    boyOneBody: s.boyOneBody,
    bodySpeed: s.bodySpeed,
    bodyRuns: s.bodyRuns,
    boyColors: s.boyColors,
    dogColors: s.dogColors,
    own: s.own,
});

const VANILLA_SIG = signature(resetForSet('vanilla', TAB_PLAYERS));
const DEFAULT_SIG = signature(resetForSet('default', TAB_PLAYERS));

/** Which rule set `s` matches (`vanilla`, `default`, or `custom` if anything was modified). */
export function ruleSetOf(s: PartySetup): RuleSet {
    const sig = signature(s);
    if (sig === VANILLA_SIG) return 'vanilla';
    if (sig === DEFAULT_SIG) return 'default';
    return 'custom';
}

/**
 * The rule set after an edit: Custom picked by hand stays until Vanilla or Default is picked; otherwise the
 * setup says it (`ruleSetOf`): an edit lands on Custom, and one that undoes it back on Vanilla or Default.
 */
export const settledRuleSet = (s: PartySetup): RuleSet => (s.customPicked ? 'custom' : ruleSetOf(s));

/**
 * Applies `set` as a reset preset (`vanilla` / `default`) or marks `s` as `custom` without discarding edits.
 */
export function withRuleSet(s: PartySetup, set: RuleSet): PartySetup {
    if (set === 'custom') return { ...copy(s), ruleSet: 'custom', customPicked: true };
    return resetForSet(set, s.players);
}

/** `s` with Select doing `action` on both pads. */
export function withSelect(s: PartySetup, action: Action): PartySetup {
    const out = copy(s);
    out.members.forEach((m) => { m.buttons.select = action; });
    out.ruleSet = settledRuleSet(out);
    return out;
}

/** Two players under a rule set. */
const party = (set: Exclude<RuleSet, 'custom'>, second?: Member): PartySetup => {
    const base = resetForSet(set, TAB_PLAYERS);
    if (!second) return base;
    base.members[1] = second;
    base.ruleSet = ruleSetOf(base);
    return base;
};

/** Bodies of the creature preset, by character record: a different creature as the Dog in each act. */
const CREATURES: FormId[] = ['dog:10', 'char:89', 'char:98', 'char:62', 'char:85'];

/** Who is in the party and what they wear. */
export const PRESETS = [
    { id: 'coop', name: 'Boy and Dog', tip: 'The vanilla pair, one player each', sets: RULE_SET_IDS, make: () => party('default') },
    { id: 'creatures', name: 'Creature Dog', tip: 'The Dog is another creature in every act', sets: RULE_SET_IDS, make: () => party('default', { ...member('dog', 1, [...CREATURES]), buttons: { ...buttonsFor(1), select: SELECT.default } }) },
    { id: 'boys', name: 'Two boys', tip: "A second boy in the Dog's place", sets: RULE_SET_IDS, make: () => party('default', { ...member('boy', 1), buttons: { ...buttonsFor(1), select: SELECT.default } }) },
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

/** A setup from storage: anything missing or unknown becomes its default, without stripping edits. */
export function readSetup(raw: unknown): PartySetup {
    const base = bare(1), r = obj(raw), list = Array.isArray(r.members) ? r.members : [];
    const n = Number(r.players), rules = obj(r.rules);
    const rule = (v: unknown): Rule => (Object.keys(RULES).includes(String(v)) ? v as Rule : 'role');
    if (raw === null || raw === undefined) return party('default');
    const colors = Array.isArray(r.boyColors)
        && (r.boyColors.length === BOY_COLOR_COUNT || r.boyColors.length === DOG_COLOR_COUNT)
        && r.boyColors.every(isColor)
        ? [...r.boyColors as number[]]
        : null;
    const rawDogColors = Array.isArray(r.dogColors) ? r.dogColors : [];
    const dogColors = ACTS.map((_, a) => {
        const entry = rawDogColors[a];
        return Array.isArray(entry) && entry.length === DOG_COLOR_COUNT && entry.every(isColor) ? [...entry as number[]] : null;
    });
    const boyOneBody = r.boyOneBody !== false;
    const legacy = (Number(r.version) || 1) < SETUP_VERSION;
    const readMember = (d: Member, i: number): Member => {
        const m = obj(list[i]), forms = Array.isArray(m.forms) ? m.forms : [], pads = obj(m.buttons);
        const role: Role = m.role === 'boy' || m.role === 'dog' ? m.role : d.role;
        const fallback = formsFor(role), buttons = buttonsFor(i);
        for (const b of BUTTONS) if (Object.keys(ACTIONS).includes(String(pads[b]))) buttons[b] = pads[b] as Action;
        if (legacy && buttons.select === 'camera') buttons.select = 'ai';
        let resolved = ACTS.map((_, a) => (isForm(forms[a]) ? forms[a] : fallback[a]));
        if (role === 'boy' && boyOneBody) {
            const single = resolved.find((f) => f !== BOY_FORM) ?? BOY_FORM;
            resolved = ACTS.map(() => single);
        }
        return {
            role,
            forms: resolved,
            buttons,
            rings: Array.isArray(m.rings) ? RING_IDS.filter((x) => (m.rings as unknown[]).includes(x)) : ringsFor(role),
        };
    };
    const out: PartySetup = {
        version: SETUP_VERSION,
        ruleSet: 'custom',
        customPicked: r.customPicked === true,
        players: Number.isInteger(n) && n >= 1 && n <= MAX_PLAYERS ? n : TAB_PLAYERS,
        rules: {
            loot: rule(rules.loot), rings: rule(rules.rings),
            partner: Object.keys(PARTNER_BUTTONS).includes(String(rules.partner)) ? rules.partner as PartnerButton : VANILLA_RULES.partner,
        },
        leash: r.leash === true,
        lootHandOver: r.lootHandOver !== false,
        camera: r.camera === 'auto' ? 'auto' : 'boy',
        boyOneBody,
        bodySpeed: r.bodySpeed !== false,
        bodyRuns: r.bodyRuns !== false,
        boyColors: colors,
        dogColors,
        own: OWN.filter((o) => Array.isArray(r.own) && (r.own as unknown[]).includes(o)),
        members: [readMember(base.members[0], 0), readMember(base.members[1], 1)],
    };
    out.ruleSet = settledRuleSet(out);
    return out;
}
