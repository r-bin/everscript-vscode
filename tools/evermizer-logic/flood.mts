// Inside one room: from each entrance, which exits and checks the Boy reaches on foot, and which
// tokens he needs on the way (docs/door-randomizer/evermizer-logic.md §4.1–4.2, "the room matrix").
//
// A breadth-first walk over the room's collision grid with the engine's own passability
// ($90:9DE8, maps/collision.ts) and planes (a tile that holds no plane hands the Boy its plane).
// Blockers a token removes:
//   cut       cuttable grass: metatiles in the room's swap table are solid; cut, a tile takes the
//             collision word of the metatile it is swapped to (docs/map-format/cuttable_grass_mechanics.md)
//   levitate  the tile under a spawned STONE / STONE_ROUND and its 8 neighbours (inferred from the
//             entity's name and where it stands; not yet proven by a walk)
// Not modelled: Revealer bridges (REVEALER_TARGET_ENTITY: noted per room), scripted doors and gates,
// ledges you can only drop down, slopes as half tiles (any tile not fully solid is walkable; moves are
// 4-way: two slopes touching at a corner meet at their solid halves in the rooms checked).

import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Rect, Spot } from './types.mts';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const maps = require(join(ROOT, 'dist/games/evermore/maps'));
const col = require(join(ROOT, 'dist/games/evermore/maps/collision'));
const model = require(join(ROOT, 'dist/games/evermore/script-model'));

export type Token = 'cut' | 'levitate';
export const TOKEN_SETS: Token[][] = [[], ['cut'], ['levitate'], ['cut', 'levitate']];

/** What a target needs from one entrance: the smallest token sets that reach it; empty = not on foot. */
export type Need = Token[][];

export interface Target { key: string; rect?: Rect | null; spot?: Spot | null }

export interface RoomFacts {
    grass: number;
    stones: number;
    revealer: number;
    /** Grid size used for the walk, after the padding. */
    width: number;
    height: number;
}

interface Grid { cw: number[][]; width: number; height: number; blocked: Map<string, Token>; cut: Map<string, number> }

/** The room's grid without its padding (trailing columns and rows that hold one word throughout). */
function gridOf(bytes: Uint8Array, room: number): { grid: Grid; facts: RoomFacts } {
    const d = maps.decodeRoom(bytes, room);
    const cw: number[][] = d.collisionWords;
    let height = cw.length;
    let width = cw[0]?.length ?? 0;
    const uniform = (ws: number[]): boolean => ws.every((w) => w === ws[0]);
    while (width > 1 && uniform(cw.slice(0, height).map((row) => row[width - 1]))) width--;
    while (height > 1 && uniform(cw[height - 1].slice(0, width))) height--;
    const blocked = new Map<string, Token>();
    // Cut grass: the collision word of the metatile the swap table stamps in its place.
    const cut = new Map<string, number>();
    for (const [x, y] of d.cuttableGrass.tiles as Array<[number, number]>) {
        const to = d.cuttableGrass.table.swaps.get(d.layer1MetatileIds[y][x]);
        const target = Array.isArray(to) ? to[to.length - 1] : to;
        const word = typeof target === 'number' ? d.metatileSlices.collision[(target - d.baseMetatile) >> 3] : undefined;
        cut.set(`${x},${y}`, word ?? 0);
    }
    const m = model.buildRoomScriptModel(bytes, room);
    const spawns = [m.enter, ...m.stepOn, ...m.bTrigger].flatMap((s: { spawns: never[] }) => s.spawns) as Array<{ name: string; x: number | null; y: number | null }>;
    let stones = 0;
    for (const s of spawns) {
        if (!/^STONE(_ROUND)?$/.test(s.name) || s.x === null || s.y === null) continue;
        stones++;
        const tx = s.x >> 1, ty = s.y >> 1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!blocked.has(`${tx + dx},${ty + dy}`)) blocked.set(`${tx + dx},${ty + dy}`, 'levitate');
    }
    const revealer = spawns.filter((s) => s.name === 'REVEALER_TARGET_ENTITY').length;
    return { grid: { cw, width, height, blocked, cut }, facts: { grass: d.cuttableGrass.tiles.length, stones, revealer, width, height } };
}

/** Every tile the Boy reaches from a start tile with these tokens. */
function reach(g: Grid, start: Spot, tokens: Token[]): Set<string> {
    const seen = new Set<string>();
    const tiles = new Set<string>();
    const q: Array<[number, number, number]> = [];
    const startCw = g.cw[start.y]?.[start.x] ?? 0;
    const planes = col.holdsPlane(startCw) ? [0, 1, 2, 3] : [col.tilePlane(startCw)];
    for (const p of planes) { q.push([start.x, start.y, p]); seen.add(`${start.x},${start.y},${p}`); }
    tiles.add(`${start.x},${start.y}`);
    while (q.length) {
        const [x, y, plane] = q.shift()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= g.width || ny >= g.height) continue;
            const need = g.blocked.get(`${nx},${ny}`);
            if (need && !tokens.includes(need)) continue;
            const grass = g.cut.get(`${nx},${ny}`);
            if (grass !== undefined && !tokens.includes('cut')) continue;
            const cw = grass ?? g.cw[ny][nx];
            if (col.passability(cw, plane, 'boy') === col.SOLID) continue;
            const np = col.holdsPlane(cw) ? plane : col.tilePlane(cw);
            const k = `${nx},${ny},${np}`;
            if (seen.has(k)) continue;
            seen.add(k);
            tiles.add(`${nx},${ny}`);
            q.push([nx, ny, np]);
        }
    }
    return tiles;
}

function hits(tiles: Set<string>, t: Target): boolean {
    if (t.rect) {
        for (let y = t.rect.y1 - 1; y <= t.rect.y2 + 1; y++) for (let x = t.rect.x1 - 1; x <= t.rect.x2 + 1; x++) if (tiles.has(`${x},${y}`)) return true;
        return false;
    }
    if (t.spot) {
        for (let y = t.spot.y - 2; y <= t.spot.y + 2; y++) for (let x = t.spot.x - 2; x <= t.spot.x + 2; x++) if (tiles.has(`${x},${y}`)) return true;
        return false;
    }
    return true; // no place in the room (an enter-script gift, a scripted boss): on entering
}

/** The smallest token sets among those that reach the target. */
function minimal(sets: Token[][]): Need {
    return sets.filter((s) => !sets.some((o) => o !== s && o.length < s.length && o.every((t) => s.includes(t))));
}

/** For each entrance, what each target needs. */
export function roomMatrix(bytes: Uint8Array, room: number, entrances: Array<{ key: string; spot: Spot }>, targets: Target[]): { facts: RoomFacts; needs: Map<string, Map<string, Need>> } {
    const { grid, facts } = gridOf(bytes, room);
    const needs = new Map<string, Map<string, Need>>();
    for (const e of entrances) {
        const reached = TOKEN_SETS.map((set) => [set, reach(grid, e.spot, set)] as const);
        const row = new Map<string, Need>();
        for (const t of targets) row.set(t.key, minimal(reached.filter(([, tiles]) => hits(tiles, t)).map(([set]) => set)));
        needs.set(e.key, row);
    }
    return { facts, needs };
}
