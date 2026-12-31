// Ownership: procedural Water, Waterfall/Rapids, and Swamp/Quicksand/Sludge shaders.
// Pure TS (Node- and browser-safe), anchored to measured US ROM sub-palettes (fam 31, 316, 216/10, 277, 359).

import { clamp01, fbm, hash2, hexRgb, lerp, ridgedFbm, smoothstep, snesPal, worley, writePaletteDither, writeRamp, type RampStop, type Rgb } from './noise';

// Water (fam 31: #21396b -> #3173ce)
const WATER_PAL_SNES = snesPal(['#183058', '#203868', '#204888', '#2858a0', '#3068b8', '#4888c8', '#80b0d8']);
const WATER_PAL_SHORE = snesPal(['#182c50', '#204078', '#2858a0', '#306cb8', '#4890cc', '#78b8e0', '#b8dcf0']);
const WATER_RAMP_HD2D: readonly RampStop[] = [
    [0.00, hexRgb('#15284c')], [0.22, hexRgb('#203e74')], [0.48, hexRgb('#295aa5')],
    [0.72, hexRgb('#3779c0')], [0.88, hexRgb('#69a8d8')], [1.00, hexRgb('#c2dff2')],
];
const WATER_RAMP_COBALT: readonly RampStop[] = [
    [0.00, hexRgb('#0e1c3a')], [0.28, hexRgb('#162e5e')], [0.58, hexRgb('#1e4286')],
    [0.82, hexRgb('#2f62ad')], [1.00, hexRgb('#7ca6d8')],
];
const WATER_RAMP_REAL: readonly RampStop[] = [
    [0.00, hexRgb('#102648')], [0.26, hexRgb('#1d447c')], [0.52, hexRgb('#2864a8')],
    [0.76, hexRgb('#3c92b8')], [0.92, hexRgb('#7ec2d0')], [1.00, hexRgb('#d8eff4')],
];

// Waterfalls & Rapids (fam 316: #21396b -> #c6e7ff)
const FALL_PAL_SNES = snesPal(['#203868', '#306090', '#3888b8', '#50a0c8', '#70b8e0', '#98ccf0', '#c8e8ff']);
const FALL_RAMP_HD2D: readonly RampStop[] = [
    [0.00, hexRgb('#1b335c')], [0.25, hexRgb('#306fa0')], [0.52, hexRgb('#4a98c8')],
    [0.78, hexRgb('#84c2e6')], [0.93, hexRgb('#c0e4fa')], [1.00, hexRgb('#eef8ff')],
];

// Swamp / Quicksand / Sludge (fam 216/10 jade bog, fam 277 ochre quicksand, fam 359 olive sewer sludge)
const SWAMP_PAL_SNES = snesPal(['#082410', '#103818', '#184c20', '#206028', '#38803c', '#60a054']);
const SWAMP_RAMP_HD2D: readonly RampStop[] = [
    [0.00, hexRgb('#0c2010')], [0.28, hexRgb('#14381c')], [0.55, hexRgb('#1d582c')],
    [0.80, hexRgb('#347c42')], [0.94, hexRgb('#64a058')], [1.00, hexRgb('#9ac07c')],
];
const SAND_RAMP: readonly RampStop[] = [
    [0.00, hexRgb('#4a402e')], [0.28, hexRgb('#6e6046')], [0.58, hexRgb('#928262')],
    [0.84, hexRgb('#b8a47c')], [1.00, hexRgb('#dcc89c')],
];
const SLUDGE_RAMP: readonly RampStop[] = [
    [0.00, hexRgb('#222e14')], [0.28, hexRgb('#3c5220')], [0.56, hexRgb('#567630')],
    [0.82, hexRgb('#6ea442')], [0.95, hexRgb('#90c450')], [1.00, hexRgb('#b8dc78')],
];

export function shadeWater(presetId: string, wx: number, wy: number, t: number, shore: number, shadow: number, shoreEffects: boolean, out: Rgb): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const sh = shoreEffects ? shore : 99;
    const sd = shoreEffects ? shadow : 99;

    switch (presetId) {
        case 'water-vanilla-grain': {
            const m = fbm(wx * 0.06 + t * 0.08, wy * 0.06, 2, 4101);
            let h = 0.48 + (m - 0.5) * 0.24;
            if (sh < 1.2) h -= 0.2;
            writePaletteDither(WATER_PAL_SNES, h, ix, iy, 0.08, out);
            return;
        }
        case 'water-evermore-ripples': {
            const n = fbm(wx * 0.055 + t * 0.14, wy * 0.09, 2, 4201);
            const band = 0.5 + 0.5 * Math.sin(wy * 0.55 + n * 4.2 + t * 1.4);
            let h = 0.34 + band * 0.3 + (n - 0.5) * 0.18;
            if (sh < 1.4 && shoreEffects) h = Math.max(h, 0.72);
            if (hash2(ix, iy, 4211 + Math.floor(t * 2)) > 0.9965 && band > 0.8) h = 0.98;
            writePaletteDither(WATER_PAL_SNES, h, ix, iy, 0.09, out);
            return;
        }
        case 'water-shore-shadows': {
            const rip = fbm(wx * 0.05 + t * 0.1, wy * 0.065, 2, 4301);
            let h = 0.42 + (rip - 0.5) * 0.14;
            if (shoreEffects) {
                if (sd < 4.5) h -= (1 - sd / 4.5) * 0.34;
                if (sh < 1.2) h = 0.92; // soft foam meniscus
                else if (sh < 3.4) h = Math.max(h, 0.66 - (sh - 1.2) * 0.08);
            }
            writePaletteDither(WATER_PAL_SHORE, h, ix, iy, 0.07, out);
            return;
        }
        case 'water-sun-caustics': {
            const ux = wx * 0.055 + t * 0.1;
            const uy = wy * 0.055 + t * 0.04;
            const c = worley(ux, uy, 4401, 0.9);
            const c2 = worley(ux * 1.2 - t * 0.08, uy * 1.2 + 5.1, 4411, 0.9);
            const net = Math.pow(1 - smoothstep(0.0, 0.24, Math.min(c.edge, c2.edge)), 1.7);
            let h = 0.38 + net * 0.46;
            if (shoreEffects) {
                if (sh < 3.5) h += (1 - sh / 3.5) * 0.18;
                if (sd < 5.5) h -= (1 - sd / 5.5) * 0.25;
            }
            writeRamp(WATER_RAMP_HD2D, h, out);
            return;
        }
        case 'water-deep-cobalt': {
            const cur = fbm(wx * 0.04 + t * 0.12, wy * 0.055 - t * 0.04, 3, 4501);
            const ridge = ridgedFbm(wx * 0.065 + t * 0.08, wy * 0.08, 2, 4511);
            let h = 0.34 + cur * 0.34 + ridge * 0.18;
            if (shoreEffects) {
                if (sh < 1.3) h = Math.max(h, 0.86);
                if (sd < 6.0) h -= (1 - sd / 6.0) * 0.26;
            }
            writeRamp(WATER_RAMP_COBALT, h, out);
            return;
        }
        case 'water-real-shallows': {
            const swell = fbm(wx * 0.045 + t * 0.14, wy * 0.055, 3, 4601);
            const w1 = 0.5 + 0.5 * Math.sin(wy * 0.48 + wx * 0.12 + swell * 4.2 + t * 1.6);
            const w2 = 0.5 + 0.5 * Math.sin(wy * 0.85 - wx * 0.22 + swell * 3.1 - t * 1.1);
            let h = 0.28 + swell * 0.22 + w1 * 0.18 + w2 * 0.08;
            if (shoreEffects) {
                if (sh < 5.5) h += (1 - sh / 5.5) * 0.28;
                if (sh < 1.1) h = Math.max(h, 0.94);
                if (sd < 6.0) h -= (1 - sd / 6.0) * 0.22;
            }
            writeRamp(WATER_RAMP_REAL, h, out);
            return;
        }
        case 'water-hd2d-lake':
        default: {
            const ux = wx * 0.042 + t * 0.08;
            const uy = wy * 0.048 - t * 0.02;
            const swell = fbm(ux, uy, 3, 4701);
            const wx2 = (fbm(ux * 1.1 + 3.7, uy * 1.1 - 2.1, 2, 4705) - 0.5) * 0.85;
            const wy2 = (fbm(ux * 1.1 - 5.3, uy * 1.1 + 4.9, 2, 4709) - 0.5) * 0.85;
            const caust = Math.pow(1 - smoothstep(0.0, 0.22, worley((ux + wx2) * 1.35, (uy + wy2) * 1.35 + Math.sin(t * 0.7) * 0.14, 4711, 0.9).edge), 1.45);
            let h = 0.38 + (swell - 0.5) * 0.26 + caust * 0.22;
            if (shoreEffects) {
                if (sh < 4.5) h += (1 - sh / 4.5) * 0.16;
                if (sh < 1.0) h = lerp(h, 0.92, 0.65);
                if (sd < 6.0) h -= (1 - sd / 6.0) * 0.28;
            }
            if (hash2(Math.floor(wx * 2), Math.floor(wy * 2), 4721 + Math.floor(t * 3)) > 0.9985 && caust > 0.5) {
                out[0] = 228; out[1] = 244; out[2] = 255; return;
            }
            writeRamp(WATER_RAMP_HD2D, h, out);
        }
    }
}

export function shadeWaterfall(presetId: string, wx: number, wy: number, t: number, shore: number, _shadow: number, shoreEffects: boolean, out: Rgb): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const sh = shoreEffects ? shore : 99;
    const drop = wy * 0.095 - t * 0.95;

    switch (presetId) {
        case 'fall-evermore-streaks': {
            const col = fbm(wx * 0.28, drop * 0.38, 2, 5101);
            const band = 0.5 + 0.5 * Math.sin(wy * 0.28 - t * 5.0 + col * 3.0);
            let h = 0.26 + col * 0.52 + band * 0.18;
            if (sh < 1.2) h += 0.16;
            writePaletteDither(FALL_PAL_SNES, h, ix, iy, 0.08, out);
            return;
        }
        case 'fall-foam-cascade': {
            const churn = ridgedFbm(wx * 0.22, drop * 0.45, 3, 5201);
            let h = 0.34 + churn * 0.64;
            if (sh < 1.8) h = Math.max(h, 0.86);
            writePaletteDither(FALL_PAL_SNES, h, ix, iy, 0.09, out);
            return;
        }
        case 'fall-real-rapids': {
            const rib = ridgedFbm(wx * 0.19, drop * 0.55, 3, 5301);
            const spray = fbm(wx * 0.36, drop * 0.9, 2, 5311);
            let h = 0.2 + rib * 0.58 + (spray - 0.5) * 0.28;
            if (sh < 2.2) h += (1 - sh / 2.2) * 0.22;
            writeRamp(FALL_RAMP_HD2D, h, out);
            return;
        }
        case 'fall-hd2d-mist':
        default: {
            const stream = fbm(wx * 0.24, drop * 0.35, 3, 5401);
            const foam = Math.pow(smoothstep(0.48, 0.92, ridgedFbm(wx * 0.18, drop * 0.48, 2, 5411)), 1.3);
            let h = 0.3 + stream * 0.36 + foam * 0.36;
            if (sh < 2.2) h = Math.max(h, 0.68 - sh * 0.08);
            if (hash2(Math.floor(wx * 2), Math.floor(wy * 2), 5421 + Math.floor(t * 4)) > 0.994 && foam > 0.4) {
                out[0] = 240; out[1] = 250; out[2] = 255; return;
            }
            writeRamp(FALL_RAMP_HD2D, h, out);
        }
    }
}

export function shadeSwamp(presetId: string, wx: number, wy: number, t: number, shore: number, shadow: number, shoreEffects: boolean, out: Rgb): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const sh = shoreEffects ? shore : 99;
    const sd = shoreEffects ? shadow : 99;

    switch (presetId) {
        case 'swamp-evermore-mire': {
            const bog = fbm(wx * 0.06 + t * 0.03, wy * 0.06, 2, 6101);
            let h = 0.42 + (bog - 0.5) * 0.36;
            if (sh < 1.3) h -= 0.2;
            writePaletteDither(SWAMP_PAL_SNES, h, ix, iy, 0.09, out);
            return;
        }
        case 'swamp-bubbling-bog': {
            const bog = fbm(wx * 0.055 + t * 0.03, wy * 0.055, 2, 6201);
            let h = 0.36 + (bog - 0.5) * 0.28;
            const b = worley(wx * 0.075, wy * 0.075 - t * 0.04, 6211, 0.86);
            if (b.cellId > 0.72 && sh > 1.8) {
                if (b.f1 < 0.14) h = 0.94;
                else if (b.f1 < 0.2) h = 0.12;
            }
            writePaletteDither(SWAMP_PAL_SNES, h, ix, iy, 0.08, out);
            return;
        }
        case 'swamp-quicksand-drift': {
            const cx = ((wx % 256) + 256) % 256 - 128;
            const cy = ((wy % 224) + 224) % 224 - 112;
            const ang = Math.atan2(cy, cx) + Math.hypot(cx, cy) * 0.045 - t * 0.35;
            const swirl = 0.5 + 0.5 * Math.sin(ang * 3.0 + fbm(wx * 0.06, wy * 0.06, 2, 6301) * 3.2);
            const grain = fbm(wx * 0.22, wy * 0.22, 2, 6311);
            let h = 0.36 + swirl * 0.34 + (grain - 0.5) * 0.18;
            if (sd < 5.5) h -= (1 - sd / 5.5) * 0.24;
            writeRamp(SAND_RAMP, h, out);
            return;
        }
        case 'swamp-toxic-sludge': {
            const ooze = fbm(wx * 0.055 + t * 0.05, wy * 0.055 - t * 0.03, 3, 6401);
            const vein = 1 - smoothstep(0.0, 0.24, worley(wx * 0.07 + t * 0.04, wy * 0.07, 6411, 0.9).edge);
            let h = 0.34 + ooze * 0.36 + vein * 0.28;
            if (sd < 5.0) h -= (1 - sd / 5.0) * 0.22;
            writeRamp(SLUDGE_RAMP, h, out);
            return;
        }
        case 'swamp-hd2d-ooze':
        default: {
            const bog = fbm(wx * 0.048 + t * 0.03, wy * 0.048 - t * 0.02, 3, 6501);
            const algae = ridgedFbm(wx * 0.075, wy * 0.075 + t * 0.02, 2, 6511);
            let h = 0.34 + bog * 0.32 + algae * 0.2;
            const b = worley(wx * 0.072, wy * 0.072 - t * 0.03, 6521, 0.88);
            if (b.cellId > 0.78 && b.f1 < 0.14 && sh > 2.0) h = 0.88;
            if (shoreEffects) {
                if (sd < 5.5) h -= (1 - sd / 5.5) * 0.26;
                if (sh < 1.2) h -= 0.16;
            }
            writeRamp(SWAMP_RAMP_HD2D, h, out);
        }
    }
}
