// Ownership: what the 126 vanilla rooms already answer about a graphic —
// which tile family it is drawn in, and what collision sits under it. Pure.
//
// The ROM is a labelled training set. Asking "which family does graphic 4191
// belong to" is not a guess: 126 rooms placed it 779698 times between them,
// and the answer is a count. This module does that one pass and caches it.
//
// See docs/map-format/building-a-room-from-a-picture.md §2. Questions asked of the index are
// ./vanilla-queries, relationships between graphics ./vanilla-related.

import { RoomData, decodeRoom } from './room';
import { MAX_ROOMS } from './rom';
import { metatileTable, metatileIndex } from './metatiles';
import {
    DirectionalAdjacency, DirectionalTally, ResolvedCell,
    newDirectionalTally, walkResolvedGrid, compactDirectional,
} from './vanilla-adjacency';
import { GrassCounts, noteGrass } from './vanilla-grass';
import { StairsTally, noteStairsCell, compactStairs } from './vanilla-stairs';
import { Animation, AnimationIndex, noteAnimations, compactAnimations } from './vanilla-animation';
import { TileWordStats, noteWordStats, noteObjectStateGraphics } from './vanilla-tile-stats';

export interface MetatileCombo {
    /** Partner graphic id on the opposite layer. */
    partner: number;
    /** Dominant family id of the partner graphic in that metatile. */
    partnerFamily: number;
    /** Whether `partner` sits on layer 1 ('fg') or layer 2 ('bg'). */
    role: 'fg' | 'bg';
    /** Collision shape code (0..15) or stairs code (0x101..0x103). */
    shape: number;
    /** Total grid placements across vanilla rooms. */
    uses: number;
}

/** One observed pairing, with how many grid cells attest to it. */
export interface Attestation<T> {
    value: T;
    /** Placements — grid cells, not dictionary entries. */
    uses: number;
}

export interface VanillaIndex {
    /** Graphic id -> the families it is drawn in, most-placed first. */
    families: Map<number, Attestation<number>[]>;
    /** Family id -> the graphics drawn in it, most-placed first. */
    graphics: Map<number, Attestation<number>[]>;
    /** Family id -> the rooms that list it. */
    rooms: Map<number, number[]>;
    /** Graphic id -> the rooms that draw it, ascending. */
    graphicRooms: Map<number, number[]>;
    /**
     * Graphic id -> how often it is drawn on each layer.
     *
     * A graphic with transparent pixels is usually canopy art — it is
     * meant to have something show through it — but "usually" is a
     * measurement, not a rule, so this counts instead of guessing.
     */
    layers: Map<number, { canopy: number; terrain: number }>;
    /** Terrain graphic id -> the collision words used with it. */
    collisions: Map<number, Attestation<number>[]>;
    /**
     * Canopy graphic id -> the collision words under it, counting only cells
     * whose canopy is real art — not the room's blank canopy word, which
     * sits on most cells and would vote for whatever the floor does.
     */
    canopyCollisions: Map<number, Attestation<number>[]>;
    /**
     * Graphic id -> each graphic drawn beside it -> how many times.
     *
     * Adjacency in the *grid*, not the dictionary: every right- and
     * down-neighbour of every cell, per layer, which covers each edge once.
     * 693078 edges over 49374 distinct pairs. This is what answers "what
     * goes with this tile" — see `relatedGraphics`.
     */
    adjacency: Map<number, Map<number, number>>;
    /**
     * The same edges, kept apart by side and by layer — what the LIKELY
     * NEIGHBORS plus-shape reads (`directionalNeighbours`). Alongside
     * `adjacency`, not instead of it: tile ranking stays undirected.
     */
    directional: DirectionalAdjacency;
    /** Graphic id -> grid cells placed in dual-layer configurations with no overhead canopy (P=1). */
    dualNoCanopy: Map<number, number>;
    /** Non-blank Layer 1 (FG) placements in parallax screens (`effectVariant === 2`). */
    parallaxCanopy: Map<number, number>;
    /** Graphic id -> cell count displayed via Section 3 object-state XOR deltas. */
    objectCells: Map<number, number>;
    /** Graphic id -> cell count participating in Section 4 cuttable grass swaps. */
    grassCells: Map<number, number>;
    /** Graphic id -> separate uncut and cut cell counts from Section 4 grass swaps. */
    grassCounts: Map<number, GrassCounts>;
    /** Graphic id -> tilemap word mirror & priority bit 13 tallies. */
    wordStats: Map<number, TileWordStats>;
    /** Graphic id -> most frequent vanilla metatile partner combinations (up to 7 entries). */
    metatileCombos: Map<number, MetatileCombo[]>;
    /** Graphic id -> grid cells it is drawn in. The Jaccard denominator. */
    cells: Map<number, number>;
    /**
     * Graphic id -> its part in cuttable grass: `GRASS_UNCUT` (1) in a swap
     * record's source metatile, `GRASS_CUT` (2) in what it turns into. Only
     * layers whose word changes count, never the blank canopy left behind.
     */
    grass: Map<number, number>;
    /** Graphic id -> how often it is drawn as stairs, per layer (vanilla-stairs.ts). */
    stairs: StairsTally;
    /** Section 2 animations: frame 0 -> its frames, and later frames -> frame 0 (vanilla-animation.ts). */
    animations: AnimationIndex;
    /**
     * Placed cells per collision geometry code 0..15 (bits 3..0), counting
     * only cells without always-walkable (bit 13), where the nibble is a
     * drift direction instead. Codes vanilla never places read 0 — the
     * Collision tab's "used in vanilla" filter.
     */
    geometry: number[];
    /** How many rooms went into the index. */
    roomCount: number;
    /** Total placements counted. */
    placements: number;
    /** Total adjacency edges counted. */
    edges: number;
}

/**
 * Map a SNES character index to a Block 1 slot.
 *
 * Duplicated from render.ts rather than exported from it, because importing
 * the renderer here would drag CHR decompression into a module that only
 * counts numbers. Two lines, one comment, no pixel work.
 */
function charIndexToSlot(charIdx: number): number {
    return Math.floor(charIdx / 0x20) * 8 + Math.floor((charIdx % 0x20) / 2);
}

/** Bump `key`'s tally for `value` in a nested count map. */
function tally(into: Map<number, Map<number, number>>, key: number, value: number, n: number): void {
    let inner = into.get(key);
    if (!inner) {
        inner = new Map();
        into.set(key, inner);
    }
    inner.set(value, (inner.get(value) || 0) + n);
}

/** Nested counts -> attestation lists, most-placed first. */
function rank(counts: Map<number, Map<number, number>>): Map<number, Attestation<number>[]> {
    const out = new Map<number, Attestation<number>[]>();
    for (const [key, inner] of counts) {
        const list = [...inner].map(([value, uses]) => ({ value, uses }));
        list.sort((a, b) => b.uses - a.uses || a.value - b.value);
        out.set(key, list);
    }
    return out;
}

/**
 * Walk every vanilla room and count what it draws.
 *
 * Only metatiles with `uses > 0` are counted. A dictionary entry the room
 * defines but never places is not evidence of anything — 7591 of the 75203
 * vanilla metatiles are exactly that, and letting them vote would make the
 * index describe the ROM's leftovers rather than its rooms.
 */
export function buildVanillaIndex(rom: Uint8Array): VanillaIndex {
    const famCounts = new Map<number, Map<number, number>>();   // graphic -> family
    const gfxCounts = new Map<number, Map<number, number>>();   // family  -> graphic
    const collCounts = new Map<number, Map<number, number>>();  // graphic -> collision
    const canopyCollCounts = new Map<number, Map<number, number>>(); // canopy graphic -> collision
    const grass = new Map<number, number>();
    const grassCells = new Map<number, number>();
    const grassCounts = new Map<number, GrassCounts>();
    const objectCells = new Map<number, number>();
    const wordStats = new Map<number, TileWordStats>();
    const stairs: StairsTally = new Map();
    const anims = new Map<number, Map<string, Animation>>();
    const rooms = new Map<number, number[]>();
    const graphicRooms = new Map<number, Set<number>>();
    const layers = new Map<number, { canopy: number; terrain: number }>();
    const dualNoCanopy = new Map<number, number>();
    const parallaxCanopy = new Map<number, number>();
    const comboTallies = new Map<number, Map<string, MetatileCombo>>();
    const noteCombo = (g: number, partner: number, partnerFamily: number, role: 'fg' | 'bg', shape: number, uses: number): void => {
        let inner = comboTallies.get(g);
        if (!inner) { inner = new Map(); comboTallies.set(g, inner); }
        const k = partner + ':' + role + ':' + shape;
        const cur = inner.get(k);
        if (cur) cur.uses += uses;
        else inner.set(k, { partner, partnerFamily, role, shape, uses });
    };
    const adjacency = new Map<number, Map<number, number>>();
    const cells = new Map<number, number>();
    const sides = newDirectionalTally();
    const geometry: number[] = new Array(16).fill(0);
    let roomCount = 0;
    let placements = 0;
    let edges = 0;

    for (let id = 0; id < MAX_ROOMS; id++) {
        let room: RoomData;
        try {
            room = decodeRoom(rom, id);
        } catch {
            continue; // a room that will not decode cannot testify
        }
        roomCount += 1;
        const tileIds = room.tilePalette.concat(room.animatedTiles);
        const fams = room.tileFamilies;
        for (const fam of fams) {
            const list = rooms.get(fam);
            if (list) list.push(id);
            else rooms.set(fam, [id]);
        }

        const table = metatileTable(room);
        // The room's blank canopy: its most-placed canopy word, the same rule
        // blank-room.ts's emptyStamp and the editor's editBlankCanopy use.
        const canopyUses = new Map<number, number>();
        for (const m of table) if (m.uses) canopyUses.set(m.layer1, (canopyUses.get(m.layer1) || 0) + m.uses);
        let blankCanopy = -1;
        let blankUses = -1;
        for (const [word, n] of canopyUses) if (n > blankUses) { blankUses = n; blankCanopy = word; }

        for (const m of table) {
            if (!m.uses) continue;
            if (!(m.collision & 0x2000)) geometry[m.collision & 0x0f] += m.uses;
            for (const [which, word] of [[0, m.layer1], [1, m.layer2]] as const) {
                const graphic = tileIds[charIndexToSlot(word & 0x3ff)];
                const pal = (word >> 10) & 0x07;
                // Palette 0 is the HUD's; a background word never selects it,
                // and `tileFamilies[-1]` is not a family.
                if (graphic === undefined || pal < 1) continue;
                const fam = fams[pal - 1];
                if (fam === undefined) continue;
                tally(famCounts, graphic, fam, m.uses);
                tally(gfxCounts, fam, graphic, m.uses);
                let seen = layers.get(graphic);
                if (!seen) { seen = { canopy: 0, terrain: 0 }; layers.set(graphic, seen); }
                if (which === 0) seen.canopy += m.uses;
                else seen.terrain += m.uses;
                if (!(which === 0 && word === blankCanopy)) noteWordStats(wordStats, graphic, word, m.uses);
                const seenIn = graphicRooms.get(graphic);
                if (seenIn) seenIn.add(id);
                else graphicRooms.set(graphic, new Set([id]));
                placements += m.uses;
            }
            // Collision belongs to the stamp, but it is the *terrain* the
            // player is standing on, so that is what it is attributed to.
            const terrain = tileIds[charIndexToSlot(m.layer2 & 0x3ff)];
            if (terrain !== undefined) tally(collCounts, terrain, m.collision, m.uses);
            const canopy = tileIds[charIndexToSlot(m.layer1 & 0x3ff)];
            if (canopy !== undefined && m.layer1 !== blankCanopy) {
                tally(canopyCollCounts, canopy, m.collision, m.uses);
                // Dual-layer metatile with no overhead canopy (P=1: character drawn in front of both layers)
                if ((m.collision & 0x1000) !== 0) {
                    dualNoCanopy.set(canopy, (dualNoCanopy.get(canopy) || 0) + m.uses);
                    if (terrain !== undefined) dualNoCanopy.set(terrain, (dualNoCanopy.get(terrain) || 0) + m.uses);
                }
                if (room.header.effectVariant === 2) {
                    parallaxCanopy.set(canopy, (parallaxCanopy.get(canopy) || 0) + m.uses);
                }
                if (terrain !== undefined) {
                    const cw = m.collision;
                    const shape = (cw & 0x2000) && (cw & 0x0f) <= 2
                        ? 0x100 + ((cw & 0x0f) === 0 ? 3 : (cw & 0x0f))
                        : (cw & 0x2000 ? 0 : (cw & 0x0f));
                    const p1Fam = fams[((m.layer1 >> 10) & 0x07) - 1] ?? 0;
                    const p2Fam = fams[((m.layer2 >> 10) & 0x07) - 1] ?? 0;
                    noteCombo(canopy, terrain, p2Fam, 'bg', shape, m.uses);
                    noteCombo(terrain, canopy, p1Fam, 'fg', shape, m.uses);
                }
            }
            noteStairsCell(stairs, terrain, m.layer1 === blankCanopy ? undefined : canopy, m);
        }
        // What cutting grass reveals is never placed, so it is counted here —
        // by the cells that would show it — or no family would list it.
        const graphicOf = (w: number): number | undefined => tileIds[charIndexToSlot(w & 0x3ff)];
        for (const r of noteGrass(room, graphicOf, blankCanopy, grass, grassCells, grassCounts)) {
            const fam = fams[((r.word >> 10) & 0x07) - 1];
            if (fam === undefined) continue;
            tally(famCounts, r.graphic, fam, r.uses);
            tally(gfxCounts, fam, r.graphic, r.uses);
            let seen = layers.get(r.graphic);
            if (!seen) { seen = { canopy: 0, terrain: 0 }; layers.set(r.graphic, seen); }
            if (r.layer === 0) seen.canopy += r.uses;
            else { seen.terrain += r.uses; tally(collCounts, r.graphic, r.collision, r.uses); }
            noteWordStats(wordStats, r.graphic, r.word, r.uses);
            const seenIn = graphicRooms.get(r.graphic);
            if (seenIn) seenIn.add(id); else graphicRooms.set(r.graphic, new Set([id]));
        }
        // What objects place (chests, gourds, sewer water gates/currents) is defined in
        // the room's metatile dictionary as unplaced entries (uses === 0).
        for (const m of table) {
            if (m.uses) continue;
            for (const [which, word] of [[0, m.layer1], [1, m.layer2]] as const) {
                const graphic = tileIds[charIndexToSlot(word & 0x3ff)];
                const pal = (word >> 10) & 0x07;
                if (graphic === undefined || pal < 1) continue;
                const fam = fams[pal - 1];
                if (fam === undefined) continue;
                tally(famCounts, graphic, fam, 1);
                tally(gfxCounts, fam, graphic, 1);
                let seen = layers.get(graphic);
                if (!seen) { seen = { canopy: 0, terrain: 0 }; layers.set(graphic, seen); }
                if (which === 0) seen.canopy += 1;
                else seen.terrain += 1;
                if (!(which === 0 && word === blankCanopy)) noteWordStats(wordStats, graphic, word, 1);
                const seenIn = graphicRooms.get(graphic);
                if (seenIn) seenIn.add(id); else graphicRooms.set(graphic, new Set([id]));
            }
            const terrain = tileIds[charIndexToSlot(m.layer2 & 0x3ff)];
            if (terrain !== undefined) tally(collCounts, terrain, m.collision, 1);
            const canopy = tileIds[charIndexToSlot(m.layer1 & 0x3ff)];
            if (canopy !== undefined && m.layer1 !== blankCanopy) tally(canopyCollCounts, canopy, m.collision, 1);
        }
        noteObjectStateGraphics(rom, room, tileIds, charIndexToSlot, blankCanopy, objectCells);
        edges += walkAdjacency(room, tileIds, adjacency, cells, sides);
        noteAnimations(room, anims);
    }

    const metatileCombos = new Map<number, MetatileCombo[]>();
    for (const [g, inner] of comboTallies) {
        const list = [...inner.values()].sort((a, b) => b.uses - a.uses || a.partner - b.partner).slice(0, 7);
        metatileCombos.set(g, list);
    }

    const perGraphic = new Map<number, number[]>();
    for (const [graphic, set] of graphicRooms) perGraphic.set(graphic, [...set].sort((a, b) => a - b));

    return {
        families: rank(famCounts),
        graphics: rank(gfxCounts),
        rooms,
        graphicRooms: perGraphic,
        layers,
        collisions: rank(collCounts),
        canopyCollisions: rank(canopyCollCounts),
        grass,
        grassCells,
        grassCounts,
        objectCells,
        wordStats,
        stairs: compactStairs(stairs),
        animations: compactAnimations(anims),
        adjacency,
        directional: compactDirectional(sides),
        dualNoCanopy,
        parallaxCanopy,
        metatileCombos,
        cells,
        geometry,
        roomCount,
        placements,
        edges,
    };
}

/**
 * Resolve this room's grid to graphics and count what it draws beside what.
 *
 * The counting itself — undirected and directional, from the same edges —
 * is `walkResolvedGrid` (vanilla-adjacency.ts); this only turns metatile ids
 * into `[canopy, terrain]` graphic pairs, once per cell. Re-resolving per
 * edge would decode every cell four times over for the same answer.
 */
function walkAdjacency(
    room: RoomData,
    tileIds: number[],
    adjacency: Map<number, Map<number, number>>,
    cells: Map<number, number>,
    sides: DirectionalTally,
): number {
    const grid = room.layer1MetatileIds;
    const { layer1, layer2 } = room.metatileSlices;
    const resolved: ResolvedCell[][] = grid.map((row) => row.map((id) => {
        const i = metatileIndex(room, id);
        if (i < 0 || i >= room.metatileCount) return [undefined, undefined];
        return [
            tileIds[charIndexToSlot((layer1[i] || 0) & 0x3ff)],
            tileIds[charIndexToSlot((layer2[i] || 0) & 0x3ff)],
        ];
    }));
    return walkResolvedGrid(resolved, adjacency, cells, sides);
}
