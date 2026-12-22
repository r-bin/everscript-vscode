// A room in 3D as pictures (docs/renderer/README.md): node tools/renderer/render.mts [--room 34] [--open 0,2] [--flat]
//   [--gain 1.6] [--out out/renderer]. The pictures show the game's art: they stay in out/, never in the repo.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScene } from './scene.mts';
import type { Image } from './scene.mts';
import { billboard, buildMeshes } from './mesh.mts';
import type { Mesh } from './mesh.mts';
import { PROFILES } from './profiles.mts';
import { agreement, gameCamera, orbitCamera, rasterize, shrink } from './raster.mts';

const require = createRequire(import.meta.url);
const maps = require('../../dist/games/evermore/maps');
const { baseRom } = require('../../dist/platform');
const { encodePng } = require('../../dist/platform/png');
require('../../dist/games').registerGames();

const option = (name: string, fallback: string): string => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const roomId = parseInt(option('room', '34'), 16);
const flat = process.argv.includes('--flat');
const gain = Number(option('gain', '1.6'));
const out = option('out', 'out/renderer');
const states = Object.fromEntries(option('open', '').split(',').filter(Boolean).map((o) => [Number(o), 1]));

const profile = PROFILES[roomId];
if (!profile) { console.error(`no profile for room ${roomId.toString(16)} (tools/renderer/profiles.mts)`); process.exit(2); }
const file = baseRom('evermore')?.path;
if (!file) { console.error('no Evermore ROM in the library (npm run roms -- add <path>)'); process.exit(2); }
const rom = readFileSync(file);
const scene = buildScene(rom, maps.decodeRoom(rom, roomId), states);
const { shell, meshes } = buildMeshes(scene, profile, flat);
for (const p of scene.parts) console.log(`${p.kind.padEnd(9)} graphic ${p.graphic.toString(16)} ${p.cells.length} cells, x ${p.x0}..${p.x1} y ${p.y0}..${p.y1}`);
console.log(`outline x ${shell.x0}..${shell.x1}, wall ${shell.height} px = ${(shell.height / 16).toFixed(1)} tiles`);

// Who stands in the room: read off its enter script, positions in half tiles.
const PEOPLE: Record<number, { character: number; x: number; z: number }[]> = { 0x34: [{ character: 35, x: 19 * 8, z: 17 * 8 }] };
const people = (PEOPLE[roomId] ?? []).map((p) => ({ ...p, sprite: maps.renderCharacterSprite(rom, p.character) as Image })).filter((p) => p.sprite);

mkdirSync(out, { recursive: true });
const tag = `${roomId.toString(16)}${Object.keys(states).length ? '-open' : ''}`;
const save = (name: string, img: Image): void => { const f = join(out, `${tag}-${name}.png`); writeFileSync(f, encodePng(img.width, img.height, img.data)); console.log(f); };
const brighten = (img: Image): Image => { for (let i = 0; i < img.data.length; i++) if (i % 4 < 3) img.data[i] = Math.min(255, img.data[i] * gain); return img; };

save('picture', scene.composite);
save('shell', scene.clean);
const again = (list: Mesh[]): Image => rasterize(list, gameCamera, scene.composite.width, scene.composite.height, [255, 0, 255]);
const plain = buildMeshes(scene, profile, true).meshes;
save('game-camera', again(plain));
const { same, drawn } = agreement(again(plain.slice(0, 2)), plain[0].texture); // the floor's texture: the shell with its rugs
console.log(`shell through the game's camera: ${(100 * same / drawn).toFixed(1)} % of its ${drawn} pixels are the game's own`);

const middle: [number, number, number] = [(shell.x0 + shell.x1) / 2, 18, (Math.min(...shell.back) + Math.max(...shell.front)) / 2];
const W = 1280, H = 860, SS = 2;
const view = (yaw: number, pitch: number, distance: number, fov = 35, target = middle): Image => {
    const cards = people.map((p) => billboard(p.sprite, p.x, p.z, yaw * Math.PI / 180));
    return brighten(shrink(rasterize([...meshes, ...cards], orbitCamera(target, yaw, pitch, distance, fov, W * SS, H * SS), W * SS, H * SS), SS));
};
save('front', view(0, 42, 385));
save('orbit', view(32, 34, 385));
save('side', view(-65, 28, 385));
save('inside', view(10, 10, 150, 65, [middle[0], 34, middle[2] - 30]));
