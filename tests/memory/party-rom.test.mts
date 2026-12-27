// ROM: what the Party tab writes into the user's Evermore ROM (party-tab/model/rom.ts).
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { PRESETS, vanillaSetup } = require('../../dist/games/evermore/party-tab/model/setup');
const { BUTTON_AT, buildPartyRom, RING_FLOW } = require('../../dist/games/evermore/party-tab/model/rom');
const { EMPTY_ROM } = require('../../dist/games/evermore/party-tab/model/patch');
const { readDogForms } = require('../../dist/games/evermore/sprites/dog-forms');
const { busU16 } = require('../../dist/platform');
const { ruleTables } = require('../../dist/games/evermore/party-tab/model/two-players');
const { MASK } = require('../../dist/games/evermore/party-tab/model/rom');
const { padsOf } = require('../../dist/games/evermore/emulator/second-pad');
const ASM = require('../../dist/games/evermore/party-tab/host').partyAsm();
// Two boys share everything here (the preset has it all apart); each test names what it wants apart.
const preset = (id: string) => ({ ...PRESETS.find((p: { id: string }) => p.id === id).make(), own: [] });
const path = require('../../dist/games').romPath('evermore');
const skip = path ? false : 'no Evermore ROM';
const rom: Uint8Array = path ? Uint8Array.from(readFileSync(path)) : new Uint8Array(0);
const setup = () => vanillaSetup();
const anims = (r: Uint8Array, form: number) => readDogForms(r)[form / 2 - 1].anims.map((a: { animRec: number }) => a.animRec);

test('the vanilla setup is the vanilla ROM, checksum included', { skip }, () => {
    assert.ok(Buffer.from(buildPartyRom(rom, setup(), null).rom).equals(Buffer.from(rom)));
});

test('the emulator sees from the ROM that it reads two controllers', { skip }, () => {
    assert.strictEqual(padsOf(rom), 1, 'vanilla');
    for (const p of PRESETS) {
        const s = p.make(), out: Uint8Array = buildPartyRom(rom, s, null, ASM).rom;
        assert.strictEqual(padsOf(out), Math.min(2, s.players), p.id);
        assert.strictEqual(padsOf(Buffer.concat([Buffer.alloc(512), out])), Math.min(2, s.players), `${p.id} with a copier header`);
    }
});

test('a build leaves its base ROM alone, also a Node Buffer as the host caches it', { skip }, () => {
    // Buffer.slice is a view: a Dog entry read with slice() and changed wrote two boys into the cached ROM,
    // so every later build, a Vanilla one too, still had them (v0.587.0).
    const base = readFileSync(path), before = Buffer.from(base);
    buildPartyRom(base, preset('boys'), 1, ASM);
    assert.ok(base.equals(before), 'the base ROM is unchanged');
    assert.deepStrictEqual(buildPartyRom(base, preset('coop'), 1, ASM).report.dogs, []);
});

test('a Dog per act: a creature, another form, and the stick wolf with Act 1', { skip }, () => {
    const s = setup();
    s.members[1].forms = ['dog:12', 'char:89', 'char:105', 'dog:8', 'dog:2'];
    const { rom: out, report } = buildPartyRom(rom, s, null);
    assert.deepStrictEqual(report.dogs, [0, 1, 4]); // char:105 stops the game, so Act 2 keeps its Dog
    const stand = busU16(rom, 0x8eb678 + 74 * 89 + 0x32);
    assert.strictEqual(anims(out, 2)[0], stand);
    assert.strictEqual(anims(out, 4)[0], stand);
    assert.deepStrictEqual(anims(out, 10), anims(rom, 12));
    assert.deepStrictEqual(anims(out, 12), anims(rom, 2)); // the vanilla wolf, not the raptor written over it
    assert.deepStrictEqual(anims(out, 6), anims(rom, 6));
});

test("the Boy's looks per act go into empty ROM, and only when an act has them", { skip }, () => {
    const s = setup();
    s.members[0].forms = ['boy', 'char:58', 'char:56', 'char:105', 'char:58'];
    const { rom: out, report } = buildPartyRom(rom, s, null, ASM), bad = busU16(rom, 0x8eb678 + 74 * 58 + 9);
    assert.deepStrictEqual(report.boys, [1, 2, 4]); // char:105 has no standing picture, so he stays himself
    assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6].map((k) => busU16(out, EMPTY_ROM.start + 2 * k)), [0, bad, bad, 0, 0, 0, bad]);
    const bodies = [0, 1, 2, 3, 4, 5, 6].map((k) => busU16(out, EMPTY_ROM.start + 14 + 2 * k));
    assert.deepStrictEqual(bodies.map(Boolean), [false, false, false, true, false, false, false]);
    assert.strictEqual(busU16(out, 0x810000 + bodies[3]), busU16(rom, 0x8eb678 + 74 * 56 + 9), "the Oglin's palette");
    // What BOY_RECOLORS claims: the record stands, walks, runs and swings as the Boy with the second weapon.
    const sword = 0xc40000 | busU16(rom, 0xc43874 + 2 * 2);
    for (let k = 0; k < 7; k++) assert.strictEqual(busU16(rom, 0x8eb678 + 74 * 58 + 0x32 + 2 * k), busU16(rom, sword + 8 + 2 * k));
});

test('buttons and rings go where the game reads them', { skip }, () => {
    const s = setup();
    s.members[0].buttons = { b: 'sniff', a: 'otherRing', y: 'run', x: 'attack', l: 'ownRing', r: 'ownRing', select: 'none', start: 'camera' };
    s.members[0].rings = ['items', 'alchemy'];
    const { rom: out, report } = buildPartyRom(rom, s, null), at = (a: number) => busU16(out, a);
    assert.deepStrictEqual([at(BUTTON_AT.attack), at(BUTTON_AT.run), at(BUTTON_AT.boyOwnRing), at(BUTTON_AT.boyOtherRing), at(BUTTON_AT.sniff), at(BUTTON_AT.control)],
        [0x0040, 0x4000, 0x0030, 0x0080, 0x8000, 0x1000]);
    assert.deepStrictEqual([0, 1, 2, 3, 4].map((k) => at(RING_FLOW.boy + 2 + 2 * k)), [6, 2, 6, 6, 8]);
    assert.deepStrictEqual(report.rings.sort(), ['options', 'weapons']);
    s.members[0].rings = [];
    assert.strictEqual(busU16(buildPartyRom(rom, s, null).rom, BUTTON_AT.boyOwnRing), 0);
});

test('every preset builds in every act; a ROM with other code there is refused', { skip }, () => {
    for (const p of PRESETS) for (let act = 0; act < 5; act++) {
        const { rom: out, report } = buildPartyRom(rom, p.make(), act, ASM);
        // The 4th MB (`withFourthMb`): two boys with everything apart for the code, a creature Dog for its standing animation (since v0.614.0).
        assert.strictEqual(out.length, p.id === 'boys' || p.id === 'creatures' ? 0x400000 : rom.length, p.id);
        assert.strictEqual(report.start?.act ?? 0, act);
    }
    const other = rom.slice();
    other[BUTTON_AT.sniff & 0x3fffff] ^= 1;
    assert.throws(() => buildPartyRom(other, setup(), null), /unchanged US ROM/);
});

test('two players: the hooks go in, and code somebody changed is refused', { skip }, () => {
    const { rom: out, report } = buildPartyRom(rom, preset('coop'), null, ASM);
    assert.strictEqual(report.players, 2);
    assert.strictEqual(out[0x00847a], 0x22, 'the pad read calls ours');
    const other = rom.slice();
    other[0x0fd05e] ^= 1;
    assert.throws(() => buildPartyRom(other, preset('coop'), null, ASM), /unchanged US ROM/);
});

// Words per character: player 1's Boy, player 1's Dog, player 2's Boy, player 2's Dog.
test('the rules: loot and rings by role, by player or for everyone', () => {
    const s = preset('coop'), BOY = 0x4e89, DOG = 0x4f37;
    const loot = (rule: string, setup = s) => ruleTables({ ...setup, rules: { ...setup.rules, loot: rule } }, MASK).LOOT_RULE;
    const own = (rule: string, setup = s) => ruleTables({ ...setup, rules: { ...setup.rules, rings: rule } }, MASK).RING_RULE.filter((_: number, i: number) => i % 2 === 0);
    assert.deepStrictEqual(loot('role'), [BOY, DOG, BOY, DOG]);
    assert.deepStrictEqual(loot('player'), [BOY, BOY, DOG, DOG]);
    assert.deepStrictEqual(loot('everyone'), [BOY, BOY, BOY, BOY]);
    assert.deepStrictEqual(own('role'), [2, 4, 2, 4]);
    assert.deepStrictEqual(own('player'), [2, 2, 4, 4]);
    assert.deepStrictEqual(own('everyone'), [2, 2, 2, 2]);
    const partner = (rule: string, rings = 'role', setup = s) => ruleTables({ ...setup, rules: { ...setup.rules, rings, partner: rule } }, MASK).PARTNER_RING;
    assert.deepStrictEqual(partner('handOver'), [2, 2, 2, 2]);
    assert.deepStrictEqual(partner('steer'), [1, 1, 1, 1]);
    assert.deepStrictEqual(partner('boyOnly'), [0, 1, 0, 1], "the Dog's player has the Boy's menu");
    assert.deepStrictEqual(partner('boyOnly', 'player'), [0, 0, 1, 1], "by player it is player 2 who lacks the Boy's");
    assert.deepStrictEqual(partner('nothing'), [0, 0, 0, 0]);
    const boys = preset('boys');
    assert.deepStrictEqual(partner('handOver', 'role', boys), [2, 2, 2, 2], 'two boys: as with a Dog, inside an open menu too');
    assert.deepStrictEqual(ruleTables({ ...boys, rules: { ...boys.rules, partner: 'handOver' } }, MASK).RING_RULE, [2, 4, 4, 2, 2, 4, 4, 2], "the Dog's request is the second boy's menu");
    assert.deepStrictEqual(loot('role', boys), [BOY, BOY, BOY, BOY], 'both are Boys');
    assert.deepStrictEqual(own('role', boys), [2, 4, 2, 4]);
    assert.deepStrictEqual(own('everyone', boys), [2, 4, 2, 4], 'each opens his own, whatever the rule');
});

// Every body the list offers, in one ROM per body; and the fullest setup: five of the largest with two players.
test('any character or Dog form can be the Boy, and five different ones fit with two players', { skip }, () => {
    const left: number[] = [];
    for (let id = 2; id < 142; id++) {
        const s = setup();
        s.members[0].forms[1] = 'char:' + id;
        if (!buildPartyRom(rom, s, null, ASM).report.boys.length) left.push(id);
    }
    console.log('left out: ' + left.join());
    const s = preset('coop');
    s.members[0].forms = ['char:56', 'char:51', 'char:89', 'char:101', 'dog:12'];
    const big = buildPartyRom(rom, s, null, ASM);
    assert.deepStrictEqual(big.report.boys, [0, 1, 2, 3, 4]);
    assert.strictEqual(big.rom.length, 0x400000, 'the only case that needs a 4th MB');
});

test("the build menu's starts and the cheat menu: with two players and a 4th MB of bodies, all fit", { skip }, () => {
    const { cheatMenu } = require('../../dist/games/evermore/play-start/host');
    const { CHEAT_MENU_AT } = require('../../dist/games/evermore/play-start');
    const s = preset('coop');
    s.members[0].forms = ['char:56', 'char:51', 'char:89', 'char:101', 'dog:12'];
    const { rom: out, report } = buildPartyRom(rom, s, 2, ASM, { pick: { start: 'brian', cheats: true, skipIntro: true }, cheats: cheatMenu() });
    assert.strictEqual(out.length, 0x400000);
    assert.deepStrictEqual([report.cheats, report.start], [true, { act: 2, room: 0x15 }]);
    assert.notStrictEqual(out[0x300000], 0x57, 'the bodies in the 4th MB stay');
    assert.notStrictEqual(out[CHEAT_MENU_AT & 0x3fffff], 0xff, 'the menu in its last bank');
    assert.ok(busU16(out, 0x928084) > 0xe0ca - 0x8000, 'Brian has an enter script, behind the start');
    for (const start of ['jungle', 'blimp', 'crustaciaWest', 'vanilla']) assert.doesNotThrow(() => buildPartyRom(rom, preset('creatures'), 1, ASM, { pick: { start, cheats: false, skipIntro: true }, cheats: null }), start);
    assert.doesNotThrow(() => buildPartyRom(rom, preset('creatures'), 1, ASM), "the act's own room (the emulator tests)");
    // God mode with two players also holds the Atlas glitch (its invincibility leaves the party targetable by magic); with one it does not.
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const god = (p: ReturnType<typeof preset>) => journaled(() => buildPartyRom(rom, p, 2, ASM, { pick: { start: 'brian', cheats: false, skipIntro: false, god: true }, cheats: cheatMenu() })).features.map((f: { id: string }) => f.id);
    assert.ok(god(preset('coop')).includes('HOLDS'), 'two players: God mode holds the Atlas glitch');
    assert.ok(!god(setup()).includes('HOLDS'), 'one player: God mode alone');
    // The kit's "no damage" is the friendly bit, which hides the party from Heal and Cure: two players with God mode go without it.
    const kitText = (p: ReturnType<typeof preset>, pick: object) => JSON.stringify(journaled(() => buildPartyRom(rom, p, 2, ASM, { pick: { start: 'brian', cheats: false, skipIntro: false, ...pick }, cheats: cheatMenu() })).pieces);
    assert.ok(kitText(preset('coop'), {}).includes('ATTR_INVINCIBLE'), 'the kit makes the party invincible');
    assert.ok(!kitText(preset('coop'), { god: true }).includes('ATTR_INVINCIBLE'), 'two players with God mode: no friendly bit');
    assert.ok(kitText(setup(), { god: true }).includes('ATTR_INVINCIBLE'), 'one player with God mode: the kit as before');
    const plain = buildPartyRom(rom, setup(), 1, ASM, { pick: { start: 'vanilla', cheats: false, skipIntro: false }, cheats: null }).rom;
    assert.ok(Buffer.from(plain).equals(Buffer.from(rom)), 'a new game without the extras is vanilla');
    // A host may keep a 4 MB ROM and build from it again (the World tab's seed): the build works on a copy.
    const { applyPlay } = require('../../dist/games/evermore/play-start');
    const seed = new Uint8Array(0x400000).fill(0xff); seed.set(rom);
    const pick = { start: 'vanilla', cheats: true, skipIntro: true, jaguar: true, atlas: true };
    const once = applyPlay(seed, pick, cheatMenu());
    assert.ok(Buffer.from(seed.subarray(0x3f0000)).every((b) => b === 0xff), 'the kept ROM is not changed');
    assert.ok(Buffer.from(applyPlay(seed, pick, cheatMenu())).equals(Buffer.from(once)), 'a second build from it is the same');
    const skip = buildPartyRom(rom, setup(), 1, ASM, { pick: { start: 'vanilla', cheats: false, skipIntro: true }, cheats: null }).rom;
    assert.deepStrictEqual([...skip.subarray(0x12e4ab, 0x12e4b1)], [0x08, 0x85, 0x92, 0x04, 0x00, 0x00], 'Start skips the intro: the no-save jump goes nowhere');
});

for (const [start, told] of [
    ['blimp', /\n    %set_flag\(PARTY_UNAVAILABLE, 0, 1\) +; the Dog unavailable[^\n]*\n    %call_id\(GLOBAL_WEST_ENTRANCE\) +;[^\n]*\n    %load_map\(1, 75, ROOM_BLIMP_SHORE\)/],
    ['crustaciaWest', /\n    %call_id\(GLOBAL_EAST_ENTRANCE\) +;[^\n]*\n    %load_map\(68, 68, ROOM_CRUSTACIA_WEST\)/],
] as const) test(`the Asar export of the start ${start} (its story state first) rebuilds it byte for byte`, { skip: skip || asarSkip() }, () => {
    const { spawnSync } = require('node:child_process');
    const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
    const { join } = require('node:path');
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(rom, preset('coop'), 2, ASM, { pick: { start, cheats: false, skipIntro: false }, cheats: null }));
    const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: rom, rom: out }, 'party');
    assert.match(files[0].text, told, 'the story state, then the room');
    const dir = mkdtempSync(join(require('node:os').tmpdir(), 'party-asar-'));
    try {
        for (const f of files) { require('node:fs').mkdirSync(require('node:path').dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f.text); }
        writeFileSync(join(dir, 'r.sfc'), rom);
        const r = spawnSync('asar', [join(dir, 'party.asm'), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 60_000 });
        assert.strictEqual(r.status, 0, r.stdout + r.stderr);
        assert.ok(readFileSync(join(dir, 'r.sfc')).equals(Buffer.from(out)), 'and it rebuilds the ROM');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the Asar export of the Start button's alchemy selection rebuilds it byte for byte; its switch off still assembles", { skip: skip || asarSkip() }, () => {
    const { spawnSync } = require('node:child_process');
    const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
    const { join } = require('node:path');
    const { cheatMenu } = require('../../dist/games/evermore/play-start/host');
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const pick = { start: 'brian', cheats: false, skipIntro: false, startAlchemy: true };
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(rom, preset('coop'), 2, ASM, { pick, cheats: cheatMenu() }));
    assert.ok(features.some((f: { id: string }) => f.id === 'START_ALCHEMY'), 'a switch of its own');
    const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: rom, rom: out }, 'party');
    assert.match(files[0].text, /\n    %select_alchemy\(\)\n    %end\(\)\n/, 'its script by macro');
    const apply = (edit: (t: string) => string) => {
        const dir = mkdtempSync(join(require('node:os').tmpdir(), 'party-asar-'));
        try {
            for (const f of files) { require('node:fs').mkdirSync(require('node:path').dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f === files[0] ? edit(f.text) : f.text); }
            writeFileSync(join(dir, 'r.sfc'), rom);
            const r = spawnSync('asar', [join(dir, 'party.asm'), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 60_000 });
            assert.strictEqual(r.status, 0, r.stdout + r.stderr);
            return readFileSync(join(dir, 'r.sfc'));
        } finally { rmSync(dir, { recursive: true, force: true }); }
    };
    assert.ok(apply((t) => t).equals(Buffer.from(out)), 'it rebuilds the ROM');
    const off = apply((t) => t.replace('!START_ALCHEMY = 1 ', '!START_ALCHEMY = 0 '));
    for (const at of [0x0fcd88, 0x0fcecc]) assert.strictEqual(off[at], rom[at], 'off: the control code as in the game');
});

test('the Asar export of a two-player build with bodies, the cheat menu and the holds rebuilds it byte for byte; each switch off still assembles', { skip: skip || asarSkip() }, () => {
    const { spawnSync } = require('node:child_process');
    const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
    const { dirname, join } = require('node:path');
    const { cheatMenu } = require('../../dist/games/evermore/play-start/host');
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const s = preset('coop');
    s.members[0].forms = ['char:56', 'char:51', 'char:89', 'char:101', 'dog:12'];
    const pick = { start: 'brian', cheats: true, skipIntro: true, jaguar: true, invincible: true, noclipL: true };
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(rom, s, 2, ASM, { pick, cheats: cheatMenu() }));
    const files: { path: string; text: string }[] = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: rom, rom: out }, 'party');
    const text = files[0].text;
    assert.deepStrictEqual(features.map((f: { id: string }) => f.id), ['TWO_PLAYERS', 'BUTTONS', 'LOCKED_RINGS', 'BOY_BODY', 'DOG_BODY', 'START', 'SKIP_INTRO', 'CHEAT_MENU', 'HOLDS'],
        "in reading order (featureOrder); no touch damage: the Dog's bodies are his own");
    assert.match(text, /\n; ---- Each player's buttons reach the game -+\n; The game reads pad 1/, 'hooks stand in groups, each explained once');
    assert.match(text, /\n; To pads_in\n;   Why here: .*\n;   When: .*\n;   The game: .*\n;   Now: /, 'and each hook says why here, when, what the game did and what now');
    assert.match(text, /\n; To party_tick \(as above\)\n/, 'sites that share their words tell them once');
    assert.match(text, /\n!TWO_PLAYERS = 1 +; Two players\n/, 'every feature is a switch');
    assert.match(text, /\n!TWO_PLAYERS_AT = !FREE_SPACE +; Two players\n/, 'and a place in the free space');
    assert.match(text, /\nif !TWO_PLAYERS\n[^]*namespace two_players\n/);
    assert.match(text, /\nPARTNER_RING:\n    dw /, 'the rules are named tables');
    assert.doesNotMatch(text, /\nLAYOUT:/, 'and only those the code reads');
    assert.match(text, /\n!AI_BUTTON_P2 = PAD_SELECT /, 'a one-word rule is a setting, by name');
    assert.doesNotMatch(text, /JOIN_BUTTON|LEAVE_FRAMES|!SWAP\b/, 'no join button, hold or swap in any setup');
    assert.match(text, /\n!BRIAN_ENTER = 1 +; Brian's room gets an enter script/, "Brian's room's enter script is a part of the start");
    assert.match(text, /\n!TEST_KIT = 1 +; before the start: every weapon/, 'and so is the test kit, each gift named');
    assert.match(text, /\nif !TEST_KIT\n    %write_word\(WEAPONS_OWNED[^]*\nendif\n    %write_word\(DOG_FORM_REQUEST[^\n]*\n    %load_map\(/, 'the start itself stays outside the kit');
    assert.match(text, /\n    %write_byte\(ALCHEMY_RING\+7, FORMULA_FLASH\*2\) +; Flash\n/, 'a ring slot a line');
    assert.match(text, /\n    %write_bytes\(CONSUMABLES, CONSUMABLE_COUNT, 2\) +; two of each consumable\n/, 'a count a byte');
    assert.match(text, /in per_frame_field_tick\+\$8, was: jsl joypad_sequence_matcher\norg per_frame_field_tick\+\$8    ; \$8E:E426\n/, 'hooks say where they are, by our names');
    assert.match(text, /\nif !CHEAT_MENU\n    !play_holds_next = cheat_menu_cheat_menu_hook /, 'the held extras chain to the cheat menu by its label, only when it is in');
    assert.match(text, /\n;     asar --no-title-check party\.asm rom\.sfc /, "Asar writes the checksum");
    assert.doesNotMatch(text, /Other changed bytes/, 'every byte is told');
    const apply = (edit: (t: string) => string, which = files) => {
        const dir = mkdtempSync(join(require('node:os').tmpdir(), 'party-asar-'));
        for (const f of which) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f === which[0] ? edit(f.text) : f.text); }
        // A ROM copy per call, dozens a run: the folder goes at once (they once filled the disk).
        try {
            writeFileSync(join(dir, 'r.sfc'), rom);
            const r = spawnSync('asar', [join(dir, 'party.asm'), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 60_000 });
            assert.strictEqual(r.status, 0, r.stdout + r.stderr);
            return readFileSync(join(dir, 'r.sfc'));
        } finally { require('node:fs').rmSync(dir, { recursive: true, force: true }); }
    };
    assert.ok(Buffer.from(apply((t) => t)).equals(Buffer.from(out)));
    const ids = [...text.matchAll(/^!(\w+) = 1 +; /gm)].map((m) => m[1]);
    vanillaExport(apply, rom);
    // A switch off takes off what needs it (the asserts in two-players.asm), and the rest still assembles.
    const needs: Record<string, string[]> = { OWN_SCRIPTS: ['P2_STEP_ON', 'LOOT', 'LOOT_HANDOVER', 'LOOTER_BENDS_DOWN'], OWN_RINGS: ['PARTNER'], LOOT: ['LOOTER_BENDS_DOWN'], CAMERA_BOY: ['CAMERA', 'CAMERA_BETWEEN'] };
    for (const id of ids) apply((t) => [id, ...(needs[id] ?? [])].reduce((u, k) => u.replace(`!${k} = 1 `, `!${k} = 0 `), t));
    assert.throws(() => apply((t) => t.replace('!OWN_SCRIPTS = 1 ', '!OWN_SCRIPTS = 0 ')), /P2_STEP_ON needs OWN_SCRIPTS/, 'a switch that another needs says so');
    const none = apply((t) => ids.reduce((u, id) => u.replace(`!${id} = 1 `, `!${id} = 0 `), t));
    assert.ok(Buffer.from(none).equals(Buffer.from(rom)), 'every switch off: the unchanged ROM');
    colorsExport(apply);
    secondColorsExport(apply);
});

/** The Boy's and the Dog's colors: one section, a palette macro and rgb rows; the export rebuilds the ROM. */
function colorsExport(apply: (edit: (t: string) => string, files?: { path: string; text: string }[]) => Buffer): void {
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const s = preset('coop');
    s.boyColors = Array.from({ length: 11 }, (_, i) => 0x0421 * (i + 3));
    s.dogColors[1] = Array.from({ length: 15 }, (_, i) => 0x0421 * (i + 1));
    s.dogColors[3] = Array.from({ length: 15 }, (_, i) => 0x001f + i);
    s.members[1].forms[4] = 'char:89'; // an act without colors: with them its entry would point at the act's palette
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(rom, s, 1, ASM, { pick: { start: 'vanilla', cheats: false, skipIntro: false }, cheats: null }));
    const files = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: rom, rom: out }, 'party'), text: string = files[0].text;
    assert.deepStrictEqual(features.map((f: { id: string }) => f.id).filter((id: string) => pieces.some((p: { feature?: string }) => p.feature === id)), ['TWO_PLAYERS', 'DOG_BODY', 'COLORS'], "the Boy's and the Dog's colors are one feature, after the bodies");
    assert.match(text, /\n    dw \$[0-9A-F]{4} +; \+6: his palette, in bank \$90\n/, "a Dog form's entry field by field");
    assert.ok(files.some((f: { path: string }) => f.path === 'include/colors.asm'));
    assert.match(text, /\nmacro boy_colors\(\)\n    dw rgb\(3, 3, 3\), /, "the Boy's colors are told once");
    assert.strictEqual(text.match(/\n    %boy_colors\(\)\n/g)!.length, 8, 'and called in each of his eight palettes');
    assert.match(text, /\n; The Dog in Prehistoria: colors 1-15 of palette \$90:[0-9A-F]{4}\n%palette\(\$[0-9A-F]{4}\) +; \$90:[0-9A-F:]+\n    dw rgb\(1, 1, 1\), /);
    assert.ok(apply((t) => t, files).equals(Buffer.from(out)), 'it rebuilds the ROM');
    assert.ok(apply((t) => t.replace('!COLORS = 1 ', '!COLORS = 0 '), files).equals(Buffer.from(buildPartyRom(rom, { ...s, boyColors: null, dogColors: [null, null, null, null, null] }, 1, ASM, { pick: { start: 'vanilla', cheats: false, skipIntro: false }, cheats: null }).rom)), 'switched off: no colors');
}

/** Two boys in colors of their own: the second one's are a table the two-player code reads; the export rebuilds the ROM and each new switch goes off. */
function secondColorsExport(apply: (edit: (t: string) => string, files?: { path: string; text: string }[]) => Buffer): void {
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const play = { pick: { start: 'vanilla', cheats: false, skipIntro: false }, cheats: null };
    const list = Array.from({ length: 11 }, (_, i) => 0x0421 * (i + 3)), s = { ...preset('boys'), dogColors: Array(5).fill(list) };
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(rom, s, 1, ASM, play));
    const files = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base: rom, rom: out }, 'party'), text: string = files[0].text;
    assert.match(text, /\n!SECOND_BOY_PAINT = 1 +;/);
    assert.match(text, /\nSECOND_COLORS:[^\n]*\n +dw rgb\(3, 3, 3\), /, 'the colors as colors');
    assert.doesNotMatch(text, /Other changed bytes/);
    assert.ok(apply((t) => t, files).equals(Buffer.from(out)), 'it rebuilds the ROM');
    apply((t) => t.replace('!SECOND_BOY_PAINT = 1 ', '!SECOND_BOY_PAINT = 0 '), files);
    assert.throws(() => apply((t) => t.replace('!SECOND_BOY_COLORS = 1 ', '!SECOND_BOY_COLORS = 0 '), files), /SECOND_BOY_PAINT needs SECOND_BOY_COLORS/);
}

test("one player, two boys: the second's 11 colors go into his act's palette, the rest is the Boy's", { skip }, () => {
    const colors = Array.from({ length: 11 }, (_, i) => 0x0421 * (i + 3)), s = { ...preset('boys'), players: 1, dogColors: [null, colors, null, null, null] };
    const out = buildPartyRom(rom, s, null, ASM).rom, at = busU16(out, (0x8f0000 | busU16(out, 0x8f945d + 2)) + 6);
    assert.notStrictEqual(at, 0xad0b);
    assert.deepStrictEqual(Array.from({ length: 15 }, (_, i) => busU16(out, 0x900000 + at + 2 * (i + 1))),
        [...colors, ...[12, 13, 14, 15].map((i) => busU16(rom, 0x90ad0b + 2 * i))]);
});

test("the Boy's colors go over each of his palettes, and each weapon keeps its own", { skip }, () => {
    const { boyPalettes, bodyColors } = require('../../dist/games/evermore/party-tab/model/rom');
    const s = setup(), colors = Array.from({ length: 11 }, (_, i) => 0x0421 * (i + 3));
    s.boyColors = colors;
    const out = buildPartyRom(rom, s, null).rom, palettes = boyPalettes(rom);
    assert.strictEqual(palettes.length, 8, 'unarmed and seven for the weapons');
    for (const p of palettes) {
        assert.deepStrictEqual(bodyColors(out, p), colors);
        for (const k of [12, 13, 14, 15]) assert.strictEqual(busU16(out, 0x900000 + p + 2 * k), busU16(rom, 0x900000 + p + 2 * k), 'the weapon\'s colors stay');
    }
});

test("the Dog's colors go over that act's palette in bank $90 without bleeding into other acts", { skip }, () => {
    const s = setup(), colors = Array.from({ length: 15 }, (_, i) => 0x0421 * (i + 1));
    s.members[1].forms[1] = 'char:89';
    s.members[1].forms[2] = 'dog:2';
    s.dogColors[1] = colors;
    const out = buildPartyRom(rom, s, null).rom;
    const act1Pal = busU16(out, (0x8f0000 | busU16(out, 0x8f945d + 2)) + 6);
    const act2Pal = busU16(out, (0x8f0000 | busU16(out, 0x8f945d + 6)) + 6);
    const got1 = Array.from({ length: 15 }, (_, i) => busU16(out, 0x900000 + act1Pal + 2 * (i + 1)));
    const got2 = Array.from({ length: 15 }, (_, i) => busU16(out, 0x900000 + act2Pal + 2 * (i + 1)));
    const origWolfPal = busU16(rom, 0x8f0000 | busU16(rom, 0x8f945d + 2) + 6);
    const origWolf = Array.from({ length: 15 }, (_, i) => busU16(rom, 0x900000 + origWolfPal + 2 * (i + 1)));
    assert.deepStrictEqual(got1, colors, 'Act 1 creature Dog uses the custom 15 colors');
    assert.deepStrictEqual(got2, origWolf, 'Act 2 copied Wolf keeps vanilla Wolf colors');
});

test("pink Raptor on P1: custom Boy body + 15-color palette in $90:AD0B without tinting Second Boy", { skip }, () => {
    const { EMPTY_ROM } = require('../../dist/games/evermore/party-tab/model/patch');
    const s = preset('boys');
    s.members[0].forms = Array(5).fill('char:89');
    const pink = Array.from({ length: 15 }, (_, i) => 0x7c1f - i);
    s.boyColors = pink;
    const out = buildPartyRom(rom, s, null, ASM).rom;
    const gotBoyPal = Array.from({ length: 15 }, (_, i) => busU16(out, 0x90ad0b + 2 * (i + 1)));
    assert.deepStrictEqual(gotBoyPal, pink, 'P1 custom body palette written to $90:AD0B');
    const boyBodyPtr = busU16(out, EMPTY_ROM.start + 14 + 2);
    assert.notStrictEqual(boyBodyPtr, 0);
    // Second Boy (dog slot) has no dogColors and keeps vanilla $90:AD0B copied into Act 1 Dog slot.
    const dogAct1Pal = busU16(out, (0x8f0000 | busU16(out, 0x8f945d + 2)) + 6);
    assert.notStrictEqual(dogAct1Pal, 0xad0b, 'Second Boy redirected away from overwritten $90:AD0B');
    const gotSecondBoy = Array.from({ length: 15 }, (_, i) => busU16(out, 0x900000 + dogAct1Pal + 2 * (i + 1)));
    const vanillaBoy = Array.from({ length: 15 }, (_, i) => busU16(rom, 0x90ad0b + 2 * (i + 1)));
    assert.deepStrictEqual(gotSecondBoy, vanillaBoy, 'Second Boy keeps vanilla Boy colors');
});

test('a source keeps the blocks of the switches a build has; the export writes them as switches', () => {
    const { selectBlocks } = require('../../dist/games/evermore/party-tab/model/patch');
    // The export keeps a switch the build has, by only the names it has; a block of none goes, its else stays.
    const src = 'if !A || !B\nnop\nelse\nclc\nendif\nif !B\nsec\nelse\nrts\nendif';
    assert.strictEqual(selectBlocks(src, new Set(['A']), true), 'if !A\nnop\nelse\nclc\nendif\nrts');
    assert.strictEqual(selectBlocks(src, new Set(['A'])), 'nop\nrts');
    assert.throws(() => selectBlocks('if !A\nnop', new Set()), /without endif/);
    // Two blocks of one condition back to back become one; with an else, or with code between them, they stay two.
    assert.strictEqual(selectBlocks('if !A || !B\nnop\nendif\n\nif !A\nsec\nendif', new Set(['A']), true), 'if !A\nnop\n\nsec\nendif');
    assert.strictEqual(selectBlocks('if !A\nnop\nelse\nclc\nendif\nif !A\nsec\nendif', new Set(['A']), true), 'if !A\nnop\nelse\nclc\nendif\nif !A\nsec\nendif');
    assert.strictEqual(selectBlocks('if !A\nnop\nendif\nrts\nif !A\nsec\nendif', new Set(['A']), true), 'if !A\nnop\nendif\nrts\nif !A\nsec\nendif');
});

test("a body's run: its walk times the Boy's run over his walk; no running keeps the walk", { skip }, () => {
    const { runStep, walkStep } = require('../../dist/games/evermore/party-tab/model/boy-body');
    const boy = (f: number) => busU16(rom, 0x8eb678 + 74 * 58 + f), gait = { walk: boy(0x34), run: boy(0x36) };
    const walk = busU16(rom, 0x8eb678 + 74 * 89 + 0x34);
    for (const facing of [0, 4, 8, 12]) {
        const w = walkStep(rom, walk, facing), r = runStep(rom, walk, facing, gait);
        assert.ok(r >= Math.round(w * 1.4) && r <= Math.round(w * 1.8) + 1, `facing ${facing}: walk ${w}, run ${r}`);
        assert.strictEqual(runStep(rom, walk, facing, { ...gait, run: 0 }), w, 'no running: the walk');
    }
});

test("the Boy per act, himself in some acts: the body's 15 colors unarmed, and colors 1-11 with every weapon", { skip }, () => {
    const { boyPalettes, bodyColors } = require('../../dist/games/evermore/party-tab/model/rom');
    const s = setup(), colors = Array.from({ length: 15 }, (_, i) => 0x0421 * (i + 1));
    s.boyOneBody = false;
    s.members[0].forms = ['boy', 'char:56', 'boy', 'boy', 'boy'];
    s.boyColors = colors;
    const { rom: out, report } = buildPartyRom(rom, s, null, ASM);
    assert.deepStrictEqual(report.boys, [1]);
    const [unarmed, ...armed] = boyPalettes(rom);
    assert.deepStrictEqual(Array.from({ length: 15 }, (_, i) => busU16(out, 0x900000 + unarmed + 2 * (i + 1))), colors);
    for (const p of armed) {
        assert.deepStrictEqual(bodyColors(out, p), colors.slice(0, 11), `$90:${p.toString(16)}`);
        assert.strictEqual(busU16(out, 0x900000 + p + 24), busU16(rom, 0x900000 + p + 24), "color 12 stays the weapon's");
    }
});

/** The Vanilla rule set with a Vanilla start: two players and nothing else, told in a short patch that rebuilds it. */
function vanillaExport(apply: (edit: (t: string) => string, files?: { path: string; text: string }[]) => Buffer, base: Uint8Array): void {
    const { journaled } = require('../../dist/platform/snes/patch-journal');
    const { asarPatch } = require('../../dist/platform/snes/asar-patch');
    const { evermoreAsar } = require('../../dist/games/evermore/play-start/asar');
    const { readSetup, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
    const s = withRuleSet(readSetup(null), 'vanilla');
    const { value: { rom: out }, pieces, features } = journaled(() => buildPartyRom(base, s, 1, ASM, { pick: { start: 'vanilla', cheats: false, skipIntro: false }, cheats: null }));
    const files = asarPatch({ ...evermoreAsar('Party', [], pieces, features), base, rom: out }, 'party'), text: string = files[0].text;
    assert.deepStrictEqual([...new Set(pieces.map((p: { feature?: string }) => p.feature))], ['TWO_PLAYERS']);
    assert.match(text, /Hooks: where the game's own code changes \(26\)/);
    assert.match(text.replace(/\n;\s+/g, ' '), /- Two players: player 1 plays the Boy, player 2 the Dog(; the partner's ring button hands the partner's menu to the partner's player)? +\(/, "the game's rules are not spelled out");
    assert.match(text, /\n!AI_BUTTON_P1 = PAD_SELECT +;[^]*\n!AI_BUTTON_P2 = PAD_SELECT +;/, 'Select hands to the AI and back, and brings player 2 in');
    assert.doesNotMatch(text, /\n!AI = 1 /, "without a join button player 2's Select is the core, no switch");
    assert.doesNotMatch(text, /\n!P1_TO_AI = /, "player 1's hand-over is core, no switch");
    for (const word of ['JOIN_BUTTON', 'LEAVE_FRAMES', 'SLOTS_SPARE', 'chime', 'join_button', 'walk_count', 'PAD_START', 'LAYOUT', 'LEASH', 'LOOT_RULE', 'hand_over', 'on_screen', 'operand_boy', 'body', 'bodies', 'touch', 'FIRST_IS_DOG', 'if NAME'])
        assert.ok(!new RegExp(`\\b${word}\\b`, 'i').test(text), `no ${word} in the vanilla export`);
    assert.doesNotMatch(text, /!SWAP\b/, 'no swap switch: only a join button swaps');
    assert.ok(!text.includes(';;'), 'nor the notes on the source');
    assert.doesNotMatch(text, /second boy|two boys|Own toggle|SECOND_BOY|OWN_(ALCHEMY|INGREDIENTS|CONSUMABLES|WEAPON)/i, 'nor a word about two boys');
    // Short: the comments by the code they explain (more of them is bloat), the whole by what the mode does. The limit was 1,650 with 1,106
    // lines of code (v0.581.0); scenes with one character, `active` and the loot glitch brought it to 1,307 (v0.603.0);
    // the pyramid's Select script (room_select, room_script) added 50 lines, leading through a door (room_leader) 40.
    const lines = text.split('\n'), said = lines.filter((l) => l.trim().startsWith(';')).length, code = lines.filter((l) => l.trim() && !l.trim().startsWith(';')).length;
    assert.ok(said < 0.36 * code, `short: ${said} comment lines for ${code} of code`);
    assert.ok(lines.length < 2000, `short (${lines.length} lines)`);
    assert.ok(apply((t) => t, files).equals(Buffer.from(out)), 'and it rebuilds the ROM');
}

function asarSkip(): string | false {
    try { require('node:child_process').execFileSync('asar', ['--version'], { stdio: 'ignore' }); return false; } catch { return 'asar is not on the PATH'; }
}

test("two boys: the second boy's things are saved beside the save slot and come back with a load, only with that save", { skip }, () => {
    // On the interpreter. The slot picker, the routine it writes a slot with and the slot loader are stubbed: the picker
    // takes slot 1 and makes that one call, which changes the slot's checksum word; the loader does nothing (the vanilla slot is the game's). Second: struct in two-players.asm.
    const { SnesBus } = require('../../dist/platform/snes/snes-bus');
    const { Cpu65816 } = require('../../dist/platform/snes/cpu65816');
    const own = { ...preset('boys'), own: ['ring', 'ingredients', 'consumables', 'weapon'] };
    const built: Uint8Array = Uint8Array.from(buildPartyRom(rom, own, 1, ASM).rom);
    const stub = (bus: number, bytes: number[]) => bytes.forEach((b, i) => { built[(bus & 0x3fffff) + i] = b; });
    // picker: lda #2 : sta ACTIVE_SAVE_SLOT (slot 1) : its call at $8D:D432, as hooked : rtl
    stub(0x8dd303, [0xa9, 0x02, 0x00, 0x8d, 0x3b, 0x0b, ...built.subarray(0x0dd432, 0x0dd436), 0x6b]);
    // that call: lda #$1234 : sta.l $306333 (slot 1's checksum) : rtl
    stub(0x8db1d2, [0xa9, 0x34, 0x12, 0x8f, 0x33, 0x63, 0x30, 0x6b]);
    stub(0x8db4fa, [0x6b]);                                             // save_slot_load: rtl
    stub(0x809685, [0x6b]);                                             // init_entity_pool (session_start's tail): rtl
    const bus = new SnesBus(built);
    const { SECOND_RAM: R } = require('../../dist/games/evermore/party-tab/model/two-players');
    const SLOT = 0x0b3b, BLOCKS = 0x1800, BLOCK = BLOCKS + 512, END = R.end;   // $30:7800, a block of $200 a slot
    const w = (a: number) => bus.wram[a] | bus.wram[a + 1] << 8;
    const poke = (a: number, v: number) => { bus.wram[a] = v & 0xff; bus.wram[a + 1] = v >> 8; };
    const call = (site: number) => {
        assert.strictEqual(bus.read(site), 0x22, `$${site.toString(16)} is hooked`);
        const cpu = new Cpu65816(bus);
        Object.assign(cpu, { a: 0, x: 0x55, y: 0x66, s: 0x1ff0, d: 0, db: 0x80, p: 0x04 });
        cpu.call(bus.read(site + 1) | bus.read(site + 2) << 8 | bus.read(site + 3) << 16);
        return cpu;
    };
    const his = () => Array.from(bus.wram.subarray(R.weapon, END));
    call(0x808cc9);
    const fresh = his();
    const fill = (from: number, to: number, v: (i: number) => number) => Array.from({ length: to - from }, (_, i) => v(i));
    assert.deepStrictEqual(fresh, [...fill(R.weapon, R.ring, () => 0), ...fill(R.ring, R.bag, () => 0xff), ...fill(R.bag, R.levels, () => 0), ...fill(R.levels, R.worn, (i) => i & 1), ...fill(R.worn, END, () => 0)],
        'a session start gives him what a new game has: an empty ring, an empty bag, no weapon, armour or money, every weapon at level 1 (the word $0100)');
    [0x6002, 0x6333, 0x6664, 0x6995].forEach((s, i) => { bus.sram[s - 0x6000] = 0x10 + i; });   // four slots' checksums
    const theirs = fresh.map((_, i) => (i * 7 + 3) & 0xff);     // a value of his in every byte
    theirs.forEach((v, i) => { bus.wram[R.weapon + i] = v; });

    const saved = call(0x8ce3cb);
    assert.deepStrictEqual([saved.x, saved.y], [0x55, 0x66], 'save_first keeps X and Y');
    const s16 = (o: number) => bus.sram[BLOCK + o] | bus.sram[BLOCK + o + 1] << 8;
    assert.deepStrictEqual([s16(0), s16(2), Array.from(bus.sram.subarray(BLOCK + 6, BLOCK + 6 + theirs.length))], [0x4332, 0x1234, theirs], "slot 1's block: magic, the slot's new checksum, his things");
    assert.ok([0, 2, 3].every((s) => bus.sram.subarray(BLOCKS + 512 * s, BLOCKS + 512 * (s + 1)).every((b: number) => b === 0)), "the other slots' blocks are untouched");
    assert.ok(bus.sram.subarray(0xcc6, BLOCKS).every((b: number) => b === 0), 'nor anything between the slots and the blocks');

    const load = (slot: number) => {
        fresh.forEach((v, i) => { bus.wram[R.weapon + i] = v; });
        poke(R.loaded, 0);
        poke(SLOT, 2 * slot);
        return call(0x8db4dd);
    };
    const loaded = load(1);
    assert.deepStrictEqual([loaded.x, loaded.y], [0x55, 0x66], 'second_load keeps X and Y');
    assert.deepStrictEqual([his(), w(R.loaded)], [theirs, 1], 'loading slot 1 gives him his things back');
    call(0x808cc9);
    assert.deepStrictEqual([his(), w(R.loaded), w(R.in)], [theirs, 0, 0], 'the session start after the load keeps them');
    call(0x808cc9);
    assert.deepStrictEqual(his(), fresh, 'a session start with no load (a new game): nothing of his own');

    const refused = (slot: number, why: string) => { load(slot); assert.strictEqual(w(R.loaded), 0, why); call(0x808cc9); assert.deepStrictEqual(his(), fresh, why); };
    refused(0, 'slot 0 has no block of his: as a new game');
    bus.sram[0x6333 - 0x6000] ^= 1;     // slot 1 saved again by a ROM without him
    refused(1, 'a block whose slot changed since: not his any more');
    bus.sram[0x6333 - 0x6000] ^= 1; bus.sram[BLOCK + 8] ^= 0x40;   // the slot back, the block damaged
    refused(1, 'a damaged block');
    bus.sram[BLOCK + 8] ^= 0x40; bus.sram[BLOCK] ^= 1;
    refused(1, 'a block of another layout (the magic)');
});
