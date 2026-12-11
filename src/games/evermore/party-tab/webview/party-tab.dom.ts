// Ownership: the Party tab's page: the setup being edited, what is selected, and every event.
// The HTML comes from party-view.dom.ts, the pictures from the host (`partyIndex`, ../host.ts).
// State owned: `v` (the view), `undo` (the setup before the last preset).
// Bundled by tools/bundle-pages.mts as dist/webview/party-tab.js (global PartyTab); the radar page
// calls PartyTab.setupPartyTab(post, activeTab) inside its own script.

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import { ACTS, formsFor, partySize, PRESETS, presetOf, readSetup, ringsFor } from '../model/setup';
import type { Action, Button, PartyRules, PartySetup, Ring, Role, Rule } from '../model/setup';
import { boardHtml, esc, formListHtml, joinButton, leftOut, notesHtml, rulesHtml, sideHtml, stageHtml } from './party-view.dom';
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
        pane!.querySelectorAll<HTMLElement>('[data-pty-players]').forEach((b) => {
            const on = Number(b.dataset.ptyPlayers) === v.setup.players;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-pressed', String(on));
        });
        ($('pty-preset') as HTMLSelectElement).value = presetOf(v.setup) ?? '';
        $('pty-undo').hidden = !undo;
        $('pty-stage').innerHTML = noRom
            ? `<div class="pty-empty">${esc(noRom)} <button type="button" class="pty-btn" id="pty-switch-rom">Switch ROM…</button></div>` : stageHtml(v);
        $('pty-board').innerHTML = boardHtml(v);
        $('pty-rules').hidden = v.setup.players < 2;
        $('pty-rules').innerHTML = rulesHtml(v);
        $('pty-notes').innerHTML = notesHtml(v);
        $('pty-side').innerHTML = sideHtml(v);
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

    pane.addEventListener('click', (ev) => {
        const t = (ev.target as Element).closest<HTMLElement>('button, [data-pty-key]');
        if (!t || !loaded) return;
        const d = t.dataset, m = v.setup.members[v.sel];
        if (t.id === 'pty-switch-rom') post({ command: 'switchRom' });
        else if (t.id === 'pty-copy') post({ command: 'partyCopy', setup: v.setup });
        else if (t.id === 'pty-undo' && undo) { v.setup = undo; undo = null; changed(); }
        else if (t.id === 'pty-all') { m.forms = m.forms.map(() => m.forms[v.act]); changed(); }
        else if (d.ptyPlayers) { v.setup.players = Number(d.ptyPlayers); changed(); }
        else if (d.ptyRule) { const [k, r] = d.ptyRule.split(':'); v.setup.rules[k as keyof PartyRules] = r as Rule; changed(); }
        else if (d.ptyLeash) { v.setup.leash = d.ptyLeash === 'on'; changed(); }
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
            const p = PRESETS.find((x) => x.id === t.value);
            if (p) { undo = v.setup; v.setup = p.make(); changed(); } else render();
        } else if (t.dataset.ptyButton) { v.setup.members[v.sel].buttons[t.dataset.ptyButton as Button] = t.value as Action; changed(); }
    });
    pane.addEventListener('input', (ev) => {
        const t = ev.target as HTMLInputElement;
        if (t.id === 'pty-search') { v.query = t.value; $('pty-forms').innerHTML = formListHtml(v); }
    });

    bindExportButton('pty-play', (target) => {
        if (!loaded || !v.index) return;
        setExportButtonBusy('pty-play', true);
        status('Building the ROM…');
        post({ command: 'partyPlay', target, setup: v.setup, act: v.act });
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
            v.setup = readSetup(msg.setup);
            v.index = msg.rom ? { forms: msg.forms, rings: msg.rings, scenes: msg.scenes } : null;
            noRom = msg.rom ? '' : msg.error ? 'The ROM could not be read: ' + msg.error : 'Load a Secret of Evermore ROM to see the party.';
            setExportButtonBusy('pty-play', !v.index);
            render();
        } else if (msg.command === 'partyPlayed') {
            setExportButtonBusy('pty-play', !v.index);
            if (msg.error) { status(`${msg.target === 'play' ? 'Play' : 'Export'} failed: ${msg.error}`, true); return; }
            const out = leftOut(v), start = msg.report.start;
            status(exportDoneText(msg.target) + (msg.target === 'play' ? '' : ' to ' + msg.saved) +
                (start ? `: starts in ${ACTS[start.act].name}, no damage taken` : ': a new game') +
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
