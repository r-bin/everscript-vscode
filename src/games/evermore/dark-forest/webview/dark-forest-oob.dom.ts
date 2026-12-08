// Ownership: Room 0x22 "Where to Run" SVG step-through renderer integrated inside the
// Solver inspector panel — draws obstacle-avoiding OOB trigger walks, landing ghosts, and
// curved warp vectors at either Fit-Step or Full-Room scale. Pure browser-safe TS.

import type { Maze } from '../model/maze';
import { ROOM22_AREAS, ROOM22_OOB_CROP, initialOobState } from '../model/oob';
import type { StepTrigger } from '../model/oob';
import type { BoySpritePicture } from '../model/projection';
import { mapNodeLabel } from '../model/route-solver';
import type { RouteHop } from '../model/route-solver';

export interface OobMapPicture {
    uri: string;
    width: number;
    height: number;
    fullWidth: number;
    fullHeight: number;
}

export type MiniZoomMode = 'step' | 'room';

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

function anchorText(anchor?: 'waterfall' | 'doubles' | 'none'): string {
    if (anchor === 'waterfall') return 'Wings → Waterfall (0x21)';
    if (anchor === 'doubles') return 'Wings → Doubles W (0x1F)';
    return 'Wings cleared ($FFFF)';
}

export function describeRouteHop(hop: RouteHop, idx: number, total: number): string {
    const prefix = `Step ${idx + 1} of ${total}: `;
    if (hop.kind === 'wing') {
        return (
            `${prefix}Cast Wings of Serenity from ${mapNodeLabel(hop.from)} → warp to ${mapNodeLabel(hop.to)} ` +
            `(${hop.sec.toFixed(1)} s). ${anchorText(hop.wingsAnchorAfter)}.`
        );
    }
    if (hop.kind === 'enter') {
        const cross = hop.distPx && hop.distPx > 0
            ? `Walk ${Math.round(hop.distPx)} px across Doubles clearing (${(hop.walkSec ?? 0).toFixed(2)} s), then enter `
            : 'Enter room 0x22 at ';
        return `${prefix}${cross}${mapNodeLabel(hop.to)} (${hop.roomPortal ?? 'entrance'}). ${anchorText(hop.wingsAnchorAfter)}.`;
    }
    const step = hop.oobStep;
    if (!step) {
        return `${prefix}${mapNodeLabel(hop.from)} → ${mapNodeLabel(hop.to)} (${hop.sec.toFixed(2)} s).`;
    }
    const t = step.trigger;
    const o = step.outcome;
    const dStr = t.delta > 0 ? `+${t.delta}` : String(t.delta);
    const detour = o.walkPath.length > 2 ? ' (routing around trigger)' : '';
    const dest = o.next.exited
        ? `exits room 0x22 → ${mapNodeLabel(hop.to)}`
        : `cell #${o.next.cell}${o.keptTemplate ? ' (void · keeps Tpl ' + o.next.template + ')' : ''} → Area ${o.next.area} (${o.next.posX}, ${o.next.posY})`;
    return (
        `${prefix}Run ${Math.round(o.distPx)} px (${o.walkSec.toFixed(2)} s)${detour} ` +
        `to trigger #${t.index} (A${t.area} ${t.side} ${dStr}) → ${dest}. ${anchorText(hop.wingsAnchorAfter)}.`
    );
}

function stepViewBox(hop: RouteHop): { x: number; y: number; w: number; h: number } {
    const step = hop.oobStep;
    if (!step) return { x: 0, y: 0, w: OOB_W, h: OOB_H };

    const area = ROOM22_AREAS[step.from.area];
    let minX = area ? area.x1 * 16 : step.from.posX;
    let minY = area ? area.y1 * 16 : step.from.posY;
    let maxX = area ? (area.x2 + 1) * 16 : step.from.posX;
    let maxY = area ? (area.y2 + 1) * 16 : step.from.posY;

    const addRect = (x1: number, y1: number, x2: number, y2: number): void => {
        minX = Math.min(minX, x1);
        minY = Math.min(minY, y1);
        maxX = Math.max(maxX, x2);
        maxY = Math.max(maxY, y2);
    };

    const t = step.trigger;
    addRect(t.px1, t.py1, t.px2, t.py2);
    for (const [px, py] of step.outcome.walkPath) addRect(px - 12, py - 12, px + 12, py + 12);
    if (!step.outcome.next.exited && step.outcome.next.area === step.from.area) {
        addRect(step.outcome.next.posX - 18, step.outcome.next.posY - 18, step.outcome.next.posX + 18, step.outcome.next.posY + 18);
    }

    const PAD = 28;
    const x1 = Math.max(0, Math.floor(minX - PAD));
    const y1 = Math.max(0, Math.floor(minY - PAD));
    const x2 = Math.min(OOB_W, Math.ceil(maxX + PAD));
    const y2 = Math.min(OOB_H, Math.ceil(maxY + PAD));
    return { x: x1, y: y1, w: Math.max(200, x2 - x1), h: Math.max(160, y2 - y1) };
}

export function renderOobStepMiniSvg(opts: {
    maze: Maze;
    hop: RouteHop | null;
    nextHop?: RouteHop | null;
    oobMap: OobMapPicture | null;
    stepTriggers: readonly StepTrigger[];
    boySprite: BoySpritePicture | null;
    zoomMode: MiniZoomMode;
}): string {
    const { maze, hop, nextHop, oobMap, stepTriggers, boySprite, zoomMode } = opts;
    if (!hop) {
        return '<div class="dfo-note">Select an OOB step below to inspect where to run in room 0x22.</div>';
    }

    if (!hop.oobStep) {
        if (hop.kind === 'enter') {
            const entryState = initialOobState(maze, hop.roomPortal ?? 'entrance');
            const previewStep = nextHop?.oobStep;
            const areaRect = ROOM22_AREAS[entryState.area];
            const vb = zoomMode === 'room' || !areaRect
                ? { x: 0, y: 0, w: OOB_W, h: OOB_H }
                : {
                    x: Math.max(0, areaRect.x1 * 16 - 24),
                    y: Math.max(0, areaRect.y1 * 16 - 24),
                    w: Math.min(OOB_W, (areaRect.x2 - areaRect.x1 + 1) * 16 + 48),
                    h: Math.min(OOB_H, (areaRect.y2 - areaRect.y1 + 1) * 16 + 48),
                };
            const svg: string[] = [
                `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" xmlns="http://www.w3.org/2000/svg">`,
                '<defs><marker id="dfo-mini-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker></defs>',
            ];
            if (oobMap) svg.push(`<image href="${oobMap.uri}" x="0" y="0" width="${OOB_W}" height="${OOB_H}" preserveAspectRatio="none"/>`);
            for (const [aStr, r] of Object.entries(ROOM22_AREAS)) {
                const a = Number(aStr);
                const ax = r.x1 * 16;
                const ay = r.y1 * 16;
                svg.push(`<rect class="dfo-oob-area${a === entryState.area ? ' is-current' : ''}" x="${ax}" y="${ay}" width="${(r.x2 - r.x1 + 1) * 16}" height="${(r.y2 - r.y1 + 1) * 16}"/>`);
                svg.push(`<text class="dfo-oob-area-lbl" x="${ax + 8}" y="${ay + 18}">Area ${a}${a === entryState.area ? ' (enter)' : ''}</text>`);
            }
            for (const trig of stepTriggers) {
                const isNextTgt = previewStep && previewStep.trigger.index === trig.index;
                const dStr = trig.delta > 0 ? `+${trig.delta}` : String(trig.delta);
                svg.push(`<g class="dfo-oob-trig${isNextTgt ? ' is-opt' : ''}">`);
                svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${trig.px2 - trig.px1}" height="${trig.py2 - trig.py1}" rx="3"/>`);
                svg.push(`<text class="dfo-oob-trig-sub" x="${(trig.px1 + trig.px2) / 2}" y="${(trig.py1 + trig.py2) / 2 + 3}" text-anchor="middle">#${trig.index} ${dStr}</text>`);
                svg.push('</g>');
            }
            if (previewStep && previewStep.outcome.walkPath.length >= 2) {
                svg.push(`<polyline class="dfo-oob-path is-dim" points="${pathPointsAttr(previewStep.outcome.walkPath)}" marker-end="url(#dfo-mini-arrow)"/>`);
            }
            svg.push(`<circle class="dfo-oob-boy" cx="${entryState.posX}" cy="${entryState.posY}" r="7"/>`);
            svg.push(`<text class="dfo-oob-trig-lbl" x="${entryState.posX}" y="${entryState.posY - 14}" text-anchor="middle">Enter #${entryState.cell} · A${entryState.area}</text>`);
            svg.push('</svg>');
            return svg.join('');
        }
        return `<div class="dfo-note">Room transfer step (Wings warp to ${esc(mapNodeLabel(hop.to))}) — no room 0x22 trigger walk on this hop.</div>`;
    }

    const step = hop.oobStep;
    const state = step.from;
    const t = step.trigger;
    const o = step.outcome;
    const vb = zoomMode === 'room' ? { x: 0, y: 0, w: OOB_W, h: OOB_H } : stepViewBox(hop);

    const svg: string[] = [
        `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-mini-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker>' +
        '<marker id="dfo-mini-arrow-jump" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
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

    for (const trig of stepTriggers) {
        const isTarget = trig.index === t.index;
        const cls = isTarget ? 'dfo-oob-trig is-opt' : 'dfo-oob-trig';
        const w = trig.px2 - trig.px1;
        const h = trig.py2 - trig.py1;
        const cx = trig.px1 + w / 2;
        const cy = trig.py1 + h / 2;
        const dStr = trig.delta > 0 ? `+${trig.delta}` : String(trig.delta);
        svg.push(`<g class="${cls}">`);
        svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/>`);
        if (isTarget) {
            const dst = o.next.exited ? 'EXIT' : `#${o.next.cell}`;
            svg.push(`<text class="dfo-oob-trig-lbl" x="${cx}" y="${cy + 3}" text-anchor="middle">#${trig.index} ${dStr}→${esc(dst)}</text>`);
        } else {
            svg.push(`<text class="dfo-oob-trig-sub" x="${cx}" y="${cy + 3}" text-anchor="middle">#${trig.index} ${dStr}</text>`);
        }
        svg.push('</g>');
    }

    const pts: [number, number][] = o.walkPath.length >= 2
        ? o.walkPath
        : [[state.posX, state.posY], [o.touchX, o.touchY]];
    svg.push(`<polyline class="dfo-oob-path is-active" points="${pathPointsAttr(pts)}" marker-end="url(#dfo-mini-arrow)"/>`);

    const closeLand = !o.next.exited && Math.abs(o.next.posX - state.posX) < 96 && Math.abs(o.next.posY - state.posY) < 28;
    const landLabelY = closeLand && o.next.posY >= state.posY - 8 ? o.next.posY + 21 : o.next.posY - 13;
    const boyLabelY = closeLand && state.posY > o.next.posY ? state.posY + 21 : state.posY - 14;

    if (!o.next.exited) {
        svg.push(
            `<path class="dfo-oob-jump is-active" d="${jumpArcPath(o.touchX, o.touchY, o.next.posX, o.next.posY)}" marker-end="url(#dfo-mini-arrow-jump)"/>`,
        );
        svg.push(`<circle class="dfo-oob-land-ghost" cx="${o.next.posX}" cy="${o.next.posY}" r="9"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${o.next.posX}" y="${landLabelY}" text-anchor="middle">Land #${o.next.cell} · A${o.next.area}</text>`);
    }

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
    svg.push(`<text class="dfo-oob-trig-lbl" x="${state.posX}" y="${boyLabelY}" text-anchor="middle">Boy · #${state.cell}</text>`);
    svg.push('</svg>');
    return svg.join('');
}
