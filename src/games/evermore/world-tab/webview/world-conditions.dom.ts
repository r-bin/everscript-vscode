// Ownership: how the World tab shows what a transition needs (who must be active, flags, values,
// room state, money) and which memory it leaves for the next room (room selectors of 1:N maps):
// badges, the Requirements colouring, trigger markers and the inspector section. Pure.

import type { WorldEdge } from '../../script-model/world-graph-types';

export type GateLevel = 'dog' | 'boy' | 'cond' | 'select' | 'none';

export const GATE_STYLE: Record<GateLevel, { color: string; label: string; icon: string; dash?: string }> = {
    dog: { color: '#f0883e', label: 'Dog only', icon: '🐕' },
    boy: { color: '#58a6ff', label: 'Boy only', icon: '👦' },
    cond: { color: '#bc8cff', label: 'Needs a condition', icon: '🔒' },
    select: { color: '#2dd4bf', label: 'Sets the next room', icon: '⇢' },
    none: { color: '#6e7681', label: 'No requirement', icon: '', dash: '3 3' },
};

const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

type Gated = Pick<WorldEdge, 'character' | 'preconditions' | 'roomSelectors'>;

/** The strongest requirement of an edge: who must be active, then any condition, then a room selector. */
export function gateOf(e: Gated): GateLevel {
    if (e.character === 'dog') return 'dog';
    if (e.character === 'boy') return 'boy';
    if (e.preconditions?.length) return 'cond';
    if (e.roomSelectors?.length) return 'select';
    return 'none';
}

/** Edge colour in Requirements mode. */
export function requirementsStyle(e: Gated): { color: string; label: string; dash?: string } {
    return GATE_STYLE[gateOf(e)];
}

/** Icons for every requirement an edge has (`🐕🔒`), '' when none. */
export function gateIcons(e: Gated): string {
    const out: string[] = [];
    if (e.character) out.push(GATE_STYLE[e.character].icon);
    if (e.preconditions?.length) out.push(GATE_STYLE.cond.icon);
    return out.join('');
}

/** Plain-text lines for an SVG <title>. */
export function requirementsTip(e: Gated & Pick<WorldEdge, 'conditionsKnown'>): string {
    const lines: string[] = [];
    if (e.character) lines.push(`${GATE_STYLE[e.character].label}`);
    for (const p of e.preconditions ?? []) lines.push(`needs ${p.text}`);
    const sets = e.roomSelectors ?? [];
    if (sets.length) lines.push(`sets ${sets.map((s) => s.join(', ')).join(' | ')}`);
    if (e.conditionsKnown === false) lines.push('conditions not analysed');
    return lines.length ? '\n' + lines.join('\n') : '';
}

/** Small HTML badges for an exit row in the inspector. */
export function gateBadgesHtml(e: Gated): string {
    const out: string[] = [];
    if (e.character) {
        const s = GATE_STYLE[e.character];
        out.push(`<span class="wld-gate" style="--gcol:${s.color}" title="${esc(s.label)}">${s.icon} ${esc(s.label)}</span>`);
    }
    if (e.preconditions?.length) {
        const s = GATE_STYLE.cond;
        out.push(`<span class="wld-gate" style="--gcol:${s.color}" title="${esc(e.preconditions.map((p) => p.text).join('\n'))}">${s.icon} ${e.preconditions.length}</span>`);
    }
    if (e.roomSelectors?.length) {
        const s = GATE_STYLE.select;
        out.push(`<span class="wld-gate" style="--gcol:${s.color}" title="${esc(e.roomSelectors.map((x) => x.join(', ')).join('\n'))}">${s.icon} ${esc(e.roomSelectors[0].join(', '))}${e.roomSelectors.length > 1 ? ' …' : ''}</span>`);
    }
    return out.length ? ` ${out.join(' ')}` : '';
}

const KIND_LABEL: Record<string, string> = { flag: 'flag', value: 'value', room: 'room state', currency: 'money' };

/** The inspector's Requirements section for one edge. */
export function edgeRequirementsHtml(e: Gated & Pick<WorldEdge, 'alternativeConditions' | 'conditionsKnown'>): string {
    if (e.conditionsKnown === false) {
        return `<div class="wld-sec-h">Requirements</div><div class="scr-dim">Not analysed: no path through the script reaches this load.</div>`;
    }
    const who = e.character
        ? `<span class="wld-gate" style="--gcol:${GATE_STYLE[e.character].color}">${GATE_STYLE[e.character].icon} ${esc(GATE_STYLE[e.character].label)}</span>`
        : '<span class="scr-dim">Boy or Dog</span>';
    const list = (items: WorldEdge['preconditions']) => (items ?? []).length
        ? (items ?? []).map((p) => `<div><code>${esc(p.text)}</code> <span class="scr-dim">${esc(KIND_LABEL[p.kind] ?? p.kind)}</span></div>`).join('')
        : '<span class="scr-dim">none</span>';
    const sel = (e.roomSelectors ?? []).length
        ? (e.roomSelectors ?? []).map((set, i) => `<div>${(e.roomSelectors!.length > 1 ? `<span class="scr-dim">${i + 1}.</span> ` : '')}${set.map((s) => `<code>${esc(s)}</code>`).join(' ')}</div>`).join('')
        : '<span class="scr-dim">none</span>';
    return `<div class="wld-sec-h">Requirements</div>` +
        `<div class="wld-kv">` +
        `<span>Active character</span><span>${who}</span>` +
        `<span>Must hold</span><span>${list(e.preconditions)}</span>` +
        ((e.alternativeConditions ?? []).length ? `<span>On some paths</span><span>${list(e.alternativeConditions)}</span>` : '') +
        `<span title="Memory this exit writes that the next room's enter script reads first: which logical room or arrival">Sets next room</span><span>${sel}</span>` +
        `</div>`;
}

/** A requirement marker on a trigger rectangle (Map Atlas); `edges` are all exits of that trigger. */
export function triggerGateSvg(edges: readonly Gated[], x: number, y: number): string {
    const chars = new Set(edges.map((e) => e.character ?? null));
    const icons: string[] = [];
    if (chars.size === 1 && chars.has('dog')) icons.push(GATE_STYLE.dog.icon);
    else if (chars.size === 1 && chars.has('boy')) icons.push(GATE_STYLE.boy.icon);
    else if (chars.has('dog') || chars.has('boy')) icons.push(GATE_STYLE.dog.icon + GATE_STYLE.boy.icon);
    if (edges.some((e) => e.preconditions?.length)) icons.push(GATE_STYLE.cond.icon);
    if (!icons.length) return '';
    const level = gateOf(edges[0]);
    return `<text class="wld-trig-gate" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" style="--gcol:${GATE_STYLE[level].color}">${icons.join('')}</text>`;
}

/** Class for a trigger rectangle by the requirement of its exits. */
export function triggerGateClass(edges: readonly Gated[]): string {
    const levels = new Set(edges.map(gateOf));
    for (const l of ['dog', 'boy', 'cond'] as const) if (levels.has(l)) return ` wld-trig-gate-${l}`;
    return '';
}

/**
 * A pill naming an edge's requirement and the room selector it writes (lit edges only). `part`: `gate` = who
 * and what it needs (belongs to the trigger), `select` = the next room it picks (belongs to the landing: the
 * randomizer moves it into the arrival, so it holds whatever exit leads there), `all` = both (graph view).
 */
export function edgeGatePillSvg(e: Gated, mx: number, my: number, part: 'all' | 'gate' | 'select' = 'all'): string {
    const icons = part === 'select' ? '' : gateIcons(e);
    const sel = part !== 'gate' && e.roomSelectors?.length ? (part === 'select' ? '⇢ ' : '') + e.roomSelectors[0].join(', ') + (e.roomSelectors.length > 1 ? ' …' : '') : '';
    const text = [icons, sel].filter(Boolean).join(' ');
    if (!text) return '';
    const shown = text.length > 42 ? text.slice(0, 41) + '…' : text;
    const w = shown.length * 5.6 + 12;
    const color = GATE_STYLE[part === 'select' ? 'select' : gateOf(e)].color;
    return `<g class="wld-gate-pill${part === 'select' ? ' wld-sel-pill' : ''}" transform="translate(${mx.toFixed(1)},${(my + 14).toFixed(1)})">` +
        `<rect x="${(-w / 2).toFixed(1)}" y="-8" width="${w.toFixed(1)}" height="15" rx="7" stroke="${color}"/>` +
        `<text y="3">${esc(shown)}</text></g>`;
}

/** Counts for the Requirements chip tooltip. */
export function requirementCounts(edges: readonly Gated[]): Record<GateLevel, number> {
    const out: Record<GateLevel, number> = { dog: 0, boy: 0, cond: 0, select: 0, none: 0 };
    for (const e of edges) out[gateOf(e)]++;
    return out;
}
