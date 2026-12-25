// The shared bench of the Party tab's emulator tests (tests/debugger/party/*.test.mts): builds a setup's ROM, plays it in the bundled
// snes9x2005 core with both pads, reads and writes its WRAM, takes pictures, and runs single routines on the interpreter.
// One core per process, so each topic is its own file and they run side by side: node tools/test.mts --jobs 2 tests/debugger/party/
// PARTY_PLAY_SHOT=<dir outside the repo> saves the pictures. Without an Evermore ROM a topic says so and ends.
import assert from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';
import { onePad } from '../../../tools/2p/one-pad.mts';

const require = createRequire(import.meta.url);
const { busU16 } = require('../../../dist/platform');
const { PRESETS, vanillaSetup, withButton, withRuleSet } = require('../../../dist/games/evermore/party-tab/model/setup');
const { walkStep } = require('../../../dist/games/evermore/party-tab/model/boy-body');
const { SECOND_RAM, TWO_PLAYERS_RAM } = require('../../../dist/games/evermore/party-tab/model/two-players');
const { SnesBus } = require('../../../dist/platform/snes/snes-bus');
const { Cpu65816 } = require('../../../dist/platform/snes/cpu65816');
const { buildPartyRom, MASK, STARTS } = require('../../../dist/games/evermore/party-tab/model/rom');
const { cheatMenu } = require('../../../dist/games/evermore/play-start/host');
const ASM = require('../../../dist/games/evermore/party-tab/host').partyAsm();
export { busU16, SECOND_RAM, Cpu65816, cheatMenu, MASK, PRESETS, SnesBus, STARTS, TWO_PLAYERS_RAM, vanillaSetup, walkStep, withButton, withRuleSet };

const path = require('../../../dist/games').romPath('evermore');
if (!path) { console.log('Party play: no Evermore ROM — skipped'); process.exit(0); }
export const vanilla: Uint8Array = Uint8Array.from(readFileSync(path));

const CORE = join(import.meta.dirname, '../../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const g = globalThis as any;
const core: any = await new Promise((done) => {
    g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
    g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
    runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
});

// ── Pads, places ──
export const RIGHT = 0x0100, LEFT = 0x0200, DOWN = 0x0400, UP = 0x0800;
/** The two characters' records (offsets in $7E). */
export const BOY = 0x4e89, DOG = 0x4f37;
export const ROOM = 0x7e0adb, CONTROLLED = 0x7e0f42, RING = 0x7e05a9, RING_OWNER = 0x7e05a7, ALCHEMY_RING = 0x7e0ad2, WEAPON = 0x7e0aba;
/** The two-player code's own words: whose pad acts, player 2's character, player 1's with the AI, the second boy's things. */
export const CTX = 0x7e0000 + TWO_PLAYERS_RAM.ctx, P2 = 0x7e0000 + TWO_PLAYERS_RAM.p2, AI1 = 0x7e0000 + TWO_PLAYERS_RAM.ai1;
export const SECOND_RING = 0x7e0000 + SECOND_RAM.ring, SECOND_IN = 0x7e0000 + SECOND_RAM.in, SECOND_BAG = 0x7e0000 + SECOND_RAM.bag, SECOND_WEAPON = 0x7e0000 + SECOND_RAM.weapon;

// ── WRAM: an address, or an offset in $7E:0000-$7F:FFFF ──
const wram = (a: number): number => (a < 0x20000 ? 0x7e0000 + a : a);
export const byte = (a: number): number => core.readMemory(wram(a));
export const word = (a: number): number => byte(a) | byte(a + 1) << 8;
export const bytes = (a: number, n: number): number[] => Array.from({ length: n }, (_, i) => byte(a + i));
export const pokeByte = (a: number, v: number): void => core._writeMemory(wram(a), v);
export const poke = (a: number, v: number): void => { pokeByte(a, v & 0xff); pokeByte(a + 1, v >> 8); };

// ── Playing ──
/** Holds pad 1 and pad 2 for `n` frames. Pad 2 is let go by default: player 2 plays from the first field frame, so a button left held would walk the Dog. */
export const run = (n: number, one = 0, two = 0): void => { for (let i = 0; i < n; i++) { core._setJoypadInput(one); core._setJoypadInput2(two); core._mainLoop(); } };
/** Whose pad acts (0, 2, 4) most of the next frames: a frame may end inside one player's turn, which is no ring and no talk of his. */
export const acting = (): number => {
    const seen = Array.from({ length: 9 }, () => { run(1); return word(CTX); });
    return [0, 2, 4].find((c) => seen.filter((v) => v === c).length > 4) ?? -1;
};
export const tap = (pad: number): void => { run(6, pad); run(50); };
/** The pads with `pad` on player `player`'s. */
export const padsOf = (player: number, pad: number): [number, number] => (player === 1 ? [pad, 0] : [0, pad]);

/** The ROM the last boot played: `interpreter` runs its routines. */
export let built = new Uint8Array(0);
/** The cartridge's battery RAM ($30:6000 on). */
export const battery = (): Uint8Array => { core._saveSramRequest(); return new Uint8Array(g.HEAPU8.buffer, core._getSaveSram(), 0x2000).slice(); };
/** Switches the console on with `rom` in it, its battery RAM holding `sram` (nothing: an empty one). */
export function powerOn(rom: Uint8Array, sram = new Uint8Array(0x2000)): void {
    const p = core._my_malloc(rom.length);
    g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100);
    g.HEAPU8.set(sram, p); core._loadSram(sram.length, p);
    core._my_free(p);
}
/** The setup's ROM as it starts by itself: the title screen, a new game or a load. */
export const romOf = (setup: object): Uint8Array => buildPartyRom(vanilla, setup, null, ASM).rom;
/** Builds the setup's ROM for `act` (0-4), with the build menu's pick if given, and plays it up to the first field frames; `story` sets the flags the room's enter script reads; `pads` 1: no second pad is plugged in. */
export function boot(setup: object, act: number, play?: object, story?: () => void, pads = 2): void {
    built = buildPartyRom(vanilla, setup, act, ASM, play).rom;
    powerOn(pads === 1 ? onePad(built) : built);
    for (let i = 0; i < 820; i++) { story?.(); run(1); }
}
export function start(setup: object, act: number): void {
    boot(setup, act);
    assert.strictEqual(word(ROOM), STARTS[act].room, `act ${act}: the room`);
}
/** Player 2 plays the Dog from the first field frame: nobody presses anything to join. */
export const joined = (): void => assert.strictEqual(word(P2), DOG, 'player 2 plays the Dog from the start');

// ── Characters ──
export const x = (who: number): number => word(who + 0x1a);
export const y = (who: number): number => word(who + 0x1c);
export const spot = (who: number): number[] => [x(who), y(who)];
export const place = (who: number, atX: number, atY: number): void => { poke(who + 0x1a, atX); poke(who + 0x1c, atY); };
/** Both characters in front of and beside Act 1's gourd (north of (392, 215)): the view goes there first, then `who` stands at it, the other to the left. */
export function toGourd(who: number): void {
    const lead = word(CONTROLLED);
    place(lead, lead === who ? 392 : 340, 215); run(150);
    place(who, 392, 215); place(who === BOY ? DOG : BOY, 340, 215); run(10);
}

// ── Setups ──
/** Two boys share everything here (the preset has it all apart); each test names what it wants apart. */
export const preset = (id: string) => ({ ...PRESETS.find((p: { id: string }) => p.id === id).make(), own: [] });
/** Two players with this rule for X and for who opens which ring. */
export function partner(rule: string, rings = 'role') {
    const s = preset('coop');
    Object.assign(s.rules, { partner: rule, rings });
    return s;
}
/** Select takes the camera, and the partner steers the menu X opens; pad 2 hands the Dog to the AI with Start (its AI button then). */
export function camera(s: { rules: object }) {
    const out = withButton(withRuleSet(s, 'custom'), 'select', 'camera');
    out.rules.partner = 'handOver'; out.members[1].buttons.start = 'ai';
    return out;
}

// ── Rings ──
export const ringOpen = (): boolean => (word(RING) & 0x8000) !== 0;
/** Player `player` presses Y; his ring must then be open or closed. */
export function toggle(player: number, open: boolean): void {
    run(5, ...padsOf(player, MASK.y)); run(80);
    assert.strictEqual(word(CTX), open ? 2 * player : 0, `player ${player}'s ring ${open ? 'opens' : 'closes'}`);
}
/** Player `player` casts Heal from his ring with two boys: [who took the casting pose (bit 0 the Boy, bit 1 the second), the ring's owner after it, the Boy was healed]. */
export function castHeal(player: number, setup: object, prepare?: () => void, each?: () => void): [number, number, boolean] {
    start(setup, 1);
    joined();
    place(BOY, 232, 300); place(DOG, 272, 300); run(60);
    prepare?.();
    // The start's "no damage" bit hides the party from healing spells.
    for (const e of [BOY, DOG]) poke(e + 0x10, word(e + 0x10) & ~2);
    poke(BOY + 0x2a, 10);
    const mine = (n: number, pad: number, each?: () => void) => { for (let i = 0; i < n; i++) { run(1, ...padsOf(player, pad)); each?.(); } };
    mine(3, MASK.y); for (let i = 0; i < 20 && !ringOpen(); i++) run(1);
    assert.strictEqual(word(RING_OWNER), BOY, "both boys open the Boy's ring");
    mine(30, 0);
    for (let i = 0; i < 3; i++) { mine(5, UP); mine(45, 0); }
    let casting = 0;
    const pose = () => { each?.(); casting |= (word(BOY + 0x16) & 0x20 ? 1 : 0) | (word(DOG + 0x16) & 0x20 ? 2 : 0); };
    mine(4, MASK.b, pose); mine(25, 0, pose); mine(4, MASK.b, pose); mine(300, 0, pose);
    return [casting, word(RING_OWNER), word(BOY + 0x2a) > 10];
}

// ── One routine on the interpreter ──
/** The built ROM with this frame's WRAM. */
export function busNow() {
    const bus = new SnesBus(built);
    for (let a = 0; a < 0x20000; a++) bus.wram[a] = byte(a);
    return bus;
}
/** Where the `jsl` a hook put at `site` goes. */
export function hookAt(bus: { read: (a: number) => number }, site: number): number {
    assert.strictEqual(bus.read(site), 0x22, `a jsl at $${site.toString(16)}`);
    return bus.read(site + 1) | bus.read(site + 2) << 8 | bus.read(site + 3) << 16;
}
/** What a script asking for `active` and `inactive` gets, and whether `camera_on_dog` holds: the three operand hooks run on this frame's WRAM. */
export function seen(): [number, number, boolean] {
    const bus = busNow();
    const ask = (site: number) => {
        const cpu = new Cpu65816(bus);
        Object.assign(cpu, { a: 0, x: 0, y: 0, s: 0x1ff0, d: 0, db: 0x7e, p: 0x04 });
        cpu.call(hookAt(bus, site));
        return { arg: bus.wram[2] | bus.wram[3] << 8, z: (cpu.p & 2) !== 0 };
    };
    return [ask(0x8cef34).arg, ask(0x8cef3e).arg, ask(0x8cef5e).z];
}

/** The picture on the screen: 256 × 224, four bytes a pixel. */
export function pixels(): Uint8Array {
    const screen = new Uint8Array(g.HEAPU8.buffer, core._getScreenBuffer(), 512 * 448 * 4), out = new Uint8Array(256 * 224 * 4);
    // The core draws 512 × 448, every pixel doubled: every second pixel of every second row is the picture.
    for (let py = 0; py < 224; py++) for (let px = 0; px < 256; px++) out.set(screen.subarray(py * 4096 + px * 8, py * 4096 + px * 8 + 4), py * 1024 + px * 4);
    return out;
}
/** Saves the picture on the screen as `name`.png into PARTY_PLAY_SHOT, if set. */
export function picture(name: string): void {
    const dir = process.env.PARTY_PLAY_SHOT;
    if (dir) writeFileSync(`${dir}/${name}.png`, require('../../../dist/platform/png').encodePng(256, 224, pixels()));
}
