// Ownership: World tab filter bar, tabbed left rail (Rooms / Cutscenes), and right-hand inspector
// (script-first edge view, room exits, cutscene chain timeline, summary).
// Pure HTML builder module imported by world-tab.dom.ts.

import type { ConnectionKind, CutsceneChain, WorldAct, WorldEdge, WorldGraph, WorldNode } from '../../script-model/world-graph-types';
import ROOMS from '../../localizations/data/rooms.json';
import { EDGE_CATEGORIES, KIND_META, isRandomisableDoor, matchWorldPreset } from './world-layout.dom';
import { exclusionChipsHtml, seedActive } from './world-seed.dom';
import { edgeExtractionHtml, overviewDiagnosticsHtml, roomMatchingSummaryHtml } from './world-inspector-format.dom';
import { edgeRequirementsHtml, gateBadgesHtml } from './world-conditions.dom';
import { debugBadgeHtml, renderDebugOverviewHtml, renderEdgeDebugPanelHtml, type EdgeScriptState } from './world-debug.dom';
import { debugLens, renderDoorContractHtml, scriptsTarget } from './world-doors.dom';
import { renderCutsceneChainInspectorHtml } from './world-cutscenes.dom';
import type { FilterMenuId, RailTab } from './world-state.dom';

const KIND_ORDER = Object.keys(KIND_META) as ConnectionKind[];
const AREAS: WorldAct[] = [];
const VANILLA_ORDER = new Map<number, number>();
ROOMS.forEach((r, idx) => {
    VANILLA_ORDER.set(r.id, idx);
    if (!AREAS.includes(r.region as WorldAct)) AREAS.push(r.region as WorldAct);
});
const ACT_LIST: readonly WorldAct[] = [...AREAS, 'Other'];

function roomPlaythroughSort(a: WorldNode, b: WorldNode): number {
    const oa = VANILLA_ORDER.get(a.realMapId ?? a.mapId) ?? Number.MAX_SAFE_INTEGER;
    const ob = VANILLA_ORDER.get(b.realMapId ?? b.mapId) ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    const pa = a.realMapId !== undefined ? 1 : 0;
    const pb = b.realMapId !== undefined ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return a.mapId - b.mapId;
}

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
        `<span class="wld-kbadge wld-kind-${e.kind}">${esc(m.label)}</span> ` +
        `<span class="wld-link" data-wld-room="${peer?.mapId ?? 0}"><code>${peer?.hex ?? '?'}</code> ${esc(peer?.shortName ?? '?')}</span>` +
        gateBadgesHtml(e) + (debugMode ? debugBadgeHtml(e) : '') +
        `<div class="wld-emeta">${esc(trig)} → (${e.tileX},${e.tileY}) · dir=${e.enterDirection ?? '-'} · ` +
        `${e.bidirectional ? `<span class="wld-ok"><b>Matched 1:1</b> (${e.pairMethod})</span>` : `Unmatched (${e.shufflePool})`} · ` +
        `prep=${prepCount}op · ` +
        `${e.splitClean ? '<span class="wld-ok">optimal</span>' : `<span class="wld-bad">${e.unknownPreOps.length} review</span>`}</div></div>`;
}

const CAT_SHORT: Record<string, string> = {
    doors: 'Doors',
    cutscenes: 'Cutscenes',
    special: 'Warps',
    loops: 'Loops',
};

/** Floating Map-Editor-style bottom pill dock: 4 compact pill / pill-group controls with upward menus. */
export function renderFiltersHtml(
    g: WorldGraph,
    enabledKinds: ReadonlySet<ConnectionKind>,
    bundleEdges: boolean,
    openMenu: FilterMenuId | null,
    randomisableOnly = false,
    requirementsMode = false,
    debugMode = false,
    splitForest = true,
    hasSplitForest = false,
): string {
    const counts = g.stats.byKind;
    const preset = matchWorldPreset(enabledKinds);
    const presetBtn = (id: string, label: string, tip: string) =>
        `<button type="button" class="wld-fpopup-pill${preset === id ? ' on is-sel' : ''}" data-wld-preset="${id}" title="${esc(tip)}">${label}</button>`;

    const cats = EDGE_CATEGORIES.map((cat) => {
        const onCount = cat.kinds.filter((k) => enabledKinds.has(k)).length;
        const total = cat.kinds.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
        const allOn = onCount === cat.kinds.length;
        const cls = allOn ? ' on wld-cat-on' : onCount > 0 ? ' wld-cat-partial' : '';
        const shortLabel = CAT_SHORT[cat.id] ?? cat.label;
        return `<button type="button" class="wld-pill-btn wld-cat wld-cat-${cat.id}${cls}" data-wld-cat="${cat.id}" aria-pressed="${onCount > 0}" ` +
            `title="${esc(cat.label)} (${total}) — Toggle all ${esc(cat.label)} connections">` +
            `<span class="wld-dot"></span><span>${esc(shortLabel)}</span></button>`;
    }).join('');

    const kindsGrid = KIND_ORDER.map((k) => {
        const m = KIND_META[k];
        const on = enabledKinds.has(k);
        return `<button type="button" class="wld-fmenu-item wld-kchip wld-kind-${k}${on ? ' on wld-kon' : ''}" data-wld-kind="${k}" aria-pressed="${on}" title="${esc(m.desc)}">` +
            `<span class="wld-dot"></span><span>${esc(m.label)}</span><span class="wld-fmenu-cnt">${counts[k] ?? 0}</span></button>`;
    }).join('');

    const kindsMenuOpen = openMenu === 'kinds';
    const connGroup = `<div class="wld-pill-seg" role="group" aria-label="Connection filters">` +
        cats +
        `<button type="button" class="wld-pill-btn wld-pill-caret${kindsMenuOpen ? ' is-sel' : ''}" data-wld-menu="kinds" aria-haspopup="true" aria-expanded="${kindsMenuOpen}" aria-label="Connection kinds and presets" title="Presets and all 12 connection kinds">▾</button>` +
        `<div class="wld-fpopup wld-fpopup-kinds" id="wld-menu-kinds"${kindsMenuOpen ? '' : ' hidden'}>` +
        `<div class="wld-fpopup-presets"><span class="wld-fpopup-lbl">Presets</span>` +
        presetBtn('doors', 'Doors', 'Show playable door transitions and intra-room loops') +
        presetBtn('cutscenes', 'Cutscenes', 'Show cutscene shortcuts') +
        presetBtn('all', 'All', 'Show all connection kinds') +
        `</div><div class="wld-fpopup-sep"></div>` +
        `<div class="wld-fpopup-grid">${kindsGrid}</div>` +
        `</div></div>`;

    const randoCount = g.edges.filter(isRandomisableDoor).length;
    const randoMenuOpen = openMenu === 'rando';
    const randoGroup = `<div class="wld-pill-group">` +
        `<button type="button" class="wld-pill-btn wld-cat wld-cat-rando${randomisableOnly ? ' on wld-cat-on' : ''}" data-wld-rando-only="1" aria-pressed="${randomisableOnly}" ` +
        `title="Show only randomisable doors (${randoCount}) with audit colors (Green=1:1 Optimal, Amber=1:1 Review, Cyan=One-way)">` +
        `<span class="wld-dot"></span><span>Randomisable</span></button>` +
        `<button type="button" class="wld-pill-btn wld-pill-caret${randoMenuOpen ? ' is-sel' : ''}" data-wld-menu="rando" aria-haspopup="true" aria-expanded="${randoMenuOpen}" aria-label="Door randomizer filter options" title="Randomisable exclusions and preset">▾</button>` +
        `<div class="wld-fpopup wld-fpopup-center" id="wld-menu-rando"${randoMenuOpen ? '' : ' hidden'}>` +
        `<div class="wld-fpopup-h">Exclusions (kept vanilla)</div>` +
        exclusionChipsHtml(g) +
        `<div class="wld-fpopup-sep"></div>` +
        `<button type="button" class="wld-fmenu-item${preset === 'rando' && randomisableOnly ? ' on is-sel' : ''}" data-wld-preset="rando" title="Show only doors shuffled by the Door Randomizer"><span>Door Rando view</span></button>` +
        `</div></div>`;

    const reqC = g.edges.filter((e) => e.character || e.preconditions?.length).length;
    const reqPill = `<button type="button" class="wld-pill wld-cat wld-cat-req${requirementsMode ? ' on wld-cat-on' : ''}" data-wld-req="1" aria-pressed="${requirementsMode}" ` +
        `title="Colour edges by requirements (${reqC} gated: Dog only, Boy only, condition, or room selector)">` +
        `<span class="wld-dot"></span><span>Requirements</span></button>`;

    const moreMenuOpen = openMenu === 'more';
    const moreGroup = `<div class="wld-pill-group wld-pill-menu">` +
        `<button type="button" class="wld-pill wld-pill-more${moreMenuOpen ? ' is-sel' : ''}" data-wld-menu="more" aria-haspopup="true" aria-expanded="${moreMenuOpen}" title="Graph display options">` +
        `<span>More</span><span class="wld-caret-glyph" aria-hidden="true">▾</span></button>` +
        `<div class="wld-fpopup wld-fpopup-right" id="wld-menu-more"${moreMenuOpen ? '' : ' hidden'}>` +
        `<div class="wld-fpopup-h">Display Options</div>` +
        `<button type="button" class="wld-fmenu-item wld-cat wld-cat-bundle${bundleEdges ? ' on wld-cat-on' : ''}" data-wld-bundle="1" aria-pressed="${bundleEdges}" title="Collapse parallel links and cutscene variants between the same two rooms">` +
        `<span class="wld-dot"></span><span>Bundle parallel</span><span class="wld-fmenu-cnt">${bundleEdges ? 'On' : 'Off'}</span></button>` +
        (hasSplitForest
            ? `<label class="wld-fmenu-item wld-switch-row" title="Show reused maps as one pseudo room per place: Dark Forest (0x22), castle town (0x74/0x7B-0x7D), act 1 fire pit (0x36), and waterfall (0x6B). Untick to see the real maps.">` +
              `<input class="wld-switch" type="checkbox" id="wld-split-forest"${splitForest ? ' checked' : ''}><span>Pseudo rooms</span></label>`
            : '') +
        `<div class="wld-fpopup-sep"></div>` +
        `<button type="button" class="wld-fmenu-item" data-wld-reset-filters="1" title="Restore default Doors view and display options"><span>Reset filters</span></button>` +
        `</div></div>`;

    return connGroup + randoGroup + reqPill + moreGroup;
}

export interface RailRenderResult {
    html: string;
    roomCount: number;
    chainCount: number;
}

/** Left sidebar list for either Rooms or Cutscenes tab, grouped by Act. */
export function renderRailHtml(
    g: WorldGraph,
    visibleRooms: ReadonlySet<number>,
    actFilter: string,
    query: string,
    selectedRoom: number | null,
    selectedChain: number | null,
    railTab: RailTab,
): RailRenderResult {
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

    const out: string[] = [];
    if (railTab === 'cutscenes') {
        const byAct = new Map<WorldAct, CutsceneChain[]>();
        for (const c of chains) {
            const act = roomById(g, c.rooms[0])?.act ?? 'Other';
            const list = byAct.get(act) ?? [];
            list.push(c);
            byAct.set(act, list);
        }
        for (const act of ACT_LIST) {
            const list = byAct.get(act);
            if (!list || list.length === 0) continue;
            out.push(`<div class="wld-rail-group">${act} (${list.length})</div>`);
            for (const c of list) {
                const start = roomById(g, c.rooms[0]);
                const end = roomById(g, c.rooms[c.rooms.length - 1]);
                const sel = selectedChain === c.id ? ' is-sel' : '';
                const via = c.rooms.length > 2 ? `via ${c.rooms.slice(1, 3).map((id) => roomById(g, id)?.hex ?? '?').join(' → ')}${c.rooms.length > 4 ? '…' : ''}` : '';
                const cue = c.handoffs?.find(Boolean) || via;
                out.push(
                    `<div class="wld-rail-item wld-chain-item${sel}" data-wld-chain="${c.id}" title="${esc(c.rooms.map((id) => roomById(g, id)?.hex).join(' → '))}">` +
                    `<div class="wld-chain-route"><code>${start?.hex ?? '?'}</code> <span class="wld-chain-name">${esc(start?.shortName ?? '?')}</span> <span class="wld-arrow">→</span> <code>${end?.hex ?? '?'}</code> <span class="wld-chain-name">${esc(end?.shortName ?? '?')}</span></div>` +
                    `<div class="wld-chain-sub"><span>${c.edgeIds.length} hop${c.edgeIds.length === 1 ? '' : 's'}</span>${cue ? `<span class="wld-chain-cue">${esc(cue)}</span>` : ''}</div>` +
                    `</div>`,
                );
            }
        }
        return {
            html: out.join('') || '<div class="wld-empty">No matching cutscene chains.</div>',
            roomCount: visibleRooms.size,
            chainCount: chains.length,
        };
    }

    for (const act of ACT_LIST) {
        const list = g.rooms.filter((r) => r.act === act && visibleRooms.has(r.mapId)).sort(roomPlaythroughSort);
        if (list.length === 0) continue;
        out.push(`<div class="wld-rail-group">${act} (${list.length})</div>`);
        for (const r of list) {
            const sel = selectedRoom === r.mapId ? ' is-sel' : '';
            const labelHtml = r.area && r.area !== 'Other'
                ? `<span class="wld-item-place">${esc(r.area)}</span><span class="wld-item-sep"> › </span><span class="wld-item-part">${esc(r.shortName)}</span>`
                : `<span class="wld-item-part">${esc(r.shortName)}</span>`;
            out.push(
                `<div class="wld-rail-item wld-room-item${sel}" data-wld-room="${r.mapId}" title="${esc(r.name)} (${r.hex})">` +
                `<div class="wld-room-row"><span class="wld-item-main">${labelHtml}</span><code class="wld-item-hex">${r.hex}</code></div>` +
                `<div class="wld-room-meta"><span class="wld-item-sub">${r.outEdgeIds.length}↗ ${r.inEdgeIds.length}↙</span></div>` +
                `</div>`,
            );
        }
    }
    return {
        html: out.join('') || '<div class="wld-empty">No matching rooms.</div>',
        roomCount: visibleRooms.size,
        chainCount: chains.length,
    };
}

/** Right-hand inspector panel: Cutscene Chain timeline, script-first Edge view, Room exits, or Overview. */
export function renderInspectorHtml(
    g: WorldGraph,
    sel: {
        room: number | null;
        edge: number | null;
        chain: number | null;
        chainGroup?: readonly number[] | null;
        returnChain?: number | null;
        bundleIds?: readonly number[] | null;
    },
    hasGotoRoom: boolean,
    debugMode = false,
    edgeScript?: EdgeScriptState,
    canOpenScripts = false,
): string {
    const clearBtn = `<button type="button" class="wld-btn wld-btn-sm wld-clear" data-wld-clear="1" title="Clear focus (Esc)">Clear Focus</button>`;

    if (sel.chain !== null && g.cutsceneChains[sel.chain]) {
        return renderCutsceneChainInspectorHtml(g, g.cutsceneChains[sel.chain], sel.chainGroup ?? null, clearBtn);
    }

    if (sel.edge !== null && g.edges[sel.edge]) {
        const e = g.edges[sel.edge];
        const src = roomById(g, e.sourceMap), dst = roomById(g, e.targetMap), m = KIND_META[e.kind];
        const trigLabel = e.sourceKind === 'attach_script'
            ? `attach(${e.hookMask ? '0x' + e.hookMask.toString(16) : ''})`
            : e.sourceKind === 'enter' ? 'enter script'
            : `${e.sourceKind} #${e.triggerIndices.join(',')}`;
        const target = canOpenScripts ? scriptsTarget(g, e) : '';
        const openScriptBtn = target
            ? `<button type="button" class="wld-btn wld-btn-sm" data-wld-open-script="${esc(target)}" title="Open the trigger script in the Scripts tab">Open in Scripts</button>`
            : '';
        const revBtn = e.pairedEdgeId !== null
            ? `<button type="button" class="wld-btn wld-btn-sm" data-wld-edge="${e.pairedEdgeId}">Reverse Edge #${e.pairedEdgeId}</button>`
            : '';
        const backBtn = sel.returnChain !== null && sel.returnChain !== undefined && g.cutsceneChains[sel.returnChain]
            ? `<button type="button" class="wld-btn wld-btn-sm wld-back-btn" data-wld-chain="${sel.returnChain}">← Back to Cutscene Chain #${sel.returnChain}</button>`
            : '';

        const scriptHtml = renderDoorContractHtml(g, e, edgeScript?.contract, Boolean(edgeScript?.loading));
        const qualityDetails =
            `<details class="wld-details"${debugMode && debugLens() === 'quality' ? ' open' : ''}>` +
            `<summary>Exit Block Quality</summary>` +
            `<div class="wld-details-body">${renderEdgeDebugPanelHtml(e, edgeScript)}</div>` +
            `</details>`;

        const siblings = (sel.bundleIds ?? []).filter((id) => g.edges[id]);
        const siblingHtml = siblings.length > 1
            ? `<details class="wld-details">` +
              `<summary>Links between these rooms (${siblings.length})</summary>` +
              `<div class="wld-details-body">` +
              siblings.map((id) => {
                  const se = g.edges[id];
                  return edgeRowHtml(g, se, se.sourceMap === e.sourceMap, debugMode);
              }).join('') +
              `</div></details>`
            : '';

        const metaDetails =
            `<details class="wld-details">` +
            `<summary>Door Randomizer Split &amp; Metadata</summary>` +
            `<div class="wld-details-body">` +
            edgeExtractionHtml(e) +
            `<div class="wld-kv">` +
            `<span>Pool</span><span><code>${esc(e.shufflePool)}</code></span>` +
            `<span>Source</span><span><code>${esc(e.sourceKind)}</code> ${e.triggerIndices.length ? '#' + e.triggerIndices.join(',') : ''} (${esc(e.reason)})</span>` +
            `<span>Landing</span><span>tile (${e.tileX}, ${e.tileY}) · enterDir=${e.enterDirection ?? 'none'}</span>` +
            `<span>Pairing</span><span>${e.bidirectional ? `Mutual 1:1 (${e.pairMethod}, paired #${e.pairedEdgeId})` : 'Unpaired / Directed'}</span>` +
            `<span>Selectors</span><span>${e.selectors.length ? e.selectors.map((s) => `<code>${esc(s)}</code>`).join(' ') : '<span class="wld-dim">none</span>'}</span>` +
            `<span>Guards</span><span>${e.guards.length ? e.guards.map((x) => `<code>${esc(x)}</code>`).join('<br>') : '<span class="wld-dim">none</span>'}</span>` +
            `<span>Split</span><span>${e.splitClean ? '<span class="wld-ok">clean</span>' : `<span class="wld-bad">${esc(e.unknownPreOps.join('; '))}</span>`}</span>` +
            `</div></div></details>`;

        return `<div class="wld-card wld-insp-head">` +
            backBtn +
            `<div class="wld-head-row"><div class="wld-h">Edge #${e.id}: ${src?.hex ?? '?'} → ${dst?.hex ?? '?'}</div>${clearBtn}</div>` +
            `<div class="wld-edge-route">` +
            `<span class="wld-link" data-wld-room="${e.sourceMap}"><code>${src?.hex ?? '?'}</code> ${esc(src?.shortName ?? '?')}</span>` +
            ` <span class="wld-arrow">→</span> ` +
            `<span class="wld-link" data-wld-room="${e.targetMap}"><code>${dst?.hex ?? '?'}</code> ${esc(dst?.shortName ?? '?')}</span>` +
            `</div>` +
            `<div class="wld-edge-meta">` +
            `<span class="wld-kbadge wld-kind-${e.kind}">${esc(m.label)}</span>` +
            `<span class="wld-dim">${esc(trigLabel)} → (${e.tileX}, ${e.tileY})${e.enterDirection !== null ? ` · dir=${e.enterDirection}` : ''}</span>` +
            `</div>` +
            (openScriptBtn || revBtn ? `<div class="wld-card-actions">${openScriptBtn}${revBtn}</div>` : '') +
            `</div>` +
            scriptHtml +
            edgeRequirementsHtml(e) +
            qualityDetails +
            metaDetails +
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
        return `<div class="wld-card wld-insp-head">` +
            `<div class="wld-head-row"><div class="wld-h"><code>${r.hex}</code> ${esc(r.shortName)}</div>${clearBtn}</div>` +
            `<div class="wld-sub">${esc(r.act)} › ${esc(r.area)} · role: <code>${esc(r.role)}</code></div>` +
            `<div class="wld-kv">` +
            roomMatchingSummaryHtml(g, r) +
            `</div>` +
            (hasGotoRoom ? `<div class="wld-card-actions"><button type="button" class="wld-btn wld-btn-sm" data-wld-open-maps="${r.realMapId ?? r.mapId}">Open in Maps</button></div>` : '') +
            `</div>` +
            `<details class="wld-details">` +
            `<summary>Enter Script Invariants &amp; Selectors</summary>` +
            `<div class="wld-details-body"><div class="wld-kv">` +
            `<span>Invariants</span><span>${esc(inv)}</span>` +
            `<span>Selectors</span><span>${r.selectorsRead.length ? r.selectorsRead.map((s) => `<code>${esc(s)}</code>`).join(' ') : '<span class="wld-dim">none</span>'}</span>` +
            `</div></div></details>` +
            `<div class="wld-sec-h">Outgoing Exits (${r.outEdgeIds.length})</div>${outs || '<div class="wld-dim">None</div>'}` +
            `<div class="wld-sec-h">Incoming Entrances (${r.inEdgeIds.length} edges → ${r.entranceIds.length} pads)</div>${ins || '<div class="wld-dim">None</div>'}`;
    }

    const s = g.stats;
    const activeOverview = !debugMode ? 'summary' : debugLens();
    const overviewTabs =
        `<div class="wld-seg wld-insp-tabs" role="tablist" aria-label="Inspector overview">` +
        `<button type="button" role="tab" class="wld-seg-btn${activeOverview === 'summary' ? ' is-sel' : ''}" data-wld-insp-tab="summary" aria-selected="${activeOverview === 'summary'}">Summary</button>` +
        `<button type="button" role="tab" class="wld-seg-btn${activeOverview === 'doors' ? ' is-sel' : ''}" data-wld-insp-tab="doors" aria-selected="${activeOverview === 'doors'}">Door Contracts</button>` +
        `<button type="button" role="tab" class="wld-seg-btn${activeOverview === 'quality' ? ' is-sel' : ''}" data-wld-insp-tab="quality" aria-selected="${activeOverview === 'quality'}">Block Quality</button>` +
        `</div>`;
    const overviewBody = activeOverview === 'summary'
        ? overviewDiagnosticsHtml(g) +
          `<details class="wld-details">` +
          `<summary>Shuffle Pools (${s.totalEdges} edges)</summary>` +
          `<div class="wld-details-body"><div class="wld-kv">` +
          Object.entries(s.byShufflePool).map(([k, v]) => `<span><code>${esc(k)}</code></span><span><b>${v}</b></span>`).join('') +
          `</div></div></details>`
        : renderDebugOverviewHtml(g);
    return `<div class="wld-h">Evermore World Topology</div>` +
        `<div class="wld-sub">Click any room, door arrow, or cutscene shortcut to inspect its script and Door Randomizer split.</div>` +
        overviewTabs +
        overviewBody;
}
