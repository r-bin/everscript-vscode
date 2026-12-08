// Ownership: Room 0x22 OOB Solver SVG renderer (obstacle-avoiding trigger walks, Next Step vs All Steps,
// ghost landing preview, curved teleport arcs) and OOB Solver inspector panel.

import { ROOM22_AREAS, ROOM22_OOB_CROP } from '../model/oob';
import type { OobRoute, OobState, OobStep, OobTarget, StepTrigger, TriggerOutcome } from '../model/oob';
import type { BoySpritePicture } from '../model/projection';

export interface OobMapPicture {
    uri: string;
    width: number;
    height: number;
    fullWidth: number;
    fullHeight: number;
}

export type OobViewMode = 'next' | 'all';

export const OOB_W = (ROOM22_OOB_CROP.x2 - ROOM22_OOB_CROP.x1 + 1) * 16; // 928
export const OOB_H = (ROOM22_OOB_CROP.y2 - ROOM22_OOB_CROP.y1 + 1) * 16; // 736

const esc = (s: unknown): string =>
    String(s == null ? '' : s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c],
    );

export function pathPointsAttr(pts: [number, number][]): string {
    return pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(' ');
}

function jumpArcPath(x1: number, y1: number, x2: number, y2: number): string {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const lift = Math.min(48, Math.max(18, len * 0.14));
    const cx = mx - (dy / len) * lift;
    const cy = my + (dx / len) * lift;
    return `M${x1},${y1} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2},${y2}`;
}

function describeStep(step: OobStep, idx: number, total: number): string {
    const t = step.trigger;
    const o = step.outcome;
    const dStr = t.delta > 0 ? `+${t.delta}` : String(t.delta);
    const detour = o.walkPath.length > 2 ? ' (routing around blocking triggers)' : '';
    const dest = o.next.exited
        ? `leaves forest via ${o.next.exited.label}`
        : `cell #${o.next.cell}${o.keptTemplate ? ' (void: keeps Area ' + o.next.area + ' template)' : ''} → lands in Area ${o.next.area} (${o.next.posX}, ${o.next.posY})`;
    return `Step ${idx + 1} of ${total}: Walk ${Math.round(o.distPx)} px${detour} to #${t.index} (A${t.area} ${t.side} ${dStr}) → ${dest}.`;
}

export function renderOobStageHtml(opts: {
    state: OobState;
    outcomes: TriggerOutcome[];
    oobRoute: OobRoute;
    oobMap: OobMapPicture | null;
    stepTriggers: StepTrigger[];
    boySprite: BoySpritePicture | null;
    hoverTrigger: number;
    viewMode: OobViewMode;
    focusStep: number;
}): string {
    const { state, outcomes, oobRoute, oobMap, stepTriggers, boySprite, hoverTrigger, viewMode, focusStep } = opts;
    const outByIdx = new Map(outcomes.map((o) => [o.trigger.index, o]));
    const steps = oobRoute.steps;
    const activeIdx = steps.length ? Math.max(0, Math.min(steps.length - 1, focusStep)) : -1;
    const activeStep = activeIdx >= 0 ? steps[activeIdx] : undefined;
    const focusedTrigIdx = activeStep?.trigger.index ?? -1;

    const svg: string[] = [
        `<svg class="dfo-grid" id="dfo-oob-svg" viewBox="0 0 ${OOB_W} ${OOB_H}" width="${OOB_W}" height="${OOB_H}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-oob-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker>' +
        '<marker id="dfo-oob-arrow-jump" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-info)"/></marker>' +
        '</defs>',
    ];

    if (oobMap) {
        svg.push(`<image href="${oobMap.uri}" x="0" y="0" width="${OOB_W}" height="${OOB_H}" preserveAspectRatio="none"/>`);
    }

    for (const [aStr, r] of Object.entries(ROOM22_AREAS)) {
        const a = Number(aStr);
        const ax = r.x1 * 16;
        const ay = r.y1 * 16;
        const aw = (r.x2 - r.x1 + 1) * 16;
        const ah = (r.y2 - r.y1 + 1) * 16;
        const curCls = a === state.area ? ' is-current' : '';
        svg.push(`<rect class="dfo-oob-area${curCls}" x="${ax}" y="${ay}" width="${aw}" height="${ah}"/>`);
        svg.push(`<text class="dfo-oob-area-lbl" x="${ax + 8}" y="${ay + 18}">Area ${a}${a === state.area ? ' (now)' : ''}</text>`);
    }

    // All 17 clickable step-on trigger rectangles (drawn underneath active path lines).
    for (const trig of stepTriggers) {
        const out = outByIdx.get(trig.index)!;
        const cls = ['dfo-oob-trig'];
        if (!out.reachable) cls.push('is-blocked');
        else if (trig.index === focusedTrigIdx) cls.push('is-opt');
        else if (out.validDoor) cls.push('is-door');
        else if (out.inCurrentArea) cls.push('is-area');
        if (hoverTrigger === trig.index) cls.push('is-hover');

        const w = trig.px2 - trig.px1;
        const h = trig.py2 - trig.py1;
        const cx = trig.px1 + w / 2;
        const cy = trig.py1 + h / 2;
        const dStr = trig.delta > 0 ? `+${trig.delta}` : String(trig.delta);
        const destStr = !out.reachable ? 'Blocked' : out.next.exited ? 'EXIT' : `#${out.next.cell}`;
        const tip = out.reachable
            ? `#${trig.index} ${trig.label} · ${Math.round(out.distPx)}px (${out.totalSec.toFixed(1)}s) → ${destStr}`
            : `#${trig.index} ${trig.label} — blocked (already inside another trigger)`;

        svg.push(`<g class="${cls.join(' ')}" data-dfo-oob-trig="${trig.index}">`);
        svg.push(`<title>${esc(tip)}</title>`);
        svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/>`);
        if (h >= 38) {
            svg.push(`<text class="dfo-oob-trig-lbl" x="${cx}" y="${cy - 3}" text-anchor="middle">#${trig.index} ${dStr}</text>`);
            svg.push(`<text class="dfo-oob-trig-sub" x="${cx}" y="${cy + 10}" text-anchor="middle">→ ${esc(destStr)}</text>`);
        } else {
            svg.push(`<text class="dfo-oob-trig-lbl" x="${cx}" y="${cy + 3}" text-anchor="middle">#${trig.index} ${dStr}→${esc(destStr)}</text>`);
        }
        svg.push('</g>');
    }

    // Optimal OOB route walk (obstacle-avoiding) + curved teleport vectors.
    steps.forEach((step, idx) => {
        const isFocus = idx === activeIdx;
        if (viewMode === 'next' && !isFocus) return;
        const pathCls = isFocus ? 'dfo-oob-path is-active' : 'dfo-oob-path is-dim';
        const jumpCls = isFocus ? 'dfo-oob-jump is-active' : 'dfo-oob-jump is-dim';
        const pts = step.outcome.walkPath.length >= 2
            ? step.outcome.walkPath
            : [[step.from.posX, step.from.posY] as [number, number], [step.outcome.touchX, step.outcome.touchY] as [number, number]];
        svg.push(`<polyline class="${pathCls}" points="${pathPointsAttr(pts)}"${isFocus ? ' marker-end="url(#dfo-oob-arrow)"' : ''}/>`);

        if (!step.outcome.next.exited && (isFocus || viewMode === 'all')) {
            svg.push(
                `<path class="${jumpCls}" d="${jumpArcPath(step.outcome.touchX, step.outcome.touchY, step.outcome.next.posX, step.outcome.next.posY)}"` +
                `${isFocus ? ' marker-end="url(#dfo-oob-arrow-jump)"' : ''}/>`,
            );
        }

        if (isFocus && !step.outcome.next.exited) {
            const nx = step.outcome.next.posX;
            const ny = step.outcome.next.posY;
            svg.push(`<circle class="dfo-oob-land-ghost" cx="${nx}" cy="${ny}" r="9"/>`);
            svg.push(`<text class="dfo-oob-trig-lbl" x="${nx}" y="${ny - 13}" text-anchor="middle">Land #${step.outcome.next.cell} · A${step.outcome.next.area}</text>`);
        }

        // Numbered step pill near trigger touch point.
        if (viewMode === 'all' || isFocus) {
            svg.push(`<circle class="dfo-oob-step-pill" cx="${step.outcome.touchX}" cy="${step.outcome.touchY}" r="9"/>`);
            svg.push(`<text class="dfo-oob-step-num" x="${step.outcome.touchX}" y="${step.outcome.touchY + 3.5}" text-anchor="middle">${idx + 1}</text>`);
        }
    });

    // Hover preview polyline (mutated in-place on mouseover with exact obstacle-avoiding path).
    const hov = hoverTrigger >= 0 ? outByIdx.get(hoverTrigger) : undefined;
    const hovPts = hov && hov.reachable && hov.walkPath.length >= 2
        ? pathPointsAttr(hov.walkPath)
        : `${state.posX},${state.posY} ${state.posX},${state.posY}`;
    svg.push(`<polyline class="dfo-oob-hover-line" id="dfo-oob-hover-line" points="${hovPts}"${hov && hov.reachable ? '' : ' hidden'}/>`);

    // Current Boy marker.
    if (boySprite && boySprite.w > 0 && boySprite.h > 0) {
        const scale = 1.15;
        const w = boySprite.w * scale;
        const h = boySprite.h * scale;
        const x = state.posX - boySprite.ox * scale;
        const y = state.posY - boySprite.oy * scale;
        svg.push(`<circle class="dfo-oob-boy" cx="${state.posX}" cy="${state.posY}" r="6"/>`);
        svg.push(
            `<image class="dfo-boy-img" href="${boySprite.uri}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" ` +
            `width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="none"/>`,
        );
    } else {
        svg.push(`<circle class="dfo-oob-boy" cx="${state.posX}" cy="${state.posY}" r="7"/>`);
    }
    svg.push(`<text class="dfo-oob-trig-lbl" x="${state.posX}" y="${state.posY - 14}" text-anchor="middle">Boy · #${state.cell}</text>`);
    svg.push('</svg>');
    return svg.join('');
}

export function renderOobSolverPanel(opts: {
    state: OobState;
    target: OobTarget;
    outcomes: TriggerOutcome[];
    oobRoute: OobRoute;
    normalRoute: OobRoute;
    focusStep: number;
}): string {
    const { state, target, outcomes, oobRoute, normalRoute, focusStep } = opts;
    const steps = oobRoute.steps;
    const activeIdx = steps.length ? Math.max(0, Math.min(steps.length - 1, focusStep)) : -1;
    const optIdx = activeIdx >= 0 ? steps[activeIdx].trigger.index : -1;
    const saved = normalRoute.reachable && oobRoute.reachable ? Math.max(0, normalRoute.totalSec - oobRoute.totalSec) : 0;

    const sortedOutcomes = [...outcomes].sort((a, b) => {
        if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
        return a.totalSec - b.totalSec;
    });

    const callout = activeIdx >= 0
        ? '<div class="dfo-oob-callout">' +
          '<div class="dfo-solver-row">' +
          `<span class="dfo-stat-h">Focused Step (${activeIdx + 1} / ${steps.length})</span>` +
          (activeIdx === 0 ? '<button type="button" class="dfo-btn dfo-btn-sm dfo-btn-primary" id="dfo-oob-step-opt-side">Take Step 1</button>' : '') +
          '</div>' +
          `<div class="dfo-oob-callout-txt">${esc(describeStep(steps[activeIdx], activeIdx, steps.length))}</div>` +
          '</div>'
        : '';

    const routeRows = oobRoute.reachable
        ? steps.map((step, i) => {
            const d = step.trigger.delta > 0 ? `+${step.trigger.delta}` : String(step.trigger.delta);
            const toTxt = step.outcome.next.exited ? 'EXIT' : `#${step.outcome.next.cell}${step.outcome.keptTemplate ? '*' : ''}`;
            const cls = `dfo-oob-row${i === 0 ? ' is-opt' : ''}${i === activeIdx ? ' is-focus' : ''}`;
            return (
                `<tr class="${cls}" data-dfo-oob-focus="${i}">` +
                `<td class="dfo-mono">${i + 1}</td>` +
                `<td class="dfo-mono">#${step.trigger.index} A${step.trigger.area} ${d}</td>` +
                `<td class="dfo-mono">${toTxt}</td>` +
                `<td class="dfo-mono">${Math.round(step.outcome.distPx)}px · ${step.outcome.totalSec.toFixed(1)}s</td>` +
                '</tr>'
            );
        }).join('')
        : '';

    const trigRows = sortedOutcomes.map((o) => {
        const d = o.trigger.delta > 0 ? `+${o.trigger.delta}` : String(o.trigger.delta);
        const dest = !o.reachable ? 'Blocked' : o.next.exited ? 'EXIT' : `#${o.next.cell} (A${o.next.area})`;
        const distTxt = o.reachable ? `${Math.round(o.distPx)}px` : '–';
        const secTxt = o.reachable ? `${o.totalSec.toFixed(1)}s` : '–';
        return (
            `<tr class="dfo-oob-row${o.trigger.index === optIdx ? ' is-opt' : ''}" data-dfo-oob-row="${o.trigger.index}">` +
            `<td class="dfo-mono">#${o.trigger.index} A${o.trigger.area} ${d}</td>` +
            `<td class="dfo-mono">${distTxt}</td>` +
            `<td class="dfo-mono">${secTxt}</td>` +
            `<td class="dfo-mono">${esc(dest)}${o.reachable && o.keptTemplate ? '*' : ''}</td>` +
            '</tr>'
        );
    }).join('');

    return (
        callout +
        '<div class="dfo-stat-card">' +
        `<div class="dfo-stat-h">Fastest Path → ${esc(target.label)}</div>` +
        '<div class="dfo-kv">' +
        `<span class="dfo-kv-k">Current cell</span><span class="dfo-kv-v">#${state.cell} (Tpl ${state.template}, A${state.area})</span>` +
        `<span class="dfo-kv-k">Boy pixels</span><span class="dfo-kv-v">${state.posX}, ${state.posY}</span>` +
        `<span class="dfo-kv-k">Fastest OOB</span><span class="dfo-kv-v">${oobRoute.reachable ? `${oobRoute.totalSec.toFixed(1)} s (${oobRoute.totalTransitions} steps)` : 'Unreachable'}</span>` +
        `<span class="dfo-kv-k">Normal route</span><span class="dfo-kv-v">${normalRoute.reachable ? `${normalRoute.totalSec.toFixed(1)} s (${normalRoute.totalTransitions} steps)` : '–'}</span>` +
        (saved > 0 ? `<span class="dfo-kv-k">OOB time saved</span><span class="dfo-kv-v">−${saved.toFixed(1)} s</span>` : '') +
        '</div></div>' +
        '<div class="dfo-stat-card">' +
        `<div class="dfo-stat-h">Optimal OOB Sequence (${steps.length}) · click row to inspect</div>` +
        (routeRows
            ? `<table class="dfo-oob-table"><thead><tr><th>#</th><th>Trigger</th><th>Leaves</th><th>Cost</th></tr></thead><tbody>${routeRows}</tbody></table>`
            : '<div class="dfo-dim">No further steps needed (or target unreachable from current state).</div>') +
        '</div>' +
        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">All 17 Triggers (by time · * void)</div>' +
        `<table class="dfo-oob-table"><thead><tr><th>Trigger</th><th>Dist</th><th>Est</th><th>Result</th></tr></thead><tbody>${trigRows}</tbody></table>` +
        '</div>'
    );
}
