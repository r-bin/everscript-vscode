// The two emulators of tools/2p/compare.mts. Each plays a job (a ROM and steps) and returns what happened in the game.
// A step waits for a state of the game, not for a frame, so a ROM that runs a few cycles slower still does the same things.
// playSnes9x: our bundled core, in a process of its own (this file run with a job on stdin). playMesen: MesenCE's test runner,
// where the same steps run in Lua (its scripts cannot be driven from outside).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInThisContext } from 'node:vm';
import { findMesen } from '../open-evermore/mesen.mts';

const require = createRequire(import.meta.url);
/** `read(at) & mask` equals `value`, or does not (`not`). Addresses are offsets in $7E:0000. */
export interface Cond { at: number; mask: number; value: number; not?: boolean }
/** One step. `pad` is the acting player's; `one` means pad 1 whoever acts: the switch of
 *  characters, and the partner's ring, which the partner steers (two-player-mode.md, "How it plays"). `max` frames, then the step counts as missed. */
export type Step =
    | { do: 'hold'; pad: number; frames: number; one?: boolean }
    | { do: 'until'; is: Cond; pad?: number; max: number }
    | { do: 'taps'; is: Cond; pad: number; max: number; one?: boolean }     // presses `pad` again and again (4 frames down, 36 up) until it holds
    | { do: 'walk'; who: number; x: number; y: number; max: number }
    | { do: 'place'; who: number; x: number; y: number }
    | { do: 'write'; at: number; value: number; mask: number }
    | { do: 'mark'; name: string };
/** A word whose changes are the game's events. */
export interface Watch { name: string; at: number; mask: number }
export interface Job { rom: string; steps: Step[]; watch: Watch[]; ranges: [at: number, length: number][]; actPort: 1 | 2; secondPad: boolean; boot: number; delay: number; settle: number; limit: number }
/** What stood in the game `settle` frames after its last event: the events of that moment, the WRAM asked for, the picture. */
export interface Moment { events: string[]; frame: number; wram: number[][]; shot: string }
export interface Played { moments: Moment[]; missed: number[]; frames: number; stopped?: string }

const CORE = join(import.meta.dirname, '../../src/core/emulator/core/snes9x2005-wasm/snes9x_2005.js');
const WALK = { right: 0x0100, left: 0x0200, down: 0x0400, up: 0x0800 };

/** Plays the job in this process (one core per process). */
async function snes9x(job: Job): Promise<Played> {
    const g = globalThis as any;
    const core: any = await new Promise((done) => {
        g.Module = { locateFile: (f: string) => join(dirname(CORE), f), onRuntimeInitialized: () => done(g.Module) };
        g.require = require; g.__dirname = dirname(CORE); g.__filename = CORE;
        runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
    });
    const { encodePng } = require('../../dist/platform/png');
    const byte = (a: number): number => core.readMemory(0x7e0000 + a), word = (a: number) => byte(a) | byte(a + 1) << 8;
    const rom = readFileSync(job.rom), p = core._my_malloc(rom.length);
    g.HEAPU8.set(rom, p); core._startWithRom(p, rom.length, 44100); core._my_free(p);
    const shot = (): string => {
        const screen = new Uint8Array(g.HEAPU8.buffer, core._getScreenBuffer(), 512 * 448 * 4), pixels = new Uint8Array(256 * 224 * 4);
        for (let y = 0; y < 224; y++) for (let x = 0; x < 256; x++) pixels.set(screen.subarray(y * 4096 + x * 8, y * 4096 + x * 8 + 4), y * 1024 + x * 4);
        return Buffer.from(encodePng(256, 224, pixels)).toString('hex');
    };
    const out: Played = { moments: [], missed: [], frames: 0 };
    let frame = 0, step = 0, left = -1, events: string[] = [], quiet = 0;
    const seen = job.watch.map(() => -1);
    const holds = (c: Cond) => ((word(c.at) & c.mask) === c.value) !== !!c.not;
    /** The acting pad's and pad 1's buttons for the next frame; steps that take no time run at once. */
    const next = (): [number, number] | null => {
        for (; step < job.steps.length; step++, left = -1) {
            const s = job.steps[step];
            if (s.do === 'place') { for (const [f, v] of [[0x1a, s.x], [0x1c, s.y]]) { core._writeMemory(0x7e0000 + s.who + f, v & 0xff); core._writeMemory(0x7e0001 + s.who + f, v >> 8); } continue; }
            if (s.do === 'write') { const v = (word(s.at) & ~s.mask) | s.value; core._writeMemory(0x7e0000 + s.at, v & 0xff); core._writeMemory(0x7e0001 + s.at, v >> 8); continue; }
            if (s.do === 'mark') { events.push(s.name); quiet = 0; continue; }
            if (left < 0) left = s.do === 'hold' ? s.frames : s.max;
            let pad = s.do === 'walk' ? 0 : s.pad ?? 0;
            if ((s.do === 'until' || (s.do === 'taps' && (s.max - left) % 40 === 0)) && holds(s.is)) continue;
            if (s.do === 'taps' && (s.max - left) % 40 >= 4) pad = 0;
            if (s.do === 'walk') {
                const dx = s.x - word(s.who + 0x1a), dy = s.y - word(s.who + 0x1c);
                pad = Math.abs(dx) > 2 ? (dx > 0 ? WALK.right : WALK.left) : Math.abs(dy) > 2 ? (dy > 0 ? WALK.down : WALK.up) : 0;
                if (!pad) continue;
            }
            if (left-- > 0) return 'one' in s && s.one ? [0, pad] : [pad, 0];
            if (s.do !== 'hold') out.missed.push(step);
        }
        return null;
    };
    for (; frame < job.limit; frame++) {
        let act = 0, one = 0;
        if (frame >= job.boot + job.delay) {
            const pads = next();
            if (!pads && !events.length) break;
            [act, one] = pads ?? [0, 0];
        }
        core._setJoypadInput(job.actPort === 1 ? act | one : one);
        if (job.secondPad) core._setJoypadInput2(job.actPort === 2 ? act : 0);
        core._mainLoop();
        if (frame < job.boot + job.delay - 1) continue;
        job.watch.forEach((w, i) => {
            const v = word(w.at) & w.mask;
            if (v !== seen[i]) { if (seen[i] >= 0) { events.push(`${w.name}=${v.toString(16)}`); quiet = 0; } seen[i] = v; }
        });
        if (events.length && ++quiet >= job.settle) {
            out.moments.push({ events, frame, wram: job.ranges.map(([a, n]) => Array.from({ length: n }, (_, i) => byte(a + i))), shot: shot() });
            events = []; quiet = 0;
        }
    }
    out.frames = frame;
    if (frame >= job.limit) out.stopped = `at the limit of ${job.limit} frames, in step ${step}`;
    return out;
}

/** The same steps in Lua. Kept beside `snes9x` above on purpose: a change to one is a change to both. */
function lua(job: Job): string {
    const value = (v: unknown): string => Array.isArray(v) ? `{${v.map(value).join(',')}}` : v && typeof v === 'object'
        ? `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `["${k}"]=${value(x)}`).join(',')}}` : JSON.stringify(v);
    return `local job = ${value({ ...job, rom: undefined })}
local names = {{0x8000,"b"},{0x4000,"y"},{0x2000,"select"},{0x1000,"start"},{0x0800,"up"},{0x0400,"down"},{0x0200,"left"},{0x0100,"right"},{0x80,"a"},{0x40,"x"},{0x20,"l"},{0x10,"r"}}
local ram = emu.memType.snesWorkRam
local function byte(a) return emu.read(a, ram, false) end
local function word(a) return byte(a) + 256 * byte(a + 1) end
local function put(a, v) emu.write(a, v & 0xff, ram) emu.write(a + 1, (v >> 8) & 0xff, ram) end
local function hex(s) return (s:gsub(".", function(c) return string.format("%02x", c:byte()) end)) end
local frame, step, left, events, quiet, act, one, seen = 0, 1, -1, {}, 0, 0, 0, {}
local function holds(c) return ((word(c.at) & c.mask) == c.value) ~= (c["not"] == true) end
local function next_pads()
  while step <= #job.steps do
    local s, done, pad = job.steps[step], false, nil
    if s["do"] == "place" then put(s.who + 0x1a, s.x) put(s.who + 0x1c, s.y) done = true
    elseif s["do"] == "write" then put(s.at, (word(s.at) & ~s.mask & 0xffff) | s.value) done = true
    elseif s["do"] == "mark" then events[#events + 1] = s.name quiet = 0 done = true
    else
      if left < 0 then left = s["do"] == "hold" and s.frames or s.max end
      pad = s.pad or 0
      local at = s.max and (s.max - left) % 40 or 0
      if (s["do"] == "until" or (s["do"] == "taps" and at == 0)) and holds(s.is) then done = true end
      if s["do"] == "taps" and at >= 4 then pad = 0 end
      if s["do"] == "walk" then
        local dx, dy = s.x - word(s.who + 0x1a), s.y - word(s.who + 0x1c)
        if math.abs(dx) > 2 then pad = dx > 0 and ${WALK.right} or ${WALK.left} elseif math.abs(dy) > 2 then pad = dy > 0 and ${WALK.down} or ${WALK.up} else done = true end
      end
      if not done then
        left = left - 1
        if left >= 0 then if s.one then return 0, pad end return pad, 0 end
        if s["do"] ~= "hold" then print("MISSED " .. (step - 1)) end
      end
    end
    step = step + 1 left = -1
  end
  return nil
end
local function input(v) local t = {} for _, b in ipairs(names) do t[b[2]] = (v & b[1]) ~= 0 end return t end
emu.addEventCallback(function()
  emu.setInput(input(job.actPort == 1 and (act | one) or one), 0)
  if job.secondPad then emu.setInput(input(job.actPort == 2 and act or 0), 0, 1) end
end, emu.eventType.inputPolled)
emu.addEventCallback(function()
  local from = job.boot + job.delay
  if frame >= from - 1 then
    for i, w in ipairs(job.watch) do
      local v = word(w.at) & w.mask
      if v ~= seen[i] then if seen[i] then events[#events + 1] = string.format("%s=%x", w.name, v) quiet = 0 end seen[i] = v end
    end
    if #events > 0 then quiet = quiet + 1 end
    if quiet >= job.settle then
      local parts = {}
      for _, r in ipairs(job.ranges) do local t = {} for i = 0, r[2] - 1 do t[#t + 1] = string.format("%02x", byte(r[1] + i)) end parts[#parts + 1] = table.concat(t) end
      print("MOMENT " .. frame .. " " .. table.concat(parts, ",") .. " " .. hex(emu.takeScreenshot()) .. " " .. table.concat(events, "|"))
      events = {} quiet = 0
    end
  end
  frame = frame + 1
  if frame >= from then
    local a, b = next_pads()
    if a == nil and #events == 0 then print("DONE " .. frame) emu.stop(0) return end
    act, one = a or 0, b or 0
  end
  if frame >= job.limit then print("LIMIT " .. frame .. " " .. (step - 1)) emu.stop(0) end
end, emu.eventType.endFrame)
`;
}

/** Runs a program, stdin given, killed at `ms`; its stdout. */
function program(cmd: string, args: string[], stdin: string, cwd: string, ms: number): Promise<string> {
    return new Promise((resolve, reject) => {
        const child = spawn(cmd, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] }), out: Buffer[] = [], err: Buffer[] = [];
        let left = ms / 1000; // counted in ticks: the heat governor stops this process too, and that time is not the child's
        const timer = setInterval(() => { if (--left <= 0) { clearInterval(timer); child.kill('SIGKILL'); reject(new Error(`${cmd}: killed after ${ms / 1000} s`)); } }, 1000);
        child.stdout.on('data', (d) => out.push(d)); child.stderr.on('data', (d) => err.push(d));
        child.on('close', () => { clearInterval(timer); const text = Buffer.concat(out).toString(); if (text) resolve(text); else reject(new Error(Buffer.concat(err).toString() || `${cmd}: no output`)); });
        child.stdin.end(stdin);
    });
}

export const playSnes9x = async (job: Job): Promise<Played> => JSON.parse(await program(process.execPath, [import.meta.filename], JSON.stringify(job), process.cwd(), 120_000));

/** MesenCE stops a test after about 100 s of its own. The ROM has a name of its own in a new folder: battery RAM is kept per name. */
export async function playMesen(job: Job): Promise<Played> {
    const mesen = findMesen();
    if (!mesen) throw new Error('MesenCE is not installed (MESEN=<path>)');
    const dir = mkdtempSync(join(tmpdir(), '2p-mesen-'));
    try {
        const rom = join(dir, `2p-compare-${process.pid}-${Date.now()}.sfc`), script = join(dir, 'play.lua');
        writeFileSync(rom, readFileSync(job.rom)); writeFileSync(script, lua(job));
        const args = ['--testrunner', rom, script, '--snes.ramPowerOnState=AllZeros', ...(job.secondPad ? ['--snes.port2.type=SnesController'] : ['--snes.port2.type=None'])];
        const played: Played = { moments: [], missed: [], frames: 0, stopped: 'MesenCE ended early' };
        for (const line of (await program(mesen, args, '', dir, 110_000)).split(/\r?\n/)) {
            const [kind, a, wram, shot, ...rest] = line.split(' ');
            if (kind === 'MOMENT') played.moments.push({ frame: Number(a), wram: wram.split(',').map((h) => [...Buffer.from(h, 'hex')]), shot, events: rest.join(' ').split('|') });
            else if (kind === 'MISSED') played.missed.push(Number(a));
            else if (kind === 'DONE') { played.frames = Number(a); played.stopped = undefined; } else if (kind === 'LIMIT') { played.frames = Number(a); played.stopped = `at the limit of ${a} frames, in step ${wram}`; }
            else if (/error/i.test(line)) played.stopped = line;
        }
        return played;
    } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] === import.meta.filename) {
    const played = await snes9x(JSON.parse(readFileSync(0, 'utf8')));
    process.stdout.write(JSON.stringify(played), () => process.exit(0));
}
