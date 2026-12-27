// Ownership: what a party setup would take to build, one note per difference from vanilla, and the
// choices that would not play; and for each, whether the ROM the tab builds has it (`play`, kept
// true to rom.ts by tests/memory/party-rom.test.mts). Pure. It repeats findings of docs/2p/ and the Dog-form and ring
// knowledge entries (named per note in `doc`); it does not research anything itself.

import { ACTIONS, ACTS, BOY_FORM, BOY_RECOLORS, BUTTONS, cannotWalk, CRASHING_BODIES, VANILLA_RULES, isHuman, partySize, RING_IDS, RINGS, VANILLA_DOG, VANILLA_DOG_RINGS, buttonsFor, splitsMoney } from './setup';
import type { FormId, Own, PartyRules, PartySetup, Ring } from './setup';

/** What each split gives the second boy, for the note (docs/2p/two-boys.md). */
const OWN_WORDS: Readonly<Record<Own, string>> = {
    ring: "his own alchemy ring (which formulas sit on it; a formula on one boy's ring cannot go on the other's, the second boy's starts empty); the formulas known stay shared",
    formulaLevels: 'his own alchemy levels: his casts level only his formulas; which formulas are known stays shared',
    levels: 'his own weapon levels: his kills level the weapon in his hand, and he charges as far as its level lets him',
    armour: 'his own armour, helmet and arm guard: a piece is worn by one boy, two boys need two of it; the collar counts for him while he wears none',
    money: 'his own purse, in his ring, his shops and the scripts his player starts',
    ingredients: 'his own ingredients (what his chests, gourds and shops give him, and what his formulas cost)',
    consumables: 'his own consumables (petals, nectar, honey, call beads...)',
    weapon: "his own weapon in hand: neither takes the one the other holds, only the bone may be in both hands; his strikes add its power to the Dog's attack",
};

/** `vanilla` the game does it; `data` a change of tables; `code` new game code; `problem` does not play as set. */
export type Level = 'vanilla' | 'data' | 'code' | 'problem';
/** `play`: the built ROM has it, or leaves it out; unset when there is nothing to build. */
export interface Note { level: Level; member: number | null; text: string; bullets?: string[]; doc?: string; play?: boolean }
/** What a body lacks to be a party member: the Dog-form animations it has none for, and a second palette. */
export interface FormFacts {
    name: string; missing: string[]; palettes: number;
    /** Its walk, in quarter pixels a frame (the Dog's: 6). */
    pace?: number;
    /** It has no attack but its walk: what it does to an enemy it does by touch. */
    touches?: boolean;
}
/** Below this pace a body is called slow: three quarters of the Dog's 6. */
const SLOW = 4.5;

/** The Dog form's named animation slots (knowledge routines/dog_load_form.md), as a character record's fields name them. */
export const FORM_ANIMATIONS = ['idle', 'walk', 'run', 'knockback', 'attack_0', 'attack_1', 'attack_2', 'attack_3', 'sleep', 'sit', 'bark'];

const list = (words: string[]): string => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]);

export function assess(s: PartySetup, facts: (form: FormId) => FormFacts | null): Note[] {
    const out: Note[] = [];
    const add = (level: Level, member: number | null, text: string, doc?: string, play = level === 'data', bullets?: string[]) => {
        out.push({ level, member, text, ...(bullets ? { bullets } : {}), doc, ...(level === 'code' || level === 'data' ? { play } : {}) });
    };
    const theBoy = s.members.slice(0, partySize(s)).findIndex((m) => m.role === 'boy');
    const size = partySize(s), party = s.members.slice(0, size);
    const boys = party.filter((m) => m.role === 'boy').length, dogs = size - boys;
    // Whoever lives in the Dog's record: the Dog, or the second of two boys.
    const theDog = size === 2 && !dogs ? 1 : party.findIndex((m) => m.role === 'dog');

    if (!boys) add('problem', null, 'Nobody is the Boy. The scripts move the Boy and wait for him hundreds of times, so the story would stop.', 'docs/2p/features.md');
    if (s.players > 1) add('code', null, 'Two players: player 1 plays the Boy and player 2 the Dog from the start, each may hand the own character to the AI with a button; both walk, fight and open ring menus, both open doors and set off what they walk onto, the camera ' + (s.camera === 'both' ? 'stays between them' : 'follows one of them') + ', and a text or menu answers to whoever started it. ' + (s.leash ? 'Whoever leaves the screen walks back on their own.' : 'Whoever leaves the screen stays in control, unseen.'), 'docs/2p/two-player-mode.md', true, [
        'Player 1 the Boy, player 2 the Dog; a button hands yours to the AI and back',
        'Both walk, fight, open ring menus, open doors, and set off step-ons',
        (s.camera === 'both' ? 'Camera stays between both players' : 'Camera follows one player') + '; menus and text answer to whoever started them',
        ...(party.some((m) => BUTTONS.some((b) => m.buttons[b] === 'camera')) ? ['A button gives your character the camera, until the other player takes it'] : []),
        s.leash ? 'Off-screen player walks back on their own' : 'Off-screen player keeps control, unseen',
        s.lootHandOver ? "Select right after opening a container: the other character loots, as in the game" : 'Select right after opening a container: whoever opened it still loots',
    ]);
    if (s.players > 1 && (Object.keys(VANILLA_RULES) as (keyof PartyRules)[]).some((k) => s.rules[k] !== VANILLA_RULES[k])) add('code', null, 'Own rules for looting, ring menus or the partner button.', 'docs/2p/two-player-mode.md', true);
    if (size === 2 && !dogs) add('code', null, "The second boy lives in the Dog's place: the Boy's look, but the Dog's stats and sniffing. He holds the Boy's weapon, which adds its power to his strikes, and with two players casts what his player picks; bag, weapon and formulas are shared. Scripts still see the Dog.", 'docs/2p/two-boys.md', true, [
        "Uses the Boy's look and weapon with the Dog's stats and sniffing",
        'Scripts still see the Dog',
    ]);
    const ownBoys = s.players > 1 && size === 2 && !dogs && s.own.length;
    if (ownBoys) add('code', 1, `Each boy has his own: ${list(s.own.map((o) => OWN_WORDS[o]))}. The game's places hold the first boy's; the second boy's are swapped in while his player's ring is open and while a script his player started runs (chests, shops, alchemists); a save keeps both boys' (the second boy's beside the slot, in battery RAM the game does not use). The formulas known, the weapons and armour owned, charms, trade goods and key items stay shared.${splitsMoney(s) ? (s.killMoney === 'both' ? ' Both get the money of every kill.' : ' The boy who makes a kill gets its money.') : ''}`,
        'docs/2p/two-boys.md', s.members[1].forms.every((f) => f === BOY_FORM || BOY_RECOLORS.includes(f)), s.own.map((o) => OWN_WORDS[o].replace(/^his/, 'His')));
    if (s.boyColors && boys) {
        const customBoy = !!party[theBoy]?.forms.some((f) => f !== BOY_FORM);
        add('data', theBoy, customBoy
            ? "P1's own colors on the chosen body: written into $90:AD0B so the body wears this palette."
            : "The Boy's own colors, in every act: written over his palettes (one without a weapon, one per kind of weapon), so each weapon keeps its colors. A dark room still darkens him as in the game.",
            'knowledge: BOY_WEAPON_TABLE', true, customBoy ? undefined : [
                'Written over his palettes (unarmed and per weapon)',
                'Dark rooms still darken him as in the game',
            ]);
    }
    const coloredDogActs = ACTS.filter((_, a) => s.dogColors?.[a]).map((a) => a.name);
    if (coloredDogActs.length && theDog >= 0) add('data', theDog, party[theDog]?.role === 'boy'
        ? `The second boy's own colors in ${list(coloredDogActs)}; his weapon keeps its colors. A dark room still darkens him as in the game.`
        : `The Dog's own colors in ${list(coloredDogActs)}: written over that act's Dog palette in bank $90.`, 'knowledge: dog_load_form', true);
    if (dogs > 1) add('code', null, `${dogs} Dogs: the game has one Dog record and one form at a time, so they would share it.`, 'docs/2p/features.md');

    party.forEach((m, i) => {
        const asDog = m.role === 'dog' || i === theDog;
        const swapped: string[] = [], foreign = new Map<FormId, string[]>();
        m.forms.forEach((form, a) => {
            if (form === (m.role === 'boy' ? BOY_FORM : VANILLA_DOG[a])) return;
            if (asDog && form.startsWith('dog:')) swapped.push(ACTS[a].name);
            else foreign.set(form, (foreign.get(form) ?? []).concat(ACTS[a].name));
        });
        if (swapped.length) add('data', i, `Another Dog form in ${list(swapped)}: that act's entry in the form table.`, 'knowledge: dog_load_form', i === theDog);
        // Bodies that lack the same things share one note.
        const alike = new Map<string, string[]>();
        for (const [form, acts] of foreign) {
            const f = facts(form), name = f?.name ?? (form.startsWith('char:') ? 'Creature #' + form.slice(5) : form), where = list(acts);
            const allActs = acts.length === ACTS.length;
            if (!asDog && BOY_RECOLORS.includes(form)) {
                add('code', i, `${name} as the Boy${allActs ? '' : ' in ' + where}: the Boy in other colors, whatever he holds. A short routine picks them; every weapon takes these colors too.`, 'knowledge: boy_load_weapon', i === theBoy);
                continue;
            }
            if (!asDog) {
                if (CRASHING_BODIES.includes(form)) add('problem', i, `${name}${allActs ? '' : ' in ' + where}: drawn in segments, which the Boy cannot be. The ROM keeps the Boy.`);
                else {
                    const speed = !s.bodySpeed ? "Weapons, speed and strength stay the Boy's."
                        : cannotWalk(form) ? "It does not walk, so he walks at his own speed. Weapons and strength stay the Boy's."
                            : s.bodyRuns ? "He walks at its speed (the steps of its walk) and runs faster by as much as the Boy does; weapons and strength stay the Boy's."
                                : "He walks at its speed (the steps of its walk), and running does not make him faster; weapons and strength stay the Boy's.";
                    add('code', i, `${name} as the Boy${allActs ? '' : ' in ' + where}: the look, and the slide of its attack if it has one. ${speed} The small portrait stays the Boy's face.${f && f.palettes > 1 ? ' Drawn with two palettes; the Boy has one.' : ''}`, 'knowledge: boy_load_weapon', i === theBoy);
                }
                continue;
            }
            if (form === BOY_FORM) {
                add('data', i, `The Boy as the Dog in ${where}: he holds a sword, whatever weapon the Boy has, and hits as hard as the Dog.`, 'knowledge: dog_load_form', i === theDog);
                continue;
            }
            if (CRASHING_BODIES.includes(form)) {
                add('problem', i, `${name} in ${where}: the game stops with a black screen. The ROM keeps that act's own Dog.`);
                continue;
            }
            const gaps = f?.missing.length ? ` Its stand or attack stands in for ${list(f.missing.map((x) => x.replace('_', ' ')))}.` : '';
            const colors = f && f.palettes > 1 ? ' Drawn with two palettes; the Dog has one.' : '';
            const pace = cannotWalk(form) ? ' It cannot walk.' : f?.pace && f.pace < SLOW ? ` It walks at ${Math.round(f.pace / 6 * 10) * 10} % of the Dog's speed.` : '';
            const lacks = pace + (f?.touches ? ' It has no attack of its own: it hurts by touch.' : '') + gaps + colors;
            alike.set(lacks, (alike.get(lacks) ?? []).concat(`${name} in ${where}`));
        }
        for (const [lacks, bodies] of alike) {
            add('data', i, `As the Dog: ${bodies.join('; ')}. The act's entry in the form table; its small portrait stays the Dog's, and without HP it stands instead of lying down.${lacks}`, 'knowledge: dog_load_form', i === theDog);
        }

        const extra = m.role === 'dog' ? m.rings.filter((r) => !VANILLA_DOG_RINGS.includes(r)) : [];
        if (extra.length) add('code', i, "The Dog's ring leads only to its options and collar. More menus need new ring lists, and the menus act for the Boy.", 'knowledge: RING_FLOWS');
        const locked = (r: Ring) => !m.rings.includes(r);
        const own: readonly Ring[] = m.role === 'dog' ? ['options'] : ['weapons', 'alchemy', 'items', 'options'];
        const shut = own.filter(locked);
        if (shut.length) add('data', i, `Locked: ${list(shut.map((r) => RINGS[r]))}. ${shut.length === own.length ? 'The ring does not open at all.' : 'Cycling through the rings skips it.'}`, 'knowledge: RING_FLOWS', i === theBoy || (m.role === 'dog' && i === theDog));
        // Both sit behind another menu: Call Beads are items, Equipment is a page of the options.
        const inner = RING_IDS.filter((r) => locked(r) && (r === 'armor' ? !locked('options') : r === 'beads' && m.role === 'boy' && !locked('items')));
        if (inner.length) add('code', i, `${list(inner.map((r) => RINGS[r]))} locked alone: not a ring of its own in the game, so the menu behind it has to learn it.`, 'knowledge: RING_FLOWS');
        if (!isHuman(s, i)) return;
        const used = BUTTONS.map((b) => m.buttons[b]), wired = buttonsFor(i);
        if (!used.includes('attack')) add('problem', i, 'No attack button. The same button talks and opens chests.');
        if (m.rings.length && !used.includes('ownRing')) add('problem', i, 'Has ring menus but no button that opens them.');
        if (!m.rings.length && used.includes('ownRing')) add('problem', i, 'Has a ring menu button but no ring menu.');
        if (s.players > 1 && i > 0 && !used.includes('ai')) add('problem', i, 'No button to come in and leave: Select does it.');
        const changed = BUTTONS.filter((b) => m.buttons[b] !== wired[b] && !(s.players > 1 && m.buttons[b] === 'camera'));
        // Control Prefs' Configuration 2 swaps exactly these two.
        const isConfig2 = changed.length === 2 && m.buttons.a === 'attack' && m.buttons.b === 'run';
        const name = (b: string) => (b.length > 1 ? b[0].toUpperCase() + b.slice(1) : b.toUpperCase());
        if (i === 0) {
            const isNew = (b: typeof changed[number]) => m.buttons[b] === 'recast' || m.buttons[b] === 'ai';
            const moved = changed.filter((b) => !isNew(b)), fresh = changed.filter(isNew);
            if (isConfig2) add('vanilla', i, 'Attack on A and run on B is Configuration 2 in Control Prefs.', 'knowledge: ACTION_BUTTON, RUN_BUTTON');
            else if (moved.length) add('data', i, `Own buttons (${moved.map(name).join(', ')}): numbers in the game's input code. Inside a menu the buttons stay as they are.`, 'knowledge: ACTION_BUTTON, RUN_BUTTON');
            for (const b of fresh.filter((x) => m.buttons[x] !== 'ai')) add('code', i, `${name(b)}: "${ACTIONS[m.buttons[b]]}" is not in the game.`);
            const control = BUTTONS.filter((b) => m.buttons[b] === 'camera');
            if (control.length > 1 && s.players === 1) add('code', i, `Taking control on ${list(control.map(name))}: the game knows one button for it.`, 'knowledge: joypad_sequence_matcher');
        } else {
            const fresh = changed.filter((b) => m.buttons[b] === 'recast'), moved = changed.filter((b) => m.buttons[b] !== 'recast' && m.buttons[b] !== 'ai');
            if (moved.length) add('code', i, `Own buttons (${moved.map(name).join(', ')}): translated before the game reads them. Inside a menu the buttons stay as they are.`, 'docs/2p/two-player-mode.md', i === 1);
            if (fresh.length) add('code', i, `${list(fresh.map(name))}: "${ACTIONS.recast}" is not in the game.`);
        }
    });
    // The button that hands a character to the AI: one note for both pads.
    const key = (b: string) => (b.length > 1 ? b[0].toUpperCase() + b.slice(1) : b.toUpperCase());
    const toAi = party.map((m, i) => (isHuman(s, i) ? BUTTONS.filter((b) => m.buttons[b] === 'ai').map(key) : []));
    if (toAi.some((x) => x.length)) {
        const same = toAi[0].join() === toAi[1]?.join(), who = same ? list(toAi[0]) : toAi.map((x, i) => (x.length ? `${list(x)} (player ${i + 1})` : '')).filter(Boolean).join(' and ');
        add('code', same ? null : toAi[0].length ? 0 : 1, `${who} hands your character to the AI, which follows the other one and walks back to it like the game's partner; pressed again, you take it back. Nobody switches characters: player 1 plays the Boy and player 2 the Dog, both from the start. Each toggles only your own character, also while the AI has the other; player 1 only ever gets the Boy back.`, 'docs/2p/two-player-mode.md', s.players > 1);
    }
    const casters = party.filter((m, i) => isHuman(s, i) && m.rings.includes('alchemy')).length;
    if (casters > 1) add('code', null, `${casters} players can cast. Effects may overlap, but only one ring is open at a time: the game pauses while someone chooses.`, 'docs/2p/casting-and-targeting.md', s.players === 2);
    if (!out.length) add('vanilla', null, 'This is the game as it is.');
    const order: Level[] = ['problem', 'code', 'data', 'vanilla'];
    return out.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
}
