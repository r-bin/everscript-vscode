// Ownership: World tab Debug Mode UI — exit-block quality colors (Green/Yellow/Red),
// filter chip, overview problem list, and swappable next-room-prep script inspector. Pure HTML.

import { highlightScript } from '../../script-vm/highlight';
import type { DoorContract } from '../../script-model/door-contract-types';
import type {
    EdgeExitScript, ExitBlockAudit, ExitBlockQuality, ExitScriptLine, ExitScriptLineRole, WorldEdge, WorldGraph,
} from '../../script-model/world-graph-types';
import {
    debugLens, doorBadgeHtml, doorLensActive, doorRank, doorStyle, doorTip, doorTriggerClass, renderDoorOverviewHtml,
} from './world-doors.dom';

export interface EdgeScriptState {
    loading: boolean;
    script: EdgeExitScript | null;
    /** The edge's door contract (exit part, entrance part, missing commands). */
    contract?: DoorContract | null;
    error?: string;
}

export const DEBUG_STYLE: Record<ExitBlockQuality, { color: string; label: string; short: string; dash?: string }> = {
    good: { color: '#3fb950', label: 'Easily identified', short: 'Good' },
    review: { color: '#eab308', label: 'Needs review', short: 'Review' },
    poor: { color: '#f85149', label: 'Way too much script / missed', short: 'Poor' },
    na: { color: '#6e7681', label: 'Intra-room warp (n/a)', short: 'N/A', dash: '4 3' },
};

const RANK: Record<ExitBlockQuality, number> = { poor: 3, review: 2, good: 1, na: 0 };

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

const hex6 = (addr: number): string => (addr > 0 ? '$' + addr.toString(16).padStart(6, '0') : '');
const hex2 = (n: number): string => '0x' + n.toString(16).padStart(2, '0').toUpperCase();

/** Quality tier for one edge, falling back cleanly when `exitBlock` is absent (synthetic graphs). */
export function debugQualityOf(e: Pick<WorldEdge, 'exitBlock' | 'reason' | 'splitClean' | 'unknownPreOps'>): ExitBlockQuality {
    if (e.exitBlock) return e.exitBlock.quality;
    if (e.reason === 'pseudo_transition' || e.reason === 'pseudo_transition_router') return 'na';
    if (!e.splitClean || e.unknownPreOps.length > 0) return e.unknownPreOps.length >= 5 ? 'poor' : 'review';
    return 'good';
}

/** Edge stroke color and dash in Debug Mode. */
export function debugStyle(e: WorldEdge): { color: string; label: string; dash?: string } {
    return doorLensActive() ? doorStyle(e) : DEBUG_STYLE[debugQualityOf(e)];
}

/** Pick the worst edge inside a parallel bundle (by the active lens) so Red/Yellow issues stay visible. */
export function debugWorstEdge(graph: WorldGraph, edgeIds: readonly number[], fallback: WorldEdge): WorldEdge {
    const rank = (x: WorldEdge) => (doorLensActive() ? doorRank(x) : RANK[debugQualityOf(x)]);
    let worst = fallback;
    let bestRank = rank(fallback);
    for (const id of edgeIds) {
        const cand = graph.edges[id];
        if (!cand) continue;
        const r = rank(cand);
        if (r > bestRank) { bestRank = r; worst = cand; }
    }
    return worst;
}

export function debugCounts(edges: readonly WorldEdge[]): Record<ExitBlockQuality, number> {
    const out: Record<ExitBlockQuality, number> = { good: 0, review: 0, poor: 0, na: 0 };
    for (const e of edges) out[debugQualityOf(e)]++;
    return out;
}

/** Filter-bar toggle chip showing Green / Yellow / Red counts. */
export function debugChipHtml(g: WorldGraph, on: boolean): string {
    const c = debugCounts(g.edges);
    return `<button type="button" class="wld-filter-chip wld-cat wld-cat-debug${on ? ' on wld-cat-on' : ''}" data-wld-debug="1" aria-pressed="${on}" ` +
        `title="Exit Debug mode: inspect identified exit scripts (no exit animation) and block quality — ` +
        `Green=${c.good} easily identified, Yellow=${c.review} needs review, Red=${c.poor} way too much script / missed, Grey=${c.na} intra-room">` +
        `<span class="wld-dot"></span><span>Exit Debug</span> <span class="wld-dbg-counts">` +
        `<b class="wld-dbg-c-good">${c.good}</b>/<b class="wld-dbg-c-review">${c.review}</b>/<b class="wld-dbg-c-poor">${c.poor}</b>` +
        `</span></button>`;
}

/** Tooltip suffix in Debug Mode. */
export function debugTip(e: WorldEdge): string {
    if (doorLensActive()) return doorTip(e);
    const q = debugQualityOf(e);
    const st = DEBUG_STYLE[q];
    const a = e.exitBlock;
    if (!a) return `\nExit Debug: ${st.label}`;
    return `\nExit Debug: ${st.label} — ${a.reason}` +
        (a.hasBlock ? ` (block ${a.blockIns} ins, prep ${a.destPrepIns}, anim ${a.departureIns}, excl ${a.excludedIns})` : '');
}

/** Compact quality pill for room exit rows in Debug Mode. */
export function debugBadgeHtml(e: WorldEdge): string {
    if (doorLensActive()) return doorBadgeHtml(e);
    const q = debugQualityOf(e);
    const st = DEBUG_STYLE[q];
    const tip = e.exitBlock ? `${st.label}: ${e.exitBlock.reason}` : st.label;
    return ` <span class="wld-gate wld-dbg-pill wld-dbg-${q}" title="${esc(tip)}">${esc(st.short)}</span>`;
}

/** CSS class for a Map Atlas trigger rectangle in Debug Mode (worst quality among its exits). */
export function triggerDebugClass(edges: readonly WorldEdge[]): string {
    if (doorLensActive()) return doorTriggerClass(edges);
    let worst: ExitBlockQuality = 'na';
    for (const e of edges) {
        const q = debugQualityOf(e);
        if (RANK[q] > RANK[worst]) worst = q;
    }
    return worst === 'na' ? '' : ` wld-trig-dbg-${worst}`;
}

const ROLE_TAG: Record<ExitScriptLineRole, string> = {
    prep: 'PREP', anim: 'ANIM', excluded: 'EXCL', unknown: 'UNK', context: 'CTX',
};

function renderCodeLinesHtml(lines: readonly ExitScriptLine[], showTags: boolean): string {
    if (!lines.length) return '<div class="wld-dim wld-dbg-empty">None.</div>';
    return `<div class="wld-dbg-code">${lines.map((l) => {
        const pad = l.indent > 0 ? '&nbsp;'.repeat(Math.min(l.indent, 8) * 2) : '';
        const tag = showTags ? `<span class="wld-dbg-tag wld-dbg-tag-${l.role}">${ROLE_TAG[l.role]}</span>` : '';
        const noteCls = l.note?.includes('outside') ? ' wld-dbg-note-warn' : '';
        const note = l.note ? `<span class="wld-dbg-note${noteCls}">${esc(l.note)}</span>` : '';
        return `<div class="wld-dbg-line wld-dbg-role-${l.role}">` +
            `<span class="wld-dbg-addr">${esc(hex6(l.addr))}</span>` +
            tag +
            `<span class="wld-dbg-txt">${pad}${highlightScript(l.text)}${note}</span>` +
            `</div>`;
    }).join('')}</div>`;
}

function fallbackAudit(e: WorldEdge): ExitBlockAudit {
    return e.exitBlock ?? {
        quality: debugQualityOf(e),
        reason: e.splitClean ? 'Clean transition split' : `${e.unknownPreOps.length} unclassified pre-op(s)`,
        hasBlock: e.reason !== 'pseudo_transition' && e.reason !== 'pseudo_transition_router',
        blockIns: (e.destinationPrep?.length ?? 0) + (e.departure?.length ?? 0),
        destPrepIns: e.destinationPrep?.length ?? 0,
        departureIns: e.departure?.length ?? 0,
        excludedIns: 0,
        unknownPreOpCount: e.unknownPreOps.length,
        scriptTotalIns: 0,
    };
}

function fallbackExitLines(e: WorldEdge): ExitScriptLine[] {
    const ops = [...(e.destinationPrep ?? [])];
    if (e.enterDirection !== null && !ops.some((x) => x.includes('TRANSITION_ENTER_DIRECTION'))) {
        const loadAt = ops.findIndex((x) => x.startsWith('load_map'));
        const dirLine = `TRANSITION_ENTER_DIRECTION = ${e.enterDirection};`;
        if (loadAt >= 0) ops.splice(loadAt, 0, dirLine); else ops.push(dirLine);
    }
    return ops.map((text, idx) => ({
        line: idx,
        addr: text.startsWith('load_map') ? e.changeMapAt : 0,
        indent: 0,
        text: text.endsWith(';') ? text : `${text};`,
        role: 'prep' as const,
    }));
}

/** Overview panel when Debug Mode is active and no edge/room is selected. */
export function renderDebugOverviewHtml(g: WorldGraph): string {
    if (debugLens() === 'doors') return renderDoorOverviewHtml(g);
    const c = debugCounts(g.edges);
    const problemEdges = g.edges
        .filter((e) => { const q = debugQualityOf(e); return q === 'poor' || q === 'review'; })
        .sort((a, b) => RANK[debugQualityOf(b)] - RANK[debugQualityOf(a)] || (b.exitBlock?.blockIns ?? 0) - (a.exitBlock?.blockIns ?? 0))
        .slice(0, 12);

    const rows = problemEdges.map((e) => {
        const q = debugQualityOf(e);
        const st = DEBUG_STYLE[q];
        const src = (g.rooms[e.sourceMap]?.mapId === e.sourceMap ? g.rooms[e.sourceMap] : g.rooms.find((r) => r.mapId === e.sourceMap))?.hex ?? hex2(e.sourceMap);
        const dst = (g.rooms[e.targetMap]?.mapId === e.targetMap ? g.rooms[e.targetMap] : g.rooms.find((r) => r.mapId === e.targetMap))?.hex ?? hex2(e.targetMap);
        const why = e.exitBlock?.reason ?? `${e.unknownPreOps.length} unknown`;
        return `<div class="wld-erow wld-dbg-erow wld-dbg-${q}" data-wld-edge="${e.id}">` +
            `<span class="wld-gate wld-dbg-pill wld-dbg-${q}">${esc(st.short)}</span> ` +
            `<b>#${e.id}</b> <code>${src} → ${dst}</code>` +
            `<div class="wld-emeta">${esc(why)}</div></div>`;
    }).join('');

    return `<div class="wld-sec-h">Exit Debug Overview</div>` +
        `<div class="wld-sub">Click any connection to inspect the swappable exit script (next-room prep, no exit animation) and block quality.</div>` +
        `<div class="wld-dbg-summary">` +
        `<span class="wld-dbg-sum wld-dbg-good"><b>${c.good}</b> Good</span>` +
        `<span class="wld-dbg-sum wld-dbg-review"><b>${c.review}</b> Review</span>` +
        `<span class="wld-dbg-sum wld-dbg-poor"><b>${c.poor}</b> Poor</span>` +
        `<span class="wld-dbg-sum wld-dbg-na"><b>${c.na}</b> N/A</span>` +
        `</div>` +
        `<div class="wld-sec-h">Edges Needing Review / Way Too Much Script</div>` +
        (rows || '<div class="wld-dim">All exits cleanly identified.</div>');
}

/** Edge inspector section in Debug Mode: quality banner, swappable exit script, exit_room block, and context. */
export function renderEdgeDebugPanelHtml(e: WorldEdge, state: EdgeScriptState | undefined): string {
    const audit = state?.script?.audit ?? fallbackAudit(e);
    const st = DEBUG_STYLE[audit.quality];
    const metrics = audit.quality === 'na'
        ? 'intra-room warp'
        : [
            audit.hasBlock ? `block: ${audit.blockIns} ins` : 'no block',
            `prep: ${audit.destPrepIns}`,
            `anim: ${audit.departureIns}`,
            audit.excludedIns ? `excl: ${audit.excludedIns}` : '',
            audit.unknownPreOpCount ? `unk: ${audit.unknownPreOpCount}` : '',
        ].filter(Boolean).join(' · ');

    const banner = `<div class="wld-dbg-banner wld-dbg-${audit.quality}">` +
        `<div class="wld-dbg-bhead"><span class="wld-dot wld-dot-dbg-${audit.quality}"></span><b>${esc(st.label)}</b></div>` +
        `<div class="wld-dbg-breason">${esc(audit.reason)}</div>` +
        `<div class="wld-dbg-bmetrics">${esc(metrics)}</div>` +
        `</div>`;

    if (audit.quality === 'na') {
        return `<div class="wld-sec-h">Exit Debug</div>${banner}` +
            `<div class="wld-dim">Intra-room pseudo-transition — does not execute <code>load_map</code>.</div>`;
    }

    const prepHtml = state?.loading
        ? `<div class="wld-dim wld-dbg-empty">Loading exit script from ROM…</div>`
        : state?.script
        ? renderCodeLinesHtml(state.script.exitScript, false)
        : renderCodeLinesHtml(fallbackExitLines(e), false) +
          (state?.error ? `<div class="wld-dim wld-dbg-fnote">Summary fallback (${esc(state.error)})</div>` : '');

    let blockHtml = '';
    if (state?.script) {
        blockHtml = audit.hasBlock
            ? renderCodeLinesHtml(state.script.blockLines, true)
            : `<div class="wld-dbg-warnbox">No <code>exit_room</code> block emitted by <code>segmentMergedScript</code> — check surrounding script below.</div>`;
    } else if (!state?.loading) {
        blockHtml = `<div class="wld-dbg-empty wld-dim">Full block listing requires active ROM host.</div>`;
    }

    let ctxHtml = '';
    if (state?.script && state.script.contextLines.length > 0) {
        const open = audit.unknownPreOpCount > 0 || !audit.hasBlock ? ' open' : '';
        const truncNote = state.script.contextTruncated ? ' <span class="wld-dim">(windowed)</span>' : '';
        ctxHtml = `<details class="wld-details wld-dbg-ctx"${open}>` +
            `<summary>Surrounding Trigger Context (${state.script.contextLines.length} lines)${truncNote}</summary>` +
            `<div class="wld-details-body">${renderCodeLinesHtml(state.script.contextLines, true)}</div>` +
            `</details>`;
    }

    return `<div class="wld-sec-h">Exit Debug · Block Quality</div>${banner}` +
        `<div class="wld-sec-h">Identified Exit Script <span class="wld-dbg-sub">(next-room prep, no exit anim)</span></div>${prepHtml}` +
        `<div class="wld-sec-h">Detected <code>exit_room</code> Block</div>${blockHtml}` +
        ctxHtml;
}
