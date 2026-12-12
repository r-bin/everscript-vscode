// DOM: the Party tab in headless Chromium, answered by its own host; with the Evermore ROM of the
// ROM library when there is one. PARTY_TAB_SHOT=<dir outside the repo> saves screenshots.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');
const { handlesPartyMessage, handlePartyMessage } = require('../../dist/games/evermore/party-tab');
const sprites = require('../../dist/games/evermore/sprites');
const ROM = require('../../dist/games').romPath('evermore');
const SHOT = process.env.PARTY_TAB_SHOT;

let passed = 0, failed = 0;
async function test(name: string, fn: () => Promise<void>): Promise<void> {
    try { await fn(); console.log(`  ✓ ${name}`); passed++; } catch (e) { console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`); failed++; }
}

/** The colors a theme gives the page (VS Code's defaults, as far as the tab reads them). */
const THEMES = {
    dark: { bg: '#1e1e1e', side: '#252526', fg: '#cccccc', dim: '#9d9d9d', line: '#3c3c3c', focus: '#007fd4', sel: '#04395e', selFg: '#ffffff', hover: '#2a2d2e', input: '#3c3c3c', btn: '#3a3d41', btnFg: '#ffffff', warn: '#cca700', err: '#f48771', ok: '#73c991', link: '#3794ff', quiet: '#37373d' },
    light: { bg: '#ffffff', side: '#f3f3f3', fg: '#3b3b3b', dim: '#717171', line: '#e5e5e5', focus: '#0090f1', sel: '#0060c0', selFg: '#ffffff', hover: '#e8e8e8', input: '#ffffff', btn: '#e5e5e5', btnFg: '#3b3b3b', warn: '#bf8803', err: '#e51400', ok: '#388a34', link: '#006ab1', quiet: '#e4e6f1' },
};
const themeCss = (t: typeof THEMES.dark) => `<style>body{--vscode-font-family:-apple-system,system-ui,sans-serif;--vscode-editor-font-family:ui-monospace,Menlo,monospace;--vscode-editor-background:${t.bg};--vscode-sideBar-background:${t.side};--vscode-editorWidget-background:${t.side};--vscode-editor-foreground:${t.fg};--vscode-descriptionForeground:${t.dim};--vscode-panel-border:${t.line};--vscode-widget-border:${t.line};--vscode-focusBorder:${t.focus};--vscode-list-activeSelectionBackground:${t.sel};--vscode-list-activeSelectionForeground:${t.selFg};--vscode-list-inactiveSelectionBackground:${t.quiet};--vscode-list-hoverBackground:${t.hover};--vscode-input-background:${t.input};--vscode-button-background:${t.sel};--vscode-button-foreground:${t.selFg};--vscode-button-secondaryBackground:${t.btn};--vscode-button-secondaryForeground:${t.btnFg};--vscode-editorWarning-foreground:${t.warn};--vscode-errorForeground:${t.err};--vscode-testing-iconPassed:${t.ok};--vscode-textLink-foreground:${t.link}}</style>`;
const STUB = '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';

async function main(): Promise<void> {
    let browser: import('playwright').Browser;
    try { browser = await require('playwright').chromium.launch(); } catch { console.log('Party tab DOM: no browser — skipped'); return; }
    const rom = ROM ? readFileSync(ROM) : null;
    const characters = rom ? sprites.readAllCharacters(rom).map((c: object) => ({ ...c, thumbs: sprites.characterThumbs(rom, c) })) : [];

    async function open(theme: keyof typeof THEMES, withRom: boolean, width = 1280) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        const errors: string[] = [], saved: any[] = [], built: { r: Uint8Array; target: string }[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
        await page.setContent(html.replace('<head>', '<head>' + themeCss(THEMES[theme]) + STUB));
        const pump = async () => {
            const asked = await page.evaluate(() => (window as any).__posted.splice(0)) as { command: string }[], out: object[] = [];
            for (const m of asked) {
                if (handlesPartyMessage(m.command)) {
                    handlePartyMessage(m, {
                        post: (x: object) => out.push(x),
                        loadRom: () => (withRom ? rom : null),
                        characters: () => characters,
                        dogPicture: sprites.dogFormIcon,
                        palettes: (r: Uint8Array) => sprites.listPalettes(characters, r),
                        load: () => saved[0],
                        save: (s: object) => saved.unshift(s),
                        deliver: (r: Uint8Array, name: string, target: string) => { built.push({ r, target }); return '/exports/' + name; },
                    });
                }
            }
            for (const m of out) await page.evaluate((x) => window.postMessage(x, '*'), m);
            await page.waitForTimeout(60);
            return asked.map((m) => m.command);
        };
        await page.locator('.tab[data-tab="party"]').click();
        assert.deepStrictEqual((await pump()).filter((c) => c === 'partyInit'), ['partyInit']);
        const shot = async (name: string) => { if (SHOT) await page.screenshot({ path: join(SHOT, `${name}.png`) }); };
        return { page, errors, saved, built, pump, shot };
    }

    console.log('\nParty tab — DOM');
    await test('without a ROM: clean center prompt, 5 act cards, no inline prose, narrow drawer overlay', async () => {
        const { page, errors, pump, shot } = await open('dark', false);
        assert.strictEqual(await page.locator('.pty-actcard').count(), 5, 'five act cards');
        assert.strictEqual(await page.locator('.pty-hint').count(), 0, 'no inline prose on UI');
        assert.strictEqual(await page.locator('#pty-copy').count(), 0, 'no Copy JSON button');
        assert.strictEqual(await page.locator('[data-pty-ruleset="default"]').getAttribute('aria-pressed'), 'true', 'Default to begin with');
        assert.strictEqual(await page.locator('.pty-rules .pty-kv').count(), 6, 'summary rules on the left');
        await shot('party-norom');
        assert.ok(await page.locator('#pty-play').isDisabled());
        await page.locator('#pty-switch-rom').click();
        assert.ok((await pump()).includes('switchRom'));
        // Compact narrow mode: sidebars hide behind blurred overlay drawers.
        await page.setViewportSize({ width: 760, height: 900 });
        await page.waitForTimeout(80);
        assert.ok(await page.locator('.pty-pane').evaluate((e) => e.classList.contains('is-compact')));
        assert.ok(!(await page.locator('#pty-rules').isVisible()));
        await page.locator('#pty-toggle-left').click();
        assert.ok(await page.locator('#pty-rules').isVisible());
        assert.ok(await page.locator('#pty-backdrop').isVisible());
        await shot('party-norom-narrow-drawer');
        await page.keyboard.press('Escape');
        assert.ok(!(await page.locator('#pty-rules').isVisible()));
        assert.deepStrictEqual(errors, []);
        await page.close();
    });

    if (!rom) console.log('  - no Evermore ROM: the rest skipped');
    else {
        await test('Vanilla still allows changing the Dog in Act 1 in 1-2 clicks, and Reset restores it', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            assert.strictEqual(await page.locator('.pty-scene').count(), 1);
            await shot('party-dark-default');
            await page.locator('[data-pty-ruleset="vanilla"]').click();
            assert.strictEqual(await page.locator('[data-pty-act="1"]').getAttribute('aria-pressed'), 'true');
            const before = await page.locator('.pty-actor[data-pty-member="1"] img').getAttribute('src');
            await page.locator('#pty-search').fill('#89');
            assert.strictEqual(await page.locator('.pty-form').count(), 1);
            await page.locator('[data-pty-form="char:89"]').click();
            assert.notStrictEqual(await page.locator('.pty-actor[data-pty-member="1"] img').getAttribute('src'), before);
            await shot('party-dark-vanilla');
            await pump();
            assert.strictEqual(saved[0].ruleSet, 'vanilla');
            assert.deepStrictEqual(saved[0].members[1].forms, ['dog:10', 'char:89', 'dog:6', 'dog:8', 'dog:12']);
            await page.locator('[data-pty-reset-body="1"]').click();
            await pump();
            assert.strictEqual(saved[0].members[1].forms[1], 'dog:2');
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('rule sets: Creature Dog works in Vanilla, Custom opens rules, single Boy body, buttons, rings, and notes popover', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('#pty-preset').selectOption('creatures');
            await shot('party-dark-creatures');
            await page.locator('[data-pty-ruleset="vanilla"]').click();
            assert.strictEqual(await page.locator('#pty-preset').inputValue(), 'creatures', 'Creature Dog stays under Vanilla');
            assert.ok(!(await page.locator('#pty-preset option[value="creatures"]').isDisabled()));
            await page.locator('#pty-undo').click();
            assert.strictEqual(saved[0]?.ruleSet ?? 'default', 'default');

            await page.locator('[data-pty-ruleset="custom"]').click();
            assert.ok(await page.locator('[data-pty-rule-loot="everyone"]').isEnabled());
            await page.locator('#pty-preset').selectOption('boys');
            await page.locator('[data-pty-member="1"]').first().click();
            await page.locator('[data-pty-page="buttons"]').click();
            await page.locator('[data-pty-key="x"]').click();
            assert.strictEqual(await page.locator('#pty-key-x').evaluate((e) => e === document.activeElement), true);
            await page.locator('#pty-key-x').selectOption('recast');
            await shot('party-dark-buttons');
            await page.locator('[data-pty-page="rings"]').click();
            const alchemy = page.locator('[data-pty-ring="alchemy"]');
            const was = await alchemy.getAttribute('aria-pressed');
            await alchemy.click();
            assert.notStrictEqual(await alchemy.getAttribute('aria-pressed'), was);
            await shot('party-dark-rings');

            // Boy body applies to all 5 acts (no per-act Boy forms).
            await page.locator('.pty-side [data-pty-member="0"]').click();
            await page.locator('[data-pty-page="form"]').click();
            await page.locator('#pty-search').fill('#56');
            await page.locator('[data-pty-form="char:56"]').click();
            await pump();
            assert.deepStrictEqual(saved[0].members[0].forms, Array(5).fill('char:56'));

            // Build notes popover opens and closes on Escape.
            await page.locator('#pty-info').click();
            assert.ok(await page.locator('#pty-info-pop').isVisible());
            await shot('party-dark-info');
            await page.keyboard.press('Escape');
            assert.ok(await page.locator('#pty-info-pop').isHidden());

            await page.locator('[data-pty-ruleset="default"]').click();
            await pump();
            assert.deepStrictEqual([saved[0].members[1].role, saved[0].members[1].buttons.x], ['dog', 'otherRing']);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('shared palette picker themes both Boy (11 colors) and Dog (15 colors) from ROM tiles or manual swatches', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            // Select P1 (Boy): Vanilla/Default goes straight to Colors palette picker.
            await page.locator('.pty-side [data-pty-member="0"]').click();
            assert.strictEqual(await page.locator('.pty-pane .ui-pal-swatch').count(), 11, 'Boy has 11 body color swatches');
            const boyImg = page.locator('.pty-actor[data-pty-member="0"] img');
            const before = await boyImg.getAttribute('src');
            await page.locator('.pty-pane .ui-pal-tile').nth(1).click();
            await page.waitForTimeout(80);
            assert.notStrictEqual(await boyImg.getAttribute('src'), before, 'stage sprite updates');
            await page.locator('.pty-pane .ui-pal-swatch').nth(2).evaluate((e: HTMLInputElement) => {
                e.value = '#ff0000';
                e.dispatchEvent(new Event('change', { bubbles: true }));
            });
            await pump();
            assert.strictEqual(saved[0].boyColors.length, 11);
            assert.strictEqual(saved[0].boyColors[2], 0x001f, 'red, as BGR555');
            await shot('party-dark-boy-colors');
            await page.locator('.pty-pane [data-ui-pal="reset"]').click();
            await pump();
            assert.strictEqual(saved[0].boyColors, null);

            // Select P2 (Dog): open Colors tab, edit swatch 0, verify live recolor & save.
            await page.locator('.pty-side [data-pty-member="1"]').click();
            await page.locator('[data-pty-page="colors"]').click();
            assert.strictEqual(await page.locator('.pty-pane .ui-pal-swatch').count(), 15, 'Dog has 15 color swatches');
            await page.locator('.pty-pane .ui-pal-swatch').nth(0).evaluate((e: HTMLInputElement) => {
                e.value = '#00ff00';
                e.dispatchEvent(new Event('change', { bubbles: true }));
            });
            await pump();
            assert.strictEqual(saved[0].dogColors[1].length, 15);
            assert.strictEqual(saved[0].dogColors[1][0], 0x03e0, 'green, as BGR555');
            await shot('party-dark-dog-colors');
            await page.locator('.pty-pane [data-ui-pal="reset"]').click();
            await pump();
            assert.strictEqual(saved[0].dogColors[1], null);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('the build popup: Export ROM, Brian\'s room, Play on request', async () => {
            const { page, errors, built, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-act="3"]').click();
            const caret = page.locator('[data-ui-export-menu="pty-play"]');
            await caret.click();
            const panel = page.locator('[data-ui-export="pty-play"] .ui-export-panel');
            assert.ok(await panel.isVisible());
            await panel.locator('[data-ui-export-extra="cheats"]').check();
            await shot('party-dark-popup');
            await page.keyboard.press('Escape');
            assert.ok(await panel.isHidden());
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(built[0].target, 'rom');
            assert.match(await page.locator('#pty-status').innerText(), /^Exported the ROM to \/exports\/party: starts in Brian's room with Gothica's Dog/);
            await caret.click();
            await panel.locator('[data-ui-export-target="play"]').check();
            await panel.locator('[data-ui-export-start="jungle"]').check();
            await panel.locator('[data-ui-export-extra="cheats"]').uncheck();
            await panel.locator('[data-ui-export-extra="jaguar"]').uncheck();
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(built[1].target, 'play');
            assert.match(await page.locator('#pty-status').innerText(), /^Playing: starts in the east jungle with Gothica's Dog/);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('Custom left-bar rules work and persist', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-ruleset="custom"]').click();
            await page.locator('[data-pty-rule-loot="player"]').click();
            await page.locator('#pty-r-partner').selectOption('nothing');
            await page.locator('#pty-r-select').selectOption('camera');
            await page.locator('[data-pty-leash="on"]').click();
            await page.locator('[data-pty-walk="off"]').click();
            await page.locator('.pty-side [data-pty-member="0"]').click();
            await page.locator('[data-pty-page="form"]').click();
            await page.locator('#pty-search').fill('#56');
            await page.locator('[data-pty-form="char:56"]').click();
            await page.locator('[data-pty-speed="boy"]').click();
            await shot('party-dark-rules');
            await pump();
            assert.strictEqual(saved[0].rules.loot, 'player');
            assert.strictEqual(saved[0].rules.partner, 'nothing');
            assert.deepStrictEqual([saved[0].members[0].buttons.select, saved[0].members[1].buttons.select], ['camera', 'camera']);
            assert.strictEqual(saved[0].leash, true);
            assert.strictEqual(saved[0].walkOn, false);
            assert.strictEqual(saved[0].bodySpeed, false);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('light theme and narrow blurred overlay mode: nothing wider than the page', async () => {
            const { page, errors, shot } = await open('light', true);
            await shot('party-light');
            await page.setViewportSize({ width: 760, height: 900 });
            await page.waitForTimeout(80);
            await shot('party-light-narrow');
            await page.locator('#pty-toggle-right').click();
            await shot('party-light-narrow-drawer');
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
    }
    await browser.close();
}
await main();
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
