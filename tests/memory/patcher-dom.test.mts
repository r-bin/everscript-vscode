// Patcher panel DOM test (src/core/patcher/webview/): Dark/Light/No-ROM rendering, byte diff inspector
// on collision click, patch detail inspector on patch click, portal-mounted ⓘ popover, conflict filter chips,
// stepper, splitter keyboard resize, smart compact drop zone, two-step Clear confirmation, and map cell click.
// Run: node tests/memory/patcher-dom.test.mts
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');

const THEME_CSS = `
  body.vscode-dark {
    --vscode-font-family: system-ui, sans-serif;
    --vscode-editor-font-family: monospace;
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
    --vscode-button-background: #0e639c;
    --vscode-button-foreground: #ffffff;
    --vscode-button-secondaryBackground: #3a3d41;
    --vscode-button-secondaryForeground: #ffffff;
    --vscode-testing-iconPassed: #73c991;
    --vscode-editorWarning-foreground: #cca700;
    --vscode-errorForeground: #f48771;
  }
`;

function buildPage(theme: 'vscode-dark' | 'vscode-light'): string {
    const css = [
        'src/core/webview/ui/tokens.css',
        'src/core/webview/ui/export-button.css',
        'src/core/patcher/webview/patcher.css',
    ].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
    const js = readFileSync(join(ROOT, 'dist/webview/patcher.js'), 'utf8');
    return `<!doctype html><html><head><meta charset="utf-8"><style>${THEME_CSS}\n${css}</style></head>
<body class="${theme}"><main id="app" class="pt-app"></main>
<script>
  window.__posted = [];
  window.acquireVsCodeApi = function () {
    var st = null;
    return {
      postMessage: function (m) { window.__posted.push(m); },
      getState: function () { return st; },
      setState: function (v) { st = v; },
    };
  };
</script>
<script>${js}</script></body></html>`;
}

async function run(): Promise<void> {
    let chromium: any;
    try { ({ chromium } = require('playwright')); } catch { console.log('patcher-dom: playwright not installed — skipped'); return; }
    let browser: any;
    try { browser = await chromium.launch({ headless: true }); } catch { console.log('patcher-dom: no browser — skipped'); return; }

    const { patcherView } = require('../../dist/core/patcher/model.js');
    const { inspectCell } = require('../../dist/core/patcher/inspect.js');
    const { PatcherSession } = require('../../dist/core/patcher/session.js');
    const { RegionIndex } = require('../../dist/core/patcher/annotate.js');
    const { ipsDiff } = require('../../dist/platform');

    const clean = new Uint8Array(0x200000);
    for (let i = 0; i < clean.length; i++) clean[i] = (i * 5) & 0xff;
    clean.set([...'DOM TEST'].map((c) => c.charCodeAt(0)), 0xffc0);
    clean[0xffd5] = 0x21; clean[0xffd7] = 0x0c; clean.set([0x11, 0x22, 0xee, 0xdd], 0xffdc);
    const ips = (writes: Array<[number, number, number[]?]>, grow = 0, tag = 0x33) => {
        const t = new Uint8Array(clean.length + grow); t.set(clean);
        for (const [at, n, raw] of writes) {
            if (raw) t.set(raw, at);
            else for (let k = 0; k < n; k++) t[at + k] = (clean[at + k] ^ tag) & 0xff;
        }
        return ipsDiff(clean, t);
    };
    const idx = new RegionIndex({
        regions: [{ s: 0x10000, e: 0x40000, kind: 'Strings', name: 'Strings' }],
        detail: (o: number) => `String #${(o - 0x10000) >> 4}`,
    }, clean.length);
    const s = new PatcherSession(clean);
    const aImg = new Uint8Array(clean.length + 0x1000); aImg.set(clean);
    for (let k = 0; k < 6; k++) aImg[0x12000 + k] = (clean[0x12000 + k] ^ 0x33) & 0xff;
    aImg.set([0x22, 0x00, 0x00, 0xe0], 0x02000);
    aImg.set([0xa9, 0x01, 0x6b], 0x200000); // referenced ASM block
    aImg.set([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x20, 0x54, 0x65, 0x73, 0x74, 0x00], 0x200200); // unreferenced ASCII block (suspicious)
    s.add('alpha.ips', ipsDiff(clean, aImg), '/p/alpha.ips');
    s.add('beta.ips', ips([[0x12002, 4], [0x15000, 2], [0x200100, 0x400]], 0x2000, 0x55), '/p/beta.ips');
    s.add('gamma.ips', ips([[0x18000, 8]], 0, 0x77), '/p/gamma.ips');
    const view = patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId);
    const insp = inspectCell(clean, s.entries, s.options, view.collisions[0].first, idx);
    const emptyView = patcherView(null, '', [], { autocorrect: false, fixChecksum: true });

    const errors: string[] = [];
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        page.on('pageerror', (e: Error) => errors.push(String(e)));
        await page.setContent(buildPage('vscode-dark'), { waitUntil: 'load' });

        // No-ROM empty state
        await page.evaluate((v: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { command: 'state', view: v } })), emptyView);
        const noRomVis = await page.evaluate(() => ({
            noromHidden: document.getElementById('pt-norom')!.hidden,
            dockHidden: document.getElementById('pt-dock')!.hidden,
            compactDrop: document.getElementById('pt-dropzone')!.classList.contains('is-compact'),
        }));
        assert.strictEqual(noRomVis.noromHidden, false, 'no-ROM overlay shown');
        assert.strictEqual(noRomVis.dockHidden, true, 'dock hidden without ROM');
        assert.strictEqual(noRomVis.compactDrop, false, 'full drop zone when empty');

        // With ROM & patches
        await page.evaluate((v: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { command: 'state', view: v } })), view);
        const withRom = await page.evaluate(() => ({
            noromHidden: document.getElementById('pt-norom')!.hidden,
            dockHidden: document.getElementById('pt-dock')!.hidden,
            compactDrop: document.getElementById('pt-dropzone')!.classList.contains('is-compact'),
            patches: document.querySelectorAll('.pt-patch').length,
            colls: document.querySelectorAll('.pt-coll').length,
            summaryVisible: !document.getElementById('pt-coll-summary')!.hidden,
            statusText: document.getElementById('pt-status')!.textContent,
        }));
        assert.strictEqual(withRom.noromHidden, true);
        assert.strictEqual(withRom.dockHidden, false);
        assert.strictEqual(withRom.compactDrop, true, 'drop zone compacts when patches exist');
        assert.strictEqual(withRom.patches, 3);
        assert.ok(withRom.colls >= 2);
        assert.strictEqual(withRom.summaryVisible, true, 'conflict summary visible');
        assert.match(withRom.statusText ?? '', /conflict/i);

        // Normal (beginner) mode hides technical chrome: Fix Checksum, dock, priority hint, chips, Solo/Reload/Reveal, unref badge
        const beginChrome = await page.evaluate(() => ({
            expertPressed: document.getElementById('pt-expert')!.getAttribute('aria-pressed'),
            checksumHidden: getComputedStyle(document.getElementById('pt-checksum')!).display === 'none',
            dockHidden: getComputedStyle(document.getElementById('pt-dock')!).display === 'none',
            hintHidden: getComputedStyle(document.getElementById('pt-priority-hint')!).display === 'none',
            chipsHidden: getComputedStyle(document.getElementById('pt-coll-chips')!).display === 'none',
            hasSolo: !!document.querySelector('.pt-patch [data-solo]'),
            hasUnref: (document.getElementById('pt-patches')!.textContent ?? '').includes('unref'),
            hasBytesClash: (document.getElementById('pt-patches')!.textContent ?? '').includes('bytes clash'),
        }));
        assert.strictEqual(beginChrome.expertPressed, 'false', 'Expert mode defaults OFF');
        assert.strictEqual(beginChrome.checksumHidden, true, 'Fix Checksum hidden in Normal mode');
        assert.strictEqual(beginChrome.dockHidden, true, 'floating dock hidden in Normal mode');
        assert.strictEqual(beginChrome.hintHidden, true, 'priority hint hidden in Normal mode');
        assert.strictEqual(beginChrome.chipsHidden, true, 'collision filter chips hidden in Normal mode');
        assert.strictEqual(beginChrome.hasSolo, false, 'Solo button hidden on Normal patch cards');
        assert.strictEqual(beginChrome.hasUnref, false, 'unref badge hidden in Normal mode');
        assert.strictEqual(beginChrome.hasBytesClash, false, 'byte clash jargon hidden in Normal mode');

        // Zero vertical jump for all toggle switches in Normal mode + focus preserved
        const sendView = async (v: unknown) => page.evaluate((next: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { command: 'state', view: next } })), v);
        const switchTops = async () => page.evaluate(() => [...document.querySelectorAll('.pt-switch')].map((el) => Math.round(el.getBoundingClientRect().top)));
        const baseTops = await switchTops();
        await page.focus(`[data-toggle="${s.entries[0].id}"]`);
        s.toggle(s.entries[0].id, false);
        await sendView(patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId));
        assert.deepStrictEqual(await switchTops(), baseTops, 'toggling #1 OFF causes 0px vertical switch shift (Normal)');
        assert.strictEqual(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.toggle), s.entries[0].id, 'focus preserved on toggle switch after re-render');
        s.toggle(s.entries[0].id, true);
        s.options = { ...s.options, autocorrect: true };
        await sendView(patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId));
        assert.deepStrictEqual(await switchTops(), baseTops, 'enabling Autocorrect causes 0px vertical switch shift (Normal)');
        s.options = { ...s.options, autocorrect: false };
        await sendView(view);

        // Clicking a patch card in Normal mode pins it without opening the technical inspector
        await page.click('.pt-patch[data-index="0"]');
        assert.strictEqual(await page.evaluate(() => document.getElementById('pt-inspector')!.hidden), true, 'patch click in Normal mode keeps inspector closed');

        // Clicking a conflict in Normal mode opens the simple beginner resolver (no hex grid, Turn off buttons present)
        await page.click('[data-coll="0"]');
        const postedInspect = await page.evaluate(() => (window as any).__posted.some((m: any) => m.command === 'inspect'));
        assert.strictEqual(postedInspect, true, 'collision click posts inspect');
        await page.evaluate(({ i, at }: any) => window.dispatchEvent(new MessageEvent('message', { data: { command: 'inspected', inspection: i, focusAt: at } })), { i: insp, at: view.collisions[0].at });
        const normalState = await page.evaluate(() => ({
            open: !document.getElementById('pt-inspector')!.hidden,
            hasBeginResolver: !!document.querySelector('.pt-begin-row'),
            hasTurnOff: (document.getElementById('pt-inspector')!.textContent ?? '').includes('Turn off'),
            hasDiffGrid: !!document.querySelector('.pt-diff-grid'),
        }));
        assert.strictEqual(normalState.open, true);
        assert.strictEqual(normalState.hasBeginResolver, true, 'Normal mode opens simple beginner resolver');
        assert.strictEqual(normalState.hasTurnOff, true, 'beginner resolver offers Turn off buttons');
        assert.strictEqual(normalState.hasDiffGrid, false, 'Normal mode hides raw hex byte grid');

        // Toggle Expert mode ON -> technical chrome, aligned hex grid, unref badge, Hooks dock button appear
        await page.click('#pt-expert');
        const diffState = await page.evaluate(() => {
            const cols = [...document.querySelectorAll('.pt-diff-row .pt-diff-bytes')].slice(1, 3).map((el) => Math.round(el.getBoundingClientRect().left));
            return {
                expertPressed: document.getElementById('pt-expert')!.getAttribute('aria-pressed'),
                checksumVisible: getComputedStyle(document.getElementById('pt-checksum')!).display !== 'none',
                dockVisible: getComputedStyle(document.getElementById('pt-dock')!).display !== 'none',
                hooksBtnVisible: getComputedStyle(document.getElementById('pt-dock-hooks')!).display !== 'none',
                hasSolo: !!document.querySelector('.pt-patch [data-solo]'),
                hasUnrefBadge: (document.getElementById('pt-patches')!.textContent ?? '').includes('unref'),
                hasDiffRow: document.querySelectorAll('.pt-diff-row').length >= 3,
                hasWinTag: !!document.querySelector('.pt-tag.is-win'),
                colsAligned: cols.length === 2 && cols[0] === cols[1],
            };
        });
        assert.strictEqual(diffState.expertPressed, 'true', 'Expert mode toggled ON');
        assert.strictEqual(diffState.checksumVisible, true, 'Fix Checksum visible in Expert mode');
        assert.strictEqual(diffState.dockVisible, true, 'floating dock visible in Expert mode');
        assert.strictEqual(diffState.hooksBtnVisible, true, 'Hooks dock button visible in Expert mode');
        assert.strictEqual(diffState.hasSolo, true, 'Solo button visible in Expert mode');
        assert.strictEqual(diffState.hasUnrefBadge, true, 'suspicious unreferenced block tag shown in Expert mode');
        assert.strictEqual(diffState.hasDiffRow, true, 'clean + patch diff rows rendered in Expert mode');
        assert.strictEqual(diffState.hasWinTag, true, 'winner badge rendered on conflict');
        assert.strictEqual(diffState.colsAligned, true, 'byte diff columns align across Clean ROM and patch rows');

        // Zero vertical switch shift in Expert mode across toggle ON/OFF, Autocorrect, and Solo/Unsolo
        const expTops = await switchTops();
        s.toggle(s.entries[0].id, false);
        await sendView(patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId));
        assert.deepStrictEqual(await switchTops(), expTops, 'toggling #1 OFF causes 0px vertical switch shift (Expert)');
        s.toggle(s.entries[0].id, true);
        s.options = { ...s.options, autocorrect: true };
        await sendView(patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId));
        assert.deepStrictEqual(await switchTops(), expTops, 'enabling Autocorrect causes 0px vertical switch shift (Expert)');
        s.options = { ...s.options, autocorrect: false };
        s.solo(s.entries[0].id);
        await sendView(patcherView(clean, 'test.sfc', s.entries, s.options, idx, s.soloId));
        assert.deepStrictEqual(await switchTops(), expTops, 'soloing causes 0px vertical switch shift (Expert)');
        s.solo(s.entries[0].id);
        await sendView(view);

        // Clicking a patch card opens Patch Detail Inspector (Expert mode shows Extension blocks & Pointers); Escape closes it
        await page.click('.pt-patch[data-index="0"]');
        const patchInsp = await page.evaluate(() => ({
            open: !document.getElementById('pt-inspector')!.hidden,
            text: document.getElementById('pt-inspector')!.textContent ?? '',
        }));
        assert.strictEqual(patchInsp.open, true);
        assert.match(patchInsp.text, /Regions touched/);
        assert.match(patchInsp.text, /Extension blocks/);
        assert.match(patchInsp.text, /Pointers & hooks/);
        await page.keyboard.press('Escape');
        assert.strictEqual(await page.evaluate(() => document.getElementById('pt-inspector')!.hidden), true, 'Escape closes inspector');

        // Portal ⓘ popover opens on document.body and closes on Escape
        await page.click('#pt-help-btn');
        assert.strictEqual(await page.evaluate(() => !!document.body.querySelector(':scope > .pt-popover')), true, 'popover mounted on document.body');
        await page.keyboard.press('Escape');
        assert.strictEqual(await page.evaluate(() => !!document.querySelector('.pt-popover')), false, 'Escape closes popover');

        // Two-step Clear confirmation
        await page.click('#pt-clear-btn');
        assert.strictEqual(await page.evaluate(() => !document.getElementById('pt-clear-confirm')!.hidden), true, 'clear confirmation shown');
        await page.click('[data-act="cancelClear"]');
        assert.strictEqual(await page.evaluate(() => document.getElementById('pt-clear-confirm')!.hidden), true, 'cancel hides confirmation');

        // Collision filter chip
        await page.click('[data-coll-filter="shared"]');
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.pt-coll').length), 0, 'shared filter hides conflicts');
        await page.click('[data-coll-filter="all"]');

        // Splitter keyboard resize
        const beforeSide = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--pt-side').trim());
        await page.focus('#pt-split');
        await page.keyboard.press('ArrowLeft');
        const afterSide = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--pt-side').trim());
        assert.notStrictEqual(beforeSide, afterSide, 'splitter ArrowLeft adjusts --pt-side');

        // Dock Regions toggle & Hooks cycle
        await page.click('#pt-dock-regions');
        assert.strictEqual(await page.evaluate(() => document.getElementById('pt-dock-regions')!.getAttribute('aria-pressed')), 'true');
        await page.click('#pt-dock-hooks');
        assert.strictEqual(await page.evaluate(() => document.getElementById('pt-dock-hooks')!.textContent), 'Hooks: All');

        // Checksum legend shown in Expert mode (matches non-clashing style)
        assert.match(await page.evaluate(() => document.getElementById('pt-legend')!.textContent ?? ''), /Checksum fixed/);

        assert.strictEqual(errors.length, 0, `page errors: ${errors.join('; ')}`);
        console.log('patcher-dom: ok');
    } finally {
        await browser.close();
    }
}

run().catch((err) => { console.error(err); process.exit(1); });
