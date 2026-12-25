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
const { OWN } = require('../../dist/games/evermore/party-tab/model/setup');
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

type Page = import('playwright').Page;
/** The value a setting shows as picked; a switch says on or off. */
const picked = (page: Page, id: string): Promise<string | undefined> => page.locator(`[data-pty-setting="${id}"]`).evaluateAll((all) => {
    const sw = all.find((e) => e.getAttribute('role') === 'switch');
    return sw ? (sw.getAttribute('aria-checked') === 'true' ? 'on' : 'off') : (all.find((e) => e.getAttribute('aria-pressed') === 'true') as HTMLElement | undefined)?.dataset.ptyValue;
});
/** The line under a setting. */
const effect = (page: Page, id: string): Promise<string> => page.locator(`#pty-e-${id} > .is-now`).innerText();

/** The lowest text contrast (WCAG) among the visible elements `css` names, against what is really painted behind them. */
const lowestContrast = (page: Page, css: string): Promise<{ ratio: number; text: string }> => page.evaluate((sel) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const paint = (colors: string[]) => { ctx.clearRect(0, 0, 1, 1); for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const light = (rgb: number[]) => { const [r, g, b] = rgb.map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let low = { ratio: 99, text: 'nothing found' };
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
        if (!e.innerText?.trim() || getComputedStyle(e).visibility === 'hidden' || !e.getClientRects().length) continue;
        const behind: string[] = [];
        for (let n: Element | null = e; n; n = n.parentElement) behind.unshift(getComputedStyle(n).backgroundColor);
        const a = light(paint(behind)), b = light(paint([...behind, getComputedStyle(e).color])), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < low.ratio) low = { ratio, text: `${e.className}: ${e.innerText.trim().slice(0, 40)}` };
    }
    return low;
}, css);
/** Controls and texts of `#pty-rules` a user could not see whole, reach or click, after scrolling to each. */
const unreachable = (page: Page): Promise<string[]> => page.evaluate(() => {
    const bar = document.getElementById('pty-rules')!, bad: string[] = [];
    for (const e of bar.querySelectorAll<HTMLElement>('button:not([aria-disabled="true"]), h3, .pty-set-name, .is-now, .pty-line')) {
        // Not scrollIntoView: that also scrolls a row that cuts its last choice off, and hides the fault.
        bar.scrollTop += e.getBoundingClientRect().top - bar.getBoundingClientRect().top - bar.clientHeight / 2;
        const r = e.getBoundingClientRect(), b = bar.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const inside = r.width > 0 && r.height > 0 && r.left >= b.left && r.right <= b.left + bar.clientWidth && r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
        const cut = e.scrollWidth > Math.ceil(r.width);
        if (!inside || cut || !hit || !(e.contains(hit) || hit.contains(e))) bad.push(`${e.dataset.key ?? e.className}: ${e.innerText.trim().slice(0, 30)}${inside ? '' : ' (outside)'}${cut ? ' (cut off)' : ''}`);
    }
    bar.scrollTop = 0;
    return bad;
});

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
        assert.strictEqual(await page.locator('.pty-tab').count(), 4, 'all 4 tabs always present');
        const settings = () => page.locator('[data-pty-setting]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.key));
        const before = await settings();
        assert.ok(before.length > 15, 'the settings are there without a ROM');
        for (const set of ['default', 'vanilla', 'custom', 'default']) {
            await page.locator(`[data-pty-ruleset="${set}"]`).click();
            assert.strictEqual(await page.locator(`[data-pty-ruleset="${set}"]`).getAttribute('aria-pressed'), 'true', `${set} picked is ${set} shown`);
            assert.deepStrictEqual(await settings(), before, 'the same settings under every rule set');
        }
        assert.match(await page.locator('#pty-ruleline').innerText(), /a camera that stays between you/);
        assert.strictEqual(await page.locator('.pty-card').count(), 3);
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

    await test('left bar: every control can be seen and clicked, wide, at the narrowest width and as a drawer; nothing moves when a setting changes', async () => {
        const { page, errors } = await open('light', false);
        await page.locator('[data-pty-card="boys"]').click();
        assert.deepStrictEqual(await unreachable(page), [], 'at the start width');
        // Every value of every setting: the groups stay where they are.
        const tops = () => page.locator('[data-pty-group]').evaluateAll((all) => all.map((e) => (e as HTMLElement).offsetTop));
        const keys = await page.locator('[data-pty-setting]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.key!));
        const changeAll = async () => {
            const before = await tops();
            assert.strictEqual(before.length, 6);
            for (const key of keys) {
                await page.locator(`[data-key="${key}"]`).click();
                assert.deepStrictEqual(await tops(), before, `${key} moves nothing`);
                assert.strictEqual(await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.key), key, 'the control keeps the focus');
            }
        };
        await changeAll();
        for (const e of await page.locator('[data-pty-setting]').evaluateAll((all) => all.map((x) => x.getAttribute('title')))) assert.strictEqual(e, null, 'no setting needs a tooltip');
        await page.locator('#pty-split-left').focus();
        for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowLeft');
        assert.deepStrictEqual(await unreachable(page), [], 'at the narrowest width');
        await changeAll();
        await page.setViewportSize({ width: 380, height: 700 });
        await page.waitForTimeout(80);
        await page.locator('#pty-toggle-left').click();
        assert.deepStrictEqual(await unreachable(page), [], 'in the drawer of a small window');
        assert.deepStrictEqual(errors, []);
        await page.close();
    });

    // Under the things stands who gets a kill's money.
    await test('two boys: the master switch, its single things, the marks, the group reset, and the keyboard', async () => {
        const { page, errors, saved, pump } = await open('dark', false);
        const master = page.locator('[data-pty-apart]'), things = page.locator('[data-pty-group="boys"] [data-pty-setting]');
        const own = async () => { await pump(); return (saved[0] as { own: string[] }).own; };
        const marks = (group: string) => page.locator(`[data-pty-group="${group}"] .pty-changed`).innerText();
        assert.strictEqual(await master.count(), 0, 'nothing to separate with a Dog');
        await page.locator('[data-pty-ruleset="vanilla"]').click();   // Default marks nothing here: it says nothing about who plays
        await page.locator('[data-pty-card="boys"]').click();
        assert.strictEqual(await page.locator('[data-pty-card="boys"]').getAttribute('aria-pressed'), 'true');
        assert.deepStrictEqual(await own(), [...OWN], 'two boys share nothing the ROM can split');
        assert.deepStrictEqual([await things.count(), await master.getAttribute('aria-checked'), await marks('boys')], [OWN.length + 2, 'true', '']);
        await things.first().click();
        assert.deepStrictEqual([await own(), await master.getAttribute('aria-checked'), await marks('boys')], [OWN.slice(1), 'mixed', '1 changed']);
        assert.strictEqual(await things.first().locator('.pty-moddot').count(), 1, 'the changed one is marked');
        await master.click();
        assert.deepStrictEqual([await own(), await master.getAttribute('aria-checked')], [[...OWN], 'true'], 'from partly on, the master turns the rest on');
        await master.focus();
        await page.keyboard.press('Space');
        assert.deepStrictEqual([await own(), await master.getAttribute('aria-checked'), await marks('boys')], [[], 'false', `${OWN.length} changed`], 'by keyboard, off');
        await page.locator('[data-pty-reset="boys"]').click();
        assert.deepStrictEqual([await own(), await marks('boys')], [[...OWN], ''], 'the group reset');
        // A reset puts back its own group and no other.
        await page.locator('[data-pty-setting="leash"]').click();
        await page.locator('[data-pty-setting="loot"][data-pty-value="player"]').click();
        assert.deepStrictEqual([await marks('screen'), await marks('loot'), await marks('menus')], ['1 changed', '1 changed', '']);
        assert.match(await page.locator('#pty-ruleline').innerText(), /Changed: who plays, 2 settings/);
        await page.locator('[data-pty-reset="loot"]').click();
        await pump();
        assert.deepStrictEqual([saved[0].rules.loot, saved[0].leash, await marks('loot'), await marks('screen')], ['role', true, '', '1 changed']);
        assert.deepStrictEqual(errors, []);
        await page.close();
    });

    await test('every picked label and every line can be read, dark and light (contrast 4.5)', async () => {
        for (const theme of ['dark', 'light'] as const) {
            const { page, shot } = await open(theme, !!rom);
            await page.locator('[data-pty-card="boys"]').click();
            await page.locator('[data-pty-setting="leash"]').click();
            for (const tab of ['form', 'colors', 'buttons', 'rings']) {
                await page.locator(`[data-pty-page="${tab}"]`).click();
                const low = await lowestContrast(page, '.pty-pane .is-sel, .pty-pane .is-now, .pty-pane .pty-line, .pty-pane .pty-changed, .pty-pane .pty-h, .pty-pane .pty-set-name');
                assert.ok(low.ratio >= 4.5, `${theme}, ${tab}: ${low.ratio.toFixed(2)} at ${low.text}`);
                await shot(`party-${theme}-two-boys-${tab}`);
            }
            await page.locator('[data-pty-group="boys"] [data-pty-setting]').first().click();
            await page.locator('#pty-rules').evaluate((e) => { e.scrollTop = 1e5; });
            await shot(`party-${theme}-two-boys-partly`);
            await page.locator('[data-pty-card="creatures"]').click();
            await shot(`party-${theme}-creature`);
            await page.close();
        }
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
            assert.strictEqual(await picked(page, 'select'), 'ai', 'Vanilla: Select hands the own character to the AI and back');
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
            await page.locator('[data-pty-setting="leash"]').click();
            await page.locator('[data-pty-setting="leash"]').click();
            await pump();
            assert.strictEqual(await page.locator('[data-pty-ruleset="custom"]').getAttribute('aria-pressed'), 'true', 'still Custom');

            // The Boy per act: his row splits into one cell per act with zero layout jump on stage/board.
            const stageBefore = await page.locator('#pty-stage').boundingBox();
            const boardBefore = await page.locator('#pty-board').boundingBox();
            assert.ok(stageBefore && boardBefore);
            assert.strictEqual(await page.locator('[data-pty-cell^="0:"]').count(), 1, 'one body: one spanning cell');
            await page.locator('[data-pty-setting="onebody"]').click();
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
            await page.locator('[data-pty-setting="onebody"]').click();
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
            for (const [id, value] of [['loot', 'player'], ['partner', 'nothing'], ['select', 'camera']]) await page.locator(`[data-pty-setting="${id}"][data-pty-value="${value}"]`).click();
            await page.locator('[data-pty-setting="leash"]').click();
            assert.match(await effect(page, 'camera'), /whoever took the camera/, 'the camera says that a button takes it');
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
            await page.locator('[data-pty-card="boys"]').click();
            await pump();
            await shot('party-light-two-boys');
            await page.setViewportSize({ width: 1280, height: 1400 });
            await shot('party-light-two-boys-tall');
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.locator('#pty-rules').evaluate((e) => { e.scrollTop = 1e5; });
            await shot('party-light-two-boys-end');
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
