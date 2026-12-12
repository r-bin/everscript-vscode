// Ownership: the Party tab's HTML: general settings (left), stage + 5-act strip (center),
// per-player settings (right), and build-notes popover. Pure string building with zero inline
// prose (explanations live in hover tooltips). party-tab.dom.ts owns state, palette-picker mounting, and events.

import { ACTIONS, ACTS, allowed, BOY_FORM, BUTTONS, DOG_FORMS, PARTNER_BUTTONS, PRESETS, presetOf, RINGS, RING_IDS, RULE_SETS, RULE_SET_IDS, RULES, VANILLA_DOG, VANILLA_RULES } from '../model/setup';
import type { Action, Allowed, Button, FormId, PartyRules, PartySetup, Ring } from '../model/setup';
import { assess } from '../model/assess';
import type { Level, Note } from '../model/assess';
import type { PartyForm, PartyIndex } from '../model/pictures';

export type Page = 'form' | 'colors' | 'buttons' | 'rings';
export interface View { setup: PartySetup; index: PartyIndex | null; sel: number; act: number; page: Page; query: string }

export const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const formOf = (v: View, id: FormId): PartyForm | null => v.index?.forms.find((f) => f.id === id) ?? null;
const formName = (v: View, id: FormId): string => formOf(v, id)?.name ?? (id === 'boy' ? 'Boy' : (DOG_FORMS.find((f) => id === 'dog:' + f.form)?.name ?? 'Creature #' + id.slice(5)));
const who = (i: number): string => 'Player ' + (i + 1);
const badge = (i: number): string => `<span class="pty-pad pty-pad-${i + 1}">P${i + 1}</span>`;
const can = (v: View): Allowed => allowed(v.setup.ruleSet);
const off = (yes: boolean): string => (yes ? '' : ' disabled');

function sprite(v: View, memberIdx: number, actIdx: number): string {
    const m = v.setup.members[memberIdx];
    const id = m.forms[actIdx];
    const f = formOf(v, id);
    if (!f) return '<span class="pty-nosprite" aria-hidden="true">?</span>';
    const hasRecolor = (m.role === 'boy' && !!v.setup.boyColors) || (m.role === 'dog' && !!v.setup.dogColors[actIdx]) || (memberIdx === 1 && !!v.setup.dogColors[actIdx]);
    return `<img class="pty-sprite" src="${f.uri}" alt=""${hasRecolor && f.indexed ? ` data-pty-recolor="${memberIdx}:${actIdx}"` : ''}>`;
}

/** Allowed tabs in the right bar for the current rule set and selected player. */
export function tabsFor(v: View): Page[] {
    const c = can(v), m = v.setup.members[v.sel];
    if (c.roles || c.buttons || c.rings) return ['form', 'colors', 'buttons', 'rings'];
    return m.role === 'boy' ? ['colors'] : ['form', 'colors'];
}

export function normalizePage(v: View): Page {
    const tabs = tabsFor(v);
    return tabs.includes(v.page) ? v.page : tabs[0];
}

/** The party standing in a room of the picked act. */
export function stageHtml(v: View): string {
    const scene = v.index?.scenes[v.act];
    return (scene ? `<img class="pty-scene" src="${scene.uri}" alt="">` : '') +
        `<span class="pty-place">${esc(ACTS[v.act].label + ' · ' + (scene?.room ?? ACTS[v.act].name))}</span>` +
        '<div class="pty-cast">' + [0, 1].map((i) => {
            const id = v.setup.members[i].forms[v.act];
            return `<button type="button" class="pty-actor${i === v.sel ? ' is-sel' : ''}" data-pty-member="${i}" data-key="actor${i}" aria-pressed="${i === v.sel}" title="${esc(who(i) + ': ' + formName(v, id))}">` +
                sprite(v, i, v.act) +
                `<span class="pty-actor-tag">${badge(i)}<span class="pty-actor-name">${esc(formName(v, id))}</span></span>` +
                '</button>';
        }).join('') + '</div>';
}

/** The 5 acts at the bottom of the center panel, showing P2's body in each act. */
export function actsHtml(v: View): string {
    const p2 = v.setup.members[1];
    return '<div class="pty-actstrip" role="group" aria-label="Acts">' + ACTS.map((a, k) => {
        const id = p2.forms[k];
        const mod = id !== VANILLA_DOG[k] || !!v.setup.dogColors[k];
        return `<button type="button" class="pty-actcard${k === v.act ? ' is-sel' : ''}" data-pty-act="${k}" data-key="act${k}" aria-pressed="${k === v.act}" title="${esc(`${a.label} (${a.name}): ${formName(v, id)}`)}">` +
            `<span class="pty-acthead"><span class="pty-actlabel">${a.label}</span>${mod ? '<span class="pty-moddot" title="Customized"></span>' : ''}</span>` +
            `<span class="pty-pic">${sprite(v, 1, k)}</span>` +
            `<span class="pty-name">${esc(formName(v, id))}</span>` +
            `<span class="pty-actname">${a.name}</span>` +
            '</button>';
    }).join('') + '</div>';
}

const RULE_SUMMARIES = {
    loot: { label: 'Loot', names: RULES, tip: 'Who can open gourds, pots, and chests' },
    rings: { label: 'Ring menus', names: RULES, tip: 'Whose ring menu the Y button opens' },
    partner: { label: 'Partner X', names: PARTNER_BUTTONS, tip: "What pressing the partner's ring button (X) does" },
} as const;

const SELECTS: Partial<Record<Action, [label: string, tip: string]>> = {
    camera: ['Takes camera', 'The camera and door transitions go to your character'],
    ai: ['Hands to AI', 'Hands your character to the AI; press again to take control back'],
    none: ['Nothing', 'Select does nothing; the camera stays put'],
};

type Speed = 'body' | 'walk' | 'boy';
const SPEEDS: Record<Speed, [label: string, tip: string]> = {
    body: ["Body's", 'Walks and runs scaled to the chosen body'],
    walk: ['No run', 'Walks at the body speed; running gives no extra speed'],
    boy: ["Boy's", 'Uses the Boy speed regardless of body'],
};

function ruleSegHtml(id: string, title: string, tip: string, choices: [value: string, label: string, tip: string][], now: string, data: string): string {
    return `<div class="pty-rule"><span class="pty-label" title="${esc(tip)}">${esc(title)}</span><div class="pty-seg" role="group" aria-label="${esc(title)}">` +
        choices.map(([value, label, ctip]) => `<button type="button" class="pty-seg-btn${value === now ? ' is-sel' : ''}" ${data}="${esc(value)}" data-key="rule${id}${value}" aria-pressed="${value === now}" title="${esc(ctip)}">${esc(label)}</button>`).join('') +
        '</div></div>';
}

function ruleSelectHtml(id: string, title: string, tip: string, choices: [value: string, label: string][], now: string, attr: string): string {
    return `<div class="pty-field"><label class="pty-label" for="pty-r-${id}" title="${esc(tip)}">${esc(title)}</label>` +
        `<select class="pty-select" id="pty-r-${id}" ${attr}="1" data-key="rule${id}">` +
        choices.map(([val, label]) => `<option value="${esc(val)}"${val === now ? ' selected' : ''}>${esc(label)}</option>`).join('') +
        '</select></div>';
}

/** Left bar: Rule set, preset, and rules (clean summary in Vanilla/Default, interactive controls in Custom). */
export function rulesHtml(v: View): string {
    const s = v.setup, open = can(v).rules;
    const sets = RULE_SET_IDS.map((id) => `<button type="button" class="pty-seg-btn${id === s.ruleSet ? ' is-sel' : ''}" data-pty-ruleset="${id}" data-key="ruleset${id}" aria-pressed="${id === s.ruleSet}" title="${esc(RULE_SETS[id].tip)}">${RULE_SETS[id].name}</button>`).join('');
    const curPreset = presetOf(s) ?? '';
    const presetOpts = `<option value="">Custom</option>` + PRESETS.map((p) => {
        const dis = !p.sets.includes(s.ruleSet) ? ' disabled' : '';
        const sel = curPreset === p.id ? ' selected' : '';
        return `<option value="${p.id}" title="${esc(p.tip)}"${dis}${sel}>${esc(p.name)}</option>`;
    }).join('');
    const header = '<h3 class="pty-h">Rule Set</h3>' +
        `<div class="pty-seg pty-sets" role="group" aria-label="Rule Set">${sets}</div>` +
        `<div class="pty-field pty-preset-row"><label class="pty-label" for="pty-preset" title="Quick party configuration">Preset</label>` +
        `<select class="pty-select" id="pty-preset" data-key="preset">${presetOpts}</select></div>` +
        `<h3 class="pty-h">Rules</h3>`;

    const select = s.members[0].buttons.select;
    if (!open) {
        const selectLabel = SELECTS[select]?.[0] ?? ACTIONS[select];
        const kv = (label: string, val: string, tip: string, changed = false) =>
            `<div class="pty-kv" title="${esc(tip)}"><span class="pty-kv-k">${esc(label)}</span><span class="pty-kv-v${changed ? ' is-changed' : ''}">${esc(val)}</span></div>`;
        return header + '<div class="pty-kvlist">' +
            kv('Select', selectLabel, SELECTS[select]?.[1] ?? '', select !== 'camera') +
            kv(RULE_SUMMARIES.partner.label, PARTNER_BUTTONS[s.rules.partner], RULE_SUMMARIES.partner.tip, s.rules.partner !== VANILLA_RULES.partner) +
            kv('Start + dir', s.walkOn ? 'Leaves' : 'Swaps', 'Player 2 Start while moving', s.walkOn) +
            kv(RULE_SUMMARIES.loot.label, RULES[s.rules.loot], RULE_SUMMARIES.loot.tip) +
            kv(RULE_SUMMARIES.rings.label, RULES[s.rules.rings], RULE_SUMMARIES.rings.tip) +
            kv('Off-screen', s.leash ? 'Walk back' : 'Keep', 'Behavior when a player walks off screen') +
            '</div>';
    }

    const speed: Speed = !s.bodySpeed ? 'boy' : s.bodyRuns ? 'body' : 'walk';
    const hasCustomBoyBody = s.members.some((m) => m.role === 'boy' && m.forms.some((f) => f !== BOY_FORM));
    return header +
        ruleSelectHtml('select', 'Select', 'What Select does on both controllers', (Object.keys(SELECTS) as Action[]).map((a) => [a, SELECTS[a]![0]]), SELECTS[select] ? select : 'camera', 'data-pty-select-menu') +
        ruleSelectHtml('partner', 'Partner X', RULE_SUMMARIES.partner.tip, (Object.keys(PARTNER_BUTTONS) as (keyof typeof PARTNER_BUTTONS)[]).map((k) => [k, PARTNER_BUTTONS[k]]), s.rules.partner, 'data-pty-partner-menu') +
        ruleSegHtml('walk', 'Start + dir', 'Player 2 pressing Start while moving', [
            ['off', 'Swaps', 'Swaps characters; hold Start to leave'],
            ['on', 'Leaves', 'Leaves at once and lets the Dog walk on'],
        ], s.walkOn ? 'on' : 'off', 'data-pty-walk') +
        ruleSegHtml('loot', 'Loot', RULE_SUMMARIES.loot.tip, [
            ['role', 'Role', 'Whoever plays the Boy loots'],
            ['player', 'P1', 'Only Player 1 loots'],
            ['everyone', 'Both', 'Both players can loot'],
        ], s.rules.loot, 'data-pty-rule-loot') +
        ruleSegHtml('rings', 'Rings', RULE_SUMMARIES.rings.tip, [
            ['role', 'Role', 'Ring of the character played'],
            ['player', 'P1/P2', "P1 gets Boy's, P2 gets Dog's"],
            ['everyone', "Boy's", "Both open the Boy's rings"],
        ], s.rules.rings, 'data-pty-rule-rings') +
        ruleSegHtml('leash', 'Off-screen', 'What happens when a player leaves the screen', [
            ['off', 'Keep', 'Keep control off-screen'],
            ['on', 'Walk back', 'AI walks the player back on screen'],
        ], s.leash ? 'on' : 'off', 'data-pty-leash') +
        (hasCustomBoyBody
            ? ruleSegHtml('speed', 'Body speed', 'Movement speed when wearing another body', (Object.keys(SPEEDS) as Speed[]).map((k) => [k, SPEEDS[k][0], SPEEDS[k][1]]), speed, 'data-pty-speed')
            : '');
}

const LEVEL: Record<Level, string> = { problem: "Won't play", code: 'New code', data: 'Table change', vanilla: 'In the game' };
export const notesOf = (v: View): Note[] => assess(v.setup, (id) => formOf(v, id));
export const leftOut = (v: View): number => notesOf(v).filter((n) => n.play === false).length;

export function infoPopHtml(v: View): string {
    const notes = notesOf(v);
    return '<div class="pty-pophead"><span>ROM Notes</span><button type="button" class="pty-mini-btn" id="pty-info-close" title="Close">✕</button></div>' +
        '<ul class="pty-notelist">' + notes.map((n) =>
            `<li class="pty-note"><span class="pty-level pty-level-${n.level}">${LEVEL[n.level]}</span><span>` +
            (n.member === null ? '' : `<button type="button" class="pty-link" data-pty-member="${n.member}">${who(n.member)}</button> `) +
            esc(n.text) + (n.play === undefined ? '' : ` <span class="pty-inplay${n.play ? ' is-in' : ''}">${n.play ? 'In ROM' : 'Left out'}</span>`) +
            (n.doc ? ` <code class="pty-doc">${esc(n.doc)}</code>` : '') + '</span></li>').join('') + '</ul>';
}

/** The bodies to pick from; apart from the search box so typing keeps focus. */
export function formListHtml(v: View): string {
    const forms = v.index?.forms ?? [], q = v.query.trim().toLowerCase(), cur = v.setup.members[v.sel].forms[v.act];
    const isDog = v.setup.members[v.sel].role === 'dog';
    const hits = forms.filter((f) => !q || f.name.toLowerCase().includes(q) || f.tag === q || f.tag === '#' + q);
    if (!hits.length) return '<div class="pty-empty">' + (forms.length ? 'No body matches.' : 'Load a ROM to see the bodies.') + '</div>';
    const groups: [label: string, list: PartyForm[]][] = isDog
        ? [
            ['Dog Forms', hits.filter((f) => f.id.startsWith('dog:'))],
            ['Creatures', hits.filter((f) => f.group === 'Creatures')],
            ['People', [...hits.filter((f) => f.id === BOY_FORM), ...hits.filter((f) => f.group === 'People')]],
        ]
        : [
            ['Party', hits.filter((f) => f.group === 'Party')],
            ['Creatures', hits.filter((f) => f.group === 'Creatures')],
            ['People', hits.filter((f) => f.group === 'People')],
        ];
    return groups.map(([label, list]) => (list.length
        ? `<h4 class="pty-h4">${label}</h4><div class="pty-forms">` + list.map((f) =>
            `<button type="button" class="pty-form${f.id === cur ? ' is-sel' : ''}" data-pty-form="${f.id}" data-key="form${f.id}" aria-pressed="${f.id === cur}" title="${esc(f.name + (f.tag ? ' ' + f.tag : ''))}">` +
            `<span class="pty-pic"><img class="pty-sprite" src="${f.uri}" alt=""></span><span class="pty-name">${esc(f.name)}</span></button>`).join('') + '</div>'
        : '')).join('');
}

function formPage(v: View): string {
    const m = v.setup.members[v.sel], c = can(v), isBoy = m.role === 'boy';
    const seg = (role: string, label: string, tip: string) =>
        `<button type="button" class="pty-seg-btn${m.role === role ? ' is-sel' : ''}" data-pty-role="${role}" data-key="role${role}" aria-pressed="${m.role === role}" title="${tip}">${label}</button>`;
    const vanillaForm = isBoy ? BOY_FORM : VANILLA_DOG[v.act];
    const isMod = m.forms[v.act] !== vanillaForm;
    return (c.roles
        ? '<div class="pty-row"><span class="pty-label" title="Role decides who loots, talks, and sniffs">Role</span><div class="pty-seg" role="group" aria-label="Role">' +
          seg('boy', 'Boy', 'Talks, opens chests, and uses weapons') + seg('dog', 'Dog', 'Sniffs ingredients and bites') + '</div></div>'
        : '') +
        `<div class="pty-row"><h4 class="pty-h4">${isBoy ? 'Body' : `${ACTS[v.act].label} · ${ACTS[v.act].name}`}</h4>` +
        (isMod ? '<button type="button" class="pty-mini-btn" data-pty-reset-body="1" title="Reset body to vanilla">Reset</button>' : '') +
        '</div>' +
        `<input class="pty-input" id="pty-search" data-key="search" type="text" placeholder="Filter bodies…" aria-label="Filter bodies" autocomplete="off" spellcheck="false" value="${esc(v.query)}">` +
        `<div id="pty-forms">${formListHtml(v)}</div>`;
}

function colorsPage(v: View): string {
    const m = v.setup.members[v.sel];
    const title = m.role === 'boy' ? 'Colors' : `${ACTS[v.act].label} Colors`;
    const tip = m.role === 'boy' ? 'Body colors 1–11 apply across all equipped weapons' : `Colors 1–15 for ${ACTS[v.act].name}`;
    if (!v.index) return `<h4 class="pty-h4" title="${esc(tip)}">${title}</h4><div class="pty-empty">Load a ROM to theme characters.</div>`;
    return `<div class="pty-row"><h4 class="pty-h4" title="${esc(tip)}">${title}</h4></div><div id="pty-pal-mount"></div>`;
}

const LABEL: Record<Button, string> = { b: 'B', a: 'A', y: 'Y', x: 'X', l: 'L', r: 'R', select: 'Select', start: 'Start' };
export const joinButton = (v: View): string => LABEL[BUTTONS.find((b) => v.setup.members[1].buttons[b] === 'join') ?? 'start'];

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
    const m = v.setup.members[v.sel], open = can(v).buttons;
    return padSvg(m) + '<div class="pty-keys">' + BUTTONS.map((b) =>
        `<label class="pty-keylabel" for="pty-key-${b}">${LABEL[b]}</label><select class="pty-select" id="pty-key-${b}" data-key="key${b}" data-pty-button="${b}"${off(open)}>` +
        Object.entries(ACTIONS).map(([id, name]) => `<option value="${id}"${m.buttons[b] === id ? ' selected' : ''}>${esc(name)}</option>`).join('') + '</select>').join('') + '</div>';
}

function ringsPage(v: View): string {
    const m = v.setup.members[v.sel], open = can(v).rings;
    return '<div class="pty-ring"><div class="pty-ringcenter">' + sprite(v, v.sel, v.act) + '</div>' +
        RING_IDS.map((r, k) => {
            const on = m.rings.includes(r), icon = v.index?.rings[r];
            return `<button type="button" class="pty-ringitem pty-at-${k}${on ? ' is-on' : ''}" data-pty-ring="${r}" data-key="ring${r}" aria-pressed="${on}" title="${RINGS[r]}: ${on ? 'allowed' : 'locked'}"${off(open)}>` +
                (icon ? `<img src="${icon}" alt="">` : '') + `<span>${RINGS[r]}</span></button>`;
        }).join('') + '</div>';
}

const PAGE_LABEL: Record<Page, string> = { form: 'Body', colors: 'Colors', buttons: 'Buttons', rings: 'Rings' };

/** Right bar: player switcher + rule-set-appropriate tabs. */
export function sideHtml(v: View): string {
    const tabs = tabsFor(v), active = normalizePage(v);
    const custom = can(v).roles;
    const players = '<div class="pty-seg pty-players" role="group" aria-label="Selected player">' + [0, 1].map((i) => {
        const role = v.setup.members[i].role === 'boy' ? 'Boy' : 'Dog';
        return `<button type="button" class="pty-seg-btn${v.sel === i ? ' is-sel' : ''}" data-pty-member="${i}" data-key="sidep${i}" aria-pressed="${v.sel === i}">${badge(i)}<span>${role}</span></button>`;
    }).join('') + '</div>';
    const tabBar = tabs.length > 1
        ? '<div class="pty-tabs" role="tablist" aria-label="Player settings">' + tabs.map((id) => {
            const label = id === 'form' && custom ? 'Character' : PAGE_LABEL[id];
            return `<button type="button" role="tab" class="pty-tab${active === id ? ' is-sel' : ''}" data-pty-page="${id}" data-key="page${id}" aria-selected="${active === id}">${label}</button>`;
        }).join('') + '</div>'
        : '';
    const body = active === 'form' ? formPage(v) : active === 'colors' ? colorsPage(v) : active === 'buttons' ? buttonsPage(v) : ringsPage(v);
    return `<div class="pty-sidehead">${players}</div>${tabBar}<div class="pty-page">${body}</div>`;
}
