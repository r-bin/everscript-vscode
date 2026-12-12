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
        assert.strictEqual(await page.locator('.pty-who').count(), 2, 'two players, no selector for more');
        assert.strictEqual(await page.locator('[data-pty-players]').count(), 0);
        assert.strictEqual(await page.locator('[data-pty-ruleset="default"]').getAttribute('aria-pressed'), 'true', 'Default to begin with');
        assert.strictEqual(await page.locator('.pty-rules .pty-rule').count(), 6, 'the rules on the left');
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
            assert.strictEqual(await page.locator('#pty-all').count(), 0, 'no "Use in every act"');
            await shot('party-dark-default');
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
        await test('rule sets: Vanilla locks everything and resets the bodies, Undo brings them back, Custom opens buttons, rings and roles', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('#pty-preset').selectOption('creatures');
            await shot('party-dark-creatures');
            for (let a = 0; a < 5; a++) { await page.locator(`[data-pty-act="${a}"]`).click(); await shot(`party-dark-act${a}`); }
            await page.locator('[data-pty-act="1"]').click();
            await page.locator('[data-pty-ruleset="vanilla"]').click();
            assert.strictEqual(await page.locator('#pty-preset').inputValue(), 'coop', "Vanilla: the game's Dog forms");
            assert.ok(await page.locator('#pty-preset option[value="creatures"]').isDisabled(), 'a preset the set does not allow cannot be picked');
            assert.ok(await page.locator('[data-pty-rule-loot="everyone"]').isDisabled(), 'the rules are locked');
            assert.strictEqual(await page.locator('[data-pty-select="camera"]').getAttribute('aria-pressed'), 'true', 'Select takes the camera, as in the game');
            await page.locator('[data-pty-cell="1:1"]').click();
            assert.strictEqual(await page.locator('#pty-search').count(), 0, 'no bodies to pick');
            await page.locator('[data-pty-member="0"]').first().click();
            assert.ok(await page.locator('[data-pty-colors="badBoy"]').isDisabled(), "nor the Boy's colors");
            await shot('party-dark-vanilla');
            await pump();
            assert.strictEqual(saved[0].ruleSet, 'vanilla');
            await page.locator('#pty-undo').click();
            assert.strictEqual(await page.locator('#pty-preset').inputValue(), 'creatures', 'Undo');
            await page.locator('[data-pty-ruleset="custom"]').click();
            assert.ok(await page.locator('[data-pty-rule-loot="everyone"]').isEnabled());
            await page.locator('#pty-preset').selectOption('boys');
            await page.locator('[data-pty-member="1"]').first().click();
            await page.locator('[data-pty-page="buttons"]').click();
            await page.locator('[data-pty-key="x"]').click();
            assert.strictEqual(await page.locator('#pty-key-x').evaluate((e) => e === document.activeElement), true, 'a click on the pad picks its button');
            await page.locator('#pty-key-x').selectOption('recast');
            await shot('party-dark-buttons');
            await page.locator('[data-pty-page="rings"]').click();
            const alchemy = page.locator('[data-pty-ring="alchemy"]');
            const was = await alchemy.getAttribute('aria-pressed');
            await alchemy.click();
            assert.notStrictEqual(await alchemy.getAttribute('aria-pressed'), was);
            assert.strictEqual(await alchemy.evaluate((e) => e === document.activeElement), true);
            await shot('party-dark-rings');
            await pump();
            assert.strictEqual(saved[0].ruleSet, 'custom');
            assert.strictEqual(saved[0].members[1].role, 'boy');
            assert.strictEqual(saved[0].members[1].buttons.x, 'recast');
            await page.locator('[data-pty-ruleset="default"]').click();
            await pump();
            assert.deepStrictEqual([saved[0].members[1].role, saved[0].members[1].buttons.x], ['dog', 'otherRing'], 'Default puts its own back');
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test("the Boy's colors: Bad Boy's or each swatch, kept, and the stage shows them", async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-member="0"]').first().click();
            const boy = page.locator('.pty-actor[data-pty-member="0"] img');
            const before = await boy.getAttribute('src');
            await page.locator('[data-pty-colors="badBoy"]').click();
            await page.waitForTimeout(150);
            assert.notStrictEqual(await boy.getAttribute('src'), before, 'the stage draws him in them');
            assert.strictEqual(await page.locator('.pty-swatch').count(), 11);
            await page.locator('.pty-swatch').nth(2).evaluate((e: HTMLInputElement) => { e.value = '#ff0000'; e.dispatchEvent(new Event('change', { bubbles: true })); });
            assert.strictEqual(await page.locator('[data-pty-colors="mine"]').getAttribute('aria-pressed'), 'true');
            await page.waitForTimeout(150);
            await shot('party-dark-colors');
            await pump();
            assert.strictEqual(saved[0].boyColors.length, 11);
            assert.strictEqual(saved[0].boyColors[2], 0x001f, 'red, as BGR555');
            await page.locator('[data-pty-colors="own"]').click();
            await pump();
            assert.strictEqual(saved[0].boyColors, null);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('the build popup: Export ROM, Brian\'s room, the cheat menu and the intro skip by default; another start and Play on request', async () => {
            const { page, errors, built, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-act="3"]').click();
            const caret = page.locator('[data-ui-export-menu="pty-play"]');
            await caret.click();
            const panel = page.locator('[data-ui-export="pty-play"] .ui-export-panel');
            assert.ok(await panel.isVisible(), 'the caret opens the popup');
            assert.strictEqual(await panel.locator('button').count(), 0, 'no build button in the popup: the label builds');
            assert.ok(await panel.locator('[data-ui-export-target="rom"]').isChecked());
            assert.ok(await panel.locator('[data-ui-export-target="asm"]').count(), 'an Asar patch is offered');
            assert.ok(await panel.locator('[data-ui-export-start="brian"]').isChecked());
            for (const extra of ['cheats', 'skipIntro', 'jaguar', 'invincible', 'noclip', 'atlas'])
                assert.ok(!(await panel.locator(`[data-ui-export-extra="${extra}"]`).isChecked()), `${extra}: no cheat is on until asked for`);
            await panel.locator('[data-ui-export-extra="cheats"]').check();
            assert.strictEqual(await panel.locator('[data-ui-export-start]').count(), 3, 'the starts of every build menu, no act of its own');
            await shot('party-dark-popup');
            await page.keyboard.press('Escape');
            assert.ok(await panel.isHidden(), 'Escape closes it');
            await page.locator('#pty-play').click();
            await pump();
            assert.strictEqual(built[0].target, 'rom');
            assert.match(await page.locator('#pty-status').innerText(), /^Exported the ROM to \/exports\/party: starts in Brian's room with Gothica's Dog, no damage taken\. Hold L and R for the cheat menu\. Player 2 joins/);
            await caret.click();
            await panel.locator('[data-ui-export-target="play"]').check();
            await panel.locator('[data-ui-export-start="jungle"]').check();
            await panel.locator('[data-ui-export-extra="cheats"]').uncheck();
            await panel.locator('[data-ui-export-extra="jaguar"]').uncheck();
            assert.strictEqual(await page.locator('#pty-play .ui-export-label').innerText(), '▶ Play', 'the button names what it builds');
            await page.locator('#pty-play').click();
            assert.ok(await page.locator('#pty-play').isDisabled());
            await pump();
            assert.ok(await page.locator('#pty-play').isEnabled());
            assert.strictEqual(built[1].target, 'play');
            assert.match(await page.locator('#pty-status').innerText(), /^Playing: starts in the east jungle with Gothica's Dog, no damage taken\. Player 2 joins/);
            assert.notDeepStrictEqual(built[0].r.length, 0);
            assert.ok(built[0].r.length > built[1].r.length, 'the cheat menu and the Jaguar Ring take a 4th MB');
            await caret.click();
            await panel.locator('[data-ui-export-start="vanilla"]').check();
            await page.locator('#pty-play').click();
            await pump();
            assert.match(await page.locator('#pty-status').innerText(), /^Playing: a new game\./);
            await shot('party-dark-play');
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('the rules are the left panel, open in Custom, kept, and Play says how player 2 joins', async () => {
            const { page, errors, saved, pump, shot } = await open('dark', true);
            await page.locator('[data-pty-ruleset="custom"]').click();
            const rule = page.locator('[data-pty-rule-loot="player"]');
            assert.strictEqual(await rule.getAttribute('aria-pressed'), 'false');
            await rule.click();
            assert.strictEqual(await rule.getAttribute('aria-pressed'), 'true');
            assert.strictEqual(await page.locator('[data-pty-rule-partner="handOver"]').getAttribute('aria-pressed'), 'true', 'from Default: the partner steers');
            await page.locator('[data-pty-rule-partner="nothing"]').click();
            await page.locator('[data-pty-select="camera"]').click();
            const back = page.locator('[data-pty-leash="on"]');
            assert.strictEqual(await back.getAttribute('aria-pressed'), 'false', 'nobody is walked back unless asked for');
            await back.click();
            await page.locator('[data-pty-walk="off"]').click();
            assert.strictEqual(await page.locator('[data-pty-speed]').count(), 0, 'speed only with another body for the Boy');
            await page.locator('[data-pty-cell="0:1"]').click();
            await page.locator('#pty-search').fill('#56');
            await page.locator('[data-pty-form="char:56"]').click();
            assert.strictEqual(await page.locator('[data-pty-speed="body"]').getAttribute('aria-pressed'), 'true');
            await page.locator('[data-pty-speed="boy"]').click();
            await shot('party-dark-rules');
            await pump();
            assert.strictEqual(saved[0].rules.loot, 'player');
            assert.strictEqual(saved[0].rules.rings, 'role');
            assert.strictEqual(saved[0].rules.partner, 'nothing');
            assert.deepStrictEqual([saved[0].members[0].buttons.select, saved[0].members[1].buttons.select], ['camera', 'camera']);
            assert.strictEqual(saved[0].leash, true);
            assert.strictEqual(saved[0].walkOn, false);
            assert.strictEqual(saved[0].bodySpeed, false);
            assert.deepStrictEqual(errors, []);
            await page.close();
        });
        await test('light theme and a narrow panel: nothing wider than the page', async () => {
            const { page, errors, shot } = await open('light', true);
            await page.locator('[data-pty-ruleset="custom"]').click();
            await page.locator('#pty-preset').selectOption('boys');
            await shot('party-light');
            await page.locator('[data-pty-ruleset="vanilla"]').click();
            await shot('party-light-vanilla');
            await page.locator('#pty-play').click();
            await shot('party-light-popup');
            await page.keyboard.press('Escape');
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
