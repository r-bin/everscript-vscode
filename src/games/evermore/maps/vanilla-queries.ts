// Ownership: questions asked of the vanilla index about a set of graphics — which rooms draw them
// together, what a family holds, and a graphic's category (unused, canopy, dual-layer). Pure.
// The index itself is ./vanilla-index; relationships between graphics are ./vanilla-related.

import { VanillaIndex } from './vanilla-index';

/** Graphics that appear in exactly the same set of rooms. */
export interface GraphicGroup {
    /** The rooms every graphic in this group appears in. */
    rooms: number[];
    graphics: number[];
}

/**
 * Group graphics by the rooms that draw them.
 *
 * "Which tiles are used together" is not a property the ROM stores, but it
 * falls straight out of the index: graphics that appear in exactly the same
 * rooms were put there by the same artist for the same scene. Grouping by
 * that signature turns a flat list of 157 tiles into a handful of coherent
 * sets — the wall tiles, the floor tiles, the one-off decorations.
 *
 * Groups are returned largest first, and graphics the index has never seen
 * are collected into a final group with an empty room list.
 */
export function groupByRooms(index: VanillaIndex, graphics: number[]): GraphicGroup[] {
    const bySignature = new Map<string, GraphicGroup>();
    for (const graphic of graphics) {
        const rooms = index.graphicRooms.get(graphic) || [];
        const signature = rooms.join(',');
        const group = bySignature.get(signature);
        if (group) group.graphics.push(graphic);
        else bySignature.set(signature, { rooms, graphics: [graphic] });
    }
    return [...bySignature.values()].sort(
        (a, b) => b.graphics.length - a.graphics.length || (a.rooms[0] ?? 1e9) - (b.rooms[0] ?? 1e9),
    );
}

/**
 * Every graphic attested in any of these families.
 *
 * This is what a family picker turns into a filtered tile list: choose the
 * seven, get the vocabulary. Room 0x34's set yields 157 graphics, against
 * ~264 loadable slots — the family choice, not the slot budget, is what
 * limits a room in practice.
 */
export function graphicsForFamilies(index: VanillaIndex, families: number[]): number[] {
    const seen = new Set<number>();
    for (const fam of families) {
        for (const a of index.graphics.get(fam) || []) seen.add(a.value);
    }
    return [...seen].sort((a, b) => a - b);
}

/**
 * The most-placed graphics of a family — a preview strip for a picker.
 *
 * Ordered by placements rather than id, because the point is "what does
 * this family look like in practice", and the first eight by id are as
 * likely to be corner pieces as anything recognisable.
 */
export function familyExamples(index: VanillaIndex, family: number, limit = 8): number[] {
    return (index.graphics.get(family) || []).slice(0, limit).map((a) => a.value);
}

/**
 * Check if a graphic is truly unused in vanilla — never shown in any base room
 * grid, cuttable grass swap, Section 3 object state, or Section 2 animation.
 */
export function isUnusedGraphic(index: VanillaIndex, graphic: number): boolean {
    if ((index.cells.get(graphic) || 0) > 0) return false;
    if (index.grass.has(graphic)) return false;
    if (index.objectCells && (index.objectCells.get(graphic) || 0) > 0) return false;
    if (index.animations && (index.animations.byFirst.has(graphic) || index.animations.frameOf.has(graphic))) return false;
    return true;
}

/**
 * Check if a graphic is used in the foreground (Layer 1) of a parallax screen
 * (`effectVariant === 2`: jungles, forest, intro Podunk, waterfall).
 */
export function isCanopyGraphic(index: VanillaIndex, graphic: number): boolean {
    return Boolean(index.parallaxCanopy && (index.parallaxCanopy.get(graphic) || 0) > 0);
}

/** Check if a graphic is ever drawn with tilemap priority bit 13 (`0x2000`) set. */
export function isPriorityGraphic(index: VanillaIndex, graphic: number): boolean {
    return Boolean(index.wordStats && (index.wordStats.get(graphic)?.p1 || 0) > 0);
}

/** Check if a graphic is predominantly drawn on Layer 1 (FG / front). */
export function isFgGraphic(index: VanillaIndex, graphic: number): boolean {
    const seen = index.layers.get(graphic);
    return Boolean(seen && seen.canopy > seen.terrain);
}

/** Check if a graphic is predominantly drawn on Layer 2 (BG / ground). */
export function isBgGraphic(index: VanillaIndex, graphic: number): boolean {
    const seen = index.layers.get(graphic);
    return Boolean(seen && seen.terrain > 0 && seen.terrain >= seen.canopy);
}

/**
 * Check if a graphic needs 2 layers with no canopy to look complete (dual-layer ground).
 */
export function isDualLayerGraphic(index: VanillaIndex, graphic: number): boolean {
    const dual = index.dualNoCanopy.get(graphic) || 0;
    if (!dual) return false;
    const total = index.cells.get(graphic) || 0;
    if (!total) return false;
    const seen = index.layers.get(graphic);
    const singleGround = (seen ? seen.terrain : 0) - dual;
    return dual >= singleGround;
}

/**
 * Category flags bitmask for a graphic:
 * - bit 0 (0x01): unused in vanilla (never displayed anywhere)
 * - bit 1 (0x02): canopy tile (FG layer in parallax screens)
 * - bit 2 (0x04): needs 2 layers with no canopy to look complete
 * - bit 3 (0x08): drawn with tilemap priority bit 13 (P1) set
 */
export function tileCategoryFlags(index: VanillaIndex, graphic: number): number {
    let f = 0;
    if (isUnusedGraphic(index, graphic)) f |= 1;
    if (isCanopyGraphic(index, graphic)) f |= 2;
    if (isDualLayerGraphic(index, graphic)) f |= 4;
    if (isPriorityGraphic(index, graphic)) f |= 8;
    return f;
}
