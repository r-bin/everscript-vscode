// Ownership: what a patch changes, in words — the game-neutral side. A game registers an annotator that lists
// the regions of its clean ROM (strings, maps, scripts, …), names a single byte more finely (a string's
// number, a routine + offset), and optionally supplies pointer discovery, block classification, and hunk
// descriptions. Without an annotator (an unknown game) everything in the game's memory is "Code or unmapped".
// No `vscode`, no game.

/** A stretch [s, e) of the clean ROM: `kind` groups (Strings, Maps, …), `name` is the item (a room, a table). */
export interface PatchRegion { s: number; e: number; kind: string; name: string }

export type ContentKind = 'asm' | 'strings' | 'everscript' | 'map' | 'graphics' | 'pointers' | 'numbers' | 'data';
export type CompressionKind = null | 'evermore-lzss' | 'evermore-markov' | 'evermore-dict' | 'evermore-chr' | 'rle' | 'compressed';

export interface ContentAnalysis {
    kind: ContentKind;
    label: string;
    compression: CompressionKind;
    compressionLabel: string | null;
    confidence: 'high' | 'medium' | 'low';
    detail: string;
}

export interface GamePointer {
    at: number;
    target: number;
    op: 'SCRIPT' | 'STRING' | 'MAP' | 'TABLE' | 'PTR24';
    label: string;
    trimmed: boolean;
    hintKind?: ContentKind;
    hintCompression?: CompressionKind;
}

export interface HunkInsight {
    kind: ContentKind;
    label: string;
    compressionLabel: string | null;
    summary: string;
    detail?: string;
}

export interface RomAnnotator {
    regions: PatchRegion[];
    /** A finer name for one byte inside a region (e.g. `String #1234`); null: the region's name. */
    detail?(offset: number, region: PatchRegion | null): string | null;
    /** Game-specific pointers (e.g. script tables, string keys, map tables) into extension memory. */
    findPointers?(clean: Uint8Array, image: Uint8Array, own: Uint8Array, blocks: Array<{ start: number; end: number }>): GamePointer[];
    /** Game-specific classification of an extension block `[start, end)` in the soft-patched image. */
    classifyBlock?(clean: Uint8Array, image: Uint8Array, start: number, end: number, pointers: GamePointer[]): ContentAnalysis | null;
    /** Game-specific plain-English summary of a game-memory hunk `[at, at + length)`. */
    describeHunk?(clean: Uint8Array, image: Uint8Array, at: number, length: number, region: PatchRegion | null): HunkInsight | null;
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
        const k = offset >= 0 && offset < this.at.length ? this.at[offset] : -1;
        return k >= 0 ? this.ann.regions[k] : null;
    }
    /** The finest name for a byte, and its kind. */
    name(offset: number): { kind: string; name: string } {
        const r = this.region(offset);
        let detail: string | null = null;
        try { detail = this.ann.detail?.(offset, r) ?? null; } catch { detail = null; }
        if (!r) return { kind: detail ? 'Code' : UNMAPPED, name: detail ?? '' };
        return { kind: r.kind, name: detail ?? r.name };
    }
    findPointers(clean: Uint8Array, image: Uint8Array, own: Uint8Array, blocks: Array<{ start: number; end: number }>): GamePointer[] {
        if (!this.ann.findPointers) return [];
        try { return this.ann.findPointers(clean, image, own, blocks); } catch { return []; }
    }
    classifyBlock(clean: Uint8Array, image: Uint8Array, start: number, end: number, pointers: GamePointer[]): ContentAnalysis | null {
        if (!this.ann.classifyBlock) return null;
        try { return this.ann.classifyBlock(clean, image, start, end, pointers); } catch { return null; }
    }
    describeHunk(clean: Uint8Array, image: Uint8Array, at: number, length: number, region: PatchRegion | null): HunkInsight | null {
        if (!this.ann.describeHunk) return null;
        try { return this.ann.describeHunk(clean, image, at, length, region); } catch { return null; }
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
