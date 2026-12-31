// DOM: the Fluids tab in headless Chromium, verifying dropdown defaults, message flow, and Dark/Light themes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');

const THEMES = {
    dark: 'body{--vscode-font-family:system-ui,sans-serif;--vscode-editor-font-family:monospace;--vscode-editor-background:#1e1e1e;--vscode-sideBar-background:#252526;--vscode-editorWidget-background:#252526;--vscode-editor-foreground:#cccccc;--vscode-descriptionForeground:#9d9d9d;--vscode-panel-border:#3c3c3c;--vscode-widget-border:#454545;--vscode-focusBorder:#007fd4;--vscode-list-activeSelectionBackground:#04395e;--vscode-list-activeSelectionForeground:#ffffff;--vscode-list-hoverBackground:#2a2d2e;--vscode-input-background:#3c3c3c;--vscode-input-border:#3c3c3c;--vscode-button-background:#0e639c;--vscode-button-foreground:#ffffff;--vscode-testing-iconPassed:#73c991}',
    light: 'body{--vscode-font-family:system-ui,sans-serif;--vscode-editor-font-family:monospace;--vscode-editor-background:#ffffff;--vscode-sideBar-background:#f3f3f3;--vscode-editorWidget-background:#f3f3f3;--vscode-editor-foreground:#3b3b3b;--vscode-descriptionForeground:#616161;--vscode-panel-border:#e5e5e5;--vscode-widget-border:#c8c8c8;--vscode-focusBorder:#005fb8;--vscode-list-activeSelectionBackground:#0060c0;--vscode-list-activeSelectionForeground:#ffffff;--vscode-list-hoverBackground:#e8e8e8;--vscode-input-background:#ffffff;--vscode-input-border:#cecece;--vscode-button-background:#005fb8;--vscode-button-foreground:#ffffff;--vscode-testing-iconPassed:#388a34}',
};
const STUB = '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';

async function main(): Promise<void> {
    let browser: import('playwright').Browser;
    try { browser = await require('playwright').chromium.launch(); } catch { console.log('Fluids tab DOM: no browser - skipped'); return; }

    try {
        for (const theme of ['dark', 'light'] as const) {
            const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
            const errors: string[] = [];
            page.on('pageerror', (e) => errors.push(String(e)));

            const html = renderRadarHtml(
                { kind: 'function', name: 'f', startLine: 0, endLine: 1 },
                new Map(), [], new Map(), new Map(), [], 'fluids', null,
            );
            await page.setContent(html.replace('<head>', `<head><style>${THEMES[theme]}</style>${STUB}`).replace('<body ', `<body data-theme="${theme}" `));

            const vals = await page.evaluate(() => ({
                water: (document.getElementById('fl-sel-water') as HTMLSelectElement | null)?.value,
                lava: (document.getElementById('fl-sel-lava') as HTMLSelectElement | null)?.value,
                waterfall: (document.getElementById('fl-sel-waterfall') as HTMLSelectElement | null)?.value,
                swamp: (document.getElementById('fl-sel-swamp') as HTMLSelectElement | null)?.value,
                noromVisible: !(document.getElementById('fl-norom-banner') as HTMLElement | null)?.hidden,
                canvasW: (document.getElementById('fl-canvas') as HTMLCanvasElement | null)?.width,
            }));
            assert.equal(vals.water, 'water-hd2d-lake');
            assert.equal(vals.lava, 'v20');
            assert.equal(vals.waterfall, 'fall-hd2d-mist');
            assert.equal(vals.swamp, 'swamp-hd2d-ooze');
            assert.equal(vals.noromVisible, true);
            assert.equal(vals.canvasW, 512);

            await page.selectOption('#fl-sel-lava', 'v14');
            const posted = await page.evaluate(() => (window as any).__posted);
            const setMsg = posted.find((m: any) => m.command === 'fluidsSetConfig');
            assert.ok(setMsg, 'expected fluidsSetConfig postMessage');
            assert.equal(setMsg.config.selected.lava, 'v14');
            assert.equal(errors.length, 0, `pageerror in ${theme}: ${errors.join('; ')}`);
            await page.close();
            console.log(`  ok fluids tab renders and switches presets (${theme})`);
        }
    } finally {
        await browser.close();
    }
}

main().catch((err) => { console.error(err); process.exit(1); });
