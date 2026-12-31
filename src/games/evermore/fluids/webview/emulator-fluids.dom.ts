// Ownership: live emulator screen override hook for Evermore fluids.
// Bundled by tools/bundle-pages.mts as dist/webview/evermore-fluids.js (global EvermoreFluids).
// Exposes globalThis.gamePostProcessScreen called by core/emulator/webview/page/03b-render-loop.js.

import { DEFAULT_FLUID_CONFIG, readFluidConfig, type FluidConfig } from '../model/catalog';
import { processFluidFrame } from '../model/processor';

let activeConfig: FluidConfig = DEFAULT_FLUID_CONFIG;

interface PreStateLike {
    mapId?: number;
    camX?: number;
    camY?: number;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', (ev: MessageEvent) => {
        const m = ev.data;
        if (m && m.command === 'evermoreFluidsConfig') {
            activeConfig = readFluidConfig(m.config);
        }
    });
}

export function getFluidConfig(): FluidConfig {
    return activeConfig;
}

export function setFluidConfig(next: unknown): void {
    activeConfig = readFluidConfig(next);
}

(globalThis as Record<string, unknown>).gamePostProcessScreen = function (
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    preState: PreStateLike | null | undefined,
    frameCount: number,
): void {
    if (!activeConfig.enabled) return;
    const roomId = typeof preState?.mapId === 'number' ? preState.mapId : -1;
    if (roomId < 0) return;
    processFluidFrame(rgba, width, height, {
        config: activeConfig,
        roomId,
        camX: typeof preState?.camX === 'number' ? preState.camX : 0,
        camY: typeof preState?.camY === 'number' ? preState.camY : 0,
        timeSec: (frameCount || 0) / 60,
        snesScale: width / 256,
        protectHud: true,
    });
};
