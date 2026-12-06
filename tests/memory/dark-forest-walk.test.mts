// The Dark Forest in the game (emulator tier): a medium maze (seed 1234: new footprint, exits moved) built by the Play path,
// booted in the debugger core and walked cell by cell by tools/dark-forest/walk.mts, enemies on
// (the walk holds the Boy and Dog invincible, as the emulator's cheat does).
// Then the forest the game generates (Everscript, compiled with the sibling everscript checkout; skipped without it).
// Skips without a ROM. ~4-6 minutes. Run: node tests/memory/dark-forest-walk.test.mts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const M = require('../../dist/games/evermore/dark-forest/model/maze');
const R = require('../../dist/games/evermore/dark-forest/model/rom');
const ROM = require('../../dist/games').romPath('evermore');
if (!ROM || !existsSync(ROM)) { console.log('Dark Forest walk: skipped (no ROM)'); process.exit(0); }
const bytes = new Uint8Array(readFileSync(ROM));
const forest = R.readForest(bytes);
const maze = M.generate({ cells: forest.cells, exits: forest.exits }, 'medium', 1234, R.extraCells(forest));
const dir = mkdtempSync(join(tmpdir(), 'dark-forest-'));
try {
    writeFileSync(join(dir, 'forest.sfc'), R.buildForestRom(bytes, maze, { seed: 1234, enemies: true }).rom);
    writeFileSync(join(dir, 'maze.json'), JSON.stringify({ cells: [...maze.cells], routes: M.routes(maze).map((r: { cells: number[] }) => r.cells), exits: maze.exits }));
    console.log('Dark Forest — walked in the game');
    const walk = join(import.meta.dirname, '../../tools/dark-forest/walk.mts');
    // Route 1 and out to the Doubles clearing; then route 2 (arriving from the bridge) and out to Timberdrake.
    execFileSync(process.execPath, [walk, join(dir, 'forest.sfc'), join(dir, 'maze.json')], { stdio: 'inherit', timeout: 600_000 });
    execFileSync(process.execPath, [walk, join(dir, 'forest.sfc'), join(dir, 'maze.json'), '--part2'], { stdio: 'inherit', timeout: 600_000 });

    // The forest the game generates (Everscript; needs the compiler of the sibling everscript checkout).
    // The walk checks the maze block in WRAM against the model at every cell. Medium, then Easy with
    // loops and shifting, then part 2 (all fast), then the twisty growth, then Wandering (both parts).
    const C = require('../../dist/games/evermore/dark-forest/evs-compile');
    const D = require('../../dist/games/evermore/dark-forest/model/dynamic-rom');
    const S = require('../../dist/games/evermore/dark-forest/model/shifting');
    const compiler = C.findCompiler(process.env.EVERSCRIPT_REPO, null, join(import.meta.dirname, '../..'));
    if (!compiler) console.log('Dark Forest made in the game: skipped (no everscript compiler next to this repository)');
    else for (const [name, cfg, part2] of [
        ['medium', S.dynamicConfig('medium', { seed: 1234 }), false],
        ['easy-shifting', S.dynamicConfig('easy', { seed: 99, loops: true, shifting: true }), false],
        ['medium-part2', S.dynamicConfig('medium', { seed: 1234 }), true],
        ['medium-twisty', S.dynamicConfig('medium', { seed: 1234, twisty: true }), false],
        ['hard-wandering', S.dynamicConfig('hard', { seed: 1234, wander: true, shifting: true }), false],
        ['hard-wandering-part2', S.dynamicConfig('hard', { seed: 1234, wander: true, shifting: true }), true],
    ] as const) {
        console.log(`Dark Forest — made in the game (${name})`);
        const { ips } = await C.compileForest(D.forestEvsSource(bytes, C.forestEvsBody(), cfg), compiler, join(dir, name));
        writeFileSync(join(dir, name + '.sfc'), D.buildDynamicForestRom(bytes, ips, cfg, { enemies: true }).rom);
        writeFileSync(join(dir, name + '.json'), JSON.stringify({ cfg, extras: D.dynamicInputs(bytes).extras }));
        execFileSync(process.execPath, [walk, join(dir, name + '.sfc'), '--dynamic', join(dir, name + '.json'), ...(part2 ? ['--part2'] : [])], { stdio: 'inherit', timeout: 900_000 });
    }
} finally {
    rmSync(dir, { recursive: true, force: true });
}
