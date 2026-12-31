// Ownership: fast allocation-free 2D noise, Worley, Bayer dithering, and ramp sampling for fluid shaders.
// Pure TS (Node- and browser-safe); zero heap allocations in pixel loops.

export type Rgb = [number, number, number];
export type RampStop = readonly [number, Rgb];

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = clamp01((x - e0) / (e1 - e0 || 1e-6));
    return t * t * (3 - 2 * t);
};

export function hash2(ix: number, iy: number, seed = 1337): number {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const GRAD_X = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071, 0.9239, -0.9239, 0.3827, -0.3827];
const GRAD_Y = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071, 0.3827, 0.3827, 0.9239, -0.9239];

export function gnoise(x: number, y: number, seed = 1337): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const g00 = Math.floor(hash2(ix, iy, seed) * 12);
    const g10 = Math.floor(hash2(ix + 1, iy, seed) * 12);
    const g01 = Math.floor(hash2(ix, iy + 1, seed) * 12);
    const g11 = Math.floor(hash2(ix + 1, iy + 1, seed) * 12);

    const n00 = GRAD_X[g00] * fx + GRAD_Y[g00] * fy;
    const n10 = GRAD_X[g10] * (fx - 1) + GRAD_Y[g10] * fy;
    const n01 = GRAD_X[g01] * fx + GRAD_Y[g01] * (fy - 1);
    const n11 = GRAD_X[g11] * (fx - 1) + GRAD_Y[g11] * (fy - 1);

    return 0.5 + 0.65 * lerp(lerp(n00, n10, ux), lerp(n01, n11, ux), uy);
}

export function fbm(x: number, y: number, octaves = 3, seed = 1337): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        sum += amp * gnoise(x * freq, y * freq, seed + i * 97);
        norm += amp;
        const nx = x * 0.8 - y * 0.6;
        const ny = x * 0.6 + y * 0.8;
        x = nx;
        y = ny;
        freq *= 2.04;
        amp *= 0.5;
    }
    return clamp01(sum / norm);
}

export function ridgedFbm(x: number, y: number, octaves = 3, seed = 2027): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
        const n = gnoise(x * freq, y * freq, seed + i * 131);
        let r = 1 - Math.abs(n * 2 - 1);
        r = r * r * weight;
        weight = clamp01(r * 1.65);
        sum += r * amp;
        norm += amp;
        const nx = x * 0.8 - y * 0.6;
        const ny = x * 0.6 + y * 0.8;
        x = nx;
        y = ny;
        freq *= 2.06;
        amp *= 0.5;
    }
    return clamp01(sum / norm);
}

export interface WorleyOut {
    f1: number;
    edge: number;
    cellId: number;
    dx: number;
    dy: number;
}

const WORLEY_SCRATCH: WorleyOut = { f1: 0, edge: 0, cellId: 0, dx: 0, dy: 0 };

/** Writes nearest Worley cell distance, perpendicular bisector edge distance, and cell hash into `WORLEY_SCRATCH`. */
export function worley(x: number, y: number, seed = 7001, jitter = 0.88): WorleyOut {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let f1 = 999;
    let f2 = 999;
    let cellId = 0;
    let cx1 = 0;
    let cy1 = 0;
    let cx2 = 0;
    let cy2 = 0;
    let dx1 = 0;
    let dy1 = 0;

    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const gx = ix + dx;
            const gy = iy + dy;
            const rx = hash2(gx, gy, seed);
            const ry = hash2(gx + 101, gy - 53, seed + 7919);
            const px = gx + 0.5 + (rx - 0.5) * jitter;
            const py = gy + 0.5 + (ry - 0.5) * jitter;
            const ddx = x - px;
            const ddy = y - py;
            const d = Math.hypot(ddx, ddy);
            if (d < f1) {
                f2 = f1;
                cx2 = cx1;
                cy2 = cy1;
                f1 = d;
                cx1 = px;
                cy1 = py;
                dx1 = ddx;
                dy1 = ddy;
                cellId = hash2(gx, gy, seed + 555);
            } else if (d < f2) {
                f2 = d;
                cx2 = px;
                cy2 = py;
            }
        }
    }
    const mx = 0.5 * (cx1 + cx2);
    const my = 0.5 * (cy1 + cy2);
    const nx = cx2 - cx1;
    const ny = cy2 - cy1;
    const nl = Math.hypot(nx, ny) || 1e-5;
    WORLEY_SCRATCH.f1 = f1;
    WORLEY_SCRATCH.edge = Math.abs((mx - x) * (nx / nl) + (my - y) * (ny / nl));
    WORLEY_SCRATCH.cellId = cellId;
    WORLEY_SCRATCH.dx = dx1;
    WORLEY_SCRATCH.dy = dy1;
    return WORLEY_SCRATCH;
}

const BAYER4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
].map((v) => v / 16);

export const bayer4 = (ix: number, iy: number): number => BAYER4[((iy & 3) << 2) | (ix & 3)];

export function hexRgb(hex: string): Rgb {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function snesPal(hexes: readonly string[]): Rgb[] {
    return hexes.map((h) => {
        const c = hexRgb(h);
        return [
            Math.min(248, Math.round(c[0] / 8) * 8),
            Math.min(248, Math.round(c[1] / 8) * 8),
            Math.min(248, Math.round(c[2] / 8) * 8),
        ];
    });
}

export function writePaletteDither(pal: readonly Rgb[], t: number, ix: number, iy: number, spread: number, out: Rgb): void {
    const n = pal.length - 1;
    const idx = clamp(Math.round(clamp01(t) * n + (bayer4(ix, iy) - 0.5) * spread * n), 0, n);
    const c = pal[idx];
    out[0] = c[0];
    out[1] = c[1];
    out[2] = c[2];
}

export function writeRamp(ramp: readonly RampStop[], t: number, out: Rgb): void {
    const tc = clamp01(t);
    for (let i = 0; i < ramp.length - 1; i++) {
        const a = ramp[i];
        const b = ramp[i + 1];
        if (tc <= b[0]) {
            const f = (tc - a[0]) / (b[0] - a[0] || 1e-6);
            out[0] = Math.round(lerp(a[1][0], b[1][0], f));
            out[1] = Math.round(lerp(a[1][1], b[1][1], f));
            out[2] = Math.round(lerp(a[1][2], b[1][2], f));
            return;
        }
    }
    const last = ramp[ramp.length - 1][1];
    out[0] = last[0];
    out[1] = last[1];
    out[2] = last[2];
}
