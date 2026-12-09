// Ownership: Room inspector & in-game Room 0x22 / adjacent-room renderer — shows the
// currently selected room (including Waterfall 0x21, Doubles 0x1F, Timberdrake 0x20) exactly
// as rendered in game (starting position, 256×224 camera, 4/5 off-camera veil, sniff spot,
// sign, NPC, owl, entrances) plus equal-thickness collision-following Foot (inside bounds) and
// OOB (through walls) walk arrows and fixed-size route step-through. Pure browser-safe TS.

import { templateOf } from '../model/maze';
import type { Maze } from '../model/maze';
import {
    NPC_CELL_POS,
    ROOM22_AREAS,
    ROOM22_OOB_CROP,
    SIGN_AREA_POS,
    SIGN_CELLS,
    SNIFF_AREA_POS,
    SNIFF_CELLS,
    initialOobStateAtCell,
    isValidDoorTrigger,
} from '../model/oob';
import type { OobState, StepTrigger } from '../model/oob';
import type { BoySpritePicture, RoomPictures } from '../model/projection';
import { mapNodeEquals, mapNodeLabel } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute, SpecialRoomId } from '../model/route-solver';
import { findCollisionWalkPath, findCollisionWalkPathToPoint } from '../model/trigger-nav';
import type { TemplateCollisionGrid } from '../model/trigger-nav';
import type { MapMazeView, MapPicture, RouteDisplayMode } from './dark-forest-map.dom';

export interface OobMapPicture {
    uri: string;
    width: number;
    height: number;
    fullWidth: number;
    fullHeight: number;
}

export interface FullRoomPicture {
    uri: string;
    width: number;
    height: number;
}

export type MiniZoomMode = 'step' | 'room';
export type StepTrack = 'foot' | 'oob';

export interface RouteStepEntry {
    index: number;
    node: MapNode;
    inHop: RouteHop | null;
    outHop: RouteHop | null;
}

export const OOB_W = (ROOM22_OOB_CROP.x2 - ROOM22_OOB_CROP.x1 + 1) * 16; // 928
export const OOB_H = (ROOM22_OOB_CROP.y2 - ROOM22_OOB_CROP.y1 + 1) * 16; // 736

const CAM_W = 256;
const CAM_H = 224;

const esc = (s: unknown): string =>
    String(s == null ? '' : s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c],
    );

export function pathPointsAttr(pts: [number, number][]): string {
    return pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(' ');
}

/** Room 0x22 solver steps excluding `enter` hops from neighboring rooms (kept for compatibility). */
export function oobStepHops(route: SolvedMazeRoute | null): RouteHop[] {
    return route && route.reachable ? route.hops.filter((h) => h.kind !== 'enter') : [];
}

/** Ordered room-by-room stepper entries starting at Waterfall/Timberdrake and ending at the goal room. */
export function routeSteps(route: SolvedMazeRoute | null): RouteStepEntry[] {
    if (!route || !route.reachable || route.nodes.length === 0) return [];
    return route.nodes.map((node, index) => ({
        index,
        node,
        inHop: index > 0 ? route.hops[index - 1] ?? null : null,
        outHop: index < route.hops.length ? route.hops[index] ?? null : null,
    }));
}

/** Concise one-line route summary + trigger delta metadata. */
export function compactHopSummary(hop: RouteHop): { routeText: string; detailText: string } {
    if (hop.kind === 'wing') {
        return { routeText: `Wings → ${mapNodeLabel(hop.to)}`, detailText: 'Warp' };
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
    const destShort = o.next.exited ? mapNodeLabel(hop.to) : `#${o.next.cell}`;
    return {
        routeText: `#${step.from.cell} → ${destShort}`,
        detailText: `${t.side} (${dStr}) · ${Math.round(o.distPx)} px`,
    };
}

function stepViewBox(
    area: number,
    hops: (RouteHop | null)[],
    npcPos?: { x: number; y: number } | null,
): { x: number; y: number; w: number; h: number } {
    const r = ROOM22_AREAS[area];
    let minX = r ? r.x1 * 16 : 0;
    let minY = r ? r.y1 * 16 : 0;
    let maxX = r ? (r.x2 + 1) * 16 : OOB_W;
    let maxY = r ? (r.y2 + 1) * 16 : OOB_H;

    const addRect = (x1: number, y1: number, x2: number, y2: number): void => {
        minX = Math.min(minX, x1);
        minY = Math.min(minY, y1);
        maxX = Math.max(maxX, x2);
        maxY = Math.max(maxY, y2);
    };

    if (npcPos) addRect(npcPos.x - 24, npcPos.y - 24, npcPos.x + 24, npcPos.y + 24);
    for (const hop of hops) {
        if (hop?.npcVisit) {
            for (const [px, py] of hop.npcVisit.toNpcPath) addRect(px - 14, py - 14, px + 14, py + 14);
        }
        const step = hop?.oobStep;
        if (!step) continue;
        const t = step.trigger;
        addRect(t.px1, t.py1, t.px2, t.py2);
        for (const [px, py] of step.outcome.walkPath) addRect(px - 14, py - 14, px + 14, py + 14);
    }

    const PAD = 32;
    const x1 = Math.max(0, Math.floor(minX - PAD));
    const y1 = Math.max(0, Math.floor(minY - PAD));
    const x2 = Math.min(OOB_W, Math.ceil(maxX + PAD));
    const y2 = Math.min(OOB_H, Math.ceil(maxY + PAD));
    return { x: x1, y: y1, w: Math.max(240, x2 - x1), h: Math.max(180, y2 - y1) };
}

function exitNameForCell(maze: Maze, nextCell: number): string {
    const ex = maze.exits.find((e) => e.to === nextCell);
    if (!ex) return `#${nextCell}`;
    if (ex.label === 'entrance') return 'Waterfall';
    if (ex.label === 'doubles') return 'Doubles W';
    if (ex.label === 'bridge') return 'Doubles E';
    if (ex.label === 'boss') return 'Timberdrake';
    return ex.label;
}

function renderBoySvg(
    x: number,
    y: number,
    boySprite: BoySpritePicture | null,
    scale: number,
    dotR: number,
): string {
    const out: string[] = [];
    if (boySprite && boySprite.w > 0 && boySprite.h > 0) {
        const w = boySprite.w * scale;
        const h = boySprite.h * scale;
        const bx = x - boySprite.ox * scale;
        const by = y - boySprite.oy * scale;
        out.push(`<circle class="dfo-oob-boy" cx="${x}" cy="${y}" r="${dotR}"/>`);
        out.push(
            `<image class="dfo-boy-img" href="${boySprite.uri}" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" ` +
            `width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="none"/>`,
        );
    } else {
        out.push(`<circle class="dfo-oob-boy" cx="${x}" cy="${y}" r="${dotR + 1}"/>`);
    }
    return out.join('');
}

function renderSpecialRoomSvg(opts: {
    room: SpecialRoomId;
    inHop: RouteHop | null;
    outHop: RouteHop | null;
    maze: Maze;
    roomPictures: RoomPictures | null;
    fullRooms: Record<SpecialRoomId, FullRoomPicture> | null;
    boySprite: BoySpritePicture | null;
    activeTrack: StepTrack;
    routeDisplay: RouteDisplayMode;
}): string {
    const { room, inHop, outHop, maze, roomPictures, fullRooms, boySprite, activeTrack, routeDisplay } = opts;
    const full = fullRooms ? fullRooms[room] : null;
    const fallbackW = room === 'doubles' ? 400 : room === 'timberdrake' ? 192 : 136;
    const fallbackH = room === 'doubles' ? 200 : room === 'timberdrake' ? 176 : 152;
    const w = full?.width || fallbackW;
    const h = full?.height || fallbackH;
    const thumbSlot = room === 'doubles' && (outHop?.roomPortal === 'bridge' || inHop?.roomPortal === 'bridge') ? 'bridge' : room;
    const imgUri = full?.uri || (roomPictures ? roomPictures[thumbSlot] : '');

    const enterEx = maze.exits.find((e) => e.label === 'entrance');
    const dblEx = maze.exits.find((e) => e.label === 'doubles');
    const brgEx = maze.exits.find((e) => e.label === 'bridge');
    const bossEx = maze.exits.find((e) => e.label === 'boss');

    const sw = Math.max(2.2, Number((w * 0.015).toFixed(2)));
    const cw = Number((sw * 1.65).toFixed(2));
    const showLine = routeDisplay !== 'off';
    const isFoot = activeTrack === 'foot' || routeDisplay === 'foot';
    const lineCls = isFoot ? 'dfo-room-foot-path is-primary' : 'dfo-oob-path is-active';
    const arrowUrl = isFoot ? 'url(#dfo-sp-foot-arrow)' : 'url(#dfo-sp-oob-arrow)';

    const svg: string[] = [
        `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-sp-oob-arrow" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">' +
        '<path d="M0,1.2 L9,5 L0,8.8 z" fill="var(--ui-warn)"/></marker>' +
        '<marker id="dfo-sp-foot-arrow" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">' +
        '<path d="M0,1.2 L9,5 L0,8.8 z" fill="var(--ui-err)"/></marker>' +
        '</defs>',
    ];

    if (imgUri) {
        svg.push(`<image href="${imgUri}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`);
    } else {
        svg.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="var(--ui-bg-raised)"/>`);
    }

    const drawArrow = (pts: [number, number][]): void => {
        if (!showLine || pts.length < 2) return;
        const pAttr = pathPointsAttr(pts);
        svg.push(`<polyline class="dfo-path-casing" points="${pAttr}" stroke-width="${cw}"/>`);
        svg.push(`<polyline class="${lineCls}" points="${pAttr}" stroke-width="${sw}" marker-end="${arrowUrl}"/>`);
    };

    const boyScale = Math.max(0.45, w / 420);
    const dotR = Math.max(3, Math.round(w * 0.015));

    if (room === 'waterfall') {
        const tx = Math.round(w * 0.14);
        const ty = h - 16;
        const tw = Math.round(w * 0.56);
        svg.push('<g class="dfo-oob-trig is-door">');
        svg.push(`<rect class="dfo-oob-trig-box" x="${tx}" y="${ty}" width="${tw}" height="13" rx="2"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${tx + tw / 2}" y="${ty + 9}" text-anchor="middle">Forest #${enterEx?.cell ?? 4}</text></g>`);

        const bx = Math.round(w * 0.41);
        const by = Math.round(h * 0.48);
        if (outHop && outHop.kind === 'enter') {
            svg.push(renderBoySvg(bx, by, boySprite, boyScale, dotR));
            drawArrow([[bx, by], [tx + tw / 2, ty + 2]]);
        } else if (inHop) {
            const startY = inHop.kind === 'wing' ? by : h - 18;
            const startX = inHop.kind === 'wing' ? bx : tx + tw / 2;
            svg.push(renderBoySvg(startX, startY, boySprite, boyScale, dotR));
            if (inHop.kind !== 'wing') drawArrow([[startX, startY], [bx, by]]);
        }
    } else if (room === 'doubles') {
        const wy = Math.round(h * 0.52);
        const wh = Math.round(h * 0.30);
        const ey = Math.round(h * 0.40);
        const eh = Math.round(h * 0.42);
        svg.push('<g class="dfo-oob-trig is-door">');
        svg.push(`<rect class="dfo-oob-trig-box" x="2" y="${wy}" width="20" height="${wh}" rx="2"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="26" y="${wy + wh / 2 + 3}" text-anchor="start">← #${dblEx?.cell ?? 118}</text></g>`);
        svg.push('<g class="dfo-oob-trig is-door">');
        svg.push(`<rect class="dfo-oob-trig-box" x="${w - 22}" y="${ey}" width="20" height="${eh}" rx="2"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${w - 26}" y="${ey + eh / 2 + 3}" text-anchor="end">#${brgEx?.cell ?? 170} →</text></g>`);

        const enterWest = !inHop || inHop.roomPortal !== 'bridge';
        const exitEast = outHop ? outHop.roomPortal === 'bridge' : enterWest;
        const sx = inHop?.kind === 'wing' ? Math.round(w * 0.16) : (enterWest ? 26 : w - 26);
        const sy = enterWest ? Math.round(wy + wh * 0.5) : Math.round(ey + eh * 0.5);
        const gx = exitEast ? w - 22 : 22;
        const gy = exitEast ? Math.round(ey + eh * 0.5) : Math.round(wy + wh * 0.5);
        svg.push(renderBoySvg(sx, sy, boySprite, boyScale, dotR));
        if (outHop) drawArrow([[sx, sy], [Math.round(w * 0.5), Math.round((sy + gy) * 0.5)], [gx, gy]]);
    } else {
        const tx = Math.round(w * 0.34);
        const tw = Math.round(w * 0.36);
        const ty = h - 16;
        svg.push('<g class="dfo-oob-trig is-door">');
        svg.push(`<rect class="dfo-oob-trig-box" x="${tx}" y="${ty}" width="${tw}" height="13" rx="2"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${tx + tw / 2}" y="${ty + 9}" text-anchor="middle">Forest #${bossEx?.cell ?? 156}</text></g>`);

        const cx = Math.round(w * 0.50);
        const cy = Math.round(h * 0.48);
        if (outHop && outHop.kind === 'enter') {
            svg.push(renderBoySvg(cx, cy, boySprite, boyScale, dotR));
            drawArrow([[cx, cy], [tx + tw / 2, ty + 2]]);
        } else if (inHop) {
            const sx = tx + tw / 2;
            const sy = ty - 2;
            svg.push(renderBoySvg(sx, sy, boySprite, boyScale, dotR));
            drawArrow([[sx, sy], [cx, cy]]);
        }
    }

    svg.push('</svg>');
    return svg.join('');
}

export function renderInGameRoomSvg(opts: {
    maze: Maze;
    mazeView: MapMazeView;
    isVanilla: boolean;
    state: OobState;
    isVoid: boolean;
    pictures: Map<number, MapPicture>;
    areaVariants: Record<string, string> | null;
    templateCollisions: Record<number, TemplateCollisionGrid> | null;
    oobMap: OobMapPicture | null;
    stepTriggers: readonly StepTrigger[];
    boySprite: BoySpritePicture | null;
    zoomMode: MiniZoomMode;
    routeDisplay: RouteDisplayMode;
    activeTrack: StepTrack;
    footHop: RouteHop | null;
    oobHop: RouteHop | null;
}): string {
    const {
        maze,
        mazeView,
        isVanilla,
        state,
        isVoid,
        pictures,
        areaVariants,
        templateCollisions,
        oobMap,
        stepTriggers,
        boySprite,
        zoomMode,
        routeDisplay,
        activeTrack,
        footHop,
        oobHop,
    } = opts;

    const area = templateOf(state.template)?.area ?? state.area;
    const areaRect = ROOM22_AREAS[area];
    const kept = new Set(mazeView.extrasKept);
    const hasSign = !isVoid && SIGN_CELLS.has(state.cell) && (isVanilla || kept.has(state.cell));
    const sniffLoot = !isVoid && (isVanilla || kept.has(state.cell)) ? SNIFF_CELLS[state.cell] : undefined;
    const npcInfo = !isVoid && (isVanilla || kept.has(state.cell)) ? NPC_CELL_POS[state.cell] : undefined;
    const npcInArea = Boolean(
        npcInfo && areaRect &&
        npcInfo.x >= areaRect.x1 * 16 && npcInfo.x <= (areaRect.x2 + 1) * 16 &&
        npcInfo.y >= areaRect.y1 * 16 && npcInfo.y <= (areaRect.y2 + 1) * 16,
    );
    const owlSpot = !isVoid ? mazeView.owlSpots?.find(([c]) => c === state.cell) : undefined;
    const hasOwl = !isVoid && (owlSpot !== undefined || mazeView.owls.includes(state.cell));

    const showFoot = (routeDisplay === 'foot' || routeDisplay === 'both') && Boolean(footHop?.oobStep || footHop?.npcVisit);
    const showOob = (routeDisplay === 'oob' || routeDisplay === 'both') && Boolean(oobHop?.oobStep || oobHop?.npcVisit);
    const activeNpcVisit = (activeTrack === 'foot' ? footHop?.npcVisit : oobHop?.npcVisit) ?? footHop?.npcVisit ?? oobHop?.npcVisit ?? null;
    const boyStartX = activeNpcVisit ? activeNpcVisit.entryX : state.posX;
    const boyStartY = activeNpcVisit ? activeNpcVisit.entryY : state.posY;
    const vb = zoomMode === 'room'
        ? { x: 0, y: 0, w: OOB_W, h: OOB_H }
        : stepViewBox(area, [showFoot ? footHop : null, showOob ? oobHop : null], npcInfo);

    const sw = Math.max(3.6, Number((vb.w * 0.015).toFixed(2)));
    const cw = Number((sw * 1.65).toFixed(2));

    const svg: string[] = [
        `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-mini-arrow" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">' +
        '<path d="M0,1.2 L9,5 L0,8.8 z" fill="var(--ui-warn)"/></marker>' +
        '<marker id="dfo-room-foot-arrow" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">' +
        '<path d="M0,1.2 L9,5 L0,8.8 z" fill="var(--ui-err)"/></marker>' +
        '</defs>',
    ];

    if (oobMap) {
        svg.push(`<image href="${oobMap.uri}" x="0" y="0" width="${OOB_W}" height="${OOB_H}" preserveAspectRatio="none"/>`);
    }

    if (areaRect) {
        const ax = areaRect.x1 * 16;
        const ay = areaRect.y1 * 16;
        const aw = (areaRect.x2 - areaRect.x1 + 1) * 16;
        const ah = (areaRect.y2 - areaRect.y1 + 1) * 16;
        const extraUri = (hasSign && areaVariants?.[`${state.template}:sign`])
            || (sniffLoot && areaVariants?.[`${state.template}:sniff`])
            || pictures.get(state.template)?.roomUri
            || '';
        if (extraUri) {
            svg.push(`<image href="${extraUri}" x="${ax}" y="${ay}" width="${aw}" height="${ah}" preserveAspectRatio="none"/>`);
        }

        // Camera restriction veil: 4 of the 5 areas sit outside MAP_X/Y bounds and stay dark in game.
        svg.push(
            `<path class="dfo-oob-cam-veil" fill-rule="evenodd" d="M0,0 H${OOB_W} V${OOB_H} H0 Z M${ax},${ay} H${ax + aw} V${ay + ah} H${ax} Z"/>`,
        );
    }

    for (const [aStr, r] of Object.entries(ROOM22_AREAS)) {
        const a = Number(aStr);
        const ax = r.x1 * 16;
        const ay = r.y1 * 16;
        const aw = (r.x2 - r.x1 + 1) * 16;
        const ah = (r.y2 - r.y1 + 1) * 16;
        const isCam = a === area;
        if (!isCam && zoomMode !== 'room') continue;
        svg.push(`<rect class="dfo-oob-area${isCam ? ' is-current' : ''}" x="${ax}" y="${ay}" width="${aw}" height="${ah}"/>`);
        svg.push(`<text class="dfo-oob-area-lbl${isCam ? ' is-current' : ''}" x="${ax + 8}" y="${ay + 18}">Area ${a}${isCam ? ' · Camera bounds' : ''}</text>`);
    }

    if (areaRect) {
        const ax = areaRect.x1 * 16;
        const ay = areaRect.y1 * 16;
        const aw = (areaRect.x2 - areaRect.x1 + 1) * 16;
        const ah = (areaRect.y2 - areaRect.y1 + 1) * 16;
        const focusX = npcInArea && npcInfo ? npcInfo.x : boyStartX;
        const focusY = npcInArea && npcInfo ? npcInfo.y : boyStartY;
        const camX = Math.max(ax, Math.min(ax + aw - CAM_W, Math.round(focusX - CAM_W / 2)));
        const camY = Math.max(ay, Math.min(ay + ah - CAM_H, Math.round(focusY - CAM_H / 2)));
        svg.push(`<rect class="dfo-cam-screen" x="${camX}" y="${camY}" width="${CAM_W}" height="${CAM_H}" rx="2"/>`);
        svg.push(`<text class="dfo-cam-lbl" x="${camX + CAM_W - 6}" y="${camY + 13}" text-anchor="end">Camera 256×224</text>`);
    }

    const oobTargetTrigIdx = showOob ? oobHop?.oobStep?.trigger.index : undefined;
    const footTargetTrigIdx = showFoot ? footHop?.oobStep?.trigger.index : undefined;

    for (const trig of stepTriggers) {
        const w = trig.px2 - trig.px1;
        const h = trig.py2 - trig.py1;
        const dStr = trig.delta > 0 ? `+${trig.delta}` : String(trig.delta);
        const validDoor = isValidDoorTrigger(state.template, area, trig);
        const isOobTarget = trig.index === oobTargetTrigIdx;
        const isFootTarget = trig.index === footTargetTrigIdx;
        const nearNpc = Boolean(npcInfo && trig.area === area);

        if (!validDoor && !isOobTarget) {
            if (zoomMode !== 'room' && !showOob && !nearNpc) continue;
            svg.push(`<g class="dfo-oob-trig is-bg"><title>Trigger #${trig.index} (Area ${trig.area} ${trig.side} ${dStr})</title>`);
            svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/></g>`);
            continue;
        }

        const cx = Math.max(vb.x + 34, Math.min(vb.x + vb.w - 34, trig.px1 + w / 2));
        const cy = trig.py1 + h / 2;
        const dst = exitNameForCell(maze, state.cell + trig.delta);
        const cls = isOobTarget ? 'is-opt' : 'is-door';
        const label = isOobTarget || isFootTarget ? `${trig.side} ${dStr} → ${dst}` : `${trig.side} → ${dst}`;
        svg.push(`<g class="dfo-oob-trig ${cls}">`);
        svg.push(`<title>${validDoor ? 'Open exit' : 'OOB target trigger'} #${trig.index}: ${trig.side} (${dStr}) → ${dst}</title>`);
        svg.push(`<rect class="dfo-oob-trig-box" x="${trig.px1}" y="${trig.py1}" width="${w}" height="${h}" rx="3"/>`);
        svg.push(`<text class="dfo-oob-trig-lbl" x="${cx}" y="${cy + 3}" text-anchor="middle">${esc(label)}</text>`);
        svg.push('</g>');
    }

    const featPin = (fx: number, fy: number, kind: 'sniff' | 'sign' | 'npc' | 'owl', label: string): void => {
        svg.push(`<g class="dfo-feat-marker is-${kind}">`);
        svg.push(`<circle class="dfo-feat-dot" cx="${fx}" cy="${fy}" r="5.5"/>`);
        const ly = fy - 10 < vb.y + 12 ? fy + 16 : fy - 10;
        svg.push(`<text class="dfo-feat-lbl" x="${fx}" y="${ly}" text-anchor="middle">${esc(label)}</text>`);
        svg.push('</g>');
    };
    if (sniffLoot && SNIFF_AREA_POS[area]) {
        const sp = SNIFF_AREA_POS[area];
        featPin(sp.x, sp.y, 'sniff', `Sniff: ${sniffLoot}`);
    }
    if (hasSign && SIGN_AREA_POS[area]) {
        const sg = SIGN_AREA_POS[area];
        featPin(sg.x, sg.y, 'sign', 'Sign');
    }
    if (npcInfo) {
        featPin(npcInfo.x, npcInfo.y, 'npc', npcInfo.name);
    }
    if (owlSpot && areaRect) {
        const [, ox, oy] = owlSpot;
        if (ox >= areaRect.x1 * 16 && ox <= (areaRect.x2 + 1) * 16 && oy >= areaRect.y1 * 16 && oy <= (areaRect.y2 + 1) * 16) {
            featPin(ox, oy, 'owl', 'Owl');
        }
    } else if (hasOwl && areaRect) {
        featPin(areaRect.x1 * 16 + 48, areaRect.y1 * 16 + 52, 'owl', 'Owl');
    }

    // Thick equal-width route walk arrows (Foot follows actual tile collision; OOB follows shortest trigger path).
    const renderWalkArrow = (pts: [number, number][], cls: string, markerId: string): void => {
        if (pts.length < 2) return;
        const attr = pathPointsAttr(pts);
        svg.push(`<polyline class="dfo-path-casing" points="${attr}" stroke-width="${cw}"/>`);
        svg.push(`<polyline class="${cls}" points="${attr}" stroke-width="${sw}" marker-end="url(#${markerId})"/>`);
    };

    const drawHopLegs = (hop: RouteHop | null, isFootLayer: boolean, cls: string, markerId: string): void => {
        if (!hop || (!hop.oobStep && !hop.npcVisit)) return;
        const v = hop.npcVisit;
        const grid = templateCollisions?.[state.template];
        if (v) {
            const npcPts = isFootLayer && grid
                ? findCollisionWalkPathToPoint(grid, v.entryX, v.entryY, v.x, v.y, stepTriggers)
                : null;
            renderWalkArrow(npcPts && npcPts.length >= 2 ? npcPts : v.toNpcPath, cls, markerId);
        }
        if (hop.oobStep) {
            const step = hop.oobStep;
            const startX = v ? v.x : step.from.posX;
            const startY = v ? v.y : step.from.posY;
            const walkPts = isFootLayer && grid
                ? findCollisionWalkPath(grid, startX, startY, step.trigger, stepTriggers)
                : null;
            const pts: [number, number][] = walkPts && walkPts.length >= 2
                ? walkPts
                : step.outcome.walkPath.length >= 2
                    ? step.outcome.walkPath
                    : [[startX, startY], [step.outcome.touchX, step.outcome.touchY]];
            renderWalkArrow(pts, cls, markerId);
        }
    };

    const drawFootLayer = (): void => {
        if (!showFoot) return;
        const cls = activeTrack === 'foot' || !showOob ? 'dfo-room-foot-path is-primary' : 'dfo-room-foot-path is-secondary';
        drawHopLegs(footHop, true, cls, 'dfo-room-foot-arrow');
    };

    const drawOobLayer = (): void => {
        if (!showOob) return;
        const wallCls = oobHop?.oobStep && !oobHop.oobStep.outcome.validDoor ? ' is-wall-oob' : '';
        const actCls = activeTrack === 'oob' || !showFoot ? ' is-active' : ' is-secondary';
        drawHopLegs(oobHop, false, `dfo-oob-path${wallCls}${actCls}`, 'dfo-mini-arrow');
    };

    if (activeTrack === 'foot') {
        drawOobLayer();
        drawFootLayer();
    } else {
        drawFootLayer();
        drawOobLayer();
    }

    if (Math.hypot(boyStartX - state.originX, boyStartY - state.originY) > 4) {
        svg.push(`<line class="dfo-walkin-line" x1="${state.originX}" y1="${state.originY}" x2="${boyStartX}" y2="${boyStartY}"/>`);
        svg.push(`<circle class="dfo-walkin-dot" cx="${state.originX}" cy="${state.originY}" r="3"><title>Landing origin before walk-in</title></circle>`);
    }

    svg.push(renderBoySvg(boyStartX, boyStartY, boySprite, 1.15, 6));
    const boyLblY = boyStartY - 14 < vb.y + 12 ? boyStartY + 21 : boyStartY - 14;
    svg.push(`<text class="dfo-oob-trig-lbl" x="${boyStartX}" y="${boyLblY}" text-anchor="middle">Start · #${state.cell}</text>`);
    svg.push('</svg>');
    return svg.join('');
}

export function renderRoomInspectorPanel(opts: {
    maze: Maze;
    mazeView: MapMazeView;
    isVanilla: boolean;
    selectedNode: MapNode;
    selectedVoidTemplate: number | null;
    routeDisplay: RouteDisplayMode;
    stepTrack: StepTrack;
    stepIndex: number;
    miniZoom: MiniZoomMode;
    footRoute: SolvedMazeRoute;
    oobRoute: SolvedMazeRoute | null;
    pictures: Map<number, MapPicture>;
    areaVariants: Record<string, string> | null;
    templateCollisions: Record<number, TemplateCollisionGrid> | null;
    oobMap: OobMapPicture | null;
    roomPictures: RoomPictures | null;
    fullRooms: Record<SpecialRoomId, FullRoomPicture> | null;
    stepTriggers: readonly StepTrigger[];
    boySprite: BoySpritePicture | null;
}): string {
    const {
        maze,
        mazeView,
        isVanilla,
        selectedNode,
        selectedVoidTemplate,
        routeDisplay,
        stepTrack,
        stepIndex,
        miniZoom,
        footRoute,
        oobRoute,
        pictures,
        areaVariants,
        templateCollisions,
        oobMap,
        roomPictures,
        fullRooms,
        stepTriggers,
        boySprite,
    } = opts;

    const showFoot = routeDisplay === 'foot' || routeDisplay === 'both';
    const showOob = routeDisplay === 'oob' || routeDisplay === 'both';
    const footSteps = showFoot ? routeSteps(footRoute) : [];
    const oobSteps = showOob ? routeSteps(oobRoute) : [];
    const effectiveTrack: StepTrack = routeDisplay === 'foot'
        ? 'foot'
        : routeDisplay === 'oob'
            ? 'oob'
            : stepTrack;
    const activeSteps = effectiveTrack === 'foot' ? footSteps : oobSteps;
    const clampedIdx = activeSteps.length ? Math.max(0, Math.min(activeSteps.length - 1, stepIndex)) : -1;
    const activeEntry = clampedIdx >= 0 ? activeSteps[clampedIdx] : null;

    const matchStepForNode = (steps: RouteStepEntry[], node: MapNode): RouteStepEntry | null => {
        if (activeEntry && mapNodeEquals(activeEntry.node, node) && steps === activeSteps) {
            return activeEntry;
        }
        return steps.find((s) => mapNodeEquals(s.node, node)) ?? null;
    };

    let headerTitle = '';
    let headerSub = '';
    const badges: { cls: string; text: string }[] = [];
    let previewHtml = '';
    let onActiveRoute = false;

    if (selectedNode.kind === 'room') {
        const footMatch = matchStepForNode(footSteps, selectedNode);
        const oobMatch = matchStepForNode(oobSteps, selectedNode);
        const activeMatch = effectiveTrack === 'foot' ? footMatch : oobMatch;
        onActiveRoute = activeMatch !== null;
        const primaryMatch = activeMatch ?? oobMatch ?? footMatch;

        headerTitle = mapNodeLabel(selectedNode);
        if (selectedNode.room === 'doubles') {
            const dblEx = maze.exits.find((e) => e.label === 'doubles');
            const brgEx = maze.exits.find((e) => e.label === 'bridge');
            const tiles = dblEx && brgEx ? `Tiles #${dblEx.to} / #${brgEx.to}` : dblEx ? `Tile #${dblEx.to}` : 'Two portals';
            headerSub = `${tiles} · outside Room 0x22`;
        } else {
            const ex = maze.exits.find((e) => e.label === (selectedNode.room === 'waterfall' ? 'entrance' : 'boss'));
            headerSub = ex ? `Tile #${ex.to} · outside Room 0x22` : 'Clearing · outside Room 0x22';
        }
        if (footMatch) badges.push({ cls: 'dfo-badge-foot', text: 'On Foot' });
        if (oobMatch) badges.push({ cls: 'dfo-badge-oob', text: 'On OOB' });

        previewHtml = renderSpecialRoomSvg({
            room: selectedNode.room,
            inHop: primaryMatch?.inHop ?? null,
            outHop: primaryMatch?.outHop ?? null,
            maze,
            roomPictures,
            fullRooms,
            boySprite,
            activeTrack: effectiveTrack,
            routeDisplay,
        });
    } else {
        const cell = selectedNode.cell;
        const footMatch = matchStepForNode(footSteps, selectedNode);
        const oobMatch = matchStepForNode(oobSteps, selectedNode);
        const activeMatch = effectiveTrack === 'foot' ? footMatch : oobMatch;
        onActiveRoute = activeMatch !== null;

        const isVoid = !maze.cells.has(cell);
        const state: OobState = (activeMatch?.outHop?.oobStep?.from)
            ?? (activeMatch?.inHop?.oobStep?.outcome.next)
            ?? (oobMatch?.outHop?.oobStep?.from)
            ?? (footMatch?.outHop?.oobStep?.from)
            ?? (isVoid
                ? (() => {
                    const tpl = selectedVoidTemplate ?? 1;
                    const info = templateOf(tpl);
                    const area = info?.area ?? 1;
                    const r = ROOM22_AREAS[area] ?? ROOM22_AREAS[1];
                    const cx = Math.round(((r.x1 + r.x2 + 1) / 2) * 16);
                    const cy = Math.round(((r.y1 + r.y2 + 1) / 2) * 16);
                    return { cell, template: tpl, area, originX: cx, originY: cy, posX: cx, posY: cy };
                })()
                : initialOobStateAtCell(maze, cell));

        const info = templateOf(state.template);
        const kept = new Set(mazeView.extrasKept);
        const hasSign = !isVoid && SIGN_CELLS.has(cell) && (isVanilla || kept.has(cell));
        const sniffLoot = !isVoid && (isVanilla || kept.has(cell)) ? SNIFF_CELLS[cell] : undefined;
        const npc = !isVoid && (isVanilla || kept.has(cell)) ? NPC_CELL_POS[cell] : undefined;
        const hasOwl = !isVoid && mazeView.owls.includes(cell);
        const exitRec = maze.exits.find((e) => e.cell === cell);

        headerTitle = isVoid ? `Room #${cell} (OOB Void)` : `Room #${cell}`;
        headerSub = `Template ${state.template} · Area ${info?.area ?? state.area} · Open ${info?.sides ?? '–'}${isVoid ? ' · Void temp[5]' : ''}`;

        if (hasSign) badges.push({ cls: 'dfo-badge-sign', text: 'Sign' });
        if (sniffLoot) badges.push({ cls: 'dfo-badge-sniff', text: `Sniff · ${sniffLoot}` });
        if (npc) badges.push({ cls: 'dfo-badge-npc', text: npc.name });
        if (hasOwl) badges.push({ cls: 'dfo-badge-owl', text: 'Owl' });
        if (exitRec) badges.push({ cls: 'dfo-badge-exit', text: `Exit ${exitRec.side} → ${exitNameForCell(maze, exitRec.to)}` });
        if (footMatch) badges.push({ cls: 'dfo-badge-foot', text: 'On Foot' });
        if (oobMatch) badges.push({ cls: 'dfo-badge-oob', text: 'On OOB' });
        if (activeMatch?.outHop?.kind === 'wing') {
            badges.push({ cls: 'dfo-badge-wing', text: `Wings → ${mapNodeLabel(activeMatch.outHop.to)}` });
        }

        previewHtml = renderInGameRoomSvg({
            maze,
            mazeView,
            isVanilla,
            state,
            isVoid,
            pictures,
            areaVariants,
            templateCollisions,
            oobMap,
            stepTriggers,
            boySprite,
            zoomMode: miniZoom,
            routeDisplay,
            activeTrack: effectiveTrack,
            footHop: footMatch?.outHop ?? null,
            oobHop: oobMatch?.outHop ?? null,
        });
    }

    const badgesHtml = `<div class="dfo-room-badges">${badges.map((b) => `<span class="dfo-badge ${b.cls}">${esc(b.text)}</span>`).join('')}</div>`;

    const curStepNum = onActiveRoute && activeEntry ? activeEntry.index + 1 : clampedIdx + 1;
    const stepCardHtml = routeDisplay !== 'off' && activeSteps.length > 0
        ? (
            '<div class="dfo-stat-card">' +
            '<div class="dfo-solver-row">' +
            '<span class="dfo-stat-h">Route Step-Through</span>' +
            (routeDisplay === 'both'
                ? '<div class="dfo-seg" role="group" aria-label="Step route track">' +
                  `<button type="button" class="dfo-seg-btn${effectiveTrack === 'foot' ? ' is-sel' : ''}" data-dfo-step-track="foot">Foot</button>` +
                  `<button type="button" class="dfo-seg-btn${effectiveTrack === 'oob' ? ' is-sel' : ''}" data-dfo-step-track="oob">OOB</button>` +
                  '</div>'
                : '') +
            '</div>' +
            '<div class="dfo-step-nav">' +
            `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-step-prev"${clampedIdx <= 0 ? ' disabled' : ''}>◀ Prev</button>` +
            `<span class="dfo-step-counter">${onActiveRoute ? `Step ${curStepNum} / ${activeSteps.length}` : `Off route (${activeSteps.length} steps)`}</span>` +
            `<button type="button" class="dfo-btn dfo-btn-sm dfo-btn-primary" id="dfo-step-next"${onActiveRoute && clampedIdx >= activeSteps.length - 1 ? ' disabled' : ''}>${onActiveRoute ? 'Next ▶' : 'Resume ▶'}</button>` +
            `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-step-reset"${onActiveRoute && clampedIdx <= 0 ? ' disabled' : ''}>Reset</button>` +
            '</div>' +
            '</div>'
        )
        : '';

    const zoomBar = selectedNode.kind === 'cell'
        ? '<div class="dfo-seg" role="group" aria-label="Room 0x22 zoom">' +
          `<button type="button" class="dfo-seg-btn${miniZoom === 'step' ? ' is-sel' : ''}" data-dfo-mini-zoom="step">Room</button>` +
          `<button type="button" class="dfo-seg-btn${miniZoom === 'room' ? ' is-sel' : ''}" data-dfo-mini-zoom="room">All 0x22</button>` +
          '</div>'
        : '<div class="dfo-zoom-spacer" aria-hidden="true"></div>';

    return (
        '<div class="dfo-stat-card">' +
        '<div class="dfo-solver-row dfo-room-head">' +
        `<div class="dfo-room-head-text"><div class="dfo-room-title">${esc(headerTitle)}</div><div class="dfo-hint" title="${esc(headerSub)}">${esc(headerSub)}</div></div>` +
        zoomBar +
        '</div>' +
        badgesHtml +
        `<div class="dfo-step-mini-wrap">${previewHtml}</div>` +
        '</div>' +
        stepCardHtml
    );
}
