// Character skins (docs/open-evermore/skins.md, the `character-skins` skill): export a character's frames as sprite sheets with their boundaries, paint them,
// import them back into a ROM. Works on an Open Evermore tree (docs/open-evermore/): explode makes one when there is
// none, implode builds the ROM. Run `npm run build:ts` first: the PNG and sprite decoders come from dist/.
//   node tools/skins/skins.mts export [--owner boy] [--layout sheet|animations] [--out out/skins/<owner>] [--tree out/open-evermore] [--rom <path>]
//   node tools/skins/skins.mts import <skin-dir> [--tree out/open-evermore] [--palettes] [--check-only] [--build]
// export: writes <owner>.png (paint this), <owner>.guide.png (the boundaries, a layer over it), <owner>.preview.png
//         (both flattened), skin.json (where every frame and block is), README.md. Refuses a folder in the repository outside out/ (the sheets are your ROM's).
// import: the changed pixels into the tree's sprite blocks (only those files change). --palettes also takes an indexed
//         sheet's recoloured palette. --check-only writes nothing. --build then implodes: <tree>/_build/evermore.sfc.
//         Exit 1 on conflicts (one block pixel painted two ways; the first is kept).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { readText } from '../open-evermore/tree.mts';
import { exportSkin, importSkin } from './skin.mts';
import type { Layout } from './layout.mts';

const REPO = resolve(dirname(new URL(import.meta.url).pathname), '..', '..');
const OE = join(REPO, 'tools', 'open-evermore', 'open-evermore.mts');
const USAGE = 'usage: skins.mts export [--owner boy] [--layout sheet|animations] [--out <dir>] [--tree <dir>] [--rom <path>]\n'
    + '       skins.mts import <skin-dir> [--tree <dir>] [--palettes] [--check-only] [--build]';
const VALUED = ['--owner', '--layout', '--out', '--tree', '--rom'];

/** A tree on disk, read file by file (a skin needs a few hundred of its 37,000 files). */
function treeReader(dir: string) {
    const read = (path: string): Uint8Array | undefined => { const p = join(dir, path); return existsSync(p) ? new Uint8Array(readFileSync(p)) : undefined; };
    const list = (prefix: string): string[] => {
        const out: string[] = [], root = join(dir, prefix);
        const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) e.isDirectory() ? walk(join(d, e.name)) : out.push(relative(dir, join(d, e.name)).split('\\').join('/')); };
        if (existsSync(root)) walk(root);
        return out;
    };
    return { read, list };
}

const insideRepoNotOut = (p: string) => !relative(REPO, p).startsWith('..') && relative(join(REPO, 'out'), p).startsWith('..');
const oe = (...args: string[]) => spawnSync(process.execPath, [OE, ...args], { stdio: 'inherit' }).status ?? 1;

function runExport(value: (n: string) => string | null, tree: string): number {
    const owner = value('--owner') ?? 'boy', layout = (value('--layout') ?? 'sheet') as Layout;
    if (layout !== 'sheet' && layout !== 'animations') { console.error('--layout sheet | animations'); return 2; }
    const out = resolve(value('--out') ?? join(REPO, 'out', 'skins', owner));
    if (insideRepoNotOut(out)) { console.error(`${out} is inside the repository but not under out/: a skin is drawn from your ROM and must never be tracked.`); return 2; }
    if (!existsSync(join(tree, 'manifest.json'))) {
        console.log(`No tree at ${tree}: exploding the ROM first.`);
        const rom = value('--rom');
        if (oe('explode', ...(rom ? [rom] : []), '--out', tree)) return 1;
    }
    const { read, list } = treeReader(tree);
    const files = exportSkin(read, list, owner, layout);
    for (const [name, bytes] of files) { mkdirSync(dirname(join(out, name)), { recursive: true }); writeFileSync(join(out, name), bytes); }
    const skin = JSON.parse(readText(files.get('skin.json')!));
    const sheets = skin.sheets.map((s: any) => `${s.file} ${s.width}×${s.height}`);
    console.log(`Exported ${skin.cells.length} frames of ${owner} → ${out}\n  ${sheets.slice(0, 3).join(', ')}${sheets.length > 3 ? `, … (${sheets.length} sheets)` : ''}`);
    console.log(`Paint, then: node tools/skins/skins.mts import ${relative(process.cwd(), out)} --tree ${relative(process.cwd(), tree)} --build`);
    return 0;
}

function runImport(skinArg: string | undefined, flag: (n: string) => boolean, tree: string): number {
    if (!skinArg || !existsSync(join(skinArg, 'skin.json'))) { console.error(`${USAGE}\n(<skin-dir>: a folder from export)`); return 2; }
    if (!existsSync(join(tree, 'manifest.json'))) { console.error(`no tree at ${tree} (--tree: the one the skin was exported from)`); return 2; }
    const skinDir = resolve(skinArg), skin = JSON.parse(readFileSync(join(skinDir, 'skin.json'), 'utf8'));
    const { read, list } = treeReader(tree);
    const r = importSkin(read, list, skin, (f) => { const p = join(skinDir, f); return existsSync(p) ? new Uint8Array(readFileSync(p)) : undefined; }, flag('--palettes'));
    const checkOnly = flag('--check-only');
    if (!checkOnly) for (const [path, bytes] of r.files) writeFileSync(join(tree, path), bytes);
    const line = (label: string, items: string[]) => { if (items.length) console.log(`  ${label} (${items.length}): ${items.slice(0, 12).join(', ')}${items.length > 12 ? ', …' : ''}`); };
    console.log(`${checkOnly ? 'Would change' : 'Changed'} ${r.pixels} pixels in ${r.blocks.length + r.shared.length} blocks${r.palettes.length ? ` and ${r.palettes.length} palettes` : ''} of ${tree}.`);
    line(`${skin.owner}'s blocks`, r.blocks);
    line('shared blocks: other characters change too', r.shared);
    line('palettes', r.palettes);
    line('alias blocks, not paintable: left as they were', r.aliases);
    line('conflicts: one block pixel painted two ways, the first kept', r.conflicts.map(c => `${c.block} in ${c.cell}`));
    line('dropped: painted outside every block', r.dropped.map(d => `${d.pixels} px in ${d.cell}`));
    if (r.approximated) console.log(`  ${r.approximated} pixels were not one of the sheet's colours: the nearest was taken`);
    if (r.conflicts.length) return 1;
    if (flag('--build') && !checkOnly) return oe('implode', tree);
    if (!checkOnly && r.files.size) console.log(`Next: node tools/open-evermore/open-evermore.mts implode ${relative(process.cwd(), tree)}`);
    return 0;
}

function main(): number {
    const args = process.argv.slice(2);
    const flag = (n: string) => args.includes(n);
    const value = (n: string) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : null; };
    const plain = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
    const tree = resolve(value('--tree') ?? join(REPO, 'out', 'open-evermore'));
    if (plain[0] === 'export') return runExport(value, tree);
    if (plain[0] === 'import') return runImport(plain[1], flag, tree);
    console.error(USAGE);
    return 2;
}

if (process.argv[1] === new URL(import.meta.url).pathname) process.exitCode = main();
