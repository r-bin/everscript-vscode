// Does two players feel like one? Plays the same input script on vanilla and on the two-player ROM and compares what stood in the
// game after each event: a room change, a script or text, a ring opened, turned or closed, a character held or freed, HP, a mark.
//
//   npm run build:ts && npm run govern -- -- node tools/2p/compare.mts [--pair a|b] [--scripts walk,heal] [--emulator snes9x|mesen]
//       [--jobs 2] [--pics <dir outside the repo>] [--delays 0,1,5,13,31] [--json <file>]
//
// Pairs   a  vanilla · the two-player ROM with one pad: nobody joined, so everything must be vanilla's
//         b  vanilla steered as the Dog (Select first) · the two-player ROM where pad 1's Select hands the Boy to the AI and
//            player 2 steers the Dog: the same party, the same input, on pad 2
//            The rule set keeps the camera on the Boy (owner's decision), vanilla's follows the Dog: this build has "Camera: Auto", so
//            that the pictures can be compared. Scenes still name the Boy as *active* in it, and the leader (the Dog) in vanilla
//            (two-player-mode.md, "Who is active"): who stands where after a door or in a scene differs for that reason.
// Without --pair both run. Scripts: scripts.mts. Emulators: play.mts; verdicts are MesenCE's, our snes9x core is the quick look.
//
// What counts as a difference. Two runs of vanilla differ as well: the dice (RNG), who wanders where, a flower's animation. So each
// ROM plays each script once per --delays (idle frames before it starts), and only what no vanilla run had is told:
//   DIFFERS    vanilla always had one value, the two-player ROM never had it
//   sometimes  vanilla always had one value, some two-player runs had another
//   outside    vanilla had several, no two-player run had one of them (the weakest: few runs, many dice)
// Places have 3 px of room, times 3 frames; the clocks a save keeps are left out. Pictures: the pixels no vanilla run with
// the same camera showed there, against the same count between those. Exit code 1 when something is told.
//
// snes9x reports pad 2 as plugged in whatever we do (no call unplugs it), so pair a gets a ROM whose test for two pads always answers
// "one": the branch a console with one pad takes. MesenCE runs the ROM as built, with port 2 empty.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { playMesen, playSnes9x } from './play.mts';
import type { Job, Moment, Played, Step, Watch } from './play.mts';
import { BOY, DOG, RING_PTR, SCRIPTS } from './scripts.mts';
import type { Script } from './scripts.mts';

const require = createRequire(import.meta.url);
const { buildPartyRom, MASK } = require('../../dist/games/evermore/party-tab/model/rom');
const { readSetup, vanillaSetup, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
const { decodePng, encodePng } = require('../../dist/platform/png');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();

const args = process.argv.slice(2);
const option = (name: string, or: string): string => { const i = args.indexOf('--' + name); return i < 0 ? or : args[i + 1] ?? or; };
const emulator = option('emulator', 'snes9x'), pics = option('pics', ''), json = option('json', '');
const jobs = emulator === 'mesen' ? 1 : Math.min(Number(option('jobs', '2')), cpus().length);
const delays = option('delays', '0,1,5,13,31').split(',').map(Number);
const pairs = option('pair', 'a,b').split(',') as ('a' | 'b')[];
const wanted = option('scripts', SCRIPTS.map((s) => s.name).join(',')).split(',');
for (const w of wanted) if (!SCRIPTS.some((s) => s.name === w)) throw new Error(`no script ${w}: ${SCRIPTS.map((s) => s.name).join(', ')}`);

// ── What is watched and what is compared ──
const WATCH: Watch[] = [
    { name: 'room', at: 0x0adb, mask: 0xffff }, { name: 'leader', at: 0x0f42, mask: 0xffff }, { name: 'ring', at: RING_PTR, mask: 0xffff }, { name: 'text', at: 0x1436, mask: 0xffff },
    { name: 'the Boy held', at: BOY + 0x10, mask: 0x21 }, { name: 'the Dog held', at: DOG + 0x10, mask: 0x21 },
    { name: "the Boy's HP", at: BOY + 0x2a, mask: 0xffff }, { name: "the Dog's HP", at: DOG + 0x2a, mask: 0xffff },
];
/** An event's name without a number the dice decide. */
const plain = (event: string): string => event.replace(/(HP)=.*/, '$1');
/** The blocks a save slot keeps ($8D:B323): all progress. */
const SAVED: [at: number, length: number][] = [[0x0aba, 0x65], [0x2f52, 0xa2], [0x2258, 0x92], [0x22ff, 0x5c], [0x2361, 0x2c], [0x2513, 0x20]];
/** BG1's scroll, the camera as the picture has it. */
const CAMERA = 0x010e;
const RANGES: [at: number, length: number][] = [...SAVED, [CAMERA, 4], [0x0a26, 0x94], [BOY, 0xae], [DOG, 0xae], [0x0f42, 2], [0x0adb, 2]];
const SAVED_NAMES: [at: number, length: number, name: string][] = [[0x0aba, 2, 'weapon in hand'], [0x0abe, 8, 'armour worn'], [0x0ac6, 12, 'money'], [0x0ad2, 9, 'alchemy ring'], [0x0add, 44, 'weapon levels'],
    [0x2258, 5, 'formulas known'], [0x22ff, 22, 'ingredients'], [0x2315, 8, 'consumables'], [0x231d, 40, 'armour owned'], [0x2f52, 70, 'formula progress'], [0x2f98, 70, 'formula levels']];

/** The room (a field of its own), the field clock and the market's start on it: a frame's difference is not a difference. */
const CLOCKS = [0x0adb, 0x0adc, 0x0b19, 0x0b1a, 0x0b1b, 0x0b1c, 0x2513, 0x2514];

/** The bits of +$10 that come and go while the AI walks its character ($0040, and $0800 on its partner's trail). */
const WALKING = 0x0840;
interface Field { name: string; read: (m: Moment) => number[]; room?: number }
const at = (m: Moment, a: number, n = 2): number[] => { const i = RANGES.findIndex(([from, length]) => a >= from && a + n <= from + length); return m.wram[i].slice(a - RANGES[i][0], a - RANGES[i][0] + n); };
const word = (m: Moment, a: number): number => { const [lo, hi] = at(m, a); return lo | hi << 8; };
const FIELDS: Field[] = [
    { name: 'room', read: (m) => [word(m, 0x0adb)] }, { name: 'leader', read: (m) => [word(m, 0x0f42)] }, { name: 'camera', read: (m) => [word(m, CAMERA), word(m, CAMERA + 2)], room: 8 },
    ...([['the Boy', BOY, 0x0a26], ['the Dog', DOG, 0x0a70]] as const).flatMap(([who, e, stats]): Field[] => [
        { name: `${who}: place`, read: (m) => [word(m, e + 0x1a), word(m, e + 0x1c)], room: 3 },
        { name: `${who}: facing`, read: (m) => [word(m, e + 0x22)] }, { name: `${who}: flags`, read: (m) => [word(m, e + 0x10) & ~WALKING] },
        { name: `${who}: doing (+$16)`, read: (m) => [word(m, e + 0x16)] }, { name: `${who}: HP`, read: (m) => [word(m, e + 0x2a)] }, { name: `${who}: charge`, read: (m) => [word(m, e + 0x2e)], room: 24 },
        { name: `${who}: stats record`, read: (m) => at(m, stats, 0x4a) },
    ]),
    ...SAVED_NAMES.map(([a, n, name]): Field => ({ name, read: (m) => at(m, a, n) })),
    // The rest of what a save keeps, byte by byte: story flags and counters.
    ...SAVED.flatMap(([a, n]) => Array.from({ length: n }, (_, i) => a + i)).filter((a) => !CLOCKS.includes(a) && !SAVED_NAMES.some(([b, n]) => a >= b && a < b + n))
        .map((a): Field => ({ name: `saved $${a.toString(16).toUpperCase().padStart(4, '0')}`, read: (m) => at(m, a, 1) })),
];

// ── ROMs ──
const path = require('../../dist/games').romPath('evermore');
if (!path) { console.log('2P compare: no Evermore ROM'); process.exit(0); }
const base = Uint8Array.from(readFileSync(path)), work = mkdtempSync(join(tmpdir(), '2p-compare-'));
/** `%pads_both`'s test (and #$0101 : cmp #$0101 : bne) made to fail always. */
function onePad(rom: Uint8Array): Uint8Array {
    const out = Buffer.from(rom), test = Buffer.from('af164000290101c90101', 'hex');
    let i = out.indexOf(test), n = 0;
    for (; i >= 0; i = out.indexOf(test, i + 1), n++) out.writeUInt16LE(0xffff, i + 8);
    if (n !== 2) throw new Error(`the test for two pads: ${n} places, not 2 (snes.asm, pads_both)`);
    return out;
}
const roms = new Map<string, string>();
/** `dog`: player 2 steers the Dog. `alone`: nobody joined; `aloneCore`: the same with the test for two pads answered by us. */
type Kind = 'vanilla' | 'dog' | 'alone' | 'aloneCore';
function romOf(kind: Kind, act: number): string {
    const key = `${kind}-${act}`;
    if (!roms.has(key)) {
        const two = withRuleSet(readSetup(null), 'vanilla');
        const rom = buildPartyRom(base, kind === 'vanilla' ? vanillaSetup() : kind === 'dog' ? { ...two, camera: 'auto' } : two, act, ASM).rom;
        writeFileSync(join(work, key + '.sfc'), kind === 'aloneCore' ? onePad(rom) : rom);
        roms.set(key, join(work, key + '.sfc'));
    }
    return roms.get(key)!;
}

// ── Playing ──
/** The starts give control before this frame, and the AI has not walked anybody away yet: both ROMs begin with the party on one spot. */
const BOOT = 680;
const play = emulator === 'mesen' ? playMesen : playSnes9x;
function jobOf(script: Script, pair: 'a' | 'b', two: boolean, delay: number): Job {
    const boy = pair === 'a', steps: Step[] = [
        ...(boy ? [] : [{ do: 'hold', pad: MASK.select, frames: 5, one: true }, { do: 'hold', pad: 0, frames: 12 }] as Step[]),
        { do: 'mark', name: 'start' }, { do: 'hold', pad: 0, frames: 14 },
        ...script.steps({ who: boy ? BOY : DOG, boy })];
    return { rom: romOf(!two ? 'vanilla' : !boy ? 'dog' : emulator === 'snes9x' ? 'aloneCore' : 'alone', script.act), steps, watch: WATCH, ranges: RANGES,
        actPort: two && !boy ? 2 : 1, secondPad: two && !boy, boot: BOOT, delay, settle: 12, limit: 6000 };
}

// ── Comparing ──
/** A moment from "start" on by each of its events, counted: "ring=7c8", "ring=0 (2)". */
function byEvent(p: Played): Map<string, Moment> {
    const out = new Map<string, Moment>(), count = new Map<string, number>();
    const start = p.moments.findIndex((m) => m.events.includes('start'));
    for (const m of p.moments.slice(start)) for (const e of m.events.map(plain)) { const n = (count.get(e) ?? 0) + 1; count.set(e, n); out.set(n > 1 ? `${e} (${n})` : e, m); }
    return out;
}
const show = (v: number[]): string => (v.length > 4 ? v.map((b) => b.toString(16).padStart(2, '0')).join('') : v.map((n) => (n > 0x0fff ? '$' + n.toString(16).toUpperCase() : n)).join(','));
const near = (v: number[], w: number[], room = 0): boolean => v.length === w.length && v.every((n, i) => Math.abs(n - w[i]) <= room);
/** The bytes of `v` no vanilla value has at their place, for the long fields. */
const told = (v: number[], seen: number[][]): string => (v.length <= 4 ? `${show(v)}, vanilla ${[...new Set(seen.map(show))].join(' / ')}`
    : v.map((b, i) => ({ b, i })).filter(({ b, i }) => !seen.some((w) => w[i] === b)).map(({ b, i }) => `+$${i.toString(16)}: ${b}, vanilla ${[...new Set(seen.map((w) => w[i]))].join('/')}`).join('; '));

const pixels = new Map<string, Uint32Array>();
function picture(hex: string): Uint32Array {
    if (!pixels.has(hex)) { const { rgba } = decodePng(Buffer.from(hex, 'hex')); pixels.set(hex, new Uint32Array(Uint8Array.from(rgba).buffer)); }
    return pixels.get(hex)!;
}
/** The pixels of `p` that none of `others` has. */
const alien = (p: Uint32Array, others: Uint32Array[]): boolean[] => Array.from(p, (v, i) => !others.some((o) => o[i] === v));
const total = (mask: boolean[]): number => mask.reduce((n, b) => n + Number(b), 0);

const fileOf = (script: Script, pair: string, event: string): string => `${emulator}-${pair}-${script.name}-${event.replace(/[^\w]+/g, '_')}`;

interface Finding { script: string; pair: string; event: string; what: string; kind: 'DIFFERS' | 'sometimes' | 'outside'; detail: string }
/** How sure a difference is: `n` of `all` two-player runs had it; `one`: vanilla always had one value. */
const kindOf = (n: number, all: number, one: boolean): Finding['kind'] => (n < all ? 'sometimes' : one ? 'DIFFERS' : 'outside');
function compare(script: Script, pair: 'a' | 'b', vanilla: Played[], two: Played[]): Finding[] {
    const out: Finding[] = [], add = (event: string, what: string, kind: Finding['kind'], detail: string) => out.push({ script: script.name, pair, event, what, kind, detail });
    // Steps that did not get where they should, and the order of events.
    const missed = new Set(vanilla.map((p) => p.missed.join(',')));
    const other = two.map((p) => p.missed.join(',')).filter((m) => !missed.has(m));
    if (other.length) add('-', 'steps missed', kindOf(other.length, two.length, missed.size === 1), `${[...new Set(other)].map((m) => m || 'none').join(' / ')}, vanilla ${[...missed].map((m) => m || 'none').join(' / ')}`);
    for (const p of [...vanilla, ...two]) if (p.stopped) add('-', 'the run stopped', 'DIFFERS', `${vanilla.includes(p) ? 'vanilla' : 'two players'}: ${p.stopped}`);
    const own = vanilla.map(byEvent), theirs = two.map(byEvent);
    const always = [...own[0].keys()].filter((k) => own.every((m) => m.has(k)));
    for (const k of always) { const n = theirs.filter((m) => !m.has(k)).length; if (n) add(k, 'event', kindOf(n, two.length, true), `did not come in ${n} of ${two.length} runs`); }
    for (const k of theirs[0].keys()) if (theirs.every((m) => m.has(k)) && own.every((m) => !m.has(k))) {
        add(k, 'event', 'DIFFERS', 'came, in vanilla never');
        if (pics) writeFileSync(join(pics, `${fileOf(script, pair, k)}-two-only.png`), Buffer.from(theirs[0].get(k)!.shot, 'hex'));
    }
    // What stood in the game then. A field told once is not told again until it changes back or to something else.
    const last = new Map<string, string>();
    let before: string | null = null, lastPicture = 0;
    const uncompared: string[] = [];
    for (const k of always) {
        const theirsHere = theirs.flatMap((m) => m.get(k) ?? []), ownHere = own.map((m) => m.get(k)!);
        if (!theirsHere.length) continue;
        for (const f of FIELDS) {
            const seen = ownHere.map(f.read), got = theirsHere.map(f.read);
            const inside = (v: number[]) => f.room ? v.every((n, i) => n >= Math.min(...seen.map((w) => w[i])) - f.room! && n <= Math.max(...seen.map((w) => w[i])) + f.room!) : v.length > 4 ? v.every((b, i) => seen.some((w) => w[i] === b)) : seen.some((w) => near(v, w));
            const out = got.filter((v) => !inside(v)), one = seen.every((w) => near(w, seen[0], f.room));
            const text = out.length === got.length || (one && out.length) ? told(out[0], seen) : '';
            if (text && last.get(f.name) !== text) add(k, f.name, kindOf(out.length, got.length, one), text);
            last.set(f.name, text);
        }
        if (before) {
            const gap = (maps: Map<string, Moment>[]) => maps.filter((m) => m.has(k) && m.has(before!)).map((m) => m.get(k)!.frame - m.get(before!)!.frame), seen = gap(own), got = gap(theirs);
            const lo = Math.min(...seen), hi = Math.max(...seen);
            if (got.length && got.every((n) => n < lo - 3 || n > hi + 3)) add(k, `frames since "${before}"`, hi - lo <= 3 ? 'DIFFERS' : 'outside', `${[...new Set(got)].join(' / ')}, vanilla ${lo === hi ? lo : `${lo}-${hi}`}`);
        }
        before = k;
        // A picture is compared with vanilla's of the same camera, and told when it differs by more or less than the last one.
        const camera = FIELDS.find((f) => f.name === 'camera')!.read, same = (a: Moment, b: Moment) => near(camera(a), camera(b));
        const pairOf = theirsHere.map((m) => ownHere.filter((o) => same(m, o))), pick = pairOf.reduce((best, o, i) => (o.length > pairOf[best].length ? i : best), 0);
        if (pairOf[pick].length < 2) { uncompared.push(k); continue; }
        const pic = pairOf[pick].map((m) => picture(m.shot)), noise = Math.max(...pic.map((p, i) => total(alien(p, pic.filter((_, j) => j !== i)))));
        const shown = theirsHere.filter((m) => same(m, pairOf[pick][0])), masks = shown.map((m) => alien(picture(m.shot), pic)), least = masks.reduce((a, b) => (total(b) < total(a) ? b : a)), n = total(least);
        const big = n > 1.5 * noise + 40, news = big && Math.abs(n - lastPicture) > 0.2 * lastPicture;
        lastPicture = big ? n : 0;
        if (news) {
            add(k, 'picture', noise || pic.length < ownHere.length ? 'outside' : 'DIFFERS', `${n} pixels none of ${pic.length} vanilla runs with this camera showed (between those: up to ${noise})`);
            if (pics) {
                const name = fileOf(script, pair, k), best = shown[masks.indexOf(least)], { width, height, rgba } = decodePng(Buffer.from(best.shot, 'hex'));
                writeFileSync(join(pics, name + '-vanilla.png'), Buffer.from(pairOf[pick][0].shot, 'hex')); writeFileSync(join(pics, name + '-two.png'), Buffer.from(best.shot, 'hex'));
                const marked = Uint8Array.from(rgba); least.forEach((b, i) => { for (let c = 0; c < 3; c++) marked[4 * i + c] = b ? (c === 0 ? 255 : 0) : marked[4 * i + c] >> 2; });
                writeFileSync(join(pics, name + '-diff.png'), encodePng(width, height, marked));
            }
        }
    }
    if (uncompared.length) console.log(`  (${pair} ${script.name}: no picture compared after ${uncompared.join(', ')}: no two vanilla runs had the camera of one of ours)`);
    return out;
}

// ── The run ──
try {
    if (pics) mkdirSync(pics, { recursive: true });
    const started = Date.now(), seconds = () => ((Date.now() - started) / 1000).toFixed(0);
    const queue = pairs.flatMap((pair) => SCRIPTS.filter((s) => wanted.includes(s.name)).map((script) => {
        const plays = [false, true].flatMap((two) => delays.map((delay) => ({ two, delay })));
        return { pair, script, plays, played: new Array<Played>(plays.length), left: plays.length };
    }));
    const runs = queue.flatMap((q) => q.plays.map((_, i) => ({ q, i })));
    const findings: Finding[] = [];
    console.log(`2P compare on ${emulator}: ${queue.length} scripts, ${runs.length} runs`);
    await Promise.all(Array.from({ length: jobs }, async () => {
        for (let r = runs.shift(); r; r = runs.shift()) {
            const { q, i } = r;
            q.played[i] = await play(jobOf(q.script, q.pair, q.plays[i].two, q.plays[i].delay));
            if (--q.left) continue;
            const found = compare(q.script, q.pair, q.played.filter((_, k) => !q.plays[k].two), q.played.filter((_, k) => q.plays[k].two));
            pixels.clear();
            findings.push(...found);
            console.log(`${found.length ? '✗' : '✓'} ${q.pair} ${q.script.name}: ${q.script.about}${found.length ? '' : ` — the same at ${byEvent(q.played[0]).size} events`} (${seconds()} s)`);
            for (const f of found) console.log(`    ${f.kind.padEnd(9)}  after "${f.event}": ${f.what}: ${f.detail}`);
        }
    }));
    if (json) writeFileSync(json, JSON.stringify(findings, null, 1));
    console.log(`${findings.length} differences in ${seconds()} s`);
    process.exitCode = findings.length ? 1 : 0;
} finally { rmSync(work, { recursive: true, force: true }); }
