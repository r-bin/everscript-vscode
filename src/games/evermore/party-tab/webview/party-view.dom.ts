// Ownership: the Party tab's HTML: the rules (left), the stage, the act board and the notes (middle), and
// the selected character's three pages (right), each from the page's state. Pure string building;
// party-tab.dom.ts owns the state and events.

import { ACTIONS, ACTS, allowed, BOY_FORM, BUTTONS, DOG_FORMS, isHuman, PARTNER_BUTTONS, partySize, RINGS, RING_IDS, RULE_SETS, RULE_SET_IDS, RULES } from '../model/setup';
import type { Action, Allowed, Button, FormId, PartyRules, PartySetup } from '../model/setup';
import { assess } from '../model/assess';
import type { Level, Note } from '../model/assess';
import type { PartyForm, PartyIndex } from '../model/pictures';

export type Page = 'form' | 'buttons' | 'rings';
export interface View { setup: PartySetup; index: PartyIndex | null; sel: number; act: number; page: Page; query: string }

export const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const formOf = (v: View, id: FormId): PartyForm | null => v.index?.forms.find((f) => f.id === id) ?? null;
/** A body's name; without a ROM only the party's own bodies have one. */
const formName = (v: View, id: FormId): string => formOf(v, id)?.name ?? (id === 'boy' ? 'Boy' : (DOG_FORMS.find((f) => id === 'dog:' + f.form)?.name ?? 'Creature #' + id.slice(5)));
const who = (v: View, i: number): string => (isHuman(v.setup, i) ? 'Player ' + (i + 1) : 'AI partner');
const badge = (v: View, i: number): string => `<span class="pty-pad pty-pad-${isHuman(v.setup, i) ? i + 1 : 'ai'}">${isHuman(v.setup, i) ? 'P' + (i + 1) : 'AI'}</span>`;
/** The Boy's picture is drawn in his colors: the page recolors it (`data-pty-recolor`, party-tab.dom.ts). */
const sprite = (v: View, id: FormId): string => {
    const f = formOf(v, id);
    if (!f) return '<span class="pty-nosprite" aria-hidden="true">?</span>';
    return `<img class="pty-sprite" src="${f.uri}" alt=""${id === BOY_FORM && v.setup.boyColors ? ' data-pty-recolor="1"' : ''}>`;
};
const members = (v: View): number[] => Array.from({ length: partySize(v.setup) }, (_, i) => i);
const can = (v: View): Allowed => allowed(v.setup.ruleSet);
const off = (yes: boolean): string => (yes ? '' : ' disabled');

/** The party standing in a room of the picked act. */
export function stageHtml(v: View): string {
    const scene = v.index?.scenes[v.act];
    return (scene ? `<img class="pty-scene" src="${scene.uri}" alt="">` : '') +
        '<div class="pty-cast">' + members(v).map((i) => {
            const id = v.setup.members[i].forms[v.act];
            return `<button type="button" class="pty-actor${i === v.sel ? ' is-sel' : ''}" data-pty-member="${i}" data-key="actor${i}" aria-pressed="${i === v.sel}" aria-label="${esc(who(v, i) + ': ' + formName(v, id))}">` +
                badge(v, i) + sprite(v, id) + '</button>';
        }).join('') + '</div>' +
        `<span class="pty-place">${esc(ACTS[v.act].label + ' · ' + (scene?.room ?? ACTS[v.act].name))}</span>`;
}

/** Who (rows) wears what in which act (columns). */
export function boardHtml(v: View): string {
    const head = ACTS.map((a, k) => `<button type="button" class="pty-act${k === v.act ? ' is-sel' : ''}" data-pty-act="${k}" data-key="act${k}" aria-pressed="${k === v.act}"><b>${a.name}</b><span>${a.label}</span></button>`).join('');
    return '<div class="pty-grid"><span></span>' + head + members(v).map((i) => {
        const m = v.setup.members[i];
        return `<button type="button" class="pty-who${i === v.sel ? ' is-sel' : ''}" data-pty-member="${i}" data-key="who${i}" aria-pressed="${i === v.sel}">${badge(v, i)}<span><b>${who(v, i)}</b><small>${m.role === 'boy' ? 'Boy role' : 'Dog role'}</small></span></button>` +
            m.forms.map((id, k) => `<button type="button" class="pty-cell${i === v.sel && k === v.act ? ' is-sel' : ''}" data-pty-cell="${i}:${k}" data-key="cell${i}:${k}" aria-pressed="${i === v.sel && k === v.act}" aria-label="${esc(`${who(v, i)} in ${ACTS[k].name}: ${formName(v, id)}`)}">` +
                `<span class="pty-pic">${sprite(v, id)}</span><span class="pty-name">${esc(formName(v, id))}</span></button>`).join('');
    }).join('') + '</div>';
}

/** What each rule comes to, in the player's words. */
const RULE_TEXT: { [K in keyof PartyRules]: { title: string; names: Record<PartyRules[K], string>; says: Record<PartyRules[K], string> } } = {
    loot: { title: 'Loot', names: RULES, says: {
        role: 'Whoever plays the Boy opens gourds and picks things up. The Dog does not, as in the game.',
        player: 'Only player 1 loots, as the Boy or as the Dog.',
        everyone: 'Both players loot, whoever they play.',
    } },
    rings: { title: 'Ring menus', names: RULES, says: {
        role: 'The ring button opens the menu of the character you play.',
        player: "The ring button opens the Boy's menus for player 1 and the Dog's for player 2, whoever they play.",
        everyone: "The ring button opens the Boy's menus for both players.",
    } },
    partner: { title: "Partner's ring button", names: PARTNER_BUTTONS, says: {
        handOver: "Opens the partner's menu, and the partner steers it. The Dog's player can call up the Boy's while he still casts, so his player casts again.",
        steer: "Opens the partner's menu, and you steer it, as the game does with the AI.",
        boyOnly: "Opens the Boy's menu for the Dog's player, who steers it. The Boy's player cannot open the Dog's.",
        nothing: "Nobody opens the other player's menu.",
    } },
};

/** Select on both pads, as a rule. */
const SELECTS: Partial<Record<Action, [label: string, says: string]>> = {
    camera: ['Takes the camera', "As in the game: the camera, and with it the doors, go to your character."],
    ai: ['Hands to the AI', "Your character goes to the AI, which follows the other one; pressed again, you take it back. Nobody switches characters."],
    none: ['Nothing', 'Select does nothing. The camera stays with whoever has it.'],
};

/** One rule: its label, its choices (locked unless the rule set lets them change), and what the choice means. */
function ruleHtml(id: string, title: string, choices: [value: string, label: string, says: string][], now: string, data: string, open: boolean): string {
    const said = choices.find(([value]) => value === now)?.[2] ?? '';
    return `<div class="pty-rule"><span class="pty-label" id="pty-rule-${id}">${esc(title)}</span><div class="pty-seg" role="group" aria-labelledby="pty-rule-${id}">` +
        choices.map(([value, label, says]) => `<button type="button" class="pty-seg-btn${value === now ? ' is-sel' : ''}" ${data}="${esc(value)}" data-key="rule${id}${value}" aria-pressed="${value === now}" title="${esc(says)}"${off(open)}>${esc(label)}</button>`).join('') +
        `</div><span class="pty-hint">${esc(said)}</span></div>`;
}

type Speed = 'body' | 'walk' | 'boy';
const SPEEDS: Record<Speed, [label: string, says: string]> = {
    body: ["The body's", 'The Boy in another body walks as fast as that creature walks, and runs faster by as much as the Boy would.'],
    walk: ['No running', 'Purist: the Boy in another body walks as fast as that creature walks. Running does not make him faster.'],
    boy: ["The Boy's", 'The Boy walks and runs at his own speed, whatever body he wears.'],
};

/** The left panel: the rule set, then every rule both players share. */
export function rulesHtml(v: View): string {
    const s = v.setup, open = can(v).rules;
    const sets = RULE_SET_IDS.map((id) => `<button type="button" class="pty-seg-btn${id === s.ruleSet ? ' is-sel' : ''}" data-pty-ruleset="${id}" data-key="ruleset${id}" aria-pressed="${id === s.ruleSet}" title="${esc(RULE_SETS[id].tip)}">${RULE_SETS[id].name}</button>`).join('');
    const select = s.members[0].buttons.select;
    const rule = <K extends keyof PartyRules>(k: K) => ruleHtml(k, RULE_TEXT[k].title,
        (Object.keys(RULE_TEXT[k].names) as PartyRules[K][]).map((r) => [r, RULE_TEXT[k].names[r], RULE_TEXT[k].says[r]]), s.rules[k], `data-pty-rule-${k}`, open);
    const speed: Speed = !s.bodySpeed ? 'boy' : s.bodyRuns ? 'body' : 'walk';
    const bodies = s.members.slice(0, partySize(s)).some((m) => m.role === 'boy' && m.forms.some((f) => f !== BOY_FORM));
    return '<h3 class="pty-h">Rule set</h3>' +
        `<div class="pty-seg pty-sets" role="group" aria-label="Rule set">${sets}</div>` +
        `<p class="pty-hint pty-settip">${esc(RULE_SETS[s.ruleSet].tip)}.</p>` +
        `<h3 class="pty-h">Rules${open ? '' : ' <span class="pty-lock">Custom changes them</span>'}</h3>` +
        ruleHtml('select', 'Select', (Object.keys(SELECTS) as Action[]).map((a) => [a, SELECTS[a]![0], SELECTS[a]![1]]),
            SELECTS[select] ? select : '', 'data-pty-select', open) +
        rule('partner') + rule('loot') + rule('rings') +
        ruleHtml('leash', 'Off the screen', [
            ['off', 'Keep control', 'A player may leave the screen and keeps control. The camera button brings the view over.'],
            ['on', 'Walk back', 'A player who leaves the screen loses control and walks back to the other one.'],
        ], s.leash ? 'on' : 'off', 'data-pty-leash', open) +
        ruleHtml('walk', "Player 2's Start while walking", [
            ['off', 'Swaps', 'Like any tap: the characters swap. Holding it leaves.'],
            ['on', 'Leaves', 'Player 2 leaves at once, and the Dog walks on the way he was going, as the AI does now and then.'],
        ], s.walkOn ? 'on' : 'off', 'data-pty-walk', open) +
        (bodies ? ruleHtml('speed', 'Speed in another body', (Object.keys(SPEEDS) as Speed[]).map((k) => [k, SPEEDS[k][0], SPEEDS[k][1]]), speed, 'data-pty-speed', open) : '');
}

const LEVEL: Record<Level, string> = { problem: "Won't play", code: 'New code', data: 'Table change', vanilla: 'In the game' };

const notesOf = (v: View): Note[] => assess(v.setup, (id) => formOf(v, id));
/** How many of the setup's choices the built ROM does not have. */
export const leftOut = (v: View): number => notesOf(v).filter((n) => n.play === false).length;

export function notesHtml(v: View): string {
    const notes = notesOf(v);
    return '<ul class="pty-notelist">' + notes.map((n) =>
        `<li class="pty-note"><span class="pty-level pty-level-${n.level}">${LEVEL[n.level]}</span><span>` +
        (n.member === null ? '' : `<button type="button" class="pty-link" data-pty-member="${n.member}">${who(v, n.member)}</button> `) +
        esc(n.text) + (n.play === undefined ? '' : ` <span class="pty-inplay${n.play ? ' is-in' : ''}">${n.play ? 'In the ROM' : 'Left out of the ROM'}</span>`) +
        (n.doc ? ` <code class="pty-doc">${esc(n.doc)}</code>` : '') + '</span></li>').join('') + '</ul>';
}

/** The bodies to pick from; apart from the rest, so typing in the search keeps its field. */
export function formListHtml(v: View): string {
    const forms = v.index?.forms ?? [], q = v.query.trim().toLowerCase(), cur = v.setup.members[v.sel].forms[v.act];
    const hits = forms.filter((f) => !q || f.name.toLowerCase().includes(q) || f.tag === q || f.tag === '#' + q);
    if (!hits.length) return '<div class="pty-empty">' + (forms.length ? 'No body matches.' : 'Load a ROM to see the bodies.') + '</div>';
    return (['Party', 'Creatures', 'People'] as const).map((g) => {
        const list = hits.filter((f) => f.group === g);
        return list.length ? `<h4 class="pty-h4">${g}</h4><div class="pty-forms">` + list.map((f) =>
            `<button type="button" class="pty-form${f.id === cur ? ' is-sel' : ''}" data-pty-form="${f.id}" data-key="form${f.id}" aria-pressed="${f.id === cur}" title="${esc(f.name + (f.tag ? ' ' + f.tag : ''))}">` +
            `<span class="pty-pic">${sprite(v, f.id)}</span><span class="pty-name">${esc(f.name)}</span></button>`).join('') + '</div>' : '';
    }).join('');
}

/** BGR555 and `#rrggbb`, as the sprite pictures expand it (platform/snes/tiles.ts `bgr555`). */
export const hexOf = (c: number): string => '#' + [c & 31, (c >> 5) & 31, (c >> 10) & 31].map((x) => ((x << 3) | (x >> 2)).toString(16).padStart(2, '0')).join('');
export const bgrOf = (hex: string): number => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 19) & 31) | (((n >> 11) & 31) << 5) | (((n >> 3) & 31) << 10);
};

/** The Boy's colors: his own, Bad Boy's, or the player's, one swatch per color. */
function colorsHtml(v: View): string {
    const sets = v.index?.colors, s = v.setup, open = can(v).boyColors;
    if (!sets) return '';
    const now = s.boyColors ?? sets.own;
    const which = !s.boyColors ? 'own' : s.boyColors.join() === sets.badBoy.join() ? 'badBoy' : 'mine';
    const choice = (id: string, label: string, tip: string) => `<button type="button" class="pty-seg-btn${which === id ? ' is-sel' : ''}" data-pty-colors="${id}" data-key="colors${id}" aria-pressed="${which === id}" title="${esc(tip)}"${off(open)}>${label}</button>`;
    return '<h4 class="pty-h4">Colors</h4>' +
        '<div class="pty-seg" role="group" aria-label="The Boy\'s colors">' + choice('own', 'His own', "The game's colors") + choice('badBoy', "Bad Boy's", 'The colors of Bad Boy, his double') + choice('mine', 'Own', 'Pick each color below') + '</div>' +
        '<div class="pty-swatches">' + now.map((c, i) => `<input type="color" class="pty-swatch" data-pty-color="${i}" data-key="color${i}" value="${hexOf(c)}" aria-label="Color ${i + 1}" title="Color ${i + 1}"${off(open)}>`).join('') + '</div>' +
        `<p class="pty-hint">${open ? 'One set for the whole game. Every weapon keeps its own colors; a dark room still darkens him.' : 'Vanilla keeps his colors. Default and Custom change them.'}</p>`;
}

function formPage(v: View): string {
    const m = v.setup.members[v.sel], c = can(v), seg = (role: string, label: string, tip: string) =>
        `<button type="button" class="pty-seg-btn${m.role === role ? ' is-sel' : ''}" data-pty-role="${role}" data-key="role${role}" aria-pressed="${m.role === role}" title="${tip}"${off(c.roles)}>${label}</button>`;
    const isBoy = m.role === 'boy', bodyOpen = isBoy ? c.boyBody : c.dogBody;
    const locked = isBoy ? 'Other bodies for the Boy take much new code: only Custom has them.' : "Vanilla keeps the game's Dog forms. Default and Custom change them.";
    return '<div class="pty-row"><span class="pty-label">Role</span><div class="pty-seg" role="group" aria-label="Role">' +
        seg('boy', 'Boy', 'Opens chests, talks to people, uses weapons') + seg('dog', 'Dog', 'Sniffs out ingredients, bites') + '</div></div>' +
        `<p class="pty-hint">${isBoy ? 'Talks, opens chests and uses weapons.' : 'Sniffs out ingredients and bites. Does not talk or open chests.'}</p>` +
        (isBoy ? colorsHtml(v) : '') +
        `<h4 class="pty-h4">Body in ${ACTS[v.act].name}</h4>` +
        (bodyOpen
            ? `<input class="pty-input" id="pty-search" data-key="search" type="text" placeholder="Filter bodies…" aria-label="Filter bodies" autocomplete="off" spellcheck="false" value="${esc(v.query)}">` +
              `<div id="pty-forms">${formListHtml(v)}</div>`
            : `<p class="pty-hint">${locked}</p>`);
}

const LABEL: Record<Button, string> = { b: 'B', a: 'A', y: 'Y', x: 'X', l: 'L', r: 'R', select: 'Select', start: 'Start' };

/** The button player 2 comes in with: Start when none is set (model/two-players.ts). */
export const joinButton = (v: View): string => LABEL[BUTTONS.find((b) => v.setup.members[1].buttons[b] === 'join') ?? 'start'];

/** A pad drawn from plain shapes; a button that does something is filled. */
function padSvg(m: PartySetup['members'][number]): string {
    const on = (b: Button) => `class="pty-key${m.buttons[b] === 'none' ? '' : ' is-on'}" data-pty-key="${b}"`;
    const face = (b: Button, x: number, y: number) => `<g ${on(b)}><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 4}">${LABEL[b]}</text></g>`;
    const bar = (b: Button, x: number, y: number, w: number, h: number) => `<g ${on(b)}><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/><text x="${x + w / 2}" y="${y + h / 2 + 3.5}">${LABEL[b]}</text></g>`;
    return '<svg class="pty-padsvg" viewBox="0 -8 300 146" aria-hidden="true">' + bar('l', 40, -6, 66, 18) + bar('r', 194, -6, 66, 18) +
        '<rect class="pty-shell" x="4" y="16" width="292" height="118" rx="59"/>' +
        '<path class="pty-dpad" d="M54 50h16v17h17v16H70v17H54V83H37V67h17z"/>' +
        bar('select', 104, 78, 42, 16) + bar('start', 152, 78, 42, 16) +
        face('x', 236, 48) + face('y', 209, 75) + face('a', 263, 75) + face('b', 236, 102) + '</svg>';
}

function buttonsPage(v: View): string {
    if (!isHuman(v.setup, v.sel)) return '<div class="pty-empty">The AI plays this one, so there is no pad. Raise the number of players to give it one.</div>';
    const m = v.setup.members[v.sel], open = can(v).buttons;
    return (open ? '' : '<p class="pty-hint">The game\'s buttons. Custom changes them.</p>') + padSvg(m) + '<div class="pty-keys">' + BUTTONS.map((b) =>
        `<label class="pty-keylabel" for="pty-key-${b}">${LABEL[b]}</label><select class="pty-select" id="pty-key-${b}" data-key="key${b}" data-pty-button="${b}"${off(open)}>` +
        Object.entries(ACTIONS).map(([id, name]) => `<option value="${id}"${m.buttons[b] === id ? ' selected' : ''}>${esc(name)}</option>`).join('') + '</select>').join('') + '</div>';
}

/** The menus as the game draws a ring: around whoever opens it. */
function ringsPage(v: View): string {
    const m = v.setup.members[v.sel], open = can(v).rings;
    return `<p class="pty-hint">${open ? 'Click a menu to allow or lock it.' : 'Every menu, as in the game. Custom locks them.'}</p><div class="pty-ring"><div class="pty-ringcenter">` + sprite(v, m.forms[v.act]) + '</div>' +
        RING_IDS.map((r, k) => {
            const on = m.rings.includes(r), icon = v.index?.rings[r];
            return `<button type="button" class="pty-ringitem pty-at-${k}${on ? ' is-on' : ''}" data-pty-ring="${r}" data-key="ring${r}" aria-pressed="${on}" title="${RINGS[r]}: ${on ? 'allowed' : 'locked'}"${off(open)}>` +
                (icon ? `<img src="${icon}" alt="">` : '') + `<span>${RINGS[r]}</span></button>`;
        }).join('') + '</div>';
}

/** The right panel: the selected character. */
export function sideHtml(v: View): string {
    const tab = (id: Page, label: string) => `<button type="button" role="tab" class="pty-tab${v.page === id ? ' is-sel' : ''}" data-pty-page="${id}" data-key="page${id}" aria-selected="${v.page === id}">${label}</button>`;
    return `<div class="pty-sidehead">${badge(v, v.sel)}<b>${who(v, v.sel)}</b></div>` +
        '<div class="pty-tabs" role="tablist" aria-label="What to set">' + tab('form', 'Character') + tab('buttons', 'Buttons') + tab('rings', 'Ring Menus') + '</div>' +
        '<div class="pty-page">' + (v.page === 'form' ? formPage(v) : v.page === 'buttons' ? buttonsPage(v) : ringsPage(v)) + '</div>';
}
