// Runs a command and holds the SoC warm, not hot: when the hottest die sensor passes the target
// the command's whole process group is paused (SIGSTOP), below it resumed (SIGCONT). That is a
// frame-rate cap measured instead of estimated: it works for any tool (MesenCE, node replays,
// the prove tools, the recomp) and adapts to whatever else the machine runs.
//   node tools/heat/govern.mts [--target 70] [--band 6] [--interval 500] [--quiet] -- <command> [args…]
// Pauses at target + band/2, resumes at target - band/2; macOS "serious" thermal state pauses too.
// A paused command does no work, so the emulated result is unchanged, but wall-clock timeouts
// inside it keep counting: govern long jobs (prove, replays), not tiers with short timeouts.
// Exits with the command's exit code; prints the duty cycle and temperatures at the end.
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { formatHeat, watchHeat, type HeatSample } from './heat.mts';

export interface GovernorOptions { target: number; band: number }

/** The hysteresis rule: whether the command should be paused after this sample. */
export function shouldPause(sample: HeatSample, paused: boolean, { target, band }: GovernorOptions): boolean {
    if (sample.thermalState >= 2) return true;
    if (sample.dieC < 0) return false;
    return paused ? sample.dieC > target - band / 2 : sample.dieC >= target + band / 2;
}

function parseArgs(argv: string[]) {
    const split = argv.indexOf('--');
    if (split < 0 || split === argv.length - 1) {
        console.error('usage: node tools/heat/govern.mts [--target 70] [--band 6] [--interval 500] [--quiet] -- <command> [args…]');
        process.exit(2);
    }
    const own = argv.slice(0, split);
    const value = (name: string, fallback: number) => {
        const i = own.indexOf(name);
        return i >= 0 ? Number(own[i + 1]) : fallback;
    };
    return {
        options: { target: value('--target', 70), band: value('--band', 6) },
        interval: value('--interval', 500),
        quiet: own.includes('--quiet'),
        command: argv.slice(split + 1),
    };
}

if (import.meta.main) {
    const { options, interval, quiet, command } = parseArgs(process.argv.slice(2));
    const child = spawn(command[0], command.slice(1), { stdio: 'inherit', detached: true });
    const group = -child.pid!;
    const signalGroup = (signal: NodeJS.Signals) => { try { process.kill(group, signal); } catch { /* already gone */ } };

    let paused = false, samples = 0, pausedSamples = 0, sumC = 0, maxC = -Infinity;
    const reader = watchHeat(interval, (sample) => {
        samples++; sumC += sample.dieC; maxC = Math.max(maxC, sample.dieC);
        const next = shouldPause(sample, paused, options);
        if (next !== paused) {
            signalGroup(next ? 'SIGSTOP' : 'SIGCONT');
            if (!quiet) console.error(`[govern] ${next ? 'pause ' : 'resume'} at ${formatHeat(sample)}`);
            paused = next;
        }
        if (paused) pausedSamples++;
    });

    // Never leave the command stopped or orphaned: pass signals on, resumed first.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGPIPE'] as const) {
        process.on(signal, () => { signalGroup('SIGCONT'); signalGroup(signal === 'SIGPIPE' ? 'SIGTERM' : signal); });
    }
    process.on('exit', () => signalGroup('SIGCONT'));
    child.on('exit', (code, signal) => {
        reader.kill();
        if (samples) {
            const duty = 100 * (1 - pausedSamples / samples);
            console.error(`[govern] ran ${duty.toFixed(0)} % of ${samples} samples; die mean ${(sumC / samples).toFixed(1)} °C, max ${maxC.toFixed(1)} °C (target ${options.target} °C)`);
        }
        process.exitCode = code ?? 128 + (signal ? constants.signals[signal] : 0);
    });
}
