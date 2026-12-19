// Ownership: pure per-graphic tilemap word statistics (mirroring, priority bit 13,
// layer share) and Section 3 object-state graphic discovery for the vanilla index.
// Split out of vanilla-index.ts to stay under the 400-line file limit.

import { RoomData } from './room';
import { metatileIndex } from './metatiles';
import { parseObjectStamp } from './object-stamps';

/** Tilemap word flip & priority counts for one graphic across vanilla rooms. */
export interface TileWordStats {
    /** `[normal, H, V, HV]` from bits 14 (`0x4000`) and 15 (`0x8000`). */
    flips: [number, number, number, number];
    /** Placements with tilemap priority bit 13 (`0x2000`) set. */
    p1: number;
    /** Placements with tilemap priority bit 13 (`0x2000`) clear. */
    p0: number;
}

/** Tally flip bits (14/15) and priority bit (13) of one tilemap word for `graphic`. */
export function noteWordStats(
    into: Map<number, TileWordStats>,
    graphic: number,
    word: number,
    uses: number,
): void {
    let s = into.get(graphic);
    if (!s) {
        s = { flips: [0, 0, 0, 0], p1: 0, p0: 0 };
        into.set(graphic, s);
    }
    const fl = ((word & 0x4000) ? 1 : 0) | ((word & 0x8000) ? 2 : 0);
    s.flips[fl] += uses;
    if ((word & 0x2000) !== 0) s.p1 += uses;
    else s.p0 += uses;
}

/**
 * Record every graphic revealed by a room's Section 3 object-state XOR deltas.
 *
 * Each object walks its own state transitions cumulatively from the base grid
 * (same rule as `applyObjectStates`), so a graphic that never appears in the
 * initial room grid (e.g. Podunk's marquee tiles) is counted as used in-game.
 */
export function noteObjectStateGraphics(
    rom: Uint8Array,
    room: RoomData,
    tileIds: number[],
    charIndexToSlot: (c: number) => number,
    blankCanopy: number,
    into: Map<number, number>,
): void {
    const objects = room.objects;
    if (!objects || !objects.length) return;
    const wTiles = room.header.widthTiles;
    const hTiles = room.header.heightTiles;
    const { layer1, layer2 } = room.metatileSlices;

    for (const obj of objects) {
        if (!obj.states.length) continue;
        const meta = room.layer1MetatileIds.map((r) => r.slice());
        for (const st of obj.states) {
            const stamp = parseObjectStamp(rom, room.objectArea, st.metatileId);
            if (!stamp.valid) continue;
            for (let k = 0; k < stamp.deltas.length; k++) {
                const d = stamp.deltas[k];
                if (d === null) continue;
                const tx = st.tileX + (k % stamp.tw);
                const ty = st.tileY + Math.floor(k / stamp.tw);
                if (tx < 0 || ty < 0 || tx >= wTiles || ty >= hTiles) continue;
                meta[ty][tx] ^= d;
                const mi = metatileIndex(room, meta[ty][tx]);
                if (mi < 0 || mi >= room.metatileCount) continue;
                const w1 = layer1[mi] || 0;
                const w2 = layer2[mi] || 0;
                if (w1 !== blankCanopy) {
                    const g1 = tileIds[charIndexToSlot(w1 & 0x3ff)];
                    if (g1 !== undefined) into.set(g1, (into.get(g1) || 0) + 1);
                }
                const g2 = tileIds[charIndexToSlot(w2 & 0x3ff)];
                if (g2 !== undefined) into.set(g2, (into.get(g2) || 0) + 1);
            }
        }
    }
}

function rankPairs(entries: Array<[number, number]>): Array<[number, number]> {
    const total = entries.reduce((sum, [, n]) => sum + n, 0);
    if (!total) return [];
    return entries
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([code, n]) => [code, Math.round((n * 100) / total)] as [number, number])
        .filter(([, pct]) => pct > 0);
}

/** Mirroring distribution: `[code, pct]` sorted desc (`0`=normal, `1`=H, `2`=V, `3`=HV). */
export function flipDistribution(stats: TileWordStats | undefined): Array<[number, number]> {
    if (!stats) return [];
    return rankPairs([[0, stats.flips[0]], [1, stats.flips[1]], [2, stats.flips[2]], [3, stats.flips[3]]]);
}

/** Priority distribution: `[code, pct]` sorted desc (`1`=P1 bit 13 set, `0`=P0 clear). */
export function priorityDistribution(stats: TileWordStats | undefined): Array<[number, number]> {
    if (!stats) return [];
    return rankPairs([[1, stats.p1], [0, stats.p0]]);
}

/** Layer distribution: `[code, pct]` sorted desc (`0`=FG/canopy, `1`=BG/terrain). */
export function layerDistribution(seen: { canopy: number; terrain: number } | undefined): Array<[number, number]> {
    if (!seen) return [];
    return rankPairs([[0, seen.canopy], [1, seen.terrain]]);
}
