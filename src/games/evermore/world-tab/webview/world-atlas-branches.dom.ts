// Ownership: Map Atlas branching exits. One trigger (or enter script) whose loads reach more than
// one place is drawn as a trunk from the trigger to a junction node, then one arrow per destination.
// The node names what the choice depends on; each arrow carries its own value. Pure string output.

import type { WorldEdge } from '../../script-model/world-graph-types';
import { entrancePointInAtlas, triggerRectInAtlas, type AtlasNodeBox } from './world-atlas-layout.dom';
import { GATE_STYLE, gateOf, requirementsTip } from './world-conditions.dom';

type BranchEdge = Pick<WorldEdge, 'id' | 'sourceMap' | 'targetMap' | 'sourceKind' | 'triggerIndices' | 'scriptEntry' | 'tileX' | 'tileY' | 'character' | 'preconditions' | 'roomSelectors' | 'conditionsKnown'>;

/** One destination of a branch: every edge that lands on the same entrance. */
export interface BranchArm<E extends BranchEdge = WorldEdge> {
    edges: E[];
    label: string;
}

/** Exits of one trigger that reach more than one place. */
export interface BranchGroup<E extends BranchEdge = WorldEdge> {
    key: string;
    subject: string;
    arms: BranchArm<E>[];
}

const branchKey = (e: BranchEdge): string => `${e.sourceMap}:${e.sourceKind}:${e.triggerIndices.join(',')}:${e.scriptEntry}`;
const armKey = (e: BranchEdge): string => `${e.targetMap}:${e.tileX}:${e.tileY}`;

/** Listing notation without the width/sign noise: `(Byte)X == 3` → `X == 3`. */
const tidy = (s: string): string => s.replace(/\(Byte\)/g, '').replace(/\bsigned /g, '').trim();

/** `!X` / `!(X)` → `X`; null when `s` is not a negation. */
function unNegate(s: string): string | null {
    if (!s.startsWith('!')) return null;
    const rest = s.slice(1);
    return rest.startsWith('(') && rest.endsWith(')') ? rest.slice(1, -1) : rest;
}

const CMP = /^(.+?)\s*(==|!=|<=|>=|<|>)\s*(.+)$/;
const short = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** What the branch depends on and the value each arm needs, from the conditions only some arms hold. */
export function branchDecision(arms: ReadonlyArray<ReadonlyArray<string>>): { subject: string; labels: string[] } {
    const common = arms.length ? arms[0].filter((c) => arms.every((a) => a.includes(c))) : [];
    const own = arms.map((a) => a.filter((c) => !common.includes(c)).map(tidy));
    const n = arms.length;
    const any = own.some((o) => o.length > 0);
    // Two ways, one the negation of the other: X vs !X, (A && B) vs !(A && B).
    if (n === 2 && own[0].length && own[1].length) {
        const [a, b] = [own[0].join(' && '), own[1].join(' && ')];
        if (unNegate(a) === b) return { subject: b, labels: ['no', 'yes'] };
        if (unNegate(b) === a) return { subject: a, labels: ['yes', 'no'] };
    }
    // The variable most arms test: X / !X (yes / no) or X == 3 / X == 5 (= 3 / = 5); the arm's
    // other conditions follow its value, an arm that does not test it is the rest.
    const tests = own.map((o) => o.map((atom) => {
        const neg = unNegate(atom);
        if (neg !== null && !CMP.test(neg)) return { key: neg, value: 'no' };
        const m = neg === null ? CMP.exec(atom) : null;
        if (m) return { key: m[1], value: `${m[2] === '==' ? '=' : m[2]} ${m[3]}` };
        return { key: neg ?? atom, value: neg === null ? 'yes' : 'no' };
    }));
    const count = new Map<string, number>();
    for (const t of tests) for (const k of new Set(t.map((x) => x.key))) count.set(k, (count.get(k) ?? 0) + 1);
    const best = [...count.entries()].sort((x, y) => y[1] - x[1])[0];
    // One arm testing it is enough when the other arms test nothing (they are the rest).
    if (best && (best[1] >= 2 || tests.every((t) => !t.length || t.some((x) => x.key === best[0])))) {
        const [key] = best;
        return {
            subject: key,
            labels: tests.map((t, i) => {
                const hits = t.filter((x) => x.key === key).map((x) => x.value).join(', ');
                const others = own[i].filter((_, j) => t[j].key !== key);
                if (!hits) return others.length ? short(others.join(' && '), 30) : 'else';
                return short(others.length ? `${hits} · ${others.join(' && ')}` : hits, 30);
            }),
        };
    }
    // Otherwise name each arm's own conditions; an arm without any is the rest.
    return {
        subject: `${n} ways`,
        labels: own.map((o) => (o.length ? short(o.join(' && '), 30) : any ? 'else' : '')),
    };
}

/** Split edges into branch groups (one trigger, ≥ 2 destinations) and the rest, drawn as plain arrows. */
export function atlasBranchGroups<E extends BranchEdge>(edges: readonly E[]): { groups: BranchGroup<E>[]; rest: E[] } {
    const byTrig = new Map<string, E[]>();
    for (const e of edges) {
        const k = branchKey(e);
        const list = byTrig.get(k);
        if (list) list.push(e);
        else byTrig.set(k, [e]);
    }
    const groups: BranchGroup<E>[] = [];
    const rest: E[] = [];
    for (const [key, list] of byTrig) {
        const byArm = new Map<string, E[]>();
        for (const e of list) {
            const k = armKey(e);
            const arm = byArm.get(k);
            if (arm) arm.push(e);
            else byArm.set(k, [e]);
        }
        if (byArm.size < 2) { rest.push(...list); continue; }
        const armEdges = [...byArm.values()];
        const dec = branchDecision(armEdges.map((a) => (a[0].preconditions ?? []).map((p) => p.text)));
        groups.push({ key, subject: dec.subject, arms: armEdges.map((a, i) => ({ edges: a, label: dec.labels[i] ?? '' })) });
    }
    return { groups, rest };
}

/** Junction point and arm paths of a branch group in atlas coordinates; null when a room is off the layout. */
export function atlasBranchGeometry(
    g: BranchGroup<BranchEdge & Pick<WorldEdge, 'rectSvg'>>,
    pos: Record<number, AtlasNodeBox>,
): { trunk: string; jx: number; jy: number; ux: number; uy: number; arms: Array<{ d: string; mx: number; my: number; ex: number; ey: number } | null> } | null {
    const first = g.arms[0].edges[0];
    const a = pos[first.sourceMap];
    if (!a) return null;
    const s = first.rectSvg ? triggerRectInAtlas(a, first.rectSvg) : { cx: a.cx, cy: a.imgY + a.imgH / 2 };
    const ends = g.arms.map((arm) => {
        const b = pos[arm.edges[0].targetMap];
        return b ? entrancePointInAtlas(b, arm.edges[0].tileX, arm.edges[0].tileY) : null;
    });
    const live = ends.filter((p): p is { x: number; y: number } => p !== null);
    if (live.length < 2) return null;
    const cx = live.reduce((t, p) => t + p.x, 0) / live.length;
    const cy = live.reduce((t, p) => t + p.y, 0) / live.length;
    let dx = cx - s.cx, dy = cy - s.cy;
    let len = Math.hypot(dx, dy);
    if (len < 1) { dx = 0; dy = -1; len = 1; }
    const ux = dx / len, uy = dy / len;
    // The trunk is long enough to read the node but stops well before the nearest destination.
    const nearest = Math.min(...live.map((p) => Math.hypot(p.x - s.cx, p.y - s.cy)));
    const trunkLen = Math.max(56, Math.min(150, len * 0.4, nearest * 0.5));
    const jx = Math.round(s.cx + ux * trunkLen), jy = Math.round(s.cy + uy * trunkLen);
    const arms = ends.map((p) => {
        if (!p) return null;
        const armLen = Math.hypot(p.x - jx, p.y - jy);
        const k = Math.min(30, armLen * 0.25);
        const qx = Math.round(jx + ux * k), qy = Math.round(jy + uy * k);
        const ex = Math.round(p.x), ey = Math.round(p.y);
        return {
            d: `M${jx},${jy} Q${qx},${qy} ${ex},${ey}`,
            mx: Math.round(0.25 * jx + 0.5 * qx + 0.25 * ex),
            my: Math.round(0.25 * jy + 0.5 * qy + 0.25 * ey),
            ex, ey,
        };
    });
    return { trunk: `M${Math.round(s.cx)},${Math.round(s.cy)} L${jx},${jy}`, jx, jy, ux, uy, arms };
}

const escAttr = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

export interface BranchDrawOpts {
    /** Colour, label and dash of one edge (the active colouring mode). */
    vis: (e: WorldEdge) => { color: string; label: string; dash?: string };
    /** Short room name for tooltips. */
    roomHex: (mapId: number) => string;
    /** Extra classes on every shape (`' wld-dim'`, `' wld-lit'`). */
    cls: string;
    selectedEdge: number | null;
    chainStepMap: ReadonlyMap<number, number> | null;
}

/** Trunk, junction node and one arrow per destination for one branch group. */
export function branchGroupSvg(g: BranchGroup, pos: Record<number, AtlasNodeBox>, o: BranchDrawOpts): string {
    const geo = atlasBranchGeometry(g, pos);
    if (!geo) return '';
    const all = g.arms.flatMap((a) => a.edges);
    const ids = all.map((e) => e.id).join(',');
    const src = all[0].sourceMap;
    const colors = new Set(all.map((e) => o.vis(e).color));
    const trunkColor = colors.size === 1 ? [...colors][0] : '#8b949e';
    const sel = all.some((e) => e.id === o.selectedEdge) ? ' wld-esel' : '';
    const armsTip = g.arms.map((a) => `${a.label || '·'} → ${o.roomHex(a.edges[0].targetMap)}`).join('\n');
    const tip = `${o.roomHex(src)} branches on ${g.subject}\n${armsTip}`;

    let h = `<path class="wld-edge wld-atlas-edge wld-branch-trunk${o.cls}${sel}" data-wld-edge="${all[0].id}" data-wld-bundle-ids="${ids}" data-src="${src}" d="${geo.trunk}" stroke="${trunkColor}"><title>${escAttr(tip)}</title></path>`;
    const labels: string[] = [];
    g.arms.forEach((arm, i) => {
        const p = geo.arms[i];
        if (!p) return;
        const e = arm.edges[0];
        const m = o.vis(e);
        const dash = m.dash ? ` stroke-dasharray="${m.dash}"` : '';
        const armSel = arm.edges.some((x) => x.id === o.selectedEdge) ? ' wld-esel' : '';
        const armIds = arm.edges.map((x) => x.id).join(',');
        const armTip = `${o.roomHex(src)} → ${o.roomHex(e.targetMap)} (${m.label})${arm.label ? `\nwhen ${g.subject}: ${arm.label}` : ''}${requirementsTip(e)}`;
        h += `<path class="wld-edge wld-atlas-edge wld-branch-arm${o.cls}${armSel}" data-wld-edge="${e.id}" data-wld-bundle-ids="${armIds}" data-src="${src}" data-dst="${e.targetMap}" d="${p.d}" stroke="${m.color}"${dash} marker-end="url(#wld-arr)"><title>${escAttr(armTip)}</title></path>`;
        if (arm.label) {
            const w = arm.label.length * 5.6 + 10;
            labels.push(`<g class="wld-branch-label${o.cls}" data-wld-edge="${e.id}" data-src="${src}" data-dst="${e.targetMap}" transform="translate(${p.mx},${p.my})">` +
                `<rect x="${(-w / 2).toFixed(1)}" y="-7.5" width="${w.toFixed(1)}" height="14" rx="7" stroke="${m.color}"/><text y="3">${escAttr(arm.label)}</text><title>${escAttr(armTip)}</title></g>`);
        }
        const step = o.chainStepMap?.get(e.id);
        if (step !== undefined) {
            const bx = Math.round((p.mx + p.ex) / 2), by = Math.round((p.my + p.ey) / 2);
            labels.push(`<g class="wld-step-badge" data-wld-edge="${e.id}" transform="translate(${bx},${by})"><circle r="8" fill="${m.color}"/><text y="3.5">${step}</text></g>`);
        }
    });

    // The node: who must be active (when every arm agrees) and the subject of the choice.
    const chars = new Set(all.map((e) => e.character ?? null));
    const only = chars.size === 1 ? [...chars][0] : null;
    const who = only ? GATE_STYLE[only].icon + ' ' : '';
    const text = `${who}${short(g.subject, 34)}${g.subject.endsWith(' ways') ? '' : ' ?'}`;
    const levels = all.map(gateOf);
    const level = (['dog', 'boy', 'cond', 'select'] as const).find((l) => levels.includes(l)) ?? 'none';
    const w = text.length * 6 + 14;
    // A decision diamond at the fork; the question sits beside it, off the trunk's line.
    const across = Math.abs(geo.ux) >= Math.abs(geo.uy);
    const lx = across ? (geo.ux >= 0 ? -12 : 12 - w) : 11, ly = across ? -27 : -9;
    const color = GATE_STYLE[level].color;
    h += labels.join('');
    h += `<g class="wld-branch-node${o.cls}${sel}" data-wld-edge="${all[0].id}" data-wld-bundle-ids="${ids}" data-src="${src}" transform="translate(${geo.jx},${geo.jy})">` +
        `<path class="wld-branch-diamond" d="M0,-7 L7,0 L0,7 L-7,0 Z" fill="${trunkColor}" stroke="${color}"/>` +
        `<rect x="${lx.toFixed(1)}" y="${ly}" width="${w.toFixed(1)}" height="18" rx="4" stroke="${color}"/>` +
        `<text x="${(lx + w / 2).toFixed(1)}" y="${ly + 12.5}">${escAttr(text)}</text><title>${escAttr(tip)}</title></g>`;
    return h;
}
