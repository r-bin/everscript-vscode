// Ownership: the HTML of the Party tab's left bar: what to play (cards), the rule set, and the settings in groups.
// It draws ../model/settings.ts and knows no setting by name; party-tab.dom.ts handles the clicks (data-pty-*).

import { PRESETS, presetOf, RULE_SETS, RULE_SET_IDS } from '../model/setup';
import type { FormId } from '../model/setup';
import { apart, APART_TEXT, apartIdle, cardOf, changedIn, groupsOf, isChanged, isSwitch, ruleSetLine, settingsIn } from '../model/settings';
import type { GroupId, Setting } from '../model/settings';
import { uiIconSvg } from '../../../../core/webview/ui/icons';
import { esc, formOf } from './party-view.dom';
import type { View } from './party-view.dom';

/** The act whose bodies the cards show: the first where a creature stands in for the Dog. */
const CARD_ACT = 1;

const CHANGED = '<span class="pty-moddot"></span><span class="pty-sr">(changed)</span>';

/** All texts lie on top of each other and only `now` shows, so the longest gives the height: picking another moves nothing below. */
function effectHtml(id: string, texts: string[], now: number, cls = ''): string {
    return `<span class="pty-effect${cls}" id="${id}">` +
        texts.map((t, k) => `<span${k === now ? ' class="is-now"' : ' aria-hidden="true"'}>${esc(t)}</span>`).join('') + '</span>';
}

function picture(v: View, id: FormId): string {
    const f = formOf(v, id);
    return f ? `<img class="pty-sprite" src="${f.uri}" alt="">` : uiIconSvg('characters');
}

function cardsHtml(v: View): string {
    const s = v.setup, card = cardOf(s), exact = presetOf(s);
    const cards = PRESETS.map((p) => {
        const on = p.id === card, art = p.make().members.map((m) => picture(v, m.forms[CARD_ACT])).join('');
        return `<button type="button" class="pty-card${on ? ' is-sel' : ''}" data-pty-card="${p.id}" data-key="card${p.id}" aria-pressed="${on}">` +
            `<span class="pty-card-art">${art}</span><span class="pty-card-name">${esc(p.name)}</span></button>`;
    }).join('');
    // The last text is for a party the picked card would put back.
    const texts = [...PRESETS.map((p) => p.tip), 'Changed by hand. Pick a card to put its characters back.'];
    const now = exact && exact === card ? PRESETS.findIndex((p) => p.id === card) : texts.length - 1;
    return '<section class="pty-group" aria-labelledby="pty-h-play"><h3 class="pty-h" id="pty-h-play">What do you want to play?</h3>' +
        `<div class="pty-cards" role="group" aria-labelledby="pty-h-play" aria-describedby="pty-e-play">${cards}</div>${effectHtml('pty-e-play', texts, now)}</section>`;
}

function ruleSetHtml(v: View): string {
    const s = v.setup;
    const sets = RULE_SET_IDS.map((id) =>
        `<button type="button" class="pty-seg-btn${id === s.ruleSet ? ' is-sel' : ''}" data-pty-ruleset="${id}" data-key="ruleset${id}" aria-pressed="${id === s.ruleSet}">${RULE_SETS[id].name}</button>`).join('');
    return '<section class="pty-group pty-setbox" aria-labelledby="pty-h-rules"><div class="pty-grouphead"><h3 class="pty-h" id="pty-h-rules">Rules</h3>' +
        `<div class="pty-seg pty-sets" role="group" aria-labelledby="pty-h-rules">${sets}</div></div>` +
        `<p class="pty-line" id="pty-ruleline">${esc(ruleSetLine(s))}</p></section>`;
}

const switchHtml = (state: 'on' | 'off' | 'some'): string => `<span class="pty-switch is-${state}" aria-hidden="true"></span>`;

function settingHtml(v: View, x: Setting): string {
    const s = v.setup, now = x.get(s), idle = x.idle?.when(s) ?? false, changed = isChanged(s, x);
    const texts = x.choices.map((c) => c.effect(c.value === now ? s : x.set(s, c.value, v.act)));
    const picked = x.choices.findIndex((c) => c.value === now);
    if (x.elsewhere) texts.push(x.elsewhere);
    if (x.idle) texts.push(x.idle.text);
    const shown = idle ? texts.length - 1 : picked < 0 ? x.choices.length : picked;
    const name = `<span class="pty-set-name" id="pty-n-${x.id}">${esc(x.label)}${changed ? CHANGED : ''}</span>`;
    const effect = effectHtml(`pty-e-${x.id}`, texts, shown);
    if (isSwitch(x)) {
        const on = now === 'on';
        return `<button type="button" class="pty-set pty-set-switch" role="switch" aria-checked="${on}" aria-labelledby="pty-n-${x.id}" aria-describedby="pty-e-${x.id}" ` +
            `data-pty-setting="${x.id}" data-pty-value="${on ? 'off' : 'on'}" data-key="set${x.id}"><span class="pty-set-head">${name}${switchHtml(on ? 'on' : 'off')}</span>${effect}</button>`;
    }
    const row = x.choices.map((c) =>
        `<button type="button" class="pty-seg-btn${c.value === now ? ' is-sel' : ''}" data-pty-setting="${x.id}" data-pty-value="${c.value}" data-key="set${x.id}${c.value}" aria-pressed="${c.value === now}">${esc(c.label)}</button>`).join('');
    return `<div class="pty-set" role="group" aria-labelledby="pty-n-${x.id}" aria-describedby="pty-e-${x.id}">${name}` +
        `<div class="pty-seg pty-choices${x.choices.length > 3 ? ' is-wide' : ''}">${row}</div>${effect}</div>`;
}

/** The two boys' master switch: on, off, or partly (then a click turns the rest on). */
function apartHtml(v: View): string {
    const state = apart(v.setup), idle = apartIdle(v.setup), order = ['on', 'some', 'off'] as const;
    return `<button type="button" class="pty-set pty-set-switch pty-master" role="checkbox" aria-checked="${state === 'some' ? 'mixed' : state === 'on'}" aria-labelledby="pty-n-apart" aria-describedby="pty-e-apart" ` +
        `data-pty-apart="1" data-key="apart"><span class="pty-set-head"><span class="pty-set-name" id="pty-n-apart">Everything separate</span>${switchHtml(state)}</span>` +
        effectHtml('pty-e-apart', order.map((k) => APART_TEXT[k]), order.indexOf(state)) + '</button>' +
        (idle ? `<p class="pty-line is-note">${esc(idle)}</p>` : '');
}

/** Under the master switch: what the boys have apart, and what goes with it. */
const ofApart = (x: Setting): boolean => x.id.startsWith('own-') || x.id === 'killmoney';
function groupHtml(v: View, id: GroupId, name: string): string {
    const n = changedIn(v.setup, id).length;
    return `<section class="pty-group" aria-labelledby="pty-h-${id}" data-pty-group="${id}"><div class="pty-grouphead"><h3 class="pty-h" id="pty-h-${id}">${esc(name)}</h3>` +
        `<span class="pty-changed">${n ? `<span class="pty-moddot"></span>${n} changed` : ''}</span>` +
        // aria-disabled, not disabled: the button keeps the focus after it was used.
        `<button type="button" class="pty-reset" data-pty-reset="${id}" data-key="reset${id}" aria-disabled="${!n}" aria-label="Reset ${esc(name)}" title="${n ? 'Put this group back' : 'Nothing changed here'}">${uiIconSvg('refresh')}</button></div>` +
        (id === 'boys' ? apartHtml(v) + `<div class="pty-singles">${settingsIn(id).filter(ofApart).map((x) => settingHtml(v, x)).join('')}</div>` : '') +
        settingsIn(id).filter((x) => !ofApart(x)).map((x) => settingHtml(v, x)).join('') +
        '</section>';
}

/** The left bar, the same controls under every rule set; *Two boys* comes last, so nothing above it moves when it appears. */
export const settingsHtml = (v: View): string =>
    cardsHtml(v) + ruleSetHtml(v) + groupsOf(v.setup).map((g) => groupHtml(v, g.id, g.name)).join('');
