// Ownership: the Party tab's page: state, shared Character & Palette picker mounting, live sprite
// recoloring, dual splitters, compact blurred overlay drawers, and events.
// HTML builders live in party-view.dom.ts; ROM data arrives via `partyIndex` (../host.ts).
// Bundled by tools/bundle-pages.mts as dist/webview/party-tab.js (global PartyTab).

import { bindExportButton, exportDoneText, setExportButtonBusy } from '../../../../core/webview/ui/export-button.dom';
import { uiIconSvg } from '../../../../core/webview/ui/icons';
import { renderCharacterPicker } from '../../../../core/webview/ui/character-picker.dom';
import type { CharacterFilter, CharacterItem } from '../../../../core/webview/ui/character-picker';
import { renderIndexedSprite, renderPalettePicker } from '../../../../core/webview/ui/palette-picker.dom';
import type { PaletteItem } from '../../../../core/webview/ui/palette-picker';
import { ACTS, BOY_COLOR_COUNT, BOY_FORM, DOG_COLOR_COUNT, formsFor, oneBody, OWN, PRESETS, readSetup, ringsFor, setMemberForm, settledRuleSet, TAB_PLAYERS, VANILLA_DOG, withBoyOneBody, withRuleSet, withSelect } from '../model/setup';
import type { Action, Button, PartyRules, Ring, Role, RuleSet } from '../model/setup';
import { boardHtml, esc, formOf, infoPopHtml, leftOut, notesOf, rulesHtml, sideHtml, stageHtml, usesBoyColors } from './party-view.dom';
import type { Page, View } from './party-view.dom';
import { PLAY_STARTS } from '../../play-start/menu';

const LEFT = { min: 210, max: 360, start: 256 };
const SIDE = { min: 280, max: 520, start: 340 };
const COMPACT_WIDTH = 1050;

function setupPartyTab(post: (msg: object) => void, activeTab: string): void {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const pane = document.querySelector<HTMLElement>('.pty-pane');
    if (!pane || !pane.dataset || pane.dataset.ptyBound) return;
    pane.dataset.ptyBound = '1';
    const $ = (id: string) => document.getElementById(id)!;
    const v: View = { setup: readSetup(null), index: null, sel: 1, act: 1, page: 'form' };
    let requested = false, loaded = false, noRom = '';
    let compact = false, openDrawer: 'left' | 'right' | null = null, infoOpen = false;
    let leftW = LEFT.start, sideW = SIDE.start;
    let charFilter: CharacterFilter = 'all', charQuery = '';
    let palFilter: 'default' | 'all' = 'default', palQuery = '';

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

    function updateInfo(): void {
        const notes = notesOf(v);
        const attention = notes.filter((n) => n.level === 'problem' || n.play === false).length;
        const infoBtn = $('pty-info');
        if (attention) infoBtn.textContent = `⚠ ${attention}`;
        else infoBtn.innerHTML = uiIconSvg('info');
        infoBtn.classList.toggle('is-warn', attention > 0);
        if (infoOpen) $('pty-info-pop').innerHTML = infoPopHtml(v);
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
            const m = v.setup.members[mi], formId = m?.forms[ai], f = formId ? formOf(v, formId) : null;
            if (!f?.indexed) return;
            const colors = usesBoyColors(v.setup, mi) ? v.setup.boyColors : v.setup.dogColors[ai];
            if (!colors) return;
            const count = formId === BOY_FORM ? BOY_COLOR_COUNT : DOG_COLOR_COUNT;
            const uri = renderIndexedSprite(f.indexed, colors, f.baseColors, count);
            if (uri) img.src = uri;
        });
    }

    function renderCenter(): void {
        $('pty-stage').innerHTML = noRom
            ? `<div class="pty-empty">${esc(noRom)} <button type="button" class="pty-btn" id="pty-switch-rom">Switch ROM…</button></div>`
            : stageHtml(v);
        const scene = !noRom ? v.index?.scenes[v.act] : null;
        const img = $('pty-stage').querySelector<HTMLElement>('.pty-scene');
        if (scene && img) {
            img.style.setProperty('--pty-scene-w', `${scene.width * 3}px`);
            img.style.setProperty('--pty-scene-h', `${scene.height * 3}px`);
            img.style.setProperty('--pty-spot-x', `${scene.spotX * 3}px`);
            img.style.setProperty('--pty-spot-y', `${scene.spotY * 3}px`);
        }
        $('pty-board').innerHTML = boardHtml(v);
        recolorSprites();
    }

    function defaultPalAddrs(): Set<number> {
        const out = new Set<number>();
        const m = v.setup.members[v.sel], formId = m.forms[v.act], f = formOf(v, formId);
        if (f?.palAddr) out.add(f.palAddr & 0xffff);
        if (formId === BOY_FORM && v.index?.palettes && v.index.colors) {
            const known = new Set([...v.index.colors.all.map((c) => c.join()), v.index.colors.badBoy.join()]);
            for (const p of v.index.palettes) {
                if (known.has(p.colors.slice(0, BOY_COLOR_COUNT).join())) out.add(p.addr & 0xffff);
            }
        } else if (formId.startsWith('dog:') && v.index?.forms) {
            for (const form of v.index.forms) {
                if (form.id.startsWith('dog:') && form.palAddr) out.add(form.palAddr & 0xffff);
            }
        }
        return out;
    }

    function mountCharacters(): void {
        const mount = document.getElementById('pty-char-mount');
        if (!mount) return;
        const m = v.setup.members[v.sel];
        const vanillaForm = m.role === 'boy' ? BOY_FORM : VANILLA_DOG[v.act];
        const isMod = m.forms[v.act] !== vanillaForm;
        const items: CharacterItem[] = (v.index?.forms ?? []).map((f) => ({
            id: f.id,
            index: f.charIndex,
            indexLabel: f.tag || `#${Math.floor(f.charIndex)}`,
            name: f.name,
            category: f.category,
            thumbs: [f.uri],
            tip: `${f.name} (${f.tag || '#' + Math.floor(f.charIndex)})`,
            searchText: f.id,
        }));
        renderCharacterPicker(mount, {
            items,
            selectedId: m.forms[v.act],
            layout: 'grid',
            filter: charFilter,
            query: charQuery,
            placeholder: 'Search name or #index…',
            noItemsText: 'Load a ROM to see the bodies.',
            emptyText: 'No characters match.',
            canReset: isMod,
            resetTip: 'Reset body to vanilla',
            onReset: () => {
                setMemberForm(v.setup, v.setup.members[v.sel], v.act, vanillaForm);
                changed();
            },
            onFilterChange: (f) => { charFilter = f; },
            onQueryChange: (q) => { charQuery = q; },
            onPick: (item) => {
                setMemberForm(v.setup, v.setup.members[v.sel], v.act, item.id);
                // Keep custom colors at matching length if switching between Boy (11) and custom body (15).
                if (usesBoyColors(v.setup, v.sel) && v.setup.boyColors) {
                    const f = formOf(v, item.id);
                    const need = item.id === BOY_FORM ? BOY_COLOR_COUNT : DOG_COLOR_COUNT;
                    if (v.setup.boyColors.length !== need) {
                        const base = f?.baseColors ?? v.index?.colors?.own ?? Array(15).fill(0);
                        v.setup.boyColors = Array.from({ length: need }, (_, i) => v.setup.boyColors![i] ?? base[i] ?? 0);
                    }
                }
                changed();
            },
        });
    }

    function mountPalettes(): void {
        const mount = document.getElementById('pty-pal-mount');
        if (!mount || !v.index?.palettes) return;
        const m = v.setup.members[v.sel], formId = m.forms[v.act], f = formOf(v, formId);
        const isBoyColors = usesBoyColors(v.setup, v.sel);
        const count = formId === BOY_FORM ? BOY_COLOR_COUNT : DOG_COLOR_COUNT;
        const custom = isBoyColors ? v.setup.boyColors : v.setup.dogColors[v.act];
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
            if (isBoyColors) v.setup.boyColors = trimmed;
            else if (oneBody(v.setup, m)) ACTS.forEach((_, a) => { v.setup.dogColors[a] = trimmed ? [...trimmed] : null; });
            else v.setup.dogColors[v.act] = trimmed;

            v.setup.ruleSet = settledRuleSet(v.setup);
            renderCenter();
            if (commit) {
                post({ command: 'partySave', setup: v.setup });
                $('pty-rules').innerHTML = rulesHtml(v);
                updateInfo();
                // Update picker selection/swatches in place so "All" filter and scroll stay untouched.
                mountPalettes();
            }
        };

        const isBoyBody = formId === BOY_FORM;
        renderPalettePicker(mount, {
            items,
            selectedId: selected,
            colors: activeColors,
            editableCount: count,
            baseColors: fallback,
            sprite: f?.indexed ?? null,
            hasCustom: !!custom,
            filter: palFilter,
            query: palQuery,
            swatchTip: isBoyBody ? 'Body colors 1–11 (applies across all equipped weapons)' : 'Character colors 1–15',
            ...(isBoyBody ? {
                lockedTip: 'locked (weapon & sprite outline; changes per equipped weapon)',
            } : {}),
            onFilterChange: (f) => { palFilter = f; },
            onQueryChange: (q) => { palQuery = q; },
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
        updateInfo();
        renderCenter();
        $('pty-rules').innerHTML = rulesHtml(v);
        $('pty-side').innerHTML = sideHtml(v);
        applyDrawers();
        mountCharacters();
        mountPalettes();
        if (key) pane!.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    }

    let toastTimer = 0, toastAuto = false;
    const TOAST_MS = 4500;
    function hideToast(): void {
        clearTimeout(toastTimer);
        toastTimer = 0;
        toastAuto = false;
        const el = $('pty-status');
        el.hidden = true;
        el.innerHTML = '';
        el.className = 'pty-toast';
        el.removeAttribute('title');
    }
    function armToastTimer(): void {
        clearTimeout(toastTimer);
        if (toastAuto) toastTimer = window.setTimeout(hideToast, TOAST_MS);
    }
    function showToast(title: string, detail: string, kind: 'ok' | 'info' | 'err', fullPath = ''): void {
        clearTimeout(toastTimer);
        toastAuto = kind === 'ok';
        const el = $('pty-status');
        el.className = 'pty-toast' + (kind === 'err' ? ' is-err' : kind === 'info' ? ' is-info' : '');
        if (fullPath) el.title = fullPath; else el.removeAttribute('title');
        el.innerHTML = `<div class="pty-toast-body"><div class="pty-toast-title">${esc(title)}</div>` +
            (detail ? `<div class="pty-toast-detail">${esc(detail)}</div>` : '') +
            `</div><button type="button" class="pty-mini-btn pty-toast-close" id="pty-status-close" aria-label="Dismiss" title="Dismiss">✕</button>`;
        el.hidden = false;
        armToastTimer();
    }
    $('pty-status').addEventListener('mouseenter', () => { clearTimeout(toastTimer); });
    $('pty-status').addEventListener('mouseleave', () => { armToastTimer(); });

    function changed(): void {
        v.setup.ruleSet = settledRuleSet(v.setup);
        post({ command: 'partySave', setup: v.setup });
        render();
    }

    pane.addEventListener('click', (ev) => {
        const t = (ev.target as Element).closest<HTMLElement>('button, [data-pty-key]');
        if (!t) return;
        if (t.id === 'pty-status-close') { hideToast(); return; }
        if (!loaded) return;
        const d = t.dataset, m = v.setup.members[v.sel];
        if (t.id === 'pty-switch-rom') post({ command: 'switchRom' });
        else if (t.id === 'pty-toggle-left') setDrawer('left');
        else if (t.id === 'pty-toggle-right') setDrawer('right');
        else if (t.id === 'pty-info') setInfo(!infoOpen);
        else if (t.id === 'pty-info-close') setInfo(false);
        else if (d.ptyRuleset) {
            const set = d.ptyRuleset as RuleSet;
            if (set === 'custom' && v.setup.customPicked) return;
            v.setup = withRuleSet(v.setup, set);
            changed();
        } else if (d.ptyRuleLoot || d.ptyRuleRings) {
            const k: keyof PartyRules = d.ptyRuleLoot ? 'loot' : 'rings';
            Object.assign(v.setup.rules, { [k]: d.ptyRuleLoot ?? d.ptyRuleRings });
            changed();
        } else if (d.ptyCamera) { v.setup.camera = d.ptyCamera === 'auto' ? 'auto' : 'boy'; changed(); }
        else if (d.ptyLeash) { v.setup.leash = d.ptyLeash === 'on'; changed(); }
        else if (d.ptyLootHandover) { v.setup.lootHandOver = d.ptyLootHandover === 'on'; changed(); }
        else if (d.ptyOwn) {
            const o = d.ptyOwn, own = v.setup.own as string[];
            v.setup.own = OWN.filter((x) => (x === o ? !own.includes(x) : own.includes(x)));
            changed();
        }
        else if (d.ptyOneBody) { v.setup = withBoyOneBody(v.setup, d.ptyOneBody === 'on', v.act); changed(); }
        else if (d.ptySpeed) { v.setup.bodySpeed = d.ptySpeed !== 'boy'; v.setup.bodyRuns = d.ptySpeed !== 'walk'; changed(); }
        else if (d.ptyMember) {
            v.sel = Number(d.ptyMember);
            if (t.closest('#pty-info-pop')) setInfo(false);
            if (compact && t.closest('.pty-stage')) openDrawer = 'right';
            render();
        } else if (d.ptyAct) {
            v.act = Number(d.ptyAct);
            render();
        } else if (d.ptyCell) {
            const [mi, ai] = d.ptyCell.split(':').map(Number);
            v.sel = mi;
            v.act = ai;
            v.page = 'form';
            if (compact) openDrawer = 'right';
            render();
        } else if (d.ptyPage) {
            v.page = d.ptyPage as Page;
            render();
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
        if (!$('pty-status').hidden) { hideToast(); return; }
        if (compact && openDrawer) { openDrawer = null; applyDrawers(); }
    });

    pane.addEventListener('change', (ev) => {
        const t = ev.target as HTMLSelectElement;
        if (t.id === 'pty-preset') {
            const p = PRESETS.find((x) => x.id === t.value), was = v.setup;
            if (!p) { render(); return; }
            const next = p.make();
            next.rules = { ...was.rules };
            next.leash = was.leash;
            next.lootHandOver = was.lootHandOver;
            next.camera = was.camera;
            next.boyOneBody = was.boyOneBody;
            next.customPicked = was.customPicked;
            next.bodySpeed = was.bodySpeed;
            next.bodyRuns = was.bodyRuns;
            next.boyColors = was.boyColors;
            next.dogColors = was.dogColors;
            next.own = was.own;
            next.members.forEach((m, i) => { m.buttons = { ...was.members[i].buttons }; });
            v.setup = next;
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

    let started = 'vanilla';
    bindExportButton('pty-play', (target, pick) => {
        if (!loaded || !v.index) return;
        setExportButtonBusy('pty-play', true);
        showToast('Building…', '', 'info');
        started = pick.start ?? 'vanilla';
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
            if (msg.error) { showToast(`${msg.target === 'play' ? 'Play' : 'Export'} failed`, String(msg.error), 'err'); return; }
            const out = leftOut(v), start = msg.report.start;
            const where = started === 'vanilla' ? 'Vanilla start' : PLAY_STARTS.find((s) => s.id === started)?.name ?? started;
            const startDesc = start ? `${where} (${ACTS[start.act].name}'s Dog)` : 'Vanilla start';
            const file = msg.target === 'play' ? '' : String(msg.saved ?? '').split(/[\\/]/).pop() ?? '';
            const parts = [file, startDesc, msg.report.cheats ? 'Cheat menu (L+R)' : '', out ? `${out} left out` : ''].filter(Boolean);
            showToast(exportDoneText(msg.target), parts.join(' · '), 'ok', msg.target === 'play' ? '' : String(msg.saved ?? ''));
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
