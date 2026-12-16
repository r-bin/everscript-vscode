// Unit: the Party tab's model (src/games/evermore/party-tab/model) and its host without a ROM.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { PRESETS, partySize, presetOf, readSetup, ruleSetOf, setMemberForm, settledRuleSet, vanillaSetup, VANILLA_DOG, withBoyOneBody, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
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
    assert.strictEqual(s.members[1].buttons.start, 'none', 'Start does nothing: Select comes in');
    assert.strictEqual(s.rules.partner, 'handOver');
    assert.strictEqual(s.walkOn, false);
    const old = readSetup({ members: [{ role: 'boy' }, { role: 'dog', buttons: { start: 'join', select: 'ai' } }], walkOn: true });
    assert.deepStrictEqual([old.members[1].buttons.start, old.walkOn], ['none', false], 'a setup saved before v0.576 loses the join button it never chose');
    assert.deepStrictEqual(s.members[1].forms, [...VANILLA_DOG]);
    assert.deepStrictEqual(s.dogColors, [null, null, null, null, null]);
    assert.ok(!notes(s).some((n) => n.level === 'problem'));
});

test("rule sets act as presets and reflect edits without locking any setting", () => {
    const s = PRESETS.find((p: { id: string }) => p.id === 'boys').make();
    Object.assign(s, { leash: true, walkOn: true, boyColors: Array(15).fill(31), dogColors: [Array(15).fill(12), null, null, null, null] });
    s.rules.loot = 'everyone';
    setMemberForm(s, s.members[0], 2, 'char:56');
    assert.deepStrictEqual(s.members[0].forms, Array(5).fill('char:56'), 'Boy uses one body across all acts');
    s.members[0].buttons.b = 'run';
    s.members[0].rings = ['items'];
    assert.strictEqual(ruleSetOf(s), 'custom');

    // Stored setups keep every custom choice regardless of stored ruleSet label.
    const stored = readSetup({ ...JSON.parse(JSON.stringify(s)), ruleSet: 'vanilla' });
    assert.strictEqual(stored.leash, true);
    assert.strictEqual(stored.ruleSet, 'custom');
    assert.strictEqual(stored.boyColors.length, 15, '15-color custom body palette survives readSetup');

    // Clicking Vanilla resets everything to the minimal Vanilla 2P setup (Select hands to the AI and back; P2 comes in with it, not Start).
    const v = withRuleSet(s, 'vanilla');
    assert.strictEqual(v.ruleSet, 'vanilla');
    assert.deepStrictEqual([v.members[0].role, v.members[1].role], ['boy', 'dog']);
    assert.deepStrictEqual(v.members[0].forms, ['boy', 'boy', 'boy', 'boy', 'boy']);
    assert.deepStrictEqual(v.members[1].forms, [...VANILLA_DOG]);
    assert.deepStrictEqual([v.rules, v.leash, v.walkOn, v.boyColors], [{ loot: 'role', rings: 'role', partner: 'steer' }, false, false, null]);
    assert.deepStrictEqual([v.members[0].buttons.b, v.members[0].buttons.select, v.members[1].buttons.select, v.members[1].buttons.start], ['attack', 'ai', 'ai', 'none']);

    // Editing after Vanilla (e.g. changing Act 1 Dog to a slime) turns ruleSetOf into 'custom'.
    const modified = JSON.parse(JSON.stringify(v));
    setMemberForm(modified, modified.members[1], 1, 'char:62');
    assert.strictEqual(ruleSetOf(modified), 'custom');

    // Clicking Default resets everything to Default convenience settings.
    const d = withRuleSet(modified, 'default');
    assert.strictEqual(d.ruleSet, 'default');
    assert.strictEqual(d.members[0].buttons.select, 'ai');
    assert.strictEqual(d.walkOn, false, 'walking on is a choice, off in both rule sets');

    // Custom keeps all edits intact.
    assert.deepStrictEqual(withRuleSet(s, 'custom'), { ...s, ruleSet: 'custom', customPicked: true });
});

test('Custom can be picked by hand: it changes nothing and stays until Vanilla or Default is picked', () => {
    const d = withRuleSet(readSetup(null), 'default');
    const c = withRuleSet(d, 'custom');
    assert.strictEqual(c.ruleSet, 'custom');
    assert.deepStrictEqual({ ...c, ruleSet: 'default', customPicked: false }, d, 'nothing else changes');
    assert.strictEqual(settledRuleSet(c), 'custom', 'equal to Default, still Custom');
    assert.strictEqual(readSetup(JSON.parse(JSON.stringify(c))).ruleSet, 'custom', 'and after storage');
    const edited = { ...JSON.parse(JSON.stringify(d)), leash: true };
    assert.strictEqual(settledRuleSet(edited), 'custom', 'an edit under Default lands on Custom');
    assert.strictEqual(settledRuleSet({ ...edited, ruleSet: 'custom', leash: false }), 'default', 'and undoing it back on Default');
    assert.strictEqual(withRuleSet(c, 'vanilla').customPicked, false, 'Vanilla ends the pick');
});

test("a Boy wears one body in every act by default; with the rule off each act has its own", () => {
    const s = readSetup(null);
    assert.strictEqual(s.boyOneBody, true);
    assert.strictEqual(withRuleSet(s, 'vanilla').boyOneBody, true);
    const per = withBoyOneBody(s, false, 0);
    assert.strictEqual(per.ruleSet, 'custom', 'a rule changed');
    setMemberForm(per, per.members[0], 2, 'char:56');
    assert.deepStrictEqual(per.members[0].forms, ['boy', 'boy', 'char:56', 'boy', 'boy']);
    assert.deepStrictEqual(readSetup(JSON.parse(JSON.stringify(per))).members[0].forms, per.members[0].forms, 'kept by storage');
    const one = withBoyOneBody(per, true, 2);
    assert.deepStrictEqual(one.members[0].forms, Array(5).fill('char:56'), "turned on: the picked act's body in every act");
    assert.deepStrictEqual(one.members[1].forms, [...VANILLA_DOG], 'the Dog keeps a body per act');
});

test('every preset survives storage and none of them is unplayable', () => {
    for (const p of PRESETS) {
        const back = readSetup(JSON.parse(JSON.stringify(p.make())));
        assert.strictEqual(presetOf(back), p.id);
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
    assert.strictEqual(readSetup({ boyColors: [1, 2] }).boyColors, null, '11 or 15 colors, else none');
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
