// Ownership: the Patcher page — the header (ROM, Autocorrect, Fix checksum, Add Patch…, Export), the ROM map
// on the left (patcher-map.dom.ts) and the side: the patch list (on/off, reorder by drag, remove) and the
// collisions. Files dropped anywhere on the page are added (from VS Code's Explorer: hold Shift). The host
// (../panel.ts) holds the list and sends the whole view after every change; this page keeps no patch state.

import { bindExportButton, exportButtonHtml, exportDoneText, isFileTarget, setExportButtonBusy } from '../../webview/ui/export-button.dom';
import { CELL, PALETTE_SIZE } from '../cells';
import type { PatcherView, PatchRow } from '../model';
import { RomMap } from './patcher-map.dom';

declare function acquireVsCodeApi(): { postMessage(m: unknown): void };
const vscode = acquireVsCodeApi();
const post = (m: object) => vscode.postMessage(m);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const hex = (n: number, w = 6) => '$' + n.toString(16).toUpperCase().padStart(w, '0');
const bus = (b: number | null) => (b === null ? '' : `$${(b >> 16).toString(16).toUpperCase().padStart(2, '0')}:${(b & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`);
const size = (n: number) => (n >= 0x100000 ? `${+(n / 0x100000).toFixed(2)} MB` : n >= 1024 ? `${+(n / 1024).toFixed(1)} KB` : `${n} B`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const FORMAT: Record<string, string> = { ips: 'IPS', bps: 'BPS', asar: 'Asar', rom: 'ROM' };
const ROW_TYPE = 'application/x-everscript-patch';

const app = document.getElementById('app')!;
app.innerHTML = `
<header class="pt-bar">
  <h1 class="pt-title">Patcher</h1>
  <span class="pt-rom" id="pt-rom"></span>
  <button type="button" class="pt-btn" data-act="switchRom" title="Choose the clean ROM the patches are made for">Switch ROM…</button>
  <span class="pt-spacer"></span>
  <button type="button" class="pt-btn pt-toggle" id="pt-autocorrect" aria-pressed="false" data-option="autocorrect"
    title="Move later patches' code past the game's end out of earlier patches' way, by whole banks, rewriting their pointers (the game's own bytes never move)">Autocorrect</button>
  <button type="button" class="pt-btn pt-toggle" id="pt-checksum" aria-pressed="true" data-option="fixChecksum"
    title="Write the merged ROM's header checksum, grow its size byte and pad a grown ROM">Fix Checksum</button>
  <button type="button" class="pt-btn" data-act="add" title="Add IPS, BPS, Asar or patched ROM files">Add Patch…</button>
  ${exportButtonHtml('pt-export', { tip: 'Build the ROM with every patch that is on, in list order' })}
</header>
<div class="pt-body">
  <section class="pt-mapcol" aria-label="ROM map">
    <div class="pt-hud" id="pt-hud" aria-live="polite"></div>
    <div class="pt-norom" id="pt-norom" hidden><p>Choose the clean ROM your patches are made for.</p>
      <button type="button" class="pt-btn is-primary" data-act="switchRom">Switch ROM…</button></div>
    <div class="pt-scroll" id="pt-scroll"><canvas id="pt-canvas"></canvas></div>
    <div class="pt-legend" id="pt-legend"></div>
  </section>
  <aside class="pt-side">
    <div class="pt-drop" id="pt-dropzone">Drop patch files here<span class="pt-dim">.ips · .bps · .asm · patched ROM — VS Code asks you to hold Shift while dropping</span></div>
    <h2 class="pt-h">Patches <span class="pt-dim" id="pt-patch-count"></span></h2>
    <ol class="pt-list" id="pt-patches"></ol>
    <h2 class="pt-h">Collisions <span class="pt-dim" id="pt-coll-count"></span></h2>
    <ol class="pt-list pt-colls" id="pt-colls"></ol>
  </aside>
</div>
<div class="pt-overlay" id="pt-overlay" hidden><span>Drop to add the patches</span></div>
<div class="pt-toasts" id="pt-toasts"></div>`;

const $ = (id: string) => document.getElementById(id)!;
const map = new RomMap($('pt-canvas') as HTMLCanvasElement, $('pt-scroll'));
let view: PatcherView | null = null;
let busy = false;

function patchRow(p: PatchRow, i: number): string {
    const state = p.error ? `<span class="pt-badge is-err" title="${esc(p.error)}">Not applied</span>`
        : !p.enabled ? '<span class="pt-badge">Off</span>'
        : p.clashes ? `<span class="pt-badge is-err">${plural(p.clashes, 'byte')} clash</span>`
        : `<span class="pt-badge is-ok">${size(p.bytes)}</span>`;
    const touch = p.enabled && !p.error ? p.touches.map((t) => {
        const items = t.items.length ? ` — ${t.items.join(', ')}${t.more ? ` and ${t.more} more` : ''}` : '';
        return `<span class="pt-touch" title="${esc(`${t.kind}: ${t.bytes} bytes${items}`)}"><b>${esc(t.kind)}</b> ${size(t.bytes)}</span>`;
    }).join('') : '';
    const broken = p.hooks.filter((h) => h.broken).length;
    const hooks = p.enabled && p.hooks.length ? `<span class="pt-touch${broken ? ' is-err' : ''}" title="Long jumps (JSL/JML) it writes into the game that land in the extension; hover the row to see them on the map${broken ? `. ${broken} land where no patch writes anything` : ''}"><b>${plural(p.hooks.length, 'hook')}</b>${broken ? ` · ${broken} into empty space` : ''}</span>` : '';
    const fill = p.removedFill >= 256 ? `<div class="pt-sub" title="It grew the ROM by writing $00 past the game's end, after its own last byte. Those bytes carry nothing and would clash with every other patch there; they are left out, and the built ROM is padded to its size anyway.">Fill removed: ${size(p.removedFill)}</div>` : '';
    const moved = fill + p.moves.map((m) => `<div class="pt-sub" title="${esc(m.warnings.join('\n') || `${m.rewrites} pointer and bank bytes rewritten`)}">Moved ${hex(m.from)} → ${hex(m.to)}${m.warnings.length ? ` · ⚠ ${m.warnings.length} to check` : ''}</div>`).join('');
    return `<li class="pt-patch pt-c${p.color % PALETTE_SIZE}${p.enabled ? '' : ' is-off'}${p.error ? ' is-err' : ''}" draggable="true" data-id="${p.id}" data-index="${i}">
  <span class="pt-grip" aria-hidden="true" title="Drag to reorder: earlier patches stay put, later ones win">⋮⋮</span>
  <input type="checkbox" class="pt-switch" data-toggle="${p.id}" ${p.enabled ? 'checked' : ''} aria-label="Use ${esc(p.name)}" ${p.error ? 'disabled' : ''}>
  <span class="pt-name"><span class="pt-file" title="${esc(p.path ?? p.name)}">${esc(p.name)}</span><span class="pt-dim">${FORMAT[p.format]} · ${size(p.fileSize)}${p.error ? ' · ' + esc(p.error) : ''}</span>${touch || hooks ? `<span class="pt-touches">${touch}${hooks}</span>` : ''}${moved}</span>
  ${state}
  <button type="button" class="pt-icon" data-remove="${p.id}" title="Remove from the list" aria-label="Remove ${esc(p.name)}">✕</button>
</li>`;
}

function render(v: PatcherView): void {
    view = v;
    $('pt-rom').innerHTML = v.rom ? `<b>${esc(v.rom.name)}</b> <span class="pt-dim">${v.rom.layout} · ${size(v.rom.size)}</span>` : '<span class="pt-dim">No ROM selected</span>';
    for (const [id, key] of [['pt-autocorrect', 'autocorrect'], ['pt-checksum', 'fixChecksum']] as const) $(id).setAttribute('aria-pressed', String(v.options[key]));
    $('pt-patches').innerHTML = v.patches.length ? v.patches.map(patchRow).join('')
        : '<li class="pt-empty">No patches yet: drop files on this page, or use Add Patch…</li>';
    const on = v.patches.filter((p) => p.enabled && !p.error).length;
    $('pt-patch-count').textContent = v.patches.length ? `${on} of ${v.patches.length} on` : '';
    const bad = v.counts.conflict + v.counts.revert;
    $('pt-coll-count').textContent = `${bad} to fix${v.counts.same ? ` · ${v.counts.same} shared` : ''}`;
    $('pt-colls').innerHTML = (v.collisions.length ? v.collisions.map((c, i) => `<li class="pt-coll is-${c.kind}" tabindex="0" data-coll="${i}">
  <span class="pt-badge ${c.kind === 'same' ? '' : 'is-err'}">${c.kind === 'same' ? 'Shared' : c.kind === 'revert' ? 'Revert' : 'Conflict'}</span>
  <span class="pt-mono">${hex(c.at)}${c.bus !== null ? ` <span class="pt-dim">${bus(c.bus)}</span>` : ''} · ${plural(c.length, 'byte')}</span>
  <span class="pt-sub">${c.where ? `<b>${esc(c.where)}</b> · ` : ''}${c.patches.map((p) => esc(p.name)).join(' · ')}</span>
</li>`).join('') : `<li class="pt-empty">${v.patches.length ? 'None: no two patches write the same bytes.' : 'Nothing to compare yet.'}</li>`)
        + v.stuck.map((s) => `<li class="pt-coll is-conflict"><span class="pt-badge is-err">Stuck</span><span class="pt-sub">${esc(s)}</span></li>`).join('')
        + (v.counts.total > v.counts.listed ? `<li class="pt-empty">${v.counts.total - v.counts.listed} more not listed</li>` : '');
    const ext = v.layout.rows > v.layout.cleanRows;
    $('pt-legend').innerHTML = `<span><i class="pt-sw is-patch"></i>Each patch in its color</span><span><i class="pt-sw is-err"></i>Conflict (striped, red edge)</span>`
        + `<span><i class="pt-sw is-shared"></i>Same bytes (striped)</span><span><i class="pt-sw is-warn"></i>Checksum to fix</span><span><i class="pt-sw"></i>Game</span>${ext ? '<span><i class="pt-sw is-ext"></i>Extension</span>' : ''}`;
    setExportButtonBusy('pt-export', busy || !!v.blocked);
    const btn = document.getElementById('pt-export');
    if (btn) btn.title = v.blocked ?? 'Build the ROM with every patch that is on, in list order';
    $('pt-norom').hidden = !!v.rom;
    $('pt-legend').hidden = !v.rom;
    hud(null);
    map.set(v);
}

function hud(text: string | null): void {
    const v = view;
    $('pt-hud').textContent = text ?? (v?.rom ? `${plural(v.layout.rows, 'bank')} of ${size(v.layout.bankBytes)} · one cell ${size(v.layout.cellBytes)}` : '');
}

function toast(text: string, kind: string): void {
    const t = document.createElement('div');
    t.className = `pt-toast is-${kind}`;
    t.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    t.innerHTML = `<span>${esc(text)}</span><button type="button" class="pt-icon" aria-label="Dismiss">✕</button>`;
    t.querySelector('button')!.addEventListener('click', () => t.remove());
    $('pt-toasts').appendChild(t);
    if (kind !== 'err') {
        let left = 4500;
        const tick = setInterval(() => { if (!t.matches(':hover')) left -= 250; if (left <= 0) { clearInterval(tick); t.remove(); } }, 250);
    }
}

// Clicks: header buttons, switches, remove, collisions.
document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-option],[data-remove],[data-coll]');
    if (!el) return;
    if (el.dataset.act) post({ command: el.dataset.act });
    else if (el.dataset.option) post({ command: 'option', key: el.dataset.option, on: el.getAttribute('aria-pressed') !== 'true' });
    else if (el.dataset.remove) post({ command: 'remove', id: el.dataset.remove });
    else if (el.dataset.coll && view) {
        document.querySelectorAll('.pt-coll.is-sel').forEach((n) => n.classList.remove('is-sel'));
        el.classList.add('is-sel');
        const c = view.collisions[+el.dataset.coll];
        map.show(c.first, c.last);
    }
});
document.addEventListener('keydown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-coll]');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
    if (e.key === 'Escape') document.querySelectorAll('.pt-toast').forEach((t) => t.remove());
});
document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.toggle) post({ command: 'toggle', id: el.dataset.toggle, on: el.checked });
});

// The list ↔ the map: a patch under the pointer outlines its cells.
$('pt-patches').addEventListener('mouseover', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
    const p = li && view ? view.patches.find((x) => x.id === li.dataset.id) : undefined;
    map.link(p && p.enabled ? p : null);
});
$('pt-patches').addEventListener('mouseleave', () => map.link(null));
const canvas = $('pt-canvas');
canvas.addEventListener('mousemove', (e) => {
    const h = map.hit(e);
    if (!h) return hud(null);
    const state = h.state & 7;
    const what = state === CELL.conflict ? 'conflict' : state === CELL.stale ? 'header checksum, to recompute' : state === CELL.checksum ? 'header checksum, fixed' : h.state & CELL.ext ? 'extension' : '';
    const coll = view?.collisions.find((c) => h.cell >= c.first && h.cell <= c.last);
    hud(`${coll?.where ? coll.where + ' · ' : ''}${hex(h.from)}–${hex(h.to)}${h.bus !== null ? ` · ${bus(h.bus)}` : ''}${h.owners.length ? ` · ${h.owners.join(', ')}` : ''}${what ? ` · ${what}` : ''}`);
});
canvas.addEventListener('mouseleave', () => hud(null));
canvas.addEventListener('click', (e) => {
    const h = map.hit(e);
    if (!h || !view) return;
    const k = view.collisions.findIndex((c) => h.cell >= c.first && h.cell <= c.last);
    const li = k >= 0 ? document.querySelector<HTMLElement>(`[data-coll="${k}"]`) : null;
    if (li) { li.click(); li.scrollIntoView({ block: 'nearest' }); li.classList.add('ui-flash'); setTimeout(() => li.classList.remove('ui-flash'), 600); }
});

// Reordering: a row dragged onto another takes its place.
let dragging: string | null = null;
$('pt-patches').addEventListener('dragstart', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
    if (!li || !e.dataTransfer) return;
    dragging = li.dataset.id!;
    e.dataTransfer.setData(ROW_TYPE, dragging);
    e.dataTransfer.effectAllowed = 'move';
    li.classList.add('is-dragging');
});
$('pt-patches').addEventListener('dragend', () => { dragging = null; document.querySelectorAll('.is-dragging,.is-drop-target').forEach((n) => n.classList.remove('is-dragging', 'is-drop-target')); });

// Files dropped anywhere on the page; rows dropped on a row.
const isRow = (e: DragEvent) => !!dragging || !!e.dataTransfer?.types.includes(ROW_TYPE);
document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = isRow(e) ? 'move' : 'copy';
    if (isRow(e)) {
        document.querySelectorAll('.is-drop-target').forEach((n) => n.classList.remove('is-drop-target'));
        (e.target as HTMLElement).closest('.pt-patch')?.classList.add('is-drop-target');
    } else $('pt-overlay').hidden = false;
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('pt-overlay').hidden = true; });
document.addEventListener('drop', async (e) => {
    e.preventDefault();
    $('pt-overlay').hidden = true;
    if (isRow(e)) {
        const target = (e.target as HTMLElement).closest<HTMLElement>('.pt-patch');
        if (dragging && target) post({ command: 'move', id: dragging, index: +target.dataset.index! });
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
    // Nothing readable came with the drop (VS Code keeps some drags to itself): the file dialog instead.
    post(files.length ? { command: 'dropFiles', files } : { command: 'dropNothing' });
});

/** Every file a drag names, in the forms VS Code and the OS use: URI lists, the Explorer's resource and file lists. */
function droppedUris(dt: DataTransfer): string[] {
    const out = new Set<string>();
    const lines = (t: string) => t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const type of ['text/uri-list', 'application/vnd.code.uri-list']) for (const l of lines(dt.getData(type) || '')) out.add(l);
    for (const type of ['resourceurls', 'codefiles']) {
        try { for (const u of JSON.parse(dt.getData(type) || '[]') as string[]) out.add(u); } catch { /* not this form */ }
    }
    if (!out.size) for (const l of lines(dt.getData('text/plain') || '')) if (/^(file:\/\/|\/|[A-Za-z]:\\)/.test(l)) out.add(l);
    return [...out];
}

bindExportButton('pt-export', (target) => {
    busy = true;
    setExportButtonBusy('pt-export', true);
    post({ command: 'export', target });
});

window.addEventListener('message', (e: MessageEvent) => {
    const m = e.data as { command: string; view?: PatcherView; text?: string; kind?: string; target?: string; error?: boolean };
    if (m.command === 'state' && m.view) render(m.view);
    else if (m.command === 'toast') toast(m.text ?? '', m.kind ?? 'info');
    else if (m.command === 'exported') {
        busy = false;
        if (view) setExportButtonBusy('pt-export', !!view.blocked);
        if (!m.error && !isFileTarget(m.target)) toast(exportDoneText('play'), 'ok');
    }
});
post({ command: 'ready' });
