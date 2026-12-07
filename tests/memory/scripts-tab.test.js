// TODO port to TS (docs/todo/port-to-ts.md)
'use strict';
// Scripts tab (src/games/evermore/scripts-tab): the models against the ROM, the host with the
// injected sprites/music capabilities, and the page in a browser answered by
// that same host. ROM-dependent checks skip without the Evermore ROM in the ROM
// library; browser checks skip without playwright.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { renderRadarHtml } = require('../../dist/games/evermore/memory/render-radar');
const { buildScriptsTabHtml } = require('../../dist/games/evermore/scripts-tab');

const ROM = require('../../dist/games').romPath('evermore');

let passed = 0, failed = 0;
async function test(name, fn) {
    try { await fn(); console.log('  ✓ ' + name); passed++; }
    catch (e) { console.error('  ✗ ' + name + '\n    ' + (e && e.stack || e)); failed++; }
}

function hostDeps(rom, posted) {
    const sprites = require('../../dist/games/evermore/sprites');
    const music = require('../../dist/games/evermore/music');
    let bundle = null;
    return {
        post: (m) => posted.push(m),
        loadRom: () => rom,
        animations: (r) => (bundle || (bundle = sprites.buildAnimationCatalog(r, sprites.readAllCharacters(r)))),
        renderAnimation: sprites.renderAnimation,
        music: {
            list: (r) => music.buildMusicModel(r).music,
            sequence: music.trackSequence,
            timeline: music.trackTimeline,
        },
        roomVariants: require('../../dist/games/evermore/rooms').roomVariantsFor,
        dogIcon: sprites.dogFormIcon,
        dogPortrait: sprites.dogPortrait,
    };
}

async function unit() {
    console.log('\nScripts tab — unit');
    await test('music sequence decoder preserves unknown bytes and known operand boundaries', () => {
        const { decodeSequenceTrack } = require('../../dist/games/evermore/music/model/sequence-decoder');
        const records = decodeSequenceTrack([0xF5, 0x9C, 0x1E, 0xF4, 0x0A, 0x9C, 0x1E, 0xF3, 0xF0], 0xC000);
        assert.deepStrictEqual(records.map((r) => [r.kind, r.address, r.bytes]), [
            ['data', 0xC000, [0xF5]],
            ['event', 0xC001, [0x9C]],
            ['event', 0xC002, [0x1E]],
            ['data', 0xC003, [0xF4]],
            ['data', 0xC004, [0x0A]],
            ['event', 0xC005, [0x9C]],
            ['event', 0xC006, [0x1E]],
            ['command', 0xC007, [0xF3, 0xF0]],
        ]);
        assert.deepStrictEqual(records.filter((r) => r.kind === 'event').slice(0, 2).map((r) => [r.name, r.value, r.ticks]), [
            ['Driver state', 0x3C, undefined],
            ['Track duration', undefined, 30],
        ]);
    });
    await test('scaffold has the four views and the three columns; Alchemy is gone', () => {
        const html = buildScriptsTabHtml();
        for (const v of ['room', 'map', 'anim', 'music']) assert.ok(html.includes('data-scr-view="' + v + '"'), v);
        assert.ok(!html.includes('data-scr-view="alchemy"'));
        for (const id of ['scr-rail', 'scr-mid', 'scr-side']) assert.ok(html.includes('id="' + id + '"'), id);
    });
    await test('the radar page carries the tab and its script', () => {
        const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
        assert.ok(html.includes('data-tab="scripts"'));
        assert.ok(html.includes('function setupScriptsTab'));
        assert.ok(!html.includes('__SCRIPTS_JS__'));
        assert.ok(html.includes('ScriptsMaps'));
    });
    await test('sectionMap handles non-exclusive nested headers and single-line banners', () => {
        const ctx = {};
        require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'dist', 'webview', 'scripts-listing.js'), 'utf8'), ctx);
        const usage = ctx.ScriptsListing;
        const sections = [
            { id: 0, depth: 0, kind: 'room_init', title: 'Room initialization', summary: 'init', startLine: 0, endLine: 3, lines: [0, 1, 2, 3], ownLines: [0, 3], startAddr: 1, endAddr: 4, instructionCount: 4, ownInstructionCount: 2, init: { checksInAnimation: false, checksChangeMusic: false, selectorsRead: [], missingInvariants: ['dog'], contains: ['debug', 'cutscene'] } },
            { id: 1, parentId: 0, depth: 1, kind: 'debug', title: 'Debug', summary: 'dbg', startLine: 0, endLine: 1, lines: [0, 1], ownLines: [0, 1], startAddr: 1, endAddr: 2, instructionCount: 1, ownInstructionCount: 1 },
            { id: 2, parentId: 0, depth: 1, kind: 'cutscene', title: 'Cutscene', summary: 'scn', condition: 'VERY_LONG_CONDITION_EXPRESSION_THAT_EXCEEDS_LIMIT', startLine: 2, endLine: 2, lines: [2], ownLines: [2], startAddr: 3, endAddr: 3, instructionCount: 1, ownInstructionCount: 1 },
        ];
        const map = usage.sectionMap(sections, [0, 1, 2, 3], () => true);
        assert.strictEqual(map.headers[0].length, 2, 'same-line parent and nested child both emit headers');
        assert.deepStrictEqual([...map.inKinds[0]], ['room_init', 'debug']);
        assert.deepStrictEqual([...map.inKinds[2]], ['room_init', 'cutscene']);
        assert.deepStrictEqual([...map.inKinds[3]], ['room_init']);
        assert.ok(usage.sectionRowClass(map, 2, 3, false).includes('scr-in-cutscene'));
        assert.ok(usage.sectionRowClass(map, 2, 3, false).includes('scr-in-outer-room_init'));
        assert.strictEqual(usage.sectionRowAttr(map, 2), ' data-secs="room_init,cutscene"');
        const hdr0 = usage.sectionHeadersHtml(map.headers[0], 2, map.parentKinds);
        assert.ok(hdr0.includes('scr-sec-nested') && hdr0.includes('scr-in-outer-room_init') && hdr0.includes('↳ ⚑') && hdr0.includes('scr-sec-row'));
        const row0Body = hdr0.split('<div class="scr-sec-row">')[1].split('</div>')[0];
        assert.ok(!row0Body.includes('missing:') && hdr0.includes('missing: dog'), 'verbose missing invariants live in tooltip, not inline header');
        const hdr2 = usage.sectionHeadersHtml(map.headers[2], 2, map.parentKinds);
        assert.ok(hdr2.includes('…</code>') && hdr2.includes('title="VERY_LONG_CONDITION_EXPRESSION_THAT_EXCEEDS_LIMIT"'));
    });
}

async function romChecks(rom) {
    console.log('\nScripts tab — ROM');
    const rooms = require('../../dist/games/evermore/scripts-tab/model/rooms');
    const { alchemyModel } = require('../../dist/games/evermore/scripts-tab/model/alchemy');
    const music = require('../../dist/games/evermore/music');

    await test('every room decodes its scripts', () => {
        for (const r of rooms.roomList()) assert.ok(!rooms.roomScripts(rom, r.id).error, 'room ' + r.idHex);
    });
    await test("Fire Eyes' Village: 34 triggers and 15 entrances, a step-on box in picture pixels", () => {
        const r = rooms.roomScripts(rom, 0x25);
        assert.strictEqual(r.scripts.filter((s) => s.kind !== 'entrance').length, 34);
        assert.strictEqual(r.scripts.filter((s) => s.kind === 'entrance').length, 15);
        const e0 = r.scripts.find((s) => s.key === 'entrance:0');
        assert.ok(e0 && e0.rows.length > 0);
        const s0 = r.scripts.find((s) => s.key === 'step:0');
        assert.strictEqual(s0.addrHex, '$94BEEA');
        assert.ok(s0.box.w > 0 && s0.box.h > 0 && s0.box.x >= 0 && s0.box.y >= 0);
        const enter = r.scripts.find((s) => s.key === 'enter');
        assert.strictEqual(enter.classification.reason, 'enter_redirect');
        assert.ok(enter.classification.enterAudit && Array.isArray(enter.classification.enterAudit.missingInvariants));
        assert.ok(r.merged.sections && r.merged.sections.length >= 1, 'merged enter script is segmented into semantic blocks');
        const thraxx = rooms.roomScripts(rom, 0x18);
        const { sectionsAtLine, extractExitLogic } = require('../../dist/games/evermore/script-model');
        assert.strictEqual(thraxx.scripts.find((s) => s.key === 'enter').classification.reason, 'enter');
        const thInit = thraxx.merged.sections.filter((sec) => sec.kind === 'room_init' && sec.depth === 0);
        assert.ok(thInit.length >= 1, 'Thraxx has top-level room_init');
        const thKids = thraxx.merged.sections.filter((sec) => sec.parentId === thInit[0].id);
        assert.ok(thKids.some((sec) => sec.kind === 'debug') && !thKids.some((sec) => sec.kind === 'cutscene' || sec.kind === 'boss'), 'Thraxx room_init nests only debug');
        assert.ok(thraxx.merged.sections.some((sec) => sec.kind === 'boss' && sec.depth === 0), 'Thraxx boss setup is top-level boss block');
        assert.ok(thraxx.merged.sections.some((sec) => sec.kind === 'cutscene' && sec.depth === 0), 'Thraxx showcase cutscene is top-level');
        const dbgLine = thKids.find((sec) => sec.kind === 'debug').startLine;
        assert.deepStrictEqual(sectionsAtLine(thraxx.merged.sections, dbgLine).map((s) => s.kind), ['room_init', 'debug']);
        assert.ok(thraxx.merged.sections.some((sec) => sec.kind === 'loop' && sec.depth === 0), 'Thraxx keeps trailing boss loops at top level');
        const jungleStart = rooms.roomScripts(rom, 0x38);
        assert.ok(jungleStart.merged.sections.some((sec) => sec.kind === 'cutscene' && sec.depth === 0 && sec.condition === 'RUNNING_SHOWCASE'), '0x38 RUNNING_SHOWCASE is top-level Cutscene');
        const firePit = rooms.roomScripts(rom, 0x04);
        const fpInit = firePit.merged.sections.filter((sec) => sec.kind === 'room_init' && sec.depth === 0);
        assert.ok(fpInit.length >= 1, 'Fire pit has top-level room_init');
        assert.ok(firePit.merged.sections.some((sec) => sec.kind === 'enter' && sec.depth === 0), 'Fire pit arrival block is top-level');
        assert.ok(firePit.merged.sections.some((sec) => sec.kind === 'cutscene' && sec.depth === 0), 'Fire pit cutscene is top-level');
        const fpStep1 = rooms.triggerMerged(rom, firePit, 'step:1').merged;
        assert.ok(!fpStep1.sections.some((sec) => sec.kind === 'puzzle'), '0x04 step:1 has no bogus Switch / puzzle splits on dialog/Windwalker ops');
        assert.ok(fpStep1.sections.some((sec) => sec.kind === 'exit_room'), '0x04 step:1 detects exit_room blocks');
        const firePitsBoth = rooms.roomScripts(rom, 0x36);
        assert.ok(firePitsBoth.exits.some((e) => e.scriptKey === 'enter'), '0x36 exits list includes exits inside Enter script');
        const nobExits = firePitsBoth.merged.sections.filter((sec) => sec.kind === 'exit_room' && sec.title.includes('Nobilia'));
        assert.strictEqual(nobExits.length, 1, '0x36 mode7_scene + load_map produces 1 Nobilia exit_room (no duplicate)');
        assert.strictEqual(nobExits[0].instructionCount, 2, '0x36 Nobilia exit_room is minimal (2 ins)');
        const fp36Cut = firePitsBoth.merged.sections.find((sec) => sec.kind === 'cutscene' && sec.condition === 'INSIDE_OUTRO' && sec.startLine > 200);
        assert.ok(fp36Cut && fp36Cut.depth === 0 && !firePitsBoth.merged.lines[fp36Cut.startLine].summary.includes('else if'), 'else-if cutscene is top-level and banner starts inside branch body');
        const feStep5 = rooms.triggerMerged(rom, r, 'step:5').merged;
        assert.ok(!feStep5.sections.some((sec) => sec.kind === 'puzzle'), '0x25 step:5 absorbs HUT_HOUSE_TO_ENTER=7 into Exit room without puzzle block');
        const hut = rooms.roomScripts(rom, 0x33);
        assert.strictEqual(hut.merged.sections.length, 1, 'Strong Heart enter script collapses into 1 single room_init block');
        assert.strictEqual(hut.merged.sections[0].kind, 'room_init');
        const hutExit = hut.scripts.find((s) => s.key === 'step:0');
        assert.strictEqual(hutExit.classification.reason, 'exit_door');
        assert.strictEqual(hutExit.classification.exitSplit.clean, true);
        assert.strictEqual(hutExit.sections.length, 1);
        assert.strictEqual(hutExit.sections[0].kind, 'exit_room');
        assert.strictEqual(hutExit.sections[0].exit.splitClean, true);
        const feCutExit = rooms.triggerMerged(rom, r, 'step:9').merged;
        const feTop = feCutExit.sections.filter((s) => s.depth === 0);
        assert.ok(feTop.length >= 2 && feTop[feTop.length - 1].kind === 'exit_room', 'cutscene transition splits scene blocks from trailing exit_room block');
        const feExt = extractExitLogic(feCutExit.sections);
        assert.strictEqual(feExt.length, 1);
        assert.ok(feExt[0].exitLines.length >= 3);
        const ebKeep = rooms.roomScripts(rom, 0x7b);
        const ebExit4 = rooms.triggerMerged(rom, ebKeep, 'step:4').merged;
        assert.ok(!ebExit4.sections.some((s) => s.kind === 'puzzle'), '0x7b step:4 has zero puzzle blocks');
        const ebExitSec = ebExit4.sections.find((s) => s.kind === 'exit_room');
        assert.strictEqual(ebExitSec.instructionCount, 3, '0x7b step:4 keeps exit_room minimal (3 ins)');
        const ebExt4 = extractExitLogic(ebExit4.sections);
        assert.strictEqual(ebExt4[0].exitAddrs.length, 3, '0x7b step:4 extracts only the 3 exit instructions');
        const shInside = rooms.roomScripts(rom, 0x34);
        const shStep0 = rooms.triggerMerged(rom, shInside, 'step:0').merged;
        assert.ok(!shStep0.sections.some((s) => s.kind === 'puzzle'), '0x34 step:0 leaves music_volume(100%) unmarked with zero puzzle blocks');
        assert.strictEqual(shStep0.sections.length, 1);
        assert.strictEqual(shStep0.sections[0].kind, 'exit_room');
        assert.strictEqual(shStep0.sections[0].instructionCount, 3);
        assert.ok(!firePitsBoth.merged.sections.some((s) => s.kind === 'puzzle'), '0x36 enter has zero puzzle blocks');
        const keepQueen = rooms.roomScripts(rom, 0x0d);
        assert.ok(keepQueen.merged.sections.some((s) => s.kind === 'cutscene') && keepQueen.merged.sections.some((s) => s.kind === 'exit_room' && s.instructionCount <= 3), '0x0d enter splits open call into cutscene + minimal exit_room');
        const kqExit = rooms.triggerMerged(rom, keepQueen, 'step:3').merged;
        const kqExt = extractExitLogic(kqExit.sections);
        assert.strictEqual(kqExt.length, 1);
        assert.strictEqual(kqExt[0].exitAddrs.length, 3, '0x0d step:3 exit_room is minimal (3 ins)');
        const p = rooms.roomPicture(rom, 0x25);
        assert.ok(p.uri.startsWith('data:image/png'));
        assert.ok(s0.box.x + s0.box.w <= p.width && s0.box.y + s0.box.h <= p.height);
    });
    await test('maps: every room blob splits into sections that add up to the blob', () => {
        const { mapSections } = require('../../dist/games/evermore/scripts-tab/model/map-sections');
        for (let id = 0; id < 127; id++) {
            const m = mapSections(rom, id);
            assert.ok(!m.error, id + ': ' + m.error);
            assert.strictEqual(m.sections.reduce((a, x) => a + x.size, 0), m.blob.size, 'room ' + id);
            assert.strictEqual(m.sections.reduce((a, x) => a + x.bytes.length / 2, 0), m.blob.size, 'room ' + id + ' bytes');
        }
        const m = mapSections(rom, 0x38);
        assert.strictEqual(m.sections.find((x) => x.key === 'step').items.length, 2);
        assert.strictEqual(m.sections.find((x) => x.key === 's4').items.length, 94);
    });
    await test('maps: every object\'s items cover its whole object area (record, step descriptors, stamps)', () => {
        const { mapSections } = require('../../dist/games/evermore/scripts-tab/model/map-sections');
        for (let id = 0; id < 127; id++) {
            const a = mapSections(rom, id).sections.find((x) => x.key === 'area');
            const cov = new Uint8Array(a.size);
            a.items.filter((i) => !i.sub).forEach((i) => i.ranges.forEach(([o, n]) => cov.fill(1, o, o + n)));
            assert.strictEqual(cov.reduce((x, y) => x + y, 0), a.size, 'room ' + id);
        }
        const fam = mapSections(rom, 0x44).sections.find((x) => x.key === 'families');
        assert.strictEqual(fam.items.length, 12);
        assert.ok(fam.items[7].label.includes('set 2 ($7E:2437 = 7)'));
        assert.ok(fam.fields.some((f) => f.name === 'empty slots'));
    });
    await test('maps: a metatile taken apart, a channel\'s frames, an object\'s states', () => {
        const { mapView } = require('../../dist/games/evermore/scripts-tab/model/map-views');
        const mt = mapView(rom, 0x38, 'mt:3').panels[0];
        assert.strictEqual(mt.images.length, 4);
        assert.ok(mt.rows.some((r) => r[0] === 'collision word'));
        const ch = mapView(rom, 0x38, 'anim:0').panels[0];
        assert.ok(ch.frames.length > 1 && ch.frames[0].uri.startsWith('data:image/png'));
        const obj = mapView(rom, 0x03, 'obj:0').panels;
        assert.strictEqual(obj[0].images.length, 6, 'five steps, six states');
        assert.strictEqual(obj[0].frames.length, 6);
        assert.strictEqual(obj[1].image.uri, '@room');
        assert.ok(obj[1].image.boxes.some((b) => b.key === 'obj:0' && b.on));
        const sets = mapView(rom, 0x44, 'families').panels[0].sets;
        assert.strictEqual(sets.length, 2);
        assert.strictEqual(sets[1].rows.filter((r) => !r.colors).length, 2, 'set 2 loads 5 of 7');
    });
    await test('maps: a cuttable metatile shows its whole swap chain', () => {
        const { mapView } = require('../../dist/games/evermore/scripts-tab/model/map-views');
        const p = mapView(rom, 0x38, 'grass:0').panels;
        assert.ok(p.some((x) => x.title.startsWith('Cut: swap chain') && x.images.length >= 2));
        const anim = mapView(rom, 0x38, 'anim:0').panels[0];
        assert.ok(/\d+ metatiles use it/.test(anim.note));
    });
    await test('alchemy: 35 formulas, Acid Rain and Laser share $91:86F0, which names $583E', () => {
        const m = alchemyModel(rom);
        assert.strictEqual(m.formulas.length, 35);
        const acid = m.formulas.find((f) => f.name === 'Acid Rain');
        const laser = m.formulas.find((f) => f.name === 'Laser');
        assert.strictEqual(acid.blockHex, '$91:86F0');
        assert.strictEqual(laser.block, acid.block);
        assert.deepStrictEqual(acid.records.map((r) => r.recHex), ['$583E']);
        assert.ok(acid.records[0].effect);
        assert.strictEqual(m.effects.length, 33);
    });
    await test('music: every track has a sequence; Main Title has 8 tracks at $C231', () => {
        const list = music.buildMusicModel(rom).music;
        for (const t of list) assert.ok(music.trackSequence(rom, t.id), 'music ' + t.id);
        const s = music.trackSequence(rom, 0);
        assert.strictEqual(s.start, 0xC231);
        assert.strictEqual(s.tracks.length, 8);
        assert.deepStrictEqual(s.tracks.map((t) => t.aram), [0xC242, 0xC269, 0xC2A7, 0xC2E6, 0xC2FC, 0xC319, 0xC349, 0xC373]);
        const repeat = s.tracks[0].decoded.find((r) => r.name === 'Repeat phrase');
        assert.ok(repeat);
        assert.strictEqual(repeat.phraseStart, 0xC244);
        assert.strictEqual(repeat.phraseEnd, 0xC24B);
        assert.strictEqual(repeat.bytes.length, 10);
        assert.deepStrictEqual(s.tracks[0].decoded.filter((r) => r.kind === 'event').slice(0, 3).map((r) => [r.address, r.name, r.value, r.ticks]), [
            [0xC246, 'Driver state', 0x73, undefined],
            [0xC247, 'Driver state', 0x3C, undefined],
            [0xC248, 'Track duration', undefined, 30],
        ]);
        assert.deepStrictEqual(s.tracks[1].decoded.filter((r) => r.kind === 'event').slice(0, 4).map((r) => [r.address, r.name, r.value, r.ticks]), [
            [0xC270, 'Driver state', 0x3C, undefined],
            [0xC271, 'Track duration', undefined, 10],
            [0xC272, 'Driver state', 0x73, undefined],
            [0xC273, 'Driver state', 0x3C, undefined],
        ]);
        for (const track of s.tracks) {
            for (const record of track.decoded.filter((r) => r.name === 'Repeat phrase')) assert.strictEqual(record.bytes.length, 10);
        }
    });
    await test('music: Main Title plays silently on several voices', async () => {
        const tl = await music.trackTimeline(rom, 0, 10);
        assert.strictEqual(tl.frames, 600);
        assert.ok(new Set(tl.notes.map((n) => n.v)).size >= 5);
        assert.ok(tl.notes.every((n) => n.f1 > n.f0));
    });
    await test('host: index, room, map, animation and simulation answers', async () => {
        const { handleScriptsMessage } = require('../../dist/games/evermore/scripts-tab');
        const posted = [];
        const deps = hostDeps(rom, posted);
        handleScriptsMessage({ command: 'scriptsInit' }, deps);
        const ix = posted.pop();
        assert.strictEqual(ix.command, 'scriptsIndex');
        assert.strictEqual(ix.animations.length, 783);
        assert.strictEqual(ix.formulas, undefined);
        assert.strictEqual(ix.music.length, 70);
        assert.ok(ix.animations.some((a) => a.effect) && ix.animations.some((a) => /^alchemy · /.test(a.label)), 'alchemy effects stay marked in Animations');
        handleScriptsMessage({ command: 'scriptsMap', id: 0x38 }, deps);
        const map = posted.pop();
        assert.strictEqual(map.map.sections.length, 12);
        assert.ok(map.map.sections.find((x) => x.key === 'block3').items.length > 1000, 'every metatile is an item');
        assert.ok(map.picture.uri.startsWith('data:image/png'));
        handleScriptsMessage({ command: 'scriptsMapView', id: 0x38, key: 'cell:5:5' }, deps);
        assert.ok(posted.pop().panels[0].title.startsWith('Cell (5,5)'));
        handleScriptsMessage({ command: 'scriptsAnim', key: 'k', record: 0x583E, facing: 8 }, deps);
        const a = posted.pop();
        assert.ok(a.anim && a.anim.frames.length > 0 && a.anim.frames[0].png.startsWith('data:image/png'));
        handleScriptsMessage({ command: 'scriptsSim', room: 0x25, key: 'step:0' }, deps);
        const sim = posted.pop();
        assert.ok(/fun step_on_0\(\)/.test(sim.everscript.text));
        assert.deepStrictEqual(sim.clusters.map((c) => c.kind), ['loot', 'transition', 'dialog']);
    });
    await test('icons: entity cells show what they were given, the camera and the unknown are emoji, a computed object index is read live', async () => {
        const { handleScriptsMessage } = require('../../dist/games/evermore/scripts-tab');
        const posted = [];
        const deps = hostDeps(rom, posted);
        handleScriptsMessage({ command: 'scriptsRoom', id: 3 }, deps);
        const refs = posted.pop().room.merged.lines.flatMap((l) => l.icons || []);
        assert.ok(refs.some((r) => r.find === 'arg.entity_1' && r.key.startsWith('enemy:')), 'arg.entity_1: the character spawned into it');
        assert.ok(refs.some((r) => r.key.startsWith('split:portrait:boy|') && r.find === 'active'), 'active() outside an if that tests it: the Boy | the Dog');
        // Crustacia's west shore: the lift is a placeholder the enter script animates and keeps in <0x24d7>; step-on 0 moves it.
        handleScriptsMessage({ command: 'scriptsRoom', id: 7 }, deps);
        const shore = posted.pop();
        assert.ok(shore.room.merged.lines.some((l) => /^spawn\(PLACEHOLDER/.test(l.summary) && (l.icons || []).some((i) => i.key === 'anim:112')), 'the placeholder is drawn as LIFT_MOVING');
        assert.ok(shore.icons['anim:112'] && shore.icons['anim:112'].startsWith('data:image/png'));
        assert.strictEqual(shore.room.scripts.find((x) => x.key === 'b:12').lootKey, 'weapon:12', 'the axe wall: the bronze axe it tests');
        handleScriptsMessage({ command: 'scriptsMerged', id: 7, key: 'step:0' }, deps);
        const lift = posted.pop().merged.lines;
        assert.ok(lift.some((l) => (l.icons || []).some((i) => (i.find === 'CUTSCENE_ACTOR_ENTITY_D7' || i.find === '<0x24d7>') && i.key === 'anim:112')), '<0x24d7> in a trigger: the lift the enter script put there');
        handleScriptsMessage({ command: 'scriptsRoom', id: 1 }, deps);
        posted.pop();
        handleScriptsMessage({ command: 'scriptsMerged', id: 1, key: 'step:2' }, deps);
        assert.ok(posted.pop().merged.lines.some((l) => l.summary.startsWith('text("[SLOW]Hey, kid![PAUSE:3d] Give me a hand with this snake!')), 'a text key reads as its string, in everscript\'s tokens');
        handleScriptsMessage({ command: 'scriptsRoom', id: 0x43 }, deps);
        const live = posted.pop().room.merged.lines.flatMap((l) => l.icons || []).find((r) => r.live);
        assert.ok(live && live.group && live.find === 'object', 'object[<0x24f9>]: after the whole object, read live');
        // The running game holds 5 in every cell: the object read is 5 (one read covers every cell).
        let reads = 0;
        deps.readMemory = async (bus, len) => { reads++; assert.ok(bus >= 0x7E2258); return new Uint8Array(len).fill(0).map((_, i) => (i % 2 ? 0 : 5)); };
        handleScriptsMessage({ command: 'scriptsLive', id: 0x43, ids: [live.live] }, deps);
        await new Promise((r) => setTimeout(r, 50));
        const got = posted.pop();
        assert.strictEqual(reads, 1);
        assert.ok(/^object:67:5:\d+$/.test(got.keys[live.live]), JSON.stringify(got.keys));
        assert.ok(got.icons[got.keys[live.live]].startsWith('data:image/png'));
        deps.readMemory = () => Promise.reject(new Error('The emulator is not open'));
        handleScriptsMessage({ command: 'scriptsLive', id: 0x43, ids: [live.live] }, deps);
        await new Promise((r) => setTimeout(r, 50));
        assert.strictEqual(posted.pop().keys[live.live], null);
    });
}

async function dom(rom) {
    let chromium;
    try { ({ chromium } = require('playwright')); } catch { console.log('\nScripts tab DOM: playwright not installed — skipped'); return; }
    let browser;
    try { browser = await chromium.launch(); } catch (e) { console.log('\nScripts tab DOM: no browser — skipped'); return; }
    console.log('\nScripts tab — DOM');
    const { handleScriptsMessage } = require('../../dist/games/evermore/scripts-tab');
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const stub = '<script>window.__posted=[];window.acquireVsCodeApi=function(){return{postMessage:function(m){window.__posted.push(m)},getState:function(){return null},setState:function(){}}};<\/script>';
    const html = renderRadarHtml({ kind: 'function', name: 'f', startLine: 0, endLine: 1 }, new Map(), [], new Map(), new Map(), [], 'radar', null);
    await page.setContent(html.replace('<head>', '<head>' + stub));
    const out = [];
    const deps = hostDeps(rom, out);
    // Answers what the page asked, as extension.js would.
    const pump = async () => {
        for (let round = 0; round < 20; round++) {
            const asked = await page.evaluate(() => window.__posted.splice(0).filter((m) => String(m.command).startsWith('scripts')));
            for (const m of asked) handleScriptsMessage(m, deps);
            await new Promise((r) => setTimeout(r, 30));
            const answers = out.splice(0);
            for (const m of answers) await page.evaluate((x) => window.postMessage(x, '*'), m);
            if (!asked.length && !answers.length) return;
        }
    };
    // SCRIPTS_TAB_SHOT=<dir> keeps a screenshot of each view there.
    const shot = async (name) => { if (process.env.SCRIPTS_TAB_SHOT) await page.screenshot({ path: path.join(process.env.SCRIPTS_TAB_SHOT, 'scripts-' + name + '.png') }); };
    await test('opening the tab loads the index', async () => {
        await page.click('.tab[data-tab="scripts"]');
        await pump();
        assert.ok(await page.locator('[data-scr-pick^="room:"]').count() > 100);
    });
    await test('a room shows its listing and its trigger boxes on the map', async () => {
        await page.click('[data-scr-pick="room:37"]');
        await pump();
        assert.strictEqual(await page.locator('.scr-map rect.scr-box').count(), 33);
        await page.click('.scr-map rect[data-scr-script="step:0"]');
        assert.ok((await page.textContent('#scr-mid')).includes('$94BEEA'));
    });
    await test('a door\'s trigger script: the exit part and the entrance part marked', async () => {
        // 0x0E dining room → 0x0D stair hall: step-on #0, load_map at $98:E894 (World tab edge #71;
        // the World tab's "Open in Scripts" calls scrOpenDoor inside the page, the same view).
        await page.click('[data-scr-pick="room:14"]');
        await pump();
        await page.click('.scr-map rect[data-scr-script="step:0"]', { force: true });
        await pump();
        assert.ok(await page.locator('#scr-mid tr.scr-door-exit').count() >= 1, 'the walk-out stays with the exit');
        assert.ok(await page.locator('#scr-mid tr.scr-door-entry').count() >= 1, 'the next-room prep and load_map are the entrance part');
        const parts = await page.$$eval('#scr-mid tr.scr-door-entry, #scr-mid tr.scr-door-exit', (t) => t.map((x) => (x.classList.contains('scr-door-entry') ? 'entry ' : 'exit ') + ((x.querySelector('.scr-s') || {}).textContent || '')));
        assert.ok(parts.some((p) => p.startsWith('entry load_map(')), 'load_map belongs to the entrance part');
        assert.ok(parts.some((p) => p.startsWith('exit') && p.includes('PREPARE_ROOM_CHANGE')), 'the door global call stays with the exit');
        assert.ok((await page.textContent('#scr-mid')).includes('entrance '), 'the block header counts both parts');
        await shot('door-parts');
    });
    await test('Thraxx\'s chamber: its three variants, the merged enter script greyed per variant, the variant\'s characters on the map', async () => {
        await page.click('[data-scr-pick="room:24"]');
        // The variants come from the worker (seconds for this room): wait for that answer.
        for (let i = 0; i < 600 && !out.some((m) => m.command === 'scriptsVariants' && m.id === 24); i++) {
            await pump();
            await new Promise((r) => setTimeout(r, 100));
        }
        await pump();
        const chips = await page.$$eval('[data-scr-variant]', (els) => els.map((e) => e.textContent.trim()));
        assert.deepStrictEqual(chips, ['1 · Default', '2 · THRAXX_DEAD=True, WINDWALKER_UNLOCKED=True', '3 · THRAXX_DEAD=True']);
        const rowClass = (addr) => page.$$eval('.scr-rows tr', (trs, a) => {
            const tr = trs.find((t) => t.querySelector('.scr-a') && t.querySelector('.scr-a').textContent === a);
            return tr ? tr.className : null;
        }, addr);
        // $93D2A0 places Thraxx's heart, $93D2FD Coleoptera's.
        assert.ok(!/scr-(off|dead)/.test(await rowClass('$93D2A0')) && /scr-off/.test(await rowClass('$93D2FD')));
        const thraxxPicture = await page.getAttribute('.scr-map img', 'src');
        assert.strictEqual(await page.locator('.scr-map image.scr-sprite').count(), 3, 'Thraxx: two claws and his heart');
        assert.ok(await page.locator('.scr-fold[aria-expanded="false"]').count() > 0, 'shared helpers start folded');
        assert.ok(await page.locator('#scr-mid tr.scr-sec-hdr.scr-sec-nested.scr-in-outer-room_init').count() >= 1, 'Thraxx nested debug header preserves outer room_init rail');
        assert.ok(await page.locator('#scr-mid tr[data-secs*=","]').count() >= 1, 'Thraxx debug rows belong to both outer room_init and nested debug');
        await shot('thraxx');
        assert.ok(await page.locator('.scr-rows .sx-kw').count() > 10, 'the lines are coloured');
        await page.click('tr[data-addr="93D235"] [data-goto="93D23B"]');
        assert.ok(await page.$eval('tr[data-addr="93D23B"]', (e) => e.classList.contains('sx-flash')), 'a goto target jumps to its line');
        assert.ok(await page.locator('.scr-rows .sx-warn').count() > 0, 'a signed the sign cannot matter to is squiggled');
        const code = (addr) => page.$eval('tr[data-addr="' + addr + '"] .scr-s', (e) => e.textContent);
        assert.ok((await code('93D23B')).startsWith('if ('), 'structured: if (c) {');
        await page.uncheck('[data-scr-toggle="structured"]');
        assert.ok((await code('93D23B')).startsWith('if! ('), 'unstructured: the instruction as printed');
        assert.strictEqual(await page.$$eval('.scr-rows .scr-s', (els) => els.filter((e) => e.textContent.trim() === '}').length), 0, 'no braces');
        await shot('thraxx-flat');
        await page.check('[data-scr-toggle="structured"]');
        await page.click('[data-scr-variant="1"]');
        assert.ok(/scr-off/.test(await rowClass('$93D2A0')) && !/scr-(off|dead)/.test(await rowClass('$93D2FD')));
        assert.notStrictEqual(await page.getAttribute('.scr-map img', 'src'), thraxxPicture, 'Coleoptera: palette set 7');
        await page.click('[data-scr-variant="2"]');
        assert.strictEqual(await page.locator('.scr-map image.scr-sprite').count(), 0, 'Empty: nobody');
        assert.notStrictEqual(await page.getAttribute('.scr-map img', 'src'), thraxxPicture, 'Empty: the objects it sets change the picture');
        await shot('thraxx-empty');
        assert.ok(await page.locator('#scr-mid img.scr-icon[title^="the last character a spawn placed"]').count() >= 3, 'last_entity(): the arm, the arm, the heart');
        assert.ok(await page.locator('#scr-mid img.scr-icon-obj').count() > 0, 'object[3] = 1: the object in that state');
        await page.click('[data-scr-pick="room:37"]');
        await pump();
        await page.click('.scr-map rect[data-scr-script="step:0"]');
    });
    await test('Strong Heart\'s hut: entry state assumed clear, camera bounds, arrivals, call bars, sliced cells', async () => {
        await page.click('[data-scr-pick="room:51"]');
        for (let i = 0; i < 600 && !out.some((m) => m.command === 'scriptsVariants' && m.id === 51); i++) {
            await pump();
            await new Promise((r) => setTimeout(r, 100));
        }
        await pump();
        const rowClass = (a) => page.getAttribute('#scr-mid tr:has(td.scr-a:text-is("' + a + '"))', 'class');
        // if (!IN_ANIMATION) { … } else { IN_ANIMATION = 0; }: clear on entry, the else does not run, its `} else {` neither.
        assert.ok(/scr-off/.test(await rowClass('$94E60D')) && /scr-off/.test(await rowClass('$94E60A')) && !/scr-off/.test(await rowClass('$94E605')));
        await page.click('[data-scr-assume="IN_ANIMATION"]');
        assert.ok(!/scr-off/.test(await rowClass('$94E60D')) && /scr-off/.test(await rowClass('$94E605')), 'flipped: the other branch');
        await page.click('[data-scr-assume="IN_ANIMATION"]');
        // (0, 0) and (320, 256) restate what the room load set: both warned.
        assert.strictEqual(await page.locator('#scr-mid tr:has(td.scr-a:text-is("$94E611")) .sx-warn, #scr-mid tr:has(td.scr-a:text-is("$94E618")) .sx-warn').count(), 2);
        assert.strictEqual(await page.locator('.scr-map .scr-bounds').count(), 1);
        assert.strictEqual(await page.locator('.scr-arrivals [data-scr-arrive]').count(), 2, 'from the hut inside and the jungle');
        assert.ok(await page.locator('#scr-mid td.scr-called').count() > 0, 'call $92:DE75 is open: its rows carry a bar');
        assert.ok((await page.textContent('#scr-mid')).includes('attach_script(DROP_HOOK, B, LOOT_DUST_REWARD);'));
        assert.strictEqual(await page.locator('#scr-mid img.scr-icon[title="WOLF"]').count(), 1, 'CHANGE_DOGGO = WOLF: the act 1 wolf, drawn from the ROM');
        // Strong Heart's enter script groups into 1 single Room initialization block (not line by line).
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-hdr').count(), 1, 'Strong Heart enter script renders 1 Room initialization block header');
        assert.ok((await page.textContent('#scr-mid tr.scr-sec-hdr')).includes('Room initialization'));
        assert.strictEqual(await page.locator('#scr-mid td.scr-u').count(), 0, 'no per-line usage column');
        await shot('hut');
        // A trigger reads like the enter script: merged (scriptsMerged), structured, its calls folded or open.
        await page.click('.scr-chips [data-scr-script="step:0"]');
        await pump();
        assert.ok(await page.locator('#scr-mid table.scr-rows .scr-fold').count() > 0, 'the step-on trigger is merged: its calls fold');
        assert.ok((await page.textContent('#scr-mid')).includes('load_map('));
        assert.ok((await page.textContent('#scr-mid .scr-cls-bar')).includes('Exit door'), 'classification bar shows inferred exit reason');
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-hdr').count(), 1, 'exit trigger renders 1 Exit room block header');
        assert.ok((await page.textContent('#scr-mid tr.scr-sec-hdr')).includes('Exit room'));
        assert.ok(await page.locator('.scr-chips [data-scr-exit]').count() >= 2, 'top Exit chips list outgoing exits');
        await page.uncheck('[data-scr-toggle="blocks"]');
        assert.strictEqual(await page.locator('#scr-mid .scr-cls-bar').count(), 0, 'toggling Blocks off hides classification bar');
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-hdr').count(), 0, 'toggling Blocks off hides block headers');
        await page.check('[data-scr-toggle="blocks"]');
        assert.ok(await page.locator('#scr-mid .scr-cls-bar').count() === 1 && await page.locator('#scr-mid tr.scr-sec-hdr').count() === 1);
        await shot('hut-step');
        // 0x36 (Fire pits > both pits): Exit chip from Enter + unbroken nested Debug rail + else-if body banner + zero Switch / puzzle banners
        await page.click('[data-scr-pick="room:54"]');
        await pump();
        assert.ok(await page.locator('.scr-chips [data-scr-exit^="enter|"]').count() >= 1, '0x36 Exit chips include exits from inside Enter');
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-puzzle').count(), 0, '0x36 enter shows zero Switch / puzzle banners');
        await shot('firepits');
        await page.click('.scr-chips [data-scr-exit^="enter|"]');
        assert.ok(await page.locator('#scr-mid tr.sx-flash').count() === 1, 'clicking an Exit chip flashes its load_map line');
        // 0x04 step:1 (Crustacia fire pit takeoff): clean Cutscene + Exit room with zero Switch / puzzle splits
        await page.click('[data-scr-pick="room:4"]');
        await pump();
        await page.click('.scr-chips [data-scr-script="step:1"]');
        await pump();
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-puzzle').count(), 0, '0x04 step:1 shows zero Switch / puzzle banners');
        await shot('firepit-step1');
        await page.click('[data-scr-pick="room:13"]');
        await pump();
        await shot('ebon-0d');
        await page.click('[data-scr-pick="room:56"]');
        await pump();
        await shot('south-jungle');
        await page.click('[data-scr-pick="room:51"]');
        await pump();
        await page.click('.scr-arrivals [data-scr-arrive^="52|"]');
        await pump();
        assert.ok((await page.textContent('#scr-mid')).includes('inside'), 'an arrival opens the room it comes from');
        await page.click('.scr-chips [data-scr-script="step:0"]');
        await pump();
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-puzzle').count(), 0, '0x34 step:0 shows zero Switch / puzzle banners');
        assert.strictEqual(await page.locator('#scr-mid tr.scr-sec-hdr').count(), 1, '0x34 step:0 shows only 1 Exit room banner');
        await shot('hut-inside-step0');
        await page.click('[data-scr-pick="room:37"]');
        await pump();
        await page.click('.scr-map rect[data-scr-script="step:0"]');
    });
    await test('money in the era\'s currency, numbers in decimal and the Hex toggle, trigger chips with their spot and their loot', async () => {
        await page.click('[data-scr-pick="room:5"]');
        await pump();
        const mid = () => page.textContent('#scr-mid');
        assert.ok((await mid()).includes('PRIZE_2_QTY = 40;'), 'decimal');
        assert.ok(await page.locator('#scr-mid img.scr-icon[title^="money"]').count() > 0, 'PRIZE_2_DROP = MONEY: the swamp\'s currency');
        await page.check('[data-scr-toggle="hex"]');
        assert.ok((await mid()).includes('PRIZE_2_QTY = 0x28;'), 'hex');
        await page.uncheck('[data-scr-toggle="hex"]');
        await page.click('[data-scr-pick="room:37"]');
        await pump();
        assert.ok(await page.locator('.scr-chips .scr-chip-pic').count() > 10, 'each trigger chip shows its spot');
        assert.ok(await page.locator('.scr-chips img.scr-chip-loot').count() > 5, 'a pickup shows what it gives');
        if (process.env.SCRIPTS_TAB_SHOT) await page.locator('.scr-chips').screenshot({ path: path.join(process.env.SCRIPTS_TAB_SHOT, 'scripts-chips.png') });
        await page.click('.scr-map rect[data-scr-script="step:0"]');
    });
    await test('the Everscript toggle shows the simulation, Clusters groups the triggers', async () => {
        await page.check('[data-scr-toggle="everscript"]');
        await pump();
        assert.ok((await page.textContent('.scr-evs')).includes('fun step_on_0()'));
        await page.check('[data-scr-toggle="clusters"]');
        await pump();
        assert.ok((await page.textContent('.scr-chips')).includes('20 pickups'));
        await shot('everscript');
    });
    await test('an animation record plays on the right', async () => {
        await page.click('[data-scr-view="anim"]');
        await page.fill('#scr-search', '583E');
        await page.click('[data-scr-pick="record:22590"]');
        await pump();
        await page.waitForFunction(() => { const i = document.getElementById('scr-anim-img'); return i && i.src.startsWith('data:image/png'); });
        assert.ok(await page.locator('.scr-anim-rows tr.scr-lit').count() > 0);
        await shot('animation');
    });
    await test('a map shows its sections; picking a cell takes its metatile apart', async () => {
        await page.fill('#scr-search', '');
        await page.click('[data-scr-view="map"]');
        await page.click('[data-scr-pick="map:56"]');
        await pump();
        assert.strictEqual(await page.locator(".scr-msec").count(), 12);
        assert.ok((await page.textContent('#scr-side')).includes('83×91'));
        await page.click('.scr-msec-h[data-scr-msel="block2"]');
        await pump();
        const img = page.locator('#scr-side img[data-scr-mpick="cell"]');
        const box = await img.boundingBox();
        await page.mouse.click(box.x + box.width * 5.5 / 83, box.y + box.height * 5.5 / 91);
        await pump();
        assert.ok((await page.textContent('#scr-side')).includes('Cell (5,5)'));
        assert.strictEqual(await page.locator('#scr-side .scr-mgallery img').count(), 4);
        await shot('map-metatile');
    });
    await test('a map\'s animation channel plays its frames', async () => {
        await page.click('.scr-msec-h[data-scr-msel="anim"]');
        await page.click('[data-scr-msel="anim:0"]');
        await pump();
        // Frame 0 holds 127 ticks (about 2 s), then the player moves on.
        await page.waitForSelector('[data-scr-frame="0"].scr-on');
        await page.waitForSelector('[data-scr-frame="1"].scr-on', { timeout: 4000 });
        assert.ok(await page.locator('.scr-dump .scr-lit').count() > 4, 'the channel\'s descriptor and its frame list are lit');
        await shot('map-animation');
    });
    await test('hovering an object\'s box lights its item and its bytes; its states play', async () => {
        await page.click('[data-scr-pick="map:3"]');
        await pump();
        await page.click('.scr-msec-h[data-scr-msel="area"]');
        await pump();
        await page.hover('#scr-side rect[data-mk="obj:0"]');
        assert.ok(await page.locator('#scr-mid .scr-item.scr-hot').count() >= 6, 'the object and its five steps');
        assert.ok(await page.locator('#scr-mid .scr-dump .scr-hot').count() > 10);
        await page.click('#scr-side rect[data-mk="obj:0"]');
        await pump();
        assert.strictEqual(await page.locator('#scr-side .scr-mframes img').count(), 6);
        await shot('map-object');
        await page.click('.scr-msec-h[data-scr-msel="families"]');
        await pump();
        await shot('map-palettes');
    });
    await test('a music track shows its sequence and the silent player', async () => {
        await page.click('[data-scr-view="music"]');
        await page.click('[data-scr-pick="track:0"]');
        await pump();
        await page.waitForSelector('#scr-lanes');
        assert.strictEqual(await page.locator('.scr-track').count(), 8);
        const firstTrack = page.locator('.scr-track').first();
        assert.strictEqual(await firstTrack.locator('.scr-seq-byte').nth(2).textContent(), 'F5');
        assert.ok(await firstTrack.locator('.scr-seq-byte').nth(2).evaluate((el) => el.classList.contains('scr-unknown')));
        assert.ok((await firstTrack.textContent()).includes('Repeat phrase'));
        assert.ok((await firstTrack.textContent()).includes('Driver state $9C -> SPC Y $3C'));
        assert.ok((await firstTrack.textContent()).includes('Track duration 30 ticks'));
        assert.deepStrictEqual(await firstTrack.locator('.scr-seq-off').allTextContents(), ['$C242', '$C252', '$C262']);
        assert.strictEqual(await firstTrack.locator('.scr-seq-byte').count(), 39);
        assert.ok(await firstTrack.locator('.scr-seq-byte.scr-cmd').count() > 0);
        assert.ok(await firstTrack.locator('.scr-seq-byte.scr-event').count() >= 2);
        assert.strictEqual(await firstTrack.locator('.scr-seq-byte.scr-cmd').first().textContent(), 'F6');
        await page.click('[data-scr-mplay]');
        await page.waitForTimeout(400);
        const t = parseFloat(await page.textContent('#scr-mtime'));
        assert.ok(t > 0.1, 'playhead moved: ' + t);
        await shot('music');
    });
    await test('no page errors', () => assert.deepStrictEqual(errors, []));
    await browser.close();
}

(async () => {
    await unit();
    if (!fs.existsSync(ROM)) console.log('\nScripts tab — ROM: no ROM, skipped');
    else {
        const rom = fs.readFileSync(ROM);
        await romChecks(rom);
        await dom(rom);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
})();
