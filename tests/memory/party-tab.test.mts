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
                if (handlesPartyMessage(m.command)) handlePartyMessage(m, { post: (x: object) => out.push(x), loadRom: () => (withRom ? rom : null), characters: () => characters, dogPicture: sprites.dogFormIcon, load: () => saved[0], save: (s: object) => saved.unshift(s), copy: () => {}, deliver: (r: Uint8Array, name: string, target: string) => { built.push({ r, target }); return '/exports/' + name; } });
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
    await test('without a ROM: a plain sentence, Switch ROM, and the setup still editable', async () => {
        const { page, errors, pump, shot } = await open('dark', false);
        await page.locator('[data-pty-players="3"]').click();
        assert.strictEqual(await page.locator('.pty-who').count(), 3);
        await shot('party-norom');
        assert.ok(await page.locator('#pty-play').isDisabled());
        await page.locator('#pty-switch-rom').click();
        assert.ok((await pump()).includes('switchRom'));
        assert.deepStrictEqual(errors, []);
        await page.close();
    });
    if (!rom) console.log('  - no Evermore ROM: the rest skipped');
    else {
        await test('a body picked for one act shows on the stage and the board, and is kept', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            assert.strictEqual(await page.locator('.pty-scene').count(), 1);
            await shot('party-dark-vanilla');
            const before = await page.locator('.pty-actor[data-pty-member="1"] img').getAttribute('src');
            await page.locator('[data-pty-cell="1:1"]').click();
            await page.locator('#pty-search').fill('#89');
            assert.strictEqual(await page.locator('.pty-form').count(), 1);
            await page.locator('[data-pty-form="char:89"]').click();
            assert.notStrictEqual(await page.locator('.pty-actor[data-pty-member="1"] img').getAttribute('src'), before);
            assert.strictEqual(await page.locator('#pty-preset').inputValue(), '');
            await pump();
            assert.deepStrictEqual(saved[0].members[1].forms, ['dog:10', 'char:89', 'dog:6', 'dog:8', 'dog:12']);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('preset, undo, buttons and rings', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('#pty-preset').selectOption('creatures');
            await shot('party-dark-creatures');
            for (let a = 0; a < 5; a++) { await page.locator(`[data-pty-act="${a}"]`).click(); await shot(`party-dark-act${a}`); }
            await page.locator('#pty-undo').click();
            assert.strictEqual(await page.locator('#pty-preset').inputValue(), 'vanilla');
            await page.locator('[data-pty-page="buttons"]').click();
            assert.match(await page.locator('.pty-page').innerText(), /The AI plays this one/);
            await page.locator('#pty-preset').selectOption('four');
            await page.locator('#pty-key-x').selectOption('recast');
            await shot('party-dark-buttons');
            await page.locator('[data-pty-page="rings"]').click();
            const alchemy = page.locator('[data-pty-ring="alchemy"]');
            assert.strictEqual(await alchemy.getAttribute('aria-pressed'), 'false');
            await alchemy.click();
            assert.strictEqual(await alchemy.getAttribute('aria-pressed'), 'true');
            assert.strictEqual(await alchemy.evaluate((e) => e === document.activeElement), true);
            await shot('party-dark-rings');
            await pump();
            assert.strictEqual(saved[0].members[1].buttons.x, 'recast');
            assert.ok(saved[0].members[1].rings.includes('alchemy'));
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('Play builds the setup in the picked act and says what it leaves out; an export is the whole game', async () => {
            const { page, errors, built, pump, shot } = await open('dark', true);
            await page.locator('#pty-preset').selectOption('creatures');
            await page.locator('[data-pty-act="3"]').click();
            await page.locator('#pty-play').click();
            assert.ok(await page.locator('#pty-play').isDisabled());
            await pump();
            assert.match(await page.locator('#pty-status').innerText(), /^Playing: starts in Gothica, no damage taken\.$/);
            assert.ok(await page.locator('#pty-play').isEnabled());
            assert.strictEqual(built[0].target, 'play');
            await page.locator('[data-pty-players="3"]').click();
            await page.locator('[data-ui-export-menu="pty-play"]').click();
            await page.locator('[data-ui-export="pty-play"] [data-ui-export-pick="ips"]').click();
            await page.locator('#pty-play').click();
            await pump();
            assert.match(await page.locator('#pty-status').innerText(), /to \/exports\/party: a new game\. .*choices are left out/);
            await shot('party-dark-play');
            assert.notDeepStrictEqual(built[0].r, built[1].r);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('two players: the rules show, are kept, and Play says how player 2 joins', async () => {
            const { page, errors, saved, built, pump, shot } = await open('dark', true);
            assert.ok(await page.locator('#pty-rules').isHidden(), 'one player has no rules to pick');
            await page.locator('#pty-preset').selectOption('coop');
            const rule = page.locator('[data-pty-rule="loot:player"]');
            assert.strictEqual(await rule.getAttribute('aria-pressed'), 'false');
            await rule.click();
            assert.strictEqual(await rule.getAttribute('aria-pressed'), 'true');
            assert.strictEqual(await page.locator('[data-pty-rule="partner:handOver"]').getAttribute('aria-pressed'), 'true');
            await page.locator('[data-pty-rule="partner:nothing"]').click();
            const back = page.locator('[data-pty-leash="on"]');
            assert.strictEqual(await back.getAttribute('aria-pressed'), 'false', 'nobody is walked back unless asked for');
            await back.click();
            await shot('party-dark-rules');
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(saved[0].rules.loot, 'player');
            assert.strictEqual(saved[0].rules.rings, 'role');
            assert.strictEqual(saved[0].rules.partner, 'nothing');
            assert.strictEqual(saved[0].leash, true);
            assert.match(await page.locator('#pty-status').innerText(), /Player 2 joins with Start/);
            assert.strictEqual(built.length, 1);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('light theme and a narrow panel: nothing wider than the page', async () => {
            const { page, errors, shot } = await open('light', true);
            await page.locator('#pty-preset').selectOption('four');
            await shot('party-light');
            await page.locator('[data-pty-page="rings"]').click();
            await shot('party-light-rings');
            await page.setViewportSize({ width: 700, height: 900 });
            await shot('party-light-narrow');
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
