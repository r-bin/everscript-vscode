// Writes the Party tab's two-player Vanilla export (the same build as its Export Asar patch) to a folder,
// so the asar-reviewer persona can be given it after any change that moves the patch's asm.
//
//   npm run build:ts && npm run export:2p [-- <dir>] [--preset <id>]      default out/asar/two-players, the Vanilla setup
//   --preset: a Party tab preset instead (setup.ts PRESETS, e.g. boys for the two boys' code), with its own rules
//   --own <list>: with two boys, what each has his own of (setup.ts OWN, comma separated: ring, formulaLevels, ingredients, consumables, weapon, levels, armour, money); without it, what the preset has: everything
//
//   --paint: the second boy in colours of his own (a grey ramp), for the code only that has
//
// The folder holds two-players.asm and include/; next to it, <folder>-built.sfc is the ROM the patch must rebuild.
// Nothing from the ROM lands in the repo: out/ is ignored.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const dist = (p: string) => require(resolve('dist', p));
const { buildPartyRom } = dist('games/evermore/party-tab/model/rom');
const ASM = dist('games/evermore/party-tab/host').partyAsm();
const { journaled } = dist('platform/snes/patch-journal');
const { asarPatch } = dist('platform/snes/asar-patch');
const { evermoreAsar } = dist('games/evermore/play-start/asar');
const { PRESETS, readSetup, withRuleSet } = dist('games/evermore/party-tab/model/setup');

const args = process.argv.slice(2), at = args.indexOf('--preset'), presetId = at < 0 ? null : args.splice(at, 2)[1];
const ownAt = args.indexOf('--own'), own: string[] | null = ownAt < 0 ? null : args.splice(ownAt, 2)[1].split(',');
const paintAt = args.indexOf('--paint'), dogColors = paintAt < 0 ? null : Array(5).fill(Array.from({ length: args.splice(paintAt, 1).length * 11 }, (_, i) => 0x0421 * (i + 8)));
const dir = resolve(args[0] ?? 'out/asar/two-players');
const base = new Uint8Array(readFileSync(dist('games').romPath('evermore')));
const preset = presetId && PRESETS.find((p: { id: string }) => p.id === presetId);
if (presetId && !preset) throw new Error(`no preset ${presetId}: ${PRESETS.map((p: { id: string }) => p.id).join(', ')}`);
const setup = { ...(preset ? preset.make() : withRuleSet(readSetup(null), 'vanilla')), ...(own && { own }), ...(dogColors && { dogColors }) };
const pick = { start: 'vanilla', cheats: false, skipIntro: false };
const { value: { rom }, pieces, features } = journaled(() => buildPartyRom(base, setup, 1, ASM, { pick, cheats: null }));
const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Two players', [], pieces, features), base, rom }, 'two-players');

rmSync(dir, { recursive: true, force: true });
for (const f of files) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.text);
}
const built = `${dir}-built.sfc`;   // one per export: two exports side by side never overwrite each other's
writeFileSync(built, rom);
console.log(`${dir}\n  ${files.map((f) => f.path).join('\n  ')}\n${built} (the ROM it must rebuild)`);
