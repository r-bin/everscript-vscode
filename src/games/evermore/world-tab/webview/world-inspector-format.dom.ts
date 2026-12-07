// Ownership: Door Randomizer extraction, matching, and cutscene-handoff HTML formatters
// for the World tab right-hand inspector. Pure.

import type { WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { isRandomisableDoor, randoAuditStyle } from './world-layout.dom';

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/** The header's one-line graph statistics. */
export function statsHtml(s: WorldGraph['stats']): string {
    return `<b>${s.totalRooms}</b> rooms · <b>${s.totalEdges}</b> exits · <b>${s.totalEntrances}</b> entrances · ` +
        `<b>${s.coupledPairs}</b> 1:1 pairs · <b>${s.cutsceneChains}</b> cutscene chains · ` +
        `<span class="wld-clean-stat">${s.cleanEdges} clean</span> / <span class="wld-dirty-stat">${s.dirtyEdges} dirty</span>`;
}

const codeListHtml =(items: readonly string[], empty = 'none'): string =>
    items.length ? items.map((s) => `<code>${esc(s)}</code>`).join(' ') : `<span class="scr-dim">${esc(empty)}</span>`;

/** Format the Door Randomizer phase split for an edge: what relocates vs stays with the source room. */
export function edgeExtractionHtml(e: WorldEdge): string {
    const prep = e.destinationPrep ?? [];
    const pre = e.sourcePreamble ?? [];
    const dep = e.departure ?? [];
    const status = e.splitClean
        ? `<span class="wld-ok">Optimal / Clean (${prep.length} prep ops)</span>`
        : `<span class="wld-bad">Needs review (${e.unknownPreOps.length} unknown pre-ops)</span>`;
    const matchText = e.bidirectional
        ? `<span class="wld-ok">Matched 1:1 (${esc(e.pairMethod)})</span>`
        : `<span class="wld-bad">Unmatched (${esc(e.shufflePool)})</span>`;
    const rando = isRandomisableDoor(e);
    const audit = randoAuditStyle(e);
    const randoStatus = rando
        ? `<span class="${e.bidirectional && !e.splitClean ? 'wld-bad' : 'wld-ok'}">Yes — ${esc(audit.label)}</span>`
        : `<span class="scr-dim">${esc(audit.label)}</span>`;
    return `<div class="wld-sec-h">Door Randomizer Split · ${matchText}</div>` +
        `<div class="wld-kv">` +
        `<span>Randomisable</span><span>${randoStatus}</span>` +
        `<span>Extraction</span><span>${status}</span>` +
        `<span>Relocate w/ Dest</span><span>${codeListHtml(prep, 'none (direct load_map)')}</span>` +
        `<span>Stays w/ Source</span><span>` +
        `<div class="wld-subkv"><b>Preamble:</b> ${codeListHtml(pre)}</div>` +
        `<div class="wld-subkv"><b>Departure:</b> ${codeListHtml(dep)}</div>` +
        `</span>` +
        (e.unknownPreOps.length ? `<span>Unknown Ops</span><span class="wld-bad">${codeListHtml(e.unknownPreOps)}</span>` : '') +
        `</div>`;
}

/** Summarize exit matching and clean/review extraction status for a selected room. */
export function roomMatchingSummaryHtml(g: WorldGraph, r: WorldNode): string {
    const outs = r.outEdgeIds.map((id) => g.edges[id]).filter(Boolean);
    const ins = r.inEdgeIds.map((id) => g.edges[id]).filter(Boolean);
    const matchedOut = outs.filter((e) => e.bidirectional).length;
    const unmatchedTrig = outs.filter((e) => !e.bidirectional && (e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger')).length;
    const cleanOut = outs.filter((e) => e.splitClean).length;
    const reviewOut = outs.length - cleanOut;
    const matchedIn = ins.filter((e) => e.bidirectional).length;
    return `<span>Matching</span><span><b>${matchedOut}/${outs.length}</b> exits 1:1 · <b>${matchedIn}/${ins.length}</b> entries 1:1` +
        (unmatchedTrig ? ` · <span class="wld-bad">${unmatchedTrig} unmatched trigger</span>` : '') + `</span>` +
        `<span>Extraction</span><span><span class="wld-ok">${cleanOut} optimal</span>` +
        (reviewOut ? ` · <span class="wld-bad">${reviewOut} review</span>` : '') + `</span>`;
}

/** Overview diagnostics for door matching, minimal next-room prep, and multi-room cutscenes. */
export function overviewDiagnosticsHtml(g: WorldGraph): string {
    const s = g.stats;
    const trigEdges = g.edges.filter((e) => e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger');
    const matched = trigEdges.filter((e) => e.bidirectional).length;
    const unmatched = trigEdges.length - matched;
    const randoEdges = g.edges.filter(isRandomisableDoor);
    const randoOpt = randoEdges.filter((e) => e.splitClean).length;
    const randoRev = randoEdges.length - randoOpt;
    const chainsHtml = g.cutsceneChains.slice(0, 6).map((c) =>
        `<div class="wld-erow" data-wld-chain="${c.id}">` +
        `<b>${esc(c.label)}</b> <span class="scr-dim">(${c.edgeIds.length} hops)</span>` +
        (c.handoffs?.length ? `<div class="wld-handoff">${esc(c.handoffs[0])}</div>` : '') +
        `</div>`,
    ).join('');
    return `<div class="wld-sec-h">Door Matching &amp; Extraction</div>` +
        `<div class="wld-kv">` +
        `<span>Randomisable</span><span><b>${randoEdges.length}</b> doors (<span class="wld-ok">${randoOpt} optimal</span> · <span class="wld-bad">${randoRev} review</span>)</span>` +
        `<span>1:1 Pairs</span><span><span class="wld-ok"><b>${s.coupledPairs}</b> pairs</span> (${matched} matched / ${unmatched} unmatched triggers)</span>` +
        `<span>Next-Room Prep</span><span><span class="wld-ok"><b>${s.cleanEdges}</b> optimal</span> · <span class="wld-bad"><b>${s.dirtyEdges}</b> needs review</span></span>` +
        `</div>` +
        `<div class="wld-sec-h">Multi-Room Cutscenes (${g.cutsceneChains.length})</div>` +
        `<div class="scr-sub">Connected via persistent WRAM writes (selectors &amp; flags) checked by the next room's enter script.</div>` +
        (chainsHtml || '<div class="scr-dim">None detected.</div>');
}
