// The second controller on the emulator page (core/emulator/gamepad.ts; webview/menu/03, page/03, tas/01, tas/02): always there, the
// right hand's keys and the second gamepad are pad 2; a single gamepad is player 1's, or player 2's in a two-player ROM or by the
// EMULATION row; a change goes into the recording as a P line and is played back from one.
// Headless Chromium, the full page with a fake core. Run: node tests/debugger/second-pad.test.mts
// SECOND_PAD_SHOT=<dir outside the repo> saves a picture of the menu row and the pad overlay.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { buildHtml } = require('../../dist/core/emulator/panel-webview');
const host = require('../../dist/games/evermore/emulator/host');
const ROOT = join(import.meta.dirname, '../..'), SHOT = process.env.SECOND_PAD_SHOT;
const B = 0x8000, RIGHT = 0x0100, START = 0x1000;

const dataUri = (file: string, type: string) => `data:${type};base64,` + readFileSync(join(ROOT, 'src/core/emulator/webview', file)).toString('base64');

async function main(): Promise<void> {
    let browser: import('playwright').Browser;
    try { browser = await require('playwright').chromium.launch(); } catch { console.log('Second controller: no browser — skipped'); return; }
    const html = buildHtml({ cspSource: '' }, 'core.js', 'core.wasm', 'core', 'core', null, {
        profile: 'full', gameView: host.webview(),
        styles: [dataUri('emulator-profile.css', 'text/css'), dataUri('emulator-panels.css', 'text/css')],
        scripts: host.webviewFiles().map((f: string) => 'data:text/javascript;base64,' + readFileSync(f).toString('base64'))
            .concat(['emulator-profile.js', 'emulator-panels.js', 'replays-list.js'].map((f) => dataUri(f, 'text/javascript'))),
    }).replace('<head>', '<head><script>window.__sent=[];window.acquireVsCodeApi=()=>({postMessage:m=>window.__sent.push(m)});</script>');
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await page.setContent(html, { waitUntil: 'load' });
    // The page's own script scope: evaluated as text, so the types do not have to know it.
    const js = (code: string): Promise<any> => page.evaluate(code);
    await js(`(() => {
        window.pads = { one: 0, two: 0 };
        window.core = { _setJoypadInput: v => { pads.one = v; }, _setJoypadInput2: v => { pads.two = v; }, _mainLoop() {} };
        romLoaded = true;
        document.getElementById('overlay').style.display = 'none';
    })()`);
    const frame = () => js('(tasApplyInput(core, keyInput), tasSessionFrame++, { ...pads })');

    try {
        await page.locator('body').click({ position: { x: 5, y: 5 } });
        await js('closeEmulatorMenu()');
        await page.keyboard.down('n');
        assert.deepStrictEqual(await frame(), { one: 0, two: B }, 'on without switching anything');
        await page.keyboard.up('n');

        // Gamepads: [index, buttons held]; button 0 of a standard pad is B.
        const gamepads = (...list: [number, boolean][]) => js(`navigator.getGamepads = () => ${JSON.stringify(list.map(([index, held]) => ({
            index, id: 'Pad ' + index, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: [{ pressed: held, value: held ? 1 : 0 }] })))}`);
        const played = () => js('(tasApplyInput(core, keyInput | gamepadJoypad()), tasSessionFrame++, { ...pads })');
        await gamepads([0, false], [1, true]);
        assert.deepStrictEqual(await played(), { one: B, two: 0 }, 'the pad in use is player 1, not the idle one listed first');
        await gamepads([0, true], [1, false]);
        assert.deepStrictEqual(await played(), { one: 0, two: B }, 'the next one used is player 2');
        await gamepads([0, true]);
        assert.deepStrictEqual(await played(), { one: B, two: 0 }, 'a single one is player 1');
        await js('twoPlayersForRom(true)');   // what loadRom does for a host that says pads: 2 (a two-player ROM)
        assert.deepStrictEqual(await played(), { one: 0, two: B }, 'two-player ROM: a single one is player 2');
        await gamepads([0, true], [1, false]);
        assert.deepStrictEqual(await played(), { one: B, two: 0 }, 'two-player ROM: the first one listed is player 1');
        await js('twoPlayersForRom(false)');
        assert.strictEqual(await js('twoPlayers'), false, 'a one-pad ROM opened next');
        await js('(setTwoPlayers(true), twoPlayersForRom(false))');
        assert.strictEqual(await js('twoPlayers'), true, 'set by hand: stays');
        await js('setTwoPlayers(false)');
        await gamepads();

        await js('(openEmulatorMenu(), renderMenuTab(5), menuActiveTab = 5, menuSelectedRow = 9, activateMenuRow())');
        assert.strictEqual(await js("document.getElementById('menu-val-second-pad').textContent"), 'Player 2');
        if (SHOT) await page.screenshot({ path: join(SHOT, 'second-pad-menu.png') });
        await js('closeEmulatorMenu()');
        await js("tasRec = { frames: 0, unsent: 0, lines: [], live: true, cheats: false }");
        for (const key of ['n', 'l', 'ArrowRight']) await page.keyboard.down(key);
        assert.deepStrictEqual(await frame(), { one: RIGHT, two: B | RIGHT }, 'each its own pad');
        await frame();
        if (SHOT) { await js('(tasOverlayOn = true, tasDrawOverlay())'); await page.screenshot({ path: join(SHOT, 'second-pad-overlay.png') }); }
        for (const key of ['n', 'l', 'ArrowRight']) await page.keyboard.up(key);
        assert.deepStrictEqual(await frame(), { one: 0, two: 0 });
        const lines: string[] = await js('tasRec.lines');
        assert.deepStrictEqual(lines.filter((l) => l[0] === 'P'), ['P|8100', 'P|0000'], 'only the changes are recorded');

        await page.keyboard.down('p');
        assert.strictEqual((await frame()).two, START);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        assert.strictEqual((await frame()).two, 0, 'focus lost: nothing stays held');
        assert.deepStrictEqual(errors, []);
        console.log('  ✓ the second controller: menu row, keys, recording');
    } finally {
        await browser.close();
    }
}
await main();
