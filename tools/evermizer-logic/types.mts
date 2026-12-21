// Shapes shared by the evermizer-logic tool. The log shape is the door randomizer's parser's
// (src/games/evermore/door-randomizer/evermizer.ts); repeated here as the tool loads dist/ untyped.

export interface SpoilerRow { index: number; place: string; values: string[] }

export interface EvermizerLog {
    version: string;
    settings: string;
    seed: string;
    formulas: Array<{ index: number; formula: string; location: string }>;
    tables: Partial<Record<'bosses' | 'alchemists' | 'gourds' | 'sniffs', SpoilerRow[]>>;
}

/** A tile of a room's collision grid (16 px, grid-local). */
export interface Spot { x: number; y: number }

/** A rectangle of grid tiles, inclusive. */
export interface Rect { x1: number; y1: number; x2: number; y2: number }
