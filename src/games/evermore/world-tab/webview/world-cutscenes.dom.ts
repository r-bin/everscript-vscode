// Ownership: cutscene shortcut aggregation, Start/End canvas overlays, and timeline inspector
// for WorldGraph cutscene chains. Draws a single clean Start -> End shortcut on the canvas and
// reveals internal hops only when selected. Pure string output; zero DOM/VS Code dependencies.

import type { ConnectionKind, CutsceneChain, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { entrancePointInAtlas, triggerRectInAtlas, type AtlasNodeBox } from './world-atlas-layout.dom';
import { KIND_META, type NodeBox } from './world-layout.dom';

export interface CutsceneShortcut {
    primary: CutsceneChain;
    chainIds: number[];
    startMap: number;
    endMap: number;
    minHops: number;
    maxHops: number;
}

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

const roomOf = (g: WorldGraph, id: number | null | undefined): WorldNode | undefined => {
    if (id === null || id === undefined) return undefined;
    const direct = g.rooms[id];
    return direct && direct.mapId === id ? direct : g.rooms.find((r) => r.mapId === id);
};

/** Edge IDs belonging to multi-room cutscene chains so canvas background hides raw hop clutter. */
export function collectChainEdgeIds(g: WorldGraph): Set<number> {
    const out = new Set<number>();
    for (const c of g.cutsceneChains) {
        if (c.rooms.length < 2 || c.edgeIds.length === 0) continue;
        for (const eid of c.edgeIds) out.add(eid);
    }
    return out;
}

/** Visible Start -> End cutscene shortcuts (bundled by Start -> End when `bundle` is on). */
export function visibleCutsceneShortcuts(
    g: WorldGraph,
    enabledKinds: ReadonlySet<ConnectionKind>,
    visRooms: ReadonlySet<number>,
    bundle: boolean,
    randomisableOnly: boolean,
): CutsceneShortcut[] {
    if (randomisableOnly) return [];
    if (!enabledKinds.has('cutscene_chain') && !enabledKinds.has('boss_death_exit')) return [];

    const matching = g.cutsceneChains.filter((c) => {
        if (c.rooms.length < 2 || c.edgeIds.length === 0) return false;
        if (!c.kinds.some((k) => enabledKinds.has(k))) return false;
        const s = c.rooms[0], e = c.rooms[c.rooms.length - 1];
        return visRooms.has(s) || visRooms.has(e);
    });

    if (!bundle) {
        return matching.map((c) => ({
            primary: c,
            chainIds: [c.id],
            startMap: c.rooms[0],
            endMap: c.rooms[c.rooms.length - 1],
            minHops: c.edgeIds.length,
            maxHops: c.edgeIds.length,
        }));
    }

    const groups = new Map<string, CutsceneChain[]>();
    for (const c of matching) {
        const key = `${c.rooms[0]}->${c.rooms[c.rooms.length - 1]}`;
        const list = groups.get(key);
        if (list) list.push(c); else groups.set(key, [c]);
    }

    const out: CutsceneShortcut[] = [];
    for (const list of groups.values()) {
        const sorted = [...list].sort((a, b) => a.edgeIds.length - b.edgeIds.length || a.id - b.id);
        out.push({
            primary: sorted[0],
            chainIds: sorted.map((c) => c.id),
            startMap: sorted[0].rooms[0],
            endMap: sorted[0].rooms[sorted[0].rooms.length - 1],
            minHops: sorted[0].edgeIds.length,
            maxHops: sorted[sorted.length - 1].edgeIds.length,
        });
    }
    return out;
}

function isAtlasBox(b: NodeBox | AtlasNodeBox): b is AtlasNodeBox {
    return 'imgY' in b;
}

function shortcutCurve(
    g: WorldGraph,
    sc: CutsceneShortcut,
    pos: Record<number, NodeBox | AtlasNodeBox>,
    slotIndex: number,
    slotCount: number,
): { x1: number; y1: number; x2: number; y2: number; d: string; mx: number; my: number } | null {
    const a = pos[sc.startMap];
    const b = pos[sc.endMap];
    if (!a || !b) return null;

    let x1 = a.cx, y1 = isAtlasBox(a) ? a.imgY + a.imgH / 2 : a.cy;
    let x2 = b.cx, y2 = isAtlasBox(b) ? b.imgY + b.imgH / 2 : b.cy;

    const firstEdge = g.edges[sc.primary.edgeIds[0]];
    const lastEdge = g.edges[sc.primary.edgeIds[sc.primary.edgeIds.length - 1]];
    if (isAtlasBox(a) && firstEdge?.rectSvg && firstEdge.sourceMap === sc.startMap) {
        const pt = triggerRectInAtlas(a, firstEdge.rectSvg);
        x1 = pt.cx; y1 = pt.cy;
    }
    if (isAtlasBox(b) && lastEdge && lastEdge.targetMap === sc.endMap) {
        const pt = entrancePointInAtlas(b, lastEdge.tileX, lastEdge.tileY);
        x2 = pt.x; y2 = pt.y;
    }

    if (sc.startMap === sc.endMap) {
        const rx = Math.round(a.x + a.w - 14), ry = Math.round(a.y + 8);
        return {
            x1: rx, y1: ry, x2: Math.round(a.x + a.w), y2: Math.round(a.cy),
            d: `M${rx},${ry} C${rx + 46},${ry - 42} ${rx + 56},${ry + 36} ${Math.round(a.x + a.w)},${Math.round(a.cy)}`,
            mx: Math.round(a.x + a.w + 26), my: Math.round(ry - 6),
        };
    }

    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const baseArc = Math.min(90, Math.max(24, len * 0.14));
    const offset = slotCount <= 1 ? baseArc : baseArc + (slotIndex - (slotCount - 1) / 2) * 20;
    const cx = (x1 + x2) / 2 + nx * offset;
    const cy = (y1 + y2) / 2 + ny * offset;
    const rx1 = Math.round(x1), ry1 = Math.round(y1), rx2 = Math.round(x2), ry2 = Math.round(y2);
    return {
        x1: rx1, y1: ry1, x2: rx2, y2: ry2,
        d: `M${rx1},${ry1} Q${Math.round(cx)},${Math.round(cy)} ${rx2},${ry2}`,
        mx: Math.round(0.25 * rx1 + 0.5 * cx + 0.25 * rx2),
        my: Math.round(0.25 * ry1 + 0.5 * cy + 0.25 * ry2),
    };
}

/** Render compact clickable Start -> End cutscene shortcuts on the canvas. */
export function renderCutsceneShortcutsSvg(
    g: WorldGraph,
    shortcuts: readonly CutsceneShortcut[],
    pos: Record<number, NodeBox | AtlasNodeBox>,
    hasFocus: boolean,
    selectedChain: number | null,
    isAtlas: boolean,
): string {
    if (shortcuts.length === 0) return '';
    const dim = hasFocus ? ' wld-dim' : '';
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    for (const sc of shortcuts) {
        const k = sc.startMap < sc.endMap ? `${sc.startMap}-${sc.endMap}` : `${sc.endMap}-${sc.startMap}`;
        totals.set(k, (totals.get(k) ?? 0) + 1);
    }

    const parts: string[] = [];
    for (const sc of shortcuts) {
        // When a chain in this shortcut is actively focused, the foreground layer shows all its internal hops.
        if (selectedChain !== null && sc.chainIds.includes(selectedChain)) continue;
        const k = sc.startMap < sc.endMap ? `${sc.startMap}-${sc.endMap}` : `${sc.endMap}-${sc.startMap}`;
        const idx = seen.get(k) ?? 0;
        seen.set(k, idx + 1);
        const geo = shortcutCurve(g, sc, pos, idx, totals.get(k) ?? 1);
        if (!geo) continue;

        const src = roomOf(g, sc.startMap), dst = roomOf(g, sc.endMap);
        const isBoss = sc.primary.kinds.includes('boss_death_exit');
        const hopLabel = sc.minHops === sc.maxHops ? `${sc.minHops} hop${sc.minHops === 1 ? '' : 's'}` : `${sc.minHops}–${sc.maxHops} hops`;
        const pillText = sc.chainIds.length > 1 ? `▶ ${hopLabel} ×${sc.chainIds.length}` : `▶ ${hopLabel}`;
        const pw = Math.max(46, pillText.length * 5.8 + 12);
        const idsAttr = sc.chainIds.join(',');
        const tip = `Cutscene shortcut: ${src?.hex ?? '?'} ${src?.shortName ?? ''} → ${dst?.hex ?? '?'} ${dst?.shortName ?? ''} (${hopLabel}${sc.chainIds.length > 1 ? `, ${sc.chainIds.length} variants` : ''}) — click to inspect internal steps`;
        const cls = `wld-edge wld-chain-shortcut${isAtlas ? ' wld-atlas-edge' : ''}${isBoss ? ' is-boss' : ''}${dim}`;

        parts.push(
            `<path class="${cls}" data-wld-chain="${sc.primary.id}" data-wld-chain-ids="${idsAttr}" data-src="${sc.startMap}" data-dst="${sc.endMap}" d="${geo.d}" marker-end="url(#wld-arr)"><title>${esc(tip)}</title></path>` +
            `<circle class="wld-chain-origin${isBoss ? ' is-boss' : ''}${dim}" cx="${geo.x1}" cy="${geo.y1}" r="4.5" data-wld-chain="${sc.primary.id}" data-wld-chain-ids="${idsAttr}"><title>${esc(tip)}</title></circle>` +
            `<g class="wld-chain-pill${isBoss ? ' is-boss' : ''}${dim}" data-wld-chain="${sc.primary.id}" data-wld-chain-ids="${idsAttr}" data-src="${sc.startMap}" data-dst="${sc.endMap}" transform="translate(${geo.mx},${geo.my})">` +
            `<rect x="${(-pw / 2).toFixed(1)}" y="-8.5" width="${pw.toFixed(1)}" height="17" rx="8.5"/>` +
            `<text y="3.5">${esc(pillText)}</text><title>${esc(tip)}</title></g>`,
        );
    }
    return parts.join('');
}

/** Prominent START and END badges on the focused cutscene chain's first and last room cards. */
export function renderChainEndpointsOverlaySvg(
    chain: CutsceneChain,
    pos: Record<number, NodeBox | AtlasNodeBox>,
): string {
    if (chain.rooms.length < 2) return '';
    const startBox = pos[chain.rooms[0]];
    const endBox = pos[chain.rooms[chain.rooms.length - 1]];
    const parts: string[] = [];
    if (startBox) {
        parts.push(
            `<g class="wld-chain-endpoint wld-chain-endpoint-start" transform="translate(${Math.round(startBox.x + 26)},${Math.round(startBox.y - 10)})">` +
            '<rect x="-24" y="-8" width="48" height="16" rx="8"/><text y="3.5">START</text></g>',
        );
    }
    if (endBox) {
        const same = chain.rooms[0] === chain.rooms[chain.rooms.length - 1];
        const ex = same ? endBox.x + endBox.w - 26 : endBox.x + 24;
        parts.push(
            `<g class="wld-chain-endpoint wld-chain-endpoint-end" transform="translate(${Math.round(ex)},${Math.round(endBox.y - 10)})">` +
            '<rect x="-20" y="-8" width="40" height="16" rx="8"/><text y="3.5">END</text></g>',
        );
    }
    return parts.join('');
}

/** Right-hand inspector panel for a selected Cutscene Chain: Start -> End summary, timeline steps, and variants. */
export function renderCutsceneChainInspectorHtml(
    g: WorldGraph,
    c: CutsceneChain,
    siblingIds: readonly number[] | null,
    clearBtn: string,
): string {
    const startRoom = roomOf(g, c.rooms[0]);
    const endRoom = roomOf(g, c.rooms[c.rooms.length - 1]);
    const steps = c.rooms.map((id, i) => {
        const r = roomOf(g, id);
        const handoff = c.handoffs?.[i];
        const eid = c.edgeIds[i];
        const roleTag = i === 0
            ? '<span class="wld-tl-badge is-start">START</span>'
            : i === c.rooms.length - 1
                ? '<span class="wld-tl-badge is-end">END</span>'
                : `<span class="wld-tl-badge is-mid">${i + 1}</span>`;
        const hop = i < c.kinds.length
            ? `<div class="wld-chain-arr wld-link" data-wld-edge="${eid}" data-wld-from-chain="${c.id}" title="Click to inspect this hop's transition script">` +
              `<span class="wld-tl-step-num">${i + 1}</span> ` +
              `<span>${esc(KIND_META[c.kinds[i]].label)} <span class="wld-mono">(#${eid})</span></span>` +
              (handoff ? `<div class="wld-handoff">${esc(handoff)}</div>` : '') +
              `</div>`
            : '';
        return (
            `<div class="wld-chain-step">` +
            `${roleTag}` +
            `<span class="wld-link" data-wld-room="${id}"><code>${r?.hex ?? '?'}</code> ${esc(r?.shortName ?? r?.name ?? '?')}</span>` +
            `</div>${hop}`
        );
    }).join('');

    const others = (siblingIds ?? []).filter((id) => id !== c.id && g.cutsceneChains[id]);
    const siblingsHtml = others.length
        ? `<details class="wld-details">` +
          `<summary>Other cutscene variants (${others.length})</summary>` +
          `<div class="wld-details-body">` +
          others.map((id) => {
              const oc = g.cutsceneChains[id];
              const via = oc.rooms.slice(1, -1).map((rid) => roomOf(g, rid)?.hex ?? '?').join(' → ');
              const note = oc.handoffs?.find(Boolean) ?? '';
              return `<div class="wld-erow" data-wld-chain="${oc.id}">` +
                  `<b>Chain #${oc.id}</b> <span class="wld-dim">(${oc.edgeIds.length} hops${via ? ` via ${esc(via)}` : ''})</span>` +
                  (note ? `<div class="wld-handoff">${esc(note)}</div>` : '') +
                  `</div>`;
          }).join('') +
          `</div></details>`
        : '';

    return (
        `<div class="wld-card wld-insp-head">` +
        `<div class="wld-head-row"><div class="wld-h">Cutscene Chain #${c.id}</div>${clearBtn}</div>` +
        `<div class="wld-sub">${c.rooms.length} rooms · ${c.edgeIds.length} internal transition${c.edgeIds.length === 1 ? '' : 's'} · Persistent WRAM sequence</div>` +
        `<div class="wld-chain-banner">` +
        `<div class="wld-chain-ep"><span class="wld-tl-badge is-start">START</span> <span class="wld-link" data-wld-room="${c.rooms[0]}"><code>${startRoom?.hex ?? '?'}</code> ${esc(startRoom?.shortName ?? '?')}</span></div>` +
        `<div class="wld-chain-ep"><span class="wld-tl-badge is-end">END</span> <span class="wld-link" data-wld-room="${c.rooms[c.rooms.length - 1]}"><code>${endRoom?.hex ?? '?'}</code> ${esc(endRoom?.shortName ?? '?')}</span></div>` +
        `</div>` +
        `</div>` +
        `<div class="wld-sec-h">Internal Sequence <span class="wld-dbg-sub">(click any step for its script)</span></div>` +
        `<div class="wld-timeline">${steps}</div>` +
        siblingsHtml
    );
}
