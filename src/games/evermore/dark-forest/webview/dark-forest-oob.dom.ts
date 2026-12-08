// Ownership: Room inspector & in-game Room 0x22 / adjacent-room renderer — shows the
// currently selected room exactly as rendered in game (starting position, 256×224 camera,
// 4/5 off-camera veil, sniff spot, sign, NPC, owl, entrances) plus Foot (inside bounds) and
// OOB (through walls) walk arrows and route step-through controls. Pure browser-safe TS.

import { templateOf } from '../model/maze';
import type { Maze, Side } from '../model/maze';
import {
    KEY_CELLS,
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
import { mapNodeLabel } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute, SpecialRoomId } from '../model/route-solver';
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
    const modeTag = o.validDoor ? 'Inside bounds' : 'Through wall (OOB)';
    return {
        routeText: `#${step.from.cell} → ${destShort}`,
        detailText: `${t.side} (${dStr}) · ${Math.round(o.distPx)} px · ${modeTag}`,
    };
}

function stepViewBox(
    area: number,
    hops: (RouteHop | null)[],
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

    for (const hop of hops) {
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

function renderSpecialRoomCard(opts: {
    room: SpecialRoomId;
    hop: RouteHop | null;
    maze: Maze;
    roomPictures: RoomPictures | null;
    fullRooms: Record<SpecialRoomId, FullRoomPicture> | null;
}): string {
    const { room, hop, maze, roomPictures, fullRooms } = opts;
    const full = fullRooms ? fullRooms[room] : null;
    const thumbSlot = room === 'doubles' && hop?.roomPortal === 'bridge' ? 'bridge' : room;
    const thumb = roomPictures ? roomPictures[thumbSlot] : '';
    const imgUri = full?.uri || thumb;
    const w = full?.width || 256;
    const h = full?.height || 224;

    const enterEx = maze.exits.find((e) => e.label === 'entrance');
    const dblEx = maze.exits.find((e) => e.label === 'doubles');
    const brgEx = maze.exits.find((e) => e.label === 'bridge');
    const bossEx = maze.exits.find((e) => e.label === 'boss');

    let portalNote = '';
    if (room === 'waterfall') {
        portalNote = `Save point & forest entrance → Cell #${enterEx?.cell ?? 4} (arrival #${enterEx?.to ?? -6})`;
    } else if (room === 'doubles') {
        portalNote = `West trigger (x 2..4) ↔ #${dblEx?.cell ?? 118} · East trigger (x 50..52) ↔ #${brgEx?.cell ?? 170} (736 px cross)`;
    } else {
        portalNote = `Boss clearing ↔ Cell #${bossEx?.cell ?? 156} (arrival #${bossEx?.to ?? 146})`;
    }

    const svg: string[] = [
        `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`,
    ];
    if (imgUri) {
        svg.push(`<image href="${imgUri}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`);
    } else {
        svg.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="var(--ui-bg-raised)"/>`);
    }

    // Show in-game portal markers on Doubles (west vs east) and entry/exit direction arrows when on a hop.
    if (room === 'doubles') {
        svg.push(`<rect class="dfo-oob-trig-box" x="4" y="${Math.round(h * 0.42)}" width="20" height="${Math.round(h * 0.18)}" rx="2"/>`);
        svg.push(`<rect class="dfo-oob-trig-box" x="${w - 24}" y="${Math.round(h * 0.36)}" width="20" height="${Math.round(h * 0.22)}" rx="2"/>`);
        if (hop && hop.from.kind === 'room' && hop.from.room === 'doubles') {
            const goingEast = hop.roomPortal === 'bridge';
            const x1 = goingEast ? 26 : w - 26;
            const x2 = goingEast ? w - 26 : 26;
            const cy = Math.round(h * 0.5);
            svg.push('<defs><marker id="dfo-special-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker></defs>');
            svg.push(`<line class="dfo-oob-path is-active" x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" marker-end="url(#dfo-special-arrow)"/>`);
        }
    }
    svg.push('</svg>');

    return (
        `<div class="dfo-step-mini-wrap">${svg.join('')}</div>` +
        `<div class="dfo-hint">${esc(portalNote)}</div>`
    );
}

export function renderInGameRoomSvg(opts: {
    maze: Maze;
    mazeView: MapMazeView;
    isVanilla: boolean;
    state: OobState;
    isVoid: boolean;
    pictures: Map<number, MapPicture>;
    areaVariants: Record<string, string> | null;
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
    const showFoot = (routeDisplay === 'foot' || routeDisplay === 'both') && Boolean(footHop?.oobStep);
    const showOob = (routeDisplay === 'oob' || routeDisplay === 'both') && Boolean(oobHop?.oobStep);
    const vb = zoomMode === 'room'
        ? { x: 0, y: 0, w: OOB_W, h: OOB_H }
        : stepViewBox(area, [showFoot ? footHop : null, showOob ? oobHop : null]);

    const kept = new Set(mazeView.extrasKept);
    const hasSign = !isVoid && SIGN_CELLS.has(state.cell) && (isVanilla || kept.has(state.cell));
    const sniffLoot = !isVoid && (isVanilla || kept.has(state.cell)) ? SNIFF_CELLS[state.cell] : undefined;
    const npcInfo = !isVoid && (isVanilla || kept.has(state.cell)) ? NPC_CELL_POS[state.cell] : undefined;
    const owlSpot = !isVoid ? mazeView.owlSpots?.find(([c]) => c === state.cell) : undefined;
    const hasOwl = !isVoid && (owlSpot !== undefined || mazeView.owls.includes(state.cell));

    const svg: string[] = [
        `<svg class="dfo-step-mini-svg" id="dfo-step-mini-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-mini-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker>' +
        '<marker id="dfo-room-foot-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-err)"/></marker>' +
        '</defs>',
    ];

    if (oobMap) {
        svg.push(`<image href="${oobMap.uri}" x="0" y="0" width="${OOB_W}" height="${OOB_H}" preserveAspectRatio="none"/>`);
    }

    // Overlay the exact template + active extra (sign/sniff) crop over the active area so walls & objects match in-game.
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

    // Exact 256×224 SNES camera screen clamped to active area bounds around Boy's starting position.
    if (areaRect) {
        const ax = areaRect.x1 * 16;
        const ay = areaRect.y1 * 16;
        const aw = (areaRect.x2 - areaRect.x1 + 1) * 16;
        const ah = (areaRect.y2 - areaRect.y1 + 1) * 16;
        const camX = Math.max(ax, Math.min(ax + aw - CAM_W, Math.round(state.posX - CAM_W / 2)));
        const camY = Math.max(ay, Math.min(ay + ah - CAM_H, Math.round(state.posY - CAM_H / 2)));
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

        if (!validDoor && !isOobTarget) {
            if (zoomMode !== 'room' && !showOob) continue;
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

    // In-game features (Sniff spot, Sign, NPC, Owl).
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

    // Route walk arrows inside the room.
    if (showFoot && footHop?.oobStep) {
        const fo = footHop.oobStep.outcome;
        const pts: [number, number][] = fo.walkPath.length >= 2
            ? fo.walkPath
            : [[footHop.oobStep.from.posX, footHop.oobStep.from.posY], [fo.touchX, fo.touchY]];
        const cls = activeTrack === 'foot' || !showOob ? 'dfo-room-foot-path is-primary' : 'dfo-room-foot-path is-secondary';
        svg.push(`<polyline class="${cls}" points="${pathPointsAttr(pts)}" marker-end="url(#dfo-room-foot-arrow)"/>`);
    }
    if (showOob && oobHop?.oobStep) {
        const oo = oobHop.oobStep.outcome;
        const pts: [number, number][] = oo.walkPath.length >= 2
            ? oo.walkPath
            : [[oobHop.oobStep.from.posX, oobHop.oobStep.from.posY], [oo.touchX, oo.touchY]];
        const wallCls = !oo.validDoor ? ' is-wall-oob' : '';
        const actCls = activeTrack === 'oob' || !showFoot ? ' is-active' : ' is-secondary';
        svg.push(`<polyline class="dfo-oob-path${wallCls}${actCls}" points="${pathPointsAttr(pts)}" marker-end="url(#dfo-mini-arrow)"/>`);
    }

    // Landing origin -> walk-in starting position indicator.
    if (Math.hypot(state.posX - state.originX, state.posY - state.originY) > 4) {
        svg.push(`<line class="dfo-walkin-line" x1="${state.originX}" y1="${state.originY}" x2="${state.posX}" y2="${state.posY}"/>`);
        svg.push(`<circle class="dfo-walkin-dot" cx="${state.originX}" cy="${state.originY}" r="3"><title>Landing origin before walk-in</title></circle>`);
    }

    // Boy starting position inside the room.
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
    svg.push(`<text class="dfo-oob-trig-lbl" x="${state.posX}" y="${boyLblY}" text-anchor="middle">Start · #${state.cell}</text>`);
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
        oobMap,
        roomPictures,
        fullRooms,
        stepTriggers,
        boySprite,
    } = opts;

    const showFoot = routeDisplay === 'foot' || routeDisplay === 'both';
    const showOob = routeDisplay === 'oob' || routeDisplay === 'both';
    const footHops = showFoot ? oobStepHops(footRoute) : [];
    const oobHops = showOob ? oobStepHops(oobRoute) : [];
    const effectiveTrack: StepTrack = routeDisplay === 'foot'
        ? 'foot'
        : routeDisplay === 'oob'
            ? 'oob'
            : stepTrack;
    const activeHops = effectiveTrack === 'foot' ? footHops : oobHops;
    const clampedIdx = activeHops.length ? Math.max(0, Math.min(activeHops.length - 1, stepIndex)) : -1;
    const activeTrackHop = clampedIdx >= 0 ? activeHops[clampedIdx] : null;

    // Match selected cell against visible Foot / OOB routes.
    const findCellHop = (hops: RouteHop[], cell: number): { hop: RouteHop; index: number } | null => {
        const idx = hops.findIndex((h) => h.from.kind === 'cell' && h.from.cell === cell);
        return idx >= 0 ? { hop: hops[idx], index: idx } : null;
    };

    let headerTitle = '';
    let headerSub = '';
    const badges: { cls: string; text: string }[] = [];
    let bodyHtml = '';
    let activeSummaryHop: RouteHop | null = activeTrackHop;
    let onActiveRoute = false;

    if (selectedNode.kind === 'room') {
        headerTitle = mapNodeLabel(selectedNode);
        headerSub = selectedNode.room === 'doubles'
            ? 'Adjacent clearing · two forest portals'
            : 'Adjacent clearing · outside Room 0x22';
        const roomHop = activeHops.find((h) =>
            (h.from.kind === 'room' && h.from.room === selectedNode.room) ||
            (h.to.kind === 'room' && h.to.room === selectedNode.room),
        ) ?? activeTrackHop;
        if (activeTrackHop && ((activeTrackHop.from.kind === 'room' && activeTrackHop.from.room === selectedNode.room) || (activeTrackHop.to.kind === 'room' && activeTrackHop.to.room === selectedNode.room))) {
            onActiveRoute = true;
            activeSummaryHop = activeTrackHop;
        }
        bodyHtml = renderSpecialRoomCard({
            room: selectedNode.room,
            hop: roomHop,
            maze,
            roomPictures,
            fullRooms,
        });
    } else {
        const cell = selectedNode.cell;
        const footMatch = findCellHop(footHops, cell);
        const oobMatch = findCellHop(oobHops, cell);
        const activeMatch = effectiveTrack === 'foot' ? footMatch : oobMatch;
        onActiveRoute = activeMatch !== null;
        if (activeMatch) activeSummaryHop = activeMatch.hop;

        const isVoid = !maze.cells.has(cell);
        const state: OobState = (activeMatch?.hop.oobStep?.from)
            ?? (oobMatch?.hop.oobStep?.from)
            ?? (footMatch?.hop.oobStep?.from)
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

        headerTitle = isVoid ? `Room #${cell}* (OOB Void)` : `Room #${cell}`;
        headerSub = `Template ${state.template} · Area ${info?.area ?? state.area} · Open ${info?.sides ?? '–'}${isVoid ? ' · Kept previous room' : ''}`;

        if (hasSign) badges.push({ cls: 'dfo-badge-sign', text: 'Sign' });
        if (sniffLoot) badges.push({ cls: 'dfo-badge-sniff', text: `Sniff · ${sniffLoot}` });
        if (npc) badges.push({ cls: 'dfo-badge-npc', text: npc.name });
        if (hasOwl) badges.push({ cls: 'dfo-badge-owl', text: 'Owl' });
        if (exitRec) badges.push({ cls: 'dfo-badge-exit', text: `Exit ${exitRec.side} → ${exitNameForCell(maze, exitRec.to)}` });
        if (footMatch) badges.push({ cls: 'dfo-badge-foot', text: 'On Foot route' });
        if (oobMatch) badges.push({ cls: 'dfo-badge-oob', text: 'On OOB route' });
        if (activeMatch?.hop.kind === 'wing') {
            badges.push({ cls: 'dfo-badge-wing', text: `Wings → ${mapNodeLabel(activeMatch.hop.to)}` });
        }

        bodyHtml =
            `<div class="dfo-step-mini-wrap">${renderInGameRoomSvg({
                maze,
                mazeView,
                isVanilla,
                state,
                isVoid,
                pictures,
                areaVariants,
                oobMap,
                stepTriggers,
                boySprite,
                zoomMode: miniZoom,
                routeDisplay,
                activeTrack: effectiveTrack,
                footHop: footMatch?.hop ?? null,
                oobHop: oobMatch?.hop ?? null,
            })}</div>` +
            '<div class="dfo-hint">In-game view: white frame is the 256×224 camera; solid red = Foot inside bounds, dashed amber = OOB through walls.</div>';
    }

    const badgesHtml = badges.length
        ? `<div class="dfo-room-badges">${badges.map((b) => `<span class="dfo-badge ${b.cls}">${esc(b.text)}</span>`).join('')}</div>`
        : '';

    const summary = activeSummaryHop ? compactHopSummary(activeSummaryHop) : null;
    const stepDisplayIdx = selectedNode.kind === 'cell'
        ? activeHops.findIndex((h) => h.from.kind === 'cell' && h.from.cell === selectedNode.cell)
        : clampedIdx;
    const curStepNum = stepDisplayIdx >= 0 ? stepDisplayIdx + 1 : clampedIdx + 1;

    const stepCardHtml = routeDisplay !== 'off' && activeHops.length > 0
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
            `<span class="dfo-step-counter">${onActiveRoute ? `Step ${curStepNum} / ${activeHops.length}` : `Off route (${activeHops.length} steps)`}</span>` +
            `<button type="button" class="dfo-btn dfo-btn-sm dfo-btn-primary" id="dfo-step-next"${onActiveRoute && clampedIdx >= activeHops.length - 1 ? ' disabled' : ''}>${onActiveRoute ? 'Next ▶' : 'Resume ▶'}</button>` +
            `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-step-reset"${onActiveRoute && clampedIdx <= 0 ? ' disabled' : ''}>Reset</button>` +
            '</div>' +
            (summary && onActiveRoute
                ? `<div class="dfo-step-summary"><span class="dfo-mono">${esc(summary.routeText)}</span><span class="dfo-dim dfo-mono">${esc(summary.detailText)}</span></div>`
                : '') +
            '</div>'
        )
        : '';

    const zoomBar = selectedNode.kind === 'cell'
        ? '<div class="dfo-seg" role="group" aria-label="Room 0x22 zoom">' +
          `<button type="button" class="dfo-seg-btn${miniZoom === 'step' ? ' is-sel' : ''}" data-dfo-mini-zoom="step">Room</button>` +
          `<button type="button" class="dfo-seg-btn${miniZoom === 'room' ? ' is-sel' : ''}" data-dfo-mini-zoom="room">All 0x22</button>` +
          '</div>'
        : '';

    return (
        '<div class="dfo-stat-card">' +
        '<div class="dfo-solver-row">' +
        `<div><div class="dfo-room-title">${esc(headerTitle)}</div><div class="dfo-hint">${esc(headerSub)}</div></div>` +
        zoomBar +
        '</div>' +
        badgesHtml +
        bodyHtml +
        '</div>' +
        stepCardHtml
    );
}
