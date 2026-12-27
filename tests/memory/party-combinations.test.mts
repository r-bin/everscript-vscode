// Every combination of the two-player parts and switches (two-players.asm) assembles, and a part left out leaves nothing behind.
// Thousands of builds: SHARDS threads share them (default 2), every combination in exactly one; the main thread checks none was left out.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const { selectBlocks, assembleSource } = require('../../dist/games/evermore/party-tab/model/patch');
const { PARTS, PART_ABOUT, SWITCHES } = require('../../dist/games/evermore/party-tab/model/two-players');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();

const tables = ['LAYOUT_CHANGED', 'LAYOUT', 'RING_RULE', 'PARTNER_RING', 'LOOT_RULE', 'CAMERA_BUTTON', 'AI_BUTTON', 'SECOND_COLORS_BY_FORM', 'SECOND_COLORS'];
const mark: Record<string, string> = { LEASH: 'on_screen', LAYOUT: 'layout_in', PARTNER: 'PARTNER_RING', LOOT: 'LOOT_RULE', CAMERA: 'camera_buttons', CAMERA_BETWEEN: 'camera_both', LOOTER_BENDS_DOWN: 'operand_boy_opener', RINGS: 'ring_request', SECOND_BOY_WEAPON: 'second_boy_arms', SECOND_BOY_COLORS: 'arms_palette', SECOND_BOY_PAINT: 'second_boy_colors', SECOND_BOY_CASTS: 'second_boy_casts', OWN_THINGS: 'second_put', OWN_ALCHEMY_RING: 'alchemy_put', OWN_FORMULA_LEVELS: 'dw FORMULA_PROGRESS', OWN_INGREDIENTS: 'dw INGREDIENTS', OWN_CONSUMABLES: 'dw CONSUMABLES', SECOND_BOY_RING: 'ring_anchor', SECOND_BOY_TALKS: 'script_equal', SECOND_BOY_GAME_OVER: 'second_boy_dies', OWN_WEAPON: 'ring_pick', OWN_LEVELS: 'second_kill', OWN_ARMOUR: 'armour_sum', OWN_MONEY: 'kill_money', KILLER_PAID: 'spell_hit', SECOND_BOY_SCREENS: 'stats_page_open' };
const core: string[] = SWITCHES.map((s: { id: string }) => s.id);
// What two-players.asm asserts: a switch some other one needs.
const valid = (on: Set<string>) => (!on.has('PARTNER') || on.has('OWN_RINGS')) && (!on.has('LOOTER_BENDS_DOWN') || on.has('LOOT')) && ((!on.has('LOOT') && !on.has('LOOT_HANDOVER')) || on.has('OWN_SCRIPTS')) && (!on.has('P2_STEP_ON') || on.has('OWN_SCRIPTS'))
    && (!on.has('SECOND_BOY_COLORS') || on.has('SECOND_BOY_WEAPON')) && (!on.has('SECOND_BOY_PAINT') || on.has('SECOND_BOY_COLORS')) && (!on.has('SECOND_BOY_CASTS') || on.has('SECOND_BOY_RING'))
    && (!on.has('SECOND_BOY_RING') || on.has('OWN_RINGS')) && (!on.has('OWN_THINGS') || (on.has('OWN_RINGS') && on.has('OWN_SCRIPTS')))
    && (!on.has('SECOND_BOY_TALKS') || on.has('OWN_SCRIPTS')) && ((!on.has('OWN_WEAPON') && !on.has('OWN_LEVELS')) || on.has('SECOND_BOY_WEAPON')) && (!on.has('KILLER_PAID') || on.has('OWN_MONEY'))
    && ((!on.has('CAMERA_BETWEEN') && !on.has('CAMERA')) || on.has('CAMERA_BOY')) && (!on.has('SECOND_BOY_SCREENS') || (on.has('OWN_RINGS') && on.has('SECOND_BOY_WEAPON')));
// The two boys' Own parts, who gets a kill's money, the menu screens and the camera between both ride on the others' bits (2^20 builds would take hours), so that every pair of them still meets every other part.
// OWN_THINGS is no choice: it is on with any of them. The camera only with CAMERA_BOY and a kill's money only with OWN_MONEY, which they need.
const riders: string[] = PARTS.filter((p: string) => (p.startsWith('OWN_') && p !== 'OWN_THINGS') || ['KILLER_PAID', 'SECOND_BOY_PAINT', 'SECOND_BOY_SCREENS', 'SECOND_BOY_GAME_OVER', 'CAMERA_BETWEEN'].includes(p));
const parts: string[] = PARTS.filter((p: string) => !riders.includes(p) && p !== 'OWN_THINGS'), bit = (m: number, i: number) => (m >> i) & 1;
const bags = (m: number) => { const on = riders.filter((_, k) => bit(m, k) ^ bit(m, (k + 4) % parts.length)).filter((p, _, all) => (p !== 'CAMERA_BETWEEN' || bit(m, parts.indexOf('CAMERA_BOY'))) && (p !== 'KILLER_PAID' || all.includes('OWN_MONEY')) && (p !== 'SECOND_BOY_PAINT' || (bit(m, parts.indexOf('SECOND_BOY_COLORS')) && bit(m, parts.indexOf('SECOND_BOY_WEAPON')))));
    return on.some((p) => p.startsWith('OWN_')) ? ['OWN_THINGS', ...on] : on; };
// A game name's address, asked for once: the index behind it is a file, and each build asks for the same names.
const known = new Map<string, number | undefined>();
const game = (name: string) => { if (!known.has(name)) known.set(name, ASM.game(name)); return known.get(name); };
const build = (on: Set<string>) => {
    const text: string = selectBlocks(ASM.twoPlayers, on), symbols = new Map<string, number>([...ASM.shared, ['PARTNER_NONE', 0], ['PARTNER_WHO_PRESSED', 1], ['PARTNER_STEERS', 2]]);
    tables.forEach((name, i) => symbols.set(name, 0x819c00 + 16 * i));
    assembleSource('two-players.asm', text, 0x819d00, symbols, game, ASM.library);
    return text;
};
const marks = Object.entries(mark).map(([part, name]) => [part, name, new RegExp(`\\b${name}\\b`)] as const);

// What each switch says it needs, in its text of the export ("needs !A and !B"), and what those need.
const about: Record<string, string> = { ...PART_ABOUT, ...Object.fromEntries(SWITCHES.map((s: { id: string; about: string }) => [s.id, s.about])) };
const needs = (id: string, on = new Set<string>()): Set<string> => {
    if (on.has(id)) return on;
    on.add(id);
    for (const [, list] of about[id].matchAll(/needs ((?:!\w+(?:, and |, | and )?)+)/g)) for (const [, need] of list.matchAll(/!(\w+)/g)) if (need in about) needs(need, on);
    return on;
};

/** The valid combinations, in one order: each switch alone with only what its text says it needs, every choice of parts with all switches on, then every choice of switches with all parts in. */
function* combinations(): Generator<{ on: Set<string>; marked: boolean }> {
    for (const id of Object.keys(about)) {
        const on = needs(id);
        assert.ok(valid(on), `${id} names every switch it needs`);
        yield { on, marked: true };
    }
    for (let m = 0; m < 1 << parts.length; m++) {
        const on = new Set<string>([...core, ...parts.filter((_: string, i: number) => m & (1 << i)), ...bags(m)]);
        if (valid(on)) yield { on, marked: true };
    }
    for (let m = 0; m < 1 << core.length; m++) {
        const on = new Set<string>([...core.filter((_, i) => m & (1 << i)), ...PARTS]);
        if (valid(on)) yield { on, marked: false };
    }
}

if (isMainThread) {
    const shards = Number(process.env.SHARDS || 2), started = Date.now();
    const built = await Promise.all(Array.from({ length: shards }, (_, shard) => new Promise<number>((done, fail) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { shard, shards } });
        let count = 0;
        worker.on('message', (n) => { count = n; });
        worker.on('error', fail);
        worker.on('exit', () => done(count));
    })));
    const all = [...combinations()].length;
    assert.strictEqual(built.reduce((a, n) => a + n, 0), all, 'every combination was built');
    console.log(`  ✓ all ${all} combinations assemble (${shards} shards, ${((Date.now() - started) / 1000).toFixed(1)} s)`);
} else {
    let n = 0, count = 0;
    for (const { on, marked } of combinations()) {
        if (n++ % workerData.shards !== workerData.shard) continue;
        const text = build(on);
        if (marked) for (const [part, name, seen] of marks) if (!on.has(part)) assert.ok(!seen.test(text), `${name} without ${part}`);
        count++;
    }
    parentPort!.postMessage(count);
}
