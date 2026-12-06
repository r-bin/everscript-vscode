// Ownership: compiling the in-game Dark Forest (evs/dark-forest.evs + the per-ROM header) with the
// Everscript compiler of the sibling repository (`everscript.py`, run with its own Python). Impure: it
// writes the source to a folder and runs the compiler there; the IPS comes back as bytes.

import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { sourceDir } from '../../../platform/source-dir';

/** evs/dark-forest.evs, the generator (read beside this module's source). */
export function forestEvsBody(): string {
    return fs.readFileSync(path.join(sourceDir(__dirname), 'evs', 'dark-forest.evs'), 'utf8');
}

export interface EvsCompiler {
    /** The everscript repository (holds everscript.py and in/core). */
    repo: string;
    /** Its Python (default: the repository's .venv). */
    python?: string;
}

/** The compiler as configured (`everscript.repoPath` / `pythonPath`), or the sibling checkout. */
export function findCompiler(repoPath?: string | null, pythonPath?: string | null, near?: string): EvsCompiler | null {
    const candidates = [repoPath, near ? path.join(near, '..', 'everscript') : null].filter((x): x is string => !!x);
    for (const repo of candidates) if (fs.existsSync(path.join(repo, 'everscript.py'))) return { repo, python: pythonPath || undefined };
    return null;
}

function pythonOf(c: EvsCompiler): string {
    if (c.python && fs.existsSync(c.python)) return c.python;
    for (const rel of ['.venv/bin/python3', '.venv/bin/python', 'venv/bin/python3']) {
        const p = path.join(c.repo, rel);
        if (fs.existsSync(p)) return p;
    }
    return 'python3';
}

/** Compile `source`; resolves to the IPS. `outDir`: where the source and the compiler's files go (a fresh temp folder by default). */
export function compileForest(source: string, compiler: EvsCompiler, outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-forest-evs-')), signal?: AbortSignal): Promise<{ ips: Uint8Array; outDir: string }> {
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, 'dark-forest.evs');
    fs.writeFileSync(file, source);
    const out = path.join(outDir, 'out');
    return new Promise((resolve, reject) => {
        const run = cp.spawn(pythonOf(compiler), ['everscript.py', '-o', out, file], { cwd: compiler.repo });
        let log = '';
        run.stdout.on('data', (d) => { log += d; });
        run.stderr.on('data', (d) => { log += d; });
        const timer = setTimeout(() => run.kill(), 600_000);
        const abort = () => run.kill();
        signal?.addEventListener('abort', abort);
        run.on('error', (e) => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(e); });
        run.on('close', (status) => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            if (signal?.aborted) { reject(new Error('a newer Play replaced this build')); return; }
            const ipsFile = path.join(out, 'everscript.ips');
            if (status !== 0 || !fs.existsSync(ipsFile)) {
                const tail = log.trim().split('\n').filter((l) => !/ParserGeneratorWarning|shift\/reduce|reduce\/reduce/.test(l)).slice(-8).join('\n');
                reject(new Error(`the Everscript compiler failed (${outDir}):\n${tail || 'no output'}`));
                return;
            }
            resolve({ ips: new Uint8Array(fs.readFileSync(ipsFile)), outDir });
        });
    });
}

// A compile takes seconds to minutes (the compiler generates nested blocks of inlined code twice per
// level: dark-forest/AGENTS.md; Twisty ~15 s). So the tab compiles one source at a time, a second Play of
// the same source joins the running build, a different one stops it, and a finished IPS is kept on disk
// (keyed by the source and the compiler's files), so a setting played before starts at once.

const CACHE_DIR = path.join(os.tmpdir(), 'everscript-dark-forest-cache');
let running: { key: string; done: Promise<Uint8Array>; stop: AbortController } | null = null;

/** The compiler's files by name, size and time: a changed compiler or core library is a new key. */
function compilerStamp(c: EvsCompiler): string {
    const parts: string[] = [];
    const walk = (dir: string): void => {
        let names: string[];
        try { names = fs.readdirSync(dir).sort(); } catch { return; }
        for (const n of names) {
            if (n === '__pycache__' || n.startsWith('.')) continue;
            const f = path.join(dir, n), st = fs.statSync(f);
            if (st.isDirectory()) walk(f); else parts.push(`${f}:${st.size}:${st.mtimeMs}`);
        }
    };
    for (const p of ['everscript.py', 'compiler', 'in/core']) {
        const f = path.join(c.repo, p);
        if (!fs.existsSync(f)) continue;
        if (fs.statSync(f).isDirectory()) walk(f); else { const st = fs.statSync(f); parts.push(`${f}:${st.size}:${st.mtimeMs}`); }
    }
    return parts.join('\n');
}

/** compileForest for the tab: one build at a time, shared and cached. `cached`: true when no compile ran. */
export function compileForestOnce(source: string, compiler: EvsCompiler): Promise<{ ips: Uint8Array; cached: boolean }> {
    const key = crypto.createHash('sha256').update(source).update('\0').update(compilerStamp(compiler)).digest('hex').slice(0, 32);
    const file = path.join(CACHE_DIR, key + '.ips');
    if (fs.existsSync(file)) return Promise.resolve({ ips: new Uint8Array(fs.readFileSync(file)), cached: true });
    if (running && running.key === key) return running.done.then((ips) => ({ ips, cached: false }));
    if (running) running.stop.abort();
    const stop = new AbortController();
    const done = compileForest(source, compiler, undefined, stop.signal).then(({ ips }) => {
        try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(file, ips); } catch { /* a cache only */ }
        return ips;
    });
    const me = { key, done, stop };
    running = me;
    const clear = () => { if (running === me) running = null; };
    done.then(clear, clear);
    return done.then((ips) => ({ ips, cached: false }));
}
