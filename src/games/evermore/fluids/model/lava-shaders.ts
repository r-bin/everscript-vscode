// Ownership: procedural Lava shaders (V11-V20 vanilla-calibrated + Round-1 dramatic V01/V03/V05/V08/V09).
// Pure TS (Node- and browser-safe), anchored to the measured US ROM Volcano Core palette (#C16929 base).

import { clamp01, fbm, hash2, hexRgb, lerp, ridgedFbm, smoothstep, snesPal, worley, writePaletteDither, writeRamp, type RampStop, type Rgb } from './noise';

const PAL_V11 = snesPal(['#984818', '#b05820', '#c06828', '#c87030', '#d8843c', '#e8bc74']);
const PAL_V12 = snesPal(['#883c18', '#a04c1c', '#b85c24', '#c06828', '#d07430', '#d8883c', '#e4a454', '#e8c078']);
const PAL_V13 = snesPal(['#984818', '#ac5820', '#c06828', '#cc7834', '#dc9044', '#e8c074']);
const PAL_V14 = snesPal(['#602810', '#843818', '#a4501c', '#c06828', '#cc7430', '#d88c40', '#e8bc74']);
const PAL_V15 = snesPal(['#7c3414', '#944418', '#ac541c', '#c06828', '#cc7830', '#d88c38', '#e4a44c', '#ecbc64', '#f0d48c']);
const PAL_V16 = snesPal(['#4a2416', '#6c3218', '#96461c', '#c06828', '#cc7430', '#dc8c40', '#e8bc74']);
const PAL_V01 = snesPal(['#240804', '#4e1208', '#862208', '#be400c', '#e46c14', '#f8a424', '#fcdc60', '#fff4b0']);
const PAL_V03 = snesPal(['#5c0c08', '#8c1808', '#bc2c08', '#dc4c0c', '#f07014', '#f89820', '#fcd044', '#fff098']);
const PAL_V05 = snesPal(['#201416', '#321a18', '#4c1e14', '#72200c', '#9c2808', '#c44008', '#e4600c', '#f48618', '#fcac2c', '#fed458', '#fff4a8']);

const RAMP_V17: readonly RampStop[] = [
    [0.00, hexRgb('#6e3018')], [0.20, hexRgb('#a44d20')], [0.50, hexRgb('#c66c2b')],
    [0.78, hexRgb('#da8539')], [0.94, hexRgb('#e8a758')], [1.00, hexRgb('#efd08e')],
];
const RAMP_V18: readonly RampStop[] = [
    [0.00, hexRgb('#6c2b14')], [0.25, hexRgb('#a4481c')], [0.55, hexRgb('#c46224')],
    [0.82, hexRgb('#d87c32')], [1.00, hexRgb('#e4a254')],
];
const RAMP_V19: readonly RampStop[] = [
    [0.00, hexRgb('#783416')], [0.24, hexRgb('#a4501e')], [0.52, hexRgb('#c26929')],
    [0.78, hexRgb('#d68236')], [0.94, hexRgb('#e2a656')], [1.00, hexRgb('#ebc680')],
];
const RAMP_V20: readonly RampStop[] = [
    [0.00, hexRgb('#5c2814')], [0.18, hexRgb('#8a3e1a')], [0.42, hexRgb('#b85c24')],
    [0.58, hexRgb('#c86e2c')], [0.80, hexRgb('#df903f')], [0.95, hexRgb('#ebc06c')], [1.00, hexRgb('#f4dfa0')],
];
const RAMP_BLACKBODY: readonly RampStop[] = [
    [0.00, hexRgb('#0d090a')], [0.14, hexRgb('#240a08')], [0.30, hexRgb('#621007')],
    [0.48, hexRgb('#b62508')], [0.66, hexRgb('#ea5b0c')], [0.82, hexRgb('#ffa622')],
    [0.93, hexRgb('#ffe26a')], [1.00, hexRgb('#fff9cc')],
];

/**
 * Evaluate one lava sample in world space (SNES pixels, 256x224 per screen).
 * `shore` and `shadow` are in SNES pixels from the nearest non-fluid rock / top-left rock edge.
 */
export function shadeLava(
    presetId: string,
    wx: number,
    wy: number,
    t: number,
    shore: number,
    shadow: number,
    shoreEffects: boolean,
    out: Rgb,
): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const sh = shoreEffects ? shore : 99;
    const sd = shoreEffects ? shadow : 99;

    switch (presetId) {
        case 'v11': {
            const mottle = fbm(wx * 0.055 + t * 0.06, wy * 0.055 - t * 0.03, 3, 2101);
            const fine = fbm(wx * 0.22 - t * 0.08, wy * 0.22 + t * 0.04, 2, 2111);
            let h = 0.44 + (mottle - 0.5) * 0.24 + (fine - 0.5) * 0.09;
            if (sh < 1.2) h -= 0.26;
            else if (sh < 2.2) h -= (1 - (sh - 1.2)) * 0.1;
            const bub = worley(wx * 0.068, wy * 0.068 - t * 0.04, 2121, 0.88);
            if (bub.cellId > 0.78 && sh > 2.2) {
                if (bub.f1 < 0.09 && bub.dx < 0.03 && bub.dy < 0.03) { out[0] = PAL_V11[5][0]; out[1] = PAL_V11[5][1]; out[2] = PAL_V11[5][2]; return; }
                if (bub.f1 < 0.14) { out[0] = PAL_V11[4][0]; out[1] = PAL_V11[4][1]; out[2] = PAL_V11[4][2]; return; }
                if (bub.f1 < 0.19 && bub.dy > 0.02) { out[0] = PAL_V11[1][0]; out[1] = PAL_V11[1][1]; out[2] = PAL_V11[1][2]; return; }
            }
            writePaletteDither(PAL_V11, h, ix, iy, 0.07, out);
            return;
        }
        case 'v12': {
            const wob = Math.round(Math.sin(wy * 0.19 + t * 1.4) * 1.0 + Math.sin(wy * 0.08 - t * 0.8) * 0.8);
            const qx = wx + wob;
            const cur = fbm(qx * 0.046 + t * 0.08, wy * 0.038 - t * 0.04, 3, 2211);
            const vBand = clamp01(((wy % 224) + 224) % 224 / 224);
            let h = lerp(0.32, 0.62, vBand) + (cur - 0.5) * 0.28 + Math.sin(wy * 0.34 + cur * 2.0 + t) * 0.035;
            const bub = worley(qx * 0.064, wy * 0.064 - t * 0.05, 2231, 0.85);
            if (bub.cellId > 0.81 && sh > 2.0) {
                if (bub.f1 < 0.09) h = 0.92;
                else if (bub.f1 < 0.16) h = 0.66;
                else if (bub.f1 < 0.21 && bub.dy > 0) h = 0.18;
            }
            if (sh < 1.3) h -= 0.18;
            writePaletteDither(PAL_V12, h, ix, iy, 0.085, out);
            return;
        }
        case 'v13': {
            const u = wx * 0.032 + t * 0.04;
            const v = wy * 0.034 - t * 0.025;
            const swell = fbm(u, v, 3, 2311);
            const wave = 0.5 + 0.5 * Math.sin((u * 3.1 + v * 2.0) + swell * 3.6);
            let h = 0.28 + swell * 0.34 + wave * 0.18;
            const bub = worley(wx * 0.055, wy * 0.055 - t * 0.03, 2321, 0.85);
            if (bub.cellId > 0.7 && sh > 2.4 && bub.f1 < 0.22) {
                const domeLit = clamp01(0.5 - (bub.dx + bub.dy) * 2.6);
                h = lerp(0.18, 0.96, domeLit);
                if (bub.f1 > 0.17 && bub.dy > 0.03) h = 0.06;
            }
            if (sh < 1.1) h -= 0.22;
            writePaletteDither(PAL_V13, h, ix, iy, 0.09, out);
            return;
        }
        case 'v14': {
            const rip = fbm(wx * 0.048 + t * 0.05, wy * 0.065, 2, 2401);
            let h = 0.56 + (rip - 0.5) * 0.15;
            if (shoreEffects) {
                h += Math.sin(sh * 2.5 - t * 1.6 - rip * 1.4) * Math.exp(-sh / 4.2) * 0.09;
                if (sd < 4.5) h -= (1 - sd / 4.5) * 0.34;
                if (sh < 1.1) h = Math.min(h, 0.14);
                else if (sh < 2.5) h -= (1 - (sh - 1.1) / 1.4) * 0.24;
            }
            const bub = worley(wx * 0.065, wy * 0.065 - t * 0.04, 2421, 0.86);
            if (bub.cellId > 0.82 && bub.f1 < 0.11 && sh > 3.0) h = (bub.dx + bub.dy < 0) ? 0.94 : 0.72;
            writePaletteDither(PAL_V14, h, ix, iy, 0.06, out);
            return;
        }
        case 'v15': {
            const plume = fbm(wx * 0.038 + t * 0.05, wy * 0.038 - t * 0.03, 3, 2511);
            const skin = fbm(wx * 0.075 - t * 0.04, wy * 0.075 + t * 0.03, 3, 2521);
            let h = 0.36 + Math.pow(smoothstep(0.28, 0.82, plume), 1.25) * 0.44 - (skin - 0.5) * 0.16;
            const sparkT = Math.floor(t * 2);
            if (hash2(ix, iy, 2531 + sparkT) > 0.996 && plume > 0.52 && sh > 1.8) {
                const c = PAL_V15[8]; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; return;
            }
            if (sh < 1.3) h -= 0.18;
            writePaletteDither(PAL_V15, h, ix, iy, 0.08, out);
            return;
        }
        case 'v16': {
            const flow = fbm(wx * 0.052 + t * 0.06, wy * 0.048, 3, 2611);
            const grit = fbm(wx * 0.18, wy * 0.18, 2, 2621);
            let h = 0.54 + (flow - 0.5) * 0.22 + (grit - 0.5) * 0.08;
            const cove = shoreEffects ? (1 - smoothstep(0.0, 7.0, sh)) * 0.12 : 0;
            const fm = fbm(wx * 0.095 + t * 0.03, wy * 0.095 - t * 0.02, 3, 2631);
            const chip = worley(wx * 0.12 + t * 0.02, wy * 0.12, 2637, 0.9);
            const isChip = chip.cellId > 0.66 && chip.f1 < 0.24 && fm > 0.34;
            if (fm + cove > 0.61 || isChip) h = (fm + cove > 0.68 || (isChip && chip.f1 < 0.16)) ? 0.02 : 0.16;
            if (sh < 0.95 && h > 0.28) h -= 0.2;
            writePaletteDither(PAL_V16, h, ix, iy, 0.075, out);
            return;
        }
        case 'v17': {
            const ux = wx * 0.018 + t * 0.03;
            const uy = wy * 0.018 - t * 0.02;
            const dx = (fbm(ux * 1.15, uy * 1.15, 2, 2701) - 0.5) * 1.25;
            const dy = (fbm(ux * 1.15 + 12.1, uy * 1.15 - 7.3, 2, 2705) - 0.5) * 1.25;
            const broad = fbm(ux + dx, uy + dy, 3, 2711);
            const micro = fbm(wx * 0.11, wy * 0.11, 2, 2721);
            const cells = worley((ux + dx) * 1.55, (uy + dy) * 1.55, 2731, 0.92);
            const jag = (fbm(wx * 0.08, wy * 0.08, 2, 2741) - 0.5) * 0.045;
            const te = Math.max(0, cells.edge + jag);
            const tm = smoothstep(0.32, 0.78, fbm(ux * 1.2, uy * 1.2, 2, 2751));
            const thread = (1 - smoothstep(0, 0.05 + tm * 0.035, te)) * (0.48 + tm * 0.42);
            let h = 0.44 + (broad - 0.5) * 0.34 + (micro - 0.5) * 0.08 + Math.exp(-te * 12) * 0.08;
            h = lerp(h, 0.06 + micro * 0.12, thread);
            if (shoreEffects) {
                if (sd < 6.0) h *= lerp(0.7, 1.0, sd / 6.0);
                h = lerp(h * 0.78, h, smoothstep(0, 2.8, sh));
            }
            writeRamp(RAMP_V17, h, out);
            return;
        }
        case 'v18': {
            const def = shoreEffects ? Math.exp(-sh / 12.0) * 0.85 : 0;
            const u = (wx * 0.84 + wy * 0.54) * 0.022 + def - t * 0.08;
            const v = (-wx * 0.54 + wy * 0.84) * 0.028;
            const lobe = fbm(u * 1.1, v * 1.1, 3, 2811);
            const fold = 0.5 + 0.5 * Math.sin(u * 5.2 + Math.sin(v * 2.8 + lobe * 3.8) * 1.4 + lobe * 3.2);
            const micro = fbm(wx * 0.14, wy * 0.14, 2, 2821);
            let h = 0.28 + fold * 0.44 + (lobe - 0.5) * 0.22 + (micro - 0.5) * 0.08;
            h -= Math.pow(1 - fold, 3.8) * 0.42;
            if (shoreEffects) {
                if (sd < 6.0) h -= (1 - sd / 6.0) * 0.22;
                h = lerp(h - 0.14, h, smoothstep(0, 3.0, sh));
            }
            writeRamp(RAMP_V18, h, out);
            return;
        }
        case 'v19': {
            const vDepth = clamp01(((wy % 224) + 224) % 224 / 224);
            const haze = fbm(wx * 0.026 + t * 0.04, wy * 0.026 - t * 0.02, 3, 2911);
            const grain = fbm(wx * 0.18, wy * 0.18, 2, 2921);
            let h = lerp(0.4, 0.58, vDepth) + (haze - 0.5) * 0.24 + (grain - 0.5) * 0.09;
            const cell = worley(wx * 0.046 + (haze - 0.5) * 0.35, wy * 0.046 - t * 0.03, 2931, 0.86);
            if (cell.cellId > 0.6 && sh > 3.2) {
                const r = 0.13 + (cell.cellId - 0.6) * 0.14;
                const u = cell.f1 / r;
                if (u < 1.0) {
                    const crown = Math.pow(1 - u * u, 0.65);
                    const lit = clamp01(0.55 - (cell.dx * 0.45 + cell.dy * 0.5) / r * 0.5);
                    h = lerp(h, 0.38 + crown * 0.42 + (lit - 0.5) * 0.2, crown * 0.8);
                } else if (u < 1.65) {
                    h += Math.sin((u - 1.0) * 10.5 - t * 2.2) * Math.exp(-(u - 1.0) * 3.4) * 0.11;
                }
            }
            if (shoreEffects) {
                if (sd < 6.0) h -= (1 - sd / 6.0) * 0.22;
                h = lerp(h - 0.12, h, smoothstep(0, 3.2, sh));
            }
            writeRamp(RAMP_V19, h, out);
            return;
        }
        case 'v01': {
            const dx = (fbm(wx * 0.055, wy * 0.055, 2, 101) - 0.5) * 1.4;
            const dy = (fbm(wx * 0.055 + 11.2, wy * 0.055 - 6.7, 2, 107) - 0.5) * 1.4;
            const c = worley(wx * 0.058 + dx + t * 0.03, wy * 0.058 + dy, 202, 0.9);
            const swirl = fbm(wx * 0.1 + dx, wy * 0.1 + dy - t * 0.04, 2, 303);
            let h = 0.14 + 0.68 * Math.pow(smoothstep(0.05, 0.42, c.edge), 0.78) + (swirl - 0.5) * 0.32;
            if (sh < 1.0) h -= 0.38;
            else if (sh < 2.2) h -= (1 - (sh - 1.0) / 1.2) * 0.24;
            writePaletteDither(PAL_V01, h, ix, iy, 0.09, out);
            return;
        }
        case 'v03': {
            const wob = Math.round(Math.sin(wy * 0.27 + t * 2.6) * 1.6 + Math.sin(wy * 0.11 - t * 1.2) * 1.2);
            const qx = wx + wob;
            const vGrad = clamp01(((wy % 224) + 224) % 224 / 224);
            const swirl = ridgedFbm(qx * 0.085, wy * 0.085 - t * 0.08, 3, 712);
            let h = lerp(0.18, 0.72, vGrad) + (swirl - 0.45) * 0.48 + Math.sin(wy * 0.55 + t * 2.2) * 0.06;
            const bub = worley(qx * 0.072, wy * 0.072 - t * 0.07, 734, 0.84);
            if (bub.cellId > 0.64) {
                const br = 0.2 + (bub.cellId - 0.64) * 0.26;
                if (bub.f1 < br && bub.f1 > br - 0.065) h = Math.max(h, 0.85);
                else if (bub.f1 >= br && bub.f1 < br + 0.055) h = Math.min(h, 0.34);
                else if (bub.f1 < br * 0.42) h = 0.96;
            }
            if (sh < 1.1) h -= 0.28;
            writePaletteDither(PAL_V03, h, ix, iy, 0.11, out);
            return;
        }
        case 'v05': {
            const wn = fbm(wx * 0.04, wy * 0.04, 2, 901) - 0.5;
            const u = wx * 0.075 + wy * 0.032 + (shoreEffects ? Math.exp(-sh / 6.5) * 2.0 : 0) + wn * 3.0 - t * 0.18;
            const v = wy * 0.055 - wx * 0.022;
            const lobe = fbm(u * 0.8, v * 0.8, 2, 912);
            const phase = u * 4.4 + Math.sin(v * 3.1 + lobe * 4.2) * 1.4 + lobe * 3.2;
            const trough = Math.pow(clamp01(Math.sin(phase) * -0.5 + 0.5), 2.7);
            const zone = smoothstep(0.28, 0.76, fbm(wx * 0.032, wy * 0.032, 2, 923));
            let h = trough * (0.5 + 0.54 * zone) + (1 - trough) * 0.12;
            if (sh < 1.1) h *= 0.72;
            writePaletteDither(PAL_V05, h, ix, iy, 0.08, out);
            return;
        }
        case 'v08': {
            const ux = wx * 0.028 + t * 0.02;
            const uy = wy * 0.028;
            const cell = worley(ux * 1.85, uy * 1.85, 1231, 0.92);
            const rope = 0.5 + 0.5 * Math.sin((ux * 4.5 + uy * 2.8) + fbm(ux, uy, 2, 1211) * 5.0);
            const jag = (fbm(wx * 0.14, wy * 0.14, 2, 1277) - 0.5) * 0.055;
            const crackMod = fbm(wx * 0.022, wy * 0.022, 2, 1251);
            const edgeJ = Math.max(0, cell.edge + jag);
            const heat = Math.pow(1 - smoothstep(0, 0.068 + crackMod * 0.11, edgeJ), 1.4) * lerp(0.58, 1.0, smoothstep(0, 4.5, sh));
            if (heat > 0.14) {
                writeRamp(RAMP_BLACKBODY, clamp01(0.2 + heat * 0.8), out);
                return;
            }
            const sheen = smoothstep(0.35, 0.95, rope) * 26;
            const bounce = Math.exp(-edgeJ * 7.2) * (0.28 + crackMod * 0.4);
            out[0] = Math.min(255, Math.round(28 + sheen + bounce * 130));
            out[1] = Math.min(255, Math.round(24 + sheen * 0.95 + bounce * 26));
            out[2] = Math.min(255, Math.round(27 + sheen * 1.05 + bounce * 4));
            return;
        }
        case 'v09': {
            const u0 = (wx * 0.82 + wy * 0.57) * 0.016 - t * 0.18;
            const v0 = (-wx * 0.57 + wy * 0.82) * 0.03;
            const streak = ridgedFbm(u0 * 2.0, v0 * 3.2, 3, 1311);
            const raftF = fbm(u0 * 1.9 + 3.4, v0 * 1.4 - 1.7, 3, 1341) + (shoreEffects ? (1 - smoothstep(1.2, 8.0, sh)) * 0.09 : 0);
            const isRaft = smoothstep(0.57, 0.65, raftF);
            writeRamp(RAMP_BLACKBODY, clamp01(0.32 + streak * 0.58), out);
            const rim = 1 - smoothstep(0.56, 0.72, raftF);
            out[0] = Math.round(lerp(out[0], 26 + rim * 95, isRaft));
            out[1] = Math.round(lerp(out[1], 19 + rim * 22, isRaft));
            out[2] = Math.round(lerp(out[2], 20, isRaft));
            return;
        }
        case 'v20':
        default: {
            // V20: Painterly HD-2D Volcanic Lake (default sweet spot)
            const ux = wx * 0.032 + t * 0.04;
            const uy = wy * 0.036 - t * 0.025;
            const dx = (fbm(ux * 1.05, uy * 1.05, 2, 3001) - 0.5) * 1.25;
            const dy = (fbm(ux * 1.05 + 14.3, uy * 1.05 - 8.7, 2, 3007) - 0.5) * 1.25;
            const swell = fbm(ux + dx, uy + dy, 3, 3011);
            const cur = fbm((ux + dx) * 1.85 + 4.1, (uy + dy) * 1.2 - 2.3, 2, 3021);
            const threads = worley((ux + dx) * 1.65, (uy + dy) * 1.65, 3031, 0.9);
            const thread = (1 - smoothstep(0, 0.055, threads.edge)) * smoothstep(0.38, 0.78, cur) * 0.36;

            const vNorm = clamp01(((wy % 224) + 224) % 224 / 224);
            let h = lerp(0.38, 0.62, vNorm) + (swell - 0.5) * 0.3 + (cur - 0.5) * 0.14 - thread * 0.52;

            const bub = worley(wx * 0.064, wy * 0.064 - t * 0.04, 3041, 0.86);
            if (bub.cellId > 0.76 && sh > 2.2 && bub.f1 < 0.2) {
                const lit = clamp01(0.55 - (bub.dx + bub.dy) / 0.2 * 0.45);
                h = lerp(h, 0.26 + lit * 0.68, smoothstep(1.0, 0.6, bub.f1 / 0.2));
            }
            if (shoreEffects) {
                if (sd < 6.5) h -= (1 - sd / 6.5) * 0.28;
                h += Math.exp(-Math.pow((sh - 2.4) / 1.8, 2)) * 0.08;
                if (sh < 1.1) h -= (1 - sh / 1.1) * 0.2;
            }
            const sparkT = Math.floor(t * 2);
            if (hash2(Math.floor(wx * 2), Math.floor(wy * 2), 3051 + sparkT) > 0.9985 && swell > 0.5 && sh > 1.5) {
                out[0] = 246; out[1] = 224; out[2] = 152; return;
            }
            writeRamp(RAMP_V20, h, out);
        }
    }
}
