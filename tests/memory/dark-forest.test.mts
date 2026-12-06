// ROM and DOM checks for the Dark Forest tab (src/games/evermore/dark-forest): the vanilla maze
// read from room 0x22, the template sides re-derived from it, the Play ROM read back, the host
// messages, and the tab in headless Chromium. Skips without a ROM / Playwright.
// Run: node tests/memory/dark-forest.test.mts      DARK_FOREST_SHOT=<dir> saves screenshots.
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');
const { handlesForestMessage, handleForestMessage } = require('../../dist/games/evermore/dark-forest');
const M = require('../../dist/games/evermore/dark-forest/model/maze');
const R = require('../../dist/games/evermore/dark-forest/model/rom');
const D = require('../../dist/games/evermore/dark-forest/model/dynamic-rom');
const S = require('../../dist/games/evermore/dark-forest/model/shifting');
const ROM = require('../../dist/games').romPath('evermore');

let passed = 0, failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    try { await fn(); console.log(`  ✓ ${name}`); passed++; } catch (e) { console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`); failed++; }
}
const rom: Buffer | null = ROM && existsSync(ROM) ? readFileSync(ROM) : null;

async function romTests(buf: Buffer) {
    const bytes = new Uint8Array(buf);
    console.log('Dark Forest — ROM');
    const forest = R.readForest(bytes);
    const vanilla = { cells: forest.cells, exits: forest.exits };

    await test('room 0x22: 140 cells in two parts, four exits, every list found', () => {
        assert.strictEqual(forest.cells.size, 140);
        assert.strictEqual(forest.roomChange, 0x99bc6d);
        assert.deepStrictEqual(forest.exits.map((e: { label: string }) => e.label).sort(), ['boss', 'bridge', 'doubles', 'entrance']);
        assert.strictEqual(forest.canopy.length, 12);
        assert.strictEqual(forest.canopyOf.size, 140);
        assert.ok(forest.enemyRoll, 'sub 6 rolls the enemies');
        assert.strictEqual(forest.cells.get(45), 4, 'cell 45 is listed for templates 4 and 5: the first wins');
        // Sub 6's `arg[0] == 0` / `== 3` test the enemy roll, not cells 0 and 3: turning them off spawned enemies everywhere.
        assert.ok(forest.extras.every((x: { cell: number }) => forest.cells.has(x.cell)), 'every extra names a vanilla cell');
        assert.strictEqual(forest.extras.length, 27, 'sniff, signs and NPCs; the owl chain is read on its own');
        // The exits: read from the room-change script's tests and the load_map after each.
        assert.deepStrictEqual(forest.exitSites.map((x: { label: string; value: number }) => `${x.label}:${x.value}`), ['entrance:-6', 'doubles:119', 'bridge:169', 'boss:146']);
        assert.strictEqual(forest.arrivalSites.length, 5, 'enter script: temp[1] = -6 twice, 119, 169, 146');
        // The owl: 11 spots, on every one of vanilla's 47 route cells, each spot going with a canopy choice.
        const onRoute = new Set(M.routes(vanilla).flatMap((r: { cells: number[] }) => r.cells));
        assert.strictEqual(forest.owl.spots.length, 11);
        assert.deepStrictEqual([...forest.owl.spotOf.keys()].sort((a: number, b: number) => a - b), [...onRoute].sort((a, b) => a - b));
        assert.strictEqual(forest.owl.spotOfCanopy.size, 12);
    });

    await test('the vanilla maze has no problems; routes 29 and 16 steps; 4 loops', () => {
        assert.deepStrictEqual(M.problems(vanilla), []);
        const s = M.stats(vanilla);
        assert.deepStrictEqual(s.route, [29, 16]);
        assert.strictEqual(s.loops, 4);
    });

    await test('the template sides follow from the maze alone (every neighbour pair agrees, no conflict)', () => {
        // Union the (template, side) pairs that must be equal; every class may hold only one forced value.
        const parent = new Map<string, string>();
        const find = (k: string): string => { const p = parent.get(k) ?? k; if (p === k) return k; const r = find(p); parent.set(k, r); return r; };
        const forced = new Map<string, Set<boolean>>();
        const force = (k: string, v: boolean) => { forced.set(k, (forced.get(k) ?? new Set()).add(v)); };
        const opp: Record<string, string> = { N: 'S', S: 'N', E: 'W', W: 'E' };
        const exitAt = new Set(forest.exits.map((e: { cell: number; side: string }) => e.cell + e.side));
        for (const [c, t] of forest.cells as Map<number, number>) for (const d of M.SIDES) {
            const n = M.neighbour(c, d);
            if (exitAt.has(c + d)) force(t + d, true);
            else if (n === null || !forest.cells.has(n)) force(t + d, false);
            else parent.set(find(t + d), find(forest.cells.get(n) + opp[d]));
        }
        const byClass = new Map<string, Set<boolean>>();
        for (const [k, vs] of forced) for (const v of vs) byClass.set(find(k), (byClass.get(find(k)) ?? new Set()).add(v));
        for (const [k, vs] of byClass) assert.strictEqual(vs.size, 1, `class ${k} is forced both open and closed`);
        for (const t of M.TEMPLATES) for (const d of M.SIDES) {
            const v = byClass.get(find(t.id + d));
            if (v) assert.strictEqual([...v][0], t.sides.includes(d), `template ${t.id} side ${d}`);
        }
    });

    for (const difficulty of ['easy', 'medium', 'hard', 'insane']) {
        await test(`${difficulty}: the Play ROM reads back as the maze (cells, exits, owls), starts in room 0x21, keeps vanilla's bytes outside its patches`, () => {
            const maze = M.generate(vanilla, difficulty, 1234, R.extraCells(forest));
            assert.deepStrictEqual(M.problems(maze), []);
            const { rom: out, report } = R.buildForestRom(bytes, maze, { seed: 1234, enemies: false });
            assert.strictEqual(out.length, 0x400000);
            const back = R.readForest(out);
            assert.ok(back.patched);
            assert.deepStrictEqual([...back.cells].sort((a, b) => a[0] - b[0]), [...maze.cells].sort((a, b) => a[0] - b[0]));
            assert.strictEqual(report.start.room, 0x21);
            assert.strictEqual(report.enemies, false);
            const key = (x: { label: string; cell: number; side: string; to: number }[]) => x.map((e) => `${e.label}:${e.cell}${e.side}${e.to}`).sort().join();
            assert.strictEqual(key(back.exits), key(maze.exits));
            const onRoute = [...new Set(M.routes(maze).flatMap((r: { cells: number[] }) => r.cells))].sort((a, b) => (a as number) - (b as number));
            assert.deepStrictEqual(R.owlCells(back), onRoute);
            assert.deepStrictEqual(report.owls, onRoute);
            // Outside the extension, only the redirects, the extras' constants, the enemy roll, the intro and the header differ.
            let differ = 0;
            for (let i = 0; i < 0x300000; i++) if (out[i] !== bytes[i]) differ++;
            assert.ok(differ < 120, `${differ} vanilla bytes changed`);
            assert.ok(report.extrasKept.length + report.extrasOff.length > 0);
        });
    }

    await test('the vanilla maze builds too (nothing changed, every extra kept, the exits and owls as they were)', () => {
        const { rom: out, report } = R.buildForestRom(bytes, vanilla, {});
        assert.strictEqual(report.changed, 0);
        assert.strictEqual(report.extrasOff.length, 0);
        assert.deepStrictEqual(report.exits.map((e: { to: number }) => e.to).sort(), [-6, 119, 146, 169].sort());
        const back = R.readForest(out);
        for (const [c, k] of forest.owl.spotOf) assert.deepStrictEqual(back.owl.spots[back.owl.spotOf.get(c)].bytes, forest.owl.spots[k].bytes, `owl spot of cell ${c}`);
    });

    await test('owls off: the owl chain only hides the owl', () => {
        const maze = M.generate(vanilla, 'medium', 9, R.extraCells(forest));
        const { rom: out, report } = R.buildForestRom(bytes, maze, { owls: false });
        assert.deepStrictEqual(report.owls, []);
        assert.deepStrictEqual(R.owlCells(R.readForest(out)), []);
    });

    await test('host: forestInit answers the templates and the vanilla maze; forestGenerate a maze', () => {
        const posted: Array<Record<string, unknown>> = [];
        const deps = { post: (m: Record<string, unknown>) => posted.push(m), loadRom: () => buf, play: () => '', compiler: () => null };
        assert.ok(handlesForestMessage('forestInit') && !handlesForestMessage('worldInit'));
        handleForestMessage({ command: 'forestInit' }, deps);
        const index = posted.pop() as { templates: { uri: string; width: number }[]; vanilla: { cells: unknown[]; ascii: string } };
        assert.strictEqual(index.templates.length, 14);
        assert.ok(index.templates.every((t) => t.uri.startsWith('data:image/png') && t.width > 50));
        assert.strictEqual(index.vanilla.cells.length, 140);
        handleForestMessage({ command: 'forestGenerate', difficulty: 'hard', seed: 5 }, deps);
        const g = posted.pop() as { maze: { stats: { loops: number } } };
        assert.strictEqual(g.maze.stats.loops, 0);
        // Made in the game: the page shows one forest the game could make (both parts, the model's).
        handleForestMessage({ command: 'forestGenerate', difficulty: 'medium', seed: 5, mode: 'game' }, deps);
        const d = posted.pop() as { mode: string; maze: { cells: unknown[]; label: string; stats: { reachable: boolean } } };
        assert.strictEqual(d.mode, 'game');
        assert.strictEqual(d.maze.cells.length, 7 * 10 + 6 * 4);
        assert.ok(d.maze.stats.reachable && /^Binary Tree · Medium/.test(d.maze.label), d.maze.label);
        handleForestMessage({ command: 'forestGenerate', difficulty: 'medium', seed: 5, mode: 'game', twisty: true, shifting: true, algo: 'growing' }, deps);
        const g2 = posted.pop() as { algo: string; maze: { label: string } };
        assert.ok(g2.algo === 'growing' && /^Growing Tree \+ Origin Shift · Medium/.test(g2.maze.label), g2.maze.label);
        // Wandering: the same, grown in blocks along a coarse route.
        handleForestMessage({ command: 'forestGenerate', difficulty: 'hard', seed: 5, mode: 'wander' }, deps);
        const w = posted.pop() as { mode: string; maze: { cells: unknown[]; label: string; stats: { reachable: boolean; route: number[] } } };
        assert.strictEqual(w.mode, 'wander');
        assert.strictEqual(w.maze.cells.length, 9 * 12 + 8 * 5);
        assert.ok(w.maze.stats.reachable && /Wandering · Hard/.test(w.maze.label), w.maze.label);
    });

    await test('in the game: hook sites found from the room, extras and signs, the header for the Everscript', () => {
        const sites = D.forestSites(bytes);
        assert.deepStrictEqual([sites.ENTER, sites.ROOM_CHANGE, sites.CHAIN, sites.SUBS, sites.CANOPY, sites.OWL, sites.ENEMIES],
            [0x99c37c, 0x99bc6d, 0x99bcd3, 0x99c193, 0x99aabb, 0x99b84b, 0x99ba5e]);
        assert.deepStrictEqual([sites.STEP_1, sites.STEP_2, sites.STEP_3, sites.STEP_4], [0x99aa6b, 0x99aa84, 0x99aa9d, 0x99aab6]);
        assert.deepStrictEqual(sites.join, [0x19, 0x0d, 0x00, 0xad], 'temp[13] = last_entity(), replayed by the hook');
        const inp = D.dynamicInputs(bytes);
        assert.deepStrictEqual(inp.vexit, [-6, 119, 169, 146]);
        assert.strictEqual(inp.extras.length, S.MAX_HOSTS, 'sniff spots, the vendor and the Oglin');
        assert.deepStrictEqual(inp.signs, [15, 20, 42, 46, 64, 66, 106, 124, 153, 176]);
        const head = D.forestEvsHeader(bytes, S.dynamicConfig('medium'));
        assert.match(head, /STATE = \(Byte\) <0x2843>/);
        assert.match(head, /PHASE = \(Byte\) <0x2890>/);
        assert.match(head, /TREE = 0x286d/);
        assert.match(head, /ENTER = 0x99c37c/);
        assert.match(head, /fun canopy_apply\(k\)/);
        assert.ok(!/undefined|NaN/.test(head));
    });

    await test('in the game: an IPS on top of the data patches; the hooks are checked', () => {
        // A stand-in for the compiler's IPS: a `call` into the 4th MB at every hook.
        const sites = D.forestSites(bytes);
        const rec = (at: number, b: number[]) => [(at >> 16) & 0xff, (at >> 8) & 0xff, at & 0xff, 0, b.length, ...b];
        const fileOf = (bus: number) => ((bus >> 16) & 0x3f) << 16 | (bus & 0xffff);
        const call = [0x29, 0x00, 0x00, 0x15];
        const recs = ['ENTER', 'STEP_1', 'STEP_2', 'STEP_3', 'STEP_4', 'CHAIN', 'CANOPY', 'OWL'].flatMap((k) => rec(fileOf(sites[k]), call));
        const ips = new Uint8Array([...Buffer.from('PATCH'), ...recs, ...Buffer.from('EOF')]);
        assert.strictEqual(D.parseIps(ips).length, 8);
        const { rom: out, report } = D.buildDynamicForestRom(bytes, ips, S.dynamicConfig('easy'), { enemies: false });
        assert.strictEqual(out.length, 0x400000);
        assert.strictEqual(report.hosted.length, 17);
        assert.throws(() => D.buildDynamicForestRom(bytes, new Uint8Array([...Buffer.from('PATCH'), ...Buffer.from('EOF')]), S.dynamicConfig('easy')), /is not hooked/);
    });
}

async function dom(buf: Buffer | null) {
    let chromium: typeof import('playwright').chromium;
    try { ({ chromium } = require('playwright')); } catch { console.log('\nDark Forest DOM: playwright not installed — skipped'); return; }
    if (!buf) { console.log('\nDark Forest DOM: no ROM — skipped'); return; }
    let browser: import('playwright').Browser;
    try { browser = await chromium.launch(); } catch { console.log('\nDark Forest DOM: no browser — skipped'); return; }
    console.log('\nDark Forest — DOM');
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const stub = '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';
    const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
    await page.setContent(html.replace('<head>', '<head>' + stub));
    const played: Uint8Array[] = [];
    const out: object[] = [];
    const deps = { post: (m: object) => out.push(m), loadRom: () => buf, play: (r: Uint8Array) => { played.push(r); return '/tmp/x.sfc'; }, compiler: () => null };
    const pump = async () => {
        for (let round = 0; round < 20; round++) {
            const asked = await page.evaluate(() => (window as unknown as { __posted: Array<{ command: string }> }).__posted.splice(0));
            if (!asked.length && !out.length) break;
            for (const m of asked) if (handlesForestMessage(m.command)) handleForestMessage(m, deps);
            for (const m of out.splice(0)) await page.evaluate((x) => window.postMessage(x, '*'), m);
            await page.waitForTimeout(60);
        }
    };
    const shot = async (name: string) => { if (process.env.DARK_FOREST_SHOT) await page.screenshot({ path: join(process.env.DARK_FOREST_SHOT, name) }); };

    await test('the tab draws the vanilla maze: 140 cell pictures, two routes, four exits', async () => {
        await page.click('.tab[data-tab="forest"]');
        await pump();
        assert.strictEqual(await page.locator('.dfo-grid [data-dfo-cell]').count(), 140);
        assert.strictEqual(await page.locator('.dfo-grid image').count(), 140);
        assert.strictEqual(await page.locator('.dfo-route').count(), 2);
        assert.strictEqual(await page.locator('.dfo-exit-label').count(), 4);
        assert.strictEqual(await page.locator('.dfo-tpl').count(), 14);
        const box = await page.locator('.dfo-grid').boundingBox();
        assert.ok(box && box.width > 400 && box.height > 300, 'the grid has a size');
        await page.hover('[data-dfo-cell="4"]');
        assert.ok((await page.locator('#dfo-hover').innerText()).includes('Cell 4'));
        await shot('forest-vanilla.png');
    });

    await test('Vanilla: no difficulty to pick; Growing Tree (ROM) Hard makes a maze with no loops; ASCII shows box-drawing characters', async () => {
        assert.ok(await page.locator('[data-dfo-level="hard"]').isDisabled(), 'Vanilla has no difficulty');
        await page.fill('#dfo-seed', '77');
        await page.click('[data-dfo-algo="baked"]');
        await pump();
        await page.click('[data-dfo-level="hard"]');
        await pump();
        assert.strictEqual(await page.locator('[data-dfo-level="hard"].scr-on').count(), 1);
        assert.strictEqual(await page.locator('[data-dfo-algo="baked"].scr-on').count(), 1);
        assert.ok((await page.locator('#dfo-side').innerText()).includes('seed 77'));
        // A new footprint each seed: hard grows it to 100-115 % of vanilla's 140 cells.
        const n = await page.locator('.dfo-grid [data-dfo-cell]').count();
        assert.ok(n >= 140 && n <= 190, `${n} cells`);
        assert.ok(await page.locator('.dfo-grid .dfo-owl').count() > 20, 'owls on the route');
        await shot('forest-hard.png');
        await page.click('[data-dfo-view="ascii"]');
        const text = await page.locator('.dfo-ascii').innerText();
        assert.ok(/[╔╗╚╝═║]/.test(text) && text.includes('entrance'), text);
        await shot('forest-hard-ascii.png');
        await page.click('[data-dfo-view="tiles"]');
    });

    await test('Insane: larger than Hard; Loops regenerates with loops; Owls off hides the owls', async () => {
        await page.fill('#dfo-seed', '77');
        await page.click('[data-dfo-level="insane"]');
        await pump();
        const n = await page.locator('.dfo-grid [data-dfo-cell]').count();
        assert.ok(n >= 170, `${n} cells`);
        await shot('forest-insane.png');
        await page.check('#dfo-loops');
        await pump();
        const loops = Number((await page.locator('#dfo-side').innerText()).match(/Loops\s+(\d+)/)?.[1]);
        assert.ok(loops > 0, `loops ${loops}`);
        await page.uncheck('#dfo-owls');
        assert.strictEqual(await page.locator('.dfo-grid .dfo-owl').count(), 0);
        await page.check('#dfo-owls');
        await page.uncheck('#dfo-loops');
        await pump();
    });

    await test('Play builds a 4 MB ROM through the injected opener and says so', async () => {
        await page.click('#dfo-play');
        await pump();
        assert.strictEqual(played.length, 1);
        assert.strictEqual(played[0].length, 0x400000);
        assert.ok((await page.locator('#dfo-side').innerText()).includes('starts in room 0x21'));
    });

    await test('Binary Tree: a forest the game could make (both parts, 94 cells); Growing Tree; Origin Shift; Play asks for the compiler', async () => {
        await page.fill('#dfo-seed', '5');
        await page.click('[data-dfo-level="medium"]');
        await pump();
        await page.click('[data-dfo-algo="binary"]');
        await pump();
        assert.strictEqual(await page.locator('[data-dfo-algo="binary"].scr-on').count(), 1);
        assert.strictEqual(await page.locator('[data-dfo-level="medium"].scr-on').count(), 1, 'the difficulty stays');
        assert.strictEqual(await page.locator('.dfo-grid [data-dfo-cell]').count(), 7 * 10 + 6 * 4);
        assert.strictEqual(await page.locator('.dfo-exit-label').count(), 4);
        const side = await page.locator('#dfo-side').innerText();
        assert.ok(side.includes('Binary Tree · Medium') && side.includes('One forest the game could make'), side);
        assert.ok(side.includes('one fast pass'), side);
        await shot('forest-binary.png');
        // Growing Tree: the twisty growth, an algorithm of its own.
        await page.click('[data-dfo-algo="growing"]');
        await pump();
        assert.ok((await page.locator('#dfo-side').innerText()).includes('Growing Tree · Medium'));
        assert.ok((await page.locator('#dfo-side').innerText()).includes('the way first'));
        await shot('forest-growing.png');
        // Origin Shift: a setting of the algorithms the game runs.
        assert.ok(await page.locator('#dfo-shift-label').isVisible());
        await page.click('#dfo-shift');
        await pump();
        const shifted = await page.locator('#dfo-side').innerText();
        assert.ok(shifted.includes('Growing Tree + Origin Shift · Medium') && shifted.includes('shifts it, never the cell'), shifted);
        await page.click('#dfo-play');
        await pump();
        // The test's host has no compiler: the page says what is missing.
        assert.ok((await page.locator('#dfo-side').innerText()).includes('everscript.repoPath'));
        assert.strictEqual(played.length, 1, 'nothing built');
        await shot('forest-origin-shift.png');
        await page.click('#dfo-shift');
        await pump();
    });

    await test('Wandering: blocks and a coarse route, Hard (148 cells); Origin Shift inside the blocks; Vanilla again', async () => {
        await page.click('[data-dfo-algo="wandering"]');
        await pump();
        assert.ok(await page.locator('#dfo-shift-label').isVisible(), 'Origin Shift for Wandering');
        await page.click('[data-dfo-level="hard"]');
        await pump();
        assert.strictEqual(await page.locator('.dfo-grid [data-dfo-cell]').count(), 9 * 12 + 8 * 5);
        let side = await page.locator('#dfo-side').innerText();
        assert.ok(side.includes('Wandering · Hard') && side.includes('random tree') && !side.includes('inside the blocks'), side);
        assert.ok(Number(side.match(/Route 1\s+(\d+) steps/)?.[1]) >= 25, side);
        await shot('forest-wandering.png');
        await page.click('#dfo-shift');
        await pump();
        side = await page.locator('#dfo-side').innerText();
        assert.ok(side.includes('Wandering + Origin Shift · Hard') && side.includes('inside the blocks'), side);
        await page.click('#dfo-shift');
        await pump();
        await page.click('[data-dfo-algo="vanilla"]');
        await pump();
        assert.strictEqual(await page.locator('.dfo-grid [data-dfo-cell]').count(), 140);
        assert.ok(!(await page.locator('#dfo-shift-label').isVisible()), 'no Origin Shift for Vanilla');
    });

    assert.deepStrictEqual(errors, [], 'no page errors');
    await browser.close();
}

if (rom) await romTests(rom); else console.log('Dark Forest — ROM: skipped (no ROM)');
await dom(rom);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
