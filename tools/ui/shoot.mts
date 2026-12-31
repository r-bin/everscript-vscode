// Visual verification screenshot runner for webviews (docs/ui/report.md §5, feature-validation §2).
// Captures Dark, Light, and No-ROM renders into an external directory outside the repository.
//   npm run build:ts && node tools/ui/shoot.mts --out /tmp/evs-ui-shots [--tabs radar,scaling] [--themes dark,light]
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);

const RADAR_TABS = [
    'radar', 'rooms', 'sprites', 'scaling', 'docs', 'rng',
    'music', 'scripts', 'data', 'routes', 'world', 'forest', 'party', 'code', 'fluids',
] as const;

const VS_THEMES: Record<'dark' | 'light', string> = {
    dark: `
      body.vscode-dark {
        --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
        --vscode-font-size: 13px;
        --vscode-editor-background: #1e1e1e;
        --vscode-editor-foreground: #cccccc;
        --vscode-sideBar-background: #252526;
        --vscode-editorWidget-background: #252526;
        --vscode-panel-border: #3c3c3c;
        --vscode-widget-border: #454545;
        --vscode-descriptionForeground: #9d9d9d;
        --vscode-disabledForeground: #6b6b6b;
        --vscode-focusBorder: #007fd4;
        --vscode-list-hoverBackground: #2a2d2e;
        --vscode-list-activeSelectionBackground: #04395e;
        --vscode-list-activeSelectionForeground: #ffffff;
        --vscode-list-inactiveSelectionBackground: #37373d;
        --vscode-button-background: #0e639c;
        --vscode-button-foreground: #ffffff;
        --vscode-button-secondaryBackground: #3a3d41;
        --vscode-button-secondaryForeground: #ffffff;
        --vscode-input-background: #3c3c3c;
        --vscode-input-border: #3c3c3c;
        --vscode-textLink-foreground: #3794ff;
        --vscode-testing-iconPassed: #73c991;
        --vscode-editorWarning-foreground: #cca700;
        --vscode-errorForeground: #f48771;
      }`,
    light: `
      body.vscode-light {
        --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
        --vscode-font-size: 13px;
        --vscode-editor-background: #ffffff;
        --vscode-editor-foreground: #3b3b3b;
        --vscode-sideBar-background: #f3f3f3;
        --vscode-editorWidget-background: #f3f3f3;
        --vscode-panel-border: #e5e5e5;
        --vscode-widget-border: #c8c8c8;
        --vscode-descriptionForeground: #616161;
        --vscode-disabledForeground: #999999;
        --vscode-focusBorder: #005fb8;
        --vscode-list-hoverBackground: #e8e8e8;
        --vscode-list-activeSelectionBackground: #0060c0;
        --vscode-list-activeSelectionForeground: #ffffff;
        --vscode-list-inactiveSelectionBackground: #e4e6f1;
        --vscode-button-background: #005fb8;
        --vscode-button-foreground: #ffffff;
        --vscode-button-secondaryBackground: #e5e5e5;
        --vscode-button-secondaryForeground: #3b3b3b;
        --vscode-input-background: #ffffff;
        --vscode-input-border: #cecece;
        --vscode-textLink-foreground: #006ab1;
        --vscode-testing-iconPassed: #388a34;
        --vscode-editorWarning-foreground: #bf8803;
        --vscode-errorForeground: #e51400;
      }`,
};

function argValue(flag: string): string | undefined {
    const idx = process.argv.indexOf(flag);
    return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function assertExternalOut(outDir: string): string {
    const abs = resolve(outDir);
    const rel = relative(ROOT, abs);
    if (rel === '' || (!rel.startsWith('..') && !rel.startsWith('/'))) {
        console.error(`Refusing --out inside repository (${abs}). Output screenshots outside the repo (AGENTS.md §0.1).`);
        process.exit(1);
    }
    return abs;
}

function injectHead(html: string, theme: 'dark' | 'light'): string {
    const cls = theme === 'dark' ? 'vscode-dark' : 'vscode-light';
    const stub = `<style>${VS_THEMES[theme]}</style><script>
      window.acquireVsCodeApi = window.acquireVsCodeApi || function () {
        var s = null;
        return { postMessage: function () {}, getState: function () { return s; }, setState: function (v) { s = v; } };
      };
    </script>`;
    return html
        .replace('<head>', '<head>' + stub)
        .replace(/<body([^>]*)class="([^"]*)"/, `<body$1class="$2 ${cls}"`)
        .replace(/<body>/, `<body class="${cls}">`);
}

function buildRomsHtml(theme: 'dark' | 'light'): string {
    const css = readFileSync(join(ROOT, 'src/core/roms/webview/rom-panel.css'), 'utf8');
    const js = readFileSync(join(ROOT, 'src/core/roms/webview/rom-panel.js'), 'utf8');
    const cls = theme === 'dark' ? 'vscode-dark' : 'vscode-light';
    return `<!doctype html><html><head><meta charset="utf-8"><style>${VS_THEMES[theme]}\n${css}</style></head>
<body class="${cls}"><main id="app"></main>
<script>
window.acquireVsCodeApi = function () { return { postMessage: function () {}, getState: function () { return null; }, setState: function () {} }; };
${js}
window.dispatchEvent(new MessageEvent('message', { data: { command: 'state', state: { games: [{ id: 'evermore', name: 'Secret of Evermore', base: 'us', docs: 'docs/', capabilities: {} }], roms: [] } } }));
</script></body></html>`;
}

/** The Patcher page (src/core/patcher) with a view from its model: none (No ROM), or a synthetic 3 MB HiROM with
 *  regions, hooks, clashing patches (game + extension), one switched off and code past the end (no game bytes). */
function buildPatcherHtml(theme: 'dark' | 'light', withRom: boolean, mode: 'norom' | 'synthetic' | 'inspector' | 'expert' = 'synthetic'): string {
    const css = ['src/core/webview/ui/tokens.css', 'src/core/webview/ui/export-button.css', 'src/core/patcher/webview/patcher.css']
        .map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
    const js = readFileSync(join(ROOT, 'dist/webview/patcher.js'), 'utf8');
    const { patcherView } = require(join(ROOT, 'dist/core/patcher/model.js'));
    const { inspectCell } = require(join(ROOT, 'dist/core/patcher/inspect.js'));
    const { PatcherSession } = require(join(ROOT, 'dist/core/patcher/session.js'));
    const { RegionIndex } = require(join(ROOT, 'dist/core/patcher/annotate.js'));
    const { ipsDiff } = require(join(ROOT, 'dist/platform'));
    let view;
    let initInspection = null;
    if (withRom) {
        const clean = new Uint8Array(0x300000);
        for (let i = 0; i < clean.length; i++) clean[i] = (i * 7 + (i >> 9)) & 0xff;
        clean.set([...'SYNTHETIC ROM'].map((c) => c.charCodeAt(0)), 0xffc0);
        clean[0xffd5] = 0x21; clean[0xffd7] = 0x0c; clean.set([0x34, 0x12, 0xcb, 0xed], 0xffdc);
        const ips = (writes: Array<[number, number, number[]?]>, grow = 0, tag = 0x5a) => {
            const t = new Uint8Array(clean.length + grow); t.set(clean);
            for (const [at, n, raw] of writes) {
                if (raw) t.set(raw, at);
                else for (let k = 0; k < n; k++) t[at + k] = (clean[at + k] ^ tag) & 0xff;
            }
            return ipsDiff(clean, t);
        };
        const idx = new RegionIndex({
            regions: [
                { s: 0x00000, e: 0x10000, kind: 'Header', name: 'Header & vectors' },
                { s: 0x10000, e: 0x60000, kind: 'Strings', name: 'Dialogue strings' },
                { s: 0x60000, e: 0x100000, kind: 'Scripts', name: 'Event scripts' },
                { s: 0x100000, e: 0x200000, kind: 'Maps', name: 'Overworld maps' },
            ],
            detail: (o: number, r: { kind: string }) => (r.kind === 'Strings' ? `String #${(o - 0x10000) >> 4}` : null),
        }, clean.length);
        const s = new PatcherSession(clean);
        clean[0x02000] = 0x22; clean[0x02001] = 0x10; clean[0x02002] = 0x20; clean[0x02003] = 0xc0; // clean JSL for trimmed hook
        const h1 = new Uint8Array(clean.length + 0x4000); h1.set(clean);
        for (let k = 0; k < 12; k++) h1[0x12000 + k] = (clean[0x12000 + k] ^ 0x5a) & 0xff;
        h1.set([0x00, 0x00, 0xf0], 0x02001); // trimmed hook targeting $300000 ($F0:0000)
        h1.set([0xa9, 0x01, 0x6b], 0x300000); // linked ASM block
        h1.set([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x20, 0x50, 0x61, 0x74, 0x63, 0x68, 0x00], 0x300200); // suspicious unreferenced ASCII block
        s.add('widescreen-hud.ips', ipsDiff(clean, h1), '/patches/widescreen-hud.ips');
        s.add('faster-menus.bps.ips', ips([[0x12004, 6], [0x84000, 300], [0x300800, 0x800]], 0x1000, 0x3c), '/patches/faster-menus.ips');
        const off = s.add('debug-text.ips', ips([[0x1c0000, 3000]], 0, 0x77), '/patches/debug-text.ips').added;
        s.toggle(off.id, false);
        view = patcherView(clean, 'synthetic.sfc', s.entries, s.options, idx, s.soloId);
        if ((mode === 'inspector' || mode === 'expert') && view.collisions.length) {
            initInspection = inspectCell(clean, s.entries, s.options, view.collisions[0].first, idx);
        }
    } else view = patcherView(null, '', [], { autocorrect: false, fixChecksum: true });
    const cls = theme === 'dark' ? 'vscode-dark' : 'vscode-light';
    const enableExpert = mode === 'expert' ? `document.getElementById('pt-expert')?.click();` : '';
    const postInsp = initInspection
        ? `document.querySelector('[data-coll="0"]')?.click(); window.dispatchEvent(new MessageEvent('message', { data: { command: 'inspected', inspection: ${JSON.stringify(initInspection)}, focusAt: ${view.collisions[0].at} } })); ${enableExpert}`
        : '';
    return `<!doctype html><html><head><meta charset="utf-8"><style>${VS_THEMES[theme]}\n${css}</style></head>
<body class="${cls}"><main id="app" class="pt-app"></main>
<script>window.acquireVsCodeApi = function () { return { postMessage: function () {}, getState: function () { return null; }, setState: function () {} }; };</script>
<script>${js}</script>
<script>window.dispatchEvent(new MessageEvent('message', { data: { command: 'state', view: ${JSON.stringify(view)} } })); ${postInsp}</script>
</body></html>`;
}

async function main(): Promise<void> {
    const rawOut = argValue('--out');
    if (!rawOut) {
        console.error('Usage: node tools/ui/shoot.mts --out <dir-outside-repo> [--tabs radar,rooms,...,roms,patcher] [--themes dark,light] [--width 1280] [--height 820]');
        process.exit(1);
    }
    const outDir = assertExternalOut(rawOut);
    mkdirSync(outDir, { recursive: true });

    const renderPath = join(ROOT, 'dist/games/evermore/memory/render-radar.js');
    if (!existsSync(renderPath)) {
        console.error('Missing dist/ build. Run `npm run build:ts` first.');
        process.exit(1);
    }

    let chromium: { launch: (o: { headless: boolean }) => Promise<any> };
    try {
        ({ chromium } = require(join(ROOT, 'node_modules/playwright')));
    } catch {
        console.log('Playwright not available — skipping screenshots.');
        return;
    }

    const tabs = (argValue('--tabs') ?? [...RADAR_TABS, 'roms', 'patcher'].join(',')).split(',').filter(Boolean);
    const themes = (argValue('--themes') ?? 'dark,light').split(',').filter((t): t is 'dark' | 'light' => t === 'dark' || t === 'light');
    const width = Number(argValue('--width') ?? 1280);
    const height = Number(argValue('--height') ?? 820);

    const { renderRadarHtml } = require(renderPath) as { renderRadarHtml: (...args: any[]) => string };
    const radarTabs = tabs.filter((t) => (RADAR_TABS as readonly string[]).includes(t));
    const wantRoms = tabs.includes('roms');
    const wantPatcher = tabs.includes('patcher');

    let browser: any;
    try {
        browser = await chromium.launch({ headless: true });
    } catch (e) {
        console.log('Chromium could not launch — skipping screenshots:', (e as Error).message);
        return;
    }

    const errors: string[] = [];
    try {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
        for (const theme of themes) {
            if (radarTabs.length) {
                const page = await ctx.newPage();
                page.on('pageerror', (err: Error) => errors.push(`[${theme}/radar] ${err.message}`));
                const baseHtml = renderRadarHtml(
                    { kind: 'function', name: 'empty_scope', startLine: 0, endLine: 1 },
                    new Map(), [], new Map(), new Map(), [], 'radar', null,
                );
                await page.setContent(injectHead(baseHtml, theme), { waitUntil: 'load' });
                for (const tab of radarTabs) {
                    const btn = page.locator(`.tab[data-tab="${tab}"]`);
                    if (await btn.count()) await btn.click();
                    await page.waitForTimeout(100);
                    await page.screenshot({ path: join(outDir, `${tab}-${theme}-norom.png`) });
                }
                await page.close();
            }
            if (wantRoms) {
                const page = await ctx.newPage();
                page.on('pageerror', (err: Error) => errors.push(`[${theme}/roms] ${err.message}`));
                await page.setContent(buildRomsHtml(theme), { waitUntil: 'load' });
                await page.waitForTimeout(80);
                await page.screenshot({ path: join(outDir, `roms-${theme}-norom.png`) });
                await page.close();
            }
            for (const mode of wantPatcher ? ['norom', 'synthetic', 'inspector', 'expert'] as const : []) {
                const page = await ctx.newPage();
                page.on('pageerror', (err: Error) => errors.push(`[${theme}/patcher] ${err.message}`));
                await page.setContent(buildPatcherHtml(theme, mode !== 'norom', mode), { waitUntil: 'load' });
                await page.waitForTimeout(150);
                await page.screenshot({ path: join(outDir, `patcher-${theme}-${mode}.png`) });
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }

    if (errors.length) {
        console.error(`Captured with ${errors.length} page error(s):\n  ` + errors.join('\n  '));
        process.exitCode = 1;
    } else {
        console.log(`Saved screenshots to ${outDir} (tabs=${tabs.join(',')}, themes=${themes.join(',')})`);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
