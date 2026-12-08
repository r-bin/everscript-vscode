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
        // The canopy, exits and triggers: all read dynamically from room 0x22.
        const triggers = R.readStepTriggers(bytes);
        assert.strictEqual(triggers.length, 17, 'room 0x22 has 17 step-on triggers');
        assert.deepStrictEqual(new Set(triggers.map((t: { area: number }) => t.area)), new Set([1, 2, 3, 4, 5]));
        assert.deepStrictEqual(new Set(triggers.map((t: { side: string }) => t.side)), new Set(['N', 'E', 'S', 'W']));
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
            const { rom: out, report } = R.buildForestRom(bytes, maze, { seed: 1234, enemies: false, invincible: true, owls: 'all' });
            assert.strictEqual(out.length, 0x400000);
            const back = R.readForest(out);
            assert.ok(back.patched);
            assert.deepStrictEqual([...back.cells].sort((a, b) => a[0] - b[0]), [...maze.cells].sort((a, b) => a[0] - b[0]));
            assert.strictEqual(report.start.room, 0x21);
            assert.strictEqual(report.enemies, false);
            assert.strictEqual(report.invincible, true);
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

    await test('owl modes in buildForestRom: junctions and auto filter owls deterministically', () => {
        const maze = M.generate(vanilla, 'hard', 21, R.extraCells(forest));
        const { rom: jRom, report: jRep } = R.buildForestRom(bytes, maze, { seed: 21, owls: 'junctions', difficulty: 'hard' });
        assert.deepStrictEqual(R.owlCells(R.readForest(jRom)), jRep.owls);
        for (const c of jRep.owls) assert.ok([6, 10, 11, 12].includes(maze.cells.get(c)), `cell ${c} is a junction`);
        const { report: aRep } = R.buildForestRom(bytes, maze, { seed: 21, owls: 'auto', difficulty: 'hard' });
        assert.ok(aRep.owls.length > 0 && aRep.owls.length < M.routes(maze).flatMap((r: { cells: number[] }) => r.cells).length);
    });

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

    await test('host: forestInit answers the 64x64 templates and vanilla; forestGenerate handles baked-same, shiftMode, owlMode; forestVariations renders room variations', () => {
        const posted: Array<Record<string, unknown>> = [];
        const deps = { post: (m: Record<string, unknown>) => posted.push(m), loadRom: () => buf, deliver: () => '', compiler: () => null };
        assert.ok(handlesForestMessage('forestInit') && handlesForestMessage('forestVariations') && !handlesForestMessage('worldInit'));
        handleForestMessage({ command: 'forestInit' }, deps);
        const index = posted.pop() as { templates: { uri: string; roomUri: string; width: number; height: number; badges: string[] }[]; vanilla: { cells: unknown[]; ascii: string; metrics: { cover: number } } };
        assert.strictEqual(index.templates.length, 14);
        assert.ok(index.templates.every((t) => t.uri.startsWith('data:image/png') && t.roomUri.startsWith('data:image/png') && t.width === 64 && t.height === 64));
        assert.strictEqual(index.vanilla.cells.length, 140);
        assert.ok(index.vanilla.metrics.cover > 0);

        handleForestMessage({ command: 'forestVariations' }, deps);
        const vars = posted.pop() as { variations: Record<number, { kind: string }[]> };
        assert.ok(vars.variations[1].some((v) => v.kind === 'sign') && vars.variations[9].some((v) => v.kind === 'npc'));

        handleForestMessage({ command: 'forestGenerate', difficulty: 'hard', seed: 5, algo: 'baked-same', footprint: 'same' }, deps);
        const same = posted.pop() as { maze: { cells: unknown[]; stats: { loops: number } } };
        assert.strictEqual(same.maze.cells.length, 140);
        assert.strictEqual(same.maze.stats.loops, 0);

        handleForestMessage({ command: 'forestGenerate', difficulty: 'medium', seed: 5, mode: 'game', owlMode: 'auto' }, deps);
        const d = posted.pop() as { mode: string; maze: { cells: unknown[]; label: string; stats: { reachable: boolean } } };
        assert.strictEqual(d.mode, 'game');
        assert.strictEqual(d.maze.cells.length, 7 * 10 + 6 * 4);
        assert.ok(d.maze.stats.reachable && /^Binary Tree · Medium/.test(d.maze.label), d.maze.label);

        handleForestMessage({ command: 'forestGenerate', difficulty: 'medium', seed: 5, mode: 'game', twisty: true, shiftMode: 'timer', algo: 'growing' }, deps);
        const g2 = posted.pop() as { algo: string; maze: { label: string } };
        assert.ok(g2.algo === 'growing' && /Jamis Buck's Growing Tree \+ Origin Shift \(timed\) · Medium/.test(g2.maze.label), g2.maze.label);

        handleForestMessage({ command: 'forestGenerate', difficulty: 'hard', seed: 5, mode: 'wander', algo: 'wandering' }, deps);
        const w = posted.pop() as { mode: string; maze: { cells: unknown[]; label: string; stats: { reachable: boolean; route: number[] } } };
        assert.strictEqual(w.mode, 'wander');
        assert.strictEqual(w.maze.cells.length, 9 * 12 + 8 * 5);
        assert.ok(w.maze.stats.reachable && /Wandering \(Block Hunt-and-Kill\) · Hard/.test(w.maze.label), w.maze.label);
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
        const head = D.forestEvsHeader(bytes, S.dynamicConfig('medium', { shiftMode: 'timer', owlMode: 'auto', invincible: true }));
        assert.match(head, /STATE = \(Byte\) <0x2843>/);
        assert.match(head, /PHASE = \(Byte\) <0x2890>/);
        assert.match(head, /TREE = 0x286d/);
        assert.match(head, /ENTER = 0x99c37c/);
        assert.match(head, /SHIFT = 0d3/);
        assert.match(head, /OWLS = 0d3/);
        assert.match(head, /INVINCIBLE = 0d1/);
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
    let browser: import('playwright').Browser;
    try { browser = await chromium.launch(); } catch { console.log('\nDark Forest DOM: no browser — skipped'); return; }
    console.log('\nDark Forest — DOM');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const themeCss = `<style>
      body.vscode-dark {
        --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
        --vscode-editor-background: #1e1e1e; --vscode-editor-foreground: #cccccc;
        --vscode-sideBar-background: #252526; --vscode-editorWidget-background: #252526;
        --vscode-panel-border: #3c3c3c; --vscode-widget-border: #454545;
        --vscode-descriptionForeground: #9d9d9d; --vscode-disabledForeground: #6b6b6b;
        --vscode-focusBorder: #007fd4; --vscode-list-hoverBackground: #2a2d2e;
        --vscode-list-activeSelectionBackground: #04395e; --vscode-list-activeSelectionForeground: #ffffff;
        --vscode-button-background: #0e639c; --vscode-button-foreground: #ffffff;
        --vscode-button-secondaryBackground: #3a3d41; --vscode-button-secondaryForeground: #ffffff;
        --vscode-input-background: #3c3c3c; --vscode-input-border: #3c3c3c;
        --vscode-textLink-foreground: #3794ff; --vscode-testing-iconPassed: #73c991;
        --vscode-editorWarning-foreground: #cca700; --vscode-errorForeground: #f48771;
      }
      body.vscode-light {
        --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
        --vscode-editor-background: #ffffff; --vscode-editor-foreground: #3b3b3b;
        --vscode-sideBar-background: #f3f3f3; --vscode-editorWidget-background: #f3f3f3;
        --vscode-panel-border: #e5e5e5; --vscode-widget-border: #d4d4d4;
        --vscode-descriptionForeground: #717171; --vscode-disabledForeground: #a6a6a6;
        --vscode-focusBorder: #005fb8; --vscode-list-hoverBackground: #e8e8e8;
        --vscode-list-activeSelectionBackground: #0060c0; --vscode-list-activeSelectionForeground: #ffffff;
        --vscode-button-background: #005fb8; --vscode-button-foreground: #ffffff;
        --vscode-button-secondaryBackground: #e5e5e5; --vscode-button-secondaryForeground: #3b3b3b;
        --vscode-input-background: #ffffff; --vscode-input-border: #cecece;
        --vscode-textLink-foreground: #006ab1; --vscode-testing-iconPassed: #388a34;
        --vscode-editorWarning-foreground: #bf8803; --vscode-errorForeground: #e51400;
      }
    </style>`;
    const stub = themeCss + '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';
    const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
    await page.setContent(html.replace('<head>', '<head>' + stub).replace('<body class="hrest">', '<body class="hrest vscode-dark">'));
    const played: Uint8Array[] = [];
    const out: object[] = [];
    const realDeps = { post: (m: object) => out.push(m), loadRom: () => buf, deliver: (r: Uint8Array) => { played.push(r); return '/tmp/x.sfc'; }, compiler: () => null };

    // Synthetic 1x1 transparent PNG (generated dynamically, no embedded data-URI literal) and maze builder for environments without a ROM.
    const { encodePngDataUri } = require('../../dist/games/evermore/maps');
    const TINY_PNG: string = encodePngDataUri({ width: 1, height: 1, data: new Uint8Array(4) });
    const synthMaze = (label: string, seed: number | null, loopsOn: boolean, owlsCount: number) => {
        const footCells = [1, 2, 3, 10, 11, 12, 13, 21, 22, 23, 151, 152, 153, 160, 161, 162];
        const exits = [
            { cell: 1, side: 'N', to: -9, label: 'entrance' },
            { cell: 23, side: 'E', to: 24, label: 'doubles' },
            { cell: 160, side: 'W', to: 159, label: 'bridge' },
            { cell: 152, side: 'N', to: 142, label: 'boss' },
        ];
        const maze = M.generate({ cells: new Map(footCells.map((c) => [c, 1])), exits }, 'medium', seed ?? 1, [], { loops: loopsOn, footprint: 'same' });
        const routes = M.routes(maze).map((r: { cells: number[] }) => r.cells);
        const allRoute = [...new Set(routes.flat())];
        const owls = allRoute.slice(0, owlsCount);
        return {
            label, seed, cells: [...maze.cells], exits: maze.exits, routes,
            altRoutes: loopsOn ? [[1, 0, 10, 20, 21, 22, 23]] : [],
            metrics: M.mazeMetrics(maze),
            changed: seed === null ? [] : [0, 1],
            owls,
            owlMode: 'all',
            totalRouteCells: allRoute.length,
            extrasKept: [12],
            extrasLost: seed === null ? [] : [15],
            stats: M.stats(maze),
        };
    };

    const mockRespond = (msg: { command: string; [k: string]: unknown }) => {
        if (msg.command === 'forestInit') {
            if (!buf) {
                out.push({ command: 'forestIndex', error: 'No Secret of Evermore ROM is loaded.', noRom: true });
                return;
            }
            handleForestMessage(msg, realDeps);
        } else if (handlesForestMessage(msg.command)) {
            if (buf) handleForestMessage(msg, realDeps);
            else if (msg.command === 'forestGenerate') {
                out.push({ command: 'forestMaze', difficulty: msg.difficulty, algo: msg.algo, maze: synthMaze(`${msg.algo} · ${msg.difficulty}`, Number(msg.seed) || 1, Boolean(msg.loops), msg.owlMode === 'off' ? 0 : 3) });
            } else if (msg.command === 'forestVariations') {
                out.push({ command: 'forestVariationsData', variations: { 1: [{ kind: 'base', label: 'Standard', detail: 'Area 1', cells: [], uri: TINY_PNG }, { kind: 'sign', label: 'Sign', detail: 'Wooden sign post', cells: [15, 106, 153], uri: TINY_PNG }] } });
            } else if (msg.command === 'forestOobMap') {
                out.push({ command: 'forestOobMapData', map: { uri: TINY_PNG, width: 464, height: 368, fullWidth: 928, fullHeight: 736 } });
            }
        }
    };

    const pump = async () => {
        for (let round = 0; round < 20; round++) {
            const asked = await page.evaluate(() => (window as unknown as { __posted: Array<{ command: string }> }).__posted.splice(0));
            if (!asked.length && !out.length) break;
            for (const m of asked) mockRespond(m);
            for (const m of out.splice(0)) await page.evaluate((x) => window.postMessage(x, '*'), m);
            await page.waitForTimeout(40);
        }
    };
    const shot = async (name: string) => { if (process.env.DARK_FOREST_SHOT) await page.screenshot({ path: join(process.env.DARK_FOREST_SHOT, name) }); };

    await test('no redundant titles/hints, 0/0 origin grid, resizable splitters, pan/zoom', async () => {
        await page.click('.ui-tab[data-tab="forest"]');
        await pump();
        assert.strictEqual(await page.locator('#dfo-active-title').count(), 0, 'redundant title removed');
        assert.strictEqual(await page.locator('#dfo-active-sub').count(), 0, 'redundant subtitle pill removed');
        assert.strictEqual(await page.locator('#dfo-route-hint').count(), 0, 'redundant route hint removed');
        assert.strictEqual(await page.locator('[data-dfo-view]').count(), 0, 'ASCII toggle removed');
        assert.strictEqual(await page.locator('#dfo-enemies').count(), 0, 'Enemies checkbox removed');
        assert.ok(await page.locator('#dfo-invincible').isChecked(), 'Boy & Dog invincible checked by default');
        const railText = await page.locator('.dfo-rail').innerText();
        assert.ok(railText.includes('Jamis Buck') && railText.includes('Binary Tree') && railText.includes('Wandering'), railText);
        assert.strictEqual(await page.locator('[data-dfo-algo]').count(), 6);
        assert.strictEqual(await page.locator('[data-dfo-mode]').count(), 2, 'Map & Test Maze modes only (OOB Solver integrated into Solver)');
        if (!buf) {
            // Verify No-ROM empty state + Switch ROM button, then inject synthetic ROM data for full UI tests.
            assert.ok(await page.locator('#dfo-switch-rom').isVisible(), 'Switch ROM button visible when no ROM');
            await shot('forest-no-rom.png');
            await page.click('#dfo-switch-rom');
            const asked = await page.evaluate(() => (window as unknown as { __posted: Array<{ command: string }> }).__posted.splice(0));
            assert.ok(asked.some((m) => m.command === 'switchRom'), 'Switch ROM button posts switchRom');
            const templates = M.TEMPLATES.map((t: { id: number; area: number; sides: string }) => ({
                id: t.id, area: t.area, sides: t.sides, uri: TINY_PNG, roomUri: TINY_PNG, width: 64, height: 64,
                badges: t.id === 1 ? ['sign'] : t.id === 9 ? ['npc'] : [],
            }));
            await page.evaluate((payload) => window.postMessage(payload, '*'), {
                command: 'forestIndex', templates, keep: [12], rom: true,
                vanilla: synthMaze('Vanilla', null, false, 4),
            });
            await page.waitForTimeout(40);
        }
        assert.strictEqual(await page.locator('.dfo-top #dfo-levels').count(), 0, 'difficulty moved out of top bar');
        assert.strictEqual(await page.locator('#dfo-panel-settings #dfo-levels').count(), 1, 'difficulty lives in right Settings panel');
        assert.strictEqual(await page.locator('.dfo-top #dfo-proj').count(), 0, 'projection moved out of top bar');
        assert.strictEqual(await page.locator('#dfo-panel-settings #dfo-proj').count(), 0, 'projection moved out of Settings panel');
        assert.strictEqual(await page.locator('#dfo-view-filters #dfo-proj').count(), 1, 'projection lives in bottom bar');
        assert.strictEqual(await page.locator('#dfo-speed').count(), 0, 'movement speed dropdown removed');
        assert.strictEqual(await page.locator('[data-dfo-tab="templates"]').count(), 0, 'Templates tab removed');
        assert.strictEqual(await page.locator('[data-dfo-tab="solver"]').count(), 0, 'Solver tab renamed to Room');
        assert.strictEqual(await page.locator('#dfo-tab-room').count(), 1, 'Room tab present');
        assert.strictEqual(await page.locator('#dfo-panel-settings .dfo-switch').count(), 2, 'Settings keeps Add loops & Invincible pill switches');
        assert.strictEqual(await page.locator('[data-dfo-proj]').count(), 2, 'only In-Game and 1:1 Exact projections remain');
        assert.strictEqual(await page.locator('[data-dfo-proj="ingame"].on').count(), 1, 'In-Game projection is default');

        // Floating center-left overlay (Route Stops with special tile #s, compact Reverse mode, Wings −/+)
        assert.strictEqual(await page.locator('#dfo-stage-overlay .dfo-ov-group').count(), 3, '3 separate groups in floating stage overlay');
        assert.strictEqual(await page.locator('#dfo-stage-overlay .dfo-todo-box').count(), 5, 'Route Stops checklist in floating overlay');
        assert.strictEqual(await page.locator('#dfo-stage-overlay #dfo-reverse').count(), 1, 'Reverse mode toggle in floating overlay');
        assert.strictEqual(await page.locator('#dfo-stage-overlay [data-dfo-wings-delta]').count(), 2, 'Compact Wings -/+ stepper in floating overlay');
        assert.strictEqual(await page.locator('#dfo-wings-val').textContent(), '0', 'Wings starts at 0');
        const ovBox = (await page.locator('#dfo-stage-overlay').boundingBox())!;
        assert.ok(ovBox.width <= 190, `floating overlay is slim (${ovBox.width}px <= 190px)`);
        const ovText = await page.locator('#dfo-stage-overlay').innerText();
        assert.ok(ovText.includes('ROUTE STOPS') && ovText.includes('WINGS') && !ovText.includes('DIRECTION') && !ovText.includes('Timberdrake → Waterfall'), `compact overlay titles: ${ovText}`);
        assert.ok(ovText.includes('Waterfall #-9') && ovText.includes('Doubles #24/#159') && ovText.includes('Timberdrake #142'), `Route Stops shows exit tile #s: ${ovText}`);
        assert.ok(!/Optional|OOB skip|Start|Goal|\(0x21\)|\(0x1F\)|\(0x20\)/i.test(ovText), `overlay omits redundant badges and hex room IDs: ${ovText}`);

        // Bottom Map-Editor-style UI toggle bar
        assert.strictEqual(await page.locator('#dfo-view-filters [data-dfo-route="both"].on').count(), 1, 'Both paths shown by default in bottom bar');
        assert.strictEqual(await page.locator('#dfo-view-filters [data-dfo-toggle]').count(), 6, '6 overlay toggle chips in bottom bar');
        assert.strictEqual(await page.locator('[data-dfo-boy]').count(), 0, 'manual Boy drag removed');
        assert.ok((await page.locator('.dfo-grid [data-dfo-cell]').count()) > 0);
        assert.ok((await page.locator('.dfo-room-tile[data-dfo-room="waterfall"]').count()) >= 1, 'Waterfall room square shown');
        assert.ok((await page.locator('.dfo-room-tile[data-dfo-room="doubles"]').count()) >= 1, 'Doubles room square shown');
        assert.ok((await page.locator('.dfo-room-exit-num').count()) >= 3, 'exit trigger numbers displayed on room tiles');
        assert.ok((await page.locator('.dfo-route').count()) >= 1, 'by-foot route drawn');
        assert.ok((await page.locator('.dfo-map-oob-line').count()) >= 1, 'OOB route line drawn');
        assert.ok((await page.locator('.dfo-void-img').count()) >= 1, 'visible OOB room layouts drawn in void cells');
        assert.ok((await page.locator('.dfo-void-cell.is-untraversed').count()) >= 1, 'OOB layouts also shown dimmed for untraversed empty tiles');
        assert.strictEqual(await page.locator('.dfo-map-oob-dot').count(), 0, 'OOB line dots removed');
        assert.strictEqual(await page.locator('.dfo-cell-num.is-sniff').count(), 0, 'no green room numbers');
        const oobTagTxt = await page.locator('.dfo-map-oob-tag').first().textContent();
        assert.ok(oobTagTxt && !oobTagTxt.includes('*'), `OOB tile numbers omit asterisk: ${oobTagTxt}`);
        // Tile 4-corner layout check (#12 sniff bottom-left, #153 sign bottom-right, owl top-right, #12 num top-left)
        const cornerCheck = await page.evaluate(() => {
            const c12 = document.querySelector('.dfo-cell[data-dfo-cell="12"]')!;
            const num = c12.querySelector('.dfo-cell-num-bg')!;
            const sniff = c12.querySelector('.dfo-extra')!;
            const owl = document.querySelector('.dfo-owl-badge')!;
            const c153 = document.querySelector('.dfo-cell[data-dfo-cell="153"]')!;
            const sign = c153?.querySelector('.dfo-sign-badge');
            const c12Img = c12.querySelector('image')!;
            const rx = Number(c12Img.getAttribute('x'));
            const ry = Number(c12Img.getAttribute('y'));
            const owlM = /translate\(([^,]+),([^)]+)\)/.exec(owl.getAttribute('transform') || '')!;
            const ox = Number(owlM[1]);
            const oy = Number(owlM[2]);
            const cellBoxes = [...document.querySelectorAll('.dfo-cell image')].map((im) => ({
                x: Number(im.getAttribute('x')),
                y: Number(im.getAttribute('y')),
            }));
            const owlTopRight = cellBoxes.some((b) => Math.abs((ox - b.x) - 35) < 1 && Math.abs((oy - b.y) - 3) < 1);
            const signM = sign ? /translate\(([^,]+),([^)]+)\)/.exec(sign.getAttribute('transform') || '') : null;
            const c153Img = c153?.querySelector('image');
            const signBottomRight = Boolean(
                signM && c153Img &&
                Math.abs((Number(signM[1]) - Number(c153Img.getAttribute('x'))) - 36) < 1 &&
                Math.abs((Number(signM[2]) - Number(c153Img.getAttribute('y'))) - 36) < 1,
            );
            return {
                numRelX: Number(num.getAttribute('x')) - rx,
                numRelY: Number(num.getAttribute('y')) - ry,
                sniffRelX: Number(sniff.getAttribute('cx')) - rx,
                sniffRelY: Number(sniff.getAttribute('cy')) - ry,
                owlTopRight,
                signBottomRight,
            };
        });
        assert.ok(cornerCheck.numRelX < 10 && cornerCheck.numRelY < 10, `room # at top-left: ${JSON.stringify(cornerCheck)}`);
        assert.ok(cornerCheck.sniffRelX < 20 && cornerCheck.sniffRelY > 30, `loot at bottom-left: ${JSON.stringify(cornerCheck)}`);
        assert.ok(cornerCheck.owlTopRight, `owl at top-right: ${JSON.stringify(cornerCheck)}`);
        assert.ok(cornerCheck.signBottomRight, `wooden sign at bottom-right on #153: ${JSON.stringify(cornerCheck)}`);
        await shot('forest-ingame.png');

        // Verify bottom UI toggles mutate the map SVG cleanly (and void tiles remain clickable even with OOB layouts OFF)
        assert.ok((await page.locator('.dfo-cell-num').count()) > 0, 'Room # on by default');
        await page.click('[data-dfo-toggle="roomNums"]');
        assert.strictEqual(await page.locator('.dfo-cell-num').count(), 0, 'Room # toggle hides cell numbers');
        await page.click('[data-dfo-toggle="roomNums"]');
        assert.ok((await page.locator('.dfo-extra').count()) > 0, 'Sniff spots on by default');
        await page.click('[data-dfo-toggle="sniffSpots"]');
        assert.strictEqual(await page.locator('.dfo-extra').count(), 0, 'Sniff spots toggle hides sniff dots');
        await page.click('[data-dfo-toggle="sniffSpots"]');
        assert.ok((await page.locator('.dfo-owl-badge').count()) > 0, 'Owls on by default');
        await page.click('[data-dfo-toggle="owls"]');
        assert.strictEqual(await page.locator('.dfo-owl-badge').count(), 0, 'Owls toggle hides owl badges');
        await page.click('[data-dfo-toggle="owls"]');
        await page.click('[data-dfo-toggle="oobLayouts"]');
        assert.strictEqual(await page.locator('.dfo-void-img').count(), 0, 'OOB layouts toggle hides void preview images');
        assert.ok((await page.locator('.dfo-void-cell').count()) >= 1, 'empty void tiles stay clickable even when OOB layouts hidden');
        const emptyVoidCell = await page.locator('.dfo-void-cell').first().getAttribute('data-dfo-void-cell');
        await page.click(`.dfo-void-cell[data-dfo-void-cell="${emptyVoidCell}"]`, { force: true });
        await pump();
        assert.strictEqual(await page.locator('#dfo-tab-room.is-sel').count(), 1, 'clicking empty void tile opens Room tab');
        assert.ok((await page.locator('#dfo-panel-room').innerText()).includes(`Room #${emptyVoidCell} (OOB Void)`), 'void Room header omits asterisk');
        await page.click('[data-dfo-tab="settings"]');
        await page.click('[data-dfo-toggle="oobLayouts"]');
        await page.click('[data-dfo-toggle="grid"]');
        assert.strictEqual(await page.locator('.dfo-grid.no-grid').count(), 1, 'Grid toggle adds no-grid');
        await page.click('[data-dfo-toggle="grid"]');

        // Switch to 1:1 Exact projection
        await page.click('[data-dfo-proj="exact"]');
        assert.strictEqual(await page.locator('[data-dfo-proj="exact"].on').count(), 1, '1:1 Exact chip highlighted');
        assert.strictEqual(await page.locator('.dfo-origin-tag').textContent(), '0/0');
        assert.ok((await page.locator('.dfo-void-cell').count()) >= 20, '1:1 Exact shows OOB layouts across all empty tiles before 150+');
        assert.ok((await page.locator('.dfo-exit-cell-slot').count()) >= 1, '1:1 Exact highlights exposed exit cell numbers');
        await page.waitForTimeout(150);
        await shot('forest-exact.png');
        await page.click('[data-dfo-proj="ingame"]');

        // Clicking a cell opens Room tab showing the room rendered in-game
        const pickCell = await page.locator('.dfo-grid [data-dfo-cell]').nth(2).getAttribute('data-dfo-cell');
        await page.click(`[data-dfo-cell="${pickCell}"]`);
        await pump();
        assert.strictEqual(await page.locator(`.dfo-cell.is-sel[data-dfo-cell="${pickCell}"]`).count(), 1, 'clicked cell selected on map');
        assert.strictEqual(await page.locator('#dfo-tab-room.is-sel').count(), 1, 'clicking cell switches to Room tab');
        assert.ok((await page.locator('#dfo-panel-room').innerText()).includes(`Room #${pickCell}`), 'Room tab shows selected room number');

        // Overlay checklist + Wings + Room step-through starting at Waterfall (Foot & OOB)
        assert.ok(await page.locator('[data-dfo-todo="waterfall"]').isChecked() && await page.locator('[data-dfo-todo="waterfall"]').isDisabled(), 'Start Waterfall is checked & disabled');
        assert.ok(await page.locator('[data-dfo-todo="timberdrake"]').isChecked() && await page.locator('[data-dfo-todo="timberdrake"]').isDisabled(), 'Goal Timberdrake is checked & disabled');
        assert.ok(!(await page.locator('[data-dfo-todo="doubles"]').isDisabled()), 'Doubles toggle enabled');
        // Wings stepper lands at Step 1 (Waterfall), Next moves into first maze cell, Reset returns to Step 1; preview height stays fixed
        await page.click('[data-dfo-wings-delta="1"]');
        await page.click('[data-dfo-wings-delta="1"]');
        assert.strictEqual(await page.locator('#dfo-wings-val').textContent(), '2');
        assert.strictEqual(await page.locator('.dfo-step-summary').count(), 0, 'redundant step summary removed');
        assert.ok((await page.locator('.dfo-step-counter').innerText()).includes('Step 1 /'), 'Starts at Step 1 (Waterfall)');
        assert.ok((await page.locator('#dfo-panel-room').innerText()).includes('Waterfall') && (await page.locator('#dfo-panel-room').innerText()).includes('Tile #-9'), 'Step 1 shows Waterfall room with tile #');
        assert.ok(await page.locator('#dfo-step-reset').isDisabled(), 'Reset disabled when already at Step 1');
        const hSpecial = (await page.locator('.dfo-step-mini-wrap').boundingBox())!.height;
        await page.click('#dfo-step-next');
        assert.ok((await page.locator('.dfo-step-counter').innerText()).includes('Step 2 /'), 'Next button advances OOB step-through into first forest cell');
        const hMazeStep = (await page.locator('.dfo-step-mini-wrap').boundingBox())!.height;
        assert.ok(Math.abs(hSpecial - hMazeStep) <= 1, `Room preview height fixed across special->maze step (${hSpecial} vs ${hMazeStep})`);
        assert.strictEqual(await page.locator('#dfo-step-mini-svg').count(), 1, 'In-game Room SVG rendered in Room tab');
        assert.strictEqual(await page.locator('.dfo-oob-cam-veil').count(), 1, '4/5 off-camera area darkness veil rendered');
        assert.strictEqual(await page.locator('.dfo-cam-screen').count(), 1, '256x224 SNES camera frame rendered');
        assert.ok((await page.locator('.dfo-oob-path').count()) >= 1, 'OOB walk arrow rendered in Room SVG');
        assert.strictEqual(await page.locator('[data-dfo-step-track]').count(), 2, 'Foot | OOB step-track toggle shown when Both paths active');
        assert.strictEqual(await page.locator('.dfo-step-from-ring').count(), 1, 'active step from-ring shown on big map');
        assert.strictEqual(await page.locator('.dfo-step-active-seg').count(), 1, 'active step directional arrow synced on big map');
        await shot('forest-room-oob.png');
        await page.click('#dfo-step-reset');
        assert.ok((await page.locator('.dfo-step-counter').innerText()).includes('Step 1 /'), 'Reset returns OOB step-through to Step 1 (Waterfall)');

        // Switch step-through to Foot track and verify equal-width Foot & OOB arrows
        await page.click('[data-dfo-step-track="foot"]');
        assert.ok((await page.locator('.dfo-step-counter').innerText()).includes('Step 1 /'), 'Foot step-through also starts at Step 1 (Waterfall)');
        await page.click('#dfo-step-next');
        assert.ok((await page.locator('.dfo-step-counter').innerText()).includes('Step 2 /'), 'Next button advances Foot step-through into forest cell');
        assert.ok((await page.locator('.dfo-room-foot-path').count()) >= 1, 'Foot walk arrow rendered inside Room SVG');
        const hMazeFoot = (await page.locator('.dfo-step-mini-wrap').boundingBox())!.height;
        assert.ok(Math.abs(hMazeStep - hMazeFoot) <= 1, `Room preview height fixed across OOB->Foot (${hMazeStep} vs ${hMazeFoot})`);
        const footSw = parseFloat((await page.locator('.dfo-room-foot-path').first().getAttribute('stroke-width')) || '0');
        assert.ok(footSw >= 3.5, `Foot arrow uses thick readable stroke-width (${footSw})`);
        if ((await page.locator('.dfo-oob-path').count()) > 0) {
            const oobSw = parseFloat((await page.locator('.dfo-oob-path').first().getAttribute('stroke-width')) || '0');
            assert.ok(Math.abs(footSw - oobSw) <= 0.5, `Foot (${footSw}) and OOB (${oobSw}) arrows have equal width`);
        }
        await shot('forest-room-foot.png');

        await page.click('[data-dfo-mini-zoom="room"]');
        await shot('forest-room-all.png');
        const hAll = (await page.locator('.dfo-step-mini-wrap').boundingBox())!.height;
        assert.ok(Math.abs(hMazeFoot - hAll) <= 1, `Room preview height fixed in All 0x22 zoom (${hMazeFoot} vs ${hAll})`);
        await page.click('[data-dfo-mini-zoom="step"]');
        await page.click('[data-dfo-wings-delta="-1"]');
        await page.click('[data-dfo-wings-delta="-1"]');
        assert.strictEqual(await page.locator('#dfo-wings-val').textContent(), '0');

        // Unchecking Doubles avoids Doubles in OOB route; checking Doubles includes it
        await page.click('.dfo-room-tile[data-dfo-room="doubles"]');
        assert.strictEqual(await page.locator('.dfo-badge-oob').count(), 0, 'With Doubles unchecked, OOB route avoids Doubles clearing');
        assert.strictEqual(await page.locator('.dfo-badge-foot').count(), 1, 'Foot route still crosses Doubles clearing');
        await page.check('[data-dfo-todo="doubles"]');
        await page.click('.dfo-room-tile[data-dfo-room="doubles"]');
        assert.strictEqual(await page.locator('.dfo-badge-oob').count(), 1, 'Checking Doubles visits Doubles clearing on OOB route');
        await page.uncheck('[data-dfo-todo="doubles"]');

        await page.click('[data-dfo-tab="settings"]');
        await page.click('[data-dfo-route="foot"]');
        assert.ok((await page.locator('.dfo-route').count()) >= 1 && (await page.locator('.dfo-map-oob-line').count()) === 0, 'By Foot shows only foot route');
        assert.ok(!(await page.locator('[data-dfo-toggle="altRoutes"]').isDisabled()), 'Alt paths enabled on By Foot');
        assert.ok((await page.locator('.dfo-void-img').count()) >= 1, 'OOB layouts toggle works even on By Foot route mode');
        await page.click('[data-dfo-route="oob"]');
        assert.ok((await page.locator('.dfo-route').count()) === 0 && (await page.locator('.dfo-map-oob-line').count()) >= 1, 'OOB shows only OOB route');
        assert.ok(await page.locator('[data-dfo-toggle="altRoutes"]').isDisabled(), 'Alt paths greyed out on OOB-only');
        await page.click('[data-dfo-route="both"]');

        // Reverse mode + path display
        await page.check('#dfo-reverse');
        assert.ok((await page.locator('#dfo-panel-room').innerText() !== undefined));
        await page.uncheck('#dfo-reverse');

        // Resizable side panels via splitter drag + keyboard.
        const splitLeft = page.locator('[data-dfo-split="left"]');
        const box = (await splitLeft.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + 48, box.y + box.height / 2);
        await page.mouse.up();
        const railW = await page.evaluate(() => getComputedStyle(document.querySelector('.dfo-pane')!).getPropertyValue('--dfo-rail-w').trim());
        assert.ok(parseInt(railW, 10) >= 240, `rail resized to ${railW}`);
        await page.click('#dfo-zin');
        const zoomTxt = await page.locator('#dfo-zoom-lvl').innerText();
        assert.ok(/%$/.test(zoomTxt));
        await page.click('#dfo-zfit');
        await shot('forest-vanilla.png');
    });

    await test('Vanilla disables difficulty/seed/shift; Growing Tree enables difficulty, Seed + Enter, Default paths + alt', async () => {
        assert.ok(await page.locator('[data-dfo-level="hard"]').isDisabled(), 'Vanilla disables difficulty');
        assert.ok(await page.locator('#dfo-seed').isDisabled(), 'Vanilla disables seed');
        assert.ok(await page.locator('#dfo-shift').isDisabled(), 'Vanilla disables Origin Shift');
        await page.click('[data-dfo-algo="baked"]');
        await pump();
        assert.ok(await page.locator('#dfo-shift').isDisabled(), 'Pre-baked disables Origin Shift');
        await page.fill('#dfo-seed', '77');
        await page.press('#dfo-seed', 'Enter');
        await pump();
        await page.click('[data-dfo-level="hard"]');
        await pump();
        assert.strictEqual(await page.locator('[data-dfo-level="hard"].is-sel').count(), 1);
        const footBeforeLoops = await page.locator('.dfo-route').evaluateAll((els) => els.map((e) => e.getAttribute('points')).join(';'));
        await page.check('#dfo-loops');
        await pump();
        const footAfterLoops = await page.locator('.dfo-route').evaluateAll((els) => els.map((e) => e.getAttribute('points')).join(';'));
        assert.notStrictEqual(footBeforeLoops, footAfterLoops, 'Add loops invalidates route cache and redraws orange path');
        await page.click('[data-dfo-toggle="altRoutes"]');
        assert.ok((await page.locator('.dfo-route-alt').count()) >= 1, 'alt loop routes shown');
        await page.click('[data-dfo-route="off"]');
        assert.strictEqual(await page.locator('.dfo-route').count(), 0, 'Off hides routes');
        await page.click('[data-dfo-route="both"]');
        await page.click('[data-dfo-toggle="altRoutes"]');
        await shot('forest-hard.png');
        await page.click('[data-dfo-level="easy"]');
        await pump();
        await page.click('[data-dfo-proj="exact"]');
        assert.strictEqual(await page.locator('[data-dfo-proj="exact"].on').count(), 1, '1:1 Exact chip highlighted');
        await page.waitForTimeout(150);
        await shot('forest-easy-exact.png');
        await page.click('[data-dfo-proj="ingame"]');
        await page.click('[data-dfo-level="hard"]');
        await pump();
    });

    await test('In-game algorithms enable Origin Shift modes & Owls modes; Stats Fastest Routes + ⓘ popover work', async () => {
        await page.click('[data-dfo-algo="wandering"]');
        await pump();
        assert.ok(!(await page.locator('#dfo-shift').isDisabled()), 'Wandering enables Origin Shift');
        await page.selectOption('#dfo-shift', 'timer');
        await pump();
        assert.ok((await page.locator('#dfo-shift-hint').innerText()).includes('2 seconds'));
        await page.selectOption('#dfo-owls', 'off');
        await pump();
        assert.strictEqual(await page.locator('.dfo-owl-badge').count(), 0);
        await page.selectOption('#dfo-owls', 'auto');
        await pump();

        // Stats tab includes Fastest Routes + path metrics
        await page.click('[data-dfo-tab="stats"]');
        const statsText = await page.locator('#dfo-panel-stats').innerText();
        assert.ok(/Fastest Routes/i.test(statsText) && statsText.includes('By foot') && statsText.includes('With OOB'), statsText);
        assert.ok(statsText.includes('Route coverage') && statsText.includes('Stretch factor'), statsText);
        await shot('forest-stats.png');

        // ⓘ popover
        await page.click('#dfo-info-btn');
        assert.ok(await page.locator('.dfo-popover').isVisible());
        await page.keyboard.press('Escape');
        assert.ok(!(await page.locator('.dfo-popover').isVisible()));

        // Hover cell
        const firstCell = await page.locator('.dfo-grid [data-dfo-cell]').first().getAttribute('data-dfo-cell');
        await page.hover(`[data-dfo-cell="${firstCell}"]`);
        assert.ok((await page.locator('#dfo-hover').innerText()).includes(`Room #${firstCell}`));
    });

    await test('Test Maze blind mode works with click + arrow keys and Light theme renders cleanly', async () => {
        await page.click('[data-dfo-mode="test"]');
        await pump();
        assert.ok(await page.locator('#dfo-panel-settings').isHidden(), 'settings panel hidden during Test Maze');
        assert.ok(await page.locator('.dfo-test-room').isVisible(), 'single room stage shown in Test Maze mode');
        assert.ok((await page.locator('.dfo-test-door').count()) >= 1, 'exit triggers rendered on open sides');
        await shot('forest-test.png');
        await page.locator('.dfo-test-door').first().click();
        assert.ok((await page.locator('#dfo-stage-bar').innerText()).includes('Steps: 1'));
        await page.click('[data-dfo-mode="map"]');
        await page.evaluate(() => { document.body.classList.remove('vscode-dark'); document.body.classList.add('vscode-light'); });
        await page.waitForTimeout(200);
        await shot('light-forest-ingame.png');
    });

    assert.deepStrictEqual(errors, [], 'no page errors');
    await browser.close();
}

if (rom) await romTests(rom); else console.log('Dark Forest — ROM: skipped (no ROM)');
await dom(rom);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
