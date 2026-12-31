// Ownership: pixel classification, fast shoreline/shadow distance passes, frame replacement, and No-ROM procedural preview.
// Pure TS (Node- and browser-safe); zero DOM, Node, or VS Code dependencies.

import { findPreset, ROOM_FLUID_CATEGORIES, type FluidCategory, type FluidConfig } from './catalog';
import { shadeLava } from './lava-shaders';
import { fbm, type Rgb } from './noise';
import { shadeSwamp, shadeWaterfall, shadeWater } from './other-shaders';

const CAT_NONE = 0;
const CAT_WATER = 1;
const CAT_LAVA = 2;
const CAT_WATERFALL = 3;
const CAT_SWAMP = 4;

const BIT_WATER = 1;
const BIT_LAVA = 2;
const BIT_WATERFALL = 4;
const BIT_SWAMP = 8;

const ALL_BITS = BIT_WATER | BIT_LAVA | BIT_WATERFALL | BIT_SWAMP;

function bitsForCategories(cats: readonly FluidCategory[] | undefined): number {
    if (!cats) return 0;
    let mask = 0;
    for (const c of cats) {
        if (c === 'water') mask |= BIT_WATER;
        else if (c === 'lava') mask |= BIT_LAVA;
        else if (c === 'waterfall') mask |= BIT_WATERFALL;
        else if (c === 'swamp') mask |= BIT_SWAMP;
    }
    return mask;
}

/**
 * Classify one RGB pixel into a fluid category, anchored to the measured US ROM sub-palettes:
 * - Lava: #C16929 lake, #A2541F rims, #E7BC75 bubbles, fam 200/208 ramps (#9c4200..#ff9c10)
 * - Waterfall: fam 316 bright cyan-to-ice-blue (#398cbd..#c6e7ff)
 * - Water: fam 31 cerulean (#21396b..#3173ce)
 * - Swamp/Quicksand/Sludge: fam 10/216 jade bog, fam 359 chartreuse sludge, fam 277 ochre sand
 */
export function classifyFluidPixel(r: number, g: number, b: number, allowedMask: number): number {
    if ((allowedMask & BIT_LAVA) !== 0) {
        const warm = r >= 156 && g >= 62 && b <= 132 && (r - b) >= 88 && (r - g) >= 14 && (r - g) <= 146 && g >= b + 20;
        const bubble = r >= 208 && g >= 156 && b >= 68 && b <= 152 && (r - b) >= 72 && g >= b + 40;
        if (warm || bubble) return CAT_LAVA;
    }
    if ((allowedMask & BIT_WATERFALL) !== 0) {
        if (b >= 155 && g >= 115 && b >= g && (b - r) >= 24 && r <= 208) return CAT_WATERFALL;
    }
    if ((allowedMask & BIT_WATER) !== 0) {
        if (b >= 92 && b > r + 24 && b >= g + 10 && g >= 40 && r <= 120) return CAT_WATER;
    }
    if ((allowedMask & BIT_SWAMP) !== 0) {
        // Prehistoria/Gothica green bog (#004218..#4a9c4a) or sewer olive-chartreuse (#567630..#7bc642)
        const bog = g >= 58 && g <= 165 && b <= 78 && r <= 118 && g > r + 14 && g >= b + 12;
        const sludge = g >= 104 && r >= 70 && r <= 145 && b <= 96 && g > r + 12 && g > b + 28;
        const sand = r >= 132 && r <= 220 && g >= 112 && g <= 192 && b >= 76 && b <= 150 && (r - b) >= 34 && (r - g) >= 6 && (r - g) <= 38;
        if (bog || sludge || sand) return CAT_SWAMP;
    }
    return CAT_NONE;
}

export interface ProcessFrameOptions {
    config: FluidConfig;
    /** Active room id (0..126); when provided, only categories present in that room are scanned. */
    roomId?: number | null;
    /** Explicit allowed categories override (used by the Fluids tab preview). */
    categories?: readonly FluidCategory[];
    camX?: number;
    camY?: number;
    timeSec?: number;
    /** Scale from `width`/`height` buffer pixels back to SNES pixels (2 for 512x448 emulator framebuffer). */
    snesScale?: number;
    /** When true, skip left/right bottom HUD rectangles (y >= 87.5%) so bars & portraits stay untouched. */
    protectHud?: boolean;
}

// Reusable scratch buffers to keep per-frame GC pressure near zero.
let scratchSize = 0;
let scratchMask = new Uint8Array(0);
let scratchShore = new Float32Array(0);
let scratchShadow = new Float32Array(0);
const OUT_RGB: Rgb = [0, 0, 0];

function ensureScratch(len: number): void {
    if (scratchSize >= len) return;
    scratchSize = len;
    scratchMask = new Uint8Array(len);
    scratchShore = new Float32Array(len);
    scratchShadow = new Float32Array(len);
}

/** In-place fluid replacement on an RGBA8888 image buffer. Returns number of replaced pixels. */
export function processFluidFrame(rgba: Uint8ClampedArray, width: number, height: number, opts: ProcessFrameOptions): number {
    const { config } = opts;
    if (!config.enabled) return 0;

    let allowed = 0;
    if (opts.categories) {
        allowed = bitsForCategories(opts.categories);
    } else if (typeof opts.roomId === 'number' && opts.roomId >= 0) {
        allowed = bitsForCategories(ROOM_FLUID_CATEGORIES[opts.roomId]);
    } else {
        allowed = ALL_BITS;
    }
    if (!allowed) return 0;

    // Clear categories currently set to 'vanilla'
    if (config.selected.water === 'vanilla') allowed &= ~BIT_WATER;
    if (config.selected.lava === 'vanilla') allowed &= ~BIT_LAVA;
    if (config.selected.waterfall === 'vanilla') allowed &= ~BIT_WATERFALL;
    if (config.selected.swamp === 'vanilla') allowed &= ~BIT_SWAMP;
    if (!allowed) return 0;

    const total = width * height;
    ensureScratch(total);
    const mask = scratchMask;
    const shore = scratchShore;
    const shadow = scratchShadow;

    const hudY = opts.protectHud ? Math.floor(height * 0.875) : height;
    const hudLeftX = Math.floor(width * 0.42);
    const hudRightX = Math.floor(width * 0.58);

    // 1. Classify fluid pixels into compact mask
    let hits = 0;
    for (let y = 0; y < height; y++) {
        const row = y * width;
        const inHudRow = y >= hudY;
        for (let x = 0; x < width; x++) {
            const idx = row + x;
            if (inHudRow && (x < hudLeftX || x >= hudRightX)) {
                mask[idx] = CAT_NONE;
                continue;
            }
            const pi = idx << 2;
            const cat = classifyFluidPixel(rgba[pi], rgba[pi + 1], rgba[pi + 2], allowed);
            mask[idx] = cat;
            if (cat !== CAT_NONE) hits++;
        }
    }
    if (hits === 0) return 0;

    // 2. Fast 2-pass approximate shoreline distance & directional top-left shadow distance
    const snesScale = opts.snesScale ?? 1;
    const invScale = 1 / snesScale;
    const maxDist = 14 * snesScale;
    if (config.shorelineEffects) {
        for (let y = 0; y < height; y++) {
            const row = y * width;
            for (let x = 0; x < width; x++) {
                const idx = row + x;
                if (mask[idx] === CAT_NONE) {
                    shore[idx] = 0;
                    shadow[idx] = 0;
                    continue;
                }
                let d = maxDist;
                if (y > 0 && shore[idx - width] + 1 < d) d = shore[idx - width] + 1;
                if (x > 0 && shore[idx - 1] + 1 < d) d = shore[idx - 1] + 1;
                shore[idx] = d;
                // Directional top-left rock drop shadow
                let sd = maxDist;
                if (y > 0 && shadow[idx - width] + 1.05 < sd) sd = shadow[idx - width] + 1.05;
                if (x > 0 && shadow[idx - 1] + 1.65 < sd) sd = shadow[idx - 1] + 1.65;
                shadow[idx] = sd;
            }
        }
        for (let y = height - 1; y >= 0; y--) {
            const row = y * width;
            for (let x = width - 1; x >= 0; x--) {
                const idx = row + x;
                if (mask[idx] === CAT_NONE) continue;
                let d = shore[idx];
                if (y + 1 < height && shore[idx + width] + 1 < d) d = shore[idx + width] + 1;
                if (x + 1 < width && shore[idx + 1] + 1 < d) d = shore[idx + 1] + 1;
                shore[idx] = d;
            }
        }
    }

    // 3. Shade matched pixels in world coordinates using each preset's target pixel grid
    const t = config.animate ? (opts.timeSec ?? 0) : 0;
    const camX = opts.camX ?? 0;
    const camY = opts.camY ?? 0;
    const waterGrid = findPreset('water', config.selected.water).grid;
    const lavaGrid = findPreset('lava', config.selected.lava).grid;
    const fallGrid = findPreset('waterfall', config.selected.waterfall).grid;
    const swampGrid = findPreset('swamp', config.selected.swamp).grid;

    const snap = (v: number, grid: 0 | 1 | 2): number => {
        if (grid === 1) return Math.floor(v);
        if (grid === 2) return Math.floor(v * 2) * 0.5;
        return v;
    };

    for (let y = 0; y < height; y++) {
        const row = y * width;
        const wyBase = camY + y * invScale;
        for (let x = 0; x < width; x++) {
            const idx = row + x;
            const cat = mask[idx];
            if (cat === CAT_NONE) continue;
            const wxBase = camX + x * invScale;
            const sh = config.shorelineEffects ? shore[idx] * invScale : 99;
            const sd = config.shorelineEffects ? shadow[idx] * invScale : 99;

            if (cat === CAT_LAVA) {
                shadeLava(config.selected.lava, snap(wxBase, lavaGrid), snap(wyBase, lavaGrid), t, sh, sd, config.shorelineEffects, OUT_RGB);
            } else if (cat === CAT_WATER) {
                shadeWater(config.selected.water, snap(wxBase, waterGrid), snap(wyBase, waterGrid), t, sh, sd, config.shorelineEffects, OUT_RGB);
            } else if (cat === CAT_WATERFALL) {
                shadeWaterfall(config.selected.waterfall, snap(wxBase, fallGrid), snap(wyBase, fallGrid), t, sh, sd, config.shorelineEffects, OUT_RGB);
            } else {
                shadeSwamp(config.selected.swamp, snap(wxBase, swampGrid), snap(wyBase, swampGrid), t, sh, sd, config.shorelineEffects, OUT_RGB);
            }
            const pi = idx << 2;
            rgba[pi] = OUT_RGB[0];
            rgba[pi + 1] = OUT_RGB[1];
            rgba[pi + 2] = OUT_RGB[2];
        }
    }
    return hits;
}

/**
 * Generates an honest synthetic rocky-bank preview frame (zero game assets!) so the Fluids tab
 * renders a live animated comparison even before a user selects a ROM.
 */
export function renderProceduralBase(rgba: Uint8ClampedArray, width: number, height: number, category: FluidCategory): void {
    const fluidRgb: Rgb = category === 'lava' ? [193, 105, 41]
        : category === 'waterfall' ? [74, 152, 200]
            : category === 'swamp' ? [29, 88, 44]
                : [41, 90, 165];
    const bankDark: Rgb = category === 'lava' ? [34, 12, 8]
        : category === 'waterfall' ? [48, 52, 48]
            : category === 'swamp' ? [28, 36, 24]
                : [78, 72, 58];
    const bankLite: Rgb = category === 'lava' ? [68, 58, 46]
        : category === 'waterfall' ? [90, 96, 86]
            : category === 'swamp' ? [62, 72, 52]
                : [134, 124, 96];

    for (let y = 0; y < height; y++) {
        const ny = y / height;
        for (let x = 0; x < width; x++) {
            const nx = x / width;
            const n = fbm(nx * 4.5, ny * 4.0, 3, 9101);
            // Organic central rocky island + left/right shore ledges
            const island = Math.hypot((nx - 0.52) * 1.15, (ny - 0.48) * 1.35) + (n - 0.5) * 0.24;
            const edgeBank = Math.min(nx, 1 - nx) * 2.2 + (n - 0.5) * 0.28;
            const isRock = (island < 0.27) || (edgeBank < 0.17);
            const pi = (y * width + x) << 2;
            if (isRock) {
                const tex = fbm(Math.floor(x / 2) * 0.18, Math.floor(y / 2) * 0.18, 2, 9111);
                const band = Math.round(tex * 3) / 3;
                rgba[pi] = Math.round(bankDark[0] + (bankLite[0] - bankDark[0]) * band);
                rgba[pi + 1] = Math.round(bankDark[1] + (bankLite[1] - bankDark[1]) * band);
                rgba[pi + 2] = Math.round(bankDark[2] + (bankLite[2] - bankDark[2]) * band);
            } else {
                rgba[pi] = fluidRgb[0];
                rgba[pi + 1] = fluidRgb[1];
                rgba[pi + 2] = fluidRgb[2];
            }
            rgba[pi + 3] = 255;
        }
    }
}
