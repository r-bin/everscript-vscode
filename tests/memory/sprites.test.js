// TODO port to TS (docs/todo/port-to-ts.md)
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
    readCharacter,
    behaviourNames,
    readAllCharacters,
    inspectRecordFacings,
    CHARACTER_COUNT,
    CHARACTER_TABLE,
    renderAnimation,
    renderAllFacings,
    getRawSpriteIndex,
    renderRawSprite,
    buildSpritesTabHtml,
} = require('../../dist/games/evermore/sprites');

let passed = 0;
let failed = 0;
function test(name, fn) {
    try {
        fn();
        console.log('  ✓ ' + name);
        passed++;
    } catch (e) {
        console.error('  ✗ ' + name + '\n    ' + (e.stack || e.message));
        failed++;
    }
}

console.log('Sprites Subsystem Tests:');

// Resolve test ROM
const romPath = require('../../dist/games').romPath('evermore');
const hasRom = fs.existsSync(romPath);
const rom = hasRom ? fs.readFileSync(romPath) : null;

test('CHARACTER_COUNT and table constant are defined', () => {
    assert.strictEqual(CHARACTER_COUNT, 142);
    assert.strictEqual(CHARACTER_TABLE, 0x8eb678);
});

test('buildSpritesTabHtml produces expected DOM containers', () => {
    const html = buildSpritesTabHtml();
    assert(typeof html === 'string');
    assert(html.includes('data-tab="sprites"'));
    assert(html.includes('id="sp-canvas"'));
    assert(!html.includes('id="sp-raw-canvas"'), 'the raw sprite view is gone (sprites open in soe://)');
    assert(html.includes('data-anim-filter="all"'));
    assert(html.includes('id="sp-scrub-ticks"'));
    assert(html.includes('id="sp-list"'));
    assert(html.includes('id="sp-stats-grid"'));
    assert(html.includes('id="sp-chunks-table"'));
    assert(html.includes('id="sp-anim-sel"'));
    assert(html.includes('id="sp-btn-play"'));
    assert(html.includes('id="sp-chk-body"'));
    assert(html.includes('id="sp-chk-hurt"'));
    assert(html.includes('id="sp-chk-strike"'));
    assert(html.includes('id="sp-btn-all-facings"'));
    assert(html.includes('id="sp-all-grid"'));
});

test('All-Directions grid syncs frames when scrubbing or stepping while paused', () => {
    const vm = require('vm');
    const viewDir = path.join(__dirname, '../../src/games/evermore/sprites/webview/sprites-view');
    const parts = ['01-state.js', '02-pickers.js', '03-playback.js', '05-messages.js', '07-seek.js', '08-all-facings.js']
        .map((f) => fs.readFileSync(path.join(viewDir, f), 'utf8'));

    const makeEl = (tag, id) => {
        const listeners = {};
        const el = {
            tagName: (tag || 'DIV').toUpperCase(),
            id: id || '',
            className: '',
            style: {},
            dataset: {},
            children: [],
            hidden: false,
            disabled: false,
            value: '0',
            textContent: '',
            innerHTML: '',
            clientWidth: 120,
            clientHeight: 120,
            width: 320,
            height: 320,
            classList: {
                _set: new Set(),
                add(...cls) { cls.forEach((c) => this._set.add(c)); },
                remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
                toggle(c, force) {
                    if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); }
                    else if (force) this._set.add(c); else this._set.delete(c);
                },
                contains(c) { return this._set.has(c); },
            },
            appendChild(child) { child.parentElement = el; el.children.push(child); return child; },
            addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
            dispatch(ev, arg) { (listeners[ev] || []).forEach((fn) => fn(arg || {})); },
            querySelectorAll(sel) {
                const out = [];
                const walk = (n) => {
                    for (const ch of (n.children || [])) {
                        if (sel === 'canvas.sp-all-canvas' && ch.tagName === 'CANVAS' && ch.className.includes('sp-all-canvas')) out.push(ch);
                        if (sel === '.sp-seg' && ch.className.includes('sp-seg')) out.push(ch);
                        walk(ch);
                    }
                };
                walk(el);
                return out;
            },
            getContext() {
                return {
                    clearRect() {},
                    drawImage(img) { el.lastDrawn = img.src; },
                    setLineDash() {},
                    strokeRect() {},
                    fillRect() {},
                    fillText() {},
                    beginPath() {},
                    moveTo() {},
                    lineTo() {},
                    stroke() {},
                };
            },
        };
        return el;
    };

    const byId = {};
    for (const id of [
        'sp-canvas', 'sp-all-grid', 'sp-btn-all-facings', 'sp-scrubber', 'sp-scrub-ticks',
        'sp-btn-play', 'sp-btn-step-prev', 'sp-btn-step-next', 'sp-btn-loop', 'sp-frame-info',
        'sp-cur-sprite-addr', 'sp-chunks-body', 'sp-chunks-count',
    ]) byId[id] = makeEl(id === 'sp-canvas' ? 'CANVAS' : 'DIV', id);
    byId['sp-canvas'].parentElement = makeEl('DIV', 'sp-stage');

    const winListeners = {};
    const context = {
        console,
        Math,
        parseInt,
        parseFloat,
        isFinite,
        requestAnimationFrame: () => 0,
        SPRITES_CHARACTERS_DATA: [{ id: 1, name: '<Dog Name>', anims: [{ key: 'walk', offset: 0x34, animRec: 0x4500, category: 'standard' }] }],
        SPRITES_ANIMATIONS: [],
        Image: class MockImage {
            set src(v) { this._src = v; if (this.onload) this.onload(); }
            get src() { return this._src; }
        },
        window: {
            addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
        },
        document: {
            getElementById: (id) => byId[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: (tag) => makeEl(tag, ''),
        },
        // Stubs referenced by 05-messages / 03-playback
        paletteOverride: 0,
        paletteCustomColors: null,
        keepPlayback: false,
        motion: null,
        sideTab: 'anims',
        syncStaminaTo: () => {},
        showStagePalette: () => {},
        renderSpeedReadout: () => {},
        currentPaletteAddr: () => 0,
        walkOn: () => false,
        projectilesOn: () => false,
        aggroRange: () => 0,
        animatesBetweenFrames: () => false,
        sceneCache: {},
    };
    context.window.Image = context.Image;
    vm.createContext(context);
    vm.runInContext(
        '(function() {\n' + parts.join('\n') + '\nwindow.__testState = { setAll: function(v) { allFacingsMode = v; }, getTick: function() { return allTickElapsed; } };\n})();',
        context
    );

    const makeFrames = (prefix) => [0, 1, 2, 3].map((i) => ({
        png: `${prefix}_${i}.png`, ticks: 8, spriteHex: `$0${i}`, spriteIndex: i, spriteAddr: 0xcc0000 + i, chunks: [],
    }));
    const dispatchMsg = (data) => (winListeners.message || []).forEach((fn) => fn({ data }));

    // Pause playback
    byId['sp-btn-play'].dispatch('click');
    dispatchMsg({
        command: 'spriteAnimationData',
        animation: { facing: 0, width: 16, height: 32, originX: 8, originY: 24, totalTicks: 32, frames: makeFrames('main') },
    });
    context.window.__testState.setAll(true);
    dispatchMsg({
        command: 'spriteAnimationAllFacingsData',
        data: {
            facingMode: '4_way',
            recordHex: '$4500',
            declaredCount: 4,
            uniqueCount: 4,
            duplicateGroups: [],
            facings: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map((name, idx) => ({
                name, facing: idx * 2, effectiveFacing: idx * 2, status: 'unique', relation: '',
                sharedWith: [], scriptAddr: 0xc70000 + idx, scriptHex: '$c70000',
                width: 16, height: 32, originX: 8, originY: 24, totalTicks: 32, loopFrom: 0,
                frames: makeFrames(name),
            })),
        },
    });

    const canvases = byId['sp-all-grid'].querySelectorAll('canvas.sp-all-canvas');
    assert.strictEqual(canvases.length, 8);
    assert(canvases.every((c) => c.lastDrawn === `${c.dataset.dir}_0.png`), 'starts at frame 0 across all directions');

    // Scrub cursor to tick 18 (frame 2: ticks 16..23) while paused
    byId['sp-scrubber'].value = '18';
    byId['sp-scrubber'].dispatch('input');
    assert.strictEqual(context.window.__testState.getTick(), 18);
    assert(canvases.every((c) => c.lastDrawn === `${c.dataset.dir}_2.png`), 'scrubbing updates every compass canvas to frame 2');

    // Step forward -> frame 3 (tick 24)
    byId['sp-btn-step-next'].dispatch('click');
    assert.strictEqual(context.window.__testState.getTick(), 24);
    assert(canvases.every((c) => c.lastDrawn === `${c.dataset.dir}_3.png`), 'step next updates every compass canvas to frame 3');

    // Step backward -> frame 2 (tick 16)
    byId['sp-btn-step-prev'].dispatch('click');
    assert.strictEqual(context.window.__testState.getTick(), 16);
    assert(canvases.every((c) => c.lastDrawn === `${c.dataset.dir}_2.png`), 'step prev updates every compass canvas to frame 2');

    // Re-entering All mode while paused on frame 2 keeps tick 16 instead of resetting to 0
    dispatchMsg({
        command: 'spriteAnimationAllFacingsData',
        data: {
            facingMode: '4_way', recordHex: '$4500', declaredCount: 4, uniqueCount: 4, duplicateGroups: [],
            facings: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map((name, idx) => ({
                name, facing: idx * 2, effectiveFacing: idx * 2, status: 'unique', relation: '',
                sharedWith: [], scriptAddr: 0xc70000 + idx, scriptHex: '$c70000',
                width: 16, height: 32, originX: 8, originY: 24, totalTicks: 32, loopFrom: 0,
                frames: makeFrames(name),
            })),
        },
    });
    assert.strictEqual(context.window.__testState.getTick(), 16);
    const reCanvases = byId['sp-all-grid'].querySelectorAll('canvas.sp-all-canvas');
    assert(reCanvases.every((c) => c.lastDrawn === `${c.dataset.dir}_2.png`), 'opening All while paused preserves current frame');
});

if (!rom) {
    console.warn('  [SKIP] ROM-dependent tests skipped because test ROM not found at ' + romPath);
} else {
    test('readCharacter reads Boy (#0) and Dog (#1) with accurate stats and hitboxes', () => {
        const boy = readCharacter(rom, 0);
        assert.strictEqual(boy.id, 0);
        assert.strictEqual(boy.name, '<Boy Name>');
        assert.strictEqual(boy.stats.hp, 30);
        assert.strictEqual(boy.stats.attack, 0);
        assert.strictEqual(boy.stats.radius, 8);
        assert.strictEqual(boy.hitbox.width, 16);
        assert.strictEqual(boy.hitbox.height, 8);
        assert.strictEqual(boy.hurtbox.width, 16);
        assert.strictEqual(boy.hurtbox.height, 16);
        assert(boy.anims.length > 5);
        assert(boy.statMeanings.hp && boy.statMeanings.radius);

        const dog = readCharacter(rom, 1);
        assert.strictEqual(dog.id, 1);
        assert.strictEqual(dog.name, '<Dog Name>');
        assert.strictEqual(dog.stats.hp, 36);
        assert.strictEqual(dog.stats.radius, 16);
        assert.strictEqual(dog.hitbox.width, 32);
        assert.strictEqual(dog.hitbox.height, 16);
        assert.strictEqual(dog.hurtbox.width, 32);
        assert.strictEqual(dog.hurtbox.height, 32);
    });

    test('readAllCharacters reads all 142 characters including Magmar and Carltron Robot', () => {
        const all = readAllCharacters(rom);
        assert.strictEqual(all.length, 142);
        
        const magmar = all[140];
        assert.strictEqual(magmar.id, 140);
        assert.strictEqual(magmar.name, 'Magmar');
        assert(magmar.stats.hp > 0);
        const magmarEnter = magmar.anims.find(a => a.key === 'MAGMAR_ENTER');
        assert(magmarEnter, 'Magmar should have MAGMAR_ENTER external animation');
        assert.strictEqual(magmarEnter.category, 'external');
        assert.strictEqual(magmarEnter.num, 0x00ae);

        const robot = all[141];
        assert.strictEqual(robot.id, 141);
    });

    test('renderAnimation renders standard Boy stand animation', () => {
        const anim = renderAnimation(rom, 0, { key: 'stand', offset: 0x32 }, 8);
        assert(anim, 'Animation render returned null');
        assert(anim.frames.length >= 1);
        assert(anim.width > 0);
        assert(anim.height > 0);
        assert(anim.originX >= 0);
        assert(anim.originY >= 0);
        assert(anim.frames[0].png.startsWith('data:image/png;base64,'));
        assert(anim.frames[0].chunks.length > 0);
    });

    test('renderAnimation renders Magmar enter through the $C43C92 id table (opcode 0x78)', () => {
        const magmar = readCharacter(rom, 140);
        const ext = magmar.anims.find(a => a.key === 'MAGMAR_ENTER');
        assert(ext);
        // Record $4DD2 sits among Magmar's own records ($4DCA..$4DE6). The old
        // $910000 lookup read font graphics and landed on an unrelated record.
        assert.strictEqual(ext.animRec, 0x4dd2);
        const anim = renderAnimation(rom, 140, ext, 8);
        assert(anim, 'Magmar enter animation failed to decode');
        assert.strictEqual(anim.frames.length, 15, 'Magmar enter should decode 15 frames');
        assert.strictEqual(anim.complete, true);
        assert(anim.width > 0);
        assert(anim.height > 0);
        assert(anim.frames[0].png.startsWith('data:image/png;base64,'));
    });

    test('the Boy lists his record as stored; an equipped weapon overwrites fields ($8F:81C9)', () => {
        const boy = readCharacter(rom, 0);
        assert.ok(!boy.anims.some((a) => a.category === 'weapon'), 'no weapon set mixed into his own list');
        const fieldsOf = (w) => Object.fromEntries(w.anims.filter((a) => a.field).map((a) => [a.key, a.field]));
        assert.deepStrictEqual(fieldsOf(boy.weapons[0]), { w_stand: 0x32, w_walk: 0x34, w_run: 0x36, w_atk0: 0x38, w_atk1: 0x3a, w_atk2: 0x3c, w_atk3: 0x3e, w_charge: 0x48, w_damage: 0x40 });
        assert(boy.weapons[0].anims.find((a) => a.key === 'w_idle').animRec > 0, 'Bone Crusher has Idle Fidget extension');
        assert(boy.weapons[0].anims.find((a) => a.key === 'w_idle_rare').animRec > 0, 'Bone Crusher has Idle Fidget (rare) extension');
        assert.strictEqual(boy.weapons[8].anims.find((a) => a.key === 'w_idle').animRec, 0, 'Horn Spear has null Idle Fidget extension');
        assert.strictEqual(boy.weapons[8].anims.find((a) => a.key === 'w_idle_rare').animRec, 0, 'Horn Spear has null Idle Fidget (rare) extension');
        const listed = boy.anims.filter((a) => a.category === 'standard').length + boy.emptyFields.length;
        assert.strictEqual(listed, 12, 'every animation field of the record, empty ones too');
        const dogForm = readCharacter(rom, 1).weapons[2];
        assert.deepStrictEqual(dogForm.anims.filter((a) => a.field).map((a) => a.field), [0x32, 0x34, 0x36, 0x48, 0x40, 0x38, 0x3a, 0x3c, 0x3e], '$8F:9471: slots 0-8 overwrite record fields');
        // $8C:E139: an id from $8000 reads the ROM record at +0x32 + (id & $7FFF); Vigor's are written as ANIMATION_ALL.SLASH_n.
        const vigor = readAllCharacters(rom).find((c) => c.name === 'Vigor');
        const rec = (key) => vigor.anims.find((a) => a.key === key).animRec;
        assert.strictEqual(rec('VIGOR_BIDENT'), rec('atk0'));
        assert.strictEqual(rec('VIGOR_BOOMERANG'), rec('atk1'));
        assert.ok(!readCharacter(rom, 1).anims.some((a) => a.category === 'external' && a.paletteAddr), 'animate() ids load no palette');
        const names = behaviourNames();
        assert.strictEqual(names.find((n) => n.value === 0x10).name, 'ROLL_OR_SHOOT');
        assert.strictEqual(names.filter((n) => /^UNKNOWN/.test(n.name)).length, 0, 'every behaviour is named (docs/entities/ai-behaviours.md)');
    });

    test('getRawSpriteIndex indexes raw sprites starting at $CA0003', () => {
        const index = getRawSpriteIndex(rom);
        assert(Array.isArray(index));
        assert(index.length > 100);
        assert.strictEqual(index[0].address, 0xca0003);
        assert(index[0].width > 0);
        assert(index[0].height > 0);
        assert(index[0].chunkCount > 0);
    });

    test('renderRawSprite decodes individual raw sprite with custom palette', () => {
        const sprite = renderRawSprite(rom, 0xca0003, 0x90b00b);
        assert(sprite, 'Raw sprite rendering failed');
        assert.strictEqual(sprite.address, 0xca0003);
        assert(sprite.png.startsWith('data:image/png;base64,'));
        assert(sprite.chunks.length > 0);
        assert(sprite.width > 0);
        assert(sprite.height > 0);
    });

    test('readCharacter Boy has 15 weapons with full animation sets', () => {
        const boy = readCharacter(rom, 0);
        assert(Array.isArray(boy.weapons), 'Boy should have weapons array');
        assert.strictEqual(boy.weapons.length, 15);
        assert.strictEqual(boy.weapons[0].name, 'Bone Crusher');
        assert.strictEqual(boy.weapons[1].name, 'Gladiator Sword');
        assert.strictEqual(boy.weapons[12].name, 'Bazooka');

        // Bone Crusher animations
        const boneAnims = boy.weapons[0].anims;
        assert(boneAnims.length >= 8);
        const atk0 = boneAnims.find(a => a.key === 'w_atk0');
        assert(atk0, 'Bone Crusher should have w_atk0');

        // Render Bone Crusher atk0 with opcode 0x48 support and strikeBox extraction
        const rendered = renderAnimation(rom, 0, atk0, 0);
        assert(rendered, 'Bone Crusher atk0 should decode successfully');
        // The strike runs before the hold, so the game tests it on one tick only:
        // the pose is a 1-tick striking frame followed by 6 ticks without.
        assert.strictEqual(rendered.frames.length, 5);
        assert.strictEqual(rendered.frames[0].strikeBox, null);
        assert(rendered.frames[1].strikeBox, 'Frame 1 should declare active strike box');
        assert.strictEqual(rendered.frames[1].ticks, 1);
        assert.strictEqual(rendered.frames[2].strikeBox, null);
        assert.strictEqual(rendered.frames[2].spriteAddr, rendered.frames[1].spriteAddr);
        assert.strictEqual(rendered.frames[1].strikeBox.dx, -2);
        assert.strictEqual(rendered.frames[1].strikeBox.dy, -9);
        assert.strictEqual(rendered.frames[1].strikeBox.width, 26);
        assert.strictEqual(rendered.frames[1].strikeBox.height, 11);
    });

    test('global animation ids resolve through $C43C92, not the font bank', () => {
        // Dog ACT3_FALL_2 (0x66) read font bitplanes through $910000; the real
        // id table gives it record $449E, a two-frame animation.
        const dog = readCharacter(rom, 1);
        const fall = dog.anims.find(a => a.key === 'ACT3_FALL_2');
        assert(fall, 'Dog ACT3_FALL_2 should resolve to a real record');
        assert.strictEqual(fall.animRec, 0x449e);

        const magmar = readCharacter(rom, 140);
        const magmarEnter = magmar.anims.find(a => a.key === 'MAGMAR_ENTER');
        assert(magmarEnter, 'Magmar should retain valid MAGMAR_ENTER external animation');
    });
}

if (rom) {
    const { runAnimation } = require('../../dist/games/evermore/maps/animation-vm');
    const { animationGroups, animationIdRecord, ANIMATION_ID_COUNT } = require('../../dist/games/evermore/maps/animation-table');
    const { disassembleScript } = require('../../dist/games/evermore/maps/animation-opcodes');
    const { walkAnimationScript } = require('../../dist/games/evermore/maps/character-animation');
    const { animationScript } = require('../../dist/games/evermore/maps/character-record');
    const { buildAnimationCatalog } = require('../../dist/games/evermore/sprites');

    test('record table splits into 783 animations over 1752 records', () => {
        const groups = animationGroups(rom);
        assert.strictEqual(groups.length, 783);
        assert.strictEqual(groups.reduce((n, g) => n + g.scripts.length, 0), 1752);
        assert.strictEqual(groups.filter(g => g.facings.length === 4).length, 274);
        assert.strictEqual(groups.filter(g => g.facings.length === 8).length, 21);
    });

    test('every character field and global id points at a group head', () => {
        const heads = new Set(animationGroups(rom).map(g => g.record));
        for (let c = 0; c < CHARACTER_COUNT; c++) {
            for (const a of readCharacter(rom, c).anims) {
                if (a.category === 'standard') assert(heads.has(a.animRec), `char ${c} ${a.key}`);
            }
        }
        assert.strictEqual(ANIMATION_ID_COUNT, 212);
        let onHead = 0;
        for (let id = 0; id < ANIMATION_ID_COUNT * 2; id += 2) if (heads.has(animationIdRecord(rom, id))) onHead++;
        assert(onHead >= 210, `only ${onHead} ids land on a head`);
    });

    test('the interpreter agrees with the linear walk on idles without strikes', () => {
        let agree = 0;
        for (let c = 0; c < CHARACTER_COUNT; c++) {
            const s = animationScript(rom, c, 8, 0x32);
            if (!s) continue;
            const walk = walkAnimationScript(rom, s).frames.map(f => f.sprite + ':' + f.ticks).join(' ');
            const run = runAnimation(rom, s).frames.filter(f => f.sprite !== null).map(f => f.sprite + ':' + f.ticks).join(' ');
            if (walk === run) agree++;
        }
        // The 6 that differ are all fliers or bouncers still airborne at `loop` (Skullclaw,
        // Bone Buzzard, Gargon, Dragoil, Tumble Weed), which the interpreter plays on through.
        assert(agree >= 136, `only ${agree} idles agree`);
    });

    test('a counted loop repeats: Flowering Death attack strikes twice per loop', () => {
        const run = runAnimation(rom, 0xc701dc);
        assert.strictEqual(run.complete, true);
        const deep = run.frames.filter(f => f.strikeBox && f.strikeBox.dy === 34);
        assert.strictEqual(deep.length, 2, 'the dec_jnz body should run twice');
    });

    test('a hold is a checkpoint: Mosquito steps on every tick of its hold', () => {
        const run = runAnimation(rom, 0xc80d24);
        assert.strictEqual(run.frames[0].sprite, 0xcc5b38);
        assert.strictEqual(run.frames[0].step, 4);   // hold 2, step 2 each tick
    });

    test('the invisible helper script runs but draws nothing', () => {
        const run = runAnimation(rom, 0xc70080);
        assert.strictEqual(run.complete, true);
        assert(run.frames.every(f => f.sprite === null));
    });

    test('disassembler lists the Flowering Death loop in the doc notation', () => {
        const text = disassembleScript(rom, 0xc701dc).map(l => l.text);
        assert(text.includes('set(var[$7e], 2)'));
        assert(text.includes('dec_jnz(var[$7e], $c701f5)'));
        assert(text.includes('end_check!()'));
        assert.strictEqual(text[text.length - 1], 'loop()');
    });

    test('animation catalogue covers every record with owners and a palette', () => {
        const cat = buildAnimationCatalog(rom, readAllCharacters(rom));
        assert.strictEqual(cat.length, 783);
        const magmar = cat.find(a => a.record === 0x4dd2);
        assert(magmar.owners.some(o => o.kind === 'id' && o.names.includes('MAGMAR_ENTER')));
        assert.strictEqual(readCharacter(rom, magmar.paletteCharacter).name, 'Magmar');  // 87 and 140 are both Magmar
        const stand = cat.find(a => a.record === readCharacter(rom, 140).anims.find(x => x.key === 'stand').animRec);
        assert(stand.owners.some(o => o.kind === 'character' && o.id === 140));
    });

    test('projectile records: 24 bytes at $900000 + id, +0x00 an animation head', () => {
        const { projectileRecord, projectileVelocity } = require('../../dist/games/evermore/maps/projectiles');
        const heads = new Set(animationGroups(rom).map(g => g.record));
        const p = projectileRecord(rom, 0xd9d6);
        assert.strictEqual(p.animRecord, 0x5772);
        assert(heads.has(p.animRecord));
        assert.strictEqual(p.routine, 4);
        assert.strictEqual(p.palette, 0);                 // keeps the thrower's palette
        // $90DD88: facing 4 is +x, facing 8 is +y; speed is in 1/16 px.
        assert.deepStrictEqual(projectileVelocity(p, 4), { vx: 5, vy: 0 });
        assert.deepStrictEqual(projectileVelocity(p, 8), { vx: 0, vy: 5 });
        assert.strictEqual(projectileVelocity({ ...p, routine: 6 }, 4), null);
    });

    test('Horn Spear attack 2 throws $D9D6 on tick 16, 29 px ahead, flying', () => {
        const boy = readCharacter(rom, 0);
        const atk2 = boy.weapons[8].anims.find(a => a.key === 'w_atk2');
        assert.strictEqual(atk2.animRec, 0x411e);
        const anim = renderAnimation(rom, 0, atk2, 4);
        assert.strictEqual(anim.projectiles.spawns.length, 1);
        const sp = anim.projectiles.spawns[0];
        assert.strictEqual(sp.idHex, '$d9d6');
        assert.strictEqual(sp.tick, 16);
        assert.deepStrictEqual([sp.dx, sp.dy, sp.dz], [29, 0, 19]);
        assert.strictEqual(sp.model, 'straight');
        // Behaviour 0x0E: from 19 px up, rising at 5 and falling 1/16 px per tick², it lands.
        assert.strictEqual(sp.ends, 'ground');
        assert.strictEqual(sp.path.length, 29);
        assert.strictEqual(sp.path[0][0], 34, '5 px per tick from 29 px ahead');
        const a = anim.projectiles.anims['$d9d6'];
        assert.deepStrictEqual([a.width, a.height], [40, 8]);
        assert(anim.frames.some(f => f.spawns.length), 'the throwing frame lists the spawn');
    });

    test('weapon palette (+0x04) fills the Boy palette slots left green', () => {
        const { paletteAt, characterPalette } = require('../../dist/games/evermore/maps/character-record');
        const boy = readCharacter(rom, 0);
        const spear = boy.weapons[8];
        assert.strictEqual(spear.paletteAddr, 0xad8b);
        assert(spear.anims.every(a => a.paletteAddr === 0xad8b));
        const own = characterPalette(rom, 0);
        const held = paletteAt(rom, spear.paletteAddr);
        assert.deepStrictEqual(own[12], [8, 255, 8]);
        assert.notDeepStrictEqual(held[12], [8, 255, 8]);
        for (const i of [1, 2, 4, 5, 15]) assert.deepStrictEqual(held[i], own[i], `skin/outline slot ${i}`);
    });

    test('catalogue names projectile animations by what throws them', () => {
        const cat = buildAnimationCatalog(rom, readAllCharacters(rom));
        const wave = cat.find(a => a.record === 0x5772);
        assert(wave.owners.some(o => o.kind === 'projectile' && o.idHex === '$d9d6'));
        assert.strictEqual(wave.paletteAddr, 0xad8b, 'drawn in the throwing weapon\'s palette');
    });

    test('walking moves the Boy: step 5 per tick is 1.25 px, 60 px east per cycle', () => {
        const run = runAnimation(rom, 0xc80efa, 4);           // Boy walk, facing east
        assert.strictEqual(run.moves, true);
        const end = run.frames[run.frames.length - 1].motion.slice(-1)[0];
        assert.deepStrictEqual(end, [60, 0, 0]);
        assert.strictEqual(run.totalTicks, 48);
        const south = runAnimation(rom, 0xc80efa, 8).frames.slice(-1)[0].motion.slice(-1)[0];
        assert.deepStrictEqual(south, [0, 60, 0], 'facing 8 walks +y ($8FAF18)');
    });

    test('Skelesnail attack jumps: hop 32 peaks at 31 px and wait_landed holds until it lands', () => {
        const run = runAnimation(rom, 0xc9113b, 8);
        assert.strictEqual(run.complete, true);
        const jump = run.frames[2];
        assert.strictEqual(jump.ticks, 64, 'the hop frame lasts exactly the airtime');
        const peak = Math.max(...jump.motion.map(m => m[2]));
        assert.strictEqual(peak, 496);                          // 1/16 px: 31 px
        assert.strictEqual(jump.motion.slice(-1)[0][2], 0, 'lands at the end of the frame');
        assert.deepStrictEqual(run.frames.slice(-1)[0].motion.slice(-1)[0], [0, 54, 0]);
    });

    test('a standing idle does not move, and still wraps its cycle', () => {
        const run = runAnimation(rom, 0xc70168, 8);             // Wimpy Flower
        assert.strictEqual(run.moves, false);
        assert.strictEqual(run.frames.length, 1);
    });

    test('renderAnimation sends motion and a ground shadow layer', () => {
        const anim = renderAnimation(rom, 98, { key: 'atk0', offset: 0x38 }, 8);
        assert.strictEqual(anim.moves, true);
        assert(anim.frames.every(f => f.motion.length === f.ticks));
        assert(anim.shadow, 'Skelesnail sets a second sprite slot');
        assert(anim.frames.some(f => f.shadowPng));
        const spear = renderAnimation(rom, 0, { category: 'external', animRec: 0x411e }, 4);
        const sp = spear.projectiles.spawns[0];
        assert.strictEqual(typeof sp.ex, 'number', 'spawns carry the thrower position');
    });

    test('the Dog has six forms, each an animation set and palette like a Boy weapon', () => {
        const dog = readCharacter(rom, 1);
        assert.strictEqual(dog.weapons.length, 6);
        assert.deepStrictEqual(dog.weapons.map(f => f.paletteAddr), [0xae0b, 0xae0b, 0xae2b, 0xae4b, 0xb54b, 0xae6b]);
        const own = dog.anims.find(a => a.key === 'stand').animRec;
        assert.strictEqual(dog.weapons[0].anims[0].animRec, own, 'act 1 is the record the Dog stands in');
        // The stick form's walk is the group ACT1_STICK_RUNNING (id 0x30) lands in.
        assert.strictEqual(dog.weapons[1].anims.find(a => a.key === 'd_slot1').animRec, 0x42ce);
        assert.strictEqual(dog.weapons[4].anims[0].animRec, animationIdRecord(rom, 0x6a), 'act 0 stand = ACT0_STAND');
    });

    test('the boomerang (Vigor attack 1, routine 6) laps an ellipse and comes back', () => {
        const { projectileRecord, projectileFlight } = require('../../dist/games/evermore/maps/projectiles');
        const f = projectileFlight(rom, projectileRecord(rom, 0xda4e), { x: 10, y: 0, z: 300 }, 4, null);
        assert.strictEqual(f.model, 'orbit');
        assert.strictEqual(f.path.length, 256);
        assert.deepStrictEqual(f.path[255].slice(0, 2), [10, 0], 'back where it was thrown');
        const xs = f.path.map(p => p[0]);
        const ys = f.path.map(p => p[1]);
        assert.strictEqual(Math.max(...xs) - Math.min(...xs), 256);   // 128 px radius across
        assert.strictEqual(Math.max(...ys) - Math.min(...ys), 127);   // half that down
    });

    test('aimed projectiles fly at the target: Vigor attack 0 hits a Boy 60 px south', () => {
        const vigor = readAllCharacters(rom).find(c => c.name === 'Vigor').id;
        const anim = renderAnimation(rom, vigor, { offset: 0x38, target: { on: true, character: 0, distance: 60 } }, 8);
        const sp = anim.projectiles.spawns[0];
        assert.strictEqual(sp.model, 'aimed');
        assert.strictEqual(anim.target.y, 60);
        assert(anim.target.hits.projectile.length > 0, 'the projectile reaches the target');
        assert.strictEqual(anim.target.hits.projectile[0].tick, 33);
    });

    test('hit test height rule: 30 px above an attack is out of reach', () => {
        const { strikeHits, heightsMeet, OUT_OF_REACH_ABOVE } = require('../../dist/games/evermore/maps/hit-test');
        assert.strictEqual(OUT_OF_REACH_ABOVE, 0x1e0);
        assert.strictEqual(heightsMeet(0, 0x1df), true);
        assert.strictEqual(heightsMeet(0, 0x1e0), false);
        assert.strictEqual(heightsMeet(0x280, 0), true, '40 px below still meets');
        assert.strictEqual(heightsMeet(0x281, 0), false);
        const box = { x: 0, y: 0, width: 16, height: 16, z: 0 };
        assert.strictEqual(strikeHits(box, { x: 15, y: 0, z: 0, radius: 8 }), true);   // |dx| < r + w/2
        assert.strictEqual(strikeHits(box, { x: 16, y: 0, z: 0, radius: 8 }), false);
    });

    test('the Skelesnail lunge strikes a Boy 40 px south, twice', () => {
        const anim = renderAnimation(rom, 98, { offset: 0x38, target: { on: true, character: 0, distance: 40 } }, 8);
        assert.deepStrictEqual(anim.target.hits.melee, [84, 128]);
        assert.strictEqual(anim.reach.above, 0x1e0);
    });

    test('a script that sets no sprite keeps the standing one (shared damage knock-back)', () => {
        const fk = readAllCharacters(rom).find(c => c.name === 'FootKnight').id;
        const anim = renderAnimation(rom, fk, { offset: 0x40 }, 4);
        assert.strictEqual(anim.frames.length, 1);
        assert.strictEqual(anim.frames[0].spriteHex, anim.initialSprite);
        assert.deepStrictEqual(anim.frames[0].motion.slice(-1)[0], [-80, 0, 0], 'knocked back 16+12+8+4 steps');
    });

    test('a flier still airborne at loop carries on until its motion repeats (Skullclaw)', () => {
        const run = runAnimation(rom, 0xc905f6, 4);
        assert.strictEqual(run.complete, true);
        assert(run.loopFrom > 0, 'loops back into the hover, not to the ground');
        const tail = run.frames.flatMap(f => f.motion).slice(run.loopFrom).map(m => m[2]);
        assert(Math.min(...tail) > 0, 'stays in the air once hovering');
    });

    test('segments (0x57) and segment (0x59): the Tar Skull is a snake of 8 placed orbs', () => {
        const { lengthAt, segmentsAt } = require('../../dist/games/evermore/maps/animation-opcodes');
        const sg = segmentsAt(rom, 0xc704e5);
        assert.strictEqual(sg.total, 8);
        assert.strictEqual(sg.length, 10);
        assert.strictEqual(lengthAt(rom, 0xc704ef), 7, '0x59 always consumes 6 operand bytes ($8FC8DE)');
        const anim = renderAnimation(rom, 105, { offset: 0x32 }, 4);
        assert.strictEqual(anim.complete, true);
        const seg = anim.frames[0].segments;
        assert.strictEqual(seg.sprites.length, 8);
        assert.strictEqual(seg.sprites[0], '$cc7aa2', 'segment 0 is the head');
        assert.strictEqual(seg.ticks.length, anim.frames[0].ticks, 'a position for every segment on every tick');
        // $8FC905 eases each segment toward its target: by tick 60 the head reaches (20, -46).
        assert.deepStrictEqual(seg.ticks[60][0], [20, -46]);
        assert(anim.loopFrom > 0, 'rises out of a pile once, then sways in a repeating cycle');
        assert.deepStrictEqual(Object.keys(anim.segmentSprites), ['$cc7aa2', '$cc7cb5']);
    });

    test('mode bit $20 marks invulnerable frames (the dodge)', () => {
        const boy = readCharacter(rom, 0);
        const dodge = boy.weapons[0].anims.find(a => a.key === 'w_charge');
        assert.strictEqual(dodge.label, 'Dodge (invulnerable)');
        const anim = renderAnimation(rom, 0, dodge, 4);
        assert(anim.frames.every(f => f.invulnerable));
    });

    test('consumed projectiles stop at their hit; piercing ones fly on', () => {
        const vigor = readAllCharacters(rom).find(c => c.name === 'Vigor').id;
        const a = renderAnimation(rom, vigor, { offset: 0x38, target: { on: true, character: 0, distance: 60 } }, 8);
        const sp = a.projectiles.spawns[0];
        assert.strictEqual(sp.onHit, 'consumed');           // proc 2
        assert.strictEqual(sp.ends, 'hit');
        assert.strictEqual(a.target.hits.projectile.length, 1, 'one hit, not one per overlapping tick');
        const { projectileRecord } = require('../../dist/games/evermore/maps/projectiles');
        assert.strictEqual(projectileRecord(rom, 0xd9ee).field14, 4, 'the level-3 spear wave uses proc 4, which pierces');
    });

    test('the same attacker re-hits only after a 21-tick cooldown (+0x36/+0x38)', () => {
        const target = require('../../dist/games/evermore/sprites/target');
        const frames = [{ ticks: 60, strikeBox: { dx: 0, dy: 0, width: 40, height: 40 }, motion: Array.from({ length: 60 }, () => [0, 0, 0]) }];
        const hits = target.hitTicks(frames, [], { x: 0, y: 0, z: 0, radius: 8 });
        assert.deepStrictEqual(hits.melee, [0, 21, 42]);
    });

    test('field labels follow the code: +0x46 is casting, +0x07 bit 4 is projectile-proof', () => {
        const boy = readCharacter(rom, 0);
        assert.strictEqual(boy.anims.find(a => a.key === 'block').label, 'Cast (alchemy / item)');
        assert(/immune to projectiles/.test(boy.statMeanings.flags2));
    });

    test('a one-shot still airborne at loop lands instead of replaying (Widowmaker leap)', () => {
        const w = readAllCharacters(rom).find(c => c.name === 'Widowmaker');
        const anim = renderAnimation(rom, w.id, w.anims.find(a => a.key === 'atk0'), 4);
        assert.strictEqual(anim.loopFrom, 0);
        const last = anim.frames[anim.frames.length - 1];
        assert.deepStrictEqual(last.motion.slice(-1)[0], [41, 0, 0], 'lunged 41 px and back on the ground');
        assert.strictEqual(anim.totalTicks, 97);
        const idle = runAnimation(rom, 0xc905f6, 4);              // Skullclaw idle: not a one-shot
        assert(idle.loopFrom > 0, 'idles still carry on into the hover');
    });

    test('characters with no visuals: none of their own animations shows anything', () => {
        const names = readAllCharacters(rom).filter(c => c.noVisuals).map(c => c.name);
        for (const n of ['Statue', 'Bridge', 'Fan', 'Speaker', 'Aquagoth', 'Mungola']) assert(names.includes(n), n);
        assert(!names.includes('Tar Skull'), 'segments count as visuals');
        assert(!names.includes('Tentacle'), 'visible when it attacks');
        assert.strictEqual(names.length, 10);
    });

    test('contact damage: a charging body (mode $C000) that runs into the target', () => {
        const { bodiesTouch, MODE_CONTACT } = require('../../dist/games/evermore/maps/hit-test');
        assert.strictEqual(MODE_CONTACT, 0xc000);
        assert.strictEqual(bodiesTouch({ x: 0, y: 0, z: 0, radius: 10 }, { x: 17, y: 0, z: 0, radius: 8 }), true);
        assert.strictEqual(bodiesTouch({ x: 0, y: 0, z: 0, radius: 10 }, { x: 0, y: 9, z: 0, radius: 8 }), false, '2|dy| < r1 + r2');
        assert.strictEqual(bodiesTouch({ x: 0, y: 0, z: 0x230, radius: 10 }, { x: 0, y: 0, z: 0, radius: 8 }), false, 'heights within $230');
        const chars = readAllCharacters(rom);
        const magmar = chars.find(c => c.name === 'Magmar');
        const roll = renderAnimation(rom, magmar.id, Object.assign({}, magmar.anims.find(a => a.key === 'atk3'), { target: { on: true, character: 0, distance: 30 } }), 4);
        assert(roll.frames.every(f => f.contact), 'the roll charges throughout');
        assert.strictEqual(roll.target.hits.contact.length, 1, 'one contact hit per charge');
    });

    test('character list thumbnails: resting pose south and east; palettes listed', () => {
        const { characterThumbs, listPalettes, renderInPalettes } = require('../../dist/games/evermore/sprites');
        const chars = readAllCharacters(rom);
        const boy = characterThumbs(rom, chars[0]);
        assert(boy && boy.s && boy.e && boy.s.startsWith('data:image/png;base64,'));
        assert.strictEqual(characterThumbs(rom, chars.find(c => c.name === 'Fan')), null, 'no visuals, no thumbnail');
        const pals = listPalettes(chars);
        assert(pals.length > 80);
        assert(pals.some(p => p.addr === 0xad8b && p.owners.some(o => /Horn Spear/.test(o))));
        const grid = renderInPalettes(rom, 0xcc5b38, pals.slice(0, 5));
        assert.strictEqual(grid.length, 5);
    });

    test('hits depend on movement: the roll reaches a Boy 40 px away only by rolling', () => {
        const magmar = readAllCharacters(rom).find(c => c.name === 'Magmar');
        const anim = renderAnimation(rom, magmar.id, Object.assign({}, magmar.anims.find(a => a.key === 'atk3'), { target: { on: true, character: 0, distance: 40 } }), 4);
        assert.deepStrictEqual(anim.target.hits.contact, [4], 'walking: it rolls into him');
        assert.deepStrictEqual(anim.target.hitsStill.contact, [], 'held in place: radii 20 + 8 never touch at 40 px');
    });

    test('labels: Idle, Knockback, Death with spoils', () => {
        const fk = readAllCharacters(rom).find(c => c.name === 'FootKnight');
        const labels = fk.anims.filter(a => a.category === 'standard').map(a => a.label);
        assert(labels.includes('Idle') && labels.includes('Knockback'));
        assert(!labels.some(l => /Stand \(Idle\)|Damage \(Hurt\)/.test(l)));
    });

    test('HUD opcodes 0x60-0x64 have measured widths; every record script completes', () => {
        const { lengthAt, disassembleScript } = require('../../dist/games/evermore/maps/animation-opcodes');
        assert.strictEqual(lengthAt(rom, 0xc8008d), 49, '0x60 hud_bar: 16 sprites of 3 bytes');
        assert.strictEqual(disassembleScript(rom, 0xc8008d)[0].text, 'hud_bar(16 sprites, first $cc3be6)');
        let all = 0, complete = 0;
        for (const g of animationGroups(rom)) for (const sc of g.scripts) { all++; if (runAnimation(rom, sc, 8).complete) complete++; }
        assert.strictEqual(all, 1752);
        assert.strictEqual(complete, 1752);
    });

    test('thumbFor renders a record, a raw sprite, and falls back to the standing sprite', () => {
        const { thumbFor } = require('../../dist/games/evermore/sprites');
        assert(thumbFor(rom, { record: 0x411e, facing: 4, character: 0, paletteAddr: 0xad8b }).startsWith('data:image/png;base64,'));
        assert(thumbFor(rom, { sprite: 0xca0003, paletteAddr: 0x90b00b }));
        assert(thumbFor(rom, { record: 0x3e6a, facing: 0, character: 0 }), 'the knock-back keeps the standing sprite');
    });

    test('a one-shot ends at end_check: a death is its own, not every death back to back', () => {
        const og = readAllCharacters(rom).find(c => c.name === 'Oglin');
        const d = renderAnimation(rom, og.id, og.anims.find(a => a.key === 'death'), 8);
        assert.strictEqual(d.frames.length, 5);
        assert.strictEqual(d.totalTicks, 31);
    });

    test('OAM palette bits pick the second palette: only Harry and Vigor set them', () => {
        const { readSpriteInfo, composeSprite } = require('../../dist/games/evermore/maps/sprites');
        const { resolveCharacterSprite } = require('../../dist/games/evermore/maps/character-animation');
        const users = [];
        for (let c = 0; c < CHARACTER_COUNT; c++) {
            const spr = resolveCharacterSprite(rom, c, 8);
            if (!spr) continue;
            if (readSpriteInfo(rom, spr).chunks.some(k => k.palette)) users.push(readCharacter(rom, c).name);
        }
        assert.deepStrictEqual(users.sort(), ['Harry', 'Vigor']);
        const harry = composeSprite(rom, readSpriteInfo(rom, resolveCharacterSprite(rom, 46, 8)));
        assert(harry.palettes.some(p => p === 1), 'per-pixel palette bits are reported');
    });

    test('facing 8 is south: list previews show the front (8) and east (4)', () => {
        const { THUMB_FACINGS } = require('../../dist/games/evermore/sprites/thumbnails');
        assert.deepStrictEqual(THUMB_FACINGS, { s: 8, e: 4 });
    });

    test('movement speed per facing: the spear walk steps 6 north/south, 8 east/west', () => {
        const boy = readCharacter(rom, 0);
        const r = renderAnimation(rom, 0, boy.weapons[8].anims.find(a => a.key === 'w_walk'), 8);
        assert.strictEqual(r.speeds.N.perTick, 1.5);
        assert.strictEqual(r.speeds.E.perTick, 2);
        assert.strictEqual(r.speeds.S.perSecond, 90);
        // A diagonal moves E's full step on both axes ($8FAD51): walking NE climbs faster than N.
        assert.strictEqual(r.speeds.NE.yPerTick, -2);
        assert.strictEqual(r.speeds.NE.xPerTick, 2);
        assert(Math.abs(r.speeds.NE.yPerTick) > Math.abs(r.speeds.N.yPerTick));
        assert.strictEqual(renderAnimation(rom, 109, { offset: 0x32 }, 8).speeds, null, 'a standing idle has no speed');
    });

    test('unowned animations get an inferred palette, and say how', () => {
        const cat = buildAnimationCatalog(rom, readAllCharacters(rom));
        const near = cat.find(a => a.record === 0x3eae);
        assert(/sprites stored next to/.test(near.paletteInferred));
        assert.strictEqual(near.paletteCharacter, 0);
        // The Pigoodle loads its own palette (0x4b), which beats any guess.
        const pig = cat.find(a => a.record === 0x4f92);
        assert(pig.paletteFromScript && !pig.paletteInferred && pig.paletteAddr === 0xaf2b);
        assert(cat.filter(a => a.owners.some(o => o.kind === 'character')).every(a => !a.paletteInferred), 'owned ones are not guessed');
    });

    test('a four-pose attack rounds a diagonal facing ($908343): the spear flies east from NE', () => {
        const boy = readCharacter(rom, 0);
        const spear = boy.weapons.find(w => /Bronze Spear/.test(w.name));
        const r = renderAnimation(rom, 0, spear.anims.find(a => a.key === 'w_atk3'), 2);
        assert.strictEqual(r.facing, 4);
        assert(r.facingRounded);
        assert(r.projectiles.spawns[0].path.every(p => p[1] === 0), 'no diagonal drift');
        assert.strictEqual(renderAnimation(rom, 0, spear.anims.find(a => a.key === 'w_walk'), 2).facing, 2, 'walks keep the diagonal');
    });

    test('command 0x4b loads the script\'s own palette; placeholder ids and Dog forms get theirs', () => {
        const { runAnimation } = require('../../dist/games/evermore/maps/animation-vm');
        const { animationIdRecord, facingScript } = require('../../dist/games/evermore/maps/animation-table');
        const explosion = animationIdRecord(rom, 0x02);
        assert.strictEqual(runAnimation(rom, facingScript(rom, explosion, 8), 8).palette, 0xc08b);
        const cat = buildAnimationCatalog(rom, readAllCharacters(rom));
        const e = cat.find(a => a.record === explosion);
        assert(e.paletteFromScript && e.paletteAddr === 0xc08b);
        assert.strictEqual(cat.find(a => a.record === 0x543a).paletteCharacter, 25, 'SPACESHIP_TOP: the placeholder entity');
        assert.strictEqual(cat.find(a => a.record === 0x4546).paletteAddr, 0xae6b, 'Act 4 toaster, shared with the Dark Toaster');
        assert.strictEqual(cat.find(a => a.record === 0x4526).paletteAddr, 0xb54b, 'ACT0_BARK in the Act 0 palette');
    });

    test('an alchemy effect ends at effect_done (0x5d) when the next byte starts another record', () => {
        const { runAnimation } = require('../../dist/games/evermore/maps/animation-vm');
        const { facingScript } = require('../../dist/games/evermore/maps/animation-table');
        const run = runAnimation(rom, facingScript(rom, 0x586a, 8), 8);
        assert(run.complete);
        assert(run.frames.every(f => f.sprite !== 0xd01d08), 'the rocket record after it does not play');
    });

    test('renderAnimation returns a script listing with frame line addresses', () => {
        const anim = renderAnimation(rom, 140, { category: 'external', animRec: 0x4dd2 }, 0);
        assert(anim.script.length > 10);
        const addrs = new Set(anim.script.map(l => l.address));
        assert(anim.frames.every(f => f.lines.every(a => addrs.has(a))));
    });

    test('renderAllFacings detects Act 0 shared facings vs Act 1 unique cardinals and 1-way sleep', () => {
        const dog = readCharacter(rom, 1);
        const act0 = dog.weapons[4]; // Act 0 (Podunk)
        const idle0 = renderAllFacings(rom, 1, act0.anims.find(a => a.key === 'd_slot0'));
        assert.strictEqual(idle0.facingMode, '4_way');
        assert.deepStrictEqual(idle0.duplicateGroups, [['N', 'S']]);
        assert.strictEqual(idle0.facings.find(f => f.name === 'N').status, 'shared');
        assert.strictEqual(idle0.facings.find(f => f.name === 'S').status, 'shared');
        assert.strictEqual(idle0.facings.find(f => f.name === 'NE').status, 'rounded');

        const run0 = renderAllFacings(rom, 1, act0.anims.find(a => a.key === 'd_slot2'));
        assert.deepStrictEqual(run0.duplicateGroups, [['E', 'S']]);

        const act1 = dog.weapons[0]; // Act 1 (Prehistoria)
        const stand1 = renderAllFacings(rom, 1, act1.anims.find(a => a.key === 'd_slot0'));
        assert.strictEqual(stand1.facingMode, '4_way');
        assert.deepStrictEqual(stand1.duplicateGroups, []);
        for (const dir of ['N', 'E', 'S', 'W']) assert.strictEqual(stand1.facings.find(f => f.name === dir).status, 'unique');
        assert.strictEqual(stand1.facings.find(f => f.name === 'NW').status, 'rounded');

        const sleep1 = renderAllFacings(rom, 1, act1.anims.find(a => a.key === 'd_slot11'));
        assert.strictEqual(sleep1.facingMode, 'any');
        assert(sleep1.facings.every(f => f.status === 'omni'));
    });

    test('Dog forms give all 15 slots unique names, mark copied slots, and detect 1/4/8-way facing health', () => {
        const dog = readCharacter(rom, 1);
        const act1 = dog.weapons[0];
        const act0 = dog.weapons[4];
        const act2 = dog.weapons[2];
        assert.strictEqual(act1.anims.length, 15);
        assert(!act1.anims.some(a => /^Slot /.test(a.label)), 'no generic Slot N labels');
        assert.deepStrictEqual(
            act1.anims.slice(9).map(a => a.label),
            ['Sniff', 'Sniff Walk', 'Sleep', 'Sit', 'Idle Fidget', 'Bark']
        );
        assert.strictEqual(act1.anims[3].label, 'Dodge');

        // Act 0 vanilla copies slots 3..14 from Act 1, and shares N=S / E=S on stand/walk/run.
        assert.deepStrictEqual(act0.anims[0].duplicateGroups, [['N', 'S']]);
        assert.deepStrictEqual(act0.anims[1].duplicateGroups, [['N', 'S']]);
        assert.deepStrictEqual(act0.anims[2].duplicateGroups, [['E', 'S']]);
        assert.strictEqual(act0.anims[0].copiedFrom, undefined);
        for (let s = 3; s < 15; s++) {
            assert.strictEqual(act0.anims[s].copiedFrom, 'Act 1 (Prehistoria)', `slot ${s} copied from Act 1`);
        }
        assert(act2.anims.every(a => !a.copiedFrom), 'Act 2 owns all 15 slots');

        // Facing modes across the ROM: 1-way, 4-way, and 8-way.
        assert.strictEqual(inspectRecordFacings(rom, act1.anims[11].animRec).facingMode, '1_way');
        assert.strictEqual(inspectRecordFacings(rom, act1.anims[0].animRec).facingMode, '4_way');
        const fk = readAllCharacters(rom).find(c => c.name === 'FootKnight');
        assert.strictEqual(inspectRecordFacings(rom, fk.anims.find(a => a.key === 'stand').animRec).facingMode, '8_way');
    });
}

if (failed > 0) {
    console.error(`\nFailed ${failed} test(s).`);
    process.exit(1);
} else {
    console.log(`\nAll ${passed} test(s) passed.`);
}
