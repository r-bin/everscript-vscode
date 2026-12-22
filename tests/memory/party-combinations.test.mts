// Every combination of the two-player parts and switches (two-players.asm) assembles, and a part left out leaves nothing behind.
// Thousands of builds: SHARDS threads share them (default 2), every combination in exactly one; the main thread checks none was left out.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const { selectBlocks, assembleSource } = require('../../dist/games/evermore/party-tab/model/patch');
const { PARTS, SWITCHES } = require('../../dist/games/evermore/party-tab/model/two-players');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();

const tables = ['LAYOUT_CHANGED', 'LAYOUT', 'RING_RULE', 'PARTNER_RING', 'LOOT_RULE', 'CAMERA_BUTTON', 'AI_BUTTON'];
const mark: Record<string, string> = { LEASH: 'on_screen', LAYOUT: 'layout_in', PARTNER: 'PARTNER_RING', LOOT: 'LOOT_RULE', CAMERA: 'take_camera', CAMERA_BETWEEN: 'camera_both', TWO_BOYS: 'operand_boy', RINGS: 'ring_request', SECOND_BOY_WEAPON: 'second_boy_arms', SECOND_BOY_COLORS: 'SPRITE_SLOT_DOG', SECOND_BOY_CASTS: 'second_boy_casts', OWN_ALCHEMY_RING: 'second_ring_byte', OWN_INGREDIENTS: 'BAG_FROM = INGREDIENTS', OWN_CONSUMABLES: 'BAG_TO = CONSUMABLES\\+CONSUMABLE_COUNT', SECOND_BOY_RING: 'ring_anchor', OWN_WEAPON: 'ring_pick', SECOND_BOY_SCREENS: 'stats_page_open' };
const core: string[] = SWITCHES.map((s: { id: string }) => s.id);
// What two-players.asm asserts: a switch some other one needs.
const valid = (on: Set<string>) => (!on.has('PARTNER') || on.has('RINGS')) && (!on.has('TWO_BOYS') || on.has('LOOT')) && (!on.has('P2_STEP_ON') || on.has('OWN_SCRIPTS'))
    && (!on.has('SECOND_BOY_COLORS') || on.has('SECOND_BOY_WEAPON')) && (!on.has('SECOND_BOY_CASTS') || on.has('OWN_RINGS'))
    && ['OWN_ALCHEMY_RING', 'OWN_INGREDIENTS', 'OWN_CONSUMABLES', 'SECOND_BOY_RING', 'OWN_WEAPON'].every((p) => !on.has(p) || on.has('OWN_RINGS'))
    && (!on.has('OWN_WEAPON') || on.has('SECOND_BOY_WEAPON')) && (!on.has('CAMERA_BETWEEN') || on.has('CAMERA_BOY'))
    && (!on.has('SECOND_BOY_SCREENS') || (on.has('OWN_RINGS') && on.has('SECOND_BOY_WEAPON')));
// The two bag parts, the own weapon, the menu screens and the camera between both ride on five of the others' bits (2^17 builds would take minutes):
// every pair of them still meets every other part. The camera only with CAMERA_BOY, which it needs.
const riders = ['OWN_INGREDIENTS', 'OWN_CONSUMABLES', 'OWN_WEAPON', 'SECOND_BOY_SCREENS', 'CAMERA_BETWEEN'];
const parts: string[] = PARTS.filter((p: string) => !riders.includes(p)), bit = (m: number, i: number) => (m >> i) & 1;
const bags = (m: number) => riders.filter((p, k) => bit(m, k) ^ bit(m, parts.length - 1 - k) && (p !== 'CAMERA_BETWEEN' || bit(m, parts.indexOf('CAMERA_BOY'))));
// A game name's address, asked for once: the index behind it is a file, and each build asks for the same names.
const known = new Map<string, number | undefined>();
const game = (name: string) => { if (!known.has(name)) known.set(name, ASM.game(name)); return known.get(name); };
const build = (on: Set<string>) => {
    const text: string = selectBlocks(ASM.twoPlayers, on), symbols = new Map<string, number>(ASM.shared);
    tables.forEach((name, i) => symbols.set(name, 0x819c00 + 16 * i));
    assembleSource('two-players.asm', text, 0x819d00, symbols, game, ASM.library);
    return text;
};
const marks = Object.entries(mark).map(([part, name]) => [part, name, new RegExp(`\\b${name}\\b`)] as const);

/** The valid combinations, in one order: every choice of parts with all switches on, then every choice of switches with all parts in. */
function* combinations(): Generator<{ on: Set<string>; marked: boolean }> {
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
