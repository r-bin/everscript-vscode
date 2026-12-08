// UI unification ratchet (docs/ui/report.md §5): tracks per-file UI technical debt so new code
// ships clean on src/core/webview/ui/ and legacy debt only shrinks.
//   node tools/check-ui.mts             verify against tools/check-ui.baseline.json (fails on increases)
//   node tools/check-ui.mts --baseline  lower baseline counts for improved files (never raises counts)
//   node tools/check-ui.mts --init      regenerate baseline from current tracked files
//   node tools/check-ui.mts --summary   print aggregate counts
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const BASELINE_PATH = join(ROOT, 'tools/check-ui.baseline.json');

type Metrics = {
    hex?: number;
    important?: number;
    offScaleFont?: number;
    inlineStyle?: number;
    cmdLint?: number;
};

type BaselineFile = {
    '//': string;
    files: Record<string, Metrics>;
};

function trackedFiles(): string[] {
    return execFileSync('git', ['ls-files'], { cwd: ROOT })
        .toString()
        .split('\n')
        .filter((f) => f && existsSync(join(ROOT, f)));
}

function stripCssComments(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function scanCss(file: string, text: string): Metrics {
    const clean = stripCssComments(text);
    const isTokenFile = /(?:^|\/)tokens\.css$/.test(file);
    const hex = isTokenFile ? 0 : (clean.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length;
    // Allow only `[hidden] { display: none !important }` inside core/webview/ui/.
    let important = (clean.match(/!important\b/g) ?? []).length;
    if (/^src\/core\/webview\/ui\//.test(file)) {
        const hiddenRules = (clean.match(/\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/g) ?? []).length;
        important = Math.max(0, important - hiddenRules);
    }
    // Font sizes strictly under 10px (excluding 0px). Ignore scaled SVG/canvas swatches inside tile-tab.
    let offScaleFont = 0;
    for (const m of clean.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px\b/gi)) {
        const px = Number(m[1]);
        if (px > 0 && px < 10) offScaleFont++;
    }
    for (const m of clean.matchAll(/font\s*:\s*(?:[a-z0-9-]+\s+)*([0-9]+(?:\.[0-9]+)?)\s*px\b/gi)) {
        const px = Number(m[1]);
        if (px > 0 && px < 10) offScaleFont++;
    }
    return compact({ hex, important, offScaleFont });
}

function scanWebviewCode(text: string): Metrics {
    const inlineStyle = (text.match(/\bstyle\s*=\s*["']/g) ?? []).length;
    return compact({ inlineStyle });
}

function scanPackageCommands(text: string): Metrics {
    const pkg = JSON.parse(text) as { contributes?: { commands?: { command: string; title?: string; category?: string }[] } };
    const cmds = pkg.contributes?.commands ?? [];
    let cmdLint = 0;
    for (const c of cmds) {
        const title = c.title ?? '';
        if (c.category !== 'Everscript' || /\bEverscript\b/i.test(title)) cmdLint++;
    }
    return compact({ cmdLint });
}

function compact(m: Metrics): Metrics {
    const out: Metrics = {};
    for (const [k, v] of Object.entries(m) as [keyof Metrics, number | undefined][]) {
        if (v && v > 0) out[k] = v;
    }
    return out;
}

function collect(): Record<string, Metrics> {
    const out: Record<string, Metrics> = {};
    for (const file of trackedFiles()) {
        if (file.startsWith('src/core/emulator/core/')) continue;
        const abs = join(ROOT, file);
        if (file.startsWith('src/') && file.endsWith('.css')) {
            const m = scanCss(file, readFileSync(abs, 'utf8'));
            if (Object.keys(m).length) out[file] = m;
        } else if (
            (/^src\/.*\/webview\/.*\.(html|js|ts)$/.test(file) || /^src\/games\/.*\/render-[^/]+\.ts$/.test(file))
            && !file.endsWith('.d.ts')
        ) {
            const m = scanWebviewCode(readFileSync(abs, 'utf8'));
            if (Object.keys(m).length) out[file] = m;
        } else if (file === 'package.json') {
            const m = scanPackageCommands(readFileSync(abs, 'utf8'));
            if (Object.keys(m).length) out[file] = m;
        }
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

function sumAll(map: Record<string, Metrics>): Required<Metrics> {
    const tot: Required<Metrics> = { hex: 0, important: 0, offScaleFont: 0, inlineStyle: 0, cmdLint: 0 };
    for (const m of Object.values(map)) {
        tot.hex += m.hex ?? 0;
        tot.important += m.important ?? 0;
        tot.offScaleFont += m.offScaleFont ?? 0;
        tot.inlineStyle += m.inlineStyle ?? 0;
        tot.cmdLint += m.cmdLint ?? 0;
    }
    return tot;
}

const current = collect();

if (process.argv.includes('--init')) {
    const doc: BaselineFile = {
        '//': 'UI debt baseline (docs/ui/report.md §5). Only shrinks: node tools/check-ui.mts --baseline',
        files: current,
    };
    writeFileSync(BASELINE_PATH, JSON.stringify(doc, null, 1) + '\n');
    const tot = sumAll(current);
    console.log(`check:ui initialized (${Object.keys(current).length} files):`, tot);
    process.exit(0);
}

if (!existsSync(BASELINE_PATH)) {
    console.error('Missing tools/check-ui.baseline.json — run with --init');
    process.exit(1);
}

const baselineDoc = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as BaselineFile;
const base = baselineDoc.files ?? {};

if (process.argv.includes('--baseline')) {
    const next: Record<string, Metrics> = {};
    let dropped = 0;
    for (const [file, bm] of Object.entries(base)) {
        const cm = current[file];
        if (!cm) { dropped++; continue; }
        const merged: Metrics = {};
        for (const k of ['hex', 'important', 'offScaleFont', 'inlineStyle', 'cmdLint'] as const) {
            const b = bm[k] ?? 0;
            const c = cm[k] ?? 0;
            if (c < b) dropped++;
            const val = Math.min(b, c);
            if (val > 0) merged[k] = val;
        }
        if (Object.keys(merged).length) next[file] = merged;
    }
    const out: BaselineFile = { '//': baselineDoc['//'], files: Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))) };
    writeFileSync(BASELINE_PATH, JSON.stringify(out, null, 1) + '\n');
    console.log(`check:ui baseline updated (${dropped} reductions, ${Object.keys(out.files).length} files left)`);
    process.exit(0);
}

const regressions: string[] = [];
const improvements: string[] = [];
const keys: (keyof Metrics)[] = ['hex', 'important', 'offScaleFont', 'inlineStyle', 'cmdLint'];

for (const [file, cm] of Object.entries(current)) {
    const bm = base[file] ?? {};
    for (const k of keys) {
        const c = cm[k] ?? 0;
        const b = bm[k] ?? 0;
        if (c > b) regressions.push(`${file}: ${k} ${c} > baseline ${b}`);
    }
}
for (const [file, bm] of Object.entries(base)) {
    const cm = current[file] ?? {};
    for (const k of keys) {
        const c = cm[k] ?? 0;
        const b = bm[k] ?? 0;
        if (c < b) improvements.push(`${file}: ${k} ${b} -> ${c}`);
    }
}

if (process.argv.includes('--summary')) {
    console.log('Current totals:', sumAll(current));
    console.log('Baseline totals:', sumAll(base));
}

if (regressions.length) {
    console.error(`check:ui FAILED (${regressions.length} new regression(s)):`);
    for (const r of regressions) console.error('  ' + r);
    process.exit(1);
}

if (improvements.length) {
    console.log(`check:ui: ${improvements.length} improvement(s) ready — run 'node tools/check-ui.mts --baseline' to lock them in.`);
}
const tot = sumAll(current);
console.log(`check:ui OK (files=${Object.keys(current).length}, hex=${tot.hex}, !important=${tot.important}, <10px=${tot.offScaleFont}, inlineStyle=${tot.inlineStyle}, cmdLint=${tot.cmdLint})`);
