// Ownership: Room 0x22 OOB Solver SVG renderer integrated inside the Solver inspector panel —
// shows the 4/5 off-camera area darkness veil, obstacle-avoiding trigger walk arrow,
// destination room cards on Wings warps, and compact step summary. Pure browser-safe TS.

import { ROOM22_AREAS, ROOM22_OOB_CROP } from '../model/oob';
import type { StepTrigger } from '../model/oob';
import type { BoySpritePicture, RoomPictures } from '../model/projection';
import { mapNodeLabel } from '../model/route-solver';
import type { RouteHop, SolvedMazeRoute } from '../model/route-solver';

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

/** Room 0x22 solver steps exclude `enter` hops from neighboring rooms (Timberdrake/Waterfall/Doubles). */
export function oobStepHops(route: SolvedMazeRoute | null): RouteHop[] {
    return route && route.reachable ? route.hops.filter((h) => h.kind !== 'enter') : [];
}

/** Concise one-line route summary + trigger delta metadata for the active step. */
export function compactHopSummary(hop: RouteHop): { routeText: string; detailText: string } {
    if (hop.kind === 'wing') {
        return {
            routeText: `Wings → ${mapNodeLabel(hop.to)}`,
            detailText: 'Warp',
        };
    }
    const step = hop.oobStep;
    if (!step) {
        return {
            routeText: `${mapNodeLabel(hop.from)} → ${mapNodeLabel(hop.to)}`,
            detailText: `${Math.round(hop.distPx ?? 0)} px`,
        };
    }
    const t = step.trigger;
    const o = step.outcome;
    const dStr = t.delta > 0 ? `+${t.delta}` : String(t.delta);
    const destShort = o.next.exited
        ? mapNodeLabel(hop.to)
        : `#${o.next.cell}${o.keptTemplate ? '*' : ''}`;
    return {
        routeText: `#${step.from.cell} → ${destShort}`,
        detailText: `${t.side} (${dStr}) · ${Math.round(o.distPx)} px`,
    };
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
    for (const [px, py] of step.outcome.walkPath) addRect(px - 14, py - 14, px + 14, py + 14);

    const PAD = 32;
    const x1 = Math.max(0, Math.floor(minX - PAD));
    const y1 = Math.max(0, Math.floor(minY - PAD));
    const x2 = Math.min(OOB_W, Math.ceil(maxX + PAD));
    const y2 = Math.min(OOB_H, Math.ceil(maxY + PAD));
    return { x: x1, y: y1, w: Math.max(200, x2 - x1), h: Math.max(160, y2 - y1) };
}

export function renderOobStepMiniSvg(opts: {
    hop: RouteHop | null;
    oobMap: OobMapPicture | null;
    roomPictures: RoomPictures | null;
    stepTriggers: readonly StepTrigger[];
    boySprite: BoySpritePicture | null;
    zoomMode: MiniZoomMode;
}): string {
    const { hop, oobMap, roomPictures, stepTriggers, boySprite, zoomMode } = opts;
    if (!hop) {
        return '<div class="dfo-note">No Room 0x22 OOB steps for these endpoints.</div>';
    }

    if (hop.kind === 'wing' || !hop.oobStep) {
        const roomId = hop.to.kind === 'room' ? hop.to.room : null;
        const slot = roomId === 'doubles' && hop.roomPortal === 'bridge' ? 'bridge' : roomId;
        const uri = slot && roomPictures ? roomPictures[slot] : '';
        return (
            '<div class="dfo-room-transfer">' +
            (uri ? `<img class="dfo-room-transfer-img" src="${uri}" alt="${esc(mapNodeLabel(hop.to))}">` : '') +
            '<div class="dfo-room-transfer-txt">' +
            `<div class="dfo-room-transfer-title">${esc(mapNodeLabel(hop.to))}</div>` +
            `<div class="dfo-dim">${hop.kind === 'wing' ? 'Wings warp outside room 0x22' : 'Room transfer'}</div>` +
            '</div></div>'
        );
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
        '</defs>',
    ];

    if (oobMap) {
        svg.push(`<image href="${oobMap.uri}" x="0" y="0" width="${OOB_W}" height="${OOB_H}" preserveAspectRatio="none"/>`);
    }

    // Camera restriction veil: in-game, 4 of the 5 areas sit outside MAP_X/Y camera bounds and stay dark.
    const camArea = ROOM22_AREAS[state.area];
    if (camArea) {
        const cx = camArea.x1 * 16;
        const cy = camArea.y1 * 16;
        const cw = (camArea.x2 - camArea.x1 + 1) * 16;
        const ch = (camArea.y2 - camArea.y1 + 1) * 16;
        svg.push(
            `<path class="dfo-oob-cam-veil" fill-rule="evenodd" d="M0,0 H${OOB_W} V${OOB_H} H0 Z M${cx},${cy} H${cx + cw} V${cy + ch} H${cx} Z"/>`,
        );
    }

    for (const [aStr, r] of Object.entries(ROOM22_AREAS)) {
        const a = Number(aStr);
        const ax = r.x1 * 16;
        const ay = r.y1 * 16;
        const aw = (r.x2 - r.x1 + 1) * 16;
        const ah = (r.y2 - r.y1 + 1) * 16;
        const isCam = a === state.area;
        svg.push(`<rect class="dfo-oob-area${isCam ? ' is-current' : ''}" x="${ax}" y="${ay}" width="${aw}" height="${ah}"/>`);
        svg.push(`<text class="dfo-oob-area-lbl${isCam ? ' is-current' : ''}" x="${ax + 8}" y="${ay + 18}">Area ${a}${isCam ? ' · Camera' : ''}</text>`);
    }

    for (const trig of stepTriggers) {
        const isTarget = trig.index === t.index;
        const w = trig.px2 - trig.px1;
        const h = trig.py2 - trig.py1;
        const dStr = trig.delta > 0 ? `+${trig.delta}` : String(trig.delta);
        if (!isTarget) {
            svg.push(`<g class="dfo-oob-trig is-bg"><title>Trigger #${trig.index} (Area ${trig.area} ${trig.side} ${dStr})</title>`);
            svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/></g>`);
            continue;
        }
        const cx = trig.px1 + w / 2;
        const cy = trig.py1 + h / 2;
        const dst = o.next.exited ? mapNodeLabel(hop.to).replace(/\s*\(.*\)$/, '') : `#${o.next.cell}`;
        svg.push('<g class="dfo-oob-trig is-opt">');
        svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${cx}" y="${cy + 3}" text-anchor="middle">${esc(`${t.side} ${dStr} → ${dst}`)}</text>`);
        svg.push('</g>');
    }

    const pts: [number, number][] = o.walkPath.length >= 2
        ? o.walkPath
        : [[state.posX, state.posY], [o.touchX, o.touchY]];
    svg.push(`<polyline class="dfo-oob-path is-active" points="${pathPointsAttr(pts)}" marker-end="url(#dfo-mini-arrow)"/>`);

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
    const boyLblY = state.posY - 14 < vb.y + 12 ? state.posY + 21 : state.posY - 14;
    svg.push(`<text class="dfo-oob-trig-lbl" x="${state.posX}" y="${boyLblY}" text-anchor="middle">Boy · #${state.cell}</text>`);
    svg.push('</svg>');
    return svg.join('');
}
