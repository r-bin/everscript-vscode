// For the stability tests: enters the game's own scenes. Power-on runs the intro's first script ($92:E0CA); it becomes
// "set the story flags the scene asks for, call the game's own script that leads there", so the flags of $2261 (Dog out,
// Boy out) are written by the game's scripts, not by the test. Works on vanilla and on the two-player ROM alike.
// Plays in the bundled snes9x2005 core (it runs past STP: a freeze shows only in MesenCE).
import assert from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';

const require = createRequire(import.meta.url);
const path = require('../../../dist/games').romPath('evermore');
if (!path) { console.log('Party stability: no Evermore ROM — skipped'); process.exit(0); }
export const vanilla: Uint8Array = Uint8Array.from(readFileSync(path));
const { buildPartyRom, MASK } = require('../../../dist/games/evermore/party-tab/model/rom');
const { pack } = require('../../../dist/games/evermore/script-vm/address');
const { PRESETS, readSetup, withRuleSet } = require('../../../dist/games/evermore/party-tab/model/setup');
const { TWO_PLAYERS_RAM } = require('../../../dist/games/evermore/party-tab/model/two-players');
const ASM = require('../../../dist/games/evermore/party-tab/host').partyAsm();
export { MASK };

/** The two-player ROM: Boy + Dog, or two boys. */
export const boyAndDog = (): Uint8Array => buildPartyRom(vanilla, withRuleSet(readSetup(null), 'vanilla'), 1, ASM).rom;
export const twoBoys = (): Uint8Array => buildPartyRom(vanilla, PRESETS.find((p: { id: string }) => p.id === 'boys').make(), 1, ASM).rom;

// ── The entry script ──
const INTRO = 0x92e0ca, INTRO_END = 0x92e3ad;
const lo = (v: number): number[] => [v & 0xff, v >> 8 & 0xff];
/** `<address, 1 << bit> = value` */
export const flag = (address: number, bit: number, value = 1): number[] => { const n = (address - 0x2258) * 8 + bit; return [0x0c, ...lo(n), value ? 0xb1 : 0xb0]; };
/** `(Byte)<address> = value`, a small number */
export const byteIs = (address: number, value: number): number[] => [0x10, ...lo(address - 0x2258), 0xb0 + value];
/** `<address> = value`, a small number */
export const wordIs = (address: number, value: number): number[] => [0x18, ...lo(address - 0x2258), 0xb0 + value];
/** Runs the game's script at `bus` (one that ends in a load_map). */
export const callScript = (bus: number): number[] => { const at = pack(bus); return [0x29, ...lo(at), at >> 16]; };
export const loadMap = (room: number, x: number, y: number): number[] => [0x22, x, y, ...lo(room)];
export const SETTLED = 900;
export function withEntry(rom: Uint8Array, ...commands: number[][]): Uint8Array {
    const out = Uint8Array.from(rom), bytes = [...commands.flat(), 0x00];
    assert.ok(INTRO + bytes.length <= INTRO_END);
    out.set(bytes, INTRO & 0x3fffff);
    return out;
}
/** Act 2, Dog only: Blimp's cave hands over the Bone Ring part — its script puts the Boy out and loads the palace grounds ($0B). */
export const DOG_ONLY = [callScript(0x95b31b)];
/** Act 2, Boy only: the end of the palace dog scene ($4D) — the Dog stays, the Boy wakes on Crustacia's east shore ($4F). */
export const BOY_ONLY = [flag(0x22f3, 0), callScript(0x95d1d6)];

// ── The core ──
const CORE = join(import.meta.dirname, '../../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const g = globalThis as any;
const core: any = await new Promise((done) => {
    g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
    g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
    runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
});
export const RIGHT = 0x0100, LEFT = 0x0200, DOWN = 0x0400, UP = 0x0800;
export const BOY = 0x4e89, DOG = 0x4f37, ROOM = 0x0adb, LEADER = 0x0f42, OUT = 0x2261;
/** The two-player code's words: whose pad acts (2, 4; 0 nobody's), player 2's character, player 1's with the AI. */
export const CTX = TWO_PLAYERS_RAM.ctx, P2 = TWO_PLAYERS_RAM.p2, AI1 = TWO_PLAYERS_RAM.ai1;
export const byte = (a: number): number => core.readMemory(0x7e0000 + a);
export const word = (a: number): number => byte(a) | byte(a + 1) << 8;
export const poke = (a: number, v: number): void => { core._writeMemory(0x7e0000 + a, v & 0xff); core._writeMemory(0x7e0000 + a + 1, v >> 8); };
export const run = (n: number, one = 0, two = 0): void => { for (let i = 0; i < n; i++) { core._setJoypadInput(one); core._setJoypadInput2(two); core._mainLoop(); } };
/** Whose pad acts (0, 2, 4) most of the next frames: a frame may end inside one player's turn, which is no ring and no talk of his. */
export const acting = (): number => {
    const seen = Array.from({ length: 9 }, () => { run(1); return word(CTX); });
    return [0, 2, 4].find((c) => seen.filter((v) => v === c).length > 4) ?? -1;
};
export const tap = (one: number, two = 0): void => { run(6, one, two); run(50); };
export const spot = (who: number): [number, number] => [word(who + 0x1a), word(who + 0x1c)];
export const place = (who: number, x: number, y: number): void => { poke(who + 0x1a, x); poke(who + 0x1c, y); };
export const camera = (): [number, number] => [word(0x0112) , word(0x0114)];
/** Bit 0: the Dog is out, bit 1: the Boy is out. */
export const out = (): number => byte(OUT) & 3;
export function boot(rom: Uint8Array, frames = SETTLED): void {
    const p = core._my_malloc(rom.length);
    g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
    run(frames);
}
/** Saves the picture on the screen as `name`.png into PARTY_PLAY_SHOT (a folder outside the repo), if set. */
export function picture(name: string): void {
    const dir = process.env.PARTY_PLAY_SHOT;
    if (!dir) return;
    const at = core._getScreenBuffer(), pixels = new Uint8Array(256 * 224 * 4);     // the core draws every pixel doubled
    for (let y = 0; y < 224; y++) for (let x = 0; x < 256; x++) { const from = at + y * 4096 + x * 8; pixels.set(g.HEAPU8.subarray(from, from + 4), y * 1024 + x * 4); }
    writeFileSync(join(dir, `${name}.png`), require('../../../dist/platform/png').encodePng(256, 224, pixels));
}
