// Ownership: what the vanilla rooms say about one graphic, for the tile sheets — its animation, its
// shape class, the stairs under it, its special flags. Pure reads of the vanilla index.

import * as maps from '../../maps';
import type { VanillaIndex } from '../../maps';

type Layer = 'terrain' | 'canopy';
/** A sheet animation: its frames, the delays of the picked timing, every timing, and which was picked. */
interface SheetAnimation { frames: number[]; delays: number[]; timings: { delays: number[]; channels: number }[]; pick: number }

/** `[kind, frame0, frame]` for a graphic: 1 = an animation's frame 0, 2 = a later frame, 0 = neither. */
function animationOf(index: VanillaIndex, graphic: number): [number, number, number] {
    if (index.animations.byFirst.has(graphic)) return [1, graphic, 0];
    const f = index.animations.frameOf.get(graphic);
    return f ? [2, f.first, f.index] : [0, 0, 0];
}

/**
 * The animations that start among these graphics. `timings` are vanilla's
 * patterns for the cycle in one global order (the Animation tab letters
 * them A, B, C…); `pick` is the one this family's cells run most, else the
 * most-used overall, and `delays` is that pick — what a ▶ swatch places.
 */
function sheetAnimations(index: VanillaIndex, ids: Iterable<number>, family: number): Record<string, SheetAnimation | Record<number, SheetAnimation[]>> {
    const out: Record<string, SheetAnimation | Record<number, SheetAnimation[]>> = {};
    const one = (a: NonNullable<ReturnType<VanillaIndex['animations']['byFirst']['get']>>): SheetAnimation => {
        const timings = (a.timings || []).map((t) => ({ delays: t.delays, channels: t.channels }));
        let pick = 0, best = 0;
        (a.timings || []).forEach((t, i) => {
            const n = (t.families && t.families[family]) || 0;
            if (n > best) { best = n; pick = i; }
        });
        return { frames: a.frames, delays: timings.length ? timings[pick].delays : a.delays, timings, pick };
    };
    for (const g of ids) {
        const a = index.animations.byFirst.get(g);
        // Every other cycle named by this graphic: its timings letter a tile running it (`others`).
        const rest = ((index.animations.cycles && index.animations.cycles.get(g)) || []).filter((c) => c !== a).map(one);
        if (a) out[g] = one(a);
        if (rest.length) {
            const others = (out._others || (out._others = {})) as Record<number, SheetAnimation[]>;
            others[g] = rest;
        }
    }
    return out;
}

/** The collision filter's class of a suggested shape: floor (open or stairs), wall (solid) or edge. */
function shapeClass(index: VanillaIndex, graphic: number, layer: Layer): string | null {
    if (stairsOf(index, graphic, layer)) return 'floor';
    const g = maps.suggestGeometry(index, graphic, layer);
    if (!g) return null;
    return g.value === 0 ? 'floor' : g.value === 0x0f ? 'wall' : 'edge';
}

/** How many of a family's graphics each collision class could list. */
function shapeCounts(index: VanillaIndex, list: { value: number }[]) {
    const out: Record<string, number> = { floor: 0, edge: 0, wall: 0 };
    for (const a of list) {
        const seen = new Set([shapeClass(index, a.value, 'terrain'), shapeClass(index, a.value, 'canopy')]);
        for (const k of Object.keys(out)) if (seen.has(k)) out[k] += 1;
    }
    return out;
}

/** A graphic's stairs direction on one layer, 0 when it is not stairs. */
function stairsOf(index: VanillaIndex, graphic: number, layer: Layer): number {
    const s = maps.suggestStairs(index, graphic, layer);
    return s ? s.nibble : 0;
}

/**
 * Special collision flags: 1=drift, 2=deflect, 4=interact (bit 15), 8=step-on
 * (bit 14, the cells a step-on trigger fires on), with the
 * drift nibble in the high nibble.
 *
 * A flag needs **most** of the graphic's placements on one layer to carry it.
 * Any single placement used to be enough, and a collision word belongs to the
 * cell, not the art: the empty canopy sits over every gated cell and a grass
 * tile was gated somewhere once, so the Tile tab's `deflect` filter listed
 * 643 graphics, blank ones among them. Deflect is the Special tab's pick —
 * gate nibble 1 (map-editor-special.js) — not any bit-8 word, which also
 * takes the boy/dog walls (3, 5, 7).
 */
function specialFlagsOf(index: VanillaIndex, graphicId: number): number {
    let flags = 0, driftDir = 0;
    for (const list of [index.collisions.get(graphicId) || [], index.canopyCollisions.get(graphicId) || []]) {
        let total = 0, drift = 0, deflect = 0, interact = 0, stepOn = 0;
        const dirs: Record<number, number> = {};
        for (const a of list) {
            total += a.uses;
            if ((a.value & 0x2000) && (a.value & 0x0f) >= 8) {
                drift += a.uses;
                dirs[a.value & 0x0f] = (dirs[a.value & 0x0f] || 0) + a.uses;
            }
            if ((a.value & 0x0100) && ((a.value >> 8) & 0x0f) === 1) deflect += a.uses;
            if (a.value & 0x8000) interact += a.uses;
            if (a.value & 0x4000) stepOn += a.uses;
        }
        if (!total) continue;
        if (drift * 2 >= total) {
            flags |= 1;
            driftDir = Number(Object.keys(dirs).sort((x, y) => dirs[Number(y)] - dirs[Number(x)])[0]);
        }
        if (deflect * 2 >= total) flags |= 2;
        if (interact * 2 >= total) flags |= 4;
        if (stepOn * 2 >= total) flags |= 8;
    }
    return ((driftDir & 0x0f) << 4) | (flags & 0x0f);
}

/** Compact hover-card stats for one graphic: layer, mirror, priority, trigger, cuttable, and bottom tags. */
interface TileTipStats {
    lay: Array<[number, number]>;
    flip: Array<[number, number]>;
    pri: Array<[number, number]>;
    trig: Array<[number, number]>;
    cut: Array<[number, number]>;
    tags: Array<[string, number, string?]>;
}

const DRIFT_ARROWS: Record<number, string> = {
    0x8: '↑', 0x9: '↗', 0xa: '→', 0xb: '↘', 0xc: '↖', 0xd: '←', 0xe: '↙', 0xf: '↓',
};
const TAG_ORDER: Record<string, number> = {
    object: 0, deflect: 1, canopy: 2, drift: 3, dual: 4,
};

/**
 * Compute graphical hover-popout statistics for one graphic:
 * layer (`FG`/`BG`), mirroring (`none`/`H`/`V`/`HV`), priority (`P1`/`P0`),
 * trigger (`none`/`B`/`step-on`), cuttable (`none`/`uncut`/`cut`),
 * and bottom trait tags sorted from highest percentage to lowest.
 */
function tileTipStats(index: VanillaIndex, graphicId: number): TileTipStats {
    const seen = index.layers.get(graphicId);
    const totalLayers = seen ? seen.canopy + seen.terrain : 0;
    const cells = index.cells.get(graphicId) || 0;
    const objUses = index.objectCells ? (index.objectCells.get(graphicId) || 0) : 0;
    const tags: Array<[string, number, string?]> = [];

    const grassFlag = index.grass.get(graphicId) || 0;
    const gCounts = index.grassCounts ? index.grassCounts.get(graphicId) : undefined;
    let uncut = gCounts ? gCounts.uncut : 0;
    let cutCount = gCounts ? gCounts.cut : 0;
    if (uncut === 0 && cutCount === 0 && grassFlag !== 0) {
        const gUses = (index.grassCells ? index.grassCells.get(graphicId) : 0) || 1;
        if (grassFlag === 1) uncut = gUses;
        else if (grassFlag === 2) cutCount = gUses;
        else { uncut = Math.max(1, Math.round(gUses / 2)); cutCount = uncut; }
    }
    const cutNone = Math.max(0, totalLayers - uncut - cutCount);
    const cutTotal = cutNone + uncut + cutCount;
    const cut: Array<[number, number]> = [];
    if (cutTotal > 0) {
        const nPct = Math.round((cutNone * 100) / cutTotal);
        if (cutNone > 0 && nPct > 0) cut.push([0, nPct]);
        if (uncut > 0) cut.push([1, Math.min(100, Math.max(1, Math.round((uncut * 100) / cutTotal)))]);
        if (cutCount > 0) cut.push([2, Math.min(100, Math.max(1, Math.round((cutCount * 100) / cutTotal)))]);
    }

    let collTotal = 0, trigNone = 0, btrig = 0, stepon = 0, deflect = 0;
    const driftDirs = new Map<number, number>();
    for (const list of [index.collisions.get(graphicId) || [], index.canopyCollisions.get(graphicId) || []]) {
        for (const a of list) {
            const w = a.value;
            collTotal += a.uses;
            if ((w & 0x2000) && (w & 0x0f) >= 8) {
                const d = w & 0x0f;
                driftDirs.set(d, (driftDirs.get(d) || 0) + a.uses);
            }
            if ((w & 0x0100) && ((w >> 8) & 0x0f) === 1) deflect += a.uses;
            const hasB = (w & 0x8000) !== 0;
            const hasS = (w & 0x4000) !== 0;
            if (!hasB && !hasS) trigNone += a.uses;
            if (hasB) btrig += a.uses;
            if (hasS) stepon += a.uses;
        }
    }
    const trigTotal = trigNone + btrig + stepon;
    const trig: Array<[number, number]> = [];
    if (trigTotal > 0) {
        for (const [code, n] of [[0, trigNone], [1, btrig], [2, stepon]] as const) {
            const pct = Math.round((n * 100) / trigTotal);
            if (pct >= 1) trig.push([code, pct]);
        }
    }
    if (collTotal > 0) {
        const topDrifts = [...driftDirs].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 2);
        for (const [d, n] of topDrifts) {
            const pct = Math.round((n * 100) / collTotal);
            if (pct >= 1) tags.push(['drift', pct, DRIFT_ARROWS[d] || '']);
        }
        const dfPct = Math.round((deflect * 100) / collTotal);
        if (dfPct >= 1) tags.push(['deflect', dfPct]);
    }

    const parUses = index.parallaxCanopy ? (index.parallaxCanopy.get(graphicId) || 0) : 0;
    if (parUses > 0) {
        const pct = Math.min(100, Math.max(1, Math.round((parUses * 100) / Math.max(1, totalLayers || parUses))));
        tags.push(['canopy', pct]);
    }
    const dualUses = index.dualNoCanopy ? (index.dualNoCanopy.get(graphicId) || 0) : 0;
    if (dualUses > 0 && cells > 0) {
        const pct = Math.min(100, Math.round((dualUses * 100) / cells));
        if (pct >= 1) tags.push(['dual', pct]);
    }
    if (objUses > 0) {
        const pct = !cells ? 100 : Math.round((objUses * 100) / (cells + objUses));
        if (pct >= 1) tags.push(['object', pct]);
    }

    tags.sort((a, b) => b[1] - a[1] || (TAG_ORDER[a[0]] ?? 99) - (TAG_ORDER[b[0]] ?? 99));
    const ws = index.wordStats ? index.wordStats.get(graphicId) : undefined;
    return {
        lay: maps.layerDistribution(seen),
        flip: maps.flipDistribution(ws),
        pri: maps.priorityDistribution(ws),
        trig,
        cut,
        tags,
    };
}

export type { SheetAnimation, TileTipStats };
export { animationOf, sheetAnimations, shapeCounts, stairsOf, specialFlagsOf, tileTipStats };
