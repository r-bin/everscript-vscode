// Unit, host, ROM, and Playwright DOM checks for the World Map & Door Graph tab (src/games/evermore/world-tab).
// Run: node tests/memory/world-tab.test.mts
// WORLD_TAB_SHOT=<dir> saves a screenshot of the rendered World tab.
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { WorldGraph } from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');
const { buildWorldTabHtml, handlesWorldMessage, handleWorldMessage } = require('../../dist/games/evermore/world-tab');
const ROM = require('../../dist/games').romPath('evermore');

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    try {
        await fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (e) {
        console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`);
        failed++;
    }
}

const deps = (rom: Buffer | null, posted: object[]) => ({
    post: (m: object) => posted.push(m),
    loadRom: () => rom,
    saveJson: () => true,
});

function syntheticGraph(): WorldGraph {
    return {
        rooms: [
            { mapId: 0x33, hex: '0x33', name: 'Prehistoria › Strong Heart › outside', shortName: 'outside', act: 'Prehistoria', area: 'Strong Heart', role: 'normal', hasEnter: true, originX: 0, originY: 0, selectorsRead: [], invariants: null, checksInAnimation: true, checksChangeMusic: true, outEdgeIds: [0], inEdgeIds: [1], entranceIds: [0], coupledCount: 1 },
            { mapId: 0x34, hex: '0x34', name: 'Prehistoria › Strong Heart › inside', shortName: 'inside', act: 'Prehistoria', area: 'Strong Heart', role: 'normal', hasEnter: true, originX: 0, originY: 0, selectorsRead: [], invariants: null, checksInAnimation: true, checksChangeMusic: true, outEdgeIds: [1], inEdgeIds: [0], entranceIds: [1], coupledCount: 1 },
            { mapId: 0x31, hex: '0x31', name: 'Podunk › Podunk › town 1965', shortName: 'town 1965', act: 'Podunk', area: 'Podunk', role: 'cutscene_only', hasEnter: true, originX: 0, originY: 0, selectorsRead: [], invariants: null, checksInAnimation: false, checksChangeMusic: false, outEdgeIds: [2], inEdgeIds: [], entranceIds: [], coupledCount: 0 },
        ],
        edges: [
            { id: 0, sourceMap: 0x33, targetMap: 0x34, kind: 'static_door', sourceKind: 'step-on', triggerIndices: [0], scriptEntry: 0x940000, changeMapAt: 0x940010, tileX: 18, tileY: 35, enterDirection: 1, selectors: [], guards: [], splitClean: true, unknownPreOps: [], bidirectional: true, pairedEdgeId: 1, pairMethod: 'geometry', shufflePool: 'coupled_door', reason: 'exit_door' },
            { id: 1, sourceMap: 0x34, targetMap: 0x33, kind: 'static_door', sourceKind: 'step-on', triggerIndices: [0], scriptEntry: 0x940100, changeMapAt: 0x940110, tileX: 19, tileY: 21, enterDirection: 3, selectors: [], guards: [], splitClean: true, unknownPreOps: [], bidirectional: true, pairedEdgeId: 0, pairMethod: 'geometry', shufflePool: 'coupled_door', reason: 'exit_door' },
            { id: 2, sourceMap: 0x31, targetMap: 0x33, kind: 'cutscene_chain', sourceKind: 'enter', triggerIndices: [], scriptEntry: 0x920000, changeMapAt: 0x920020, tileX: 4, tileY: 4, enterDirection: null, selectors: [], guards: [], splitClean: false, unknownPreOps: ['fade_in'], bidirectional: false, pairedEdgeId: null, pairMethod: null, shufflePool: 'cutscene_excluded', reason: 'enter_redirect' },
        ],
        entrances: [
            { id: 0, mapId: 0x34, tileX: 18, tileY: 35, enterDirection: 1, selectors: [], coordCollision: false, incomingEdgeIds: [0] },
            { id: 1, mapId: 0x33, tileX: 19, tileY: 21, enterDirection: 3, selectors: [], coordCollision: false, incomingEdgeIds: [1] },
        ],
        doorPairs: [{ id: 0, edgeA: 0, edgeB: 1, mapA: 0x33, mapB: 0x34, method: 'geometry', clean: true }],
        cutsceneChains: [{ id: 0, label: '0x31 town 1965 → 0x33 outside', rooms: [0x31, 0x33], edgeIds: [2], kinds: ['cutscene_chain'] }],
        stats: {
            totalRooms: 3, totalEdges: 3, totalEntrances: 2, coupledPairs: 1, cutsceneChains: 1, cleanEdges: 2, dirtyEdges: 1,
            byKind: { static_door: 2, conditional_door: 0, interactive_door: 0, selector_portal: 0, cutscene_door: 0, cutscene_chain: 1, windwalker_flight: 0, one_way_drop: 0, boss_death_exit: 0, escape_hook: 0, character_switch: 0, self_loop: 0 },
            byAct: { Podunk: 1, Prehistoria: 2, Antiqua: 0, Gothica: 0, Omnitopia: 0, Other: 0 },
            byShufflePool: { coupled_door: 2, selector_hub: 0, shared_interior: 0, one_way: 0, windwalker: 0, cutscene_excluded: 1, special_hook: 0, self_loop: 0 },
        },
    };
}

async function unit() {
    console.log('\nWorld tab — unit');
    await test('scaffold and radar page carry World tab and its bundle', () => {
        assert.ok(buildWorldTabHtml().includes('id="wld-svg"'));
        const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
        assert.ok(html.includes('data-tab="world"'));
        assert.ok(html.includes('WorldTab.setupWorldTab('));
        assert.ok(!html.includes('__WORLD_JS__'));
    });

    await test('handlesWorldMessage claims only worldInit and worldExport', () => {
        assert.ok(handlesWorldMessage('worldInit'));
        assert.ok(handlesWorldMessage('worldExport'));
        assert.ok(!handlesWorldMessage('routesInit'));
        assert.ok(!handlesWorldMessage('constructor'));
    });

    await test('host handles missing ROM gracefully', () => {
        const posted: Array<{ command: string; rom?: boolean }> = [];
        handleWorldMessage({ command: 'worldInit' }, deps(null, posted));
        assert.strictEqual(posted[0].command, 'worldGraph');
        assert.strictEqual(posted[0].rom, false);
    });
}

async function dom(rom: Buffer | null) {
    let chromium: typeof import('playwright').chromium;
    try { ({ chromium } = require('playwright')); } catch { console.log('\nWorld tab DOM: playwright not installed — skipped'); return; }
    let browser: import('playwright').Browser;
    try { browser = await chromium.launch(); } catch { console.log('\nWorld tab DOM: no browser — skipped'); return; }
    console.log('\nWorld tab — DOM');
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    const stub = '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';
    const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
    await page.setContent(html.replace('<head>', '<head>' + stub));

    const out: object[] = [];
    const pump = async () => {
        const asked = await page.evaluate(() => (window as unknown as { __posted: Array<{ command: string }> }).__posted.splice(0));
        for (const m of asked) {
            if (handlesWorldMessage(m.command)) {
                if (rom) handleWorldMessage(m, deps(rom, out));
                else out.push({ command: 'worldGraph', graph: syntheticGraph(), rom: true });
            }
        }
        for (const m of out.splice(0)) await page.evaluate((x) => window.postMessage(x, '*'), m);
        await page.waitForTimeout(80);
    };

    await test('renders default bundled Doors view with category & detail filters', async () => {
        await page.click('.tab[data-tab="world"]');
        await pump();
        const expectedRooms = rom ? 127 : 3;
        assert.strictEqual(await page.locator('#wld-viewport .wld-node').count(), expectedRooms);
        assert.strictEqual(await page.locator('#wld-filters [data-wld-cat]').count(), 4);
        assert.strictEqual(await page.locator('#wld-filters .wld-kchip').count(), 12);
        assert.strictEqual(await page.locator('#wld-filters .wld-kdetails[hidden]').count(), 1);
        assert.strictEqual(await page.locator('[data-wld-preset="doors"].scr-on').count(), 1);
        const box = await page.locator('#wld-viewport .wld-node').first().boundingBox();
        assert.ok(box && box.width > 10 && box.height > 10, 'node must render with non-zero size');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-overview.png') });
        }
    });

    await test('toggling Doors, Cutscenes, Bundle parallel, and Kinds details works cleanly', async () => {
        const doorsBundled = await page.locator('#wld-viewport .wld-edge').count();
        await page.click('[data-wld-cat="cutscenes"]');
        const bothBundled = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(bothBundled > doorsBundled, 'enabling Cutscenes should add edges on top of Doors');
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-doors-cutscenes.png') });
        }

        await page.click('[data-wld-bundle]');
        const bothUnbundled = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(rom ? bothUnbundled > bothBundled : bothUnbundled >= bothBundled, 'unbundling should expand parallel links');

        await page.click('[data-wld-cat="doors"]');
        const cutscenesOnly = await page.locator('#wld-viewport .wld-edge').count();
        assert.ok(cutscenesOnly < bothUnbundled, 'toggling Doors off should leave only Cutscenes');

        await page.click('[data-wld-details]');
        assert.strictEqual(await page.locator('#wld-filters .wld-kdetails[hidden]').count(), 0);
        await page.click('[data-wld-details]');
        await page.click('[data-wld-bundle]');
        await page.click('[data-wld-preset="doors"]');
        assert.strictEqual(await page.locator('#wld-viewport .wld-edge').count(), doorsBundled);
    });

    await test('selecting a room populates inspector, supports Clear Focus and Open in Maps', async () => {
        await page.click('#wld-rail [data-wld-room="51"]');
        const sideText = await page.textContent('#wld-side');
        assert.ok(sideText && sideText.includes('0x33'));
        assert.ok(sideText.includes('Outgoing Exits'));
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-room-selected.png') });
        }
        await page.click('#wld-side [data-wld-edge]');
        const edgeText = await page.textContent('#wld-side');
        assert.ok(edgeText && edgeText.includes('Edge #'));
        await page.click('#wld-side [data-wld-clear]');
        assert.strictEqual(await page.locator('#wld-viewport .wld-edges-hi .wld-edge').count(), 0);
        await page.click('#wld-rail [data-wld-room="51"]');
        await page.click('#wld-side [data-wld-open-maps]');
        assert.strictEqual(await page.locator('.tab[data-tab="rooms"].tab-active').count(), 1);
        await page.click('.tab[data-tab="world"]');
    });

    await test('selecting a cutscene chain highlights foreground step edges even when Cutscenes filter is off', async () => {
        await page.click('[data-wld-preset="doors"]');
        await page.click('#wld-rail [data-wld-chain="0"]');
        const sideText = await page.textContent('#wld-side');
        assert.ok(sideText && sideText.includes('Cutscene Chain #0'));
        assert.ok(await page.locator('#wld-viewport .wld-edges-hi .wld-edge').count() >= 1);
        assert.ok(await page.locator('#wld-viewport .wld-step-badge').count() >= 1);
        if (process.env.WORLD_TAB_SHOT) {
            await page.screenshot({ path: join(process.env.WORLD_TAB_SHOT, 'world-chain-selected.png') });
        }
    });

    await test('no page errors', () => assert.deepStrictEqual(errors, []));
    await browser.close();
}

(async () => {
    await unit();
    const rom = ROM && existsSync(ROM) ? readFileSync(ROM) : null;
    await dom(rom);
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
})();
