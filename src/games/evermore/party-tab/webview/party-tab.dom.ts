// Ownership: the Party tab's page: state, shared palette picker mounting, live sprite recoloring,
// dual splitters, compact blurred overlay drawers, and events.
// HTML builders live in party-view.dom.ts; ROM pictures arrive via `partyIndex` (../host.ts).
// Bundled by tools/bundle-pages.mts as dist/webview/party-tab.js (global PartyTab).

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import { renderIndexedSprite, renderPalettePicker, resetPalettePickerFilter } from '../../../../core/webview/ui/palette-picker.dom';
import type { PaletteItem } from '../../../../core/webview/ui/palette-picker';
import { ACTS, BOY_COLOR_COUNT, BOY_FORM, DOG_COLOR_COUNT, formsFor, PRESETS, readSetup, ringsFor, setMemberForm, TAB_PLAYERS, VANILLA_DOG, withRuleSet, withSelect } from '../model/setup';
import type { Action, Button, PartyRules, PartySetup, Ring, Role, RuleSet } from '../model/setup';
import { actsHtml, esc, formListHtml, formOf, infoPopHtml, joinButton, leftOut, normalizePage, notesOf, rulesHtml, sideHtml, stageHtml } from './party-view.dom';
import type { Page, View } from './party-view.dom';

const LEFT = { min: 210, max: 360, start: 256 };
const SIDE = { min: 280, max: 520, start: 340 };
const COMPACT_WIDTH = 1050;

function setupPartyTab(post: (msg: object) => void, activeTab: string): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.pty-pane');
    if (!pane || !pane.dataset || pane.dataset.ptyBound) return;
    pane.dataset.ptyBound = '1';
    const $ = (id: string) => document.getElementById(id)!;
    const v: View = { setup: readSetup(null), index: null, sel: 1, act: 1, page: 'form', query: '' };
    let undo: PartySetup | null = null, requested = false, loaded = false, noRom = '';
    let compact = false, openDrawer: 'left' | 'right' | null = null, infoOpen = false;
    let leftW = LEFT.start, sideW = SIDE.start;

    function syncLayout(): void {
        const w = pane!.getBoundingClientRect().width;
        if (w <= 0) return;
        const nextCompact = w < COMPACT_WIDTH;
        if (nextCompact !== compact) {
            compact = nextCompact;
            if (!compact) openDrawer = null;
            pane!.classList.toggle('is-compact', compact);
        }
        applyDrawers();
    }

    function applyDrawers(): void {
        const leftOn = compact && openDrawer === 'left';
        const rightOn = compact && openDrawer === 'right';
        $('pty-rules').classList.toggle('is-open', leftOn);
        $('pty-side').classList.toggle('is-open', rightOn);
        $('pty-backdrop').classList.toggle('is-open', leftOn || rightOn);
        $('pty-toggle-left').setAttribute('aria-expanded', String(leftOn));
        $('pty-toggle-right').setAttribute('aria-expanded', String(rightOn));
        $('pty-toggle-right').textContent = `P${v.sel + 1}`;
    }

    function setDrawer(which: 'left' | 'right' | null): void {
        openDrawer = openDrawer === which ? null : which;
        applyDrawers();
    }

    function setInfo(open: boolean): void {
        infoOpen = open;
        const pop = $('pty-info-pop'), btn = $('pty-info');
        pop.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        if (!open) return;
        pop.innerHTML = infoPopHtml(v);
        const r = btn.getBoundingClientRect();
        pop.style.top = Math.round(r.bottom + 6) + 'px';
        pop.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    }

    function recolorSprites(): void {
        pane!.querySelectorAll<HTMLImageElement>('img[data-pty-recolor]').forEach((img) => {
            const [mi, ai] = img.dataset.ptyRecolor!.split(':').map(Number);
            const m = v.setup.members[mi];
            const formId = m?.forms[ai];
            const f = formId ? formOf(v, formId) : null;
            if (!f?.indexed) return;
            const colors = m.role === 'boy' && mi === 0 ? v.setup.boyColors : v.setup.dogColors[ai];
            if (!colors) return;
            const count = formId === BOY_FORM ? BOY_COLOR_COUNT : DOG_COLOR_COUNT;
            const uri = renderIndexedSprite(f.indexed, colors, f.baseColors, count);
            if (uri) img.src = uri;
        });
    }

    function defaultPalAddrs(): Set<number> {
        const out = new Set<number>();
        const m = v.setup.members[v.sel], formId = m.forms[v.act], f = formOf(v, formId);
        if (f?.palAddr) out.add(f.palAddr & 0xffff);
        if (m.role === 'boy' && formId === BOY_FORM && v.index?.palettes && v.index.colors) {
            const known = new Set([...v.index.colors.all.map((c) => c.join()), v.index.colors.badBoy.join()]);
            for (const p of v.index.palettes) {
                if (known.has(p.colors.slice(0, BOY_COLOR_COUNT).join())) out.add(p.addr & 0xffff);
            }
        } else if (v.index?.forms) {
            for (const form of v.index.forms) {
                if (form.id.startsWith('dog:') && form.palAddr) out.add(form.palAddr & 0xffff);
            }
        }
        return out;
    }

    function mountPalettes(): void {
        const mount = document.getElementById('pty-pal-mount');
        if (!mount || !v.index?.palettes) return;
        const m = v.setup.members[v.sel], formId = m.forms[v.act], f = formOf(v, formId);
        const isBoyMain = m.role === 'boy' && v.sel === 0;
        const count = formId === BOY_FORM ? BOY_COLOR_COUNT : DOG_COLOR_COUNT;
        const custom = isBoyMain ? v.setup.boyColors : v.setup.dogColors[v.act];
        const fallback = f?.baseColors ?? v.index.colors?.own ?? Array(15).fill(0);
        const activeColors = custom ?? fallback.slice(0, count);
        const defaults = defaultPalAddrs();

        const items: PaletteItem[] = v.index.palettes.map((p) => ({
            id: String(p.addr),
            index: p.index,
            addrHex: p.addrHex,
            label: p.owners[0] || `#${p.index}`,
            tip: `#${p.index} (${p.addrHex}) — ${p.owners.join(', ')}`,
            colors: p.colors,
            isDefault: defaults.has(p.addr & 0xffff),
        }));

        const key = activeColors.slice(0, count).join();
        const selected = custom ? items.find((p) => p.colors.slice(0, count).join() === key)?.id ?? null : null;

        const saveColors = (next: number[] | null, commit: boolean) => {
            const trimmed = next ? next.slice(0, count) : null;
            if (isBoyMain) v.setup.boyColors = trimmed;
            else if (m.role === 'boy') ACTS.forEach((_, a) => { v.setup.dogColors[a] = trimmed ? [...trimmed] : null; });
            else v.setup.dogColors[v.act] = trimmed;
            if (commit) {
                changed();
            } else {
                // Live drag: update stage & act strip sprites immediately without rebuilding DOM.
                $('pty-stage').innerHTML = noRom
                    ? `<div class="pty-empty">${esc(noRom)} <button type="button" class="pty-btn" id="pty-switch-rom">Switch ROM…</button></div>`
                    : stageHtml(v);
                $('pty-acts').innerHTML = actsHtml(v);
                recolorSprites();
            }
        };

        renderPalettePicker(mount, {
            items,
            selectedId: selected,
            colors: activeColors,
            editableCount: count,
            baseColors: fallback,
            sprite: f?.indexed ?? null,
            hasCustom: !!custom,
            swatchTip: isBoyMain ? 'Body colors 1–11 (applies across all equipped weapons)' : 'Character colors 1–15',
            onPickPalette: (item) => saveColors(item.colors, true),
            onChangeColors: (colors, commit) => saveColors(colors, commit),
            onReset: () => saveColors(null, true),
        });
    }

    function render(): void {
        if (!loaded) return;
        const activeEl = document.activeElement as HTMLElement | null;
        const key = activeEl && pane!.contains(activeEl) ? activeEl.dataset?.key : undefined;
        v.sel = Math.min(1, Math.max(0, v.sel));
        v.page = normalizePage(v);
        $('pty-undo').hidden = !undo;

        const notes = notesOf(v), problems = notes.filter((n) => n.level === 'problem').length;
        const infoBtn = $('pty-info');
        infoBtn.textContent = problems ? `⚠ ${problems}` : notes.length > 1 ? `ⓘ ${notes.length}` : 'ⓘ';
        infoBtn.classList.toggle('is-warn', problems > 0);
        if (infoOpen) $('pty-info-pop').innerHTML = infoPopHtml(v);

        $('pty-stage').innerHTML = noRom
            ? `<div class="pty-empty">${esc(noRom)} <button type="button" class="pty-btn" id="pty-switch-rom">Switch ROM…</button></div>`
            : stageHtml(v);
        $('pty-acts').innerHTML = actsHtml(v);
        $('pty-rules').innerHTML = rulesHtml(v);
        $('pty-side').innerHTML = sideHtml(v);
        applyDrawers();
        mountPalettes();
        recolorSprites();
        if (key) pane!.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    }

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
        else if (t.id === 'pty-toggle-left') setDrawer('left');
        else if (t.id === 'pty-toggle-right') setDrawer('right');
        else if (t.id === 'pty-info') setInfo(!infoOpen);
        else if (t.id === 'pty-info-close') setInfo(false);
        else if (t.id === 'pty-undo' && undo) { v.setup = undo; undo = null; changed(); }
        else if (d.ptyRuleset && d.ptyRuleset !== v.setup.ruleSet) {
            undo = v.setup;
            v.setup = withRuleSet(v.setup, d.ptyRuleset as RuleSet);
            changed();
        } else if (d.ptyRuleLoot || d.ptyRuleRings) {
            const k: keyof PartyRules = d.ptyRuleLoot ? 'loot' : 'rings';
            Object.assign(v.setup.rules, { [k]: d.ptyRuleLoot ?? d.ptyRuleRings });
            changed();
        } else if (d.ptyLeash) { v.setup.leash = d.ptyLeash === 'on'; changed(); }
        else if (d.ptyWalk) { v.setup.walkOn = d.ptyWalk === 'on'; changed(); }
        else if (d.ptySpeed) { v.setup.bodySpeed = d.ptySpeed !== 'boy'; v.setup.bodyRuns = d.ptySpeed !== 'walk'; changed(); }
        else if (d.ptyMember) {
            const nextSel = Number(d.ptyMember);
            const switched = nextSel !== v.sel;
            v.sel = nextSel;
            if (switched) {
                const mount = document.getElementById('pty-pal-mount');
                if (mount) resetPalettePickerFilter(mount);
            }
            if (t.closest('#pty-info-pop')) setInfo(false);
            if (compact && t.closest('.pty-stage')) openDrawer = 'right';
            render();
        } else if (d.ptyAct) {
            v.act = Number(d.ptyAct);
            v.sel = 1;
            const mount = document.getElementById('pty-pal-mount');
            if (mount) resetPalettePickerFilter(mount);
            render();
        } else if (d.ptyPage) {
            v.page = d.ptyPage as Page;
            render();
        } else if (d.ptyForm) {
            setMemberForm(m, v.act, d.ptyForm);
            changed();
        } else if (d.ptyResetBody) {
            setMemberForm(m, v.act, m.role === 'boy' ? BOY_FORM : VANILLA_DOG[v.act]);
            changed();
        } else if (d.ptyRole && d.ptyRole !== m.role) {
            m.role = d.ptyRole as Role;
            m.forms = formsFor(m.role);
            m.rings = ringsFor(m.role);
            changed();
        } else if (d.ptyRing) {
            const r = d.ptyRing as Ring;
            m.rings = m.rings.includes(r) ? m.rings.filter((x) => x !== r) : m.rings.concat(r);
            changed();
        } else if (d.ptyKey) $('pty-key-' + d.ptyKey)?.focus();
    });

    $('pty-backdrop').addEventListener('click', () => { openDrawer = null; applyDrawers(); });
    document.addEventListener('click', (ev) => {
        if (!infoOpen) return;
        const target = ev.target as Node;
        if (!$('pty-info-pop').contains(target) && !$('pty-info').contains(target)) setInfo(false);
    });
    window.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        if (infoOpen) { setInfo(false); return; }
        if (compact && openDrawer) { openDrawer = null; applyDrawers(); }
    });

    pane.addEventListener('change', (ev) => {
        const t = ev.target as HTMLSelectElement;
        if (t.id === 'pty-preset') {
            const p = PRESETS.find((x) => x.id === t.value), was = v.setup;
            if (!p) { render(); return; }
            undo = was;
            v.setup = withRuleSet({ ...p.make(), rules: was.rules, leash: was.leash, bodySpeed: was.bodySpeed, bodyRuns: was.bodyRuns, boyColors: was.boyColors, dogColors: was.dogColors }, was.ruleSet);
            v.setup.members.forEach((m, i) => { m.buttons = was.members[i].buttons; });
            changed();
        } else if (t.dataset.ptySelectMenu) {
            v.setup = withSelect(v.setup, t.value as Action);
            changed();
        } else if (t.dataset.ptyPartnerMenu) {
            v.setup.rules.partner = t.value as PartyRules['partner'];
            changed();
        } else if (t.dataset.ptyButton) {
            v.setup.members[v.sel].buttons[t.dataset.ptyButton as Button] = t.value as Action;
            changed();
        }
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

    const applyWidths = () => {
        pane.style.setProperty('--pty-left-w', leftW + 'px');
        pane.style.setProperty('--pty-side-w', sideW + 'px');
    };
    const bindSplit = (id: string, which: 'left' | 'right') => {
        const el = $(id);
        el.addEventListener('pointerdown', (ev) => { el.setPointerCapture(ev.pointerId); ev.preventDefault(); });
        el.addEventListener('pointermove', (ev) => {
            if (!el.hasPointerCapture(ev.pointerId)) return;
            const rect = $('pty-body').getBoundingClientRect();
            if (which === 'left') leftW = Math.max(LEFT.min, Math.min(LEFT.max, ev.clientX - rect.left));
            else sideW = Math.max(SIDE.min, Math.min(SIDE.max, rect.right - ev.clientX));
            applyWidths();
        });
        el.addEventListener('dblclick', () => {
            if (which === 'left') leftW = LEFT.start; else sideW = SIDE.start;
            applyWidths();
        });
        el.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            ev.preventDefault();
            const delta = ev.key === 'ArrowRight' ? 16 : -16;
            if (which === 'left') leftW = Math.max(LEFT.min, Math.min(LEFT.max, leftW + delta));
            else sideW = Math.max(SIDE.min, Math.min(SIDE.max, sideW - delta));
            applyWidths();
        });
    };
    bindSplit('pty-split-left', 'left');
    bindSplit('pty-split-right', 'right');

    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => syncLayout()).observe(pane);
    }
    window.addEventListener('resize', syncLayout);
    syncLayout();

    window.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.command === 'partyIndex') {
            loaded = true;
            v.setup = { ...readSetup(msg.setup), players: TAB_PLAYERS };
            v.index = msg.rom ? { forms: msg.forms, rings: msg.rings, scenes: msg.scenes, colors: msg.colors, palettes: msg.palettes } : null;
            noRom = msg.rom ? '' : msg.error ? 'The ROM could not be read: ' + msg.error : 'Load a Secret of Evermore ROM to see the party.';
            setExportButtonBusy('pty-play', !v.index);
            render();
            syncLayout();
        } else if (msg.command === 'partyPlayed') {
            setExportButtonBusy('pty-play', !v.index);
            if (msg.error) { status(`${msg.target === 'play' ? 'Play' : 'Export'} failed: ${msg.error}`, true); return; }
            const out = leftOut(v), start = msg.report.start;
            const where = started === 'jungle' ? 'the east jungle' : "Brian's room";
            status(exportDoneText(msg.target) + (msg.target === 'play' ? '' : ' to ' + msg.saved) +
                (start ? `: starts in ${where} with ${ACTS[start.act].name}'s Dog, no damage taken` : ': a new game') +
                (msg.report.cheats ? '. Hold L and R for the cheat menu' : '') +
                (msg.report.players > 1 ? '. Player 2 joins with ' + joinButton(v) + ' on the second controller (P on the keyboard)' : '') +
                (out ? `. ${out === 1 ? 'One choice is' : out + ' choices are'} left out, marked in ⓘ.` : '.'));
        }
    });

    const request = () => { if (!requested) { requested = true; post({ command: 'partyInit' }); } };
    document.getElementById('radar-tabs')?.addEventListener('ui:tabchange', (ev) => {
        if ((ev as CustomEvent<{ id?: string }>).detail?.id === 'party') {
            request();
            requestAnimationFrame(syncLayout);
        }
    });
    if (activeTab === 'party') request();
}

export { setupPartyTab };
