// Ownership: Dark Forest map projections (In-Game connected, 1:1 Compact, 1:1 Exact)
// and placement of connected room squares (Waterfall 0x21, Doubles 0x1F, Timberdrake 0x20).
// Pure TypeScript: zero ROM/VS Code/DOM dependencies.

import type { Maze, Side } from './maze';
import { interForestSummary } from './oob';
import type { MapNode, PortalLabel, SpecialRoomId } from './route-solver';

export type ProjectionMode = 'ingame' | 'compact' | 'exact';
export type RoomSlot = 'waterfall' | 'doubles' | 'bridge' | 'timberdrake';

export interface RoomPictures {
    waterfall: string;
    doubles: string;
    bridge: string;
    timberdrake: string;
}

export interface BoySpritePicture {
    uri: string;
    w: number;
    h: number;
    ox: number;
    oy: number;
}

export const MAP_CELL_PX = 52;

export interface RoomPlacement {
    id: SpecialRoomId;
    slot: RoomSlot;
    label: string;
    sublabel: string;
    x: number;
    y: number;
    w: number;
    h: number;
    exitCell: number;
    exitSide: Side;
}

export interface GapBand {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
}

export interface MazeProjection {
    mode: ProjectionMode;
    cellSize: number;
    width: number;
    height: number;
    showRuler: boolean;
    rulerX: number;
    rulerY: number;
    gridX: number;
    gridY: number;
    minRow: number;
    maxRow: number;
    rowY: Map<number, number>;
    emptyGridRows: number[];
    gapBand: GapBand | null;
    cells: Map<number, { x: number; y: number }>;
    rooms: RoomPlacement[];
    cellPos(cell: number): { x: number; y: number };
    nodeCenter(node: MapNode, portalHint?: PortalLabel): [number, number];
    hitTest(svgX: number, svgY: number): MapNode | null;
}

const rowOf = (cell: number): number => Math.floor(cell / 10);
const colOf = (cell: number): number => cell - rowOf(cell) * 10;

const STEP_XY: Record<Side, [number, number]> = {
    N: [0, -1],
    S: [0, 1],
    E: [1, 0],
    W: [-1, 0],
};

function computeInGameProjection(maze: Maze, extraCells: number[]): MazeProjection {
    const C = MAP_CELL_PX;
    const PAD = 44;

    const p1Cells = [...maze.cells.keys()].filter((c) => c < 140);
    const p2Cells = [...maze.cells.keys()].filter((c) => c >= 140);

    const enter = maze.exits.find((e) => e.label === 'entrance');
    const doubles = maze.exits.find((e) => e.label === 'doubles');
    const bridge = maze.exits.find((e) => e.label === 'bridge');
    const boss = maze.exits.find((e) => e.label === 'boss');

    const p1MaxCol = p1Cells.length ? Math.max(...p1Cells.map(colOf)) : 8;
    const dColIdx = doubles ? colOf(doubles.cell) : p1MaxCol;
    const dRowIdx = doubles ? rowOf(doubles.cell) : 11;
    const bColIdx = bridge ? colOf(bridge.cell) : 0;
    const bRowIdx = bridge ? rowOf(bridge.cell) : 17;

    // Place Doubles square immediately east of doubles.cell, and align bridge.cell immediately east of Doubles.
    const doublesSquareCol = dColIdx + 1;
    const p2StartCol = Math.max(doublesSquareCol + 1, p1MaxCol + 1);
    const dCol = p2StartCol - bColIdx;
    const dRow = dRowIdx - bRowIdx;

    const rawCellPos = (cell: number): { x: number; y: number } => {
        const r = rowOf(cell);
        const c = colOf(cell);
        if (cell >= 140) return { x: (c + dCol) * C, y: (r + dRow) * C };
        return { x: c * C, y: r * C };
    };

    const rawRooms: RoomPlacement[] = [];
    if (enter) {
        const p = rawCellPos(enter.cell);
        const [dx, dy] = STEP_XY[enter.side];
        rawRooms.push({
            id: 'waterfall',
            slot: 'waterfall',
            label: 'Waterfall',
            sublabel: '0x21',
            x: p.x + dx * C,
            y: p.y + dy * C,
            w: C,
            h: C,
            exitCell: enter.cell,
            exitSide: enter.side,
        });
    }
    if (doubles) {
        const p = rawCellPos(doubles.cell);
        const spanW = Math.max(1, p2StartCol - doublesSquareCol) * C;
        rawRooms.push({
            id: 'doubles',
            slot: 'doubles',
            label: 'Doubles',
            sublabel: '0x1F',
            x: p.x + C,
            y: p.y,
            w: spanW,
            h: C,
            exitCell: doubles.cell,
            exitSide: doubles.side,
        });
    }
    if (boss) {
        const p = rawCellPos(boss.cell);
        const [dx, dy] = STEP_XY[boss.side];
        rawRooms.push({
            id: 'timberdrake',
            slot: 'timberdrake',
            label: 'Timberdrake',
            sublabel: '0x20',
            x: p.x + dx * C,
            y: p.y + dy * C,
            w: C,
            h: C,
            exitCell: boss.cell,
            exitSide: boss.side,
        });
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const includeRect = (x: number, y: number, w: number, h: number): void => {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + w);
        maxY = Math.max(maxY, y + h);
    };
    for (const c of maze.cells.keys()) {
        const p = rawCellPos(c);
        includeRect(p.x, p.y, C, C);
    }
    for (const c of extraCells) {
        const p = rawCellPos(c);
        includeRect(p.x, p.y, C, C);
    }
    for (const r of rawRooms) includeRect(r.x, r.y, r.w, r.h);

    if (!Number.isFinite(minX)) {
        minX = 0; minY = 0; maxX = C * 10; maxY = C * 10;
    }

    const offX = PAD - minX;
    const offY = PAD - minY;
    const cells = new Map<number, { x: number; y: number }>();
    for (const c of maze.cells.keys()) {
        const p = rawCellPos(c);
        cells.set(c, { x: p.x + offX, y: p.y + offY });
    }
    const rooms = rawRooms.map((r) => ({ ...r, x: r.x + offX, y: r.y + offY }));
    const cellPos = (cell: number) => {
        const p = rawCellPos(cell);
        return { x: p.x + offX, y: p.y + offY };
    };

    const width = Math.max(300, maxX - minX + PAD * 2);
    const height = Math.max(240, maxY - minY + PAD * 2);

    return {
        mode: 'ingame',
        cellSize: C,
        width,
        height,
        showRuler: false,
        rulerX: 0,
        rulerY: 0,
        gridX: offX,
        gridY: offY,
        minRow: 0,
        maxRow: p2Cells.length ? Math.max(...p2Cells.map(rowOf)) : 18,
        rowY: new Map(),
        emptyGridRows: [],
        gapBand: null,
        cells,
        rooms,
        cellPos,
        nodeCenter: (node, portalHint) => nodeCenterImpl(rooms, cellPos, node, portalHint),
        hitTest: (sx, sy) => hitTestImpl(rooms, cells, C, sx, sy),
    };
}

function computeGridProjection(maze: Maze, mode: 'compact' | 'exact', extraCells: number[]): MazeProjection {
    const C = MAP_CELL_PX;
    const RULER_W = 36;
    const TOP_RULER = 26;
    const LEFT_PAD = 20;
    const BRIDGE_GAP = 14;
    const TOP_PAD = 18;
    const WATERFALL_GAP = 8;
    const RIGHT_PAD = 120;
    const BOT_PAD = 28;

    const gridX = LEFT_PAD + C + BRIDGE_GAP + RULER_W;
    const rulerX = gridX - RULER_W;
    const rulerY = TOP_PAD + C + WATERFALL_GAP;
    const gridY = rulerY + TOP_RULER;

    const summary = interForestSummary(maze);
    const mazeRows = [...maze.cells.keys()].map(rowOf);
    const allRows = [...mazeRows, ...extraCells.map(rowOf)];
    const minRow = Math.min(0, ...allRows);
    const maxRow = Math.max(0, ...allRows);

    const hasGap = summary.emptyRows > 0;
    const gapStart = summary.emptyStartRow;
    const gapEnd = summary.emptyEndRow;

    const rowY = new Map<number, number>();
    const emptyGridRows: number[] = [];
    let curY = gridY;
    let collapsedGapY = -1;

    for (let r = minRow; r <= maxRow; r++) {
        if (mode === 'compact' && hasGap && r >= gapStart && r <= gapEnd) {
            if (r === gapStart) {
                collapsedGapY = curY;
                curY += C;
            }
            rowY.set(r, collapsedGapY);
        } else {
            rowY.set(r, curY);
            if (!hasGap || r < gapStart || r > gapEnd || mode === 'exact') {
                emptyGridRows.push(r);
            }
            curY += C;
        }
    }

    const cellPos = (cell: number): { x: number; y: number } => {
        const r = rowOf(cell);
        const c = colOf(cell);
        const y = rowY.get(r) ?? (r < minRow ? gridY + (r - minRow) * C : curY + (r - maxRow - 1) * C);
        return { x: gridX + c * C, y };
    };

    const cells = new Map<number, { x: number; y: number }>();
    for (const c of maze.cells.keys()) cells.set(c, cellPos(c));

    const enter = maze.exits.find((e) => e.label === 'entrance');
    const doubles = maze.exits.find((e) => e.label === 'doubles');
    const bridge = maze.exits.find((e) => e.label === 'bridge');
    const boss = maze.exits.find((e) => e.label === 'boss');

    const rooms: RoomPlacement[] = [];
    if (enter) {
        const ep = cellPos(enter.cell);
        rooms.push({
            id: 'waterfall',
            slot: 'waterfall',
            label: 'Waterfall',
            sublabel: '0x21',
            x: ep.x,
            y: TOP_PAD,
            w: C,
            h: C,
            exitCell: enter.cell,
            exitSide: enter.side,
        });
    }
    if (doubles) {
        const dp = cellPos(doubles.cell);
        rooms.push({
            id: 'doubles',
            slot: 'doubles',
            label: 'Doubles',
            sublabel: '0x1F',
            x: dp.x + C,
            y: dp.y,
            w: C,
            h: C,
            exitCell: doubles.cell,
            exitSide: doubles.side,
        });
    }
    if (bridge) {
        const bp = cellPos(bridge.cell);
        rooms.push({
            id: 'doubles',
            slot: 'bridge',
            label: 'Bridge',
            sublabel: '0x1F',
            x: LEFT_PAD,
            y: bp.y,
            w: C,
            h: C,
            exitCell: bridge.cell,
            exitSide: bridge.side,
        });
    }

    let timberCol = -1;
    let timberY = -1;
    if (boss) {
        const bPos = cellPos(boss.cell);
        const bossRow = rowOf(boss.cell);
        timberCol = colOf(boss.cell);
        timberY = mode === 'compact' && collapsedGapY >= 0
            ? collapsedGapY
            : (rowY.get(bossRow - 1) ?? (bPos.y - C));
        rooms.push({
            id: 'timberdrake',
            slot: 'timberdrake',
            label: 'Timberdrake',
            sublabel: '0x20',
            x: bPos.x,
            y: timberY,
            w: C,
            h: C,
            exitCell: boss.cell,
            exitSide: boss.side,
        });
    }

    // Place the inter-forest gap band where it never overlaps the Timberdrake square.
    let gapBand: GapBand | null = null;
    if (hasGap) {
        const spanTxt = summary.emptyRows === 1
            ? `Row ${gapStart * 10}–${gapStart * 10 + 9}`
            : `Rows ${gapStart * 10}–${gapEnd * 10 + 9}`;
        const distTxt = summary.doublesToBridgeCells !== null
            ? ` · Δ+${summary.doublesToBridgeCells} (${summary.doublesToBridgeRows} rows, M ${summary.doublesToBridgeManhattan})`
            : '';
        const label = `Forest Gap · ${spanTxt}${distTxt}`;

        if (mode === 'exact' && summary.emptyRows > 1) {
            const gy = (rowY.get(gapStart) ?? gridY) + 4;
            const gh = Math.max(24, (summary.emptyRows - 1) * C - 8);
            gapBand = { x: gridX, y: gy, w: 10 * C, h: gh, label };
        } else {
            const bandY = (collapsedGapY >= 0 ? collapsedGapY : (rowY.get(gapStart) ?? gridY)) + 4;
            const bandH = C - 8;
            if (timberCol >= 0 && Math.abs(bandY - 4 - timberY) < C) {
                const leftCols = Math.max(0, timberCol);
                const rightCols = Math.max(0, 9 - timberCol);
                if (leftCols >= rightCols && leftCols > 0) {
                    gapBand = { x: gridX, y: bandY, w: leftCols * C - 4, h: bandH, label };
                } else if (rightCols > 0) {
                    gapBand = { x: gridX + (timberCol + 1) * C + 4, y: bandY, w: rightCols * C - 4, h: bandH, label };
                }
            } else {
                gapBand = { x: gridX, y: bandY, w: 10 * C, h: bandH, label };
            }
        }
    }

    const width = gridX + 10 * C + RIGHT_PAD;
    const height = curY + BOT_PAD;

    return {
        mode,
        cellSize: C,
        width,
        height,
        showRuler: true,
        rulerX,
        rulerY,
        gridX,
        gridY,
        minRow,
        maxRow,
        rowY,
        emptyGridRows,
        gapBand,
        cells,
        rooms,
        cellPos,
        nodeCenter: (node, portalHint) => nodeCenterImpl(rooms, cellPos, node, portalHint),
        hitTest: (sx, sy) => hitTestImpl(rooms, cells, C, sx, sy),
    };
}

function nodeCenterImpl(
    rooms: RoomPlacement[],
    cellPos: (cell: number) => { x: number; y: number },
    node: MapNode,
    portalHint?: PortalLabel,
): [number, number] {
    if (node.kind === 'cell') {
        const p = cellPos(node.cell);
        return [p.x + MAP_CELL_PX / 2, p.y + MAP_CELL_PX / 2];
    }
    if (node.room === 'doubles') {
        const preferred = portalHint === 'bridge'
            ? rooms.find((r) => r.slot === 'bridge')
            : rooms.find((r) => r.slot === 'doubles');
        const r = preferred ?? rooms.find((x) => x.id === 'doubles');
        if (r) return [r.x + r.w / 2, r.y + r.h / 2];
    }
    const r = rooms.find((x) => x.id === node.room);
    if (r) return [r.x + r.w / 2, r.y + r.h / 2];
    return [0, 0];
}

function hitTestImpl(
    rooms: RoomPlacement[],
    cells: Map<number, { x: number; y: number }>,
    cellSize: number,
    sx: number,
    sy: number,
): MapNode | null {
    for (const r of rooms) {
        if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) {
            return { kind: 'room', room: r.id };
        }
    }
    for (const [c, p] of cells) {
        if (sx >= p.x && sx <= p.x + cellSize && sy >= p.y && sy <= p.y + cellSize) {
            return { kind: 'cell', cell: c };
        }
    }
    return null;
}

export function computeProjection(
    maze: Maze,
    mode: ProjectionMode,
    extraCells: number[] = [],
): MazeProjection {
    if (mode === 'ingame') return computeInGameProjection(maze, extraCells);
    return computeGridProjection(maze, mode, extraCells);
}
