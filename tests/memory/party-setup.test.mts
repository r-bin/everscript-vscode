// Unit: the Party tab's model (src/games/evermore/party-tab/model) and its host without a ROM.
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { OWN, OWN_TEXT, PRESETS, partySize, presetOf, readSetup, ringsFor, ruleSetOf, setMemberForm, settledRuleSet, vanillaSetup, VANILLA_DOG, withBoyOneBody, withButton, withRuleSet } = require('../../dist/games/evermore/party-tab/model/setup');
const { apart, APART_TEXT, baseline, cardOf, changedIn, GROUPS, groupsOf, isSwitch, resetGroup, ruleSetLine, SETTINGS, toggleApart, withPreset, withRole, withSetting } = require('../../dist/games/evermore/party-tab/model/settings');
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
    assert.deepStrictEqual(s.members.map((m: { buttons: { start: string } }) => m.buttons.start), ['camera', 'camera'], 'Start takes the camera');
    assert.strictEqual(s.rules.partner, 'handOver');
    const old = readSetup({ members: [{ role: 'boy', buttons: { select: 'camera' } }, { role: 'dog', buttons: { start: 'join', select: 'ai' } }], walkOn: true });
    assert.deepStrictEqual([old.members[0].buttons.select, old.members[1].buttons.start, 'walkOn' in old], ['ai', 'none', false], 'an old saved setup: Select toggles with the AI, no join button, no walking on');
    assert.deepStrictEqual(s.members[1].forms, [...VANILLA_DOG]);
    assert.deepStrictEqual(s.dogColors, [null, null, null, null, null]);
    assert.ok(!notes(s).some((n) => n.level === 'problem'));
});

test("rule sets act as presets and reflect edits without locking any setting", () => {
    const s = PRESETS.find((p: { id: string }) => p.id === 'boys').make();
    Object.assign(s, { leash: true, boyColors: Array(15).fill(31), dogColors: [Array(15).fill(12), null, null, null, null] });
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
    assert.deepStrictEqual([v.rules, v.leash, v.boyColors], [{ loot: 'role', rings: 'role', partner: 'handOver' }, false, null]);
    assert.deepStrictEqual([v.members[0].buttons.b, v.members[0].buttons.select, v.members[1].buttons.select, v.members[1].buttons.start], ['attack', 'ai', 'ai', 'none']);

    // Editing after Vanilla (e.g. changing Act 1 Dog to a slime) turns ruleSetOf into 'custom'.
    const modified = JSON.parse(JSON.stringify(v));
    setMemberForm(modified, modified.members[1], 1, 'char:62');
    assert.strictEqual(ruleSetOf(modified), 'custom');

    // Clicking Default resets the rules.
    const d = withRuleSet(modified, 'default');
    assert.strictEqual(d.ruleSet, 'default');
    assert.strictEqual(d.members[0].buttons.select, 'ai');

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
    assert.deepStrictEqual([per.ruleSet, withBoyOneBody(withRuleSet(s, 'vanilla'), false, 0).ruleSet], ['default', 'custom'], 'Default says nothing about looks, Vanilla does');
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
    assert.deepStrictEqual(readSetup({ dogColors: [null, Array(11).fill(31)] }).dogColors, [null, Array(11).fill(31), null, null, null], "a second Boy's 11 colors stay");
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

type Choice = { value: string; label: string; effect(s: object): string };
type Setting = { id: string; group: string; label: string; choices: Choice[]; get(s: object): string };
const stored = (s: object) => JSON.parse(JSON.stringify(s));

test('Default is Vanilla plus the camera between both and Start to take it; the one picked is the one shown, also after storage', () => {
    const [v, d] = ['vanilla', 'default'].map((set) => withRuleSet(preset('coop'), set));
    assert.deepStrictEqual([v.camera, d.camera], ['boy', 'both']);
    assert.deepStrictEqual({ ...d, members: v.members, camera: v.camera, ruleSet: v.ruleSet, basedOn: v.basedOn }, v, 'and nothing else');
    assert.deepStrictEqual(withButton(d, 'start', 'none').members, v.members);
    for (const s of [v, d]) {
        assert.strictEqual(settledRuleSet(s), s.ruleSet);
        assert.strictEqual(readSetup(stored(s)).ruleSet, s.ruleSet);
    }
    assert.match(ruleSetLine(d), /camera/);
    assert.notStrictEqual(ruleSetLine(v), ruleSetLine(d));
});

test('Default keeps who you play and resets the rules; Vanilla always gives Boy and Dog', () => {
    for (const p of PRESETS) assert.strictEqual(p.make().ruleSet, 'default', `${p.id}: a card alone is no Custom`);
    let s = preset('boys');
    Object.assign(s, { own: ['ring'], leash: true, camera: 'auto', boyColors: Array(11).fill(31), dogColors: [Array(15).fill(12), null, null, null, null] });
    s.members[0].buttons.b = 'run';
    s.members[1].rings = ['items'];
    const d = withRuleSet(s, 'default');
    for (const kept of ['own', 'boyColors', 'dogColors', 'boyOneBody']) assert.deepStrictEqual(d[kept], s[kept], `${kept} stays`);
    assert.deepStrictEqual(d.members.map((m: { role: string; forms: string[] }) => [m.role, m.forms]), s.members.map((m: { role: string; forms: string[] }) => [m.role, m.forms]));
    assert.deepStrictEqual([d.leash, d.camera, d.members[0].buttons.b, d.members[1].rings.length], [false, 'both', 'attack', ringsFor('boy').length], 'the rules are back');
    assert.deepStrictEqual([d.ruleSet, settledRuleSet(d), readSetup(stored(d)).ruleSet], ['default', 'default', 'default'], 'and it is Default, whoever plays');
    assert.ok(GROUPS.every((g: { id: string }) => !changedIn(d, g.id).length), 'nothing is marked as changed');
    const v = withRuleSet(d, 'vanilla');
    assert.deepStrictEqual([cardOf(v), v.own, v.boyColors, v.camera], ['coop', [], null, 'boy']);

    // A card after a rule set keeps the rules; back to Boy and Dog is back to the rule set.
    const plain = preset('boys');
    for (const set of ['vanilla', 'default']) {
        const two = withPreset(withRuleSet(plain, set), 'boys');
        assert.deepStrictEqual([two.camera, two.ruleSet], set === 'vanilla' ? ['boy', 'custom'] : ['both', 'default'], `${set}, then Two boys`);
        assert.strictEqual(withPreset(two, 'coop').ruleSet, set, `${set}, Two boys, Boy and Dog`);
    }
    s = withPreset(withRuleSet(plain, 'vanilla'), 'boys');
    assert.match(ruleSetLine(s), /Changed: who plays\. Vanilla undoes it/);
    assert.ok(GROUPS.every((g: { id: string }) => !changedIn(s, g.id).length));
});

test('a setup stored under the Default without the camera is the new Default; what was chosen by hand stays', () => {
    const old = (change: object) => readSetup({ ...stored(withButton(withRuleSet(preset('coop'), 'default'), 'start', 'none')), version: 3, camera: 'boy', ...change });
    assert.deepStrictEqual([old({}).camera, old({}).ruleSet], ['both', 'default']);
    assert.deepStrictEqual([old({ ruleSet: 'custom', leash: true }).camera, old({ ruleSet: 'custom', leash: true }).ruleSet], ['both', 'custom'], 'one with changes keeps those');
    assert.strictEqual(old({ camera: 'auto', ruleSet: 'custom' }).camera, 'auto');
    assert.strictEqual(old({ customPicked: true }).camera, 'boy', 'Custom picked by hand');
    assert.deepStrictEqual([old({ basedOn: 'vanilla', ruleSet: 'vanilla' }).camera, old({ basedOn: 'vanilla', ruleSet: 'vanilla' }).ruleSet], ['boy', 'vanilla']);
    assert.strictEqual(old({ version: 4 }).camera, 'boy', 'saved with that camera to choose: chosen');
    // Start takes the camera since version 5.
    const quiet = (change: object) => readSetup({ ...stored(withButton(withRuleSet(preset('coop'), 'default'), 'start', 'none')), version: 4, ...change });
    const starts = (s: { members: { buttons: { start: string } }[] }) => s.members.map((m) => m.buttons.start);
    assert.deepStrictEqual([starts(quiet({})), quiet({}).ruleSet], [['camera', 'camera'], 'default']);
    assert.deepStrictEqual(starts(quiet({ customPicked: true })), ['none', 'none'], 'Custom picked by hand');
    assert.deepStrictEqual(starts(quiet({ camera: 'auto' })), ['none', 'none'], 'Who had it would mean nothing with it');
    assert.deepStrictEqual(starts(quiet({ basedOn: 'vanilla' })), ['none', 'none']);
    assert.deepStrictEqual(starts(quiet({ version: 5 })), ['none', 'none'], 'saved by this version: chosen');
    assert.strictEqual(readSetup({ camera: 'toString' }).camera, 'boy');
});

test('every setting says what each choice does, changes only itself, survives storage and is put back by its group', () => {
    for (const [id, set] of [['coop', 'default'], ['boys', 'default'], ['coop', 'vanilla'], ['boys', 'vanilla']]) {
        const s = withPreset(withRuleSet(preset(id), set), id);
        for (const x of SETTINGS as Setting[]) {
            assert.ok(GROUPS.some((g: { id: string }) => g.id === x.group), x.id);
            if (id === 'coop' && x.group === 'boys') continue;
            assert.deepStrictEqual(isSwitch(x) ? x.choices.map((c) => c.value) : 'choice', isSwitch(x) ? ['on', 'off'] : 'choice', `${x.id}: two choices are a switch`);
            const was = x.get(s), effects = new Set<string>();
            for (const c of x.choices) {
                const next = withSetting(s, x.id, c.value, 1);
                effects.add(c.effect(next));
                assert.strictEqual(x.get(readSetup(stored(next))), c.value, `${x.id}=${c.value} is stored`);
                for (const y of SETTINGS as Setting[]) if (y !== x) assert.strictEqual(y.get(next), y.get(s), `${x.id} leaves ${y.id}`);
                // Default says nothing about who plays: how a Boy looks and what two boys share is no change of it.
                const kept = set === 'default' && (x.id === 'onebody' || x.group === 'boys');
                assert.strictEqual(changedIn(next, x.group).length, c.value === was || kept ? 0 : 1, `${set}, ${x.id}=${c.value}`);
                if (!kept) assert.deepStrictEqual(readSetup(stored(resetGroup(next, x.group, 1))), readSetup(stored(s)), `${x.id}: reset`);
            }
            assert.strictEqual(effects.size, x.choices.length, `${x.id}: each choice has its own words`);
        }
    }
    assert.strictEqual(withSetting(preset('coop'), 'loot', 'nobody', 1).rules.loot, 'role', 'an unknown value changes nothing');
});

test('two boys: the preset shares nothing, the master switch follows its things, and a stored setup is left as it was', () => {
    assert.deepStrictEqual(Object.keys(OWN_TEXT), [...OWN]);
    const s = preset('boys');
    assert.deepStrictEqual([s.own, apart(s), changedIn(s, 'boys')], [[...OWN], 'on', []]);
    const some = withSetting(s, 'own-' + OWN[1], 'off', 1);
    assert.deepStrictEqual([apart(some), some.own], ['some', OWN.filter((o: string) => o !== OWN[1])]);
    assert.deepStrictEqual(toggleApart(some).own, [...OWN], 'the rest comes on');
    assert.deepStrictEqual([toggleApart(s).own, apart(toggleApart(s))], [[], 'off']);
    assert.strictEqual(new Set(Object.values(APART_TEXT)).size, 3);
    // Saved before the preset had everything apart: still the Two boys card, still sharing what it shared.
    const { own: _, ...before } = stored(s);
    for (const old of [{ ...stored(s), own: [] }, before]) assert.deepStrictEqual([readSetup(old).own, presetOf(readSetup(old)), cardOf(readSetup(old))], [[], 'boys', 'boys']);
    assert.deepStrictEqual(groupsOf(preset('coop')).map((g: { id: string }) => g.id), groupsOf(s).map((g: { id: string }) => g.id).slice(0, -1), 'the Two boys group is the last, so nothing moves when it appears');
    // With a Dog, what the boys had apart means nothing: the setup is not Custom for it.
    assert.strictEqual(ruleSetOf({ ...preset('coop'), own: ['ring'] }), 'default');
});

test('a card changes who plays and keeps the settings; a second boy by role shares nothing either', () => {
    let s = withSetting(withRuleSet(preset('coop'), 'vanilla'), 'leash', 'on', 1);
    s.members[1].buttons.x = 'none';
    s = withPreset(s, 'boys');
    assert.deepStrictEqual([s.leash, s.members[1].buttons.x, s.members[1].role, s.own], [true, 'none', 'boy', [...OWN]]);
    assert.match(ruleSetLine(s), /Changed: who plays, 1 setting, buttons/);
    const painted = { ...withPreset(s, 'coop'), boyColors: Array(15).fill(31) };
    assert.strictEqual(withPreset(painted, 'creatures').boyColors, null, "15 colors are another body's, not the Boy's");
    for (const p of PRESETS) assert.strictEqual(cardOf(p.make()), p.id);
    const slime = preset('coop');
    setMemberForm(slime, slime.members[1], 1, 'char:62');
    assert.deepStrictEqual([cardOf(slime), presetOf(slime)], ['creatures', null], 'a card is found by who plays, a preset by every body');
    const two = withRole(preset('coop'), 1, 'boy');
    assert.deepStrictEqual([two.own, presetOf(two), baseline(two).own], [[...OWN], 'boys', [...OWN]]);
    assert.strictEqual(cardOf(withRole(preset('coop'), 0, 'dog')), null, 'two Dogs are no card');
});
