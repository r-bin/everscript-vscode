// Emulator, Party tab: the Boy in another body: his act's colors through every change, the same game in another look, the body's walk, run and slide.
import assert from 'node:assert';
import { BOY, busU16, byte, DOWN, LEFT, MASK, poke, RIGHT, run, spot, start, vanilla, vanillaSetup, walkStep, WEAPON, word, y } from './harness.mts';

// The Boy's colors: the palette in his record, under every way the game chooses it.
const COLOR = 0x7e0a2f, REQUEST = 0x7e2441, FORM = 0x7e2443, PACIFIED = 0x7e23bf, SCRIPT = 0x7e23cd, LOADED = 0x7e1434;
const colorOf = (id: number) => busU16(vanilla, 0x8eb678 + 74 * id + 9), bad = colorOf(58);
const weaponColor = (w: number) => busU16(vanilla, 0xc40000 + busU16(vanilla, 0xc43874 + w) + 4);
const bodies = vanillaSetup();
bodies.members[0].forms[1] = 'char:58';
start(bodies, 1);
assert.strictEqual(word(COLOR), bad, 'armed');
for (const w of [2, 0x10, 0x18]) { poke(REQUEST, w); run(20); assert.strictEqual(word(WEAPON), w); assert.strictEqual(word(COLOR), bad, `weapon ${w}`); }
poke(FORM, 6); run(20); assert.strictEqual(word(COLOR), weaponColor(0x18), "another act: the weapon's colors");
poke(FORM, 2); run(20); assert.strictEqual(word(COLOR), bad, 'back again');
poke(REQUEST, 0xffff); run(20);
assert.strictEqual(word(WEAPON), 0); assert.strictEqual(word(PACIFIED) & 0xff, 1); assert.strictEqual(word(COLOR), bad, 'unarmed');
poke(FORM, 6); run(20); assert.strictEqual(word(COLOR), colorOf(0), 'unarmed in another act');
poke(FORM, 2); run(20); assert.strictEqual(word(COLOR), bad);
poke(SCRIPT, 0x40); poke(LOADED, 0xffff); run(20); assert.strictEqual(word(COLOR), 0xa7cb + 0x40, "a script's palette comes first");
const from = spot(BOY); run(40, LEFT); run(40, DOWN); assert.notDeepStrictEqual(spot(BOY), from, 'he still walks');
console.log("  ✓ the Boy's colors");

// Another body is a look and the slide of its attack. Without a slide, the same pad gives the same steps, swings and animation scripts, and none of his pictures.
/** A creature that stands still in its attack. */
const STILL = 60;
const plays = (form: string, bodySpeed = false) => {
    const t = { ...vanillaSetup(), bodySpeed }, out: number[][] = [], shown = new Set<number>();
    t.members[0].forms[1] = form;
    start(t, 1);
    for (const [n, pad] of [[30, LEFT], [30, DOWN], [30, RIGHT | MASK.a], [30, 0], [4, MASK.b], [40, 0], [120, MASK.b], [60, 0], [1500, 0]]) {
        for (let i = 0; i < n; i++) { run(1, pad); shown.add(byte(BOY + 8) << 16 | word(BOY + 6)); }
        out.push([...spot(BOY), word(BOY + 3), word(BOY + 0x2e)]);
    }
    const own = [...shown].filter((p) => p >= 0xca0003 && p <= 0xcb17dc).length;
    return { out, own, kinds: shown.size };
};
const himself = plays('boy'), still = plays('char:' + STILL);
assert.deepStrictEqual(still.out, himself.out, 'a body without a slide plays as the Boy');
assert.ok(himself.own > 10 && still.own === 0 && still.kinds > 10, `pictures: ${JSON.stringify([himself.own, still.own, still.kinds])}`);
assert.strictEqual(word(COLOR), colorOf(STILL));
console.log('  ✓ the Boy in another body');

// The body's walking speed: the same walk down covers what the body's own walk would.
const walkOf = (id: number) => busU16(vanilla, 0x8eb678 + 74 * id + 0x34);
const walked = (form: string, bodySpeed: boolean) => {
    const t = { ...vanillaSetup(), bodySpeed };
    t.members[0].forms[1] = form;
    start(t, 1);
    run(8, DOWN);
    const y0 = y(BOY); run(40, DOWN); return y(BOY) - y0;
};
const own = walked('boy', true), slow = 4, want = walkStep(vanilla, walkOf(slow), 0), got = walked('char:' + slow, true);
assert.strictEqual(walked('char:' + slow, false), own, "with the Boy's speed a body walks as he does");
assert.ok(want < 4 && Math.abs(got - 40 * want / 4) <= 3, `a step of ${want}: ${got} px in 40 frames, the Boy ${own}`);
assert.strictEqual(walked('char:23', true), own, 'a body without a walking step leaves him his own');
console.log(`  ✓ the body's walking speed (${got} px against his ${own})`);

// Running (the Jaguar Ring held, A in configuration 1): the body runs faster than it walks by as much as the Boy does; no running keeps its walk.
const ran = (form: string, bodySpeed: boolean, bodyRuns: boolean) => {
    const t = { ...vanillaSetup(), bodySpeed, bodyRuns };
    t.members[0].forms[1] = form;
    start(t, 1);
    poke(0x7e2262, word(0x7e2262) | 0x0002);
    run(8, DOWN);
    const y0 = y(BOY); run(12, DOWN | MASK.a); return y(BOY) - y0;
};
const boyRun = ran('boy', true, true), bodyRun = ran('char:' + slow, true, true), purist = ran('char:' + slow, true, false);
assert.ok(boyRun > own * 12 / 40 * 1.3, `the Boy runs: ${boyRun} px in 12 frames, walks ${own} in 40`);
assert.ok(Math.abs(purist - got * 12 / 40) <= 2, `no running: the body's walk (${purist} px in 12 frames, ${got} in 40)`);
assert.ok(Math.abs(bodyRun / purist - boyRun / (own * 12 / 40)) < 0.45, `the body runs as much faster: ${bodyRun} against ${purist}; the Boy ${boyRun} against ${own * 12 / 40}`);
console.log(`  ✓ the body's run (${bodyRun} px against its walk ${purist}; the Boy ${boyRun})`);

// A body that slides in its attack slides him too: once per swing, every swing, along his facing.
const slides = (form: string, pad: number): number[] => {
    const t = vanillaSetup();
    t.members[0].forms[1] = form;
    start(t, 1);
    poke(REQUEST, 2); run(60);
    run(6, pad); run(40);
    return [0, 1, 2].map(() => { const [x, y] = spot(BOY); run(4, MASK.b); run(76); const [x2, y2] = spot(BOY); return Math.abs(x2 - x) + Math.abs(y2 - y); });
};
for (const pad of [RIGHT, DOWN]) {
    assert.deepStrictEqual(slides('boy', pad), [0, 0, 0], 'his own swing with this sword stands still');
    for (const d of slides('char:56', pad)) assert.ok(d >= 12 && d <= 22, `the Oglin slides, once: ${d}`);
}
console.log('  ✓ the Oglin slides into his attack');
