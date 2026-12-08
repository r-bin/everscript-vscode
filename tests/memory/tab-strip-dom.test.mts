// Tab strip (src/core/webview/ui/tab-strip.*) in the Radar webview:
// ARIA roles, monochrome SVG icons (no emoji), tooltips on all 13 tabs,
// sans-serif typography, click + child-SVG click, idempotent re-mount,
// keyboard navigation (ArrowLeft/ArrowRight/Home/End), `ui:tabchange` events,
// overflow scroll chevrons at narrow widths, and Dark + Light theme rendering.
// Run: node tests/memory/tab-strip-dom.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { renderRadarHtml, RADAR_TABS } = require('../../dist/games/evermore/memory/render-radar');

let passed = 0, failed = 0;
async function test(name: string, fn: () => unknown): Promise<void> {
    try { await fn(); console.log('  ✓ ' + name); passed++; }
    catch (e) { console.error('  ✗ ' + name + '\n    ' + ((e as Error)?.stack || e)); failed++; }
}

const DARK_VARS = `
  body.vscode-dark {
    --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
    --vscode-editor-background: #1e1e1e;
    --vscode-editor-foreground: #cccccc;
    --vscode-descriptionForeground: #9d9d9d;
    --vscode-panel-border: #3c3c3c;
    --vscode-focusBorder: #007fd4;
    --vscode-list-hoverBackground: #2a2d2e;
  }
`;

const LIGHT_VARS = `
  body.vscode-light {
    --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
    --vscode-editor-background: #ffffff;
    --vscode-editor-foreground: #3b3b3b;
    --vscode-descriptionForeground: #616161;
    --vscode-panel-border: #e5e5e5;
    --vscode-focusBorder: #005fb8;
    --vscode-list-hoverBackground: #e8e8e8;
  }
`;

function injectTheme(html: string, theme: 'dark' | 'light'): string {
    const vars = theme === 'dark' ? DARK_VARS : LIGHT_VARS;
    const cls = theme === 'dark' ? 'vscode-dark' : 'vscode-light';
    const stub = `<style>${vars}</style><script>
      window.__posted = [];
      window.acquireVsCodeApi = function () {
        return { postMessage: function (m) { window.__posted.push(m); }, getState: function () { return null; }, setState: function () {} };
      };
    </script>`;
    return html
        .replace('<head>', '<head>' + stub)
        .replace(/<body([^>]*)class="([^"]*)"/, `<body$1class="$2 ${cls}"`);
}

async function run(): Promise<void> {
    let chromium: any;
    try { ({ chromium } = require('playwright')); } catch { console.log('\nTab strip DOM: playwright not installed — skipped'); return; }
    let browser: any;
    try { browser = await chromium.launch({ headless: true }); } catch { console.log('\nTab strip DOM: no browser — skipped'); return; }

    console.log('\nTab strip — DOM');
    const html = renderRadarHtml(
        { kind: 'function', name: 'f', startLine: 0, endLine: 1 },
        new Map(), [], new Map(), new Map(), [], 'radar', null,
    );

    const errors: string[] = [];
    try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 820 } });
        page.on('pageerror', (e: Error) => errors.push(String(e)));
        await page.setContent(injectTheme(html, 'dark'), { waitUntil: 'load' });

        await test('all 13 tabs render with ARIA roles, monochrome SVGs, no emoji, tooltips, and sans-serif font', async () => {
            const info = await page.evaluate(() => {
                const strip = document.getElementById('radar-tabs');
                const track = strip?.querySelector('.ui-tabs-track');
                const tabs = Array.from(strip?.querySelectorAll<HTMLElement>('.ui-tab[data-tab]') ?? []);
                return {
                    hasStrip: !!strip,
                    trackRole: track?.getAttribute('role'),
                    count: tabs.length,
                    tabs: tabs.map((t) => {
                        const cs = getComputedStyle(t);
                        return {
                            id: t.dataset.tab,
                            role: t.getAttribute('role'),
                            selected: t.getAttribute('aria-selected'),
                            tabindex: t.getAttribute('tabindex'),
                            title: t.getAttribute('title') || '',
                            text: (t.textContent || '').trim(),
                            hasSvg: !!t.querySelector('.ui-tab-icon svg'),
                            fontFamily: cs.fontFamily,
                            fontSize: parseFloat(cs.fontSize),
                            opacity: parseFloat(cs.opacity),
                        };
                    }),
                };
            });
            assert.ok(info.hasStrip, 'missing #radar-tabs');
            assert.strictEqual(info.trackRole, 'tablist');
            assert.strictEqual(info.count, RADAR_TABS.length);
            for (const t of info.tabs) {
                assert.strictEqual(t.role, 'tab', `tab ${t.id} role`);
                assert.ok(t.hasSvg, `tab ${t.id} missing SVG icon`);
                assert.ok(t.title.length > 5, `tab ${t.id} missing tooltip`);
                assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(t.text), `tab ${t.id} still has emoji: ${t.text}`);
                assert.ok(t.fontSize >= 12, `tab ${t.id} fontSize ${t.fontSize} < 12`);
                assert.ok(!/SF Mono|Cascadia Code|monospace/i.test(t.fontFamily.split(',')[0]), `tab ${t.id} uses mono font: ${t.fontFamily}`);
                assert.strictEqual(t.opacity, 1, `tab ${t.id} opacity should be 1 (uses color, not faded opacity)`);
            }
            const first = info.tabs[0];
            assert.strictEqual(first.id, 'radar');
            assert.strictEqual(first.selected, 'true');
            assert.strictEqual(first.tabindex, '0');
        });

        await test('clicking a tab or its inner SVG switches active state, panes, ARIA, ui:tabchange, and posts tabChange', async () => {
            await page.evaluate(() => {
                (window as any).__events = [];
                (window as any).__posted.length = 0;
                document.addEventListener('ui:tabchange', (ev: any) => (window as any).__events.push(ev.detail));
            });
            await page.click('.ui-tab[data-tab="scaling"] .ui-tab-icon svg');
            const afterSvgClick = await page.evaluate(() => ({
                scalingSel: document.querySelector('.ui-tab[data-tab="scaling"]')?.classList.contains('is-sel'),
                scalingLegacy: document.querySelector('.ui-tab[data-tab="scaling"]')?.classList.contains('tab-active'),
                scalingAria: document.querySelector('.ui-tab[data-tab="scaling"]')?.getAttribute('aria-selected'),
                radarAria: document.querySelector('.ui-tab[data-tab="radar"]')?.getAttribute('aria-selected'),
                scalingPaneDisplay: getComputedStyle(document.querySelector('.tab-pane[data-tab="scaling"]')!).display,
                radarPaneDisplay: getComputedStyle(document.querySelector('.tab-pane[data-tab="radar"]')!).display,
                events: (window as any).__events,
                posted: (window as any).__posted,
            }));
            assert.ok(afterSvgClick.scalingSel && afterSvgClick.scalingLegacy);
            assert.strictEqual(afterSvgClick.scalingAria, 'true');
            assert.strictEqual(afterSvgClick.radarAria, 'false');
            assert.strictEqual(afterSvgClick.scalingPaneDisplay, 'flex');
            assert.strictEqual(afterSvgClick.radarPaneDisplay, 'none');
            assert.deepStrictEqual(afterSvgClick.events, [{ id: 'scaling', previousId: 'radar' }]);
            assert.ok(afterSvgClick.posted.some((m: any) => m.command === 'tabChange' && m.tab === 'scaling'));
        });

        await test('re-mounting mountTabStrip is idempotent and does not double-fire onChange or ui:tabchange', async () => {
            await page.evaluate(() => {
                (window as any).__events = [];
                (window as any).__onChanges = [];
                const root = document.getElementById('radar-tabs');
                const mount = (window as any).mountTabStrip;
                mount(root, { onChange: (id: string) => (window as any).__onChanges.push(id) });
                mount(root, { onChange: (id: string) => (window as any).__onChanges.push(id) });
            });
            await page.click('.ui-tab[data-tab="docs"]');
            const res = await page.evaluate(() => ({
                events: (window as any).__events,
                onChanges: (window as any).__onChanges,
            }));
            assert.deepStrictEqual(res.events, [{ id: 'docs', previousId: 'scaling' }]);
            assert.deepStrictEqual(res.onChanges, ['docs']);
        });

        await test('keyboard navigation (ArrowRight, ArrowLeft, Home, End) moves focus and activates tabs', async () => {
            await page.focus('.ui-tab[data-tab="docs"]');
            await page.keyboard.press('ArrowRight');
            assert.strictEqual(await page.getAttribute('.ui-tab[data-tab="rng"]', 'aria-selected'), 'true');
            await page.keyboard.press('ArrowLeft');
            assert.strictEqual(await page.getAttribute('.ui-tab[data-tab="docs"]', 'aria-selected'), 'true');
            await page.keyboard.press('End');
            assert.strictEqual(await page.getAttribute('.ui-tab[data-tab="code"]', 'aria-selected'), 'true');
            await page.keyboard.press('Home');
            assert.strictEqual(await page.getAttribute('.ui-tab[data-tab="radar"]', 'aria-selected'), 'true');
        });

        await test('wide viewport hides overflow scroll chevrons; narrow viewport reveals and scrolls with them', async () => {
            const wide = await page.evaluate(() => ({
                prev: getComputedStyle(document.querySelector('.ui-tabs-prev')!).display,
                next: getComputedStyle(document.querySelector('.ui-tabs-next')!).display,
            }));
            assert.strictEqual(wide.prev, 'none');
            assert.strictEqual(wide.next, 'none');

            await page.setViewportSize({ width: 520, height: 820 });
            await page.waitForTimeout(80);
            const narrowBefore = await page.evaluate(() => ({
                prev: getComputedStyle(document.querySelector('.ui-tabs-prev')!).display,
                next: getComputedStyle(document.querySelector('.ui-tabs-next')!).display,
            }));
            assert.strictEqual(narrowBefore.prev, 'none');
            assert.notStrictEqual(narrowBefore.next, 'none');

            await page.click('.ui-tabs-next');
            await page.waitForTimeout(250);
            const narrowAfter = await page.evaluate(() => ({
                scrollLeft: document.querySelector('.ui-tabs-track')!.scrollLeft,
                prev: getComputedStyle(document.querySelector('.ui-tabs-prev')!).display,
            }));
            assert.ok(narrowAfter.scrollLeft > 0, `expected track scrollLeft > 0, got ${narrowAfter.scrollLeft}`);
            assert.notStrictEqual(narrowAfter.prev, 'none');
        });

        await test('Light theme uses --ui-* theme colors (no dark hardcoded border/text)', async () => {
            const lightPage = await browser.newPage({ viewport: { width: 1280, height: 820 } });
            lightPage.on('pageerror', (e: Error) => errors.push(String(e)));
            await lightPage.setContent(injectTheme(html, 'light'), { waitUntil: 'load' });
            const colors = await lightPage.evaluate(() => {
                const strip = document.getElementById('radar-tabs')!;
                const active = strip.querySelector('.ui-tab.is-sel')!;
                const inactive = strip.querySelector('.ui-tab:not(.is-sel)')!;
                return {
                    stripBorder: getComputedStyle(strip).borderBottomColor,
                    activeColor: getComputedStyle(active).color,
                    inactiveColor: getComputedStyle(inactive).color,
                    inactiveOpacity: parseFloat(getComputedStyle(inactive).opacity),
                };
            });
            await lightPage.close();
            assert.strictEqual(colors.stripBorder, 'rgb(229, 229, 229)', 'Light panel-border #e5e5e5');
            assert.strictEqual(colors.activeColor, 'rgb(59, 59, 59)', 'Light foreground #3b3b3b');
            assert.strictEqual(colors.inactiveColor, 'rgb(97, 97, 97)', 'Light descriptionForeground #616161');
            assert.strictEqual(colors.inactiveOpacity, 1);
        });

        await page.close();
        assert.deepStrictEqual(errors, [], 'unexpected pageerror(s)');
    } finally {
        await browser.close();
    }
}

run().then(() => {
    console.log(`\n${passed + failed} run: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
}).catch((err) => {
    console.error(err);
    process.exit(1);
});
