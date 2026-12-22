// The hut 0x34 out of the user's ROM (docs/renderer/README.md): the split names every part, the shell gives the game's
// picture back, and an opened gourd changes the shape. Skips without a ROM.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { buildScene } from '../../tools/renderer/scene.mts';
import { buildMeshes } from '../../tools/renderer/mesh.mts';
import { PROFILES } from '../../tools/renderer/profiles.mts';
import { agreement, gameCamera, rasterize } from '../../tools/renderer/raster.mts';

const require = createRequire(import.meta.url);
require('../../dist/games').registerGames();
const file = require('../../dist/platform').baseRom('evermore')?.path;
if (!file) { console.log('SKIP: no Evermore ROM in the library'); process.exit(0); }
const rom = readFileSync(file);
const decoded = require('../../dist/games/evermore/maps').decodeRoom(rom, 0x34);

const scene = buildScene(rom, decoded);
const kinds = (s: typeof scene) => s.parts.map((p) => p.kind).sort().join(' ');
assert.strictEqual(kinds(scene), 'flat light mask mask standing standing standing standing standing');
const { shell, meshes } = buildMeshes(scene, PROFILES[0x34], true);
assert.ok(shell.height >= 72 && shell.height <= 84, `wall ${shell.height} px`);
const { same, drawn } = agreement(rasterize(meshes.slice(0, 2), gameCamera, scene.clean.width, scene.clean.height, [255, 0, 255]), meshes[0].texture);
assert.ok(drawn > 45000 && same / drawn > 0.95, `${same} of ${drawn} pixels equal`);

const opened = buildScene(rom, decoded, { 0: 1 });
assert.strictEqual(kinds(opened), kinds(scene));
const names = (m: typeof meshes) => m.map((x) => x.name);
assert.ok(!names(meshes).includes('opened gourd') && names(buildMeshes(opened, PROFILES[0x34], true).meshes).includes('opened gourd'));
console.log(`  ✓ 0x34 in 3D: ${(100 * same / drawn).toFixed(1)} % of the shell is the game's picture; an opened gourd changes shape`);
