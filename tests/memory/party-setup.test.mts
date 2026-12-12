// Unit: the Party tab's model (src/games/evermore/party-tab/model) and its host without a ROM.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { allowed, PRESETS, partySize, presetOf, readSetup, RULE_SET_IDS, setMemberForm, vanillaSetup, VANILLA_DOG, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
const { assess } = require('../../dist/games/evermore/party-tab/model/assess');
const { handlePartyMessage, handlesPartyMessage } = require('../../dist/games/evermore/party-tab');

type Note = { level: string; member: number | null; text: string; play?: boolean };
const preset = (id: string) => PRESETS.find((p: { id: string }) => p.id === id).make();
const notes = (setup: object, facts: object | null = null): Note[] => assess(setup, () => facts);

test('vanilla needs nothing; an empty storage reads as two players under the Default rule set', () => {
    const one = vanillaSetup();
    assert.strictEqual(partySize(one), 2);
    assert.strictEqual(one.ruleSet, 'vanilla');
    assert.deepStrictEqual(notes(one).map((n) => n.level), ['vanilla']);
    const s = readSetup(undefined);
    assert.strictEqual(s.players, 2);
    assert.strictEqual(s.ruleSet, 'default');
    assert.strictEqual(presetOf(s), 'coop');
    assert.strictEqual(s.members[0].buttons.select, 'ai');
    assert.strictEqual(s.members[1].buttons.start, 'join');
    assert.strictEqual(s.rules.partner, 'handOver');
    assert.strictEqual(s.walkOn, true);
    assert.deepStrictEqual(s.members[1].forms, [...VANILLA_DOG]);
    assert.deepStrictEqual(s.dogColors, [null, null, null, null, null]);
    assert.ok(!notes(s).some((n) => n.level === 'problem'));
});

test("Vanilla & Default keep Dog bodies and character colors while locking experimental rules, roles, Boy bodies, buttons, and rings", () => {
    const s = PRESETS.find((p: { id: string }) => p.id === 'boys').make();
    Object.assign(s, { leash: true, walkOn: true, boyColors: Array(11).fill(31), dogColors: [Array(15).fill(12), null, null, null, null] });
    s.rules.loot = 'everyone';
    setMemberForm(s.members[0], 2, 'char:56');
    assert.deepStrictEqual(s.members[0].forms, Array(5).fill('char:56'), 'Boy uses one body across all acts');
    s.members[0].buttons.b = 'run';
    s.members[0].rings = ['items'];
    const v = withRuleSet(s, 'vanilla');
    assert.deepStrictEqual([v.members[0].role, v.members[1].role], ['boy', 'dog']);
    assert.deepStrictEqual(v.members[0].forms, ['boy', 'boy', 'boy', 'boy', 'boy']);
    assert.deepStrictEqual(v.members[1].forms, [...VANILLA_DOG]);
    assert.deepStrictEqual([v.rules, v.leash, v.walkOn], [{ loot: 'role', rings: 'role', partner: 'steer' }, false, false]);
    assert.deepStrictEqual(v.boyColors, Array(11).fill(31), 'character colors stay in Vanilla');
    assert.deepStrictEqual(v.dogColors[0], Array(15).fill(12));
    assert.deepStrictEqual([v.members[0].buttons.b, v.members[0].buttons.select, v.members[1].buttons.select], ['attack', 'camera', 'camera'], "the game's buttons: Select takes the camera");
    assert.strictEqual(v.members[0].rings.length, 6);

    const c = withRuleSet(PRESETS.find((p: { id: string }) => p.id === 'creatures').make(), 'default');
    c.boyColors = Array(11).fill(31);
    setMemberForm(c.members[0], 1, 'char:56');
    const d = withRuleSet(c, 'default');
    assert.strictEqual(d.members[0].forms[1], 'boy', "the Boy's body is Custom's");
    assert.strictEqual(presetOf(d), 'creatures', "the Dog's bodies stay");
    assert.deepStrictEqual(d.boyColors, Array(11).fill(31), "and so do the Boy's colors");
    assert.strictEqual(presetOf(withRuleSet(d, 'vanilla')), 'creatures', 'Creature Dog stays under Vanilla too');
    assert.deepStrictEqual(withRuleSet(s, 'custom'), { ...s, ruleSet: 'custom' }, 'Custom keeps everything');
    assert.deepStrictEqual(RULE_SET_IDS.map((id: string) => Object.values(allowed(id)).filter(Boolean).length), [2, 2, 7]);
    // Storage: the locks hold, and a setup stored before rule sets keeps everything.
    assert.strictEqual(readSetup({ ...JSON.parse(JSON.stringify(s)), ruleSet: 'vanilla' }).leash, false);
    assert.strictEqual(readSetup({ ...JSON.parse(JSON.stringify(s)), ruleSet: undefined }).leash, true);
});

test('every preset survives storage and is recognized under the rule sets it names; none of them is unplayable', () => {
    for (const p of PRESETS) {
        const back = readSetup(JSON.parse(JSON.stringify(p.make())));
        assert.strictEqual(presetOf(back), p.id);
        for (const set of p.sets) assert.strictEqual(presetOf(withRuleSet(back, set)), p.id, `${p.id} under ${set}`);
        assert.ok(!notes(back).some((n) => n.level === 'problem'), p.id);
    }
});

test('a broken setup falls back per field and normalizes Boy body + dogColors', () => {
    const s = readSetup({
        players: 9,
        dogColors: [Array(15).fill(31), [1, 2]],
        members: [{ role: 'cat', forms: ['char:89', 'dog:3', 7], buttons: { b: 'toString', a: 'attack' }, rings: ['items', 'nope'] }],
    });
    assert.strictEqual(s.players, 2);
    assert.strictEqual(s.members.length, 2);
    assert.strictEqual(s.members[0].role, 'boy');
    assert.deepStrictEqual(s.members[0].forms, Array(5).fill('char:89'));
    assert.deepStrictEqual(s.dogColors, [Array(15).fill(31), null, null, null, null]);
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
    const colored = { ...vanillaSetup(), boyColors: Array(11).fill(0x7fff) };
    assert.deepStrictEqual(notes(colored).map((n) => [n.level, n.member, n.play]), [['data', 0, true]], "the Boy's colors are a table change");
    assert.strictEqual(readSetup({ boyColors: [1, 2] }).boyColors, null, 'eleven colors or none');
    const dogColored = { ...vanillaSetup(), dogColors: [null, Array(15).fill(0x001f), null, null, null] };
    assert.deepStrictEqual(notes(dogColored).map((n) => [n.level, n.member, n.play]), [['data', 1, true]], "the Dog's colors are a table change");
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

test('locked rings are built; Call Beads and Equipment alone and extra Dogs are not', () => {
    const s = vanillaSetup();
    s.members[0].rings = ['alchemy', 'items', 'options'];
    const out = notes(s);
    assert.deepStrictEqual(out.map((n) => n.play), [false, true]);
    assert.match(out[0].text, /Call Beads and Equipment/);
    assert.match(out[1].text, /Locked: Weapons/);
    s.members[1].forms[1] = 'char:105';
    assert.strictEqual(notes(s)[0].level, 'problem');
});

test('the host keeps a cleaned setup and answers without a ROM', () => {
    const posted: any[] = [], saved: any[] = [];
    const deps = { post: (m: object) => posted.push(m), loadRom: () => null, characters: () => [], dogPicture: () => null, load: () => saved[0], save: (s: object) => saved.unshift(s), deliver: () => '' };
    assert.ok(handlesPartyMessage('partyInit') && !handlesPartyMessage('worldInit'));
    handlePartyMessage({ command: 'partySave', setup: { ...preset('creatures'), junk: 1 } }, deps);
    assert.ok(!('junk' in saved[0]));
    handlePartyMessage({ command: 'partyInit' }, deps);
    assert.strictEqual(posted[0].rom, false);
    assert.strictEqual(presetOf(posted[0].setup), 'creatures');
});
