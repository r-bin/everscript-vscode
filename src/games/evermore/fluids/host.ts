// Ownership: host side of the Fluids plugin — validates/persists settings, notifies the emulator,
// and decodes a cached 256x224 fluid showcase crop from the user's ROM via ../maps.

import * as maps from '../maps';
import {
    DEFAULT_FLUID_CONFIG,
    FLUID_ROOMS,
    readFluidConfig,
    type FluidCategory,
    type FluidConfig,
} from './model/catalog';
import { classifyFluidPixel } from './model/processor';

export const FLUIDS_CONFIG_KEY = 'everscript.fluidsConfig';

export interface FluidsHostContext {
    post(msg: unknown): void;
    loadRom(): Uint8Array | null;
    loadConfig(): unknown;
    saveConfig(config: FluidConfig): void;
    onConfigChanged?(config: FluidConfig): void;
    switchRom?(): void;
}

const CROP_W = 256;
const CROP_H = 224;

interface CachedCrop {
    roomId: number;
    width: number;
    height: number;
    camX: number;
    camY: number;
    pixels: Uint8Array;
}

let cachedRom: Uint8Array | null = null;
const cropCache = new Map<number, CachedCrop>();

export function clearFluidsCache(): void {
    cachedRom = null;
    cropCache.clear();
}

function maskFor(cats: readonly FluidCategory[]): number {
    let m = 0;
    for (const c of cats) {
        if (c === 'water') m |= 1;
        else if (c === 'lava') m |= 2;
        else if (c === 'waterfall') m |= 4;
        else if (c === 'swamp') m |= 8;
    }
    return m;
}

/** Pick the 256x224 window with a balanced mix of fluid (25-65%) and rock shoreline so presets shine immediately. */
function pickShowcaseCrop(
    data: Uint8Array,
    fullW: number,
    fullH: number,
    cats: readonly FluidCategory[],
): { camX: number; camY: number } {
    if (fullW <= CROP_W && fullH <= CROP_H) return { camX: 0, camY: 0 };
    const allowed = maskFor(cats);
    const maxX = Math.max(0, fullW - CROP_W);
    const maxY = Math.max(0, fullH - CROP_H);
    const stepX = Math.max(32, Math.floor(maxX / 8));
    const stepY = Math.max(32, Math.floor(maxY / 8));
    let bestX = Math.floor(maxX / 2);
    let bestY = Math.floor(maxY / 2);
    let bestScore = -1;

    for (let cy = 0; cy <= maxY; cy += stepY) {
        for (let cx = 0; cx <= maxX; cx += stepX) {
            let fluid = 0;
            let total = 0;
            for (let y = 0; y < CROP_H; y += 8) {
                const row = (cy + y) * fullW;
                for (let x = 0; x < CROP_W; x += 8) {
                    const pi = (row + cx + x) * 4;
                    if (classifyFluidPixel(data[pi], data[pi + 1], data[pi + 2], allowed) !== 0) fluid++;
                    total++;
                }
            }
            const frac = total > 0 ? fluid / total : 0;
            // Peak score around 40% fluid / 60% shoreline & terrain
            const score = frac <= 0.02 ? 0 : 1 - Math.abs(frac - 0.4);
            if (score > bestScore) {
                bestScore = score;
                bestX = cx;
                bestY = cy;
            }
        }
    }
    return { camX: bestX, camY: bestY };
}

function decodePreviewCrop(rom: Uint8Array, roomId: number): CachedCrop | null {
    if (cachedRom !== rom) {
        cachedRom = rom;
        cropCache.clear();
    }
    const hit = cropCache.get(roomId);
    if (hit) return hit;

    const entry = FLUID_ROOMS.find((r) => r.roomId === roomId);
    try {
        const room = maps.decodeRoom(rom, roomId);
        const comp = maps.renderRoomComposite(rom, room);
        const { camX, camY } = pickShowcaseCrop(comp.data, comp.width, comp.height, entry?.categories ?? ['water', 'lava', 'waterfall', 'swamp']);
        const pixels = new Uint8Array(CROP_W * CROP_H * 4);
        for (let y = 0; y < CROP_H; y++) {
            const sy = camY + y;
            if (sy >= comp.height) break;
            for (let x = 0; x < CROP_W; x++) {
                const sx = camX + x;
                if (sx >= comp.width) break;
                const si = (sy * comp.width + sx) * 4;
                const di = (y * CROP_W + x) * 4;
                pixels[di] = comp.data[si];
                pixels[di + 1] = comp.data[si + 1];
                pixels[di + 2] = comp.data[si + 2];
                pixels[di + 3] = 255;
            }
        }
        const crop: CachedCrop = { roomId, width: CROP_W, height: CROP_H, camX, camY, pixels };
        cropCache.set(roomId, crop);
        return crop;
    } catch {
        return null;
    }
}

export function handlesFluidsMessage(cmd: unknown): boolean {
    return cmd === 'fluidsInit'
        || cmd === 'fluidsSetConfig'
        || cmd === 'fluidsResetConfig'
        || cmd === 'fluidsLoadRoom'
        || cmd === 'fluidsSwitchRom';
}

export function handleFluidsMessage(msg: { command: string; config?: unknown; roomId?: unknown }, ctx: FluidsHostContext): void {
    if (msg.command === 'fluidsSwitchRom') {
        ctx.switchRom?.();
        return;
    }
    if (msg.command === 'fluidsSetConfig') {
        const config = readFluidConfig(msg.config);
        ctx.saveConfig(config);
        ctx.onConfigChanged?.(config);
        ctx.post({ command: 'fluidsConfig', config });
        return;
    }
    if (msg.command === 'fluidsResetConfig') {
        ctx.saveConfig(DEFAULT_FLUID_CONFIG);
        ctx.onConfigChanged?.(DEFAULT_FLUID_CONFIG);
        ctx.post({ command: 'fluidsConfig', config: DEFAULT_FLUID_CONFIG });
        return;
    }
    const config = readFluidConfig(ctx.loadConfig());
    const rom = ctx.loadRom();
    if (msg.command === 'fluidsInit') {
        const roomId = typeof msg.roomId === 'number' ? msg.roomId : 0x07;
        const crop = rom ? decodePreviewCrop(rom, roomId) : null;
        ctx.post({
            command: 'fluidsState',
            config,
            hasRom: !!rom,
            room: crop ? { roomId: crop.roomId, width: crop.width, height: crop.height, camX: crop.camX, camY: crop.camY, pixels: crop.pixels } : null,
        });
        return;
    }
    if (msg.command === 'fluidsLoadRoom') {
        const roomId = typeof msg.roomId === 'number' ? msg.roomId : 0x07;
        const crop = rom ? decodePreviewCrop(rom, roomId) : null;
        ctx.post({
            command: 'fluidsRoom',
            hasRom: !!rom,
            roomId,
            room: crop ? { roomId: crop.roomId, width: crop.width, height: crop.height, camX: crop.camX, camY: crop.camY, pixels: crop.pixels } : null,
        });
    }
}
