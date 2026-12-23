// Validates the built static site in out/web/ against legal, security, and Pages constraints:
// - no dotfiles (upload-pages-artifact skips them)
// - passes checkContent() from tools/check-legal.mts (no ROMs, base64 blobs, home paths, or upstream refs)
// - every relative link/asset in *.html resolves case-sensitively to a real file in out/web/
// - total site size stays within budget
//   npm run check:web-output
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { checkContent } from './check-legal.mts';

const ROOT = join(import.meta.dirname, '..');
const DEFAULT_OUT = join(ROOT, 'out', 'web');
const MAX_BYTES = 50 * 1024 * 1024;

function walkFiles(dir: string, root: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) {
            throw new Error(`Dotfile/dot-folder is not allowed in Pages output: ${relative(root, join(dir, entry.name))}`);
        }
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, root, out);
        else out.push(relative(root, full).replaceAll('\\', '/'));
    }
    return out;
}

export function checkWebOutput(outDir = DEFAULT_OUT): { files: number; bytes: number } {
    if (!existsSync(outDir)) {
        throw new Error(`Web output directory does not exist: ${outDir}. Run "npm run build:web" first.`);
    }

    const relFiles = walkFiles(outDir, outDir);
    const exactSet = new Set(relFiles);
    let totalBytes = 0;

    for (const rel of relFiles) {
        const full = join(outDir, rel);
        totalBytes += statSync(full).size;
        const buf = readFileSync(full);
        const findings = checkContent(rel, buf);
        if (findings.length > 0) {
            const first = findings[0];
            throw new Error(`Legal check failed for ${rel}: ${first.rule} (${first.detail})`);
        }
    }

    if (totalBytes > MAX_BYTES) {
        throw new Error(`Web output exceeds budget: ${totalBytes} bytes > ${MAX_BYTES} bytes`);
    }

    for (const rel of relFiles) {
        if (!rel.endsWith('.html')) continue;
        const html = readFileSync(join(outDir, rel), 'utf8');
        const dirPosix = posix.dirname(rel);
        for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
            const target = m[1].split('#')[0].split('?')[0];
            if (!target || /^[a-z]+:/i.test(target)) continue;
            if (target.startsWith('/')) {
                throw new Error(`Absolute root path "${target}" in ${rel} breaks project Pages subpaths; use relative paths.`);
            }
            const resolved = posix.normalize(dirPosix === '.' ? target : posix.join(dirPosix, target));
            const candidate = resolved.endsWith('/') ? `${resolved}index.html` : resolved;
            if (!exactSet.has(candidate)) {
                throw new Error(`Broken or case-mismatched link "${target}" in ${rel} (resolved to "${candidate}")`);
            }
        }
    }

    return { files: relFiles.length, bytes: totalBytes };
}

if (import.meta.main) {
    const res = checkWebOutput();
    console.log(`check:web-output OK (${res.files} files, ${res.bytes} bytes)`);
}
