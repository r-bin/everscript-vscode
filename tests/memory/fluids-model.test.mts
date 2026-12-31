// Unit: Fluids plugin catalog defaults, config validation, pixel classification, shaders, HUD guard, and host messages.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
    DEFAULT_FLUID_CONFIG,
    FLUID_CATEGORIES,
    FLUID_PRESETS,
    readFluidConfig,
    presetsForCategory,
} = require('../../dist/games/evermore/fluids/model/catalog');
const { classifyFluidPixel, processFluidFrame, renderProceduralBase } = require('../../dist/games/evermore/fluids/model/processor');
const { handlesFluidsMessage, handleFluidsMessage } = require('../../dist/games/evermore/fluids/host');

let passed = 0;
function test(name: string, fn: () => void): void {
    fn();
    console.log(`  ok ${name}`);
    passed++;
}

test('defaults select v20 lava and hd2d water', () => {
    assert.equal(DEFAULT_FLUID_CONFIG.enabled, true);
    assert.equal(DEFAULT_FLUID_CONFIG.selected.lava, 'v20');
    assert.equal(DEFAULT_FLUID_CONFIG.selected.water, 'water-hd2d-lake');
    assert.equal(DEFAULT_FLUID_CONFIG.selected.waterfall, 'fall-hd2d-mist');
    assert.equal(DEFAULT_FLUID_CONFIG.selected.swamp, 'swamp-hd2d-ooze');
    assert.equal(FLUID_CATEGORIES[0].id, 'water');
});

test('readFluidConfig sanitizes bad values and unknown presets', () => {
    assert.deepEqual(readFluidConfig(null), DEFAULT_FLUID_CONFIG);
    assert.deepEqual(readFluidConfig('nope'), DEFAULT_FLUID_CONFIG);
    const cleaned = readFluidConfig({
        enabled: false,
        animate: 'bad',
        selected: { lava: 'nonexistent', water: 'water-deep-cobalt', waterfall: 42 },
    });
    assert.equal(cleaned.enabled, false);
    assert.equal(cleaned.animate, true);
    assert.equal(cleaned.selected.lava, 'v20');
    assert.equal(cleaned.selected.water, 'water-deep-cobalt');
    assert.equal(cleaned.selected.waterfall, 'fall-hd2d-mist');
});

test('every preset renders valid RGB bytes on synthetic fluid buffers', () => {
    const W = 32;
    const H = 24;
    for (const cat of FLUID_CATEGORIES) {
        for (const p of presetsForCategory(cat.id)) {
            const buf = new Uint8ClampedArray(W * H * 4);
            renderProceduralBase(buf, W, H, cat.id);
            const before = buf.slice();
            const hits = processFluidFrame(buf, W, H, {
                config: { ...DEFAULT_FLUID_CONFIG, selected: { ...DEFAULT_FLUID_CONFIG.selected, [cat.id]: p.id } },
                categories: [cat.id],
                timeSec: 1.25,
                snesScale: 1,
            });
            for (let i = 0; i < buf.length; i++) {
                assert.ok(buf[i] >= 0 && buf[i] <= 255, `${cat.id}/${p.id} byte out of range`);
            }
            if (p.id === 'vanilla') {
                assert.equal(hits, 0);
                assert.deepEqual(buf, before);
            } else {
                assert.ok(hits > 0, `${cat.id}/${p.id} expected fluid hits`);
            }
        }
    }
});

test('classifier separates vanilla lava/water from basalt and ledge rock', () => {
    assert.equal(classifyFluidPixel(193, 105, 41, 2), 2); // vanilla lava #C16929
    assert.equal(classifyFluidPixel(231, 188, 117, 2), 2); // bubble crest #E7BC75
    assert.equal(classifyFluidPixel(32, 3, 0, 2), 0); // basalt #200300
    assert.equal(classifyFluidPixel(66, 68, 57, 15), 0); // green-grey ledge #424439
    assert.equal(classifyFluidPixel(41, 90, 165, 1), 1); // fam 31 water #295aa5
    assert.equal(classifyFluidPixel(115, 189, 231, 4), 3); // fam 316 waterfall #73bde7
    assert.equal(classifyFluidPixel(29, 88, 44, 8), 4); // swamp bog
    assert.equal(classifyFluidPixel(168, 154, 118, 8), 4); // quicksand
});

test('processFluidFrame protects bottom HUD boxes and honors enabled=false', () => {
    const W = 64;
    const H = 64;
    const buf = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
        buf[i * 4] = 193;
        buf[i * 4 + 1] = 105;
        buf[i * 4 + 2] = 41;
        buf[i * 4 + 3] = 255;
    }
    const disabledHits = processFluidFrame(buf, W, H, { config: { ...DEFAULT_FLUID_CONFIG, enabled: false }, roomId: 0x3f });
    assert.equal(disabledHits, 0);

    // Non-fluid room produces zero hits
    const townHits = processFluidFrame(buf, W, H, { config: DEFAULT_FLUID_CONFIG, roomId: 0x31 });
    assert.equal(townHits, 0);

    // Protected HUD corner (bottom-left) remains exact vanilla #C16929
    processFluidFrame(buf, W, H, { config: DEFAULT_FLUID_CONFIG, roomId: 0x3f, protectHud: true });
    const hudIdx = ((H - 2) * W + 2) * 4;
    assert.deepEqual([buf[hudIdx], buf[hudIdx + 1], buf[hudIdx + 2]], [193, 105, 41]);
});

test('host handles fluids messages without ROM and notifies emulator callback', () => {
    assert.equal(handlesFluidsMessage('fluidsInit'), true);
    assert.equal(handlesFluidsMessage('fluidsSetConfig'), true);
    assert.equal(handlesFluidsMessage('otherCmd'), false);

    let saved: any = null;
    let notified: any = null;
    const posted: any[] = [];
    const ctx = {
        post: (m: unknown) => posted.push(m),
        loadRom: () => null,
        loadConfig: () => saved,
        saveConfig: (c: unknown) => { saved = c; },
        onConfigChanged: (c: unknown) => { notified = c; },
    };

    handleFluidsMessage({ command: 'fluidsInit', roomId: 0x3f }, ctx);
    assert.equal(posted[0].command, 'fluidsState');
    assert.equal(posted[0].hasRom, false);
    assert.equal(posted[0].config.selected.lava, 'v20');

    handleFluidsMessage({ command: 'fluidsSetConfig', config: { ...DEFAULT_FLUID_CONFIG, selected: { ...DEFAULT_FLUID_CONFIG.selected, lava: 'v14' } } }, ctx);
    assert.equal(saved.selected.lava, 'v14');
    assert.equal(notified.selected.lava, 'v14');
    assert.equal(posted[1].command, 'fluidsConfig');

    handleFluidsMessage({ command: 'fluidsResetConfig' }, ctx);
    assert.equal(saved.selected.lava, 'v20');
    assert.ok(FLUID_PRESETS.length >= 30);
});

console.log(`Fluids model tests: ${passed} passed`);
