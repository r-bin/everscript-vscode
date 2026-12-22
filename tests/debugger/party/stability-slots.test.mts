// MesenCE: the script allocator with its 20 slots nearly or fully taken (docs/2p/why-soe102-crashes.md), vanilla against
// the two-player ROM (SLOT_LIMIT). Brian's room with N scripts that sleep; one of them then starts one more, in each way
// the game does: another script (opcode $07), a call (opcode $29), an event script (opcode $3F -> launch_trigger_script,
// the way of B, doors, talks and hits). MesenCE because our snes9x core runs past STP.
//   npm run govern -- -- node tests/debugger/party/stability-slots.test.mts   (about a minute)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { findMesen, runMesenScript } from '../../../tools/open-evermore/mesen.mts';

const require = createRequire(import.meta.url);
const path = require('../../../dist/games').romPath('evermore'), mesen = findMesen();
const { buildPartyRom } = require('../../../dist/games/evermore/party-tab/model/rom');
const { readSetup, withRuleSet } = require('../../../dist/games/evermore/party-tab/model/setup');
const ASM = require('../../../dist/games/evermore/party-tab/host').partyAsm();

/** WRAM the game leaves alone, above what the two-player code uses: the scene's words. */
const COMMAND = 0xfd00, TICKS = 0xfd02, STARTED = 0xfd04, ENDED = 0xfd06, LEAVE = 0xfd08;
const INTRO = 0x92e0ca, INTRO_END = 0x92e3ad, ENTER_BRIAN = 0x928084, SCRIPTS = 0x928000;
const START = 1, CALL = 2, EVENT = 3;

/** Writes the scene: power-on goes to Brian's room, where `sleepers` scripts run; COMMAND makes one of them start one more. */
function scene(rom: Uint8Array, sleepers: number): Uint8Array {
    const out = Uint8Array.from(rom), at = (bus: number) => bus & 0x3fffff;
    const lo = (v: number) => [v & 0xff, v >> 8 & 0xff], ptr = (bus: number) => [...lo(bus - SCRIPTS), (bus - SCRIPTS) >> 16];
    const variable = (a: number) => lo(a - 0x2258), read = (a: number) => [0x09, ...variable(a)];
    const add1 = (a: number) => [0x18, ...variable(a), ...read(a), 0x29, 0x31, 0x9a];
    const jump = (from: number, to: number) => [0x04, ...lo(to - (from + 3))];
    const when = (a: number, value: number, body: number[]) => [0x09, ...read(a), 0x29, 0x30 + value, 0xa2, ...lo(body.length), ...body];
    let pc = INTRO + 5;                                     // after the load_map
    const put = (bytes: number[]) => { const here = pc; assert.ok(pc + bytes.length <= INTRO_END); out.set(bytes, at(pc)); pc += bytes.length; return here; };
    out.set([0x22, 0x17, 0x28, 0x15, 0x00], at(INTRO));     // load_map Brian's room
    const extra = put([...add1(STARTED), 0x3b, 0x82, 30, ...add1(ENDED), 0x00]);
    const extraPointer = put(ptr(extra));
    // sleep 4; leave when asked to; again
    const sleeperBody = [0x3b, 0xb4, ...when(LEAVE, 1, [0x18, ...variable(LEAVE), 0xb0, 0x00])];
    const sleeper = pc; put([...sleeperBody, ...jump(sleeper + sleeperBody.length, sleeper)]);
    const event = extraPointer - SCRIPTS - (out[at(SCRIPTS)] | out[at(SCRIPTS) + 1] << 8) & 0xffff;   // a trigger id that names our pointer
    const done = [0x18, ...variable(COMMAND), 0xb0];
    const enter = pc;
    put([0xc1, 0x26, ...Array(sleepers - 1).fill([0x07, ...ptr(sleeper)]).flat()]);
    const watch = pc, watchBody = [
        0x3b, 0xb1, ...add1(TICKS),
        ...when(COMMAND, START, [...done, 0x07, ...ptr(extra)]),
        ...when(COMMAND, CALL, [...done, 0x29, ...ptr(extra)]),
        ...when(COMMAND, EVENT, [...done, 0x3f, 0xd0, ...lo(0x0400), ...lo(event)]),
    ];
    put([...watchBody, ...jump(watch + watchBody.length, watch)]);
    out.set(ptr(enter), at(ENTER_BRIAN));
    return out;
}

/** Each command at its frame; prints the run list's faults, the scene's words and where the CPU stopped. */
const lua = (commands: [frame: number, address: number, value: number][], frames: number) => `
local W = emu.memType.snesWorkRam
local function w(a) return emu.read(a, W) + 256 * emu.read(a + 1, W) end
local todo = {${commands.map((c) => `{${c.join(',')}}`).join(',')}}
local n, peak, stop, twice, dead, past, x0 = 0, 0, 0, 0, 0, 0, 0
for _, a in ipairs({0x8CE8BC, 0x80885E, 0x80885F}) do
  emu.addMemoryCallback(function() if stop == 0 then stop = a; print(string.format('STOP %06X %d', a, n)) end end, emu.callbackType.exec, a)
end
emu.addEventCallback(function() emu.setInput({ right = n >= ${frames - 60} }, 0) end, emu.eventType.inputPolled)
emu.addEventCallback(function()
  n = n + 1
  for _, c in ipairs(todo) do if c[1] == n then emu.write(c[2], c[3], W); emu.write(c[2] + 1, 0, W) end end
  if n > 600 then
    local seen, count = {}, 0
    for i = 0, 40, 2 do
      local s = w(0x2F28 + i)
      if s == 0 then break end
      count = count + 1
      if seen[s] then twice = twice + 1 end
      seen[s] = true
      if s >= 0x2F28 then past = past + 1 elseif w(s + 3) == 0 then dead = dead + 1 end
    end
    if count > peak then peak = count end
  end
  if n == ${frames - 60} then x0 = w(0x4EA3) end
  if n == ${frames} then
    print(string.format('RESULT {"room":%d,"peak":%d,"ticks":%d,"started":%d,"ended":%d,"twice":%d,"dead":%d,"past":%d,"stop":%d,"walked":%d,"p2":%d}', w(0x0ADB), peak, w(${TICKS}), w(${STARTED}), w(${ENDED}), twice, dead, past, stop, w(0x4EA3) - x0, w(0xAE0C)))
    emu.stop(0)
  end
end, emu.eventType.endFrame)
`;

interface Result { room: number; peak: number; ticks: number; started: number; ended: number; twice: number; dead: number; past: number; stop: number; walked: number; p2: number }

async function main(): Promise<void> {
    if (!path || !mesen) { console.log(`Script slots: no ${path ? 'MesenCE' : 'Evermore ROM'} — skipped`); return; }
    const vanilla = Uint8Array.from(readFileSync(path));
    const two: Uint8Array = buildPartyRom(vanilla, withRuleSet(readSetup(null), 'vanilla'), 1, ASM).rom;
    const play = async (rom: Uint8Array, n: number, commands: [number, number, number][]): Promise<Result> => {
        const frames = 1000;
        const r = await runMesenScript({ mesen: mesen!, rom: scene(rom, n), lua: lua(commands, frames), tag: `slots-${n}`, timeoutMs: 60_000, args: ['--snes.port2.type=SnesController'] });
        const line = r.stdout.split('\n').find((l) => l.startsWith('RESULT '));
        assert.ok(line, `no result: ${r.stdout.slice(-400)} ${r.stderr.slice(-400)}`);
        return JSON.parse(line.slice(7));
    };
    const each: [number, number, number][] = [[660, COMMAND, START], [740, COMMAND, CALL], [820, COMMAND, EVENT]];
    for (const n of [15, 16, 19]) for (const [name, rom] of [['vanilla', vanilla], ['two players', two]] as const) {
        const r = await play(rom, n, each);
        console.log(`  ${name}, ${n} asleep: ${JSON.stringify(r)}`);
        assert.deepStrictEqual([r.room, r.peak, r.started, r.ended, r.twice, r.dead, r.past, r.stop], [0x15, n + 1, 3, 3, 0, 0, 0, 0], `${name}, ${n}: each one more runs and ends`);
        assert.ok(r.walked > 40, 'the Boy walks');
    }
    // All 20 taken: what vanilla does with each, and that ours refuses it and goes on; then a slot is freed and one more starts again.
    for (const [kind, name] of [[START, 'start'], [CALL, 'call'], [EVENT, 'event']] as const) {
        const v = await play(vanilla, 20, [[660, COMMAND, kind]]);
        console.log(`  vanilla, 20 asleep, ${name}: ${JSON.stringify(v)}`);
        assert.ok(v.past > 0, 'vanilla runs a script past its last slot');
        const r = await play(two, 20, [[660, COMMAND, kind], [700, LEAVE, 1], [760, COMMAND, kind]]);
        console.log(`  two players, 20 asleep, ${name}: ${JSON.stringify(r)}`);
        assert.deepStrictEqual([r.room, r.peak, r.started, r.ended, r.twice, r.dead, r.past, r.stop], [0x15, 20, 1, 1, 0, 0, 0, 0], `${name}: refused while full, started once a slot is free`);
        assert.ok(r.ticks > 100 && r.walked > 40, 'the script that asked goes on, the Boy walks');
        assert.strictEqual(r.p2, 0x4f37, 'player 2 is in');
    }
    console.log('Script slots: a script starts only in a free slot');
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
