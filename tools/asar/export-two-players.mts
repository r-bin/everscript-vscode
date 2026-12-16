// Writes the Party tab's two-player Vanilla export (the same build as its Export Asar patch) to a folder,
// so the asar-reviewer persona can be given it after any change that moves the patch's asm.
//
//   npm run build:ts && npm run export:2p [-- <dir>]      default out/asar/two-players
//
// The folder holds two-players.asm and include/; next to it, built.sfc is the ROM the patch must rebuild.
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
const { readSetup, withRuleSet } = dist('games/evermore/party-tab/model/setup');

const dir = resolve(process.argv[2] ?? 'out/asar/two-players');
const base = new Uint8Array(readFileSync(dist('games').romPath('evermore')));
const setup = withRuleSet(readSetup(null), 'vanilla');
const pick = { start: 'vanilla', cheats: false, skipIntro: false };
const { value: { rom }, pieces, features } = journaled(() => buildPartyRom(base, setup, 1, ASM, { pick, cheats: null }));
const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Two players', [], pieces, features), base, rom }, 'two-players');

rmSync(dir, { recursive: true, force: true });
for (const f of files) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.text);
}
writeFileSync(join(dir, '..', 'built.sfc'), rom);
console.log(`${dir}\n  ${files.map((f) => f.path).join('\n  ')}\n${join(dir, '..', 'built.sfc')} (the ROM it must rebuild)`);
