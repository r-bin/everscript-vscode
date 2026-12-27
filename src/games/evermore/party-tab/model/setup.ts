// Ownership: what a party setup is: who is in it, the form each one wears (one for the Boy, one per
// act for the Dog), the buttons of each pad and the ring menus each one may open; its defaults,
// presets and the reader of a stored one. Pure (no ROM, no DOM): the host and the page both use it.
// Vanilla's facts and their evidence: ../README.md.

import { ACTIONS, ACTS, BOY_FORM, BUTTONS, DOG_FORMS, RING_IDS, VANILLA_DOG, VANILLA_DOG_RINGS } from './vocabulary';
import type { Action, Button, FormId, Ring, Role } from './vocabulary';

export * from './vocabulary';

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
export const CAMERA_MODES = { boy: 'Boy', both: 'Between both', auto: 'Auto' } as const;
export type CameraMode = keyof typeof CAMERA_MODES;
export interface PartyRules { loot: Rule; rings: Rule; partner: PartnerButton }
/** As in the game: the Boy loots, each opens the menu of the character played, and X opens the partner's, which the partner steers (the game has no partner to hand it to; alone with the AI it is the game's own). */
export const VANILLA_RULES: Readonly<PartyRules> = { loot: 'role', rings: 'role', partner: 'handOver' };

/**
 * Rule sets act as one-click presets and reflect whether the current setup matches them; every setting stays editable at all
 * times. Vanilla is the game for two: it always gives Boy and Dog. Default is the way we recommend to play: Vanilla's rules plus
 * comfort (the camera between both, and Start to take it); it says nothing about who plays, so any party can be Default (`withRuleSet`).
 */
export const RULE_SETS = {
    vanilla: { name: 'Vanilla', line: "The game's own rules, with the Boy and the Dog." },
    default: { name: 'Default', line: 'How we recommend to play: the game, with a camera that stays between you. Start gives it to you.' },
    custom: { name: 'Custom', line: 'Your own setup.' },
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
const SELECT_IS_AI = 3;
/** Older ones have the Default without its camera, the same as Vanilla: readSetup gives a setup based on it the new one's. */
const DEFAULT_HAS_CAMERA = 4;
/** Older ones have the Default without Start on the camera: the same. */
const DEFAULT_HAS_START = 5;
export const SETUP_VERSION = DEFAULT_HAS_START;
export interface PartySetup {
    /** SETUP_VERSION when saved. */
    version: number;
    ruleSet: RuleSet;
    /** The rule set picked last, which Custom is measured against. */
    basedOn: Exclude<RuleSet, 'custom'>;
    /** Custom was picked by hand: it stays even while the setup equals Vanilla or Default. */
    customPicked: boolean;
    players: number;
    members: [Member, Member];
    rules: PartyRules;
    /** With two players: whoever leaves the screen walks back on their own, as the AI partner does. */
    leash: boolean;
    /** With two players: player 1's Select between opening a container and its loot question makes the other character the looter, as the game's own Select (on by default, for the game's glitches); off, whoever opened it loots. */
    lootHandOver: boolean;
    /** With two players: `boy` (the game's) puts the camera back on player 1's character whenever both play; `both` as well, but keeps the two in view, in the middle when they walk apart; `auto` leaves it where a scene, a load or a hand-over put it. */
    camera: CameraMode;
    /** The Boy in another body walks at that body's speed (its walk script's steps), not his own. */
    bodySpeed: boolean;
    /** With `bodySpeed`: he runs as much faster than that walk as the Boy runs faster than his own. False (purist): running moves him at the body's walk. */
    bodyRuns: boolean;
    /** P1's custom colors (11 for Boy's body, 15 for a custom body), or null for own. */
    boyColors: number[] | null;
    /** P2's colors per act (in `ACTS` order; 15 for a Dog or creature, 11 for a second Boy, whose weapon keeps its own), or null for the form's own. */
    dogColors: (number[] | null)[];
    /** A Boy wears one body in every act (on by default); off, each act has its own, as the Dog's. */
    boyOneBody: boolean;
    /** With two boys: what each boy has his own of (`OWN`); none: they share it, as the game's one Boy has it. */
    own: Own[];
    /** With two boys and their own money (`own`): who gets a kill's: the boy who made it, or both the full amount. */
    killMoney: KillMoney;
    /** With two boys: what the second one's death does: the game is over, as with the first, or he gets up without HP as the Dog. */
    secondDown: SecondDown;
}
export type SecondDown = 'gameOver' | 'dog';
export type KillMoney = 'killer' | 'both';

/** What two boys may each have their own of (docs/2p/two-boys.md, "Split per boy"), in the order the tab shows them. */
export const OWN = ['ring', 'formulaLevels', 'ingredients', 'consumables', 'weapon', 'levels', 'armour', 'money'] as const;
export type Own = typeof OWN[number];
/** Each entry's switch in the tab: its name and what the players get with it on and off. An entry added to `OWN` needs one. */
export const OWN_TEXT: Readonly<Record<Own, { name: string; on: string; off: string }>> = {
    ring: {
        name: 'Alchemy ring',
        on: 'Each boy picks his own formulas at the alchemist. A formula sits on one ring only.',
        off: 'Both boys cast from the same ring.',
    },
    formulaLevels: {
        name: 'Alchemy levels',
        on: 'Each boy levels up the formulas he casts himself. A formula one boy learns, both know.',
        off: 'What one boy levels up, both have.',
    },
    ingredients: {
        name: 'Ingredients',
        on: 'Each boy keeps what he finds and buys, and casts from his own.',
        off: 'One bag for both: either boy can use it up.',
    },
    consumables: {
        name: 'Items',
        on: 'Each boy has his own petals, nectar, honey and call beads.',
        off: 'Both boys use the same petals, nectar, honey and call beads.',
    },
    weapon: {
        name: 'Weapon in hand',
        on: 'Never the same one, but for the Bone Crusher.',
        off: 'Both boys always hold the same weapon.',
    },
    levels: {
        name: 'Weapon levels',
        on: 'Each boy levels up the weapons he kills with, and charges by his own levels.',
        off: 'Player 2\'s boy has one level for every weapon, as the Dog has.',
    },
    armour: {
        name: 'Armour worn',
        on: 'Each boy wears his own armour, helmet and arm guard. One piece fits one boy: buy a second for the other.',
        off: 'Player 1\'s boy wears the armour, player 2\'s the Dog\'s collar.',
    },
    money: {
        name: 'Money',
        on: 'Each boy has his own purse, for what he finds, sells and buys.',
        off: 'Both boys pay from one purse.',
    },
};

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

/** Both pads as in vanilla (Configuration 1). Start does nothing on the field (`START`: with Default it takes the camera); player 2 plays the Dog from the start and Select hands it to the AI and back (`SELECT`);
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
/** What Start does: in the game nothing; Default gives the own character the camera with it. */
const START: Record<Exclude<RuleSet, 'custom'>, Action> = { vanilla: 'none', default: 'camera' };
/** Player `pad`'s buttons under a rule set. */
const padUnder = (set: Exclude<RuleSet, 'custom'>, pad: number): Record<Button, Action> => ({ ...buttonsFor(pad), select: SELECT[set], start: START[set] });

const member = (role: Role, pad: number, forms = formsFor(role)): Member => ({ role, forms, buttons: buttonsFor(pad), rings: ringsFor(role) });
const emptyDogColors = (): (number[] | null)[] => ACTS.map(() => null);

const bare = (players: number, second: Member = member('dog', 1)): PartySetup => ({
    version: SETUP_VERSION,
    ruleSet: 'vanilla',
    basedOn: 'vanilla',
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
    killMoney: 'killer',
    secondDown: 'gameOver',
});

/** The game as it is: one player, the AI plays the partner. Builds the vanilla ROM byte for byte. */
export const vanillaSetup = (): PartySetup => {
    const s = bare(1);
    s.members[0].buttons.select = 'camera';
    s.members[1].buttons.select = 'camera';
    return s;
};

const copy = (s: PartySetup): PartySetup => JSON.parse(JSON.stringify(s)) as PartySetup;

/** A rule set with Boy and Dog. */
const resetForSet = (set: Exclude<RuleSet, 'custom'>, players: number): PartySetup => ({
    version: SETUP_VERSION,
    ruleSet: set,
    basedOn: set,
    customPicked: false,
    players,
    members: [
        { role: 'boy', forms: formsFor('boy'), buttons: padUnder(set, 0), rings: ringsFor('boy') },
        { role: 'dog', forms: formsFor('dog'), buttons: padUnder(set, 1), rings: ringsFor('dog') },
    ],
    rules: { ...VANILLA_RULES },
    leash: false,
    lootHandOver: true,
    camera: set === 'default' ? 'both' : 'boy',
    boyOneBody: true,
    bodySpeed: true,
    bodyRuns: true,
    boyColors: null,
    dogColors: emptyDogColors(),
    own: [],
    killMoney: 'killer',
    secondDown: 'gameOver',
});

/** Two boys with their own money: only then does `killMoney` mean anything. */
export const splitsMoney = (s: PartySetup): boolean => s.members.every((m) => m.role === 'boy') && s.own.includes('money');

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
    // With a Dog these mean nothing.
    own: s.members.every((m) => m.role === 'boy') ? s.own : [],
    killMoney: splitsMoney(s) ? s.killMoney : 'killer',
    secondDown: s.members.every((m) => m.role === 'boy') ? s.secondDown : 'gameOver',
});

/** Which rule set `s` matches, the one picking it would leave as it is, or `custom`. */
export function ruleSetOf(s: PartySetup): RuleSet {
    const sig = signature(s);
    return (['vanilla', 'default'] as const).find((set) => signature(withRuleSet(s, set)) === sig) ?? 'custom';
}

/**
 * The rule set after an edit: Custom picked by hand stays until Vanilla or Default is picked; otherwise the
 * setup says it (`ruleSetOf`): an edit lands on Custom, and one that undoes it back on Vanilla or Default.
 */
export const settledRuleSet = (s: PartySetup): RuleSet => (s.customPicked ? 'custom' : ruleSetOf(s));

/**
 * Applies `set` as a reset preset or marks `s` as `custom` without discarding edits. Vanilla resets everything, who plays
 * too. Default resets the rules and keeps who plays: roles, bodies, colors, what each of two boys has of his own
 * who gets a kill's money and what the second one's death does.
 */
export function withRuleSet(s: PartySetup, set: RuleSet): PartySetup {
    if (set === 'custom') return { ...copy(s), ruleSet: 'custom', customPicked: true };
    const reset = resetForSet(set, s.players);
    if (set === 'vanilla') return reset;
    const { members, boyColors, dogColors, boyOneBody, own, killMoney, secondDown } = copy(s);
    members.forEach((m, i) => { m.buttons = reset.members[i].buttons; m.rings = ringsFor(m.role); });
    return { ...reset, members, boyColors, dogColors, boyOneBody, own, killMoney, secondDown };
}

/** `s` with `button` doing `action` on both pads. */
export function withButton(s: PartySetup, button: Button, action: Action): PartySetup {
    const out = copy(s);
    out.members.forEach((m) => { m.buttons[button] = action; });
    out.ruleSet = settledRuleSet(out);
    return out;
}

/** `s` with `button` doing nothing on the pads where it does `action`. */
export function withoutAction(s: PartySetup, button: Button, action: Action): PartySetup {
    const out = copy(s);
    for (const m of out.members) if (m.buttons[button] === action) m.buttons[button] = 'none';
    return out;
}

/** Two players under a rule set. */
const party = (set: Exclude<RuleSet, 'custom'>, second?: Member): PartySetup => {
    const base = resetForSet(set, TAB_PLAYERS);
    if (!second) return base;
    base.members[1] = second;
    return { ...base, ruleSet: ruleSetOf(base) };
};

/** Two boys share no progress (owner, 2026-12-22): the preset gives the second one everything `OWN` can. */
const ownAll = (s: PartySetup): PartySetup => ({ ...s, own: [...OWN] });

/** Bodies of the creature preset, by character record: a different creature as the Dog in each act. */
const CREATURES: FormId[] = ['dog:10', 'char:89', 'char:98', 'char:62', 'char:85'];

/** Who is in the party and what they wear. */
export const PRESETS = [
    { id: 'coop', name: 'Boy and Dog', tip: 'The pair of the game: player 1 is the Boy, player 2 the Dog.', sets: RULE_SET_IDS, make: () => party('default') },
    { id: 'creatures', name: 'Creature Dog', tip: 'The Boy, and a creature in place of the Dog: another one in each act from Act 1 on.', sets: RULE_SET_IDS, make: () => party('default', { ...member('dog', 1, [...CREATURES]), buttons: padUnder('default', 1) }) },
    { id: 'boys', name: 'Two boys', tip: "A second boy in the Dog's place. What the two share is set below, under Two boys.", sets: RULE_SET_IDS, make: () => ownAll(party('default', { ...member('boy', 1), buttons: padUnder('default', 1) })) },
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
        return Array.isArray(entry) && (entry.length === BOY_COLOR_COUNT || entry.length === DOG_COLOR_COUNT) && entry.every(isColor) ? [...entry as number[]] : null;
    });
    const boyOneBody = r.boyOneBody !== false;
    const version = Number(r.version) || 1;
    const readMember = (d: Member, i: number): Member => {
        const m = obj(list[i]), forms = Array.isArray(m.forms) ? m.forms : [], pads = obj(m.buttons);
        const role: Role = m.role === 'boy' || m.role === 'dog' ? m.role : d.role;
        const fallback = formsFor(role), buttons = buttonsFor(i);
        for (const b of BUTTONS) if (Object.keys(ACTIONS).includes(String(pads[b]))) buttons[b] = pads[b] as Action;
        if (version < SELECT_IS_AI && buttons.select === 'camera') buttons.select = 'ai';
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
    const basedOn = (r.basedOn ?? r.ruleSet) === 'default' ? 'default' : 'vanilla';
    let camera = Object.keys(CAMERA_MODES).includes(String(r.camera)) ? r.camera as CameraMode : 'boy';
    if (version < DEFAULT_HAS_CAMERA && basedOn === 'default' && camera === 'boy' && r.customPicked !== true) camera = 'both';
    const out: PartySetup = {
        version: SETUP_VERSION,
        ruleSet: 'custom',
        basedOn,
        customPicked: r.customPicked === true,
        players: Number.isInteger(n) && n >= 1 && n <= MAX_PLAYERS ? n : TAB_PLAYERS,
        rules: {
            loot: rule(rules.loot), rings: rule(rules.rings),
            partner: Object.keys(PARTNER_BUTTONS).includes(String(rules.partner)) ? rules.partner as PartnerButton : VANILLA_RULES.partner,
        },
        leash: r.leash === true,
        lootHandOver: r.lootHandOver !== false,
        camera,
        boyOneBody,
        bodySpeed: r.bodySpeed !== false,
        bodyRuns: r.bodyRuns !== false,
        boyColors: colors,
        dogColors,
        own: OWN.filter((o) => Array.isArray(r.own) && (r.own as unknown[]).includes(o)),
        killMoney: r.killMoney === 'both' ? 'both' : 'killer',
        secondDown: r.secondDown === 'dog' ? 'dog' : 'gameOver',
        members: [readMember(base.members[0], 0), readMember(base.members[1], 1)],
    };
    if (version < DEFAULT_HAS_START && basedOn === 'default' && !out.customPicked && camera !== 'auto' && out.members.every((m) => m.buttons.start === 'none'))
        for (const m of out.members) m.buttons.start = START.default;
    out.ruleSet = settledRuleSet(out);
    return out;
}
