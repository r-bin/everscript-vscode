// Ownership: Map mode SVG renderer (In-Game & 1:1 Exact projections, UI overlay toggles,
// all-tile OOB void layouts, parallel/backtrack route lanes, clickable rooms/cells/void tiles,
// synced step-through highlights) and slimmer center-left floating Route Stops / Reverse / Wings overlay.
// Pure browser-safe TS.

import { neighbour, SIDES } from '../model/maze';
import type { Maze, Side } from '../model/maze';
import { KEY_CELLS, SIGN_CELLS, SNIFF_CELLS } from '../model/oob';
import { MAP_CELL_PX, computeProjection } from '../model/projection';
import type { BoySpritePicture, MazeProjection, ProjectionMode, RoomPictures, RoomPlacement } from '../model/projection';
import { mapNodeEquals, mapNodeKey, mapNodeLabel } from '../model/route-solver';
import type { MapNode, RouteHop, SolvedMazeRoute, SpecialRoomId } from '../model/route-solver';
import type { MiniZoomMode } from './dark-forest-oob.dom';

export interface MapPicture {
    id: number;
    area: number;
    sides: string;
    uri: string;
    roomUri?: string;
}

export interface MapMazeView {
    cells: [number, number][];
    exits: { cell: number; side: string; to: number; label: string }[];
    altRoutes?: number[][];
    changed: number[];
    owls: number[];
    owlSpots?: [number, number, number][];
    extrasKept: number[];
}

export type TodoStopId = 'waterfall' | 'alchemist' | 'doubles' | 'oglin' | 'timberdrake';
export type RouteDisplayMode = 'off' | 'foot' | 'oob' | 'both';

export interface MapOverlayToggles {
    altRoutes: boolean;
    roomNums: boolean;
    sniffSpots: boolean;
    owls: boolean;
    oobLayouts: boolean;
    grid: boolean;
}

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
        `<g class="dfo-owl-badge" transform="translate(${x + MAP_CELL_PX - 17},${y + 3})">` +
        '<title>Guide owl perches in this cell\'s canopy</title>' +
        '<rect class="dfo-owl-bg" x="0" y="0" width="14" height="14" rx="3"/>' +
        '<path class="dfo-owl-icon" d="M4 4.5L3 2.5l2.2 1h3.6L11 2.5l-1 2v5c0 1.4-1.3 2.2-3 2.2s-3-.8-3-2.2z"/>' +
        '<circle class="dfo-owl-eye" cx="5.5" cy="6.2" r="0.8"/>' +
        '<circle class="dfo-owl-eye" cx="8.5" cy="6.2" r="0.8"/>' +
        '<path class="dfo-owl-icon" d="M6.4 7.7L7 8.5l.6-.8"/>' +
        '</g>'
    );
}

function signBadgeSvg(x: number, y: number, cell: number): string {
    return (
        `<g class="dfo-sign-badge" transform="translate(${x + MAP_CELL_PX - 16},${y + MAP_CELL_PX - 16})">` +
        `<title>Wooden sign post (#${cell})</title>` +
        '<rect class="dfo-sign-bg" x="0" y="0" width="13" height="13" rx="2.5"/>' +
        '<rect class="dfo-sign-icon" x="2.2" y="2.5" width="8.6" height="4.5" rx="0.8"/>' +
        '<rect class="dfo-sign-icon" x="5.6" y="7" width="1.8" height="4"/>' +
        '</g>'
    );
}

function keyRoomTag(cell: number, kept: Set<number>, isVanilla: boolean): string | null {
    if (cell === KEY_CELLS.alchemist && (isVanilla || kept.has(cell))) return 'Alchemy';
    if (cell === KEY_CELLS.oglin && (isVanilla || kept.has(cell))) return 'Oglin';
    return null;
}

function undirectedEdgeKey(a: MapNode, b: MapNode): string {
    const ka = mapNodeKey(a);
    const kb = mapNodeKey(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function renderRouteHops(
    proj: MazeProjection,
    hops: RouteHop[],
    lineClass: string,
    arrowId: string,
    dirArrowId: string,
    baseOffset: [number, number],
): string[] {
    const out: string[] = [];
    const [bx0, by0] = baseOffset;

    // Count undirected edge usages so any backtracked segment splits into offset directional lanes.
    const edgeCounts = new Map<string, number>();
    for (const h of hops) {
        if (h.kind === 'wing') continue;
        const ek = undirectedEdgeKey(h.from, h.to);
        edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
    }

    let pts: [number, number][] = [];
    const flush = (cls: string): void => {
        if (pts.length >= 2) {
            out.push(`<polyline class="${cls}" points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}"/>`);
        }
        pts = [];
    };

    for (let i = 0; i < hops.length; i++) {
        const h = hops[i];
        if (h.kind === 'wing') {
            flush(lineClass);
            const [axRaw, ayRaw] = proj.nodeCenter(h.from, h.roomPortal);
            const [bxRaw, byRaw] = proj.nodeCenter(h.to, h.roomPortal);
            const ax = axRaw + bx0;
            const ay = ayRaw + by0;
            const bx = bxRaw + bx0;
            const by = byRaw + by0;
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
            flush(lineClass);
        }

        const [x1, y1] = proj.nodeCenter(h.from, h.roomPortal);
        const [x2, y2] = proj.nodeCenter(h.to, h.roomPortal);
        const isBacktrack = (edgeCounts.get(undirectedEdgeKey(h.from, h.to)) ?? 0) >= 2;
        if (isBacktrack) {
            flush(lineClass);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = (-dy / len) * 4.5;
            const ny = (dx / len) * 4.5;
            const sx1 = x1 + bx0 + nx;
            const sy1 = y1 + by0 + ny;
            const sx2 = x2 + bx0 + nx;
            const sy2 = y2 + by0 + ny;
            const mx = (sx1 + sx2) / 2;
            const my = (sy1 + sy2) / 2;
            out.push(`<polyline class="${lineClass} is-backtrack" points="${sx1.toFixed(1)},${sy1.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)} ${sx2.toFixed(1)},${sy2.toFixed(1)}" marker-mid="url(#${dirArrowId})"/>`);
            continue;
        }

        const p1: [number, number] = [x1 + bx0, y1 + by0];
        const p2: [number, number] = [x2 + bx0, y2 + by0];
        if (!pts.length) pts.push(p1);
        pts.push(p2);
    }
    flush(lineClass);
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
    toggles: MapOverlayToggles;
    solver: SolverUiState;
    selectedNode?: MapNode | null;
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
        toggles,
        solver,
        selectedNode,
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

    const roomOccupies = (sx: number, sy: number): boolean =>
        proj.rooms.some((r) => sx >= r.x && sx < r.x + r.w && sy >= r.y && sy < r.y + r.h);

    const exitTargetsByCell = new Map<number, { label: string; roomId: SpecialRoomId; roomHex: string; roomName: string; fromCell: number; side: Side }[]>();
    const exitRoomMeta: Record<string, { roomId: SpecialRoomId; hex: string; name: string }> = {
        entrance: { roomId: 'waterfall', hex: '0x21', name: 'Waterfall' },
        doubles: { roomId: 'doubles', hex: '0x1F', name: 'Doubles W' },
        bridge: { roomId: 'doubles', hex: '0x1F', name: 'Doubles E (Bridge)' },
        boss: { roomId: 'timberdrake', hex: '0x20', name: 'Timberdrake' },
    };
    for (const ex of mazeView.exits) {
        const meta = exitRoomMeta[ex.label] ?? { roomId: 'waterfall', hex: ex.label, name: ex.label };
        const list = exitTargetsByCell.get(ex.to) ?? [];
        list.push({ label: ex.label, roomId: meta.roomId, roomHex: meta.hex, roomName: meta.name, fromCell: ex.cell, side: ex.side as Side });
        exitTargetsByCell.set(ex.to, list);
    }

    // Build OOB void templates for ALL empty slots (clickable even when OOB layout previews are hidden).
    const fallbackTpl = cells.values().next().value ?? 1;
    const oobVoidTemplates = new Map<number, number>();
    const traversedVoids = new Set<number>();
    if (showOob && oobRoute && oobRoute.reachable) {
        for (const h of oobRoute.hops) {
            if (h.to.kind === 'cell' && !cells.has(h.to.cell)) {
                traversedVoids.add(h.to.cell);
                const tpl = h.oobStep?.outcome.next.template;
                if (tpl && !oobVoidTemplates.has(h.to.cell)) oobVoidTemplates.set(h.to.cell, tpl);
            }
        }
    }

    {
        const candidateEmpty = new Set<number>();
        if (proj.mode === 'exact') {
            for (const r of proj.rowY.keys()) {
                for (let col = 0; col < 10; col++) {
                    const c = r * 10 + col;
                    if (cells.has(c)) continue;
                    const p = proj.cellPos(c);
                    if (roomOccupies(p.x + C / 2, p.y + C / 2)) continue;
                    if (exitTargetsByCell.has(c)) continue;
                    candidateEmpty.add(c);
                }
            }
        } else {
            const p1 = [...cells.keys()].filter((c) => c < 140);
            const p2 = [...cells.keys()].filter((c) => c >= 140);
            const addBox = (list: number[], minC: number, maxC: number): void => {
                if (!list.length) return;
                const rMin = Math.min(...list.map((c) => Math.floor(c / 10)));
                const rMax = Math.max(...list.map((c) => Math.floor(c / 10)));
                const cMin = Math.min(...list.map((c) => c % 10));
                const cMax = Math.max(...list.map((c) => c % 10));
                for (let r = rMin; r <= rMax; r++) {
                    for (let col = cMin; col <= cMax; col++) {
                        const c = r * 10 + col;
                        if (c < minC || c > maxC || cells.has(c)) continue;
                        const p = proj.cellPos(c);
                        if (roomOccupies(p.x + C / 2, p.y + C / 2)) continue;
                        if (exitTargetsByCell.has(c)) continue;
                        candidateEmpty.add(c);
                    }
                }
            };
            addBox(p1, 0, 139);
            addBox(p2, 140, 255);
            for (const c of traversedVoids) candidateEmpty.add(c);
        }

        // Multi-source BFS outward from all real forest cells (and already-known traversed voids).
        const queue: number[] = [];
        const tplAt = new Map<number, number>(cells);
        for (const [c, tpl] of oobVoidTemplates) tplAt.set(c, tpl);
        for (const c of tplAt.keys()) queue.push(c);
        let head = 0;
        while (head < queue.length) {
            const cur = queue[head++];
            const tpl = tplAt.get(cur)!;
            for (const d of SIDES) {
                const n = neighbour(cur, d);
                if (n === null || tplAt.has(n)) continue;
                if (!candidateEmpty.has(n)) continue;
                tplAt.set(n, tpl);
                oobVoidTemplates.set(n, tpl);
                queue.push(n);
            }
        }
        for (const c of candidateEmpty) {
            if (!oobVoidTemplates.has(c)) oobVoidTemplates.set(c, fallbackTpl);
        }
    }

    const kept = new Set(mazeView.extrasKept);
    const changed = new Set(mazeView.changed);
    const owls = new Set(mazeView.owls);

    const out: string[] = [
        `<svg class="dfo-grid${toggles.grid ? '' : ' no-grid'}" id="dfo-map-svg" viewBox="0 0 ${proj.width} ${proj.height}" width="${proj.width}" height="${proj.height}" xmlns="http://www.w3.org/2000/svg">`,
        '<defs>' +
        '<marker id="dfo-arrow-wing" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-info)"/></marker>' +
        '<marker id="dfo-arrow-step" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-focus)"/></marker>' +
        '<marker id="dfo-arrow-foot-dir" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-err)"/></marker>' +
        '<marker id="dfo-arrow-oob-dir" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto">' +
        '<path d="M0,1 L9,5 L0,9 z" fill="var(--ui-warn)"/></marker>' +
        '</defs>',
    ];

    if (proj.showRuler) {
        const rx = proj.rulerX;
        const ry = proj.rulerY;
        const gx = proj.gridX;
        const rulerW = Math.max(24, gx - rx);
        const rulerH = Math.max(20, proj.gridY - ry);
        out.push(`<rect class="dfo-ruler-bg" x="${rx}" y="${ry}" width="${rulerW}" height="${rulerH}"/>`);
        out.push(`<text class="dfo-origin-tag" x="${rx + rulerW / 2}" y="${ry + rulerH - 7}" text-anchor="middle">0/0</text>`);
        for (let col = 0; col < 10; col++) {
            const x = gx + col * C;
            out.push(`<rect class="dfo-ruler-bg" x="${x}" y="${ry}" width="${C}" height="${rulerH}"/>`);
            out.push(`<text class="dfo-ruler-text" x="${x + C / 2}" y="${ry + rulerH - 7}" text-anchor="middle">+${col}</text>`);
        }

        const seenY = new Map<number, number[]>();
        for (const [row, y] of proj.rowY) {
            const arr = seenY.get(y) ?? [];
            arr.push(row);
            seenY.set(y, arr);
        }
        for (const [y, rows] of seenY) {
            const lbl = rows.length > 1 ? `${rows[0] * 10}–` : String(rows[0] * 10);
            out.push(`<rect class="dfo-ruler-bg" x="${rx}" y="${y}" width="${rulerW}" height="${C}"/>`);
            out.push(`<text class="dfo-ruler-text" x="${gx - 6}" y="${y + C / 2 + 4}" text-anchor="end">${lbl}</text>`);
        }
        const exactCls = proj.mode === 'exact' ? ' is-exact' : '';
        for (const r of proj.emptyGridRows) {
            const y = proj.rowY.get(r);
            if (y === undefined) continue;
            for (let col = 0; col < 10; col++) {
                const c = r * 10 + col;
                if (cells.has(c) || oobVoidTemplates.has(c)) continue;
                const ex = gx + col * C;
                const hitsExit = exitTargetsByCell.get(c);
                if (hitsExit && !roomOccupies(ex + C / 2, y + C / 2)) {
                    const first = hitsExit[0];
                    out.push(`<g class="dfo-exit-cell" data-dfo-room="${first.roomId}">`);
                    out.push(`<title>Exit trigger #${c} — stepping ${first.side} from #${first.fromCell} loads ${esc(first.roomName)} (${first.roomHex}) — click to inspect</title>`);
                    out.push(`<rect class="dfo-exit-cell-slot" x="${ex + 1.5}" y="${y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2"/>`);
                    const rTag = `→ ${first.roomHex}`;
                    const rW = Math.max(36, rTag.length * 6 + 6);
                    out.push(`<rect class="dfo-exit-cell-room-bg" x="${ex + (C - rW) / 2}" y="${y + C - 16}" width="${rW}" height="13" rx="2"/>`);
                    out.push(`<text class="dfo-exit-cell-room" x="${ex + C / 2}" y="${y + C - 7}" text-anchor="middle">${esc(rTag)}</text>`);
                    if (toggles.roomNums) {
                        const nStr = String(c);
                        const nW = Math.max(16, nStr.length * 6 + 6);
                        out.push(`<rect class="dfo-exit-cell-tag-bg" x="${ex + 2}" y="${y + 2}" width="${nW}" height="13" rx="2"/>`);
                        out.push(`<text class="dfo-exit-cell-tag" x="${ex + 5}" y="${y + 12}">${nStr}</text>`);
                    }
                    out.push('</g>');
                } else {
                    // Every remaining empty slot is an OOB tile too: always clickable (shown with the nearest layout).
                    const selCls = selectedNode?.kind === 'cell' && selectedNode.cell === c ? ' is-sel' : '';
                    out.push(`<g class="dfo-void-cell is-untraversed is-empty-only${exactCls ? ' is-exact' : ''}${selCls}" data-dfo-void-cell="${c}" data-dfo-void-tpl="${fallbackTpl}">`);
                    out.push(`<title>OOB void room #${c} — click to inspect in Room</title>`);
                    out.push(`<rect class="dfo-empty-slot${exactCls}" x="${ex + 2}" y="${y + 2}" width="${C - 4}" height="${C - 4}" rx="2"/>`);
                    out.push(`<rect class="dfo-void-slot" x="${ex + 1.5}" y="${y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2"/>`);
                    out.push('</g>');
                    if (toggles.roomNums && proj.mode === 'exact' && !roomOccupies(ex + C / 2, y + C / 2)) {
                        out.push(`<text class="dfo-empty-num" x="${ex + 5}" y="${y + 12}">${c}</text>`);
                    }
                }
            }
        }
    }

    // Empty & OOB void tiles (all clickable; image + outline when OOB layouts on, clean outline when off).
    for (const [c, tpl] of oobVoidTemplates) {
        const p = proj.cellPos(c);
        const pic = pictures.get(tpl);
        const tag = String(c);
        const tagW = Math.max(16, tag.length * 6 + 6);
        const isSel = selectedNode?.kind === 'cell' && selectedNode.cell === c;
        const isTraversed = traversedVoids.has(c);
        const showLayout = toggles.oobLayouts;
        const cls = [
            'dfo-void-cell',
            isTraversed ? 'is-traversed' : 'is-untraversed',
            showLayout ? '' : 'is-empty-only',
            proj.mode === 'exact' ? 'is-exact' : '',
            isSel ? 'is-sel' : '',
        ].filter(Boolean).join(' ');
        out.push(`<g class="${cls}" data-dfo-void-cell="${c}" data-dfo-void-tpl="${tpl}">`);
        out.push(`<title>OOB void room #${c} — Template ${tpl}${pic ? ` (Area ${pic.area}, open ${pic.sides})` : ''} — click to inspect in Room</title>`);
        if (showLayout && pic) {
            out.push(`<image class="dfo-void-img" href="${pic.uri}" x="${p.x + 1}" y="${p.y + 1}" width="${C - 2}" height="${C - 2}" preserveAspectRatio="none"/>`);
        }
        out.push(`<rect class="dfo-void-slot" x="${p.x + 1.5}" y="${p.y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2"/>`);
        if (toggles.roomNums && (showLayout || isTraversed || proj.mode === 'exact')) {
            out.push(`<rect class="dfo-map-oob-tag-bg" x="${p.x + 2}" y="${p.y + 2}" width="${tagW}" height="13" rx="2"/>`);
            out.push(`<text class="dfo-map-oob-tag" x="${p.x + 5}" y="${p.y + 12}">${esc(tag)}</text>`);
        }
        out.push('</g>');
    }

    // Maze cells.
    for (const [c, t] of cells) {
        const p = proj.cells.get(c)!;
        const pic = pictures.get(t);
        const cls = ['dfo-cell'];
        if (changed.has(c) && !isVanilla) cls.push('dfo-changed');
        if (selectedNode?.kind === 'cell' && selectedNode.cell === c) cls.push('is-sel');
        out.push(`<g class="${cls.join(' ')}" data-dfo-cell="${c}" data-dfo-cell-tpl="${t}">`);
        if (pic) out.push(`<image href="${pic.uri}" x="${p.x}" y="${p.y}" width="${C}" height="${C}" preserveAspectRatio="none"/>`);
        out.push(`<rect class="dfo-frame" x="${p.x + 0.5}" y="${p.y + 0.5}" width="${C - 1}" height="${C - 1}"/>`);

        const keyLbl = keyRoomTag(c, kept, isVanilla);
        const sniffLoot = toggles.sniffSpots && (isVanilla || kept.has(c)) ? SNIFF_CELLS[c] : undefined;
        const hasSign = toggles.sniffSpots && SIGN_CELLS.has(c) && (isVanilla || kept.has(c));

        // Top-left: room number (no green tint on sniff cells).
        if (toggles.roomNums) {
            const numStr = String(c);
            const numW = Math.max(16, numStr.length * 6 + 6);
            const numRole = keyLbl ? ' is-npc' : '';
            out.push(`<rect class="dfo-cell-num-bg${numRole}" x="${p.x + 2}" y="${p.y + 2}" width="${numW}" height="13" rx="2"/>`);
            out.push(`<text class="dfo-cell-num${numRole}" x="${p.x + 5}" y="${p.y + 12}">${numStr}</text>`);
        }

        if (keyLbl) {
            out.push(`<rect class="dfo-key-ring" x="${p.x + 2}" y="${p.y + 2}" width="${C - 4}" height="${C - 4}" rx="3"/>`);
            const tagW = keyLbl.length * 6 + 10;
            out.push(`<rect class="dfo-key-tag-bg" x="${p.x + (C - tagW) / 2}" y="${p.y + C - 16}" width="${tagW}" height="13" rx="3"/>`);
            out.push(`<text class="dfo-key-tag" x="${p.x + C / 2}" y="${p.y + C - 6}" text-anchor="middle">${esc(keyLbl)}</text>`);
        }

        // Bottom-left: loot dot.
        if (sniffLoot) {
            out.push(`<circle class="dfo-extra" cx="${p.x + 8}" cy="${p.y + C - 8}" r="4"><title>Sniff spot #${c}: ${esc(sniffLoot)}</title></circle>`);
        }
        // Bottom-right: sign badge.
        if (hasSign) {
            out.push(signBadgeSvg(p.x, p.y, c));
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
        const isSel = selectedNode?.kind === 'room' && selectedNode.room === r.id;
        const imgUri = roomPictures ? roomPictures[r.slot] : '';
        out.push(`<g class="dfo-room-tile${isSel ? ' is-sel' : ''}" data-dfo-room="${r.id}" data-dfo-room-slot="${r.slot}">`);
        out.push(`<title>${esc(r.label)} (Room ${r.sublabel}, exit #${r.exitTo}) — click to inspect in Room</title>`);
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
        if (toggles.roomNums) {
            const exNum = String(r.exitTo);
            const exW = Math.max(15, exNum.length * 6 + 2);
            out.push(`<rect class="dfo-room-exit-bg" x="${r.x + r.w - exW - 1}" y="${r.y + 2}" width="${exW}" height="13" rx="2"/>`);
            out.push(`<text class="dfo-room-exit-num" x="${r.x + r.w - 1 - exW / 2}" y="${r.y + 12}" text-anchor="middle">${exNum}</text>`);
        }
        out.push('</g>');
    };
    for (const r of proj.rooms) drawRoomTile(r);

    // Alternate longer paths through loops (Foot mode only; nonsensical in OOB-only mode).
    if (toggles.altRoutes && showFoot && mazeView.altRoutes) {
        for (const r of mazeView.altRoutes) {
            if (r.length < 2) continue;
            const pts = r.map((c) => {
                const p = proj.cellPos(c);
                return `${p.x + C / 2},${p.y + C / 2}`;
            }).join(' ');
            out.push(`<polyline class="dfo-route-alt" points="${pts}"/>`);
        }
    }

    const bothActive = showFoot && showOob && footRoute.reachable && Boolean(oobRoute && oobRoute.reachable);
    const footOffset: [number, number] = bothActive ? [-3.5, -3.5] : [0, 0];
    const oobOffset: [number, number] = bothActive ? [3.5, 3.5] : [0, 0];

    // Fastest route by foot.
    if (showFoot && footRoute.reachable && footRoute.hops.length > 0) {
        out.push(...renderRouteHops(proj, footRoute.hops, 'dfo-route', 'dfo-arrow-wing', 'dfo-arrow-foot-dir', footOffset));
    }

    // Fastest route with OOB.
    if (showOob && oobRoute && oobRoute.reachable && oobRoute.hops.length > 0) {
        out.push(...renderRouteHops(proj, oobRoute.hops, 'dfo-map-oob-line', 'dfo-arrow-wing', 'dfo-arrow-oob-dir', oobOffset));
    }

    // Synced step-through indicator: highlights current `from` location + direction arrow to `to`.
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
    if (toggles.owls) {
        for (const c of owls) {
            const p = proj.cells.get(c);
            if (!p) continue;
            out.push(owlBadgeSvg(p.x, p.y));
        }
    }

    // Boy start marker at route start.
    const activeStartRoute = showFoot && footRoute.reachable ? footRoute : (oobRoute && oobRoute.reachable ? oobRoute : footRoute);
    const startPortal = activeStartRoute.hops.length ? activeStartRoute.hops[0].roomPortal : undefined;
    const [bx, by] = proj.nodeCenter(solver.start, startPortal);
    out.push('<g class="dfo-boy-marker">');
    out.push(`<title>Route start: ${esc(mapNodeLabel(solver.start))}</title>`);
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

    const enterEx = maze.exits.find((e) => e.label === 'entrance');
    const dblEx = maze.exits.find((e) => e.label === 'doubles');
    const brgEx = maze.exits.find((e) => e.label === 'bridge');
    const bossEx = maze.exits.find((e) => e.label === 'boss');

    const wfLbl = enterEx ? `Waterfall #${enterEx.to}` : 'Waterfall';
    const dblLbl = dblEx && brgEx ? `Doubles #${dblEx.to}/#${brgEx.to}` : dblEx ? `Doubles #${dblEx.to}` : 'Doubles';
    const bossLbl = bossEx ? `Timberdrake #${bossEx.to}` : 'Timberdrake';

    const defs: Record<TodoStopId, { label: string; node: MapNode; optChecked: boolean; absent?: boolean }> = {
        waterfall: { label: wfLbl, node: { kind: 'room', room: 'waterfall' }, optChecked: solver.visitWaterfall },
        alchemist: { label: 'Alchemist #95', node: { kind: 'cell', cell: KEY_CELLS.alchemist }, optChecked: solver.visitAlchemist, absent: !hasAlch },
        doubles: { label: dblLbl, node: { kind: 'room', room: 'doubles' }, optChecked: solver.visitDoubles },
        oglin: { label: 'Oglin #155', node: { kind: 'cell', cell: KEY_CELLS.oglin }, optChecked: solver.visitOglin, absent: !hasOglin },
        timberdrake: { label: bossLbl, node: { kind: 'room', room: 'timberdrake' }, optChecked: solver.visitTimberdrake },
    };

    const order: TodoStopId[] = reverseMode
        ? ['timberdrake', 'oglin', 'doubles', 'alchemist', 'waterfall']
        : ['waterfall', 'alchemist', 'doubles', 'oglin', 'timberdrake'];

    return order.map((id) => {
        const d = defs[id];
        if (mapNodeEquals(solver.start, d.node) || mapNodeEquals(solver.goal, d.node)) {
            return { id, label: d.label, checked: true, mandatory: true };
        }
        if (d.absent) {
            return { id, label: d.label, checked: false, mandatory: true };
        }
        if (id === 'doubles' && footCrossesParts && routeDisplay === 'foot') {
            return { id, label: d.label, checked: true, mandatory: true };
        }
        return { id, label: d.label, checked: d.optChecked, mandatory: false };
    });
}

/** Slim floating side overlay inside the center map stage (Animations-style grouped controls). */
export function renderStageOverlay(opts: {
    maze: Maze;
    solver: SolverUiState;
    reverseMode: boolean;
    routeDisplay: RouteDisplayMode;
}): string {
    const { maze, solver, reverseMode, routeDisplay } = opts;
    const todos = buildChronologicalTodo({ maze, solver, reverseMode, routeDisplay });
    const todoHtml = todos.map((t) => (
        `<label class="dfo-todo-item${t.mandatory ? ' is-mandatory' : ''}" title="${esc(t.label)}">` +
        `<input type="checkbox" class="dfo-todo-box" data-dfo-todo="${t.id}"${t.checked ? ' checked' : ''}${t.mandatory ? ' disabled' : ''}>` +
        `<span class="dfo-todo-label">${esc(t.label)}</span>` +
        '</label>'
    )).join('');

    return (
        '<div class="dfo-ov-group">' +
        '<div class="dfo-ov-title">Route Stops</div>' +
        `<div class="dfo-todo-list">${todoHtml}</div>` +
        '</div>' +
        '<div class="dfo-ov-group">' +
        '<label class="dfo-switch-row dfo-ov-switch" title="Start at Timberdrake and route backward to Waterfall.">' +
        '<span class="dfo-switch-txt"><span class="dfo-switch-title">Reverse mode</span></span>' +
        `<input class="dfo-switch" type="checkbox" id="dfo-reverse"${reverseMode ? ' checked' : ''}>` +
        '</label>' +
        '</div>' +
        '<div class="dfo-ov-group">' +
        '<div class="dfo-ov-wings-row">' +
        '<span class="dfo-ov-title">Wings</span>' +
        '<div class="dfo-stepper" role="group" aria-label="Wings count">' +
        `<button type="button" class="dfo-step-btn" data-dfo-wings-delta="-1"${solver.wings <= 0 ? ' disabled' : ''} aria-label="Decrease wings">−</button>` +
        `<span class="dfo-step-val" id="dfo-wings-val">${solver.wings}</span>` +
        `<button type="button" class="dfo-step-btn" data-dfo-wings-delta="1"${solver.wings >= 6 ? ' disabled' : ''} aria-label="Increase wings">+</button>` +
        '</div>' +
        '</div>' +
        '</div>'
    );
}
