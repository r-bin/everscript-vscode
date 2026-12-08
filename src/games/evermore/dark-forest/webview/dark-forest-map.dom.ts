// Ownership: Map mode SVG renderer (In-Game & 1:1 Exact projections, visible empty slots,
// highlighted exit/NPC/sniff cell numbers, brighter OOB void layouts, connected room squares,
// draggable Boy, synced step-through highlights) and integrated Map Solver panel.

import type { Maze, Side } from '../model/maze';
import { KEY_CELLS, SNIFF_CELLS } from '../model/oob';
import type { StepTrigger } from '../model/oob';
import { MAP_CELL_PX, computeProjection } from '../model/projection';
import type { BoySpritePicture, MazeProjection, ProjectionMode, RoomPictures, RoomPlacement } from '../model/projection';
import { mapNodeEquals, mapNodeLabel } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute } from '../model/route-solver';
import { compactHopSummary, oobStepHops, renderOobStepMiniSvg } from './dark-forest-oob.dom';
import type { MiniZoomMode, OobMapPicture } from './dark-forest-oob.dom';

export interface MapPicture {
    id: number;
    area: number;
    sides: string;
    uri: string;
}

export interface MapMazeView {
    cells: [number, number][];
    exits: { cell: number; side: string; to: number; label: string }[];
    altRoutes?: number[][];
    changed: number[];
    owls: number[];
    extrasKept: number[];
}

export type TodoStopId = 'waterfall' | 'alchemist' | 'doubles' | 'oglin' | 'timberdrake';
export type RouteDisplayMode = 'off' | 'foot' | 'oob' | 'both';

export interface SolverUiState {
    start: MapNode;
    goal: MapNode;
    visitWaterfall: boolean;
    visitAlchemist: boolean;
    visitDoubles: boolean;
    visitOglin: boolean;
    visitTimberdrake: boolean;
    wings: number;
    stepIndex: number;
    miniZoom: MiniZoomMode;
}

const esc = (s: unknown): string =>
    String(s == null ? '' : s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c],
    );

function owlBadgeSvg(x: number, y: number): string {
    return (
        `<g class="dfo-owl-badge" transform="translate(${x + 3},${y + 3})">` +
        '<title>Guide owl perches in this cell\'s canopy</title>' +
        '<rect class="dfo-owl-bg" x="0" y="0" width="14" height="14" rx="3"/>' +
        '<path class="dfo-owl-icon" d="M4 4.5L3 2.5l2.2 1h3.6L11 2.5l-1 2v5c0 1.4-1.3 2.2-3 2.2s-3-.8-3-2.2z"/>' +
        '<circle class="dfo-owl-eye" cx="5.5" cy="6.2" r="0.8"/>' +
        '<circle class="dfo-owl-eye" cx="8.5" cy="6.2" r="0.8"/>' +
        '<path class="dfo-owl-icon" d="M6.4 7.7L7 8.5l.6-.8"/>' +
        '</g>'
    );
}

function keyRoomTag(cell: number, kept: Set<number>, isVanilla: boolean): string | null {
    if (cell === KEY_CELLS.alchemist && (isVanilla || kept.has(cell))) return 'Alchemy';
    if (cell === KEY_CELLS.oglin && (isVanilla || kept.has(cell))) return 'Oglin';
    return null;
}

function renderRouteHops(
    proj: MazeProjection,
    hops: RouteHop[],
    lineClass: string,
    arrowId: string,
): string[] {
    const out: string[] = [];
    let pts: [number, number][] = [];
    const flush = (): void => {
        if (pts.length >= 2) {
            out.push(`<polyline class="${lineClass}" points="${pts.map((p) => p.join(',')).join(' ')}"/>`);
        }
        pts = [];
    };

    for (let i = 0; i < hops.length; i++) {
        const h = hops[i];
        if (h.kind === 'wing') {
            flush();
            const [ax, ay] = proj.nodeCenter(h.from, h.roomPortal);
            const [bx, by] = proj.nodeCenter(h.to, h.roomPortal);
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;
            const dx = bx - ax;
            const dy = by - ay;
            const len = Math.max(1, Math.hypot(dx, dy));
            const lift = Math.min(72, Math.max(28, len * 0.22));
            const cx = mx - (dy / len) * lift;
            const cy = my + (dx / len) * lift;
            out.push(`<path class="dfo-wing-arc" d="M${ax},${ay} Q${cx.toFixed(1)},${cy.toFixed(1)} ${bx},${by}" marker-end="url(#${arrowId})"/>`);
            const lx = (ax + 2 * cx + bx) / 4;
            const ly = (ay + 2 * cy + by) / 4;
            out.push(`<rect class="dfo-wing-tag-bg" x="${(lx - 18).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="36" height="15" rx="3"/>`);
            out.push(`<text class="dfo-wing-tag" x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle">Wing</text>`);
            continue;
        }

        // In compact/exact projections, entering room:doubles via Doubles and leaving via Bridge jumps across the grid.
        const prev = i > 0 ? hops[i - 1] : null;
        if (
            proj.mode !== 'ingame' &&
            prev &&
            prev.to.kind === 'room' &&
            prev.to.room === 'doubles' &&
            h.from.kind === 'room' &&
            h.from.room === 'doubles' &&
            prev.roomPortal !== h.roomPortal
        ) {
            flush();
        }

        const p1 = proj.nodeCenter(h.from, h.roomPortal);
        const p2 = proj.nodeCenter(h.to, h.roomPortal);
        if (!pts.length) pts.push(p1);
        pts.push(p2);
    }
    flush();
    return out;
}

export function renderBoyMarkerContent(
    cx: number,
    cy: number,
    boySprite: BoySpritePicture | null,
): string {
    const out: string[] = [`<circle class="dfo-boy-ring" cx="${cx}" cy="${cy + 10}" r="12"/>`];
    if (boySprite && boySprite.w > 0 && boySprite.h > 0) {
        const scale = Math.min(1.55, 34 / boySprite.h);
        const w = boySprite.w * scale;
        const h = boySprite.h * scale;
        const x = cx - boySprite.ox * scale;
        const y = cy + 12 - boySprite.oy * scale;
        out.push(
            `<image class="dfo-boy-img" href="${boySprite.uri}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" ` +
            `width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="none"/>`,
        );
    } else {
        out.push(`<circle class="dfo-boy-fallback" cx="${cx}" cy="${cy}" r="9"/>`);
        out.push(`<text class="dfo-room-label" x="${cx}" y="${cy + 3}" text-anchor="middle">B</text>`);
    }
    return out.join('');
}

export function renderMapSvg(opts: {
    maze: Maze;
    mazeView: MapMazeView;
    isVanilla: boolean;
    pictures: Map<number, MapPicture>;
    roomPictures: RoomPictures | null;
    boySprite: BoySpritePicture | null;
    projectionMode: ProjectionMode;
    routeDisplay: RouteDisplayMode;
    showAltRoutes: boolean;
    selectedTemplate: number | null;
    solver: SolverUiState;
    footRoute: SolvedMazeRoute;
    oobRoute: SolvedMazeRoute | null;
    activeStep?: RouteHop | null;
    activeStepPortalFrom?: RouteHop['roomPortal'];
}): { html: string; projection: MazeProjection } {
    const {
        maze,
        mazeView,
        isVanilla,
        pictures,
        roomPictures,
        boySprite,
        projectionMode,
        routeDisplay,
        showAltRoutes,
        selectedTemplate,
        solver,
        footRoute,
        oobRoute,
        activeStep,
        activeStepPortalFrom,
    } = opts;

    const C = MAP_CELL_PX;
    const cells = new Map(mazeView.cells);
    const showFoot = routeDisplay === 'foot' || routeDisplay === 'both';
    const showOob = routeDisplay === 'oob' || routeDisplay === 'both';
    const oobNodes = showOob && oobRoute && oobRoute.reachable ? oobRoute.nodes : [];
    const extraCells = oobNodes.filter((n): n is { kind: 'cell'; cell: number } => n.kind === 'cell').map((n) => n.cell);
    const proj = computeProjection(maze, projectionMode, extraCells);

    // Map each traversed void cell to the template kept by $99:BC6D for dimmed OOB rendering.
    const oobVoidTemplates = new Map<number, number>();
    if (showOob && oobRoute && oobRoute.reachable) {
        for (const h of oobRoute.hops) {
            if (h.to.kind === 'cell' && !cells.has(h.to.cell)) {
                const tpl = h.oobStep?.outcome.next.template;
                if (tpl && !oobVoidTemplates.has(h.to.cell)) oobVoidTemplates.set(h.to.cell, tpl);
            }
        }
    }

    const kept = new Set(mazeView.extrasKept);
    const changed = new Set(mazeView.changed);
    const owls = new Set(mazeView.owls);

    const out: string[] = [
        `<svg class="dfo-grid" id="dfo-map-svg" viewBox="0 0 ${proj.width} ${proj.height}" width="${proj.width}" height="${proj.height}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-arrow-wing" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-info)"/></marker>' +
        '<marker id="dfo-arrow-step" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-focus)"/></marker>' +
        '</defs>',
    ];

    const roomOccupies = (sx: number, sy: number): boolean =>
        proj.rooms.some((r) => sx >= r.x && sx < r.x + r.w && sy >= r.y && sy < r.y + r.h);

    const exitTargetsByCell = new Map<number, { label: string; roomHex: string; roomName: string; fromCell: number; side: Side }[]>();
    const exitRoomMeta: Record<string, { hex: string; name: string }> = {
        entrance: { hex: '0x21', name: 'Waterfall' },
        doubles: { hex: '0x1F', name: 'Doubles W' },
        bridge: { hex: '0x1F', name: 'Doubles E (Bridge)' },
        boss: { hex: '0x20', name: 'Timberdrake' },
    };
    for (const ex of mazeView.exits) {
        const meta = exitRoomMeta[ex.label] ?? { hex: ex.label, name: ex.label };
        const list = exitTargetsByCell.get(ex.to) ?? [];
        list.push({ label: ex.label, roomHex: meta.hex, roomName: meta.name, fromCell: ex.cell, side: ex.side as Side });
        exitTargetsByCell.set(ex.to, list);
    }

    if (proj.showRuler) {
        const rx = proj.rulerX;
        const ry = proj.rulerY;
        const gx = proj.gridX;
        out.push(`<rect class="dfo-ruler-bg" x="${rx}" y="${ry}" width="36" height="26"/>`);
        out.push(`<text class="dfo-origin-tag" x="${rx + 18}" y="${ry + 17}" text-anchor="middle">0/0</text>`);
        for (let col = 0; col < 10; col++) {
            const x = gx + col * C;
            out.push(`<rect class="dfo-ruler-bg" x="${x}" y="${ry}" width="${C}" height="26"/>`);
            out.push(`<text class="dfo-ruler-text" x="${x + C / 2}" y="${ry + 17}" text-anchor="middle">+${col}</text>`);
        }

        const seenY = new Map<number, number[]>();
        for (const [row, y] of proj.rowY) {
            const arr = seenY.get(y) ?? [];
            arr.push(row);
            seenY.set(y, arr);
        }
        for (const [y, rows] of seenY) {
            const lbl = rows.length > 1 ? `${rows[0] * 10}–` : String(rows[0] * 10);
            out.push(`<rect class="dfo-ruler-bg" x="${rx}" y="${y}" width="36" height="${C}"/>`);
            out.push(`<text class="dfo-ruler-text" x="${gx - 6}" y="${y + C / 2 + 4}" text-anchor="end">${lbl}</text>`);
        }
        const exactCls = proj.mode === 'exact' ? ' is-exact' : '';
        for (const r of proj.emptyGridRows) {
            const y = proj.rowY.get(r);
            if (y === undefined) continue;
            for (let col = 0; col < 10; col++) {
                const c = r * 10 + col;
                if (!cells.has(c) && !oobVoidTemplates.has(c)) {
                    const ex = gx + col * C;
                    const hitsExit = exitTargetsByCell.get(c);
                    if (hitsExit && !roomOccupies(ex + C / 2, y + C / 2)) {
                        const first = hitsExit[0];
                        out.push(`<g class="dfo-exit-cell">`);
                        out.push(`<title>Exit trigger cell #${c} — stepping ${first.side} from #${first.fromCell} loads ${esc(first.roomName)} (${first.roomHex})</title>`);
                        out.push(`<rect class="dfo-exit-cell-slot" x="${ex + 1.5}" y="${y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2"/>`);
                        const rTag = `→ ${first.roomHex}`;
                        const rW = Math.max(36, rTag.length * 6 + 6);
                        out.push(`<rect class="dfo-exit-cell-room-bg" x="${ex + (C - rW) / 2}" y="${y + 3}" width="${rW}" height="13" rx="2"/>`);
                        out.push(`<text class="dfo-exit-cell-room" x="${ex + C / 2}" y="${y + 12}" text-anchor="middle">${esc(rTag)}</text>`);
                        const nStr = String(c);
                        const nW = Math.max(20, nStr.length * 6 + 8);
                        out.push(`<rect class="dfo-exit-cell-tag-bg" x="${ex + 2}" y="${y + C - 15}" width="${nW}" height="13" rx="2"/>`);
                        out.push(`<text class="dfo-exit-cell-tag" x="${ex + 5}" y="${y + C - 5}">${nStr}</text>`);
                        out.push('</g>');
                    } else {
                        out.push(`<rect class="dfo-empty-slot${exactCls}" x="${ex + 2}" y="${y + 2}" width="${C - 4}" height="${C - 4}" rx="2"/>`);
                        if (proj.mode === 'exact' && !roomOccupies(ex + C / 2, y + C / 2)) {
                            out.push(`<text class="dfo-empty-num" x="${ex + 6}" y="${y + C - 6}">${c}</text>`);
                        }
                    }
                }
            }
        }
    }

    // Dimmed room layout shown in void cells traversed during OOB (temp[5] persistence).
    for (const [c, tpl] of oobVoidTemplates) {
        const p = proj.cellPos(c);
        const pic = pictures.get(tpl);
        const tag = `${c}*`;
        const tagW = Math.max(20, tag.length * 6 + 6);
        out.push(`<g class="dfo-void-cell" data-dfo-void-cell="${c}">`);
        out.push(`<title>OOB void cell #${c} — keeps Template ${tpl}${pic ? ` (Area ${pic.area}, open ${pic.sides})` : ''}</title>`);
        if (pic) {
            out.push(`<image class="dfo-void-img" href="${pic.uri}" x="${p.x + 1}" y="${p.y + 1}" width="${C - 2}" height="${C - 2}" preserveAspectRatio="none"/>`);
        }
        out.push(`<rect class="dfo-void-slot" x="${p.x + 1.5}" y="${p.y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2"/>`);
        out.push(`<rect class="dfo-map-oob-tag-bg" x="${p.x + 2}" y="${p.y + C - 15}" width="${tagW}" height="13" rx="2"/>`);
        out.push(`<text class="dfo-map-oob-tag" x="${p.x + 5}" y="${p.y + C - 5}">${esc(tag)}</text>`);
        out.push('</g>');
    }

    // Maze cells.
    for (const [c, t] of cells) {
        const p = proj.cells.get(c)!;
        const pic = pictures.get(t);
        const cls = ['dfo-cell'];
        if (changed.has(c) && !isVanilla) cls.push('dfo-changed');
        if (selectedTemplate === t) cls.push('is-linked');
        if (solver.goal.kind === 'cell' && solver.goal.cell === c) cls.push('is-goal');
        out.push(`<g class="${cls.join(' ')}" data-dfo-cell="${c}" data-dfo-cell-tpl="${t}">`);
        if (pic) out.push(`<image href="${pic.uri}" x="${p.x}" y="${p.y}" width="${C}" height="${C}" preserveAspectRatio="none"/>`);
        out.push(`<rect class="dfo-frame" x="${p.x + 0.5}" y="${p.y + 0.5}" width="${C - 1}" height="${C - 1}"/>`);

        const numStr = String(c);
        const numW = Math.max(16, numStr.length * 6 + 6);
        const keyLbl = keyRoomTag(c, kept, isVanilla);
        const sniffLoot = (isVanilla || kept.has(c)) ? SNIFF_CELLS[c] : undefined;
        const numRole = keyLbl ? ' is-npc' : sniffLoot ? ' is-sniff' : '';
        out.push(`<rect class="dfo-cell-num-bg${numRole}" x="${p.x + 2}" y="${p.y + C - 15}" width="${numW}" height="13" rx="2"/>`);
        out.push(`<text class="dfo-cell-num${numRole}" x="${p.x + 5}" y="${p.y + C - 5}">${numStr}</text>`);

        if (keyLbl) {
            out.push(`<rect class="dfo-key-ring" x="${p.x + 2}" y="${p.y + 2}" width="${C - 4}" height="${C - 4}" rx="3"/>`);
            const tagW = keyLbl.length * 6 + 10;
            out.push(`<rect class="dfo-key-tag-bg" x="${p.x + (C - tagW) / 2}" y="${p.y + 3}" width="${tagW}" height="14" rx="3"/>`);
            out.push(`<text class="dfo-key-tag" x="${p.x + C / 2}" y="${p.y + 13}" text-anchor="middle">${esc(keyLbl)}</text>`);
        }

        if (sniffLoot || kept.has(c)) {
            const dotTip = sniffLoot ? `Sniff spot #${c}: ${sniffLoot}` : 'Sign or NPC kept';
            out.push(`<circle class="dfo-extra" cx="${p.x + C - 7}" cy="${p.y + 7}" r="4"><title>${esc(dotTip)}</title></circle>`);
        }
        out.push('</g>');
    }

    // Connected special rooms (Waterfall 0x21, Doubles 0x1F, Timberdrake 0x20).
    const drawRoomTile = (r: RoomPlacement): void => {
        const ep = proj.cellPos(r.exitCell);
        if (proj.mode !== 'ingame') {
            const [rx, ry] = [r.x + r.w / 2, r.y + r.h / 2];
            const [ex, ey] = [ep.x + C / 2, ep.y + C / 2];
            out.push(`<line class="dfo-room-link" x1="${rx}" y1="${ry}" x2="${ex}" y2="${ey}"/>`);
        }
        const isGoal = solver.goal.kind === 'room' && solver.goal.room === r.id;
        const imgUri = roomPictures ? roomPictures[r.slot] : '';
        out.push(`<g class="dfo-room-tile${isGoal ? ' is-goal' : ''}" data-dfo-room="${r.id}" data-dfo-room-slot="${r.slot}">`);
        out.push(`<title>${esc(r.label)} (Room ${r.sublabel}, exit #${r.exitTo}) — click to set goal, drag Boy here to set start</title>`);
        out.push(`<rect class="dfo-room-bg" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="3"/>`);
        if (imgUri) {
            out.push(`<image href="${imgUri}" x="${r.x + 1}" y="${r.y + 1}" width="${r.w - 2}" height="${r.h - 2}" preserveAspectRatio="xMidYMid slice"/>`);
        }
        out.push(`<rect class="dfo-room-frame" x="${r.x + 1}" y="${r.y + 1}" width="${r.w - 2}" height="${r.h - 2}" rx="3"/>`);
        const lblW = Math.max(r.w - 4, r.label.length * 6 + 8);
        const lblX = r.x + (r.w - lblW) / 2;
        const lblY = r.y + r.h - 17;
        out.push(`<rect class="dfo-room-label-bg" x="${lblX}" y="${lblY}" width="${lblW}" height="15" rx="2"/>`);
        out.push(`<text class="dfo-room-label" x="${r.x + r.w / 2}" y="${lblY + 11}" text-anchor="middle">${esc(r.label)}</text>`);
        out.push(`<rect class="dfo-room-label-bg" x="${r.x + 1}" y="${r.y + 2}" width="28" height="13" rx="2"/>`);
        out.push(`<text class="dfo-room-sub" x="${r.x + 15}" y="${r.y + 12}" text-anchor="middle">${r.sublabel}</text>`);
        const exNum = String(r.exitTo);
        const exW = Math.max(15, exNum.length * 6 + 2);
        out.push(`<rect class="dfo-room-exit-bg" x="${r.x + r.w - exW - 1}" y="${r.y + 2}" width="${exW}" height="13" rx="2"/>`);
        out.push(`<text class="dfo-room-exit-num" x="${r.x + r.w - 1 - exW / 2}" y="${r.y + 12}" text-anchor="middle">${exNum}</text>`);
        out.push('</g>');
    };
    for (const r of proj.rooms) drawRoomTile(r);

    // Alternate longer paths through loops.
    if (showAltRoutes && routeDisplay !== 'off' && mazeView.altRoutes) {
        for (const r of mazeView.altRoutes) {
            if (r.length < 2) continue;
            const pts = r.map((c) => {
                const p = proj.cellPos(c);
                return `${p.x + C / 2},${p.y + C / 2}`;
            }).join(' ');
            out.push(`<polyline class="dfo-route-alt" points="${pts}"/>`);
        }
    }

    // Fastest route by foot.
    if (showFoot && footRoute.reachable && footRoute.hops.length > 0) {
        out.push(...renderRouteHops(proj, footRoute.hops, 'dfo-route', 'dfo-arrow-wing'));
    }

    // Fastest route with OOB (clean polyline without per-step dots).
    if (showOob && oobRoute && oobRoute.reachable && oobRoute.hops.length > 0) {
        out.push(...renderRouteHops(proj, oobRoute.hops, 'dfo-map-oob-line', 'dfo-arrow-wing'));
    }

    // Synced OOB step-through indicator: highlights current `from` location + direction arrow to `to`.
    if (activeStep) {
        const frameNode = (node: MapNode, cls: string, portal?: RouteHop['roomPortal']) => {
            if (node.kind === 'cell') {
                const p = proj.cellPos(node.cell);
                out.push(`<rect class="${cls}" x="${p.x + 2}" y="${p.y + 2}" width="${C - 4}" height="${C - 4}" rx="4"/>`);
            } else {
                const rm = (node.room === 'doubles' && proj.mode !== 'ingame' && portal === 'bridge'
                    ? proj.rooms.find((r) => r.slot === 'bridge')
                    : proj.rooms.find((r) => r.id === node.room)) ?? proj.rooms[0];
                if (rm) out.push(`<rect class="${cls}" x="${rm.x - 1}" y="${rm.y - 1}" width="${rm.w + 2}" height="${rm.h + 2}" rx="4"/>`);
            }
        };
        const fromPortal = activeStep.roomPortal ?? activeStepPortalFrom;
        frameNode(activeStep.from, 'dfo-step-from-ring', fromPortal);
        frameNode(activeStep.to, 'dfo-step-to-ring', activeStep.roomPortal);
        const [fx, fy] = proj.nodeCenter(activeStep.from, fromPortal);
        const [tx, ty] = proj.nodeCenter(activeStep.to, activeStep.roomPortal);
        if (Math.hypot(tx - fx, ty - fy) > 4) {
            out.push(`<line class="dfo-step-active-seg" x1="${fx}" y1="${fy}" x2="${tx}" y2="${ty}" marker-end="url(#dfo-arrow-step)"/>`);
        }
    }

    // Owl canopy badges.
    for (const c of owls) {
        const p = proj.cells.get(c);
        if (!p) continue;
        out.push(owlBadgeSvg(p.x, p.y));
    }

    // Goal reticle.
    const activeGoalRoute = showFoot && footRoute.reachable ? footRoute : (oobRoute && oobRoute.reachable ? oobRoute : footRoute);
    const goalPortal = activeGoalRoute.hops.length ? activeGoalRoute.hops[activeGoalRoute.hops.length - 1].roomPortal : undefined;
    if (solver.goal.kind === 'room') {
        const goalRoomId = solver.goal.room;
        const goalRoom = (goalRoomId === 'doubles' && proj.mode !== 'ingame' && goalPortal === 'bridge'
            ? proj.rooms.find((r) => r.slot === 'bridge')
            : proj.rooms.find((r) => r.id === goalRoomId)) ?? proj.rooms[0];
        if (goalRoom) {
            out.push(`<rect class="dfo-goal-ring" x="${goalRoom.x - 3}" y="${goalRoom.y - 3}" width="${goalRoom.w + 6}" height="${goalRoom.h + 6}" rx="5"/>`);
        }
    } else {
        const gp = proj.cellPos(solver.goal.cell);
        out.push(`<rect class="dfo-goal-ring" x="${gp.x - 2}" y="${gp.y - 2}" width="${C + 4}" height="${C + 4}" rx="4"/>`);
    }

    // Drag-drop target preview ring (hidden until Boy drag starts).
    out.push('<circle class="dfo-drop-ring" id="dfo-boy-drop-ring" cx="0" cy="0" r="22" hidden/>');

    // Draggable Boy marker at solver.start.
    const startPortal = activeGoalRoute.hops.length ? activeGoalRoute.hops[0].roomPortal : undefined;
    const [bx, by] = proj.nodeCenter(solver.start, startPortal);
    out.push('<g class="dfo-boy-marker" id="dfo-boy-marker" data-dfo-boy="1">');
    out.push(`<title>Boy start: ${esc(mapNodeLabel(solver.start))} — drag &amp; drop onto any cell or room</title>`);
    out.push(renderBoyMarkerContent(bx, by, boySprite));
    out.push('</g>');

    out.push('</svg>');
    return { html: out.join(''), projection: proj };
}

export interface TodoItemSpec {
    id: TodoStopId;
    label: string;
    checked: boolean;
    mandatory: boolean;
    badge: string;
}

export function buildChronologicalTodo(opts: {
    maze: Maze;
    solver: SolverUiState;
    reverseMode: boolean;
    routeDisplay: RouteDisplayMode;
}): TodoItemSpec[] {
    const { maze, solver, reverseMode, routeDisplay } = opts;
    const hasAlch = maze.cells.has(KEY_CELLS.alchemist);
    const hasOglin = maze.cells.has(KEY_CELLS.oglin);
    const startRoom = solver.start.kind === 'room' ? solver.start.room : null;
    const goalRoom = solver.goal.kind === 'room' ? solver.goal.room : null;
    const startPart = solver.start.kind === 'cell' ? (solver.start.cell < 140 ? 1 : 2) : (startRoom === 'waterfall' ? 1 : startRoom === 'timberdrake' ? 2 : 0);
    const goalPart = solver.goal.kind === 'cell' ? (solver.goal.cell < 140 ? 1 : 2) : (goalRoom === 'waterfall' ? 1 : goalRoom === 'timberdrake' ? 2 : 0);
    const footCrossesParts = (startPart === 1 && goalPart === 2) || (startPart === 2 && goalPart === 1);

    const defs: Record<TodoStopId, { label: string; node: MapNode; optChecked: boolean; absent?: boolean }> = {
        waterfall: { label: 'Waterfall (0x21)', node: { kind: 'room', room: 'waterfall' }, optChecked: solver.visitWaterfall },
        alchemist: { label: 'Alchemist (#95)', node: { kind: 'cell', cell: KEY_CELLS.alchemist }, optChecked: solver.visitAlchemist, absent: !hasAlch },
        doubles: { label: 'Doubles (0x1F)', node: { kind: 'room', room: 'doubles' }, optChecked: solver.visitDoubles },
        oglin: { label: 'Oglin (#155)', node: { kind: 'cell', cell: KEY_CELLS.oglin }, optChecked: solver.visitOglin, absent: !hasOglin },
        timberdrake: { label: 'Timberdrake (0x20)', node: { kind: 'room', room: 'timberdrake' }, optChecked: solver.visitTimberdrake },
    };

    const order: TodoStopId[] = reverseMode
        ? ['timberdrake', 'oglin', 'doubles', 'alchemist', 'waterfall']
        : ['waterfall', 'alchemist', 'doubles', 'oglin', 'timberdrake'];

    return order.map((id) => {
        const d = defs[id];
        if (mapNodeEquals(solver.start, d.node)) {
            return { id, label: d.label, checked: true, mandatory: true, badge: 'Start' };
        }
        if (mapNodeEquals(solver.goal, d.node)) {
            return { id, label: d.label, checked: true, mandatory: true, badge: 'Goal' };
        }
        if (d.absent) {
            return { id, label: d.label, checked: false, mandatory: true, badge: 'Not in maze' };
        }
        if (id === 'doubles' && footCrossesParts && routeDisplay === 'foot') {
            return { id, label: d.label, checked: true, mandatory: true, badge: 'Required on foot' };
        }
        return {
            id,
            label: d.label,
            checked: d.optChecked,
            mandatory: false,
            badge: id === 'doubles' ? 'Skip w/ OOB' : 'Optional',
        };
    });
}

export function renderMapSolverPanel(opts: {
    maze: Maze;
    projectionMode: ProjectionMode;
    reverseMode: boolean;
    routeDisplay: RouteDisplayMode;
    solver: SolverUiState;
    footRoute: SolvedMazeRoute;
    oobRoute: SolvedMazeRoute | null;
    oobMap: OobMapPicture | null;
    roomPictures: RoomPictures | null;
    stepTriggers: readonly StepTrigger[];
    boySprite: BoySpritePicture | null;
}): string {
    const {
        maze,
        projectionMode,
        reverseMode,
        routeDisplay,
        solver,
        footRoute,
        oobRoute,
        oobMap,
        roomPictures,
        stepTriggers,
        boySprite,
    } = opts;

    const defaultStartRoom = reverseMode ? 'timberdrake' : 'waterfall';
    const isDefaultStart = solver.start.kind === 'room' && solver.start.room === defaultStartRoom;
    const resetLabel = reverseMode ? 'Reset to Timberdrake' : 'Reset to Waterfall';

    const quickBtn = (room: 'timberdrake' | 'doubles' | 'waterfall', label: string) => {
        const sel = solver.goal.kind === 'room' && solver.goal.room === room ? ' is-sel' : '';
        return `<button type="button" class="dfo-seg-btn${sel}" data-dfo-solve-quick-goal="${room}">${label}</button>`;
    };
    const wingBtns = [0, 1, 2, 3, 4, 5, 6].map((w) => {
        const sel = solver.wings === w ? ' is-sel' : '';
        return `<button type="button" class="dfo-seg-btn${sel}" data-dfo-wings="${w}">${w}</button>`;
    }).join('');

    const todos = buildChronologicalTodo({ maze, solver, reverseMode, routeDisplay });
    const todoHtml = todos.map((t, i) => (
        `<label class="dfo-todo-item${t.mandatory ? ' is-mandatory' : ''}">` +
        `<span class="dfo-todo-left"><span class="dfo-todo-step">${i + 1}</span>` +
        `<input type="checkbox" class="dfo-todo-box" data-dfo-todo="${t.id}"${t.checked ? ' checked' : ''}${t.mandatory ? ' disabled' : ''}>` +
        `<span class="dfo-todo-label">${esc(t.label)}</span></span>` +
        `<span class="dfo-todo-badge">${esc(t.badge)}</span>` +
        '</label>'
    )).join('');

    const saved = oobRoute && oobRoute.reachable && footRoute.reachable
        ? Math.max(0, footRoute.totalSec - oobRoute.totalSec)
        : 0;

    const hops = oobStepHops(oobRoute);
    const stepIdx = hops.length ? Math.max(0, Math.min(hops.length - 1, solver.stepIndex)) : -1;
    const activeHop = stepIdx >= 0 ? hops[stepIdx] : null;
    const summary = activeHop ? compactHopSummary(activeHop) : null;

    return (
        '<div class="dfo-stat-card">' +
        '<div class="dfo-solver-row">' +
        `<span class="dfo-stat-h">Start &amp; Goal${reverseMode ? ' · Reverse' : ''}</span>` +
        `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-solve-reset-start"${isDefaultStart ? ' disabled' : ''}>${esc(resetLabel)}</button>` +
        '</div>' +
        '<div class="dfo-kv">' +
        `<span class="dfo-kv-k">Start (drag Boy)</span><span class="dfo-kv-v">${esc(mapNodeLabel(solver.start))}</span>` +
        `<span class="dfo-kv-k">Goal (click tile)</span><span class="dfo-kv-v">${esc(mapNodeLabel(solver.goal))}</span>` +
        '</div>' +
        '<div class="dfo-seg dfo-seg-full" role="group" aria-label="Quick goal">' +
        quickBtn('timberdrake', 'Timberdrake') +
        quickBtn('doubles', 'Doubles') +
        quickBtn('waterfall', 'Waterfall') +
        '</div>' +
        '</div>' +

        '<div class="dfo-stat-card">' +
        `<div class="dfo-stat-h">Things to Do (${reverseMode ? 'Reverse Order' : 'Chronological'})</div>` +
        `<div class="dfo-todo-list">${todoHtml}</div>` +
        '<div class="dfo-field">' +
        '<span class="dfo-label">Wings of Serenity (0…6)</span>' +
        `<div class="dfo-seg dfo-seg-7" role="group" aria-label="Wings count">${wingBtns}</div>` +
        '<div class="dfo-hint">Part 1 entry → Waterfall; Part 2 → Doubles W; rooms clear Wings; OOB keeps anchor.</div>' +
        '</div>' +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Fastest Routes</div>' +
        '<div class="dfo-kv">' +
        `<span class="dfo-kv-k"><span class="dfo-leg-item"><span class="dfo-swatch is-foot"></span><span>By foot</span></span></span>` +
        `<span class="dfo-kv-v">${footRoute.reachable ? `${footRoute.totalSec.toFixed(1)} s (${Math.round(footRoute.totalDistPx)} px · ${footRoute.totalSteps} hops)` : 'Unreachable'}</span>` +
        (oobRoute
            ? `<span class="dfo-kv-k"><span class="dfo-leg-item"><span class="dfo-swatch is-oob"></span><span>With OOB</span></span></span>` +
              `<span class="dfo-kv-v">${oobRoute.reachable ? `${oobRoute.totalSec.toFixed(1)} s (${Math.round(oobRoute.totalDistPx)} px · ${oobRoute.totalSteps} hops)` : 'Unreachable'}</span>`
            : '') +
        (saved > 0 ? `<span class="dfo-kv-k">OOB time saved</span><span class="dfo-kv-v">−${saved.toFixed(1)} s</span>` : '') +
        `<span class="dfo-kv-k">Wings used</span><span class="dfo-kv-v">${(oobRoute?.reachable ? oobRoute : footRoute).wingsUsed} / ${solver.wings}</span>` +
        '</div>' +
        (oobRoute && oobRoute.reachable && projectionMode !== 'exact'
            ? '<div class="dfo-solver-row"><span class="dfo-hint">See empty rows &amp; dimmed OOB cells in 1:1 Exact.</span><button type="button" class="dfo-btn dfo-btn-sm" id="dfo-solve-use-exact">1:1 Exact</button></div>'
            : '') +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-solver-row">' +
        '<span class="dfo-stat-h">OOB Solver</span>' +
        '<div class="dfo-seg" role="group" aria-label="Room 0x22 zoom">' +
        `<button type="button" class="dfo-btn dfo-btn-sm${solver.miniZoom === 'step' ? ' dfo-btn-primary' : ''}" data-dfo-mini-zoom="step">Step</button>` +
        `<button type="button" class="dfo-btn dfo-btn-sm${solver.miniZoom === 'room' ? ' dfo-btn-primary' : ''}" data-dfo-mini-zoom="room">Room</button>` +
        '</div>' +
        '</div>' +
        '<div class="dfo-step-nav">' +
        `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-step-prev"${stepIdx <= 0 ? ' disabled' : ''}>◀ Prev</button>` +
        `<span class="dfo-step-counter">${hops.length ? `Step ${stepIdx + 1} / ${hops.length}` : '0 / 0'}</span>` +
        `<button type="button" class="dfo-btn dfo-btn-sm dfo-btn-primary" id="dfo-step-next"${stepIdx < 0 || stepIdx >= hops.length - 1 ? ' disabled' : ''}>Next ▶</button>` +
        `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-step-reset"${stepIdx <= 0 ? ' disabled' : ''}>Reset</button>` +
        '</div>' +
        (summary
            ? `<div class="dfo-step-summary"><span class="dfo-mono">${esc(summary.routeText)}</span><span class="dfo-dim dfo-mono">${esc(summary.detailText)}</span></div>`
            : '') +
        `<div class="dfo-step-mini-wrap">${renderOobStepMiniSvg({ hop: activeHop, oobMap, roomPictures, stepTriggers, boySprite, zoomMode: solver.miniZoom })}</div>` +
        '<div class="dfo-hint">Follow the yellow arrow. Dark areas are off-camera in-game.</div>' +
        '</div>'
    );
}
