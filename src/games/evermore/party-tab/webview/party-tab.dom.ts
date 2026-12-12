// Ownership: the Party tab's page: the setup being edited, what is selected, and every event.
// The HTML comes from party-view.dom.ts, the pictures from the host (`partyIndex`, ../host.ts).
// State owned: `v` (the view), `undo` (the setup before the last preset).
// Bundled by tools/bundle-pages.mts as dist/webview/party-tab.js (global PartyTab); the radar page
// calls PartyTab.setupPartyTab(post, activeTab) inside its own script.

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import { ACTS, allowed, formsFor, partySize, PRESETS, presetOf, readSetup, ringsFor, TAB_PLAYERS, withRuleSet, withSelect } from '../model/setup';
import type { Action, Button, PartyRules, PartySetup, Ring, Role, RuleSet } from '../model/setup';
import { bgrOf, boardHtml, esc, formListHtml, hexOf, joinButton, leftOut, notesHtml, rulesHtml, sideHtml, stageHtml } from './party-view.dom';
import type { Page, View } from './party-view.dom';

const SIDE = { min: 280, max: 560, start: 340 };

function setupPartyTab(post: (msg: object) => void, activeTab: string): void {
    // A node-only harness (tests/memory/ui.test.js) runs the page script without a browser.
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.pty-pane');
    if (!pane || !pane.dataset || pane.dataset.ptyBound) return;
    pane.dataset.ptyBound = '1';
    const $ = (id: string) => document.getElementById(id)!;
    const v: View = { setup: readSetup(null), index: null, sel: 1, act: 1, page: 'form', query: '' };
    let undo: PartySetup | null = null, requested = false, loaded = false, noRom = '';

    function render(): void {
        if (!loaded) return;
        // The regions are rebuilt, so the control that had the focus gets it back by its key.
        const key = pane!.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset?.key : undefined;
        v.sel = Math.min(v.sel, partySize(v.setup) - 1);
        const presets = $('pty-preset') as HTMLSelectElement;
        // A preset the rule set does not allow cannot be picked.
        for (const o of Array.from(presets.options)) {
            const p = PRESETS.find((x) => x.id === o.value);
            o.disabled = !!p && !p.sets.includes(v.setup.ruleSet);
        }
        presets.value = presetOf(v.setup) ?? '';
        $('pty-undo').hidden = !undo;
        $('pty-stage').innerHTML = noRom
            ? `<div class="pty-empty">${esc(noRom)} <button type="button" class="pty-btn" id="pty-switch-rom">Switch ROM…</button></div>` : stageHtml(v);
        $('pty-board').innerHTML = boardHtml(v);
        $('pty-notes').innerHTML = notesHtml(v);
        $('pty-side').innerHTML = sideHtml(v);
        $('pty-rules').innerHTML = rulesHtml(v);
        recolor();
        if (key) pane!.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    }
    /** One line under the header about the ROM being built; empty hides it. */
    function status(text: string, error = false): void {
        const line = $('pty-status');
        line.textContent = text;
        line.hidden = !text;
        line.classList.toggle('is-err', error);
    }
    function changed(): void { post({ command: 'partySave', setup: v.setup }); render(); }

    /** The Boy's pictures in his colors: each of his own colors becomes the setup's (`data-pty-recolor`). */
    const recolored = new Map<string, string>();
    function recolor(): void {
        const to = v.setup.boyColors, from = v.index?.colors?.all;
        if (!to || !from) return;
        const rgb = (c: number) => parseInt(hexOf(c).slice(1), 16);
        // A picture may be drawn in any of his palettes: each one's color i becomes color i.
        const map = new Map(from.flatMap((palette) => palette.map((c, i) => [rgb(c), rgb(to[i])] as [number, number])));
        pane!.querySelectorAll<HTMLImageElement>('img[data-pty-recolor]').forEach((img) => {
            const key = img.src + '|' + to.join();
            const done = recolored.get(key);
            if (done) { img.src = done; return; }
            const source = img.src, picture = new Image();
            picture.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = picture.naturalWidth; canvas.height = picture.naturalHeight;
                const g = canvas.getContext('2d');
                if (!g) return;
                g.drawImage(picture, 0, 0);
                const data = g.getImageData(0, 0, canvas.width, canvas.height), px = data.data;
                for (let i = 0; i < px.length; i += 4) {
                    const now = map.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
                    if (now !== undefined && px[i + 3]) { px[i] = now >> 16; px[i + 1] = (now >> 8) & 255; px[i + 2] = now & 255; }
                }
                g.putImageData(data, 0, 0);
                const uri = canvas.toDataURL();
                recolored.set(key, uri);
                pane!.querySelectorAll<HTMLImageElement>('img[data-pty-recolor]').forEach((x) => { if (x.src === source) x.src = uri; });
            };
            picture.src = source;
        });
    }

    pane.addEventListener('click', (ev) => {
        const t = (ev.target as Element).closest<HTMLElement>('button, [data-pty-key]');
        if (!t || !loaded) return;
        const d = t.dataset, m = v.setup.members[v.sel];
        if (t.id === 'pty-switch-rom') post({ command: 'switchRom' });
        else if (t.id === 'pty-copy') post({ command: 'partyCopy', setup: v.setup });
        else if (t.id === 'pty-undo' && undo) { v.setup = undo; undo = null; changed(); }
        else if (d.ptyRuleset && d.ptyRuleset !== v.setup.ruleSet) { undo = v.setup; v.setup = withRuleSet(v.setup, d.ptyRuleset as RuleSet); changed(); }
        else if (d.ptyColors) {
            const sets = v.index?.colors;
            if (!sets) return;
            v.setup.boyColors = d.ptyColors === 'own' ? null : d.ptyColors === 'badBoy' ? [...sets.badBoy] : [...(v.setup.boyColors ?? sets.own)];
            changed();
        } else if (d.ptyRuleLoot || d.ptyRuleRings || d.ptyRulePartner) {
            const k: keyof PartyRules = d.ptyRuleLoot ? 'loot' : d.ptyRuleRings ? 'rings' : 'partner';
            Object.assign(v.setup.rules, { [k]: d.ptyRuleLoot ?? d.ptyRuleRings ?? d.ptyRulePartner });
            changed();
        } else if (d.ptySelect) { v.setup = withSelect(v.setup, d.ptySelect as Action); changed(); }
        else if (d.ptyLeash) { v.setup.leash = d.ptyLeash === 'on'; changed(); }
        else if (d.ptyWalk) { v.setup.walkOn = d.ptyWalk === 'on'; changed(); }
        else if (d.ptySpeed) { v.setup.bodySpeed = d.ptySpeed !== 'boy'; v.setup.bodyRuns = d.ptySpeed !== 'walk'; changed(); }
        else if (d.ptyMember) { v.sel = Number(d.ptyMember); render(); }
        else if (d.ptyAct) { v.act = Number(d.ptyAct); render(); }
        else if (d.ptyCell) { [v.sel, v.act] = d.ptyCell.split(':').map(Number); v.page = 'form'; render(); }
        else if (d.ptyPage) { v.page = d.ptyPage as Page; render(); }
        else if (d.ptyForm) { m.forms[v.act] = d.ptyForm; changed(); }
        else if (d.ptyRole && d.ptyRole !== m.role) { m.role = d.ptyRole as Role; m.forms = formsFor(m.role); m.rings = ringsFor(m.role); changed(); }
        else if (d.ptyRing) {
            const r = d.ptyRing as Ring;
            m.rings = m.rings.includes(r) ? m.rings.filter((x) => x !== r) : m.rings.concat(r);
            changed();
        } else if (d.ptyKey) $('pty-key-' + d.ptyKey).focus();
    });
    pane.addEventListener('change', (ev) => {
        const t = ev.target as HTMLSelectElement;
        if (t.id === 'pty-preset') {
            const p = PRESETS.find((x) => x.id === t.value), was = v.setup;
            if (!p) { render(); return; }
            // The party changes; the rule set, the rules, the buttons and the Boy's colors stay.
            undo = was;
            v.setup = withRuleSet({ ...p.make(), rules: was.rules, leash: was.leash, bodySpeed: was.bodySpeed, bodyRuns: was.bodyRuns, boyColors: was.boyColors }, was.ruleSet);
            v.setup.members.forEach((m, i) => { m.buttons = was.members[i].buttons; });
            changed();
        } else if (t.dataset.ptyColor && allowed(v.setup.ruleSet).boyColors && v.index?.colors) {
            const colors = [...(v.setup.boyColors ?? v.index.colors.own)];
            colors[Number(t.dataset.ptyColor)] = bgrOf(t.value);
            v.setup.boyColors = colors;
            changed();
        } else if (t.dataset.ptyButton) { v.setup.members[v.sel].buttons[t.dataset.ptyButton as Button] = t.value as Action; changed(); }
    });
    pane.addEventListener('input', (ev) => {
        const t = ev.target as HTMLInputElement;
        if (t.id === 'pty-search') { v.query = t.value; $('pty-forms').innerHTML = formListHtml(v); }
    });

    let started = '';
    bindExportButton('pty-play', (target, pick) => {
        if (!loaded || !v.index) return;
        setExportButtonBusy('pty-play', true);
        status('Building the ROM…');
        started = pick.start ?? 'brian';
        post({ command: 'partyPlay', target, setup: v.setup, act: v.act, start: started, ...pick.extras });
    });
    setExportButtonBusy('pty-play', true);

    const split = $('pty-split');
    let width = SIDE.start;
    const resize = (px: number) => {
        width = Math.max(SIDE.min, Math.min(SIDE.max, px));
        pane.style.setProperty('--pty-side-w', width + 'px');
    };
    split.addEventListener('pointerdown', (ev) => { split.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    split.addEventListener('pointermove', (ev) => { if (split.hasPointerCapture(ev.pointerId)) resize($('pty-body').getBoundingClientRect().right - ev.clientX); });
    split.addEventListener('dblclick', () => resize(SIDE.start));
    split.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        ev.preventDefault();
        resize(width + (ev.key === 'ArrowLeft' ? 16 : -16));
    });

    let copied = 0;
    window.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.command === 'partyIndex') {
            loaded = true;
            // The tab is for two players; a setup stored with another number gets two.
            v.setup = { ...readSetup(msg.setup), players: TAB_PLAYERS };
            v.index = msg.rom ? { forms: msg.forms, rings: msg.rings, scenes: msg.scenes, colors: msg.colors } : null;
            noRom = msg.rom ? '' : msg.error ? 'The ROM could not be read: ' + msg.error : 'Load a Secret of Evermore ROM to see the party.';
            setExportButtonBusy('pty-play', !v.index);
            render();
        } else if (msg.command === 'partyPlayed') {
            setExportButtonBusy('pty-play', !v.index);
            if (msg.error) { status(`${msg.target === 'play' ? 'Play' : 'Export'} failed: ${msg.error}`, true); return; }
            const out = leftOut(v), start = msg.report.start;
            const where = started === 'jungle' ? 'the east jungle' : "Brian's room";
            status(exportDoneText(msg.target) + (msg.target === 'play' ? '' : ' to ' + msg.saved) +
                (start ? `: starts in ${where} with ${ACTS[start.act].name}'s Dog, no damage taken` : ': a new game') +
                (msg.report.cheats ? '. Hold L and R for the cheat menu' : '') +
                (msg.report.players > 1 ? '. Player 2 joins with ' + joinButton(v) + ' on the second controller (P on the keyboard)' : '') +
                (out ? `. ${out === 1 ? 'One choice is' : out + ' choices are'} left out, marked below.` : '.'));
        } else if (msg.command === 'partyCopied') {
            $('pty-copy').textContent = 'Copied';
            clearTimeout(copied);
            copied = window.setTimeout(() => { $('pty-copy').textContent = 'Copy JSON'; }, 1500);
        }
    });
    const request = () => { if (!requested) { requested = true; post({ command: 'partyInit' }); } };
    document.getElementById('radar-tabs')?.addEventListener('ui:tabchange', (ev) => {
        if ((ev as CustomEvent<{ id?: string }>).detail?.id === 'party') request();
    });
    if (activeTab === 'party') request();
}

export { setupPartyTab };
