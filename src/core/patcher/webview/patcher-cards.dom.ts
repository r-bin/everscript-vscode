// Ownership: Patcher page shell markup, patch & collision card HTML builders, and drop URI parser.
// Kept separate from patcher.dom.ts so every file under src/core/patcher/ stays under 400 LOC.

import { exportButtonHtml } from '../../webview/ui/export-button.dom';
import { PALETTE_SIZE } from '../cells';
import type { CollisionRow, PatcherView, PatchRow } from '../model';
import { bus, esc, FORMAT, fmtSize, hex, infoIcon, plural, ptIcon, refreshIcon } from './patcher-inspector.dom';

export function appShellHtml(): string {
    return `
<header class="pt-bar">
  <h1 class="pt-title">Patcher</h1>
  <span class="pt-rom" id="pt-rom"></span>
  <button type="button" class="pt-btn" data-act="switchRom" title="Choose the clean ROM the patches are made for">Switch ROM…</button>
  <button type="button" class="pt-status-pill" id="pt-status" data-act="jumpFirstConflict" hidden></button>
  <span class="pt-spacer"></span>
  <button type="button" class="pt-btn pt-toggle" id="pt-autocorrect" aria-pressed="false" data-option="autocorrect"
    title="Automatically move conflicting extra data out of the way">Autocorrect <span class="pt-btn-tag" id="pt-auto-tag" hidden></span></button>
  <button type="button" class="pt-btn pt-toggle pt-expert-only" id="pt-checksum" aria-pressed="true" data-option="fixChecksum"
    title="Write the merged ROM's header checksum, grow its size byte and pad a grown ROM">Fix Checksum</button>
  <button type="button" class="pt-btn" data-act="add" title="Add IPS, BPS, Asar or patched ROM files">Add Patch…</button>
  ${exportButtonHtml('pt-export', { tip: 'Build the ROM with every patch that is on, in list order' })}
  <button type="button" class="pt-btn pt-toggle" id="pt-expert" aria-pressed="false" data-act="toggleExpert"
    title="Show technical details: hex diffs, code/pointer analysis, bank labels, and extra controls">Expert</button>
  <button type="button" class="pt-icon-btn" id="pt-help-btn" data-act="toggleHelp" aria-label="How Patcher works">${infoIcon()}</button>
</header>
<div class="pt-body">
  <section class="pt-mapcol" aria-label="ROM map">
    <div class="pt-hud-bar">
      <div class="pt-hud" id="pt-hud" aria-live="polite"></div>
      <div class="pt-stepper pt-expert-only" id="pt-stepper" hidden>
        <button type="button" class="pt-icon-btn" data-step-coll="-1" aria-label="Previous conflict" title="Previous conflict ([)">${ptIcon('prev')}</button>
        <span class="pt-mono" id="pt-step-lbl"></span>
        <button type="button" class="pt-icon-btn" data-step-coll="1" aria-label="Next conflict" title="Next conflict (])">${ptIcon('next')}</button>
      </div>
    </div>
    <div class="pt-mapwrap">
      <div class="pt-norom" id="pt-norom" hidden><p>Choose the clean ROM your patches are made for.</p>
        <button type="button" class="pt-btn is-primary" data-act="switchRom">Switch ROM…</button></div>
      <div class="pt-scroll" id="pt-scroll"><canvas id="pt-canvas"></canvas></div>
      <div class="pt-dock pt-expert-only" id="pt-dock" hidden>
        <button type="button" class="pt-dock-btn" id="pt-dock-regions" data-dock="regions" aria-pressed="false" title="Tint untouched clean ROM cells by region kind">Regions</button>
        <span class="pt-dock-sep pt-expert-only" aria-hidden="true"></span>
        <button type="button" class="pt-dock-btn pt-expert-only" id="pt-dock-hooks" data-dock="hooks" title="Cycle extension pointer &amp; hook arrows: Selected, All, Off">Hooks: Selected</button>
        <span class="pt-dock-sep" aria-hidden="true"></span>
        <div class="pt-dock-group">
          <button type="button" class="pt-dock-btn" data-dock="zoomOut" aria-label="Zoom out" title="Zoom out (-)">−</button>
          <button type="button" class="pt-dock-btn pt-zoom-lbl" id="pt-dock-zoom" data-dock="zoomFit" title="Reset zoom to fit (0)">Fit</button>
          <button type="button" class="pt-dock-btn" data-dock="zoomIn" aria-label="Zoom in" title="Zoom in (+)">+</button>
        </div>
      </div>
    </div>
    <div class="pt-legend" id="pt-legend"></div>
    <section class="pt-inspector" id="pt-inspector" aria-label="Inspector" hidden></section>
  </section>
  <div class="pt-split" id="pt-split" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize side panel" title="Drag to resize · Double-click to reset · Arrow keys to nudge"></div>
  <aside class="pt-side">
    <button type="button" class="pt-drop" id="pt-dropzone" data-act="add"></button>
    <div class="pt-sec-head">
      <h2 class="pt-h">Patches <span class="pt-dim" id="pt-patch-count"></span></h2>
      <span class="pt-spacer"></span>
      <span class="pt-sec-acts" id="pt-patch-acts" hidden>
        <button type="button" class="pt-icon-btn pt-expert-only" id="pt-reload-all" data-act="reloadAll" aria-label="Reload all patches from disk" title="Reload all disk-backed patches">${refreshIcon()}</button>
        <button type="button" class="pt-mini-btn" id="pt-toggle-all" data-act="toggleAll">All off</button>
        <button type="button" class="pt-mini-btn" id="pt-clear-btn" data-act="askClear">Clear</button>
      </span>
      <span class="pt-confirm" id="pt-clear-confirm" hidden>Clear all? <button type="button" class="pt-mini-btn is-danger" data-act="confirmClear">Confirm</button><button type="button" class="pt-mini-btn" data-act="cancelClear">Cancel</button></span>
    </div>
    <p class="pt-hint pt-expert-only" id="pt-priority-hint" hidden>#1 stays put under Autocorrect · later patch wins</p>
    <ol class="pt-list" id="pt-patches"></ol>
    <div class="pt-sec-head">
      <h2 class="pt-h">Conflicts <span class="pt-dim" id="pt-coll-count"></span></h2>
      <span class="pt-spacer"></span>
      <div class="pt-chips pt-expert-only" id="pt-coll-chips" hidden>
        <button type="button" class="pt-chip" data-coll-filter="all">All</button>
        <button type="button" class="pt-chip" data-coll-filter="fix">To fix</button>
        <button type="button" class="pt-chip" data-coll-filter="shared">Shared</button>
      </div>
    </div>
    <div id="pt-coll-summary" hidden></div>
    <ol class="pt-list pt-colls" id="pt-colls"></ol>
  </aside>
</div>
<div class="pt-overlay" id="pt-overlay" hidden><span>Drop to add the patches</span></div>
<div class="pt-toasts" id="pt-toasts"></div>`;
}

export function patchRowHtml(p: PatchRow, i: number, isSolo: boolean, isSelected: boolean, expertMode = false): string {
    const sel = isSelected ? ' is-sel' : '';
    const cls = `pt-patch pt-c${p.color % PALETTE_SIZE}${p.enabled ? '' : ' is-off'}${p.error ? ' is-err' : ''}${sel}`;
    if (!expertMode) {
        const badge = p.error ? `<span class="pt-badge is-err" title="${esc(p.error)}">Error</span>`
            : !p.enabled ? '<span class="pt-badge">Off</span>'
            : p.clashes ? '<span class="pt-badge is-err">Conflict</span>'
            : '<span class="pt-badge is-ok">Ready</span>';
        const fixedTag = p.moves.length ? '<span class="pt-tag is-ext">Auto-fixed</span>' : '';
        const text = p.error ? p.error : (p.summary || 'No changes');
        return `<li class="${cls}" draggable="true" tabindex="0" data-id="${p.id}" data-index="${i}">
  <div class="pt-p-top">
    <span class="pt-grip" aria-hidden="true" title="Drag to reorder">${ptIcon('grip')}</span>
    <input type="checkbox" class="pt-switch" data-toggle="${p.id}" ${p.enabled ? 'checked' : ''} aria-label="Use ${esc(p.name)}" ${p.error ? 'disabled' : ''}>
    <span class="pt-file" title="${esc(p.name)}">${esc(p.name)}</span>
    ${fixedTag}${badge}
    <button type="button" class="pt-icon-btn" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}" title="Remove from list">${ptIcon('close')}</button>
  </div>
  <div class="pt-p-summary${p.error ? ' is-err' : ''}" title="${esc(text)}"><span>${esc(text)}</span></div>
</li>`;
    }
    const state = p.error ? `<span class="pt-badge is-err" title="${esc(p.error)}">Not applied</span>`
        : !p.enabled ? '<span class="pt-badge">Off</span>'
        : p.clashes ? `<span class="pt-badge is-err">${plural(p.clashes, 'byte')} clash</span>`
        : `<span class="pt-badge is-ok">${fmtSize(p.bytes)}</span>`;
    const touchParts = p.touches.slice(0, 4).map((t) => {
        const items = t.items.length ? ` — ${t.items.join(', ')}${t.more ? ` and ${t.more} more` : ''}` : '';
        return `<span class="pt-touch" title="${esc(`${t.kind}: ${t.bytes} bytes${items}`)}"><b>${esc(t.kind)}</b> ${fmtSize(t.bytes)}</span>`;
    });
    if (p.touches.length > 4) touchParts.push(`<span class="pt-dim">+${p.touches.length - 4} more</span>`);
    const ptrCount = p.pointers.length || p.hooks.length;
    const broken = p.pointers.length ? p.pointers.filter((h) => h.broken).length : p.hooks.filter((h) => h.broken).length;
    if (ptrCount) touchParts.push(`<span class="pt-touch${broken ? ' is-err' : ''}" title="Pointers &amp; hooks into extension memory"><b>${plural(ptrCount, 'ptr')}</b>${broken ? ` · ${broken} empty` : ''}</span>`);
    const blkKinds = [...new Set(p.blocks.map((b) => b.compressionLabel ? `${b.label} (${b.compressionLabel})` : b.label))];
    const expertText = p.touches.map((t) => `${t.kind} ${fmtSize(t.bytes)}`).concat(blkKinds, ptrCount ? [plural(ptrCount, 'ptr')] : []).join(' · ');
    const summaryHtml = p.error
        ? `<div class="pt-p-summary is-err" title="${esc(p.error)}">${esc(p.error)}</div>`
        : `<div class="pt-p-summary" title="${esc(expertText)}">${touchParts.length ? touchParts.join('') : '<span class="pt-dim">No byte changes</span>'}</div>`;
    const fillTag = p.removedFill >= 256 ? `<span class="pt-tag pt-expert-only" title="${esc(`Fill removed: ${fmtSize(p.removedFill)} of trailing $00 growth fill`)}">Fill −${fmtSize(p.removedFill)}</span>` : '';
    const warnCount = p.moves.reduce((n, m) => n + m.warnings.length, 0);
    const moveTitle = p.moves.map((m) => `Moved ${hex(m.from)} → ${hex(m.to)}${m.warnings.length ? ` · ${m.warnings.length} to check` : ''}`).join('\n');
    const moveTag = p.moves.length ? `<span class="pt-tag is-ext" title="${esc(moveTitle)}">Moved${warnCount ? ' ⚠' : ''}</span>` : '';
    const unrefTag = p.suspiciousBlocks > 0 ? `<span class="pt-tag is-warn" title="${esc(`${plural(p.suspiciousBlocks, 'extension block')} with no pointer to its start — suspicious`)}">⚠ ${p.suspiciousBlocks} unref</span>` : '';
    return `<li class="${cls}" draggable="true" tabindex="0" data-id="${p.id}" data-index="${i}">
  <div class="pt-p-top">
    <span class="pt-grip" aria-hidden="true" title="Drag to reorder">${ptIcon('grip')}</span>
    <span class="pt-order">#${i + 1}</span>
    <input type="checkbox" class="pt-switch" data-toggle="${p.id}" ${p.enabled ? 'checked' : ''} aria-label="Use ${esc(p.name)}" ${p.error ? 'disabled' : ''}>
    <span class="pt-file" title="${esc(p.path ?? p.name)}">${esc(p.name)}</span>
    <span class="pt-p-acts">
      <button type="button" class="pt-icon-btn${isSolo ? ' is-sel' : ''}" data-solo="${p.id}" aria-label="Solo ${esc(p.name)}" title="${isSolo ? 'Restore previous enabled states' : 'Solo this patch'}" ${p.error ? 'disabled' : ''}>${ptIcon('solo')}</button>
      ${p.path ? `<button type="button" class="pt-icon-btn" data-reload="${p.id}" aria-label="Reload ${esc(p.name)}" title="Reload from disk">${refreshIcon()}</button>` : ''}
      ${p.path ? `<button type="button" class="pt-icon-btn" data-reveal="${p.id}" aria-label="Reveal ${esc(p.name)}" title="Reveal in folder">${ptIcon('folder')}</button>` : ''}
      <button type="button" class="pt-icon-btn" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}" title="Remove from list">${ptIcon('close')}</button>
    </span>
  </div>
  <div class="pt-p-meta"><span>${FORMAT[p.format]} · ${fmtSize(p.fileSize)}</span>${moveTag}${unrefTag}${fillTag}<span class="pt-spacer"></span>${state}</div>
  ${summaryHtml}
</li>`;
}

export function collisionRowHtml(c: CollisionRow, idx: number, isSelected: boolean, expertMode = false): string {
    if (!expertMode) {
        const place = c.isExt ? 'Extra space (fixable)' : (c.where || 'Game data');
        const chips = c.patches.map((p) => `<span class="pt-coll-patch"><i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i><span>${esc(p.name)}</span></span>`).join('');
        return `<li class="pt-coll is-${c.kind}${isSelected ? ' is-sel' : ''}" tabindex="0" data-coll="${idx}">
  <div class="pt-coll-top"><span class="pt-badge is-err">Conflict</span><span class="pt-coll-where">${esc(place)}</span></div>
  <div class="pt-coll-patches">${chips}</div>
</li>`;
    }
    const badgeCls = c.kind === 'same' ? '' : 'is-err';
    const kindLabel = c.kind === 'same' ? 'Shared' : c.kind === 'revert' ? 'Revert' : 'Conflict';
    const chips = c.patches.map((p) => `<span class="pt-coll-patch"><i class="pt-dot pt-c${p.color % PALETTE_SIZE}"></i><span>#${p.order} ${esc(p.name)}</span></span>`).join('');
    return `<li class="pt-coll is-${c.kind}${isSelected ? ' is-sel' : ''}" tabindex="0" data-coll="${idx}">
  <div class="pt-coll-top"><span class="pt-badge ${badgeCls}">${kindLabel}</span><span class="pt-mono">${hex(c.at)}${c.bus !== null ? ` <span class="pt-dim">${bus(c.bus)}</span>` : ''}</span><span class="pt-dim">${plural(c.length, 'byte')}</span><span class="pt-spacer"></span><span class="pt-tag${c.isExt ? ' is-ext' : ''}">${c.isExt ? 'Ext' : 'Game'}</span></div>
  ${c.where ? `<div class="pt-coll-where">${esc(c.where)}</div>` : ''}
  <div class="pt-coll-patches">${chips}</div>
</li>`;
}

export function collSummaryHtml(v: PatcherView, expertMode: boolean): string {
    if (!expertMode) {
        return (v.counts.extConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.extConflicts}</b> can be fixed automatically</span>${v.options.autocorrect ? '' : '<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Autocorrect</button>'}</div>` : '')
            + (v.counts.gameConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.gameConflicts}</b> ${v.counts.gameConflicts === 1 ? 'needs' : 'need'} a patch turned off</span></div>` : '');
    }
    return (v.counts.extConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.extConflicts}</b> in Extension memory${v.options.autocorrect ? '' : ' — Autocorrect can move these'}</span>${v.options.autocorrect ? '' : '<button type="button" class="pt-mini-btn is-accent" data-option="autocorrect" data-force-on="1">Autocorrect</button>'}</div>` : '')
        + (v.counts.gameConflicts > 0 ? `<div class="pt-sum-row"><span><b>${v.counts.gameConflicts}</b> in Game memory — turn a patch off or edit it</span></div>` : '');
}

export function legendHtml(v: PatcherView, expertMode: boolean): string {
    const ext = v.layout.rows > v.layout.cleanRows;
    if (!expertMode) {
        return `<span><i class="pt-sw is-patch"></i>Patch</span><span><i class="pt-sw is-err"></i>Conflict</span><span><i class="pt-sw is-shared"></i>Shared</span>${ext ? '<span><i class="pt-sw is-ext"></i>Extra space</span>' : ''}`;
    }
    return `<span><i class="pt-sw is-patch"></i>Patch color</span><span><i class="pt-sw is-err"></i>Conflict (red edge)</span>`
        + `<span><i class="pt-sw is-shared"></i>Shared bytes</span><span><i class="pt-sw ${v.checksum === 'stale' ? 'is-sum-warn' : 'is-sum-ok'}"></i>Checksum ${v.checksum === 'stale' ? 'stale' : 'fixed'}</span><span><i class="pt-sw"></i>Game</span>${ext ? '<span><i class="pt-sw is-ext"></i>Extension</span>' : ''}`;
}

/** Every file a drag names, in the forms VS Code and the OS use: URI lists, the Explorer's resource and file lists. */
export function droppedUris(dt: DataTransfer): string[] {
    const out = new Set<string>();
    const lines = (t: string) => t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const type of ['text/uri-list', 'application/vnd.code.uri-list']) for (const l of lines(dt.getData(type) || '')) out.add(l);
    for (const type of ['resourceurls', 'codefiles']) {
        try { for (const u of JSON.parse(dt.getData(type) || '[]') as string[]) out.add(u); } catch { /* not this form */ }
    }
    if (!out.size) for (const l of lines(dt.getData('text/plain') || '')) if (/^(file:\/\/|\/|[A-Za-z]:\\)/.test(l)) out.add(l);
    return [...out];
}
