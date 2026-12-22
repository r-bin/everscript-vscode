// Ownership: the Patcher page controller — wires header, dock, inspector, splitter, keyboard shortcuts,
// drag/drop, and host messaging onto the shell rendered by patcher-cards.dom.ts. View preferences persist
// via getState/setState; the host (../panel.ts) owns the patch list and sends the whole view on every change.

import { bindExportButton, exportDoneText, isFileTarget, setExportButtonBusy } from '../../webview/ui/export-button.dom';
import { CELL, PALETTE_SIZE } from '../cells';
import type { CellInspection } from '../inspect';
import type { CollisionRow, PatcherView } from '../model';
import { appShellHtml, collisionRowHtml, droppedUris, patchRowHtml } from './patcher-cards.dom';
import {
    bus, closeHelpPopover, esc, fmtSize, hex, isHelpPopoverOpen,
    plural, ptIcon, renderCellInspector, renderPatchInspector, toggleHelpPopover,
} from './patcher-inspector.dom';
import { RomMap } from './patcher-map.dom';
import type { HooksMode } from './patcher-map.dom';

interface PersistedState { sideWidth?: number; showRegions?: boolean; expertMode?: boolean; hooksMode?: HooksMode; zoom?: number; collFilter?: CollFilter }
type CollFilter = 'all' | 'fix' | 'shared';

declare function acquireVsCodeApi(): { postMessage(m: unknown): void; getState?(): PersistedState | null; setState?(s: PersistedState): void };
const vscode = acquireVsCodeApi();
const post = (m: object) => vscode.postMessage(m);
const ROW_TYPE = 'application/x-everscript-patch';
const DEFAULT_SIDE = 380;

const rawSaved = vscode.getState?.(), saved: PersistedState = rawSaved && typeof rawSaved === 'object' ? rawSaved : {};
let sideWidth = typeof saved.sideWidth === 'number' ? saved.sideWidth : DEFAULT_SIDE, showRegions = !!saved.showRegions, expertMode = !!saved.expertMode;
let hooksMode: HooksMode = saved.hooksMode ?? 'selected', collFilter: CollFilter = saved.collFilter ?? 'all';
let view: PatcherView | null = null, busy = false, selectedPatchId: string | null = null, selectedCollIdx = -1;
let selectedCell: { cell: number; focusAt: number | null } | null = null, lastInspection: CellInspection | null = null;
const saveState = () => vscode.setState?.({ sideWidth, showRegions, expertMode, hooksMode, zoom: map.getZoom(), collFilter });

const app = document.getElementById('app')!;
app.innerHTML = appShellHtml();

const $ = (id: string) => document.getElementById(id)!;
const map = new RomMap($('pt-canvas') as HTMLCanvasElement, $('pt-scroll'), () => { updateDock(); saveState(); });
if (typeof saved.zoom === 'number' && saved.zoom > 1) map.setZoom(saved.zoom);
map.setShowRegions(showRegions); map.setHooksMode(hooksMode);
const syncExpert = () => { document.body.classList.toggle('pt-expert', expertMode); $('pt-expert').setAttribute('aria-pressed', String(expertMode)); map.setExpertMode(expertMode); };
syncExpert();

function applySideWidth(w: number): void {
    const maxW = Math.max(280, Math.min(560, window.innerWidth - 360));
    sideWidth = Math.max(280, Math.min(maxW, Math.round(w)));
    document.body.style.setProperty('--pt-side', `${sideWidth}px`);
}
applySideWidth(sideWidth);

function updateDock(): void {
    const regBtn = $('pt-dock-regions');
    regBtn.setAttribute('aria-pressed', String(showRegions));
    (regBtn as HTMLButtonElement).disabled = !view?.annotated;
    regBtn.title = view?.annotated ? 'Tint untouched clean ROM cells by region kind' : 'No region annotator registered for this ROM';
    $('pt-dock-hooks').textContent = hooksMode === 'all' ? 'Hooks: All' : hooksMode === 'off' ? 'Hooks: Off' : 'Hooks: Selected';
    $('pt-dock-hooks').setAttribute('aria-pressed', String(hooksMode !== 'off'));
    const z = map.getZoom();
    $('pt-dock-zoom').textContent = z <= 1.01 ? 'Fit' : `${Math.round(z * 100)}%`;
}

function renderInspector(): void {
    const box = $('pt-inspector');
    if (!view) { box.hidden = true; return; }
    if (selectedCell && lastInspection && lastInspection.cell === selectedCell.cell) {
        box.hidden = false;
        box.innerHTML = renderCellInspector(lastInspection, view, selectedCell.focusAt, expertMode);
        box.querySelector<HTMLElement>('.pt-run.is-focused')?.scrollIntoView({ block: 'nearest' });
    } else if (selectedPatchId) {
        const idx = view.patches.findIndex((p) => p.id === selectedPatchId);
        if (idx >= 0) {
            box.hidden = false;
            box.innerHTML = renderPatchInspector(view.patches[idx], idx + 1, view.patches.length, view, expertMode);
            return;
        }
        selectedPatchId = null;
        box.hidden = true;
    } else {
        box.hidden = true;
    }
}

function patchFocusSelector(): string | null {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !$('pt-patches').contains(a)) return null;
    for (const k of ['toggle', 'solo', 'reload', 'reveal', 'remove'] as const) if (a.dataset[k]) return `[data-${k}="${a.dataset[k]}"]`;
    return a.dataset.id ? `.pt-patch[data-id="${a.dataset.id}"]` : null;
}

const filteredCollisions = (v: PatcherView): Array<{ c: CollisionRow; idx: number }> =>
    v.collisions.map((c, idx) => ({ c, idx })).filter(({ c }) => collFilter === 'fix' ? c.kind !== 'same' : collFilter === 'shared' ? c.kind === 'same' : true);
const badCollisionIndices = (v: PatcherView): number[] => v.collisions.map((c, i) => (c.kind !== 'same' ? i : -1)).filter((i) => i >= 0);

function render(v: PatcherView): void {
    view = v;
    $('pt-rom').innerHTML = v.rom ? `<b>${esc(v.rom.name)}</b> <span class="pt-dim">${v.rom.layout} · ${fmtSize(v.rom.size)}</span>` : '<span class="pt-dim">No ROM selected</span>';
    for (const [id, key] of [['pt-autocorrect', 'autocorrect'], ['pt-checksum', 'fixChecksum']] as const) $(id).setAttribute('aria-pressed', String(v.options[key]));

    const bad = v.counts.conflict + v.counts.revert;
    const autoTag = $('pt-auto-tag');
    autoTag.hidden = v.options.autocorrect || v.counts.extConflicts === 0;
    autoTag.textContent = `fixes ${v.counts.extConflicts}`;

    const status = $('pt-status');
    status.hidden = !v.rom || !v.patches.length;
    status.className = 'pt-status-pill ' + (bad ? 'is-err' : v.checksum === 'stale' ? 'is-warn' : 'is-ok');
    status.textContent = bad ? `${plural(bad, 'conflict')} to fix` : v.checksum === 'stale' ? 'Checksum stale' : 'Ready to export';

    const dz = $('pt-dropzone');
    dz.classList.toggle('is-compact', v.patches.length > 0);
    dz.innerHTML = v.patches.length
        ? `${ptIcon('plus')}<span>Drop patches here or click to add…</span>`
        : `<span>Drop patch files here</span><span class="pt-dim">.ips · .bps · .asm · patched ROM — hold Shift in VS Code</span>`;

    const side = document.querySelector<HTMLElement>('.pt-side');
    const prevScroll = side?.scrollTop ?? 0;
    const focusSel = patchFocusSelector();
    $('pt-patches').innerHTML = v.patches.length ? v.patches.map((p, i) => patchRowHtml(p, i, v.soloId === p.id, selectedPatchId === p.id && !selectedCell, expertMode)).join('')
        : '<li class="pt-empty">No patches yet: drop files on this page, or use Add Patch…</li>';
    const on = v.patches.filter((p) => p.enabled && !p.error).length;
    const valid = v.patches.filter((p) => !p.error).length;
    $('pt-patch-count').textContent = v.patches.length ? `${on} of ${v.patches.length} on` : '';
    $('pt-patch-acts').hidden = v.patches.length === 0;
    $('pt-reload-all').hidden = !v.patches.some((p) => !!p.path);
    $('pt-toggle-all').textContent = on > 0 ? 'All off' : 'All on';
    ($('pt-toggle-all') as HTMLButtonElement).disabled = valid === 0;
    $('pt-priority-hint').hidden = v.patches.length < 2;

    $('pt-coll-count').textContent = `${bad} to fix${v.counts.same ? ` · ${v.counts.same} shared` : ''}`;
    $('pt-coll-chips').hidden = v.collisions.length === 0;
    document.querySelectorAll<HTMLElement>('[data-coll-filter]').forEach((b) => b.classList.toggle('is-sel', b.dataset.collFilter === collFilter));

    const sum = $('pt-coll-summary');
    sum.hidden = bad === 0;
    if (bad > 0) {
        sum.className = 'pt-summary-card';
        sum.innerHTML = (v.counts.extConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.extConflicts}</b> in Extension memory${v.options.autocorrect ? '' : ' — Autocorrect can move these'}</span>${v.options.autocorrect ? '' : '<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Autocorrect</button>'}</div>` : '')
            + (v.counts.gameConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.gameConflicts}</b> in Game memory — turn a patch off or edit it</span></div>` : '');
    }

    const list = filteredCollisions(v);
    $('pt-colls').innerHTML = (list.length ? list.map(({ c, idx }) => collisionRowHtml(c, idx, selectedCollIdx === idx)).join('')
        : `<li class="pt-empty">${v.collisions.length ? 'No collisions match this filter.' : v.patches.length ? 'None: no two patches write the same bytes.' : 'Nothing to compare yet.'}</li>`)
        + v.stuck.map((s) => `<li class="pt-coll is-conflict"><div class="pt-coll-top"><span class="pt-badge is-err">Stuck</span></div><div class="pt-coll-where">${esc(s)}</div></li>`).join('')
        + (v.counts.total > v.counts.listed ? `<li class="pt-empty">${v.counts.total - v.counts.listed} more not listed</li>` : '');

    if (side) side.scrollTop = prevScroll;
    if (focusSel) document.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true });
    const badIdx = badCollisionIndices(v);
    $('pt-stepper').hidden = badIdx.length === 0;
    const pos = badIdx.indexOf(selectedCollIdx);
    $('pt-step-lbl').textContent = pos >= 0 ? `${pos + 1}/${badIdx.length}` : `${badIdx.length}`;

    const ext = v.layout.rows > v.layout.cleanRows;
    $('pt-legend').innerHTML = `<span><i class="pt-sw is-patch"></i>Patch color</span><span><i class="pt-sw is-err"></i>Conflict (red edge)</span>`
        + `<span><i class="pt-sw is-shared"></i>Shared bytes</span><span><i class="pt-sw ${v.checksum === 'stale' ? 'is-sum-warn' : 'is-sum-ok'}"></i>Checksum ${v.checksum === 'stale' ? 'stale' : 'fixed'}</span><span><i class="pt-sw"></i>Game</span>${ext ? '<span><i class="pt-sw is-ext"></i>Extension</span>' : ''}`;
    setExportButtonBusy('pt-export', busy || !!v.blocked);
    const btn = document.getElementById('pt-export');
    if (btn) btn.title = v.blocked ?? 'Build the ROM with every patch that is on, in list order';
    $('pt-norom').hidden = !!v.rom; $('pt-dock').hidden = !v.rom; $('pt-legend').hidden = !v.rom;
    map.set(v);
    map.pin(selectedPatchId ? v.patches.find((p) => p.id === selectedPatchId && p.enabled) ?? null : null);
    updateDock(); hud(null);
    if (selectedCell && v.rom) post({ command: 'inspect', cell: selectedCell.cell, focusAt: selectedCell.focusAt });
    renderInspector();
}

function hud(html: string | null): void {
    const v = view;
    if (html !== null) { $('pt-hud').innerHTML = html; return; }
    $('pt-hud').textContent = v?.rom ? `${plural(v.layout.rows, 'bank')} of ${fmtSize(v.layout.bankBytes)} · cell ${fmtSize(v.layout.cellBytes)}${v.totalWritten ? ` · ${fmtSize(v.totalWritten)} written` : ''}` : '';
}

function toast(text: string, kind: string): void {
    const t = document.createElement('div');
    t.className = `pt-toast is-${kind}`;
    t.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    t.innerHTML = `<span>${esc(text)}</span><button type="button" class="pt-icon-btn" aria-label="Dismiss">${ptIcon('close')}</button>`;
    t.querySelector('button')!.addEventListener('click', () => t.remove());
    $('pt-toasts').appendChild(t);
    if (kind === 'err') return;
    let left = 4500;
    const tick = setInterval(() => { if (!t.matches(':hover')) left -= 250; if (left <= 0) { clearInterval(tick); t.remove(); } }, 250);
}

function selectCollision(idx: number): void {
    if (!view || idx < 0 || idx >= view.collisions.length) return;
    selectedCollIdx = idx;
    const c = view.collisions[idx];
    selectedPatchId = null; selectedCell = { cell: c.first, focusAt: c.at };
    map.pin(null); map.show(c.first, c.last);
    post({ command: 'inspect', cell: c.first, focusAt: c.at });
    document.querySelectorAll('.pt-coll.is-sel').forEach((n) => n.classList.remove('is-sel'));
    const li = document.querySelector<HTMLElement>(`[data-coll="${idx}"]`);
    if (li) { li.classList.add('is-sel'); li.scrollIntoView({ block: 'nearest' }); li.classList.add('ui-flash'); setTimeout(() => li.classList.remove('ui-flash'), 600); }
    const badIdx = badCollisionIndices(view);
    const pos = badIdx.indexOf(idx);
    $('pt-step-lbl').textContent = pos >= 0 ? `${pos + 1}/${badIdx.length}` : `${badIdx.length}`;
}
function stepConflict(dir: 1 | -1): void {
    if (!view) return;
    const badIdx = badCollisionIndices(view);
    if (!badIdx.length) return;
    const pos = badIdx.indexOf(selectedCollIdx);
    selectCollision(badIdx[pos < 0 ? (dir > 0 ? 0 : badIdx.length - 1) : (pos + dir + badIdx.length) % badIdx.length]);
}
function closeInspector(): void {
    selectedCell = null; lastInspection = null; selectedPatchId = null; selectedCollIdx = -1;
    map.pin(null); map.show(null);
    document.querySelectorAll('.pt-patch.is-sel,.pt-coll.is-sel').forEach((n) => n.classList.remove('is-sel'));
    renderInspector();
}

document.addEventListener('click', (e) => {
    const tgt = e.target as HTMLElement;
    if (isHelpPopoverOpen() && !tgt.closest('.pt-popover,#pt-help-btn')) closeHelpPopover();
    const el = tgt.closest<HTMLElement>('[data-act],[data-option],[data-remove],[data-solo],[data-reload],[data-reveal],[data-export-moved],[data-toggle-off],[data-move-step],[data-jump-cell],[data-coll],[data-coll-filter],[data-step-coll],[data-dock],.pt-patch');
    if (!el) return;
    if (el.dataset.toggleOff) return post({ command: 'toggle', id: el.dataset.toggleOff, on: false });
    if (el.dataset.solo) return post({ command: 'solo', id: el.dataset.solo });
    if (el.dataset.reload) return post({ command: 'reload', id: el.dataset.reload });
    if (el.dataset.reveal) return post({ command: 'reveal', id: el.dataset.reveal });
    if (el.dataset.exportMoved) return post({ command: 'exportMoved', id: el.dataset.exportMoved });
    if (el.dataset.remove) return post({ command: 'remove', id: el.dataset.remove });
    if (el.dataset.moveStep && view) { const i = view.patches.findIndex((p) => p.id === el.dataset.moveStep); if (i >= 0) post({ command: 'move', id: el.dataset.moveStep, index: i + Number(el.dataset.dir ?? 0) }); return; }
    if (el.dataset.jumpCell) { const cell = Number(el.dataset.jumpCell); selectedCollIdx = -1; selectedPatchId = null; selectedCell = { cell, focusAt: null }; map.pin(null); map.show(cell, cell); return post({ command: 'inspect', cell, focusAt: null }); }
    if (el.dataset.collFilter) { collFilter = el.dataset.collFilter as CollFilter; saveState(); if (view) render(view); return; }
    if (el.dataset.stepColl) return stepConflict(Number(el.dataset.stepColl) > 0 ? 1 : -1);
    if (el.dataset.dock) { const d = el.dataset.dock; if (d === 'regions') { showRegions = !showRegions; map.setShowRegions(showRegions); } else if (d === 'hooks') { hooksMode = hooksMode === 'selected' ? 'all' : hooksMode === 'all' ? 'off' : 'selected'; map.setHooksMode(hooksMode); } else if (d === 'zoomIn') map.setZoom(map.getZoom() * 1.25); else if (d === 'zoomOut') map.setZoom(map.getZoom() / 1.25); else if (d === 'zoomFit') map.fit(); updateDock(); saveState(); return; }
    if (el.dataset.option) return post({ command: 'option', key: el.dataset.option, on: el.dataset.forceOn ? true : el.getAttribute('aria-pressed') !== 'true' });
    if (el.dataset.coll) return selectCollision(+el.dataset.coll);
    if (el.dataset.act) {
        const act = el.dataset.act;
        if (act === 'toggleExpert' || act === 'enableExpert') { expertMode = act === 'enableExpert' ? true : !expertMode; syncExpert(); saveState(); if (view) render(view); return; }
        if (act === 'toggleHelp') return toggleHelpPopover(el, view);
        if (act === 'closeInspector') return closeInspector();
        if (act === 'jumpFirstConflict') return stepConflict(1);
        if (act === 'reloadAll') return post({ command: 'reload' });
        if (act === 'toggleAll' && view) return post({ command: 'setAll', on: !view.patches.some((p) => p.enabled && !p.error) });
        if (act === 'askClear') { $('pt-patch-acts').hidden = true; $('pt-clear-confirm').hidden = false; return; }
        if (act === 'cancelClear') { $('pt-clear-confirm').hidden = true; $('pt-patch-acts').hidden = !view?.patches.length; return; }
        if (act === 'confirmClear') { $('pt-clear-confirm').hidden = true; closeInspector(); return post({ command: 'clear' }); }
        return post({ command: act });
    }
    if (el.classList.contains('pt-patch') && !tgt.closest('input,button') && view) {
        const id = el.dataset.id!;
        selectedCell = null; lastInspection = null; selectedCollIdx = -1;
        selectedPatchId = selectedPatchId === id ? null : id;
        map.pin(selectedPatchId ? view.patches.find((x) => x.id === selectedPatchId && x.enabled) ?? null : null);
        map.show(null);
        document.querySelectorAll('.pt-patch.is-sel,.pt-coll.is-sel').forEach((n) => n.classList.remove('is-sel'));
        if (selectedPatchId) el.classList.add('is-sel');
        renderInspector();
    }
});

document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.toggle) post({ command: 'toggle', id: el.dataset.toggle, on: el.checked });
});

document.addEventListener('keydown', (e) => {
    const tgt = e.target as HTMLElement;
    if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
        if (isHelpPopoverOpen()) return closeHelpPopover();
        const toasts = document.querySelectorAll('.pt-toast');
        if (toasts.length) { toasts.forEach((t) => t.remove()); return; }
        return closeInspector();
    }
    const coll = tgt.closest<HTMLElement>('[data-coll]');
    if (coll && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); coll.click(); return; }
    const patch = tgt.closest<HTMLElement>('.pt-patch');
    if (patch && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        return post({ command: 'move', id: patch.dataset.id, index: Number(patch.dataset.index) + (e.key === 'ArrowUp' ? -1 : 1) });
    }
    if (e.key === '[') stepConflict(-1);
    else if (e.key === ']') stepConflict(1);
    else if (e.key === '+' || e.key === '=') { map.setZoom(map.getZoom() * 1.25); updateDock(); }
    else if (e.key === '-') { map.setZoom(map.getZoom() / 1.25); updateDock(); }
    else if (e.key === '0') { map.fit(); updateDock(); }
});

const split = $('pt-split');
split.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    split.classList.add('is-dragging');
    const onMove = (mv: PointerEvent) => applySideWidth(window.innerWidth - mv.clientX);
    const onUp = () => { split.classList.remove('is-dragging'); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); saveState(); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
});
split.addEventListener('dblclick', () => { applySideWidth(DEFAULT_SIDE); saveState(); });
split.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { applySideWidth(sideWidth + 16); saveState(); }
    else if (e.key === 'ArrowRight') { applySideWidth(sideWidth - 16); saveState(); }
});

$('pt-patches').addEventListener('mouseover', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
    const p = li && view ? view.patches.find((x) => x.id === li.dataset.id) : undefined;
    map.link(p && p.enabled ? p : null);
});
$('pt-patches').addEventListener('mouseleave', () => map.link(null));
const canvas = $('pt-canvas');
canvas.addEventListener('mousemove', (e) => {
    const h = map.hit(e);
    map.setHoveredCell(h?.cell ?? null);
    if (!h) return hud(null);
    const state = h.state & 7;
    const what = state === CELL.conflict ? '<span class="pt-err">conflict</span>' : state === CELL.stale ? 'checksum (stale)' : state === CELL.checksum ? 'checksum (fixed)' : h.state & CELL.ext ? 'extension' : '';
    const reg = h.region ? `<span class="pt-region-pill">${esc(h.region.name || h.region.kind)}</span>` : '';
    const owners = h.owners.map((o) => `<span class="pt-coll-patch"><i class="pt-dot pt-c${o.color % PALETTE_SIZE}"></i>${esc(o.name)}</span>`).join('');
    const addr = expertMode ? `<span>${hex(h.from)}–${hex(h.to)}${h.bus !== null ? ` · ${bus(h.bus)}` : ''}</span>` : '';
    hud(`${reg}${addr}${owners}${what ? `<span>· ${what}</span>` : ''}`);
});
canvas.addEventListener('mouseleave', () => { map.setHoveredCell(null); hud(null); });
canvas.addEventListener('click', (e) => {
    const h = map.hit(e);
    if (!h || !view) return;
    const k = view.collisions.findIndex((c) => h.cell >= c.first && h.cell <= c.last);
    if (k >= 0) return selectCollision(k);
    selectedCollIdx = -1; selectedPatchId = null; selectedCell = { cell: h.cell, focusAt: null };
    map.pin(null); map.show(h.cell, h.cell);
    document.querySelectorAll('.pt-patch.is-sel,.pt-coll.is-sel').forEach((n) => n.classList.remove('is-sel'));
    post({ command: 'inspect', cell: h.cell, focusAt: null });
});

let dragging: string | null = null;
let dropAfter = false;
$('pt-patches').addEventListener('dragstart', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
    if (!li || !e.dataTransfer) return;
    dragging = li.dataset.id!;
    e.dataTransfer.setData(ROW_TYPE, dragging);
    e.dataTransfer.effectAllowed = 'move';
    li.classList.add('is-dragging');
});
$('pt-patches').addEventListener('dragend', () => { dragging = null; dropAfter = false; document.querySelectorAll('.is-dragging,.is-drop-above,.is-drop-below').forEach((n) => n.classList.remove('is-dragging', 'is-drop-above', 'is-drop-below')); });
const isRow = (e: DragEvent) => !!dragging || !!e.dataTransfer?.types.includes(ROW_TYPE);
document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = isRow(e) ? 'move' : 'copy';
    if (isRow(e)) {
        document.querySelectorAll('.is-drop-above,.is-drop-below').forEach((n) => n.classList.remove('is-drop-above', 'is-drop-below'));
        const row = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
        if (row) { const r = row.getBoundingClientRect(); dropAfter = e.clientY >= r.top + r.height / 2; row.classList.add(dropAfter ? 'is-drop-below' : 'is-drop-above'); }
    } else $('pt-overlay').hidden = false;
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('pt-overlay').hidden = true; });
document.addEventListener('drop', async (e) => {
    e.preventDefault();
    $('pt-overlay').hidden = true;
    if (isRow(e)) {
        const target = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
        if (dragging && target) {
            const from = view?.patches.findIndex((p) => p.id === dragging) ?? -1;
            let next = +target.dataset.index! + (dropAfter ? 1 : 0);
            if (from >= 0 && from < next) next--;
            post({ command: 'move', id: dragging, index: next });
        }
        return;
    }
    const dt = e.dataTransfer;
    if (!dt) return;
    const uris = droppedUris(dt);
    if (uris.length) return post({ command: 'drop', uris });
    const files = await Promise.all([...dt.files].map(async (f) => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { name: f.name, data: btoa(bin) };
    }));
    post(files.length ? { command: 'dropFiles', files } : { command: 'dropNothing' });
});

bindExportButton('pt-export', (target) => { busy = true; setExportButtonBusy('pt-export', true); post({ command: 'export', target }); });
window.addEventListener('message', (e: MessageEvent) => {
    const m = e.data as { command: string; view?: PatcherView; inspection?: CellInspection | null; focusAt?: number | null; text?: string; kind?: string; target?: string; error?: boolean };
    if (m.command === 'state' && m.view) render(m.view);
    else if (m.command === 'inspected') {
        lastInspection = m.inspection ?? null;
        if (m.focusAt !== undefined && selectedCell) selectedCell.focusAt = m.focusAt;
        renderInspector();
    } else if (m.command === 'toast') toast(m.text ?? '', m.kind ?? 'info');
    else if (m.command === 'exported') {
        busy = false;
        if (view) setExportButtonBusy('pt-export', !!view.blocked);
        if (!m.error && !isFileTarget(m.target)) toast(exportDoneText('play'), 'ok');
    }
});
post({ command: 'ready' });
