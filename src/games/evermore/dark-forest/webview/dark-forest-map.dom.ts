// Ownership: Map mode SVG renderer (3 projections, connected room squares, draggable Boy,
// goal reticle, normal + Wings route, OOB jump overlay) and Map Solver inspector panel.

import type { Maze } from '../model/maze';
import { KEY_CELLS } from '../model/oob';
import { MAP_CELL_PX, computeProjection } from '../model/projection';
import type { BoySpritePicture, MazeProjection, ProjectionMode, RoomPictures, RoomPlacement } from '../model/projection';
import { mapNodeEquals, mapNodeLabel } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute } from '../model/route-solver';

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

export interface SolverUiState {
    start: MapNode;
    goal: MapNode;
    visitAlchemist: boolean;
    visitOglin: boolean;
    wings: number;
    showOob: boolean;
}

export type RouteOverlayMode = 'off' | 'shortest' | 'all';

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
    routeOverlay: RouteOverlayMode;
    selectedTemplate: number | null;
    solver: SolverUiState;
    normalRoute: SolvedMazeRoute;
    oobRoute: SolvedMazeRoute | null;
}): { html: string; projection: MazeProjection } {
    const {
        maze,
        mazeView,
        isVanilla,
        pictures,
        roomPictures,
        boySprite,
        projectionMode,
        routeOverlay,
        selectedTemplate,
        solver,
        normalRoute,
        oobRoute,
    } = opts;

    const C = MAP_CELL_PX;
    const cells = new Map(mazeView.cells);
    const oobNodes = solver.showOob && oobRoute && oobRoute.reachable ? oobRoute.nodes : [];
    const extraCells = oobNodes.filter((n): n is { kind: 'cell'; cell: number } => n.kind === 'cell').map((n) => n.cell);
    const proj = computeProjection(maze, projectionMode, extraCells);

    const kept = new Set(mazeView.extrasKept);
    const changed = new Set(mazeView.changed);
    const owls = new Set(mazeView.owls);

    const out: string[] = [
        `<svg class="dfo-grid" id="dfo-map-svg" viewBox="0 0 ${proj.width} ${proj.height}" width="${proj.width}" height="${proj.height}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-arrow-wing" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-info)"/></marker>' +
        '</defs>',
    ];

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
        for (const r of proj.emptyGridRows) {
            const y = proj.rowY.get(r);
            if (y === undefined) continue;
            for (let col = 0; col < 10; col++) {
                const c = r * 10 + col;
                if (!cells.has(c)) {
                    out.push(`<rect class="dfo-empty-slot" x="${gx + col * C + 2}" y="${y + 2}" width="${C - 4}" height="${C - 4}" rx="2"/>`);
                }
            }
        }
    }

    if (proj.gapBand) {
        const g = proj.gapBand;
        out.push(`<rect class="dfo-gap-band" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="4"/>`);
        if (g.w >= 140) {
            const txt = g.w < 260 ? g.label.split(' · ')[0] : g.label;
            out.push(`<text class="dfo-gap-label" x="${g.x + g.w / 2}" y="${g.y + g.h / 2 + 4}" text-anchor="middle">${esc(txt)}</text>`);
        }
    }

    // Highlight OOB void cells visited on the map.
    if (solver.showOob && oobRoute && oobRoute.reachable) {
        const voidSeen = new Set<number>();
        for (const c of extraCells) {
            if (cells.has(c) || voidSeen.has(c)) continue;
            voidSeen.add(c);
            const p = proj.cellPos(c);
            out.push(`<rect class="dfo-void-slot" x="${p.x + 2}" y="${p.y + 2}" width="${C - 4}" height="${C - 4}" rx="3"/>`);
        }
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
        out.push(`<rect class="dfo-cell-num-bg" x="${p.x + 2}" y="${p.y + C - 15}" width="${numW}" height="13" rx="2"/>`);
        out.push(`<text class="dfo-cell-num" x="${p.x + 5}" y="${p.y + C - 5}">${numStr}</text>`);

        const keyLbl = keyRoomTag(c, kept, isVanilla);
        if (keyLbl) {
            out.push(`<rect class="dfo-key-ring" x="${p.x + 2}" y="${p.y + 2}" width="${C - 4}" height="${C - 4}" rx="3"/>`);
            const tagW = keyLbl.length * 6 + 10;
            out.push(`<rect class="dfo-key-tag-bg" x="${p.x + (C - tagW) / 2}" y="${p.y + 3}" width="${tagW}" height="14" rx="3"/>`);
            out.push(`<text class="dfo-key-tag" x="${p.x + C / 2}" y="${p.y + 13}" text-anchor="middle">${esc(keyLbl)}</text>`);
        }

        if (kept.has(c)) out.push(`<circle class="dfo-extra" cx="${p.x + C - 7}" cy="${p.y + 7}" r="4"><title>Sniff spot, sign, or NPC kept</title></circle>`);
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
        out.push(`<title>${esc(r.label)} (Room ${r.sublabel}) — click to set goal, drag Boy here to set start</title>`);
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
        const subW = 34;
        out.push(`<rect class="dfo-room-label-bg" x="${r.x + 3}" y="${r.y + 3}" width="${subW}" height="13" rx="2"/>`);
        out.push(`<text class="dfo-room-sub" x="${r.x + 20}" y="${r.y + 13}" text-anchor="middle">${r.sublabel}</text>`);
        out.push('</g>');
    };
    for (const r of proj.rooms) drawRoomTile(r);

    // Alternate longer paths through loops.
    if (routeOverlay === 'all' && mazeView.altRoutes) {
        for (const r of mazeView.altRoutes) {
            if (r.length < 2) continue;
            const pts = r.map((c) => {
                const p = proj.cellPos(c);
                return `${p.x + C / 2},${p.y + C / 2}`;
            }).join(' ');
            out.push(`<polyline class="dfo-route-alt" points="${pts}"/>`);
        }
    }

    // Active fastest normal route.
    if (routeOverlay !== 'off' && normalRoute.reachable && normalRoute.hops.length > 0) {
        out.push(...renderRouteHops(proj, normalRoute.hops, 'dfo-route', 'dfo-arrow-wing'));
    }

    // OOB jump route overlay (lines + visited room/void dots).
    if (solver.showOob && oobRoute && oobRoute.reachable) {
        if (oobRoute.hops.length > 0) {
            out.push(...renderRouteHops(proj, oobRoute.hops, 'dfo-map-oob-line', 'dfo-arrow-wing'));
        }
        const visitOrder = new Map<string, { node: MapNode; steps: number[]; isVoid: boolean; portal?: string }>();
        oobRoute.nodes.forEach((n, idx) => {
            const portal = idx > 0 ? oobRoute.hops[idx - 1].roomPortal : oobRoute.hops[0]?.roomPortal;
            const k = `${mapNodeEquals(n, { kind: 'room', room: 'doubles' }) && proj.mode !== 'ingame' ? `${n.kind}:doubles:${portal ?? 'doubles'}` : `${n.kind}:${n.kind === 'room' ? n.room : n.cell}`}`;
            const cur = visitOrder.get(k);
            const isVoid = n.kind === 'cell' && !cells.has(n.cell);
            if (cur) cur.steps.push(idx);
            else visitOrder.set(k, { node: n, steps: [idx], isVoid, portal });
        });
        for (const v of visitOrder.values()) {
            const [cx, cy] = proj.nodeCenter(v.node, v.portal as RouteHop['roomPortal']);
            const r = v.isVoid ? 6.5 : 5;
            const lbl = `${mapNodeLabel(v.node)}${v.isVoid ? ' (void)' : ''} · step ${v.steps.join(', ')}`;
            out.push(`<circle class="dfo-map-oob-dot${v.isVoid ? ' is-void' : ''}" cx="${cx}" cy="${cy}" r="${r}"><title>${esc(lbl)}</title></circle>`);
            if (v.isVoid && v.node.kind === 'cell') {
                const tag = `#${v.node.cell}*`;
                const tw = tag.length * 6 + 8;
                out.push(`<rect class="dfo-map-oob-tag-bg" x="${cx - tw / 2}" y="${cy + 9}" width="${tw}" height="14" rx="2"/>`);
                out.push(`<text class="dfo-map-oob-tag" x="${cx}" y="${cy + 19}" text-anchor="middle">${esc(tag)}</text>`);
            }
        }
    }

    // Owl canopy badges.
    for (const c of owls) {
        const p = proj.cells.get(c);
        if (!p) continue;
        out.push(owlBadgeSvg(p.x, p.y));
    }

    // Goal reticle (frames the target room or cell square cleanly without obscuring labels).
    const goalPortal = normalRoute.hops.length ? normalRoute.hops[normalRoute.hops.length - 1].roomPortal : undefined;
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
    const startPortal = normalRoute.hops.length ? normalRoute.hops[0].roomPortal : undefined;
    const [bx, by] = proj.nodeCenter(solver.start, startPortal);
    out.push(`<g class="dfo-boy-marker" id="dfo-boy-marker" data-dfo-boy="1">`);
    out.push(`<title>Boy start: ${esc(mapNodeLabel(solver.start))} — drag &amp; drop onto any cell or room</title>`);
    out.push(renderBoyMarkerContent(bx, by, boySprite));
    out.push('</g>');

    out.push('</svg>');
    return { html: out.join(''), projection: proj };
}

export function renderMapSolverPanel(opts: {
    maze: Maze;
    projectionMode: ProjectionMode;
    solver: SolverUiState;
    normalRoute: SolvedMazeRoute;
    oobRoute: SolvedMazeRoute | null;
}): string {
    const { maze, projectionMode, solver, normalRoute, oobRoute } = opts;
    const hasAlch = maze.cells.has(KEY_CELLS.alchemist);
    const hasOglin = maze.cells.has(KEY_CELLS.oglin);
    const isDefaultStart = solver.start.kind === 'room' && solver.start.room === 'waterfall';
    const quickBtn = (room: 'timberdrake' | 'doubles' | 'waterfall', label: string) => {
        const sel = solver.goal.kind === 'room' && solver.goal.room === room ? ' is-sel' : '';
        return `<button type="button" class="dfo-seg-btn${sel}" data-dfo-solve-quick-goal="${room}">${label}</button>`;
    };
    const wingBtns = [0, 1, 2, 3, 4, 5, 6].map((w) => {
        const sel = solver.wings === w ? ' is-sel' : '';
        return `<button type="button" class="dfo-seg-btn${sel}" data-dfo-wings="${w}">${w}</button>`;
    }).join('');

    const visitedCellsSeq = oobRoute && oobRoute.reachable
        ? oobRoute.nodes
            .map((n) => (n.kind === 'room' ? n.room : `#${n.cell}${maze.cells.has(n.cell) ? '' : '*'}`))
            .join(' → ')
        : '';

    const saved = oobRoute && oobRoute.reachable && normalRoute.reachable
        ? Math.max(0, normalRoute.totalSec - oobRoute.totalSec)
        : 0;

    return (
        '<div class="dfo-stat-card">' +
        '<div class="dfo-solver-row">' +
        '<span class="dfo-stat-h">Start (Boy)</span>' +
        `<button type="button" class="dfo-btn dfo-btn-sm" id="dfo-solve-reset-start"${isDefaultStart ? ' disabled' : ''}>Reset to Waterfall</button>` +
        '</div>' +
        `<div class="dfo-kv"><span class="dfo-kv-k">Location</span><span class="dfo-kv-v">${esc(mapNodeLabel(solver.start))}</span></div>` +
        '<div class="dfo-hint">Drag the Boy on the map to any cell or room square.</div>' +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Goal (Click Any Tile)</div>' +
        `<div class="dfo-kv"><span class="dfo-kv-k">Target</span><span class="dfo-kv-v">${esc(mapNodeLabel(solver.goal))}</span></div>` +
        '<div class="dfo-seg dfo-seg-full" role="group" aria-label="Quick goal">' +
        quickBtn('timberdrake', 'Timberdrake') +
        quickBtn('doubles', 'Doubles') +
        quickBtn('waterfall', 'Waterfall') +
        '</div>' +
        '<div class="dfo-hint">Click any cell or room square on the map to navigate to it.</div>' +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Wings &amp; Waypoints</div>' +
        '<div class="dfo-field">' +
        '<span class="dfo-label">Wings (0…6)</span>' +
        `<div class="dfo-seg dfo-seg-7" role="group" aria-label="Wings count">${wingBtns}</div>` +
        '<div class="dfo-hint">Part 1 entry Wings → Waterfall (0x21) · Part 2 entry Wings → Doubles (0x1F).</div>' +
        '</div>' +
        '<div class="dfo-checks">' +
        `<label class="dfo-check${hasAlch ? '' : ' is-disabled'}" title="Route via Alchemy Vendor (#95)"><input type="checkbox" id="dfo-solve-alchemist"${solver.visitAlchemist ? ' checked' : ''}${hasAlch ? '' : ' disabled'}><span>Alchemist (#95)${hasAlch ? '' : ' (not in maze)'}</span></label>` +
        `<label class="dfo-check${hasOglin ? '' : ' is-disabled'}" title="Route via Oglin (#155)"><input type="checkbox" id="dfo-solve-oglin"${solver.visitOglin ? ' checked' : ''}${hasOglin ? '' : ' disabled'}><span>Oglin (#155)${hasOglin ? '' : ' (not in maze)'}</span></label>` +
        `<label class="dfo-check" title="Overlay the fastest out-of-bounds jump sequence (lines &amp; dots) on the map"><input type="checkbox" id="dfo-solve-oob"${solver.showOob ? ' checked' : ''}><span>Show OOB jumps on map</span></label>` +
        '</div>' +
        (solver.showOob && projectionMode !== 'exact'
            ? '<div class="dfo-solver-row"><span class="dfo-hint">OOB jumps cross void rows best seen in 1:1 Exact.</span><button type="button" class="dfo-btn dfo-btn-sm" id="dfo-solve-use-exact">1:1 Exact</button></div>'
            : '') +
        '</div>' +

        '<div class="dfo-stat-card">' +
        '<div class="dfo-stat-h">Fastest Route</div>' +
        '<div class="dfo-kv">' +
        `<span class="dfo-kv-k">Normal route</span><span class="dfo-kv-v">${normalRoute.reachable ? `${normalRoute.totalSec.toFixed(1)} s (${normalRoute.totalSteps} hops)` : 'Unreachable'}</span>` +
        `<span class="dfo-kv-k">Wings used</span><span class="dfo-kv-v">${normalRoute.wingsUsed} / ${solver.wings}</span>` +
        (solver.showOob && oobRoute
            ? `<span class="dfo-kv-k">OOB route</span><span class="dfo-kv-v">${oobRoute.reachable ? `${oobRoute.totalSec.toFixed(1)} s (${oobRoute.totalSteps} hops)` : 'Unreachable'}</span>`
            : '') +
        (saved > 0 ? `<span class="dfo-kv-k">OOB saved</span><span class="dfo-kv-v">−${saved.toFixed(1)} s</span>` : '') +
        '</div>' +
        (visitedCellsSeq
            ? `<div class="dfo-note"><span class="dfo-dim">OOB path (* void):</span> <span class="dfo-mono">${esc(visitedCellsSeq)}</span></div>`
            : '') +
        '</div>'
    );
}
