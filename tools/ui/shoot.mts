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
    'music', 'scripts', 'data', 'routes', 'world', 'forest', 'party', 'code',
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

async function main(): Promise<void> {
    const rawOut = argValue('--out');
    if (!rawOut) {
        console.error('Usage: node tools/ui/shoot.mts --out <dir-outside-repo> [--tabs radar,rooms,...,roms] [--themes dark,light] [--width 1280] [--height 820]');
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

    const tabs = (argValue('--tabs') ?? [...RADAR_TABS, 'roms'].join(',')).split(',').filter(Boolean);
    const themes = (argValue('--themes') ?? 'dark,light').split(',').filter((t): t is 'dark' | 'light' => t === 'dark' || t === 'light');
    const width = Number(argValue('--width') ?? 1280);
    const height = Number(argValue('--height') ?? 820);

    const { renderRadarHtml } = require(renderPath) as { renderRadarHtml: (...args: any[]) => string };
    const radarTabs = tabs.filter((t) => (RADAR_TABS as readonly string[]).includes(t));
    const wantRoms = tabs.includes('roms');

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
