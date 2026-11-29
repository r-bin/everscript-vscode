// The SoC temperature (hottest die sensor, °C) and macOS thermal state, without sudo.
//   node tools/heat/heat.mts            one sample: "52.3 °C  nominal"
//   node tools/heat/heat.mts --watch    one sample a second until Ctrl-C
// The reader is soc-temp.swift, compiled once into out/heat/ (swiftc ships with the Xcode CLT).
// Used by govern.mts to hold the machine warm (test-discipline skill §4).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const ROOT = join(import.meta.dirname, '../..');
const SOURCE = join(import.meta.dirname, 'soc-temp.swift');
const BINARY = join(ROOT, 'out/heat/soc-temp');

export const THERMAL_STATES = ['nominal', 'fair', 'serious', 'critical'] as const;

export interface HeatSample {
    /** Hottest die sensor in °C; -1 when the machine has none (Intel Mac, VM). */
    dieC: number;
    /** NSProcessInfo.thermalState: 0 nominal … 3 critical. */
    thermalState: number;
}

/** Path of the compiled reader, building it when missing or older than its source. */
export function readerPath(): string {
    if (!existsSync(BINARY) || statSync(BINARY).mtimeMs < statSync(SOURCE).mtimeMs) {
        mkdirSync(join(ROOT, 'out/heat'), { recursive: true });
        execFileSync('swiftc', ['-O', SOURCE, '-o', BINARY], { stdio: 'inherit' });
    }
    return BINARY;
}

export function parseSample(line: string): HeatSample | undefined {
    const [die, state] = line.trim().split(/\s+/).map(Number);
    return Number.isFinite(die) && Number.isFinite(state) ? { dieC: die, thermalState: state } : undefined;
}

export function readHeat(): HeatSample {
    const sample = parseSample(execFileSync(readerPath()).toString());
    if (!sample) throw new Error('soc-temp printed no sample');
    return sample;
}

/** Streams one sample every intervalMs; stop it with the returned process's kill(). */
export function watchHeat(intervalMs: number, onSample: (sample: HeatSample) => void): ChildProcess {
    const reader = spawn(readerPath(), [String(intervalMs)], { stdio: ['ignore', 'pipe', 'inherit'] });
    createInterface({ input: reader.stdout! }).on('line', (line) => {
        const sample = parseSample(line);
        if (sample) onSample(sample);
    });
    return reader;
}

export function formatHeat(sample: HeatSample): string {
    return `${sample.dieC.toFixed(1)} °C  ${THERMAL_STATES[sample.thermalState] ?? sample.thermalState}`;
}

if (import.meta.main) {
    if (process.argv.includes('--watch')) watchHeat(1000, (s) => console.log(formatHeat(s)));
    else console.log(formatHeat(readHeat()));
}
