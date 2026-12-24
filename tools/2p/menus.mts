// Whose things does a menu show, in MesenCE with both pads? The cases of tests/debugger/party/menus-content.test.mts and
// menus-dog-first.test.mts (our snes9x core) again in the reference emulator: every way in, whose rings come up, which pad steers; X inside a menu;
// a weapon picked by the other player; the pages. Needs an Evermore ROM and MesenCE (MESEN=<path>).
//
//   npm run build:ts && npm run govern -- -- node tools/2p/menus.mts [--emulator mesen|snes9x] [--jobs 2] [--pics <dir outside the repo>]
//
// Each job is one ROM and its cases one after another. A case waits a fixed time after a button, as the tests do. Exit code 1 when a case is wrong.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playMesen, playSnes9x } from './play.mts';
import type { Moment, Step } from './play.mts';
import { RING_PTR } from './scripts.mts';

const require = createRequire(import.meta.url);
const { buildPartyRom, MASK } = require('../../dist/games/evermore/party-tab/model/rom');
const { PRESETS } = require('../../dist/games/evermore/party-tab/model/setup');
const { SECOND_RAM, TWO_PLAYERS_RAM } = require('../../dist/games/evermore/party-tab/model/two-players');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();

const args = process.argv.slice(2);
const option = (name: string, or: string): string => { const i = args.indexOf('--' + name); return i < 0 ? or : args[i + 1] ?? or; };
const play = option('emulator', 'mesen') === 'mesen' ? playMesen : playSnes9x, pics = option('pics', ''), jobs = Math.min(2, Number(option('jobs', '2')));
const path = require('../../dist/games').romPath('evermore');
if (!path) { console.log('2P menus: no Evermore ROM'); process.exit(0); }
const base = Uint8Array.from(readFileSync(path)), work = mkdtempSync(join(tmpdir(), '2p-menus-'));

// ── What is read ──
const UP = 0x0800, RIGHT = 0x0100, NO_DAMAGE = 2, BOY = 0x4e89, DOG = 0x4f37;
const WEAPON = 0x0aba, SPEAR = 0x12, BONE = 0x02, HEAL = 36, FLASH = 30;
/** The rings by their buffers, all in one block; the items the two boys are told apart by (menus-bench.mts). */
const WEAPONS = 0x7a4, ITEMS = 0x7c8, ALCHEMY = 0x7ec, OPTIONS = 0x810, DOG_OPTIONS = 0x834, BLOCK = 0x858 - WEAPONS, PETAL_ITEM = 0x8e, WEAPON_ITEM = 0x26, HEAL_ITEM = 0x4a, FLASH_ITEM = 0x52;
const RANGES: [number, number][] = [[RING_PTR, 2], [TWO_PLAYERS_RAM.ctx, 2], [WEAPONS, BLOCK], [WEAPON, 2], [SECOND_RAM.weapon, 2]];
const pair = (b: number[], i = 0): number => b[i] | b[i + 1] << 8;
const ringOf = (m: Moment) => {
    const at = pair(m.wram[0]), block = m.wram[2], from = at - WEAPONS;
    if (from < 0 || from >= BLOCK) return { at, items: [], chosen: -1 };
    const items = Array.from({ length: Math.min(16, pair(block, from)) }, (_, i) => pair(block, from + 4 + 2 * i));
    return { at, items, chosen: items[pair(block, from + 2)] };
};
const steers = (m: Moment): number => pair(m.wram[1]) / 2;
/** Whose menu four moments of it, one per ring, show. */
function whose(moments: Moment[]): string {
    const rings = new Map(moments.map((m) => { const r = ringOf(m); return [r.at, r]; }));
    if (rings.has(DOG_OPTIONS)) return rings.size === 1 ? 'dog' : 'dog and boy';
    const [weapon, alchemy, item] = [rings.get(WEAPONS)?.chosen, rings.get(ALCHEMY)?.items.join(), rings.get(ITEMS)?.items[0]];
    if (rings.size !== 4) return `${rings.size} rings`;
    if (weapon === WEAPON_ITEM + SPEAR && alchemy === String(FLASH_ITEM) && item === PETAL_ITEM) return 'first';
    if (weapon === WEAPON_ITEM + BONE && alchemy === String(HEAL_ITEM) && item !== PETAL_ITEM) return 'second';
    return `mixed: weapon ${weapon}, formulas ${alchemy}, item ${item}`;
}

// ── Steps ──
const wait = (frames: number): Step => ({ do: 'hold', pad: 0, frames });
const press = (player: number, pad: number, after = 45): Step[] => [{ do: 'hold', pad, frames: 5, one: player === 1 }, wait(after)];
const write = (at: number, value: number, mask = 0xffff): Step => ({ do: 'write', at, value, mask });
const mark = (name: string): Step[] => [{ do: 'mark', name }, wait(8)];
const bytes = (at: number, all: number[]): Step[] => all.map((v, i) => write(at + i, v, 0xff));
/** The two boys' different things, as the tests give them. */
const THINGS: Step[] = [
    write(0x2441, SPEAR), write(WEAPON, SPEAR), write(SECOND_RAM.weapon, BONE),
    ...bytes(0x0ad2, [...Array(8).fill(0xff), FLASH]), ...bytes(SECOND_RAM.ring, [...Array(8).fill(0xff), HEAL]),
    ...bytes(0x2315, [5, 0, 0, 0, 0, 0, 0, 0]), ...bytes(SECOND_RAM.bag + 22, [0, 0, 0, 7, 0, 0, 0, 0]),
    ...bytes(0x22ff, Array(22).fill(20)), ...bytes(SECOND_RAM.bag, Array(22).fill(20)),
    write(BOY + 0x10, 0, NO_DAMAGE), write(DOG + 0x10, 0, NO_DAMAGE), wait(30)];
/** Reads the open menu ring by ring under `name`, turned by `player`. */
const read = (name: string, player: number): Step[] => [0, 1, 2, 3].flatMap((i) => [...mark(`${name}#${i}`), ...press(player, UP)]);

/** A case: its steps, and what its moments must tell. */
interface Case { name: string; steps: Step[]; told: (at: (suffix: string) => Moment) => string; want: string }
const all = (at: (s: string) => Moment, name = ''): Moment[] => [0, 1, 2, 3].map((i) => at(`${name}#${i}`));
/** `player` presses `pad`: whose menu and who steers it (0: both, the AI plays one); `away`: that player's character is the AI's for it. */
const ask = (name: string, player: number, pad: number, who: string, by: number, away = 0): Case => ({
    name, want: `${who}, ${by}`, told: (at) => `${whose(all(at))}, ${steers(at('#0'))}`,
    steps: [...(away ? press(away, MASK.select, 40) : []), ...press(player, pad, 80), ...read(name, by || player), ...press(by || player, MASK.y, 80), ...(away ? press(away, MASK.select, 40) : [])],
});
const waysIn = (rule: string, one: string, two: string): Case[] => (rule === 'handOver' ? [
    ask("player 1's Y", 1, MASK.y, one, 1), ask("player 2's Y", 2, MASK.y, two, 2),
    ask("player 1's X", 1, MASK.x, two, 2), ask("player 2's X", 2, MASK.x, one, 1),
    ask("player 1's X, partner the AI's", 1, MASK.x, two, 0, 2), ask("player 2's X, partner the AI's", 2, MASK.x, one, 2, 1),
] : [ask("player 1's X", 1, MASK.x, two, 1), ask("player 2's X", 2, MASK.x, one, 2)]);

/** X inside player 1's menu, and back. */
const inside = (rule: string): Case => {
    const by = rule === 'steer' ? 1 : 2, name = 'X inside';
    return { name, want: `second, ${by}; first, 1`, told: (at) => `${whose(all(at, ':in'))}, ${steers(at(':in#0'))}; ${whose(all(at, ':back'))}, ${steers(at(':back#0'))}`,
        steps: [...press(1, MASK.y, 80), ...press(1, MASK.x, 80), ...read(name + ':in', by), ...press(by, MASK.x, 80), ...read(name + ':back', 1), ...press(1, MASK.y, 80)] };
};
/** Turns the open ring until `is`, at most 16 presses. */
const until = (player: number, at: number, value: number, pad: number): Step => ({ do: 'taps', is: { at, mask: 0xffff, value }, pad, max: 16 * 40, one: player === 1 });
const page: Case = {
    // One Y leaves the page and the menu.
    name: 'stats page', want: "the second boy's from either pad, not the first's",
    told: (at) => (at(':his').shot === at(':picked').shot && at(':his').shot !== at(':mine').shot ? "the second boy's from either pad, not the first's" : 'other pictures'),
    steps: ([[1, MASK.y, 'mine'], [2, MASK.y, 'his'], [1, MASK.x, 'picked']] as const).flatMap(([player, pad, which]) => [
        ...press(player, pad, 80), until(player, RING_PTR, OPTIONS, UP), wait(40), ...press(player, MASK.b, 140), ...mark(`stats page:${which}`), ...press(player, MASK.y, 150)]),
};
/** Player 1 picks the weapon right of the second boy's own. */
const weapon: Case = {
    name: 'weapon', want: `first ${SPEAR}, second another`,
    told: (at) => { const m = at(':after'), his = pair(m.wram[4]); return `first ${pair(m.wram[3])}, second ${his !== BONE && his !== SPEAR ? 'another' : his}`; },
    steps: [...press(1, MASK.x, 80), until(1, RING_PTR, WEAPONS, UP), wait(40), ...press(1, RIGHT, 40), ...press(1, MASK.b, 30), ...press(1, MASK.b, 80), ...mark('weapon:after')],
};

interface Play { name: string; id: string; rule: string; rings?: string; dogFirst?: boolean; cases: Case[] }
const PLAYS: Play[] = [
    ...[['coop', 'dog'], ['creatures', 'dog'], ['boys', 'second']].flatMap(([id, two]) => ['handOver', 'steer'].map((rule): Play => ({ name: `${id}, ${rule}`, id, rule, cases: waysIn(rule, 'first', two) }))),
    ...['handOver', 'steer'].map((rule): Play => ({ name: `coop, player 1 on the Dog, ${rule}`, id: 'coop', rule, dogFirst: true, cases: waysIn(rule, 'dog', 'first') })),
    ...[['coop', 'dog', 'first'], ['boys', 'second', 'second']].flatMap(([id, player, everyone]) => [['player', player], ['everyone', everyone]].map(([rings, two]): Play =>
        ({ name: `${id}, rings ${rings}`, id, rule: 'handOver', rings, cases: [ask("player 2's Y", 2, MASK.y, two, 2)] }))),
    { name: 'boys, inside, handOver', id: 'boys', rule: 'handOver', cases: [inside('handOver')] },
    { name: 'boys, inside and picks, steer', id: 'boys', rule: 'steer', cases: [inside('steer'), page, weapon] },
];

let wrong = 0, played = 0;
async function run(p: Play): Promise<void> {
    const setup = PRESETS.find((s: { id: string }) => s.id === p.id).make();
    Object.assign(setup.rules, { partner: p.rule, rings: p.rings ?? 'role' });
    if (p.dogFirst) setup.members.reverse();
    const rom = join(work, `${p.name.replace(/\W+/g, '-')}.sfc`);
    writeFileSync(rom, buildPartyRom(base, { ...setup, ruleSet: 'custom' }, 1, ASM).rom);
    const out = await play({ rom, steps: [...THINGS, ...p.cases.flatMap((c) => c.steps)], watch: [], ranges: RANGES, actPort: 2, secondPad: true, boot: 820, delay: 0, settle: 4, limit: 9000 });
    if (out.stopped) { wrong++; console.log(`  ✗ ${p.name}: ${out.stopped}`); }
    for (const c of p.cases) {
        const at = (suffix: string): Moment => { const m = out.moments.find((n) => n.events.includes(c.name + suffix)); if (!m) throw new Error(`no moment ${c.name}${suffix}`); return m; };
        let told: string;
        try { told = c.told(at); } catch (e) { told = (e as Error).message; }
        played++;
        if (told !== c.want) wrong++;
        console.log(`  ${told === c.want ? '✓' : '✗'} ${p.name}: ${c.name}: ${told}${told === c.want ? '' : ` (wanted ${c.want})`}`);
    }
    if (pics) for (const m of out.moments) writeFileSync(join(pics, `${p.name}-${m.events[0]}.png`.replace(/[^\w.-]+/g, '-')), Buffer.from(m.shot, 'hex'));
}
try {
    const queue = [...PLAYS];
    await Promise.all(Array.from({ length: jobs }, async () => { for (let p = queue.shift(); p; p = queue.shift()) await run(p); }));
} finally { rmSync(work, { recursive: true, force: true }); }
console.log(`2P menus: ${played} cases in ${PLAYS.length} games, ${wrong} wrong`);
process.exitCode = wrong ? 1 : 0;
