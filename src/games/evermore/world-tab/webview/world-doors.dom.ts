// Ownership: World tab transition script & Door Contract panel — renders the actual script a
// transition executes (Departure at the trigger + Arrival grouped by Reset / Moved / Chaos Fix /
// Load) in the script viewer's syntax style, and colours connections by Door Contract verdict.
// Pure HTML; lens + summaries are page state set by world-tab.dom.ts before each render.

import { highlightScript } from '../../script-vm/highlight';
import type { ContractLine, ContractStatus, DoorCompat, DoorCompatSummary, DoorContract } from '../../script-model/door-contract-types';
import type { ExitScriptLine, WorldEdge, WorldGraph } from '../../script-model/world-graph-types';

export type DebugLens = 'doors' | 'quality';

export const DOOR_STYLE: Record<DoorCompat, { color: string; label: string; short: string; dash?: string }> = {
    ok: { color: '#3fb950', label: 'Works after any exit', short: 'OK' },
    fixable: { color: '#eab308', label: 'Fixed in chaos mode, the fix not tested yet', short: 'Fix' },
    broken: { color: '#f85149', label: 'No fix, or the fix test failed', short: 'Broken' },
    vanilla: { color: '#a371f7', label: 'Kept vanilla: a scene, fight or story branch', short: 'Vanilla', dash: '6 2' },
    unmeasured: { color: '#4fc1ff', label: 'Nothing wrong statically; not walked', short: '?', dash: '2 3' },
    not_door: { color: '#6e7681', label: 'Not a door', short: 'N/A', dash: '4 3' },
};
const RANK: Record<DoorCompat, number> = { broken: 5, fixable: 4, unmeasured: 3, vanilla: 2, ok: 1, not_door: 0 };
const STATUS_TAG: Record<ContractStatus, string> = { set: 'SET', added: 'ADDED', fixed: 'FIXED', missing: 'MISSING', stale: 'STALE', na: '—' };

let _lens: DebugLens = 'doors';
let _doors: Map<number, DoorCompatSummary> | null = null;
let _measured = false;
let _error = '';

export const debugLens = (): DebugLens => _lens;
export function setDebugLens(lens: DebugLens): void { _lens = lens; }
export function setDoorSummaries(list: readonly DoorCompatSummary[] | null, measured = false, error = ''): void {
    _doors = list ? new Map(list.map((d) => [d.edgeId, d])) : null;
    _measured = measured;
    _error = error;
}
/** True when the door lens is active and has data to colour with. */
export const doorLensActive = (): boolean => _lens === 'doors' && _doors !== null;

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const hex6 = (addr: number): string => (addr > 0 ? '$' + addr.toString(16).padStart(6, '0') : '');

export function doorCompatOf(e: WorldEdge): DoorCompat { return _doors?.get(e.id)?.compat ?? 'unmeasured'; }
export function doorStyle(e: WorldEdge): { color: string; label: string; dash?: string } { return DOOR_STYLE[doorCompatOf(e)]; }
export const doorRank = (e: WorldEdge): number => RANK[doorCompatOf(e)];

export function doorTip(e: WorldEdge): string {
    const d = _doors?.get(e.id);
    return `\nDoor: ${DOOR_STYLE[doorCompatOf(e)].label}${d?.reasons.length ? ' — ' + d.reasons.join('; ') : ''}`;
}

export function doorBadgeHtml(e: WorldEdge): string {
    const c = doorCompatOf(e), st = DOOR_STYLE[c];
    const tip = `${st.label}${_doors?.get(e.id)?.reasons.length ? ': ' + _doors.get(e.id)!.reasons.join('; ') : ''}`;
    return ` <span class="wld-gate wld-dbg-pill wld-door-${c}" title="${esc(tip)}">${esc(st.short)}</span>`;
}

export function doorTriggerClass(edges: readonly WorldEdge[]): string {
    let worst: DoorCompat = 'not_door';
    for (const e of edges) { const c = doorCompatOf(e); if (RANK[c] > RANK[worst]) worst = c; }
    return worst === 'not_door' ? '' : ` wld-trig-door-${worst}`;
}

function counts(g: WorldGraph): Record<DoorCompat, number> {
    const out: Record<DoorCompat, number> = { ok: 0, fixable: 0, broken: 0, vanilla: 0, unmeasured: 0, not_door: 0 };
    for (const e of g.edges) out[doorCompatOf(e)]++;
    return out;
}

/** Lens options shown inside the Debug ▾ upward popup. */
export function debugLensBarHtml(g: WorldGraph, quality?: { good: number; review: number; poor: number }): string {
    const c = counts(g);
    const btn = (lens: DebugLens, label: string, countHtml: string, tip: string) =>
        `<button type="button" class="wld-fmenu-item wld-lens${_lens === lens ? ' on is-sel' : ''}" data-wld-lens="${lens}" aria-pressed="${_lens === lens}" title="${esc(tip)}">` +
        `<span>${esc(label)}</span>${countHtml}</button>`;
    const doorCnt = `<span class="wld-fmenu-cnt wld-dbg-counts"><b class="wld-door-c-ok">${c.ok}</b>/<b class="wld-door-c-fixable">${c.fixable}</b>/<b class="wld-door-c-broken">${c.broken}</b></span>`;
    const qCnt = quality
        ? `<span class="wld-fmenu-cnt wld-dbg-counts"><b class="wld-dbg-c-good">${quality.good}</b>/<b class="wld-dbg-c-review">${quality.review}</b>/<b class="wld-dbg-c-poor">${quality.poor}</b></span>`
        : '';
    return btn('doors', 'Doors', doorCnt,
        'Door lens: Green=works after any exit (fix tested) · Yellow=fixed, not tested · Red=no fix or the fix failed · Purple=kept vanilla · Blue dashed=not walked · Grey=not a door') +
        btn('quality', 'Block quality', qCnt, 'Exit-block lens: how cleanly the exit block was identified');
}

/** Overview when no edge is selected: counts and the reasons connections fail, each with its edges. */
export function renderDoorOverviewHtml(g: WorldGraph): string {
    if (!_doors) return `<div class="wld-sec-h">Door Contracts</div><div class="wld-dim">${_error ? esc(_error) : 'Computing every connection\'s contract…'}</div>`;
    const c = counts(g);
    const byReason = new Map<string, WorldEdge[]>();
    for (const e of g.edges) {
        const d = _doors.get(e.id);
        if (!d || (d.compat !== 'broken' && d.compat !== 'fixable')) continue;
        for (const r of d.reasons) { const k = `${d.compat}|${r.replace(/after \d+ of \d+ exits/, 'after some exits')}`; (byReason.get(k) ?? byReason.set(k, []).get(k)!).push(e); }
    }
    const rank = (k: string) => RANK[k.split('|')[0] as DoorCompat];
    const rows = [...byReason].sort((a, b) => rank(b[0]) - rank(a[0]) || b[1].length - a[1].length).map(([k, es]) => {
        const [compat, reason] = k.split('|') as [DoorCompat, string];
        const links = es.slice(0, 14).map((e) => `<span class="wld-link" data-wld-edge="${e.id}">#${e.id}</span>`).join(' ') + (es.length > 14 ? ` <span class="wld-dim">+${es.length - 14}</span>` : '');
        return `<div class="wld-erow wld-door-erow wld-door-${compat}"><b>${es.length}</b> ${esc(reason)}<div class="wld-emeta">${links}</div></div>`;
    }).join('');
    const sum = (k: DoorCompat) => `<span class="wld-dbg-sum wld-door-${k}" title="${esc(DOOR_STYLE[k].label)}"><b>${c[k]}</b> ${esc(DOOR_STYLE[k].short)}</span>`;
    return `<div class="wld-sec-h">Door Contracts${_measured ? '' : ' <span class="wld-dim">(static only: the door walk ran on the US ROM)</span>'}</div>` +
        `<div class="wld-sub">Every connection split into the departure (stays at the trigger) and the arrival (runs for any exit that leads here). In chaos mode the randomizer adds each connection's fix; vanilla extraction adds none. Click one for its script.</div>` +
        `<div class="wld-dbg-summary wld-door-summary">${sum('ok')}${sum('fixable')}${sum('broken')}${sum('vanilla')}${sum('unmeasured')}${sum('not_door')}</div>` +
        `<div class="wld-sec-h">Fixes to test, and what still fails</div>` + (rows || '<div class="wld-dim">None.</div>');
}

/** The departure: the lines that stay at the trigger, notes wrapped under each line. */
function departureHtml(lines: readonly { addr: number; text: string; note?: string }[]): string {
    if (!lines.length) return '<div class="wld-dim wld-dbg-empty">None — the trigger leaves immediately without departure animation.</div>';
    return `<div class="wld-dbg-code wld-door-lines wld-door-departure"><div class="wld-door-grp wld-door-g-exit"><div class="wld-door-gh">Stays at trigger</div>${lines.map((l) =>
        `<div class="wld-door-ln"><span class="wld-dbg-addr">${esc(hex6(l.addr))}</span><span class="wld-door-code">${highlightScript(l.text)}` +
        `${l.note ? `<span class="wld-door-lnote">${esc(l.note)}</span>` : ''}</span></div>`).join('')}</div></div>`;
}

const GROUP_LABEL: Record<ContractLine['origin'], string> = {
    hygiene: 'Reset for any exit', missing: 'Missing', prep: 'Moved from the exit', fix: 'Chaos fix', load: 'Load',
};

/** What a line assigns (`TRANSITION_ENTER_DIRECTION`, `on_bug_legs`), so a later write to it can replace it; '' when none. */
function assignedCell(text: string): string {
    if (/^\s*load_map\(/.test(text)) return 'load_map';
    const m = /^\s*(?:\((?:Byte|Word)\))?\s*([^=();]+?)\s*=(?!=)/.exec(text);
    return m ? m[1].trim().toLowerCase().replace(/\s+/g, '_') : '';
}

/**
 * The entrance part as the arrival runs it: grouped by where each line comes from, and a line a later one
 * overwrites left out (the later one says what it replaced when the value differed). The vanilla shape of
 * the trigger is the Scripts tab's job (Open in Scripts).
 */
function entranceHtml(lines: readonly ContractLine[]): string {
    if (!lines.length) return '<div class="wld-dim wld-dbg-empty">None.</div>';
    const keys = lines.map((l) => assignedCell(l.text));
    const replaced = new Map<number, string[]>();
    const kept = lines.map((l, i) => {
        const later = keys[i] ? keys.indexOf(keys[i], i + 1) : -1;
        if (later < 0) return true;
        const was = l.text.replace(/;.*$/, '').trim();
        if (was !== lines[later].text.replace(/;.*$/, '').trim()) (replaced.get(later) ?? replaced.set(later, []).get(later)!).push(was);
        return false;
    });
    let html = '', open = '';
    lines.forEach((l, i) => {
        if (!kept[i]) return;
        const grp = l.origin === 'fix' && keys[i] === 'load_map' ? 'fix' : l.origin;
        if (grp !== open) {
            html += (open ? '</div>' : '') + `<div class="wld-door-grp wld-door-g-${grp}"><div class="wld-door-gh">${GROUP_LABEL[grp]}</div>`;
            open = grp;
        }
        const notes = [...(l.note ? [l.note] : []), ...(replaced.get(i) ?? []).map((w) => `replaces ${w}`)];
        html += `<div class="wld-door-ln"><span class="wld-dbg-addr">${esc(hex6(l.addr))}</span><span class="wld-door-code">${highlightScript(l.text)}` +
            `${notes.length ? `<span class="wld-door-lnote">${notes.map(esc).join(' · ')}</span>` : ''}</span></div>`;
    });
    const dropped = kept.filter((k) => !k).length;
    const foot = dropped ? `<div class="wld-door-foot" title="${esc(lines.filter((_, i) => !kept[i]).map((l) => l.text).join('\n'))}">${dropped} earlier write${dropped > 1 ? 's' : ''} to the same cell left out</div>` : '';
    return `<div class="wld-dbg-code wld-door-lines wld-door-entrance">${html}</div></div>${foot}`;
}

/** The Scripts tab address of an edge's trigger script, for the "open" button. */
export function scriptsTarget(g: WorldGraph, e: WorldEdge): string {
    const key = e.sourceKind === 'enter' ? 'enter' : e.sourceKind === 'step-on' ? `step:${e.triggerIndices[0]}` : e.sourceKind === 'b-trigger' ? `b:${e.triggerIndices[0]}` : '';
    if (!key || e.changeMapAt <= 0) return '';
    const src = g.rooms.find((r) => r.mapId === e.sourceMap);
    return `${src?.realMapId ?? e.sourceMap}|${key}|${e.changeMapAt.toString(16).padStart(6, '0').toUpperCase()}`;
}

/** Fallback syntax-highlighted script preview when ROM contract isn't loaded (e.g., synthetic/offline). */
function fallbackContractPreviewHtml(e: WorldEdge, loading: boolean): string {
    const dep = (e.departure ?? []).map((t) => ({ addr: 0, text: t.endsWith(';') ? t : `${t};` }));
    const prep = (e.destinationPrep ?? []).map((t) => {
        const txt = t.endsWith(';') ? t : `${t};`;
        const isLoad = /^\s*(?:load_map|LOAD_MAP)\(/.test(txt);
        return { addr: isLoad ? e.changeMapAt : 0, text: txt, origin: (isLoad ? 'load' : 'prep') as ContractLine['origin'] };
    });
    const note = loading
        ? '<div class="wld-dim wld-dbg-empty">Loading full Door Randomizer script &amp; contract from ROM…</div>'
        : '<div class="wld-dim wld-dbg-empty">Extracted summary (full Door Randomizer contract requires active ROM host).</div>';
    return `<div class="wld-sec-h">Transition Script &amp; Door Randomizer</div>${note}` +
        `<div class="wld-sec-h">Departure <span class="wld-dbg-sub">(stays at the trigger)</span></div>` +
        departureHtml(dep) +
        `<div class="wld-sec-h">Arrival <span class="wld-dbg-sub">(runs for any exit that leads here, in this order)</span></div>` +
        entranceHtml(prep);
}

/** Edge panel: Door Randomizer explanation + syntax-highlighted Departure & Arrival script + collapsible checks. */
export function renderDoorContractHtml(
    g: WorldGraph,
    e: WorldEdge,
    contract: DoorContract | null | undefined,
    loading: boolean,
): string {
    if (!contract) return fallbackContractPreviewHtml(e, loading);
    const st = DOOR_STYLE[contract.compat];
    const banner = `<div class="wld-dbg-banner wld-door-${contract.compat}"><div class="wld-dbg-bhead"><span class="wld-dot wld-dot-door-${contract.compat}"></span><b>${esc(st.label)}</b></div>` +
        contract.reasons.map((r) => `<div class="wld-dbg-breason">${esc(r)}</div>`).join('') + `</div>`;
    const exitLines = contract.exitPart.map((l: ExitScriptLine) => ({ addr: l.addr, text: l.text, note: l.note }));
    const items = contract.items.map((i) =>
        `<span class="wld-door-st wld-door-st-${i.status}">${STATUS_TAG[i.status]}</span><span><b>${esc(i.label)}</b>${i.line ? ` <code>${esc(i.line)}</code>` : ''}<div class="wld-emeta">${esc(i.why)}</div></span>`).join('');
    const needsAttention = contract.items.some((i) => i.status === 'missing' || i.status === 'stale' || i.status === 'fixed');
    const v = contract.verdict;
    const measured = v ? `<div class="wld-kv">` +
        (v.exit ? `<span>Exit</span><span><b>${esc(v.exit.group)}</b> · ${esc(v.exit.reason)}${v.exit.detail ? ` <span class="wld-dim">(${esc(v.exit.detail)})</span>` : ''}</span>` : '') +
        (v.walk ? `<span>Own arrival</span><span><code>${esc(v.walk)}</code></span>` : '') +
        (v.entrance ? `<span>Entrance</span><span><b>${esc(v.entrance.group)}</b> · ${esc(v.entrance.reason)}${v.entrance.detail ? ` <span class="wld-dim">(${esc(v.entrance.detail)})</span>` : ''}` +
            `<div class="wld-emeta">control after ${v.entrance.ok} of ${v.entrance.runs} departure classes${v.entrance.musicWrong ? ` · another song after ${v.entrance.musicWrong}` : ''}</div></span>` : `<span>Entrance</span><span class="wld-dim">not in the matrix (not extracted)</span>`) +
        (v.entrance?.fixed ? `<span>Fix test</span><span><b>${v.entrance.fixed.ok === v.entrance.fixed.runs ? 'passed' : 'failed'}</b> · control after ${v.entrance.fixed.ok} of ${v.entrance.fixed.runs} departure classes` +
            `${v.entrance.fixed.musicWrong ? ` · another song after ${v.entrance.fixed.musicWrong}` : ''}${v.entrance.fixed.fails ? `<div class="wld-emeta">${esc(v.entrance.fixed.fails)}</div>` : ''}</span>` : '') +
        `</div>` : `<div class="wld-dim">${_measured ? 'The door walk did not reach this transition.' : 'No measurements for this ROM.'}</div>`;
    return `<div class="wld-sec-h">Door Contract</div>${banner}` +
        `<div class="wld-sec-h">Departure <span class="wld-dbg-sub">(stays at the trigger)</span></div>` +
        departureHtml(exitLines) +
        `<div class="wld-sec-h">Arrival <span class="wld-dbg-sub">(runs for any exit that leads here, in this order)</span></div>` +
        entranceHtml(contract.entrancePart) +
        (contract.fix.notes.length ? `<div class="wld-sec-h">Chaos fix</div><div class="wld-door-fix wld-door-${contract.fix.vanilla ? 'vanilla' : contract.compat}">${contract.fix.notes.map((n) => `<div>${esc(n)}</div>`).join('')}</div>` : '') +
        `<details class="wld-details"${needsAttention ? ' open' : ''}>` +
        `<summary>What the room needs (${contract.items.length})</summary>` +
        `<div class="wld-details-body"><div class="wld-kv wld-door-items">${items}</div></div>` +
        `</details>` +
        `<details class="wld-details">` +
        `<summary>Measured (door walk)</summary>` +
        `<div class="wld-details-body">${measured}</div>` +
        `</details>`;
}
