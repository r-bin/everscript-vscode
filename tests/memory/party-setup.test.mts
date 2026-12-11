// Unit: the Party tab's model (src/games/evermore/party-tab/model) and its host without a ROM.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { CONTROLS, controlsOf, PRESETS, partySize, presetOf, readSetup, vanillaSetup, VANILLA_DOG, withControls } = require('../../dist/games/evermore/party-tab/model/setup');
const { assess } = require('../../dist/games/evermore/party-tab/model/assess');
const { handlePartyMessage, handlesPartyMessage } = require('../../dist/games/evermore/party-tab');

type Note = { level: string; member: number | null; text: string; play?: boolean };
const preset = (id: string) => PRESETS.find((p: { id: string }) => p.id === id).make();
const notes = (setup: object, facts: object | null = null): Note[] => assess(setup, () => facts);

test('vanilla needs nothing; an empty storage reads as two players with the vanilla controls', () => {
    const one = vanillaSetup();
    assert.strictEqual(partySize(one), 2);
    assert.deepStrictEqual(notes(one).map((n) => n.level), ['vanilla']);
    const s = readSetup(undefined);
    assert.strictEqual(s.players, 2);
    assert.strictEqual(presetOf(s), 'coop');
    assert.strictEqual(controlsOf(s), 'vanilla');
    assert.strictEqual(s.members[0].buttons.select, 'ai');
    assert.strictEqual(s.members[1].buttons.start, 'join');
    assert.strictEqual(s.rules.partner, 'steer');
    assert.strictEqual(s.bodySpeed, true);
    assert.deepStrictEqual(s.members[1].forms, [...VANILLA_DOG]);
    assert.ok(!notes(s).some((n) => n.level === 'problem'));
});

test('controls and party are two choices: each keeps the other', () => {
    for (const c of CONTROLS) {
        const s = withControls(PRESETS.find((p: { id: string }) => p.id === 'boys').make(), c.id);
        assert.strictEqual(controlsOf(s), c.id);
        assert.strictEqual(presetOf(s), 'boys');
        assert.strictEqual(controlsOf(readSetup(JSON.parse(JSON.stringify(s)))), c.id);
    }
});

test('every preset survives storage and is recognized; none of them is unplayable', () => {
    for (const p of PRESETS) {
        const back = readSetup(JSON.parse(JSON.stringify(p.make())));
        assert.strictEqual(presetOf(back), p.id);
        assert.ok(!notes(back).some((n) => n.level === 'problem'), p.id);
    }
});

test('a broken setup falls back per field', () => {
    const s = readSetup({ players: 9, members: [{ role: 'cat', forms: ['char:89', 'dog:3', 7], buttons: { b: 'toString', a: 'attack' }, rings: ['items', 'nope'] }] });
    assert.strictEqual(s.players, 2);
    assert.strictEqual(s.members.length, 4);
    assert.strictEqual(s.members[0].role, 'boy');
    assert.deepStrictEqual(s.members[0].forms, ['char:89', 'boy', 'boy', 'boy', 'boy']);
    assert.strictEqual(s.members[0].buttons.b, 'attack');
    assert.strictEqual(s.members[0].buttons.a, 'attack');
    assert.deepStrictEqual(s.members[0].rings, ['items']);
});

test('another Dog form is a table change; a creature names what it has no animation for', () => {
    const s = vanillaSetup();
    s.members[1].forms[1] = 'dog:12';
    s.members[1].forms[2] = 'char:89';
    const out = notes(s, { name: 'Beast', missing: ['sleep', 'attack_3'], palettes: 2 });
    assert.deepStrictEqual(out.map((n) => [n.level, n.member, n.play]), [['data', 1, true], ['data', 1, true]]);
    assert.match(out[0].text, /Prehistoria/);
    assert.match(out[1].text, /Beast in Antiqua.*sleep and attack 3.*two palettes/);
});

test("Bad Boy is the Boy in other colors and is built, and so is another body for the Boy; one in segments is not", () => {
    const s = vanillaSetup();
    s.members[0].forms[1] = 'char:58';
    s.members[0].forms[2] = 'char:56';
    s.members[0].forms[3] = 'char:105';
    assert.deepStrictEqual(notes(s).map((n) => [n.member, n.play, /other colors/.test(n.text)]), [[0, undefined, false], [0, true, true], [0, true, false]]);
    assert.strictEqual(readSetup({}).leash, false);
    assert.strictEqual(readSetup({ leash: true }).leash, true);
});

test('choices that would not play are problems, listed first', () => {
    const s = preset('coop');
    s.members[0].role = 'dog';
    s.members[1].buttons = { ...s.members[1].buttons, b: 'none', y: 'none', start: 'none', select: 'none' };
    const out = notes(s), problems = out.filter((n) => n.level === 'problem');
    assert.strictEqual(problems.length, 4); // nobody is the Boy, no attack, no ring button, no join
    assert.deepStrictEqual(out.slice(0, 4), problems);
});

test("attack on A and run on B is the game's own Configuration 2", () => {
    const s = vanillaSetup();
    s.members[0].buttons = { ...s.members[0].buttons, a: 'attack', b: 'run' };
    assert.deepStrictEqual(notes(s).map((n) => n.level), ['vanilla']);
    s.members[0].buttons.x = 'recast';
    assert.deepStrictEqual(notes(s).map((n) => [n.level, n.play]), [['code', false], ['data', true]]);
});

test('locked rings are built; Call Beads and Equipment alone, extra Dogs and other pads are not', () => {
    const s = vanillaSetup();
    s.members[0].rings = ['alchemy', 'items', 'options'];
    const out = notes(s);
    assert.deepStrictEqual(out.map((n) => n.play), [false, true]);
    assert.match(out[0].text, /Call Beads and Equipment/);
    assert.match(out[1].text, /Locked: Weapons/);
    const four = notes({ ...vanillaSetup(), players: 4 });
    assert.deepStrictEqual(four.map((n) => n.play), [true, false, false, false, false], 'two pads are built, players 3 and 4 are not');
    s.members[1].forms[1] = 'char:105';
    assert.strictEqual(notes(s)[0].level, 'problem');
});

test('the host keeps a cleaned setup and answers without a ROM', () => {
    const posted: any[] = [], saved: any[] = [], copied: string[] = [];
    const deps = { post: (m: object) => posted.push(m), loadRom: () => null, characters: () => [], dogPicture: () => null, load: () => saved[0], save: (s: object) => saved.unshift(s), copy: (t: string) => copied.push(t) };
    assert.ok(handlesPartyMessage('partyInit') && !handlesPartyMessage('worldInit'));
    handlePartyMessage({ command: 'partySave', setup: { ...preset('creatures'), junk: 1 } }, deps);
    assert.ok(!('junk' in saved[0]));
    handlePartyMessage({ command: 'partyInit' }, deps);
    assert.strictEqual(posted[0].rom, false);
    assert.strictEqual(presetOf(posted[0].setup), 'creatures');
    handlePartyMessage({ command: 'partyCopy', setup: preset('boys') }, deps);
    assert.strictEqual(presetOf(readSetup(JSON.parse(copied[0]))), 'boys');
});
