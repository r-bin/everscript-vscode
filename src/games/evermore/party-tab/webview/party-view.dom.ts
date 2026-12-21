// Ownership: the Party tab's HTML: general settings (left), fixed-anchor stage + 2-row grid board
// (center), per-player settings (right), and build-notes popover. Pure string building with zero
// inline prose and identical UI across rule sets. party-tab.dom.ts owns state, shared pickers, and events.

import { ACTIONS, ACTS, BOY_FORM, BUTTONS, DOG_FORMS, oneBody, OWN, PARTNER_BUTTONS, PRESETS, presetOf, RINGS, RING_IDS, RULE_SETS, RULE_SET_IDS, VANILLA_DOG } from '../model/setup';
import type { Action, Button, FormId, Own, PartyRules, PartySetup, Ring } from '../model/setup';

/** The two boys' splits: label and tooltip (docs/2p/two-boys.md). */
const OWN_LABELS: Readonly<Record<Own, [string, string]>> = {
    ring: ['Alchemy ring', "Each boy puts his own formulas on his alchemy ring at an alchemist, and whoever's player talks to the alchemist chooses; a formula on one boy's ring cannot go on the other's. Both know the same formulas. The second boy's ring starts empty; only player 1's boy's is saved"],
    ingredients: ['Ingredients', "Each boy has his own ingredients: what his chests, gourds and shops give him, and what his formulas cost. The second boy starts with none; only player 1's boy's are saved"],
    consumables: ['Consumables', "Each boy has his own petals, nectar, honey and the rest: what his chests and shops give him, and what he uses in his ring. The second boy starts with none; only player 1's boy's are saved"],
    weapon: ['Weapon', "Each boy holds his own weapon, chosen in the weapons ring his player opens; neither can take the one the other holds, only the Bone Crusher may be in both hands. The ring shows a face on each boy's weapon. The Bazooka is player 1's boy's; the second boy's strikes add his weapon's power to the Dog's attack. He holds the bone after a load"],
};
import { assess } from '../model/assess';
import type { Level, Note } from '../model/assess';
import type { PartyForm, PartyIndex } from '../model/pictures';

export type Page = 'form' | 'colors' | 'buttons' | 'rings';
export interface View { setup: PartySetup; index: PartyIndex | null; sel: number; act: number; page: Page }

export const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const formOf = (v: View, id: FormId): PartyForm | null => v.index?.forms.find((f) => f.id === id) ?? null;
const formName = (v: View, id: FormId): string => formOf(v, id)?.name ?? (id === 'boy' ? 'Boy' : (DOG_FORMS.find((f) => id === 'dog:' + f.form)?.name ?? 'Creature #' + id.slice(5)));
const who = (i: number): string => 'Player ' + (i + 1);
const badge = (i: number): string => `<span class="pty-pad pty-pad-${i + 1}">P${i + 1}</span>`;

/** Whether member `i` reads/writes `setup.boyColors` (`false` means `setup.dogColors`). */
export const usesBoyColors = (s: PartySetup, i: number): boolean =>
    s.members[i].role === 'boy' && (i === 0 || s.members[0].role !== 'boy');

function sprite(v: View, memberIdx: number, actIdx: number): string {
    const m = v.setup.members[memberIdx];
    const id = m.forms[actIdx];
    const f = formOf(v, id);
    if (!f) return '<span class="pty-nosprite" aria-hidden="true">?</span>';
    const hasRecolor = usesBoyColors(v.setup, memberIdx) ? !!v.setup.boyColors : !!v.setup.dogColors[actIdx];
    return `<img class="pty-sprite" src="${f.uri}" alt=""${hasRecolor && f.indexed ? ` data-pty-recolor="${memberIdx}:${actIdx}"` : ''}>`;
}

/** The party standing at fixed positions on the walkable clearing of the picked act. */
export function stageHtml(v: View): string {
    const scene = v.index?.scenes[v.act];
    return (scene ? `<img class="pty-scene" src="${scene.uri}" alt="">` : '') +
        `<span class="pty-place">${esc(ACTS[v.act].label + ' · ' + (scene?.room ?? ACTS[v.act].name))}</span>` +
        [0, 1].map((i) => {
            const id = v.setup.members[i].forms[v.act];
            return `<button type="button" class="pty-actor pty-actor-${i}${i === v.sel ? ' is-sel' : ''}" data-pty-member="${i}" data-key="actor${i}" aria-pressed="${i === v.sel}" title="${esc(who(i) + ': ' + formName(v, id))}">` +
                `<span class="pty-actor-art">${sprite(v, i, v.act)}</span>` +
                `<span class="pty-actor-tag">${badge(i)}<span class="pty-actor-name">${esc(formName(v, id))}</span></span>` +
                '</button>';
        }).join('');
}

/** Two-row grid board: a Boy with one body (`oneBody`) spans all 5 acts as one cell; otherwise 5 per-act cells. */
export function boardHtml(v: View): string {
    const head = ACTS.map((a, k) =>
        `<button type="button" class="pty-act${k === v.act ? ' is-sel' : ''}" data-pty-act="${k}" data-key="act${k}" aria-pressed="${k === v.act}">` +
        `<b>${a.label}</b><span>${a.name}</span></button>`).join('');
    const rows = [0, 1].map((i) => {
        const m = v.setup.members[i];
        const rowHead = `<button type="button" class="pty-who${i === v.sel ? ' is-sel' : ''}" data-pty-member="${i}" data-key="who${i}" aria-pressed="${i === v.sel}">` +
            `${badge(i)}<span><b>${who(i)}</b><small>${m.role === 'boy' ? 'Boy role' : 'Dog role'}</small></span></button>`;
        if (oneBody(v.setup, m)) {
            const id = m.forms[0];
            const mod = id !== BOY_FORM || (usesBoyColors(v.setup, i) ? !!v.setup.boyColors : v.setup.dogColors.some(Boolean));
            const sel = v.sel === i;
            return rowHead +
                `<button type="button" class="pty-cell pty-cell-span${sel ? ' is-sel' : ''}" data-pty-cell="${i}:${v.act}" data-key="cell${i}:0" aria-pressed="${sel}" title="${esc(`${who(i)}: ${formName(v, id)} (all acts)`)}">` +
                `<span class="pty-pic">${sprite(v, i, v.act)}</span>` +
                `<span class="pty-cell-label"><span class="pty-name">${esc(formName(v, id))}</span>${mod ? '<span class="pty-moddot" title="Customized"></span>' : ''}</span>` +
                '</button>';
        }
        const own = (k: number) => (m.role === 'boy' ? BOY_FORM : VANILLA_DOG[k]);
        return rowHead + m.forms.map((id, k) => {
            const mod = id !== own(k) || (usesBoyColors(v.setup, i) ? !!v.setup.boyColors : !!v.setup.dogColors[k]);
            const sel = v.sel === i && k === v.act;
            return `<button type="button" class="pty-cell${sel ? ' is-sel' : ''}" data-pty-cell="${i}:${k}" data-key="cell${i}:${k}" aria-pressed="${sel}" title="${esc(`${who(i)} in ${ACTS[k].name}: ${formName(v, id)}`)}">` +
                `<span class="pty-pic">${sprite(v, i, k)}</span>` +
                `<span class="pty-cell-label"><span class="pty-name">${esc(formName(v, id))}</span>${mod ? '<span class="pty-moddot" title="Customized"></span>' : ''}</span>` +
                '</button>';
        }).join('');
    }).join('');
    return `<div class="pty-grid"><span></span>${head}${rows}</div>`;
}

const SELECTS: Partial<Record<Action, [label: string, tip: string]>> = {
    none: ['P1 camera only', 'Camera stays on Player 1; Select does not switch'],
    camera: ['Takes camera', 'Either player can pull the camera and doors to their character'],
    ai: ['Hands to AI', 'Hands your character to the AI; press again to take control back'],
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

/** Left bar: Rule set presets and rules (always identical and interactive across all rule sets). */
export function rulesHtml(v: View): string {
    const s = v.setup;
    const sets = RULE_SET_IDS.map((id) => `<button type="button" class="pty-seg-btn${id === s.ruleSet ? ' is-sel' : ''}" data-pty-ruleset="${id}" data-key="ruleset${id}" aria-pressed="${id === s.ruleSet}" title="${esc(RULE_SETS[id].tip)}">${RULE_SETS[id].name}</button>`).join('');
    const curPreset = presetOf(s) ?? '';
    const presetOpts = `<option value="">Custom</option>` + PRESETS.map((p) =>
        `<option value="${p.id}" title="${esc(p.tip)}"${curPreset === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    const select = s.members[0].buttons.select;
    const speed: Speed = !s.bodySpeed ? 'boy' : s.bodyRuns ? 'body' : 'walk';
    const hasCustomBoyBody = s.members.some((m) => m.role === 'boy' && m.forms.some((f) => f !== BOY_FORM));

    return '<h3 class="pty-h">Rule Set</h3>' +
        `<div class="pty-seg pty-sets" role="group" aria-label="Rule Set">${sets}</div>` +
        `<div class="pty-field pty-preset-row"><label class="pty-label" for="pty-preset" title="Quick party configuration">Preset</label>` +
        `<select class="pty-select" id="pty-preset" data-key="preset">${presetOpts}</select></div>` +
        `<h3 class="pty-h">Rules</h3>` +
        ruleSelectHtml('select', 'Select', 'What Select does on both controllers', (Object.keys(SELECTS) as Action[]).map((a) => [a, SELECTS[a]![0]]), SELECTS[select] ? select : 'none', 'data-pty-select-menu') +
        ruleSelectHtml('partner', 'Partner X', "What pressing the partner's ring button (X) does", (Object.keys(PARTNER_BUTTONS) as (keyof typeof PARTNER_BUTTONS)[]).map((k) => [k, PARTNER_BUTTONS[k]]), s.rules.partner, 'data-pty-partner-menu') +
        ruleSegHtml('onebody', 'Boy body', 'Whether a Boy wears the same body in every act', [
            ['on', 'All acts', 'One body for the Boy in every act'],
            ['off', 'Per act', 'The Boy wears a body of its own in each act, as the Dog does'],
        ], s.boyOneBody ? 'on' : 'off', 'data-pty-one-body') +
        ruleSegHtml('loot', 'Loot', 'Who can open gourds, pots, and chests', [
            ['role', 'Role', 'Whoever plays the Boy loots'],
            ['player', 'P1', 'Only Player 1 loots'],
            ['everyone', 'Both', 'Both players can loot'],
        ], s.rules.loot, 'data-pty-rule-loot') +
        ruleSegHtml('handover', 'Loot + Select', "Player 1's Select pressed right after opening a container, before the loot is decided", [
            ['on', 'Other', "The other character loots, as the game's own Select makes it: the Dog's empty pickup, so the game's glitches still work"],
            ['off', 'Opener', 'Whoever opened it loots, whatever Select did meanwhile'],
        ], s.lootHandOver ? 'on' : 'off', 'data-pty-loot-handover') +
        ruleSegHtml('rings', 'Rings', 'Whose ring menu the Y button opens', [
            ['role', 'Role', 'Ring of the character played'],
            ['player', 'P1/P2', "P1 gets Boy's, P2 gets Dog's"],
            ['everyone', "Boy's", "Both open the Boy's rings"],
        ], s.rules.rings, 'data-pty-rule-rings') +
        ruleSegHtml('leash', 'Off-screen', 'What happens when a player leaves the screen', [
            ['off', 'Keep', 'Keep control off-screen'],
            ['on', 'Walk back', 'AI walks the player back on screen'],
        ], s.leash ? 'on' : 'off', 'data-pty-leash') +
        ruleSegHtml('camera', 'Camera', 'Where the camera stays while both play', [
            ['boy', 'Boy', "As in the game: on player 1's character, also while the AI walks it (a button that takes the camera turns this off)"],
            ['auto', 'Auto', "Follows the leader: player 2's character while player 1 has handed the own to the AI; stays where a scene or a load put it"],
        ], s.camera, 'data-pty-camera') +
        (s.players > 1 && s.members.every((m) => m.role === 'boy')
            ? `<div class="pty-rule"><span class="pty-label" title="What each boy has his own of; off: both share it, as the game's one Boy">Own</span><div class="pty-seg" role="group" aria-label="Own">` +
              OWN.map((o) => `<button type="button" class="pty-seg-btn${s.own.includes(o) ? ' is-sel' : ''}" data-pty-own="${o}" data-key="own${o}" aria-pressed="${s.own.includes(o)}" title="${esc(OWN_LABELS[o][1])}">${esc(OWN_LABELS[o][0])}</button>`).join('') +
              '</div></div>'
            : '') +
        (hasCustomBoyBody
            ? ruleSegHtml('speed', 'Body speed', 'Movement speed when wearing another body', (Object.keys(SPEEDS) as Speed[]).map((k) => [k, SPEEDS[k][0], SPEEDS[k][1]]), speed, 'data-pty-speed')
            : '');
}

const LEVEL: Record<Level, string> = { problem: "Won't play", code: 'Code', data: 'Table', vanilla: 'Vanilla' };
export const notesOf = (v: View): Note[] => assess(v.setup, (id) => formOf(v, id));
export const leftOut = (v: View): number => notesOf(v).filter((n) => n.play === false).length;

function noteBullets(n: Note): string[] {
    if (n.bullets?.length) return n.bullets;
    return n.text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

function noteItemHtml(n: Note): string {
    const isLeftOut = n.play === false && n.level !== 'problem';
    const badgeCls = n.level === 'problem' ? 'problem' : isLeftOut ? 'out' : n.level;
    const badgeLabel = isLeftOut ? 'Left out' : LEVEL[n.level];
    const whoBtn = n.member === null
        ? ''
        : `<button type="button" class="pty-link pty-note-who" data-pty-member="${n.member}">${badge(n.member)}<span>${who(n.member)}</span></button>`;
    const tip = n.doc ? ` title="${esc(n.doc)}"` : '';
    const bullets = noteBullets(n).map((b) => `<li>${esc(b)}</li>`).join('');
    return `<li class="pty-note"${tip}>` +
        `<div class="pty-note-head"><span class="pty-level pty-level-${badgeCls}">${badgeLabel}</span>${whoBtn}</div>` +
        `<ul class="pty-note-bullets">${bullets}</ul>` +
        '</li>';
}

export function infoPopHtml(v: View): string {
    const notes = notesOf(v);
    const attention = notes.filter((n) => n.level === 'problem' || n.play === false);
    const included = notes.filter((n) => n.level !== 'problem' && n.play !== false);
    const section = (title: string, items: Note[]) => items.length
        ? `<div class="pty-pop-sec">${esc(title)}</div><ul class="pty-notelist">${items.map(noteItemHtml).join('')}</ul>`
        : '';
    return '<div class="pty-pophead"><span>Build Summary</span><button type="button" class="pty-mini-btn" id="pty-info-close" aria-label="Close" title="Close">✕</button></div>' +
        section('Needs attention', attention) +
        section(attention.length ? 'Included in ROM' : '', included);
}

function formPage(v: View): string {
    const m = v.setup.members[v.sel], allActs = oneBody(v.setup, m);
    const seg = (role: string, label: string, tip: string) =>
        `<button type="button" class="pty-seg-btn${m.role === role ? ' is-sel' : ''}" data-pty-role="${role}" data-key="role${role}" aria-pressed="${m.role === role}" title="${tip}">${label}</button>`;
    const actRow = allActs ? '' : `<div class="pty-row"><h4 class="pty-h4">${ACTS[v.act].label} · ${ACTS[v.act].name}</h4></div>`;
    return '<div class="pty-row"><span class="pty-label" title="Role decides who loots, talks, and sniffs">Role</span><div class="pty-seg" role="group" aria-label="Role">' +
        seg('boy', 'Boy', 'Talks, opens chests, and uses weapons') + seg('dog', 'Dog', 'Sniffs ingredients and bites') + '</div></div>' +
        actRow +
        '<div id="pty-char-mount" class="pty-mount"></div>';
}

function colorsPage(v: View): string {
    const m = v.setup.members[v.sel];
    const title = usesBoyColors(v.setup, v.sel) || oneBody(v.setup, m) ? 'Colors' : `${ACTS[v.act].label} Colors`;
    const tip = m.forms[v.act] === BOY_FORM
        ? 'Body colors 1–11 apply across all equipped weapons'
        : `Colors 1–15 for ${formName(v, m.forms[v.act])}`;
    if (!v.index) return `<h4 class="pty-h4" title="${esc(tip)}">${title}</h4><div class="pty-empty">Load a ROM to theme characters.</div>`;
    return `<div class="pty-row"><h4 class="pty-h4" title="${esc(tip)}">${title}</h4></div><div id="pty-pal-mount" class="pty-mount"></div>`;
}

const LABEL: Record<Button, string> = { b: 'B', a: 'A', y: 'Y', x: 'X', l: 'L', r: 'R', select: 'Select', start: 'Start' };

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
    const m = v.setup.members[v.sel];
    return padSvg(m) + '<div class="pty-keys">' + BUTTONS.map((b) =>
        `<label class="pty-keylabel" for="pty-key-${b}">${LABEL[b]}</label><select class="pty-select" id="pty-key-${b}" data-key="key${b}" data-pty-button="${b}">` +
        Object.entries(ACTIONS).map(([id, name]) => `<option value="${id}"${m.buttons[b] === id ? ' selected' : ''}>${esc(name)}</option>`).join('') + '</select>').join('') + '</div>';
}

function ringsPage(v: View): string {
    const m = v.setup.members[v.sel];
    return '<div class="pty-ring"><div class="pty-ringcenter">' + sprite(v, v.sel, v.act) + '</div>' +
        RING_IDS.map((r, k) => {
            const on = m.rings.includes(r), icon = v.index?.rings[r];
            return `<button type="button" class="pty-ringitem pty-at-${k}${on ? ' is-on' : ''}" data-pty-ring="${r}" data-key="ring${r}" aria-pressed="${on}" title="${RINGS[r]}: ${on ? 'allowed' : 'locked'}">` +
                (icon ? `<img src="${icon}" alt="">` : '') + `<span>${RINGS[r]}</span></button>`;
        }).join('') + '</div>';
}

const PAGES: readonly [Page, string][] = [['form', 'Character'], ['colors', 'Colors'], ['buttons', 'Buttons'], ['rings', 'Rings']];

/** Right bar: player switcher + all 4 tabs (always identical across rule sets). */
export function sideHtml(v: View): string {
    const players = '<div class="pty-seg pty-players" role="group" aria-label="Selected player">' + [0, 1].map((i) => {
        const role = v.setup.members[i].role === 'boy' ? 'Boy' : 'Dog';
        return `<button type="button" class="pty-seg-btn${v.sel === i ? ' is-sel' : ''}" data-pty-member="${i}" data-key="sidep${i}" aria-pressed="${v.sel === i}">${badge(i)}<span>${role}</span></button>`;
    }).join('') + '</div>';
    const tabBar = '<div class="pty-tabs" role="tablist" aria-label="Player settings">' + PAGES.map(([id, label]) =>
        `<button type="button" role="tab" class="pty-tab${v.page === id ? ' is-sel' : ''}" data-pty-page="${id}" data-key="page${id}" aria-selected="${v.page === id}">${label}</button>`).join('') + '</div>';
    const body = v.page === 'form' ? formPage(v) : v.page === 'colors' ? colorsPage(v) : v.page === 'buttons' ? buttonsPage(v) : ringsPage(v);
    return `<div class="pty-sidehead">${players}</div>${tabBar}<div class="pty-page">${body}</div>`;
}
