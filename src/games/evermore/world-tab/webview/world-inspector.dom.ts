// Ownership: right-hand inspector HTML builders for the World tab (room, edge, cutscene chain, summary).
// Pure HTML formatting module imported by world-tab.dom.ts.

import type { CutsceneChain, WorldEdge, WorldGraph } from '../../script-model/world-graph-types';
import { KIND_META } from './world-layout.dom';

export const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

function edgeRowHtml(g: WorldGraph, e: WorldEdge, isOut: boolean): string {
    const peer = isOut ? g.rooms[e.targetMap] : g.rooms[e.sourceMap];
    const m = KIND_META[e.kind];
    const trig = e.sourceKind === 'attach_script' ? `attach(${e.hookMask ? '0x' + e.hookMask.toString(16) : ''})`
        : e.sourceKind === 'enter' ? 'enter'
        : `${e.sourceKind}#${e.triggerIndices.join(',')}`;
    return `<div class="wld-erow" data-wld-edge="${e.id}">` +
        `<span class="wld-kbadge" style="--kcol:${m.color}">${esc(m.label)}</span> ` +
        `<span class="wld-link" data-wld-room="${peer?.mapId ?? 0}"><code>${peer?.hex ?? '?'}</code> ${esc(peer?.shortName ?? '?')}</span>` +
        `<div class="wld-emeta">${esc(trig)} → (${e.tileX},${e.tileY}) · dir=${e.enterDirection ?? '-'} · ` +
        `${e.bidirectional ? `<b>1:1 ${e.pairMethod}</b>` : e.shufflePool} · ` +
        `${e.splitClean ? '<span class="wld-ok">clean</span>' : `<span class="wld-bad">${e.unknownPreOps.length} unk</span>`}</div></div>`;
}

export function renderInspectorHtml(
    g: WorldGraph,
    sel: { room: number | null; edge: number | null; chain: number | null },
    hasGotoRoom: boolean,
): string {
    if (sel.chain !== null && g.cutsceneChains[sel.chain]) {
        const c: CutsceneChain = g.cutsceneChains[sel.chain];
        const steps = c.rooms.map((id, i) => {
            const r = g.rooms[id];
            const kind = i < c.kinds.length ? `<div class="wld-chain-arr">↓ ${esc(KIND_META[c.kinds[i]].label)}</div>` : '';
            return `<div class="wld-chain-step"><span class="wld-link" data-wld-room="${id}"><code>${r?.hex}</code> ${esc(r?.name)}</span></div>${kind}`;
        }).join('');
        return `<div class="scr-h">Cutscene Chain #${c.id}</div><div class="scr-sub">${c.rooms.length} rooms · ${c.edgeIds.length} transitions</div>${steps}`;
    }

    if (sel.edge !== null && g.edges[sel.edge]) {
        const e = g.edges[sel.edge];
        const src = g.rooms[e.sourceMap], dst = g.rooms[e.targetMap], m = KIND_META[e.kind];
        return `<div class="scr-h">Edge #${e.id}: ${src?.hex} → ${dst?.hex}</div>` +
            `<div class="scr-sub"><span class="wld-kbadge" style="--kcol:${m.color}">${esc(m.label)}</span> · pool: <code>${esc(e.shufflePool)}</code></div>` +
            `<div class="wld-kv">` +
            `<span>From</span><span class="wld-link" data-wld-room="${e.sourceMap}"><code>${src?.hex}</code> ${esc(src?.name)}</span>` +
            `<span>To</span><span class="wld-link" data-wld-room="${e.targetMap}"><code>${dst?.hex}</code> ${esc(dst?.name)}</span>` +
            `<span>Source</span><span><code>${esc(e.sourceKind)}</code> ${e.triggerIndices.length ? '#' + e.triggerIndices.join(',') : ''} (${esc(e.reason)})</span>` +
            `<span>Landing</span><span>tile (${e.tileX}, ${e.tileY}) · enterDir=${e.enterDirection ?? 'none'}</span>` +
            `<span>Pairing</span><span>${e.bidirectional ? `Mutual 1:1 (${e.pairMethod}, paired #${e.pairedEdgeId})` : 'Unpaired / Directed'}</span>` +
            `<span>Selectors</span><span>${e.selectors.length ? e.selectors.map((s) => `<code>${esc(s)}</code>`).join(' ') : '<span class="scr-dim">none</span>'}</span>` +
            `<span>Guards</span><span>${e.guards.length ? e.guards.map((x) => `<code>${esc(x)}</code>`).join('<br>') : '<span class="scr-dim">none</span>'}</span>` +
            `<span>Split</span><span>${e.splitClean ? '<span class="wld-ok">clean</span>' : `<span class="wld-bad">${esc(e.unknownPreOps.join('; '))}</span>`}</span>` +
            `</div>` +
            (e.pairedEdgeId !== null ? `<button class="scr-btn wld-jump" data-wld-edge="${e.pairedEdgeId}">Inspect Reverse Edge #${e.pairedEdgeId}</button>` : '');
    }

    if (sel.room !== null && g.rooms[sel.room]) {
        const r = g.rooms[sel.room];
        const outs = r.outEdgeIds.map((id) => edgeRowHtml(g, g.edges[id], true)).join('');
        const ins = r.inEdgeIds.map((id) => edgeRowHtml(g, g.edges[id], false)).join('');
        const inv = r.invariants ? [
            r.checksInAnimation ? 'IN_ANIM' : 'no-IN_ANIM',
            r.checksChangeMusic ? 'CHG_MUS' : 'no-CHG_MUS',
            r.invariants.setsDogBreed ? 'dog' : '',
            r.invariants.setsCurrency ? 'currency' : '',
            r.invariants.setsPacified ? 'pacified' : '',
            r.invariants.setsMapPalette ? 'palette' : '',
            r.invariants.setsMusicVolume ? 'vol' : '',
        ].filter(Boolean).join(' · ') : 'no enter script';
        return `<div class="scr-h"><code>${r.hex}</code> ${esc(r.shortName)}</div>` +
            `<div class="scr-sub">${esc(r.act)} › ${esc(r.area)} · role: <code>${esc(r.role)}</code></div>` +
            (hasGotoRoom ? `<button class="scr-btn wld-open-maps" data-wld-open-maps="${r.mapId}">Open in Maps</button>` : '') +
            `<div class="wld-kv" style="margin-top:8px">` +
            `<span>Invariants</span><span>${esc(inv)}</span>` +
            `<span>Selectors</span><span>${r.selectorsRead.length ? r.selectorsRead.map((s) => `<code>${esc(s)}</code>`).join(' ') : '<span class="scr-dim">none</span>'}</span>` +
            `<span>Coupled 1:1</span><span><b>${r.coupledCount}</b> of ${r.outEdgeIds.length} exits</span>` +
            `</div>` +
            `<div class="wld-sec-h">Outgoing Exits (${r.outEdgeIds.length})</div>${outs || '<div class="scr-dim">None</div>'}` +
            `<div class="wld-sec-h">Incoming Entrances (${r.inEdgeIds.length} edges → ${r.entranceIds.length} pads)</div>${ins || '<div class="scr-dim">None</div>'}`;
    }

    const s = g.stats;
    return `<div class="scr-h">Evermore World Topology</div>` +
        `<div class="scr-sub">Click any room box, edge arrow, or cutscene chain to inspect transitions.</div>` +
        `<div class="wld-sec-h">Shuffle Pools (${s.totalEdges} edges)</div>` +
        `<div class="wld-kv">` +
        Object.entries(s.byShufflePool).map(([k, v]) => `<span><code>${esc(k)}</code></span><span><b>${v}</b></span>`).join('') +
        `</div>`;
}
