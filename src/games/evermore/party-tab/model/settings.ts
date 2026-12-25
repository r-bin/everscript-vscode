// Ownership: the settings of the Party tab's left bar: their groups in play order, their names, what each choice does in the
// player's words, how it is read from and written into a setup, and what counts as changed. The page draws this list
// and knows none of it (../webview/party-settings.dom.ts). Pure. An `OWN` entry (setup.ts) becomes a switch here by itself.

import { ACTS, BOY_COLOR_COUNT, BOY_FORM, BOY_RECOLORS, BUTTONS, formsFor, OWN, OWN_TEXT, PRESETS, ringsFor, RULE_SETS, settledRuleSet, splitsMoney, withBoyOneBody, withButton, withRuleSet } from './setup';
import type { Action, CameraMode, PartnerButton, PartySetup, Role, Rule } from './setup';

export const GROUPS = [
    { id: 'controls', name: 'Controls' },
    { id: 'menus', name: 'Menus' },
    { id: 'loot', name: 'Loot' },
    { id: 'screen', name: 'Camera and screen' },
    { id: 'body', name: 'Body' },
    { id: 'boys', name: 'Two boys' },
] as const;
export type GroupId = typeof GROUPS[number]['id'];

/** One choice: `effect` says what the players get while it is picked. */
export interface Choice { value: string; label: string; effect: (s: PartySetup) => string }
export interface Setting {
    id: string;
    group: GroupId;
    label: string;
    /** Two choices, `on` and `off`, are a switch; three or more are picked from a row. */
    choices: Choice[];
    /** The value picked; anything that is no choice means it was set elsewhere (`elsewhere` says where). */
    get(s: PartySetup): string;
    /** `s` with `value`; `act` is the act on the stage. */
    set(s: PartySetup, value: string, act: number): PartySetup;
    elsewhere?: string;
    /** Why the setting does nothing in this setup, or null when it does. */
    idle?: { text: string; when(s: PartySetup): boolean };
}

export const isSwitch = (x: Setting): boolean => x.choices.length === 2;
export const isTwoBoys = (s: PartySetup): boolean => s.members.every((m) => m.role === 'boy');

type Effect = string | ((s: PartySetup) => string);
const choice = (value: string, label: string, effect: Effect): Choice => ({ value, label, effect: typeof effect === 'string' ? () => effect : effect });
const onOff = (on: Effect, off: Effect): Choice[] => [choice('on', 'On', on), choice('off', 'Off', off)];
const flag = (v: boolean): string => (v ? 'on' : 'off');
/** What a choice does, told apart for two boys. */
const forBoys = (boys: string, others: string) => (s: PartySetup): string => (isTwoBoys(s) ? boys : others);
const rule = (s: PartySetup, change: Partial<PartySetup['rules']>): PartySetup => ({ ...s, rules: { ...s.rules, ...change } });

/** A pad without an AI button gets Select for it (`AI_BUTTON`, two-players.ts). */
const withoutAi = (none: string, others: string) => (s: PartySetup): string => (s.members.some((m) => !BUTTONS.some((b) => m.buttons[b] === 'ai')) ? none : others);
/** Does a button take the camera? */
const takesCamera = (s: PartySetup): boolean => s.members.some((m) => BUTTONS.some((b) => m.buttons[b] === 'camera'));
const SELECT_VALUES: readonly string[] = ['ai', 'camera', 'none'];

const BASE: Setting[] = [
    {
        id: 'select', group: 'controls', label: 'Select button',
        choices: [
            choice('ai', 'Hand to AI', 'Select lets the AI walk your character; press it again to take over.'),
            choice('camera', 'Take camera', withoutAi('Select brings the camera to you, and hands to the AI as well while no other button does.', 'Select brings the camera to you.')),
            choice('none', 'Nothing', withoutAi('Select still hands to the AI, as no other button of yours does (Buttons, on the right).', 'Select does nothing.')),
        ],
        elsewhere: "Each player's Select is set on its own, under Buttons on the right.",
        get(s) {
            const [one, two] = s.members.map((m) => m.buttons.select);
            return one === two && SELECT_VALUES.includes(one) ? one : '';
        },
        set: (s, v) => withButton(s, 'select', v as Action),
    },
    {
        id: 'rings', group: 'menus', label: 'Y opens',
        choices: [
            choice('role', 'Own menu', forBoys('Each player opens the menus of his own boy.', 'The menus of the character you play.')),
            choice('player', 'By player', "Player 1 the Boy's menus, player 2 the Dog's."),
            choice('everyone', "The Boy's", "Both players open the Boy's menus."),
        ],
        idle: { text: 'Two boys: each player always opens the menus of his own boy.', when: isTwoBoys },
        get: (s) => s.rules.rings,
        set: (s, v) => rule(s, { rings: v as Rule }),
    },
    {
        id: 'partner', group: 'menus', label: "X opens your partner's menu",
        choices: [
            choice('handOver', 'Partner picks', 'Your partner picks in it, also while you cast. The AI as your partner: you pick.'),
            choice('steer', 'You pick', "You pick in your partner's menu yourself."),
            choice('boyOnly', "Boy's only", forBoys('X does nothing: both of you have a Boy\'s menu on Y.', "The Boy's menu, for a player who has none on Y.")),
            choice('nothing', 'Off', 'X does nothing while both of you play.'),
        ],
        get: (s) => s.rules.partner,
        set: (s, v) => rule(s, { partner: v as PartnerButton }),
    },
    {
        id: 'loot', group: 'loot', label: 'Who can loot',
        choices: [
            choice('role', 'The Boy', forBoys('Both players can open chests, pots and gourds: each plays a Boy.', 'Whoever plays the Boy opens chests, pots and gourds. The Dog cannot.')),
            choice('player', 'Player 1', 'Only player 1 opens chests, pots and gourds, whoever he plays.'),
            choice('everyone', 'Both', 'Both players open chests, pots and gourds, the Dog too.'),
        ],
        get: (s) => s.rules.loot,
        set: (s, v) => rule(s, { loot: v as Rule }),
    },
    {
        id: 'handover', group: 'loot', label: 'Select passes the loot on',
        choices: onOff(
            'Player 1 presses Select right after opening: the other one loots, as in the game (a glitch).',
            'Whoever opened it gets it, whatever Select does.',
        ),
        get: (s) => flag(s.lootHandOver),
        set: (s, v) => ({ ...s, lootHandOver: v === 'on' }),
    },
    {
        id: 'camera', group: 'screen', label: 'Camera follows',
        choices: [
            choice('boy', 'Player 1', "The camera follows player 1's character, or whoever took the camera, also while the AI walks it."),
            choice('both', 'Both of you', 'The camera stays between you. Too far apart for one screen, player 1 stays in view, or whoever took the camera.'),
            choice('auto', 'Who had it', 'The camera stays with whoever a scene, a door, a load or the AI button gave it to.'),
        ],
        idle: { text: 'As Player 1: a button of yours takes the camera.', when: (s) => s.camera === 'auto' && takesCamera(s) },
        get: (s) => s.camera,
        set: (s, v) => ({ ...s, camera: v as CameraMode }),
    },
    {
        id: 'start', group: 'screen', label: 'Start takes the camera',
        choices: onOff(
            'Start gives your character the camera, also while the AI walks it. Not in scenes. While yours is out, the other one has it.',
            'Start does nothing, as in the game.',
        ),
        elsewhere: "Each player's Start is set on its own, under Buttons on the right.",
        get(s) {
            const [one, two] = s.members.map((m) => m.buttons.start);
            return one !== two ? '' : one === 'camera' ? 'on' : one === 'none' ? 'off' : '';
        },
        set: (s, v) => withButton(s, 'start', v === 'on' ? 'camera' : 'none'),
    },
    {
        id: 'leash', group: 'screen', label: 'Walk back when off screen',
        choices: onOff(
            'Leave the screen and the AI walks you back into view.',
            'You keep control off screen, even where nobody sees you.',
        ),
        get: (s) => flag(s.leash),
        set: (s, v) => ({ ...s, leash: v === 'on' }),
    },
    {
        id: 'onebody', group: 'body', label: 'One look for the whole game',
        choices: onOff(
            'A Boy looks the same in every act.',
            'He can look different in each act.',
        ),
        get: (s) => flag(s.boyOneBody),
        set: (s, v, act) => withBoyOneBody(s, v === 'on', act),
    },
    {
        id: 'speed', group: 'body', label: 'Speed in another body',
        choices: [
            choice('body', 'Its own', 'At the pace of that body; running is faster.'),
            choice('walk', 'No running', 'At the pace of that body, running as well.'),
            choice('boy', "The Boy's", 'As fast as the Boy, whatever he looks like.'),
        ],
        idle: { text: 'Matters once a Boy wears another body.', when: (s) => !s.members.some((m) => m.role === 'boy' && m.forms.some((f) => f !== BOY_FORM)) },
        get: (s) => (!s.bodySpeed ? 'boy' : s.bodyRuns ? 'body' : 'walk'),
        set: (s, v) => ({ ...s, bodySpeed: v !== 'boy', bodyRuns: v !== 'walk' }),
    },
];

/** Every setting, in play order; the last ones are what two boys each have their own of. */
export const SETTINGS: readonly Setting[] = [
    ...BASE,
    ...OWN.map((o): Setting => ({
        id: 'own-' + o, group: 'boys', label: OWN_TEXT[o].name,
        choices: onOff(OWN_TEXT[o].on, OWN_TEXT[o].off),
        get: (s) => flag(s.own.includes(o)),
        set: (s, v) => ({ ...s, own: OWN.filter((x) => (x === o ? v === 'on' : s.own.includes(x))) }),
    })),
    {
        id: 'killmoney', group: 'boys', label: 'Kill money to the killer',
        choices: onOff(
            'The boy who beats an enemy, with a weapon or a formula, gets its money.',
            'Both boys get the full amount, whoever beats the enemy.',
        ),
        idle: { text: 'Matters once each boy has his own money.', when: (s) => !splitsMoney(s) },
        get: (s) => flag(s.killMoney === 'killer'),
        set: (s, v) => ({ ...s, killMoney: v === 'on' ? 'killer' : 'both' }),
    },
    {
        id: 'seconddown', group: 'boys', label: "Game over when the second boy dies",
        choices: onOff(
            'The game is over when either boy dies, also one the AI plays.',
            'He gets up after a moment and walks on without HP until he is healed, like the Dog. The game is over when the first boy dies.',
        ),
        get: (s) => flag(s.secondDown === 'gameOver'),
        set: (s, v) => ({ ...s, secondDown: v === 'on' ? 'gameOver' : 'dog' }),
    },
];

/** The groups `s` has: *Two boys* only with two. */
export const groupsOf = (s: PartySetup) => GROUPS.filter((g) => g.id !== 'boys' || isTwoBoys(s));
export const settingsIn = (group: GroupId): Setting[] => SETTINGS.filter((x) => x.group === group);

/** What `s` is measured against: its rule set as picking it would leave `s`. Vanilla has no two boys: theirs are apart, as on their card. */
export function baseline(s: PartySetup): PartySetup {
    const base = withRuleSet(s, s.basedOn);
    return s.basedOn === 'vanilla' && isTwoBoys(s) ? { ...base, own: [...OWN] } : base;
}
export const isChanged = (s: PartySetup, x: Setting): boolean => x.get(s) !== x.get(baseline(s));
export const changedIn = (s: PartySetup, group: GroupId): Setting[] => settingsIn(group).filter((x) => isChanged(s, x));

const settled = (s: PartySetup): PartySetup => ({ ...s, ruleSet: settledRuleSet(s) });
/** `s` with one setting changed. */
export function withSetting(s: PartySetup, id: string, value: string, act: number): PartySetup {
    const x = SETTINGS.find((y) => y.id === id);
    return x && x.choices.some((c) => c.value === value) ? settled(x.set(s, value, act)) : s;
}
/** `s` with every setting of a group back where its rule set has it. */
export function resetGroup(s: PartySetup, group: GroupId, act: number): PartySetup {
    const base = baseline(s);
    return settled(changedIn(s, group).reduce((out, x) => x.set(out, x.get(base), act), s));
}

/** The master switch above the single things: do the two boys share nothing, everything, or some of it? */
export type Apart = 'on' | 'some' | 'off';
export const apart = (s: PartySetup): Apart => (!s.own.length ? 'off' : s.own.length === OWN.length ? 'on' : 'some');
/** On when it was off or partly on; off only from fully on. */
export const toggleApart = (s: PartySetup): PartySetup => settled({ ...s, own: apart(s) === 'on' ? [] : [...OWN] });
export const APART_TEXT: Readonly<Record<Apart, string>> = {
    on: 'Each boy has his own of everything below. What is not listed, they share.',
    some: 'Some of it is shared: see below.',
    off: 'The boys share everything, like one Boy.',
};
/** Why the *Two boys* switches do nothing, or null: the second boy needs a boy's body (`looksLikeBoy`, two-players.ts). */
export const apartIdle = (s: PartySetup): string | null =>
    (s.members[1].forms.every((f) => f === BOY_FORM || BOY_RECOLORS.includes(f)) ? null : 'Left out of the ROM: the second boy needs the look of a boy for this.');

/** The card a setup belongs to, also after its bodies were changed; null for two Dogs, which no card has. */
export function cardOf(s: PartySetup): string | null {
    const dog = s.members.find((m) => m.role === 'dog');
    if (!dog) return 'boys';
    if (!s.members.some((m) => m.role === 'boy')) return null;
    return dog.forms.some((f) => f.startsWith('char:')) ? 'creatures' : 'coop';
}

/** `s` as another card: its roles, bodies and ring menus, and for two boys everything apart. Every other setting stays. */
export function withPreset(s: PartySetup, id: string): PartySetup {
    const next = PRESETS.find((p) => p.id === id)?.make();
    if (!next) return s;
    next.members.forEach((m, i) => { m.buttons = { ...s.members[i].buttons }; });
    // Colors painted on another body mean nothing on the Boy's, which every card gives player 1.
    const boyColors = s.boyColors?.length === BOY_COLOR_COUNT ? s.boyColors : null;
    return settled({ ...s, members: next.members, own: next.own, boyColors });
}

/** `s` with player `i` in another role, in that role's own bodies and ring menus. A second boy shares no progress, as on the card. */
export function withRole(s: PartySetup, i: number, role: Role): PartySetup {
    const members: PartySetup['members'] = [s.members[0], s.members[1]];
    members[i] = { ...members[i], role, forms: formsFor(role), rings: ringsFor(role) };
    const next = { ...s, members };
    return settled(isTwoBoys(next) && !s.own.length ? { ...next, own: [...OWN] } : next);
}

/** What differs from the rule set, in words: the line under *Custom*. */
export function differences(s: PartySetup): string[] {
    const base = baseline(s), n = GROUPS.reduce((sum, g) => sum + (g.id === 'boys' && !isTwoBoys(s) ? 0 : changedIn(s, g.id).length), 0);
    const same = (pick: (x: PartySetup) => unknown) => JSON.stringify(pick(s)) === JSON.stringify(pick(base));
    const roles = same((x) => x.members.map((m) => m.role));
    const bodies = same((x) => x.members.map((m) => m.forms)) || s.members.every((m, i) => (m.role === 'boy' ? m.forms.every((f) => f === BOY_FORM) : !roles || ACTS.every((_, a) => m.forms[a] === base.members[i].forms[a])));
    return [
        ...(roles ? [] : ['who plays']),
        ...(bodies ? [] : ['bodies']),
        ...(n ? [n === 1 ? '1 setting' : `${n} settings`] : []),
        ...(same((x) => x.members.map((m) => BUTTONS.map((b) => b !== 'select' && b !== 'start' && m.buttons[b]))) ? [] : ['buttons']),
        ...(!roles || same((x) => x.members.map((m) => m.rings)) ? [] : ['ring menus']),
        ...(same((x) => [x.boyColors, x.dogColors]) ? [] : ['colors']),
    ];
}

/** The line under the rule sets: what the picked one means, and for Custom what was changed. */
export function ruleSetLine(s: PartySetup): string {
    const text = RULE_SETS[s.ruleSet].line;
    if (s.ruleSet !== 'custom') return text;
    const diff = differences(s);
    return diff.length ? `Changed: ${diff.join(', ')}. ${RULE_SETS[s.basedOn].name} undoes it.` : `${text} Nothing is changed yet.`;
}
