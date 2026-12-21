// Ownership: what a patch changes, in words — the game-neutral side. A game registers an annotator that lists
// the regions of its clean ROM (strings, maps, scripts, …) and can name a single byte more finely (a string's
// number); the Patcher counts each patch's bytes per kind and names the collisions with it. Without an
// annotator (an unknown game) everything in the game's memory is "Code or unmapped". No `vscode`, no game.

/** A stretch [s, e) of the clean ROM: `kind` groups (Strings, Maps, …), `name` is the item (a room, a table). */
export interface PatchRegion { s: number; e: number; kind: string; name: string }

export interface RomAnnotator {
    regions: PatchRegion[];
    /** A finer name for one byte inside a region (e.g. `String #1234`); null: the region's name. */
    detail?(offset: number, region: PatchRegion): string | null;
}

export type AnnotatorFactory = (clean: Uint8Array) => RomAnnotator | null;

const factories = new Map<string, AnnotatorFactory>();

/** A game says how to name its ROM's regions; called by the game's activation. */
export function registerPatchAnnotator(gameId: string, factory: AnnotatorFactory): void {
    factories.set(gameId, factory);
}

export const UNMAPPED = 'Code or unmapped';
export const EXTENSION = 'Extension';

/** Region lookup by byte: smaller regions win over the larger ones they sit in. */
export class RegionIndex {
    private at: Int16Array | Int32Array;
    constructor(private ann: RomAnnotator, size: number) {
        this.at = ann.regions.length < 0x7fff ? new Int16Array(size).fill(-1) : new Int32Array(size).fill(-1);
        const order = ann.regions.map((r, k) => k).sort((a, b) => (ann.regions[b].e - ann.regions[b].s) - (ann.regions[a].e - ann.regions[a].s));
        for (const k of order) {
            const r = ann.regions[k];
            this.at.fill(k, Math.max(0, r.s), Math.min(size, r.e));
        }
    }
    region(offset: number): PatchRegion | null {
        const k = offset < this.at.length ? this.at[offset] : -1;
        return k >= 0 ? this.ann.regions[k] : null;
    }
    /** The finest name for a byte, and its kind. */
    name(offset: number): { kind: string; name: string } {
        const r = this.region(offset);
        if (!r) return { kind: UNMAPPED, name: '' };
        return { kind: r.kind, name: this.ann.detail?.(offset, r) ?? r.name };
    }
}

/** The index for the selected ROM's game, or null (no annotator, or it failed). */
export function annotatorFor(gameId: string | null | undefined, clean: Uint8Array | null): RegionIndex | null {
    const f = gameId ? factories.get(gameId) : undefined;
    if (!f || !clean) return null;
    try {
        const ann = f(clean);
        return ann ? new RegionIndex(ann, clean.length) : null;
    } catch { return null; }
}
