// What a picture cannot say about its own shape, in as few numbers as possible (docs/renderer/README.md §5).
// Keyed by tile graphic, so one entry serves every room that draws the same thing.

export interface ShapeHint {
    name: string;
    /** How much the artist flattened the thing's circles: ellipse height / width as drawn. */
    squash: number;
    /** The top is a surface you look down on (a table), not a dome that closes (a gourd). */
    flatTop: boolean;
    /** Real depth / width in the room. The collision footprint decides it. */
    depth: number;
}
export interface RoomProfile {
    name: string;
    /** Terrain colours that are wall; the last one going down a column is the wall's foot. */
    wall: number[][];
    /** Terrain colours that are floor; the last one going down a column is the room's front edge. */
    floor: number[][];
    /** Pixel columns of the doorway, open to the front. */
    door: [number, number];
}

export const DEFAULT_SHAPE: ShapeHint = { name: 'unknown', squash: 0.3, flatTop: false, depth: 0.8 };

export const SHAPES: Record<number, ShapeHint> = {
    0x106a: { name: 'stump table', squash: 0.4, flatTop: true, depth: 0.6 },
    0x0e98: { name: 'gourd', squash: 0.3, flatTop: false, depth: 0.9 },
    0x0eac: { name: 'opened gourd', squash: 0.35, flatTop: true, depth: 0.9 },
    0x0f1b: { name: 'pot', squash: 0.3, flatTop: false, depth: 0.9 },
    0x0f20: { name: 'opened pot', squash: 0.35, flatTop: true, depth: 0.9 },
    0x1056: { name: 'bowl', squash: 0.4, flatTop: true, depth: 0.9 },
};

export const PROFILES: Record<number, RoomProfile> = {
    0x34: {
        name: 'Prehistoria hut',
        wall: [[99, 82, 66], [82, 66, 49], [66, 49, 41]],
        floor: [[24, 16, 24], [41, 41, 33], [57, 66, 41], [82, 90, 57]],
        door: [128, 160],
    },
};
