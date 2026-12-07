// Ownership: World tab view fitting — the pan/zoom that shows a box, the box of an act or the whole
// layout, the box around a cutscene chain's rooms. Pure math, split out of world-tab.dom.ts.

export interface Box { x: number; y: number; w: number; h: number }
export interface Transform { tx: number; ty: number; scale: number }

/** The transform that centres `box` in a viewport of `rect` (Map Atlas zooms further in both ways). */
export function fitTransform(box: Box, rect: { width: number; height: number }, atlas: boolean): Transform {
    const vw = Math.max(300, rect.width || 900);
    const vh = Math.max(240, rect.height || 580);
    const minFit = atlas ? 0.02 : 0.18;
    const maxFit = atlas ? 2.5 : 1.8;
    const s = Math.max(minFit, Math.min(maxFit, Math.min(vw / Math.max(1, box.w), vh / Math.max(1, box.h)) * 0.92));
    return { scale: s, tx: (vw - box.w * s) / 2 - box.x * s, ty: (vh - box.h * s) / 2 - box.y * s };
}

/** The act's zone (with a margin) when an act is filtered, else the whole layout. */
export function layoutFitBox(lay: { width: number; height: number; zones: ReadonlyArray<Box & { act: string }> }, actFilter: string): Box {
    const z = actFilter ? lay.zones.find((zone) => zone.act === actFilter) : undefined;
    return z ? { x: z.x - 16, y: z.y - 16, w: z.w + 32, h: z.h + 32 } : { x: 0, y: 0, w: lay.width, h: lay.height };
}

/** The box around some room boxes, with a 40-unit margin; null when there are none. */
export function boxAround(boxes: readonly Box[]): Box | null {
    if (!boxes.length) return null;
    const minX = Math.min(...boxes.map((b) => b.x)) - 40, minY = Math.min(...boxes.map((b) => b.y)) - 40;
    const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 40, maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 40;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
