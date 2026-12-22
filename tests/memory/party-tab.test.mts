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
const { maps: vfsMaps } = require('../../dist/games/evermore/resources/map-files');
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
                        readVfs: (uri: string) => {
                            const m = /^soe:\/\/rom\/assets\/maps\/([0-9a-f]+)\/([^?]+)$/i.exec(uri);
                            const node = m && rom ? vfsMaps(rom, m[1], m[2]) : null;
                            return node && typeof node.read === 'function' ? node.read() : null;
                        },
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
    await test('without a ROM: 2-row grid board with spanning Boy, no Undo, identical UI across rule sets, blurred drawers', async () => {
        const { page, errors, pump, shot } = await open('dark', false);
        assert.strictEqual(await page.locator('.pty-act').count(), 5, 'five act headers');
        assert.strictEqual(await page.locator('.pty-who').count(), 2, 'two player rows');
        assert.strictEqual(await page.locator('.pty-cell-span').count(), 1, 'Boy spans all 5 acts in one cell');
        assert.strictEqual(await page.locator('.pty-cell').count(), 6, '1 spanning Boy cell + 5 Dog cells');
        assert.strictEqual(await page.locator('#pty-undo').count(), 0, 'no Undo button');
        assert.strictEqual(await page.locator('.pty-hint').count(), 0, 'no verbose prose');
        assert.strictEqual(await page.locator('.pty-tab').count(), 4, 'all 4 tabs always present');
        assert.strictEqual(await page.locator('[data-pty-ruleset="vanilla"]').getAttribute('aria-pressed'), 'true', 'nothing stored: Vanilla and Default share every rule (v0.579.0), and Vanilla is named first');
        await page.locator('[data-pty-ruleset="vanilla"]').click();
        assert.strictEqual(await page.locator('#pty-r-select').count(), 1, 'left controls stay identical in Vanilla');
        assert.strictEqual(await page.locator('.pty-tab').count(), 4, 'right tabs stay identical in Vanilla');
        await shot('party-norom');
        assert.ok(await page.locator('#pty-play').isDisabled());
        await page.locator('#pty-switch-rom').click();
        assert.ok((await pump()).includes('switchRom'));
        await page.setViewportSize({ width: 760, height: 900 });
        await page.waitForTimeout(80);
        assert.ok(await page.locator('.pty-pane').evaluate((e) => e.classList.contains('is-compact')));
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
        await test('Vanilla resets settings, changing Dog to slime flips rule set to Custom, and stage/board stay zero-jump', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await shot('party-dark-default');
            const act1SceneSrc = await page.locator('.pty-scene').getAttribute('src');
            assert.ok(act1SceneSrc?.startsWith('data:image/gif;base64,'), 'Act 1 backdrop is an animated GIF');
            assert.strictEqual(await page.locator('.pty-side').innerText().then((t) => t.includes('Body (all acts)')), false, 'no redundant Body (all acts) heading');

            for (let a = 0; a < 5; a++) {
                await page.locator(`[data-pty-act="${a}"]`).click();
                await shot(`party-dark-act${a}`);
            }
            await page.locator('[data-pty-act="1"]').click();
            await page.locator('[data-pty-ruleset="vanilla"]').click();
            assert.strictEqual(await page.locator('#pty-r-select').inputValue(), 'ai', 'Vanilla: Select hands the own character to the AI and back');
            const p1BoxBefore = await page.locator('.pty-actor-0').boundingBox();
            const p2BoxBefore = await page.locator('.pty-actor-1').boundingBox();
            const searchBefore = await page.locator('.pty-pane [data-ui-char="search"]').boundingBox();
            assert.ok(p1BoxBefore && p2BoxBefore && searchBefore);

            // Pick Slime (#62) using the shared index-ordered Character picker.
            const firstIdx = await page.locator('.pty-pane .ui-char-tile .ui-char-idx').first().innerText();
            assert.strictEqual(firstIdx, '#0', 'index-ordered list starts with #0 Boy');
            await page.locator('.pty-pane [data-ui-char="search"]').fill('#62');
            assert.strictEqual(await page.locator('.pty-pane .ui-char-tile').count(), 1);
            await page.locator('.pty-pane [data-ui-char-id="char:62"]').click();
            await pump();
            assert.strictEqual(saved[0].ruleSet, 'custom', 'changing Dog in Vanilla automatically switches Rule Set to Custom');
            assert.strictEqual(await page.locator('[data-pty-ruleset="custom"]').getAttribute('aria-pressed'), 'true');
            const p1BoxAfter = await page.locator('.pty-actor-0').boundingBox();
            const p2BoxAfter = await page.locator('.pty-actor-1').boundingBox();
            const searchAfter = await page.locator('.pty-pane [data-ui-char="search"]').boundingBox();
            assert.deepStrictEqual([p1BoxAfter?.x, p1BoxAfter?.y, p2BoxAfter?.x, p2BoxAfter?.y], [p1BoxBefore.x, p1BoxBefore.y, p2BoxBefore.x, p2BoxBefore.y], 'stage character positions remain fixed');
            assert.strictEqual(searchAfter?.y, searchBefore.y, 'search input stays at exact Y when body can reset');
            await shot('party-dark-vanilla-slime');

            await page.locator('.pty-pane [data-ui-char="reset"]').click();
            await pump();
            assert.strictEqual(saved[0].members[1].forms[1], 'dog:2');
            assert.strictEqual(saved[0].ruleSet, 'vanilla', 'resetting back to vanilla restores Vanilla rule set');
            assert.strictEqual((await page.locator('.pty-pane [data-ui-char="search"]').boundingBox())?.y, searchBefore.y, 'resetting body causes zero layout jump');

            // Custom picked by hand changes nothing and stays, even while the setup equals Vanilla.
            await page.locator('[data-pty-ruleset="custom"]').click();
            await pump();
            assert.deepStrictEqual([saved[0].ruleSet, saved[0].customPicked, saved[0].members[1].forms[1]], ['custom', true, 'dog:2']);
            await page.locator('[data-pty-leash="on"]').click();
            await page.locator('[data-pty-leash="off"]').click();
            await pump();
            assert.strictEqual(await page.locator('[data-pty-ruleset="custom"]').getAttribute('aria-pressed'), 'true', 'still Custom');

            // The Boy per act: his row splits into one cell per act with zero layout jump on stage/board.
            const stageBefore = await page.locator('#pty-stage').boundingBox();
            const boardBefore = await page.locator('#pty-board').boundingBox();
            assert.ok(stageBefore && boardBefore);
            assert.strictEqual(await page.locator('[data-pty-cell^="0:"]').count(), 1, 'one body: one spanning cell');
            await page.locator('[data-pty-one-body="off"]').click();
            assert.strictEqual(await page.locator('[data-pty-cell^="0:"]').count(), 5);
            const stageAfter = await page.locator('#pty-stage').boundingBox();
            const boardAfter = await page.locator('#pty-board').boundingBox();
            assert.deepStrictEqual([stageAfter?.y, stageAfter?.height, boardAfter?.y, boardAfter?.height], [stageBefore.y, stageBefore.height, boardBefore.y, boardBefore.height], 'toggling Boy body causes zero layout jump');
            await page.locator('[data-pty-cell="0:3"]').click();
            await page.locator('.pty-pane [data-ui-char="search"]').fill('#56');
            await page.locator('.pty-pane [data-ui-char-id="char:56"]').click();
            await pump();
            assert.deepStrictEqual(saved[0].members[0].forms, ['boy', 'boy', 'boy', 'char:56', 'boy']);
            assert.strictEqual(saved[0].boyOneBody, false);
            await shot('party-dark-boy-per-act');

            // Boy in his own body shows 11 editable + 4 locked colors.
            await page.locator('[data-pty-one-body="on"]').click();
            await page.locator('.pty-pane [data-ui-char="reset"]').click();
            await page.locator('[data-pty-page="colors"]').click();
            assert.strictEqual(await page.locator('.pty-pane .ui-pal-swatch').count(), 11, 'Boy exposes 11 editable body colors');
            assert.strictEqual(await page.locator('.pty-pane .ui-pal-swatch-locked').count(), 4, 'Boy highlights 4 locked weapon/outline colors');
            await shot('party-dark-boy-colors');
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('pink Raptor for P1 & P2 and selecting a palette from All keeps All active', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            // Make P2 a pink Raptor: pick Raptor (#89), switch to Colors, switch to All, click Poodle (#10) palette.
            await page.locator('.pty-pane [data-ui-char="search"]').fill('#89');
            await page.locator('.pty-pane [data-ui-char-id="char:89"]').click();
            await page.locator('[data-pty-page="colors"]').click();
            await page.locator('.pty-pane [data-ui-pal-filter="all"]').click();
            assert.strictEqual(await page.locator('.pty-pane [data-ui-pal-filter="all"]').getAttribute('aria-pressed'), 'true');
            const totalBefore = await page.locator('.pty-pane .ui-pal-tile').count();
            assert.ok(totalBefore > 20, 'All shows all ROM palettes');
            await page.locator('.pty-pane [data-ui-pal="search"]').fill('Act 3');
            await page.locator('.pty-pane .ui-pal-tile').first().click();
            await pump();
            // Selecting from "All" must NOT reset back to "Default"!
            assert.strictEqual(await page.locator('.pty-pane [data-ui-pal-filter="all"]').getAttribute('aria-pressed'), 'true', 'All filter stays active after picking palette');
            assert.strictEqual(await page.locator('.pty-pane [data-ui-pal="search"]').inputValue(), 'Act 3', 'palette search stays intact');
            assert.ok(saved[0].dogColors[1]?.length === 15);
            await shot('party-dark-pink-raptor-p2');

            // Make P1 a pink Raptor too (single body across all 5 acts + 15 colors).
            await page.locator('.pty-side [data-pty-member="0"]').click();
            await page.locator('[data-pty-page="form"]').click();
            await page.locator('.pty-pane [data-ui-char="search"]').fill('#89');
            await page.locator('.pty-pane [data-ui-char-id="char:89"]').click();
            await page.locator('[data-pty-page="colors"]').click();
            assert.strictEqual(await page.locator('.pty-pane .ui-pal-swatch').count(), 15, 'custom body on P1 exposes all 15 colors');
            await page.locator('.pty-pane .ui-pal-tile').first().click();
            await pump();
            assert.deepStrictEqual(saved[0].members[0].forms, Array(5).fill('char:89'));
            assert.strictEqual(saved[0].boyColors.length, 15);
            await shot('party-dark-pink-raptor-both');
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('buttons, rings, notes popover, and left-bar rules always work without locking', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-ruleset="vanilla"]').click();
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
            await page.locator('[data-pty-rule-loot="player"]').click();
            await page.locator('#pty-r-partner').selectOption('nothing');
            await page.locator('#pty-r-select').selectOption('camera');
            await page.locator('[data-pty-leash="on"]').click();
            await pump();
            assert.strictEqual(saved[0].ruleSet, 'custom');
            assert.strictEqual(saved[0].rules.loot, 'player');
            assert.strictEqual(saved[0].rules.partner, 'nothing');
            assert.strictEqual(saved[0].leash, true);
            await page.locator('#pty-info').click();
            assert.ok(await page.locator('#pty-info-pop').isVisible());
            await shot('party-dark-info');
            await page.keyboard.press('Escape');
            assert.ok(await page.locator('#pty-info-pop').isHidden());
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('the build popup: Vanilla is first and default, floating toast without layout shift', async () => {
            const { page, errors, built, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-act="3"]').click();
            const caret = page.locator('[data-ui-export-menu="pty-play"]');
            await caret.click();
            const panel = page.locator('[data-ui-export="pty-play"] .ui-export-panel');
            assert.ok(await panel.isVisible());
            const firstStart = await panel.locator('[data-ui-export-start]').first().getAttribute('data-ui-export-start');
            assert.strictEqual(firstStart, 'vanilla', 'Vanilla is the first start option');
            assert.strictEqual(await panel.locator('[data-ui-export-start="vanilla"]').isChecked(), true, 'Vanilla is the default start');
            await panel.locator('[data-ui-export-extra="cheats"]').check();
            await shot('party-dark-popup');
            await page.keyboard.press('Escape');

            const bodyBefore = await page.locator('#pty-body').boundingBox();
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(built[0].target, 'rom');
            assert.ok(await page.locator('#pty-status').isVisible());
            const bodyAfter = await page.locator('#pty-body').boundingBox();
            assert.deepStrictEqual([bodyAfter?.y, bodyAfter?.height], [bodyBefore?.y, bodyBefore?.height], 'toast never shifts layout');
            assert.match(await page.locator('#pty-status').innerText(), /Exported the ROM[\s\S]*party · Vanilla start/);
            await shot('party-dark-toast');
            await page.locator('#pty-status-close').click();
            assert.ok(await page.locator('#pty-status').isHidden());

            await caret.click();
            await panel.locator('[data-ui-export-target="play"]').check();
            await panel.locator('[data-ui-export-start="jungle"]').check();
            await panel.locator('[data-ui-export-extra="cheats"]').uncheck();
            await panel.locator('[data-ui-export-extra="jaguar"]').uncheck();
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(built[1].target, 'play');
            assert.match(await page.locator('#pty-status').innerText(), /Playing[\s\S]*Jungle, east \(Gothica's Dog\)/);
            await page.keyboard.press('Escape');
            assert.ok(await page.locator('#pty-status').isHidden());
            assert.deepStrictEqual(errors, []);
            await page.close();
        });

        await test('light theme and narrow blurred overlay mode: nothing wider than the page', async () => {
            const { page, errors, shot, saved, pump } = await open('light', true);
            await shot('party-light');
            // Two boys: the Own row appears, each split a toggle, off by default.
            assert.strictEqual(await page.locator('[data-pty-own]').count(), 0, 'no Own row with a Dog');
            await page.locator('#pty-preset').selectOption('boys');
            await pump();
            const ownRing = page.locator('[data-pty-own="ring"]');
            assert.strictEqual(await ownRing.getAttribute('aria-pressed'), 'false', 'shared by default');
            await ownRing.click();
            await pump();
            assert.strictEqual(await page.locator('[data-pty-own="ring"]').getAttribute('aria-pressed'), 'true');
            assert.deepStrictEqual((saved[0] as { own: string[] }).own, ['ring']);
            await page.locator('[data-pty-own="consumables"]').click();
            await pump();
            await page.locator('[data-pty-own="ingredients"]').click();
            await pump();
            assert.deepStrictEqual((saved[0] as { own: string[] }).own, ['ring', 'ingredients', 'consumables'], 'kept in OWN order, whatever the click order');
            await shot('party-light-two-boys');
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
