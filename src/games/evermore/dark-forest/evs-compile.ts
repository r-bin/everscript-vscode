// Ownership: compiling the in-game Dark Forest (evs/dark-forest.evs + the per-ROM header) with the
// Everscript compiler of the sibling repository (`everscript.py`, run with its own Python). Impure: it
// writes the source to a folder and runs the compiler there; the IPS comes back as bytes.

import * as cp from 'child_process';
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
export function compileForest(source: string, compiler: EvsCompiler, outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-forest-evs-'))): Promise<{ ips: Uint8Array; outDir: string }> {
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, 'dark-forest.evs');
    fs.writeFileSync(file, source);
    const out = path.join(outDir, 'out');
    return new Promise((resolve, reject) => {
        const run = cp.spawn(pythonOf(compiler), ['everscript.py', '-o', out, file], { cwd: compiler.repo });
        let log = '';
        run.stdout.on('data', (d) => { log += d; });
        run.stderr.on('data', (d) => { log += d; });
        const timer = setTimeout(() => run.kill(), 300_000);
        run.on('error', (e) => { clearTimeout(timer); reject(e); });
        run.on('close', (status) => {
            clearTimeout(timer);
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
