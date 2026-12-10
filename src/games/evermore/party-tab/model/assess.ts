// Ownership: what a party setup would take to build, one note per difference from vanilla, and the
// choices that would not play. Pure. It repeats findings of docs/2p/ and the Dog-form and ring
// knowledge entries (named per note in `doc`); it does not research anything itself.

import { ACTS, BOY_FORM, BUTTONS, isHuman, partySize, VANILLA_DOG, VANILLA_DOG_RINGS, buttonsFor } from './setup';
import type { FormId, PartySetup } from './setup';

/** `vanilla` the game does it; `data` a change of tables; `code` new game code; `problem` does not play as set. */
export type Level = 'vanilla' | 'data' | 'code' | 'problem';
export interface Note { level: Level; member: number | null; text: string; doc?: string }
/** What a body lacks to be a party member: the Dog-form animations it has none for, and a second palette. */
export interface FormFacts { name: string; missing: string[]; palettes: number }

/** The Dog form's named animation slots (knowledge routines/dog_load_form.md), as a character record's fields name them. */
export const FORM_ANIMATIONS = ['idle', 'walk', 'run', 'knockback', 'attack_0', 'attack_1', 'attack_2', 'attack_3', 'sleep', 'sit', 'bark'];

const list = (words: string[]): string => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]);

export function assess(s: PartySetup, facts: (form: FormId) => FormFacts | null): Note[] {
    const out: Note[] = [];
    const add = (level: Level, member: number | null, text: string, doc?: string) => { out.push({ level, member, text, doc }); };
    const size = partySize(s), party = s.members.slice(0, size);
    const boys = party.filter((m) => m.role === 'boy').length, dogs = size - boys;

    if (!boys) add('problem', null, 'Nobody is the Boy. The scripts move the Boy and wait for him hundreds of times, so the story would stop.', 'docs/2p/features.md');
    if (s.players > 1) add('code', null, `${s.players} players: joining, leaving, a shared camera, and dialogs that belong to whoever started them.`, 'docs/2p/README.md');
    if (s.players > 2) add('code', null, 'More than 2 pads need a multitap. The built-in emulator has none yet.', 'docs/plans/multiplayer-mod.md');
    if (size > 2) add('code', null, `${size - 2} more than the two characters the engine knows: extra records, hidden in cutscenes, with colors taken from the enemies.`, 'docs/2p/two-boys.md');
    if (size === 2 && !dogs) add('code', null, "The second boy lives in the Dog's place; scripts still see the Dog.", 'docs/2p/two-boys.md');
    if (dogs > 1) add('code', null, `${dogs} Dogs: the game has one Dog record and one form at a time, so they would share it.`, 'docs/2p/features.md');

    party.forEach((m, i) => {
        const swapped: string[] = [], foreign = new Map<FormId, string[]>();
        m.forms.forEach((form, a) => {
            if (form === (m.role === 'boy' ? BOY_FORM : VANILLA_DOG[a])) return;
            if (m.role === 'dog' && form.startsWith('dog:')) swapped.push(ACTS[a].name);
            else foreign.set(form, (foreign.get(form) ?? []).concat(ACTS[a].name));
        });
        if (swapped.length) add('data', i, `Another Dog form in ${list(swapped)}: the form table points somewhere else.`, 'knowledge: dog_load_form');
        // Bodies that lack the same things share one note.
        const alike = new Map<string, string[]>();
        for (const [form, acts] of foreign) {
            const f = facts(form), name = f?.name ?? (form.startsWith('char:') ? 'Creature #' + form.slice(5) : form), where = list(acts);
            if (m.role === 'boy') {
                add('code', i, `${name} as the Boy in ${where}: every weapon loads the Boy's own animations, so this body would have no weapon swings.`, 'knowledge: boy_load_weapon');
                continue;
            }
            const gaps = f?.missing.length ? ` No animation for ${list(f.missing.map((x) => x.replace('_', ' ')))}, so these need a stand-in.` : '';
            const colors = f && f.palettes > 1 ? ' Drawn with two palettes; the Dog has one.' : '';
            alike.set(gaps + colors, (alike.get(gaps + colors) ?? []).concat(`${name} in ${where}`));
        }
        for (const [lacks, bodies] of alike) {
            add('code', i, `As the Dog: ${bodies.join('; ')}. Each needs its own entry in the form table.${lacks}`, 'knowledge: dog_load_form');
        }

        const extra = m.role === 'dog' ? m.rings.filter((r) => !VANILLA_DOG_RINGS.includes(r)) : [];
        if (extra.length) add('code', i, "The Dog's ring leads only to its options and collar. More menus need new ring lists, and the menus act for the Boy.", 'knowledge: RING_FLOWS');
        if (!isHuman(s, i)) return;
        const used = BUTTONS.map((b) => m.buttons[b]), wired = buttonsFor(i);
        if (!used.includes('attack')) add('problem', i, 'No attack button. The same button talks and opens chests.');
        if (m.rings.length && !used.includes('ownRing')) add('problem', i, 'Has ring menus but no button that opens them.');
        if (!m.rings.length && used.includes('ownRing')) add('problem', i, 'Has a ring menu button but no ring menu.');
        if (s.players > 1 && i > 0 && !used.includes('join')) add('problem', i, 'No button to join or leave.');
        const changed = BUTTONS.filter((b) => m.buttons[b] !== wired[b]);
        // Control Prefs' Configuration 2 swaps exactly these two.
        const isConfig2 = changed.length === 2 && m.buttons.a === 'attack' && m.buttons.b === 'run';
        if (changed.length) add(isConfig2 && i === 0 ? 'vanilla' : 'code', i, isConfig2 && i === 0
            ? 'Attack on A and run on B is Configuration 2 in Control Prefs.'
            : `Own buttons (${changed.map((b) => b.toUpperCase()).join(', ')}): ${i === 0 ? 'the game reads most of them from fixed places in its code' : 'part of reading this pad'}.`, 'knowledge: ACTION_BUTTON, RUN_BUTTON');
    });
    const casters = party.filter((m, i) => isHuman(s, i) && m.rings.includes('alchemy')).length;
    if (casters > 1) add('code', null, `${casters} players can cast. Effects may overlap, but only one ring is open at a time: the game pauses while someone chooses.`, 'docs/2p/casting-and-targeting.md');
    if (!out.length) add('vanilla', null, 'This is the game as it is.');
    const order: Level[] = ['problem', 'code', 'data', 'vanilla'];
    return out.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
}
