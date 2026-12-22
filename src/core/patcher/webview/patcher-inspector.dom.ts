// Ownership: Patcher Inspector drawer renderers (Cell/Collision Byte Diff + Patch Detail),
// monochrome SVG icons, and the portal-mounted ⓘ Help popover. Pure HTML string builders +
// popover lifecycle; zero inline styles, zero emojis, zero raw hexes.

import { uiIconSvg } from '../../webview/ui/icons';
import { PALETTE_SIZE } from '../cells';
import type { CellInspection, InspectedRun } from '../inspect';
import type { PatcherView, PatchRow } from '../model';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
export const hex = (n: number, w = 6) => '$' + n.toString(16).toUpperCase().padStart(w, '0');
export const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
export const bus = (b: number | null) => (b === null ? '' : `$${(b >> 16).toString(16).toUpperCase().padStart(2, '0')}:${(b & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`);
export const fmtSize = (n: number) => (n >= 0x100000 ? `${+(n / 0x100000).toFixed(2)} MB` : n >= 1024 ? `${+(n / 1024).toFixed(1)} KB` : `${n} B`);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const FORMAT: Record<string, string> = { ips: 'IPS', bps: 'BPS', asar: 'Asar', rom: 'ROM' };

type PtIcon = 'close' | 'grip' | 'folder' | 'arrow-up' | 'arrow-down' | 'prev' | 'next' | 'solo' | 'trash' | 'plus' | 'download' | 'check' | 'warn';
const PT_ICON_PATHS: Record<PtIcon, string> = {
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    grip: '<circle cx="6" cy="4" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="4" r="1" fill="currentColor" stroke="none"/><circle cx="6" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="6" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="12" r="1" fill="currentColor" stroke="none"/>',
    folder: '<path d="M2 4.5h4.2l1.3 1.5H14v6.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/>',
    'arrow-up': '<path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7"/>',
    'arrow-down': '<path d="M8 3.5v9M4.5 9L8 12.5 11.5 9"/>',
    prev: '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
    next: '<path d="M6 3.5L10.5 8l-4.5 4.5"/>',
    solo: '<circle cx="8" cy="8" r="3"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2"/>',
    trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    download: '<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13h10"/>',
    check: '<path d="M3.2 8.2l3.1 3.1 6.5-6.6"/>',
    warn: '<path d="M8 2.2l6.2 11H1.8z"/><path d="M8 6.5v3.2"/><circle cx="8" cy="11.4" r="0.65" fill="currentColor" stroke="none"/>',
};

export function ptIcon(name: PtIcon, cls = ''): string {
    const c = cls ? ` class="${esc(cls)}"` : '';
    return `<svg${c} width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PT_ICON_PATHS[name]}</svg>`;
}

export const infoIcon = () => uiIconSvg('info');
export const refreshIcon = () => uiIconSvg('refresh');

function toAscii(bytes: number[]): string {
    return bytes.map((b) => (b >= 0x20 && b < 0x7f ? esc(String.fromCharCode(b)) : '.')).join('');
}

function renderRun(run: InspectedRun, view: PatcherView, isFocused: boolean, expertMode: boolean): string {
    const badgeCls = run.kind === 'conflict' || run.kind === 'revert' ? 'is-err' : run.kind === 'checksum' ? (view.checksum === 'fixed' ? 'is-ok' : 'is-warn') : run.kind === 'written' ? 'is-ok' : '';
    const label = run.kind === 'conflict' ? 'Conflict' : run.kind === 'revert' ? 'Revert' : run.kind === 'same' ? 'Shared' : run.kind === 'checksum' ? 'Checksum' : 'Written';
    const isConflict = run.kind === 'conflict' || run.kind === 'revert';
    const showAutocorrect = run.isExt && isConflict && !view.options.autocorrect;
    const insight = run.insight;
    const insightBar = insight ? `<div class="pt-insight">
  <span class="pt-tag is-ext">${esc(insight.label)}</span>
  ${insight.compressionLabel ? `<span class="pt-tag">${esc(insight.compressionLabel)}</span>` : ''}
  <span class="pt-insight-text">${esc(insight.summary)}</span>
</div>` : '';

    const head = `<div class="pt-run-head">
    <span class="pt-badge ${badgeCls}">${label}</span>
    <span class="pt-mono pt-expert-only">${hex(run.at)}${run.bus !== null ? ` <span class="pt-dim">${bus(run.bus)}</span>` : ''}</span>
    <span class="pt-dim pt-expert-only">${plural(run.length, 'byte')}${run.truncated ? ' (first 64 shown)' : ''}</span>
    ${run.where ? `<span class="pt-region-pill">${esc(run.where)}</span>` : ''}
    <span class="pt-spacer"></span>
    ${!expertMode ? `<button type="button" class="pt-mini-btn" data-act="enableExpert" title="Switch to Expert mode to inspect raw hex bytes">Show hex</button>` : ''}
    ${showAutocorrect ? `<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Enable Autocorrect</button>` : ''}
  </div>`;

    if (!expertMode) {
        const winners = run.patches.map((p, idx) => {
            const win = isConflict && idx === run.patches.length - 1 ? '<span class="pt-tag is-win">wins</span>' : '';
            return `<div class="pt-simple-row"><span class="pt-diff-lbl"><i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i><span class="pt-order">#${p.order}</span><span class="pt-diff-name" title="${esc(p.name)}">${esc(p.name)}</span>${win}</span><span class="pt-spacer"></span><span class="pt-diff-acts"><button type="button" class="pt-mini-btn" data-toggle-off="${p.id}">Off</button><button type="button" class="pt-mini-btn${view.soloId === p.id ? ' is-sel' : ''}" data-solo="${p.id}">Solo</button></span></div>`;
        }).join('');
        return `<section class="pt-run${isFocused ? ' is-focused' : ''}">${head}${insightBar}<div class="pt-simple-list">${winners}</div></section>`;
    }

    const cleanLen = run.clean.length;
    const byteCols = Math.max(cleanLen, ...run.patches.map((p) => p.bytes.length));
    const headHex = Array.from({ length: byteCols }, (_, i) => `<span class="pt-bcell pt-bidx">${hex2((run.at + i) & 0xff)}</span>`).join('');
    const cleanCells = cleanLen
        ? run.clean.map((b) => `<span class="pt-bcell">${hex2(b)}</span>`).join('') + (byteCols > cleanLen ? `<span class="pt-bcell pt-dim">--</span>`.repeat(byteCols - cleanLen) : '')
        : `<span class="pt-bcell pt-dim">--</span>`.repeat(byteCols);
    const patchRows = run.patches.map((p, idx) => {
        const isWinner = isConflict && idx === run.patches.length - 1;
        const cells = p.bytes.map((b, bi) => {
            const cleanByte = bi < cleanLen ? run.clean[bi] : undefined;
            const diffVals = new Set(run.patches.map((q) => q.bytes[bi]));
            let cls = 'pt-bcell';
            if (isConflict && diffVals.size > 1) cls += ' is-clash';
            else if (cleanByte !== undefined && b === cleanByte && isConflict) cls += ' is-rev';
            else if (cleanByte === undefined || b !== cleanByte) cls += ' is-diff';
            return `<span class="${cls}">${hex2(b)}</span>`;
        }).join('');
        return `<div class="pt-diff-row">
  <span class="pt-diff-lbl"><i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i><span class="pt-order">#${p.order}</span><span class="pt-diff-name" title="${esc(p.name)}">${esc(p.name)}</span>${isWinner ? '<span class="pt-tag is-win">wins</span>' : ''}</span>
  <span class="pt-diff-bytes">${cells}</span>
  <span class="pt-diff-ascii">${toAscii(p.bytes)}</span>
  <span class="pt-diff-acts"><button type="button" class="pt-mini-btn" data-toggle-off="${p.id}" title="Turn off ${esc(p.name)}">Off</button><button type="button" class="pt-mini-btn${view.soloId === p.id ? ' is-sel' : ''}" data-solo="${p.id}" title="Solo ${esc(p.name)}">Solo</button></span>
</div>`;
    }).join('');
    return `<section class="pt-run${isFocused ? ' is-focused' : ''}">${head}${insightBar}
  <div class="pt-diff-scroll"><div class="pt-diff-grid">
    <div class="pt-diff-row is-head"><span class="pt-diff-lbl pt-dim">Source</span><span class="pt-diff-bytes">${headHex}</span><span class="pt-diff-ascii pt-dim">ASCII</span><span class="pt-diff-acts"></span></div>
    <div class="pt-diff-row is-clean"><span class="pt-diff-lbl"><span class="pt-dim">Clean ROM</span></span><span class="pt-diff-bytes">${cleanCells}</span><span class="pt-diff-ascii pt-dim">${cleanLen ? toAscii(run.clean) : '(extension)'}</span><span class="pt-diff-acts"></span></div>
    ${patchRows}
  </div></div></section>`;
}

export function renderCellInspector(insp: CellInspection, view: PatcherView, focusAt?: number | null, expertMode = false): string {
    const extConflict = insp.isExt && insp.runs.some((r) => r.kind === 'conflict' || r.kind === 'revert');
    if (!expertMode) {
        const targetRun = insp.runs.find((r) => focusAt !== null && focusAt !== undefined && focusAt >= r.at && focusAt < r.at + r.length)
            ?? insp.runs.find((r) => r.kind === 'conflict' || r.kind === 'revert')
            ?? insp.runs[0];
        if (!targetRun) return '';
        const place = insp.isExt ? 'Extra space' : (insp.regionName || insp.regionKind || 'Game data');
        const offBtns = targetRun.patches.map((p) => `<button type="button" class="pt-mini-btn" data-toggle-off="${p.id}"><i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i>Turn off ${esc(p.name)}</button>`).join('');
        const autoBtn = extConflict && !view.options.autocorrect
            ? `<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Fix automatically</button>`
            : '';
        return `<div class="pt-insp-head">
  <span class="pt-badge is-err">Conflict</span>
  <span class="pt-region-pill${insp.isExt ? ' is-ext' : ''}">${esc(place)}</span>
  <span class="pt-spacer"></span>
  <button type="button" class="pt-mini-btn" data-act="enableExpert">Details (Expert)</button>
  <button type="button" class="pt-icon-btn" data-act="closeInspector" aria-label="Close" title="Close (Esc)">${ptIcon('close')}</button>
</div>
<div class="pt-insp-body"><div class="pt-begin-row"><span>These patches change the same part of the game:</span><div class="pt-begin-acts">${autoBtn}${offBtns}</div></div></div>`;
    }
    const regText = insp.regionKind
        ? (insp.regionName && insp.regionName !== insp.regionKind ? `${insp.regionKind} · ${insp.regionName}` : insp.regionKind)
        : (insp.isExt ? 'Extension memory' : 'Code or unmapped');
    const runsHtml = insp.runs.length
        ? insp.runs.map((r) => renderRun(r, view, focusAt !== null && focusAt !== undefined && focusAt >= r.at && focusAt < r.at + r.length, expertMode)).join('')
        : (!insp.hooks.length && !insp.checksum ? `<p class="pt-insp-empty">No enabled patch writes this cell. Clean region: <b>${esc(regText)}</b>.</p>` : '');
    const checksumHtml = insp.checksum
        ? `<div class="pt-insp-note"><span class="pt-badge ${insp.checksum.fixed ? 'is-ok' : 'is-warn'}">${insp.checksum.fixed ? 'Checksum fixed' : 'Checksum stale'}</span> <span class="pt-mono pt-expert-only">${hex(insp.checksum.at)}${insp.checksum.bus !== null ? ` · ${bus(insp.checksum.bus)}` : ''}</span> <span class="pt-dim">${insp.checksum.fixed ? 'Header checksum and complement will be recomputed on export.' : 'Turn on Fix Checksum to recompute before export.'}</span></div>`
        : '';
    const blocksHtml = expertMode && insp.blocks.length
        ? `<div class="pt-insp-sec"><h3 class="pt-insp-h">Extension blocks (${insp.blocks.length})</h3><ul class="pt-hook-list">${insp.blocks.map((b) => `<li class="pt-block-row${b.suspicious ? ' is-susp' : ''}"><span class="pt-mono">${hex(b.start)}–${hex(b.end - 1)}</span><span class="pt-tag is-ext">${esc(b.label)}</span>${b.compressionLabel ? `<span class="pt-tag">${esc(b.compressionLabel)}</span>` : ''}${b.suspicious ? `<span class="pt-badge is-warn">Suspicious</span>` : `<span class="pt-dim">${b.pointersToStart} ptr${b.pointersToStart === 1 ? '' : 's'} to start</span>`}</li>`).join('')}</ul></div>`
        : '';
    const hooksHtml = expertMode && insp.hooks.length
        ? `<div class="pt-insp-sec"><h3 class="pt-insp-h">Pointers &amp; hooks (${insp.hooks.length})</h3><ul class="pt-hook-list">${insp.hooks.map((h) => {
            const jump = h.direction === 'out' ? h.toCell : h.fromCell;
            const arrow = h.direction === 'out' ? `→ ${bus(h.targetBus) || hex(h.target)}` : `← ${bus(h.atBus) || hex(h.at)}`;
            return `<li><button type="button" class="pt-hook-btn" data-jump-cell="${jump}"><i class="pt-dot pt-c${h.color % PALETTE_SIZE}"></i><span class="pt-badge${h.broken ? ' is-err' : ''}">${h.direction === 'out' ? 'Out' : 'In'} · ${esc(h.label)}</span>${h.trimmed ? '<span class="pt-tag">trimmed</span>' : ''}<span class="pt-mono">${arrow}</span><span class="pt-dim">${esc(h.patchName)}</span>${h.broken ? '<span class="pt-badge is-err">empty target</span>' : ''}</button></li>`;
        }).join('')}</ul></div>`
        : '';
    return `<div class="pt-insp-head">
  <span class="pt-insp-title">Cell</span>
  <span class="pt-mono pt-expert-only"><b>${hex(insp.from)}–${hex(insp.to)}</b>${insp.bus !== null ? ` <span class="pt-dim">${bus(insp.bus)}</span>` : ''}</span>
  <span class="pt-region-pill${insp.isExt ? ' is-ext' : ''}">${esc(regText)}</span>
  <span class="pt-spacer"></span>
  ${extConflict && !view.options.autocorrect ? `<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Autocorrect</button>` : ''}
  <button type="button" class="pt-icon-btn" data-act="closeInspector" aria-label="Close inspector" title="Close (Esc)">${ptIcon('close')}</button>
</div>
<div class="pt-insp-body">${checksumHtml}${blocksHtml}${runsHtml}${hooksHtml}</div>`;
}

export function renderPatchInspector(p: PatchRow, order: number, total: number, view: PatcherView, expertMode = false): string {
    const isSolo = view.soloId === p.id;
    const suspNote = p.suspiciousBlocks > 0
        ? `<div class="pt-insp-note pt-susp-note"><span class="pt-badge is-warn">Suspicious</span> <span>${plural(p.suspiciousBlocks, 'extension block')} ${p.suspiciousBlocks === 1 ? 'has' : 'have'} no pointer to its start.</span></div>`
        : '';
    const aboutHtml = `<div class="pt-insp-note"><span class="pt-tag is-ext">Summary</span> <span>${esc(p.summary || 'No byte changes')}</span></div>${suspNote}`;
    const touchesHtml = p.touches.length
        ? `<ul class="pt-touch-detail">${p.touches.map((t) => {
            const items = t.items.length ? `${t.items.map(esc).join(', ')}${t.more ? ` <span class="pt-dim">(+${t.more} more)</span>` : ''}` : '<span class="pt-dim">Unnamed range</span>';
            return `<li><div class="pt-td-head"><b>${esc(t.kind)}</b><span class="pt-mono pt-dim">${fmtSize(t.bytes)} (${plural(t.bytes, 'byte')})</span></div><div class="pt-td-items">${items}</div></li>`;
        }).join('')}</ul>`
        : `<p class="pt-insp-empty">${p.enabled ? 'No written bytes.' : 'Patch is turned off — enable it to inspect written regions and hooks.'}</p>`;

    const blocksHtml = p.blocks.length
        ? `<ul class="pt-hook-list">${p.blocks.map((b) => `<li><button type="button" class="pt-hook-btn${b.suspicious ? ' is-susp' : ''}" data-jump-cell="${b.fromCell}"><span class="pt-mono">${hex(b.start)}</span><span class="pt-dim">${fmtSize(b.size)}</span><span class="pt-tag is-ext">${esc(b.label)}</span>${b.compressionLabel ? `<span class="pt-tag">${esc(b.compressionLabel)}</span>` : ''}${b.suspicious ? `<span class="pt-badge is-warn" title="${esc(b.suspiciousReason ?? '')}">no ptr</span>` : `<span class="pt-dim">${b.pointersToStart}→</span>`}</button></li>`).join('')}</ul>`
        : '<p class="pt-insp-empty">No extension blocks.</p>';

    const ptrList = p.pointers.length ? p.pointers : p.hooks.map((h) => ({ ...h, label: h.op, trimmed: false, toBlockStart: true }));
    const hooksHtml = ptrList.length
        ? `<ul class="pt-hook-list">${ptrList.slice(0, 32).map((h) => `<li><button type="button" class="pt-hook-btn" data-jump-cell="${h.to}"><span class="pt-badge${h.broken ? ' is-err' : ''}">${esc(h.label)}</span>${h.trimmed ? '<span class="pt-tag">trimmed</span>' : ''}<span class="pt-mono">${hex(h.at)} → ${hex(h.target)}</span>${h.broken ? '<span class="pt-badge is-err">empty space</span>' : ''}</button></li>`).join('')}</ul>`
        : '<p class="pt-insp-empty">No pointers into extension memory.</p>';

    const movesHtml = p.moves.length
        ? p.moves.map((m) => {
            const warns = m.warnings.length ? `<ul class="pt-warn-list">${m.warnings.map((w) => `<li>${ptIcon('warn')} <span>${esc(w)}</span></li>`).join('')}</ul>` : '';
            const rws = m.rewriteList.length
                ? `<details class="pt-rw-details"><summary>${plural(m.rewrites, 'rewrite')}${m.rewrites > m.rewriteList.length ? ` (first ${m.rewriteList.length} shown)` : ''}</summary><div class="pt-rw-list">${m.rewriteList.map((rw) => `<div class="pt-rw-row pt-mono"><span class="pt-dim">${rw.kind}</span><span>${rw.bus !== null ? bus(rw.bus) : hex(rw.at)}</span><span>${hex(rw.was)} → ${hex(rw.now)}</span></div>`).join('')}</div></details>`
                : '';
            return `<div class="pt-move-card"><div class="pt-mono"><b>${hex(m.from)} → ${hex(m.to)}</b> <span class="pt-dim">(${fmtSize(m.span)} span · ${plural(m.rewrites, 'rewrite')})</span></div>${warns}${rws}</div>`;
        }).join('')
        : (p.removedFill >= 256 ? '' : '<p class="pt-insp-empty">Not moved by Autocorrect.</p>');

    const fillHtml = p.removedFill >= 256
        ? `<div class="pt-insp-note"><span class="pt-badge">Fill removed</span> <span class="pt-dim">${fmtSize(p.removedFill)} of trailing $00 growth fill stripped on load. Merged ROM is padded to a valid power-of-two size.</span></div>`
        : '';

    const rightCol = expertMode
        ? `<h3 class="pt-insp-h">Extension blocks (${p.blocks.length})</h3>${blocksHtml}<h3 class="pt-insp-h pt-mt">Pointers &amp; hooks (${ptrList.length})</h3>${hooksHtml}<h3 class="pt-insp-h pt-mt">Autocorrect &amp; fill</h3>${fillHtml}${movesHtml}`
        : `<h3 class="pt-insp-h">Autocorrect &amp; fill</h3>${fillHtml}${movesHtml}<p class="pt-insp-empty pt-mt">Turn on <b>Expert</b> mode to inspect extension blocks, trimmed hooks, and compression details.</p>`;

    return `<div class="pt-insp-head">
  <i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i>
  <span class="pt-order">#${order}</span>
  <span class="pt-insp-title pt-insp-file" title="${esc(p.path ?? p.name)}">${esc(p.name)}</span>
  <span class="pt-dim">${FORMAT[p.format]} · ${fmtSize(p.fileSize)}</span>
  <span class="pt-spacer"></span>
  <button type="button" class="pt-mini-btn${isSolo ? ' is-sel' : ''}" data-solo="${p.id}" ${p.error ? 'disabled' : ''}>${isSolo ? 'Unsolo' : 'Solo'}</button>
  ${p.path ? `<button type="button" class="pt-icon-btn" data-reload="${p.id}" aria-label="Reload ${esc(p.name)}" title="Reload from disk">${refreshIcon()}</button>` : ''}
  ${p.path ? `<button type="button" class="pt-icon-btn" data-reveal="${p.id}" aria-label="Reveal ${esc(p.name)}" title="Reveal in folder">${ptIcon('folder')}</button>` : ''}
  <button type="button" class="pt-icon-btn" data-move-step="${p.id}" data-dir="-1" aria-label="Move up" title="Move up (Alt+Up)" ${order <= 1 ? 'disabled' : ''}>${ptIcon('arrow-up')}</button>
  <button type="button" class="pt-icon-btn" data-move-step="${p.id}" data-dir="1" aria-label="Move down" title="Move down (Alt+Down)" ${order >= total ? 'disabled' : ''}>${ptIcon('arrow-down')}</button>
  ${p.moves.length ? `<button type="button" class="pt-mini-btn" data-export-moved="${p.id}" title="Export relocated IPS against clean ROM">${ptIcon('download')} .moved.ips</button>` : ''}
  <button type="button" class="pt-icon-btn" data-act="closeInspector" aria-label="Close inspector" title="Close (Esc)">${ptIcon('close')}</button>
</div>
<div class="pt-insp-body">${aboutHtml}<div class="pt-insp-cols">
  <div class="pt-insp-sec"><h3 class="pt-insp-h">Regions touched</h3>${touchesHtml}</div>
  <div class="pt-insp-sec">${rightCol}</div>
</div></div>`;
}

let activePopover: HTMLElement | null = null;

export function closeHelpPopover(): void {
    if (!activePopover) return;
    activePopover.remove();
    activePopover = null;
}

export function isHelpPopoverOpen(): boolean { return !!activePopover; }

export function toggleHelpPopover(anchor: HTMLElement, view: PatcherView | null, expertMode = false): void {
    if (activePopover) { closeHelpPopover(); return; }
    const pop = document.createElement('div');
    pop.className = 'pt-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Patcher guide');
    const annLine = view?.annotated
        ? 'Region names are decoded from the selected ROM; turn on <b>Regions</b> in the dock to tint clean areas.'
        : 'No region annotator is registered for this ROM yet, so game bytes are grouped as Code or unmapped.';
    pop.innerHTML = expertMode
        ? `<div class="pt-pop-head"><b>How Patcher Works</b><button type="button" class="pt-icon-btn" data-pop-close="1" aria-label="Close">${ptIcon('close')}</button></div>
<ul class="pt-pop-list">
  <li><b>List order matters:</b> #1 stays put when Autocorrect runs; later patches move their extension banks and win if you force-merge a conflict.</li>
  <li><b>Map colors:</b> Each patch gets its own hue. Diagonal stripes show shared bytes; a red outline marks conflicting bytes; amber dashed marks unreferenced blocks.</li>
  <li><b>Header checksum:</b> Shown as a border + top-right corner triangle (amber when stale, green when fixed) so it never hides a patch color.</li>
  <li><b>Pointers &amp; hooks:</b> Recovers 4-byte long ops (including trimmed hooks), Evermore pointers, and 24-bit pointers to extension block starts.</li>
  <li><b>Regions:</b> ${annLine}</li>
  <li><b>Growth fill:</b> Trailing <code>$00</code> padding past the game end is stripped on load; exported ROMs are padded to a valid power-of-two size.</li>
</ul>
<div class="pt-pop-keys"><span><kbd>[</kbd> <kbd>]</kbd> step conflicts</span><span><kbd>Alt+↑/↓</kbd> reorder</span><span><kbd>+</kbd> <kbd>−</kbd> <kbd>0</kbd> zoom</span><span><kbd>Esc</kbd> close</span></div>`
        : `<div class="pt-pop-head"><b>How Patcher Works</b><button type="button" class="pt-icon-btn" data-pop-close="1" aria-label="Close">${ptIcon('close')}</button></div>
<ol class="pt-pop-list">
  <li><b>Drop patches</b> onto the page (or click <b>Add Patch…</b>). Each patch lights up in its own color on the map.</li>
  <li>If a red conflict appears, press <b>Autocorrect</b> to fix it automatically — or turn one patch off.</li>
  <li>Press <b>Export ROM</b> (or click its arrow for <b>Play</b>) to build your patched game.</li>
</ol>
<p class="pt-insp-empty pt-mt">Need hex diffs, code analysis, or bank labels? Turn on <b>Expert</b>.</p>`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const w = Math.min(340, window.innerWidth - 16);
    pop.style.left = `${Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))}px`;
    pop.style.top = `${Math.min(r.bottom + 6, window.innerHeight - pop.offsetHeight - 8)}px`;
    pop.querySelector('[data-pop-close]')?.addEventListener('click', closeHelpPopover);
    activePopover = pop;
}
