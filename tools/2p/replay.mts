// Nobody joined = vanilla: plays a MesenCE movie from power-on on vanilla and on the two-player ROM with port 2 empty, and tells
// where the two part and whether it is only timing. The input goes by the frame, so once a load ends a frame later the same
// buttons fall on other moments: a control, vanilla with the input one frame late, shows what that alone does to the run.
//
//   npm run build:ts && npm run govern -- -- node tools/2p/replay.mts [<movie.mmo>] [--frames 23700] [--roms vanilla,two,late]
//
// Without a movie: no button is pressed (replay 01: logo, intro, the demo's loop). The game is watched on every frame: room,
// leader, both characters' places, flags and HP, the dice.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { findMesen, runMesenScript } from '../open-evermore/mesen.mts';

const require = createRequire(import.meta.url);
const { buildPartyRom } = require('../../dist/games/evermore/party-tab/model/rom');
const { readSetup, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();
const path = require('../../dist/games').romPath('evermore'), mesen = findMesen();
if (!path || !mesen) { console.log('2P replay: needs the Evermore ROM and MesenCE'); process.exit(0); }

const args = process.argv.slice(2), option = (name: string, or: string): string => { const i = args.indexOf('--' + name); return i < 0 ? or : args[i + 1] ?? or; };
const movie = args[0]?.startsWith('--') ? undefined : args[0];
/** The pad's letters in Input.txt, by place. */
const NAMES = ['a', 'b', 'x', 'y', 'l', 'r', 'select', 'start', 'up', 'down', 'left', 'right'];
/** The buttons as [first frame, bits] whenever they change. */
const input: [number, number][] = [];
let length = 8592;
if (movie) {
    const lines = execFileSync('unzip', ['-p', movie, 'Input.txt'], { encoding: 'utf8', maxBuffer: 1 << 26 }).trimEnd().split('\n');
    length = lines.length;
    let last = 0;
    lines.forEach((line, frame) => {
        const pad = line.split('|').at(-1)!, bits = NAMES.reduce((v, _, i) => v | ((pad[i] ?? '.') !== '.' ? 1 << i : 0), 0);
        if (bits !== last) { input.push([frame, bits]); last = bits; }
    });
}
const frames = Math.min(length, Number(option('frames', String(length))));

const lua = (late: number): string => `local input = {${input.map(([f, b]) => `{${f + late},${b}}`).join(',')}}
local names = {${NAMES.map((n) => `"${n}"`).join(',')}}
local ram, frame, at, bits = emu.memType.snesWorkRam, 0, 1, 0
local function word(a) return emu.read(a, ram, false) + 256 * emu.read(a + 1, ram, false) end
emu.addEventCallback(function()
  while input[at] and input[at][1] <= frame do bits = input[at][2] at = at + 1 end
  local t = {} for i, n in ipairs(names) do t[n] = (bits >> (i - 1)) & 1 == 1 end
  emu.setInput(t, 0)
end, emu.eventType.inputPolled)
local watch, last, buffer = {0x0adb, 0x0f42, 0x4ea3, 0x4ea5, 0x4f51, 0x4f53, 0x4e99, 0x4f47, 0x4eb3, 0x4f61, 0x0133}, "", {}
emu.addEventCallback(function()
  local t = {} for i, a in ipairs(watch) do t[i] = string.format("%x", word(a)) end
  local s = table.concat(t, ",")
  if s ~= last then buffer[#buffer + 1] = frame .. ":" .. s last = s end
  frame = frame + 1
  if #buffer > 200 or frame >= ${frames} then print("T " .. table.concat(buffer, " ")) buffer = {} end
  if frame >= ${frames} then print("OE_DONE") emu.stop(0) end
end, emu.eventType.endFrame)
`;

type State = number[];
interface Run { at: (frame: number) => State; rooms: [room: number, frame: number][]; end: number }
async function play(rom: Uint8Array, late = 0): Promise<Run> {
    const r = await runMesenScript({ mesen: mesen!, rom, lua: lua(late), tag: 'replay', timeoutMs: 400_000, args: ['--snes.port2.type=None', '--timeout=380'] });
    const states: State[] = [];
    for (const line of r.stdout.split(/\r?\n/)) if (line.startsWith('T ')) for (const one of line.slice(2).split(' ')) {
        const [f, s] = one.split(':'), state = s.split(',').map((h) => parseInt(h, 16));
        for (let i = states.length; i < Number(f); i++) states.push(states[i - 1]);
        states.push(state);
    }
    if (!r.done) console.log(`  (MesenCE stopped at frame ${states.length})`);
    const rooms: [number, number][] = [];
    states.forEach((s, f) => { if (f && s[0] !== rooms.at(-1)?.[0]) rooms.push([s[0], f]); });
    return { at: (f) => states[Math.min(f, states.length - 1)], rooms, end: states.length };
}

const base = Uint8Array.from(readFileSync(path));
const two: Uint8Array = buildPartyRom(base, withRuleSet(readSetup(null), 'vanilla'), null, ASM).rom;
const FIELDS = ['room', 'leader', 'Boy x', 'Boy y', 'Dog x', 'Dog y', 'Boy flags', 'Dog flags', 'Boy HP', 'Dog HP', 'dice'];
const hex = (n: number): string => '$' + n.toString(16).toUpperCase();
const vanilla = await play(base);
const roomsOf = (r: Run): string => r.rooms.map(([room, f]) => `${hex(room)}@${f}`).join(' ');
console.log(`vanilla, ${vanilla.end} frames: ${roomsOf(vanilla)}`);
for (const kind of option('roms', 'two,late').split(',')) {
    const run = kind === 'two' ? await play(two) : await play(base, 1), end = Math.min(run.end, vanilla.end);
    console.log(`${kind === 'two' ? 'two-player ROM, port 2 empty' : 'vanilla, input one frame late'}, ${run.end} frames: ${roomsOf(run)}`);
    FIELDS.forEach((name, i) => {
        for (let f = 0; f < end; f++) if (run.at(f)[i] !== vanilla.at(f)[i]) { console.log(`  ${name}: first apart at frame ${f} (room ${hex(vanilla.at(f)[0])}): ${hex(run.at(f)[i])}, vanilla ${hex(vanilla.at(f)[i])}`); return; }
        console.log(`  ${name}: the same all the way`);
    });
    const same = run.rooms.map(([r]) => r).join() === vanilla.rooms.map(([r]) => r).join();
    console.log(`  rooms: ${same ? 'the same, in the same order; frames later or earlier: ' + run.rooms.map(([, f], i) => f - vanilla.rooms[i][1]).join(' ') : 'NOT the same'}`);
}
