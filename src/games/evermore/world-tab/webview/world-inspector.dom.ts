// Ownership: right-hand inspector HTML builders for the World tab (room, edge, cutscene chain, summary).
// Pure HTML formatting module imported by world-tab.dom.ts.

import type { ConnectionKind, CutsceneChain, WorldAct, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import { EDGE_CATEGORIES, KIND_META, bundleVisibleEdges, edgePathInfo, isRandomisableDoor, RANDOMISABLE_POOLS, randoAuditStyle, randoExclusions, type GraphLayout } from './world-layout.dom';
import { edgeExtractionHtml, overviewDiagnosticsHtml, roomMatchingSummaryHtml } from './world-inspector-format.dom';
import { edgeGatePillSvg, edgeRequirementsHtml, gateBadgesHtml, requirementCounts, requirementsStyle, requirementsTip } from './world-conditions.dom';
import {
    debugBadgeHtml, debugChipHtml, debugStyle, debugTip, debugWorstEdge,
    renderDebugOverviewHtml, renderEdgeDebugPanelHtml, type EdgeScriptState,
} from './world-debug.dom';
import { debugLens, debugLensBarHtml, renderDoorContractHtml } from './world-doors.dom';

const KIND_ORDER = Object.keys(KIND_META) as ConnectionKind[];
const ACT_LIST: readonly WorldAct[] = ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia', 'Other'];

export const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

export const roomById = (g: WorldGraph, id: number | null | undefined): WorldNode | undefined => {
    if (id === null || id === undefined) return undefined;
    const direct = g.rooms[id];
    return direct && direct.mapId === id ? direct : g.rooms.find((r) => r.mapId === id);
};

function edgeRowHtml(g: WorldGraph, e: WorldEdge, isOut: boolean, debugMode = false): string {
    const peer = roomById(g, isOut ? e.targetMap : e.sourceMap);
    const m = KIND_META[e.kind];
    const trig = e.sourceKind === 'attach_script' ? `attach(${e.hookMask ? '0x' + e.hookMask.toString(16) : ''})`
        : e.sourceKind === 'enter' ? 'enter'
        : `${e.sourceKind}#${e.triggerIndices.join(',')}`;
    const prepCount = e.destinationPrep?.length ?? 0;
    return `<div class="wld-erow" data-wld-edge="${e.id}">` +
        `<span class="wld-kbadge" style="--kcol:${m.color}">${esc(m.label)}</span> ` +
        `<span class="wld-link" data-wld-room="${peer?.mapId ?? 0}"><code>${peer?.hex ?? '?'}</code> ${esc(peer?.shortName ?? '?')}</span>` +
        gateBadgesHtml(e) + (debugMode ? debugBadgeHtml(e) : '') +
        `<div class="wld-emeta">${esc(trig)} → (${e.tileX},${e.tileY}) · dir=${e.enterDirection ?? '-'} · ` +
        `${e.bidirectional ? `<span class="wld-ok"><b>Matched 1:1</b> (${e.pairMethod})</span>` : `Unmatched (${e.shufflePool})`} · ` +
        `prep=${prepCount}op · ` +
        `${e.splitClean ? '<span class="wld-ok">optimal</span>' : `<span class="wld-bad">${e.unknownPreOps.length} review</span>`}</div></div>`;
}

/** Door Rando toggles: doors kept vanilla by choice (door-exclusions.ts), on by default like the randomizer. */
function exclusionChipsHtml(g: WorldGraph): string {
    const count = (kind: string) => g.edges.filter((e) => RANDOMISABLE_POOLS.has(e.shufflePool) && e.randoExclusions?.some((x) => x.kind === kind)).length;
    const chip = (key: 'dogOnly' | 'bossRooms', kind: string, label: string, title: string) =>
        `<button class="scr-chip wld-cat${randoExclusions[key] ? ' wld-cat-on' : ''}" data-wld-exclude="${key}" style="--kcol:#94a3b8" title="${esc(title)}">` +
        `<span class="wld-dot"></span>${esc(label)} <b>${count(kind)}</b></button>`;
    return chip('dogOnly', 'dog_only', 'Exclude Dog-only doors', 'Keep doors only the Dog can take (vents, Dog mazes) and their way back vanilla. Randomizer: --shuffle-dog-doors turns this off') +
        chip('bossRooms', 'boss_room', 'Exclude boss rooms', 'Keep the doors into and out of boss rooms vanilla. Randomizer: --shuffle-boss-rooms turns this off');
}

export function renderFiltersHtml(
    g: WorldGraph,
    enabledKinds: ReadonlySet<ConnectionKind>,
    bundleEdges: boolean,
    showDetails: boolean,
    randomisableOnly = false,
    requirementsMode = false,
    debugMode = false,
    splitForest = true,
    hasSplitForest = false,
): string {
    const counts = g.stats.byKind;
    const cats = EDGE_CATEGORIES.map((cat) => {
        const onCount = cat.kinds.filter((k) => enabledKinds.has(k)).length;
        const total = cat.kinds.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
        const cls = onCount === cat.kinds.length ? ' wld-cat-on' : onCount > 0 ? ' wld-cat-partial' : '';
        return `<button class="scr-chip wld-cat${cls}" data-wld-cat="${cat.id}" style="--kcol:${cat.color}" ` +
            `title="Toggle all ${esc(cat.label)} connections">` +
            `<span class="wld-dot"></span>${esc(cat.label)} <b>${total}</b></button>`;
    }).join('');

    const randoCount = g.edges.filter(isRandomisableDoor).length;
    const controls = `<span class="wld-fsep"></span>` +
        `<button class="scr-chip wld-cat${randomisableOnly ? ' wld-cat-on' : ''}" data-wld-rando-only="1" style="--kcol:#3fb950" ` +
        `title="Show only doors classified as randomisable with audit colors (Green=1:1 Optimal, Amber=1:1 Review, Cyan dashed=One-way)">` +
        `<span class="wld-dot"></span>Randomisable <b>${randoCount}</b></button>` +
        (randomisableOnly ? exclusionChipsHtml(g) : '') +
        requirementsChipHtml(g, requirementsMode) +
        debugChipHtml(g, debugMode) +
        (debugMode ? debugLensBarHtml(g) : '') +
        (hasSplitForest ? `<label class="scr-check" title="Show Dark Forest (0x22) as 2 pseudo rooms (Part 1 & Part 2) with maze maps and dedicated entrances/exits"><input type="checkbox" id="wld-split-forest"${splitForest ? ' checked' : ''}> Dark Forest (2 parts)</label>` : '') +
        `<button class="scr-chip wld-cat${bundleEdges ? ' wld-cat-on' : ''}" data-wld-bundle="1" style="--kcol:#4fc1ff" ` +
        `title="Collapse parallel links between the same two rooms">Bundle parallel</button>` +
        `<button class="scr-chip wld-dtog${showDetails ? ' scr-on' : ''}" data-wld-details="1" aria-expanded="${showDetails}" ` +
        `title="Show/hide all 12 fine-grained transition mechanisms">Kinds ${showDetails ? '▴' : '▾'}</button>`;

    const details = KIND_ORDER.map((k) => {
        const m = KIND_META[k];
        const on = enabledKinds.has(k);
        return `<button class="scr-chip wld-kchip${on ? ' wld-kon' : ''}" data-wld-kind="${k}" title="${esc(m.desc)}" style="--kcol:${m.color}">` +
            `<span class="wld-dot"></span>${esc(m.label)} <b>${counts[k] ?? 0}</b></button>`;
    }).join('');

    return `<div class="wld-fbar">${cats}${controls}</div>` +
        `<div class="wld-kdetails"${showDetails ? '' : ' hidden'}>${details}</div>`;
}

export function renderRailHtml(
    g: WorldGraph,
    visibleRooms: ReadonlySet<number>,
    actFilter: string,
    query: string,
    selectedRoom: number | null,
    selectedChain: number | null,
    chainsCollapsed: boolean,
): string {
    const out: string[] = [];
    const q = query.toLowerCase();
    const chains = g.cutsceneChains.filter((c) => {
        if (actFilter && !c.rooms.some((id) => roomById(g, id)?.act === actFilter)) return false;
        if (!q) return true;
        if (c.label.toLowerCase().includes(q)) return true;
        return c.rooms.some((id) => {
            const r = roomById(g, id);
            return r && `${r.hex} ${r.name}`.toLowerCase().includes(q);
        });
    });

    out.push(`<div class="scr-group wld-group-tog" data-wld-toggle-chains="1" title="Collapse/expand cutscene & boss chains">` +
        `${chainsCollapsed ? '▸' : '▾'} Cutscene & Boss Chains (${chains.length})</div>`);
    if (!chainsCollapsed) {
        for (const c of chains) {
            const sel = selectedChain === c.id ? ' scr-sel' : '';
            out.push(`<div class="scr-item${sel}" data-wld-chain="${c.id}" title="${esc(c.rooms.map((id) => roomById(g, id)?.hex).join(' → '))}">` +
                `<span class="scr-item-main">${esc(c.label)}</span><span class="scr-item-sub">${c.rooms.length}r</span></div>`);
        }
        if (chains.length === 0) out.push(`<div class="scr-empty" style="padding:4px 10px">No matching chains.</div>`);
    }

    for (const act of ACT_LIST) {
        const list = g.rooms.filter((r) => r.act === act && visibleRooms.has(r.mapId));
        if (list.length === 0) continue;
        out.push(`<div class="scr-group">${act} (${list.length})</div>`);
        for (const r of list) {
            const sel = selectedRoom === r.mapId ? ' scr-sel' : '';
            out.push(`<div class="scr-item${sel}" data-wld-room="${r.mapId}">` +
                `<code>${r.hex}</code> <span class="scr-item-main">${esc(r.shortName)}</span>` +
                `<span class="scr-item-sub">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</span></div>`);
        }
    }
    return out.join('') || '<div class="scr-empty">No matching rooms.</div>';
}

export function renderInspectorHtml(
    g: WorldGraph,
    sel: { room: number | null; edge: number | null; chain: number | null; bundleIds?: readonly number[] | null },
    hasGotoRoom: boolean,
    debugMode = false,
    edgeScript?: EdgeScriptState,
    canOpenScripts = false,
): string {
    const clearBtn = `<button class="scr-btn wld-clear" data-wld-clear="1" title="Clear focus (Esc)">Clear Focus</button>`;
    if (sel.chain !== null && g.cutsceneChains[sel.chain]) {
        const c: CutsceneChain = g.cutsceneChains[sel.chain];
        const steps = c.rooms.map((id, i) => {
            const r = roomById(g, id);
            const handoff = c.handoffs?.[i];
            const eid = c.edgeIds[i];
            const kind = i < c.kinds.length
                ? `<div class="wld-chain-arr wld-link" data-wld-edge="${eid}">↓ ${i + 1}. ${esc(KIND_META[c.kinds[i]].label)} (Edge #${eid})` +
                  (handoff ? `<div class="wld-handoff">${esc(handoff)}</div>` : '') + `</div>`
                : '';
            return `<div class="wld-chain-step"><span class="wld-link" data-wld-room="${id}"><code>${r?.hex}</code> ${esc(r?.name)}</span></div>${kind}`;
        }).join('');
        return `<div class="wld-head-row"><div class="scr-h">Cutscene Chain #${c.id}</div>${clearBtn}</div>` +
            `<div class="scr-sub">${c.rooms.length} rooms · ${c.edgeIds.length} transitions · Persistent WRAM sequence</div>${steps}`;
    }

    if (sel.edge !== null && g.edges[sel.edge]) {
        const e = g.edges[sel.edge];
        const src = roomById(g, e.sourceMap), dst = roomById(g, e.targetMap), m = KIND_META[e.kind];
        const siblings = (sel.bundleIds ?? []).filter((id) => g.edges[id]);
        const siblingHtml = siblings.length > 1
            ? `<div class="wld-sec-h">Links between these rooms (${siblings.length})</div>` +
              siblings.map((id) => {
                  const se = g.edges[id];
                  return edgeRowHtml(g, se, se.sourceMap === e.sourceMap, debugMode);
              }).join('')
            : '';
        return `<div class="wld-head-row"><div class="scr-h">Edge #${e.id}: ${src?.hex} → ${dst?.hex}</div>${clearBtn}</div>` +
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
            (!debugMode ? '' : debugLens() === 'doors'
                ? renderDoorContractHtml(g, e, edgeScript?.contract, Boolean(edgeScript?.loading), canOpenScripts)
                : renderEdgeDebugPanelHtml(e, edgeScript)) +
            edgeRequirementsHtml(e) +
            edgeExtractionHtml(e) +
            (e.pairedEdgeId !== null ? `<button class="scr-btn wld-jump" data-wld-edge="${e.pairedEdgeId}">Inspect Reverse Edge #${e.pairedEdgeId}</button>` : '') +
            siblingHtml;
    }

    const selRoomObj = roomById(g, sel.room);
    if (selRoomObj) {
        const r = selRoomObj;
        const outs = r.outEdgeIds.map((id) => edgeRowHtml(g, g.edges[id], true, debugMode)).join('');
        const ins = r.inEdgeIds.map((id) => edgeRowHtml(g, g.edges[id], false, debugMode)).join('');
        const inv = r.invariants ? [
            r.checksInAnimation ? 'IN_ANIM' : 'no-IN_ANIM',
            r.checksChangeMusic ? 'CHG_MUS' : 'no-CHG_MUS',
            r.invariants.setsDogBreed ? 'dog' : '',
            r.invariants.setsCurrency ? 'currency' : '',
            r.invariants.setsPacified ? 'pacified' : '',
            r.invariants.setsMapPalette ? 'palette' : '',
            r.invariants.setsMusicVolume ? 'vol' : '',
        ].filter(Boolean).join(' · ') : 'no enter script';
        return `<div class="wld-head-row"><div class="scr-h"><code>${r.hex}</code> ${esc(r.shortName)}</div>${clearBtn}</div>` +
            `<div class="scr-sub">${esc(r.act)} › ${esc(r.area)} · role: <code>${esc(r.role)}</code></div>` +
            (hasGotoRoom ? `<button class="scr-btn wld-open-maps" data-wld-open-maps="${r.realMapId ?? r.mapId}">Open in Maps</button>` : '') +
            `<div class="wld-kv" style="margin-top:8px">` +
            `<span>Invariants</span><span>${esc(inv)}</span>` +
            `<span>Selectors</span><span>${r.selectorsRead.length ? r.selectorsRead.map((s) => `<code>${esc(s)}</code>`).join(' ') : '<span class="scr-dim">none</span>'}</span>` +
            roomMatchingSummaryHtml(g, r) +
            `</div>` +
            `<div class="wld-sec-h">Outgoing Exits (${r.outEdgeIds.length})</div>${outs || '<div class="scr-dim">None</div>'}` +
            `<div class="wld-sec-h">Incoming Entrances (${r.inEdgeIds.length} edges → ${r.entranceIds.length} pads)</div>${ins || '<div class="scr-dim">None</div>'}`;
    }

    const s = g.stats;
    return `<div class="scr-h">Evermore World Topology</div>` +
        `<div class="scr-sub">Click any room box, edge arrow, or cutscene chain to inspect transitions.</div>` +
        (debugMode ? renderDebugOverviewHtml(g) : '') +
        overviewDiagnosticsHtml(g) +
        `<div class="wld-sec-h">Shuffle Pools (${s.totalEdges} edges)</div>` +
        `<div class="wld-kv">` +
        Object.entries(s.byShufflePool).map(([k, v]) => `<span><code>${esc(k)}</code></span><span><b>${v}</b></span>`).join('') +
        `</div>`;
}

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

function renderEdgesWithSlots<T extends { sourceMap: number; targetMap: number }>(
    items: readonly T[],
    lay: GraphLayout,
    draw: (item: T, d: string, mx: number, my: number) => string,
): string {
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    for (const item of items) {
        const pk = pairKey(item.sourceMap, item.targetMap);
        totals.set(pk, (totals.get(pk) ?? 0) + 1);
    }
    const parts: string[] = [];
    for (const item of items) {
        const a = lay.pos[item.sourceMap], b = lay.pos[item.targetMap];
        if (!a || !b) continue;
        const pk = pairKey(item.sourceMap, item.targetMap);
        const idx = seen.get(pk) ?? 0;
        seen.set(pk, idx + 1);
        const info = edgePathInfo(item, a, b, idx, totals.get(pk) ?? 1);
        parts.push(draw(item, info.d, info.mx, info.my));
    }
    return parts.join('');
}

export interface FocusState {
    hiRooms: Set<number>;
    hiEdgeIds: Set<number>;
    hasFocus: boolean;
    chainStepMap: Map<number, number> | null;
}

/** Compute highlighted rooms and edges for the active room, edge, or cutscene chain selection. */
export function computeWorldFocus(
    g: WorldGraph,
    enabledKinds: ReadonlySet<ConnectionKind>,
    sel: { room: number | null; edge: number | null; chain: number | null },
    randomisableOnly = false,
): FocusState {
    const hiRooms = new Set<number>();
    const hiEdgeIds = new Set<number>();
    let hasFocus = false;
    let chainStepMap: Map<number, number> | null = null;
    if (sel.chain !== null && g.cutsceneChains[sel.chain]) {
        hasFocus = true;
        const c = g.cutsceneChains[sel.chain];
        c.rooms.forEach((id) => hiRooms.add(id));
        chainStepMap = new Map();
        c.edgeIds.forEach((id, i) => { hiEdgeIds.add(id); chainStepMap!.set(id, i + 1); });
    } else if (sel.edge !== null && g.edges[sel.edge]) {
        hasFocus = true;
        const e = g.edges[sel.edge];
        hiEdgeIds.add(e.id);
        hiRooms.add(e.sourceMap);
        hiRooms.add(e.targetMap);
        if (e.pairedEdgeId !== null) hiEdgeIds.add(e.pairedEdgeId);
        // The other exits of the same trigger, so a branching exit keeps its whole fork.
        const trig = e.triggerIndices.join(',');
        for (const eid of roomById(g, e.sourceMap)?.outEdgeIds ?? []) {
            const o = g.edges[eid];
            if (!o || o.id === e.id || o.sourceKind !== e.sourceKind || o.scriptEntry !== e.scriptEntry || o.triggerIndices.join(',') !== trig) continue;
            if (!enabledKinds.has(o.kind) || (randomisableOnly && !isRandomisableDoor(o))) continue;
            hiEdgeIds.add(o.id);
            hiRooms.add(o.targetMap);
        }
    } else {
        const r = roomById(g, sel.room);
        if (r) {
            hasFocus = true;
            hiRooms.add(r.mapId);
            for (const eid of [...r.outEdgeIds, ...r.inEdgeIds]) {
                const e = g.edges[eid];
                if (!e || !enabledKinds.has(e.kind) || (randomisableOnly && !isRandomisableDoor(e))) continue;
                hiEdgeIds.add(eid);
                hiRooms.add(e.sourceMap);
                hiRooms.add(e.targetMap);
            }
        }
    }
    return { hiRooms, hiEdgeIds, hasFocus, chainStepMap };
}

export interface ViewportRenderParams {
    graph: WorldGraph;
    layout: GraphLayout;
    visRooms: ReadonlySet<number>;
    bgEdges: readonly WorldEdge[];
    hiEdges: readonly WorldEdge[];
    hiRooms: ReadonlySet<number>;
    hasFocus: boolean;
    bundleEdges: boolean;
    actFilter: string;
    selectedRoom: number | null;
    selectedEdge: number | null;
    chainStepMap: ReadonlyMap<number, number> | null;
    randomisableOnly?: boolean;
    requirementsMode?: boolean;
    debugMode?: boolean;
}

/** Edge colour: Debug mode, else Requirements mode, else the randomizer audit, else the connection kind. */
export function edgeVisual(e: WorldEdge, randomisableOnly?: boolean, requirementsMode?: boolean, debugMode?: boolean): { color: string; label: string; dash?: string } {
    return debugMode ? debugStyle(e) : requirementsMode ? requirementsStyle(e) : randomisableOnly ? randoAuditStyle(e) : KIND_META[e.kind];
}

function requirementsChipHtml(g: WorldGraph, on: boolean): string {
    const c = requirementCounts(g.edges);
    return `<button class="scr-chip wld-cat${on ? ' wld-cat-on' : ''}" data-wld-req="1" style="--kcol:#bc8cff" ` +
        `title="Colour edges by what they need: orange 🐕 Dog only (${c.dog}), blue 👦 Boy only (${c.boy}), purple 🔒 a flag/value/room/money condition (${c.cond}), teal ⇢ writes which room to load (${c.select}), grey none">` +
        `<span class="wld-dot"></span>Requirements <b>${c.dog + c.boy + c.cond}</b></button>`;
}

/** Render layered Act zones, background edges, room cards, and foreground focused edges. */
export function renderViewportSvgHtml(p: ViewportRenderParams): string {
    const { graph: g, layout: lay, visRooms, bgEdges, hiEdges, hiRooms, hasFocus, bundleEdges, actFilter, selectedRoom, selectedEdge, chainStepMap, randomisableOnly, requirementsMode, debugMode } = p;
    const edgeVis = (e: WorldEdge) => edgeVisual(e, randomisableOnly, requirementsMode, debugMode);
    const zones = lay.zones
        .filter((z) => !actFilter || z.act === actFilter)
        .map((z) => `<g class="wld-zone"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8"/><text x="${z.x + 12}" y="${z.y + 24}">${esc(z.act)}</text></g>`)
        .join('');

    const dim = hasFocus ? ' wld-dim' : '';
    const bgSvg = bundleEdges
        ? renderEdgesWithSlots(bundleVisibleEdges(bgEdges), lay, (b, d, mx, my) => {
            const rep = debugMode ? debugWorstEdge(g, b.edgeIds, b.primary) : b.primary;
            const m = edgeVis(rep);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            const startArr = b.bidirectional ? ' marker-start="url(#wld-arr)"' : '';
            const ids = b.edgeIds.join(',');
            const tip = `${roomById(g, b.sourceMap)?.hex} ${b.bidirectional ? '↔' : '→'} ${roomById(g, b.targetMap)?.hex} (${m.label}${b.count > 1 ? ` ×${b.count}` : ''})${debugMode ? debugTip(rep) : ''}`;
            let h = `<path class="wld-edge wld-bundled${dim}" data-wld-edge="${rep.id}" data-wld-bundle-ids="${ids}" data-src="${b.sourceMap}" data-dst="${b.targetMap}" d="${d}" stroke="${m.color}"${dash}${startArr} marker-end="url(#wld-arr)"><title>${esc(tip)}</title></path>`;
            if (b.count > 1) {
                const lbl = `×${b.count}`;
                const bw = lbl.length * 6.5 + 8;
                h += `<g class="wld-ebadge${dim}" data-wld-edge="${rep.id}" data-wld-bundle-ids="${ids}" data-src="${b.sourceMap}" data-dst="${b.targetMap}" transform="translate(${mx},${my})"><rect x="${(-bw / 2).toFixed(1)}" y="-8" width="${bw.toFixed(1)}" height="16" rx="8" stroke="${m.color}"/><text y="3.5">${lbl}</text></g>`;
            }
            return h;
        })
        : renderEdgesWithSlots(bgEdges, lay, (e, d) => {
            const m = edgeVis(e);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            return `<path class="wld-edge${dim}" data-wld-edge="${e.id}" data-src="${e.sourceMap}" data-dst="${e.targetMap}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(roomById(g, e.sourceMap)?.hex)} → ${esc(roomById(g, e.targetMap)?.hex)} (${esc(m.label)})${esc(debugMode ? debugTip(e) : requirementsTip(e))}</title></path>`;
        });

    const nodes = g.rooms.map((r) => {
        const box = lay.pos[r.mapId];
        if (!box || (actFilter && r.act !== actFilter && !hiRooms.has(r.mapId))) return '';
        const visible = visRooms.has(r.mapId) || hiRooms.has(r.mapId);
        const ndim = (!visible) || (hasFocus && !hiRooms.has(r.mapId));
        const cls = `wld-node wld-role-${r.role}${selectedRoom === r.mapId ? ' wld-nsel' : ''}${ndim ? ' wld-dim' : ''}`;
        const label = r.shortName.length > 20 ? r.shortName.slice(0, 19) + '…' : r.shortName;
        return `<g class="${cls}" data-wld-node="${r.mapId}" transform="translate(${box.x},${box.y})"><rect width="${box.w}" height="${box.h}" rx="5"/><text class="wld-nhex" x="7" y="15">${r.hex}</text><text class="wld-ncnt" x="${box.w - 7}" y="15" text-anchor="end">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</text><text class="wld-nname" x="7" y="30">${esc(label)}</text></g>`;
    }).join('');

    const hiSvg = hiEdges.length > 0
        ? renderEdgesWithSlots(hiEdges, lay, (e, d, mx, my) => {
            const m = edgeVis(e);
            const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
            const sel = selectedEdge === e.id ? ' wld-esel' : '';
            let h = `<path class="wld-edge wld-lit${sel}" data-wld-edge="${e.id}" d="${d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${esc(roomById(g, e.sourceMap)?.hex)} → ${esc(roomById(g, e.targetMap)?.hex)} (${esc(m.label)})${esc(debugMode ? debugTip(e) : requirementsTip(e))}</title></path>`;
            const step = chainStepMap?.get(e.id);
            if (step !== undefined) {
                h += `<g class="wld-step-badge" data-wld-edge="${e.id}" transform="translate(${mx},${my})"><circle r="8" fill="${m.color}"/><text y="3.5">${step}</text></g>`;
            }
            return h + edgeGatePillSvg(e, mx, my);
        })
        : '';

    return `<g class="wld-zones">${zones}</g><g class="wld-edges-bg">${bgSvg}</g><g class="wld-nodes">${nodes}</g><g class="wld-edges-hi">${hiSvg}</g>`;
}
