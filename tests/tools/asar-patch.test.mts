// Unit: the readable Asar export (src/platform/snes/asar-patch.ts) and the build journal (patch-journal.ts),
// on a made-up ROM (Asar's title check off: it has no real title). With Asar on the PATH the patch is applied and
// must give the built ROM back byte for byte, and with its feature switched off, the base ROM.
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { asarPatch } = require('../../dist/platform/snes/asar-patch');
const { asarConstants, assembleTold, inFeature, journaled, notePiece } = require('../../dist/platform/snes/patch-journal');

const asar = (() => { try { execFileSync('asar', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const MOD = { id: 'MOD', name: 'The mod', about: 'a new tick before the game\'s' };

/** A 1 MB "game" with code at $C0:8000, and a build that hooks it, adds code and tables, and grows the ROM to 2 MB. */
function build() {
    const base = new Uint8Array(0x100000).fill(0xff);
    base.set([0x22, 0x00, 0x90, 0xc0, 0xea, 0xea], 0x8000);        // jsl $C09000 : nop : nop
    const src = 'TABLE_LEN = 2\nnew_tick:\n    lda.l SPEED\n    jml game_tick\nflag:\n    dw $0000\n';
    return journaled(() => {
        const rom = new Uint8Array(0x200000).fill(0x00);
        rom.set(base);
        inFeature(MOD, () => {
            const told = assembleTold('mod.asm', src, 0xd00000, (n: string) => ({ game_tick: 0xc09000, SPEED: 0xd00100 } as Record<string, number>)[n]);
            const bytes = [...told.bytes];
            bytes[bytes.length - 2] = 0x05;                                    // the build sets `flag` from a choice
            rom.set(bytes, 0x100000);
            notePiece({ kind: 'code', at: 0xd00000, bytes, title: 'The new tick', source: { file: 'mod.asm', text: src, symbols: told.symbols, labels: Object.fromEntries(told.labels), assembled: told.bytes, settings: { flag: 'how much' } } });
            rom.set([0x03, 0x00, 0x07, 0x00, 0x01, 0x00], 0x100100);
            notePiece({ kind: 'data', at: 0xd00100, bytes: [0x03, 0x00, 0x07, 0x00], label: 'SPEED', width: 2, title: 'Speeds', why: 'One word per mode.' });
            notePiece({ kind: 'data', at: 0xd00104, bytes: [0x01, 0x00], label: 'FAST', width: 2, title: 'Fast', why: '1: fast.' });
            const hook = [0x5c, ...[0, 0, 0xd0].map((b, i) => (i < 2 ? (told.labels.get('new_tick') >> (8 * i)) & 0xff : b)), 0x80, 0x10];
            rom.set(hook, 0x8000);
            notePiece({ kind: 'hook', at: 0xc08000, bytes: hook, title: 'The loop calls the new tick' });
        });
        rom[0x4000] = 0x42;                                                    // told by nobody
        return { base, rom };
    });
}
const input = (b: ReturnType<typeof build>) => ({
    title: 'Test mod', baseName: 'Test', base: b.value.base, rom: b.value.rom, pieces: b.pieces, features: b.features,
    nameAt: (a: number) => (a === 0xc09000 ? "game_tick" : a === 0xc08000 ? "game_loop" : a > 0xc08000 && a < 0xc08100 ? `game_loop+$${(a - 0xc08000).toString(16).toUpperCase()}` : undefined),
    spaces: [{ name: 'FREE', at: 0xd00000, end: 0xd10000, about: 'the new bank' }],
    includes: [{ file: 'game.asm', text: 'GAME_WORD = $0100\n' }],
});

test('a feature under a switch: settings at the top, hooks by name, code from its source, choices as settings', () => {
    const b = build();
    assert.deepStrictEqual(b.features.map((f: { id: string }) => f.id), ['MOD']);
    assert.ok(b.pieces.every((p: { feature?: string }) => p.feature === 'MOD'));
    const files = asarPatch(input(b), 'mod'), text: string = files[0].text;
    assert.deepStrictEqual(files.map((f: { path: string }) => f.path), ['mod.asm', 'include/hirom.asm', 'include/names.asm'], 'game.asm goes out: nothing uses GAME_WORD');
    assert.match(text, /^; Test mod\n/);
    assert.match(text, /;   - The mod: a new tick before the game's    \(!MOD\)\n/, 'the header lists what it does');
    assert.match(text, /\n!MOD = 1 +; The mod\n/);
    assert.match(text, /\n!FREE = \$D00000 +; the new bank\n/);
    assert.match(text, /\n!MOD_AT = !FREE +; The mod\n/, 'one place setting per feature');
    assert.match(text, /\n!FAST = 1 +; 1: fast\.\n/, 'a one-word table is a setting');
    assert.match(text, /\n!FLAG = 5 +; how much\n/, 'a word the build sets is a setting');
    assert.doesNotMatch(text, /include\/game\.asm/, "an include nothing uses stays out");
    assert.match(text, /\nif !MOD\n    %hirom_grow\(\$D0, \$DF, \$00\)\nendif\n/, 'the ROM grows only for the features that use the new part');
    assert.match(text, /\nif !MOD\n[^]*\nendif    ; The mod\n/);
    assert.match(text, /;   in game_loop, was: jsl game_tick : nop #2\norg game_loop    ; \$C0:8000\n    jml mod_new_tick\n    bra game_loop\+\$16\n/, 'a branch goes to a name, never a bare number');
    assert.match(text, /org !MOD_AT    ; \$D0:0000 with the settings as exported\nnamespace mod\nTABLE_LEN = 2\nnew_tick:/, 'the source as written; game_tick comes from names.asm');
    assert.match(text, /\nflag:\n    dw !FLAG\n/, "a setting goes in its own line under the label");
    assert.doesNotMatch(text, /org flag/);
    assert.doesNotMatch(text, /SPEED = /, 'a table the patch names is not defined twice');
    assert.match(text, /\nSPEED:\n    dw \$0003,\$0007\n\n; Fast\n; 1: fast\.\nFAST:\n    dw !FAST\n/, 'tables right behind each other need no org');
    assert.match(text, /\n!MOD_END = !FREE_END +; The mod must not pass it\n[^]*\nwarnpc !MOD_END\n/);
    assert.match(text, /Other changed bytes \(1 places/);
    assert.match(text, /org \$C04000\n    db \$42\n/);
    assert.match(files[2].text, /\ngame_loop = \$C08000\ngame_tick = \$C09000\n/, 'names.asm defines the names the patch uses');
});

/** The patch's files in a fresh folder, applied to `base` with Asar; returns the ROM. */
function apply(files: { path: string; text: string }[], base: Uint8Array, edit = (t: string) => t): Uint8Array {
    const dir = mkdtempSync(join(tmpdir(), 'asar-patch-'));
    for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f === files[0] ? edit(f.text) : f.text); }
    writeFileSync(join(dir, 'r.sfc'), base);
    const r = spawnSync('asar', ['--fix-checksum=off', '--no-title-check', join(dir, files[0].path), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 30_000 });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    return readFileSync(join(dir, 'r.sfc'));
}

test('Asar rebuilds the ROM from the patch, byte for byte; switched off, the feature leaves the base', { skip: asar ? false : 'asar is not on the PATH' }, () => {
    const b = build(), files = asarPatch(input(b), 'mod');
    assert.ok(Buffer.from(apply(files, b.value.base)).equals(Buffer.from(b.value.rom)));
    const off = apply(files, b.value.base, (t) => t.replace('!MOD = 1', '!MOD = 0'));
    const want = Uint8Array.from(b.value.base);
    want[0x4000] = 0x42;
    assert.ok(Buffer.from(off).equals(Buffer.from(want)), 'only the bytes no feature told stay');
    const moved = apply(files, b.value.base, (t) => t.replace('!MOD_AT = !FREE ', '!MOD_AT = !FREE+$200 '));
    assert.deepStrictEqual([...moved.subarray(0x8000, 0x8004)], [0x5c, 0x00, 0x02, 0xd0], 'the hook follows the moved code');
});

test('notes outside a journal go nowhere; a feature outside one just runs', () => {
    assert.doesNotThrow(() => notePiece({ kind: 'data', at: 0, bytes: [1], title: 'x' }));
    assert.strictEqual(inFeature(MOD, () => 7), 7);
    assert.deepStrictEqual(journaled(() => 1).pieces, []);
});

test('asarConstants reads constants, expressions, structs and structs a macro makes; not defines', () => {
    assert.deepStrictEqual([...asarConstants('; x\nA = $10\nB_2 = $819BDC    ; c\n  C = A+1\n!D = $2\nE = A^$11\n')], [['A', 0x10], ['B_2', 0x819bdc], ['C', 0x11], ['E', 1]]);
    const rec = 'macro rec(name, at)\n    struct <name> <at>\n        skip 2\n        .x: skip 2 ; c\n        .y: skip 1\n        .z:\n    endstruct\nendmacro\n';
    assert.deepStrictEqual([...asarConstants(`${rec}%rec(R, 0)\n%rec(Boy, BOY)\nstruct S $100\n.a: skip 4\n.b: skip 2\nendstruct\n`, new Map([['BOY', 0x4e89]]))],
        [['R.x', 2], ['R.y', 4], ['R.z', 5], ['Boy.x', 0x4e8b], ['Boy.y', 0x4e8d], ['Boy.z', 0x4e8e], ['S.a', 0x100], ['S.b', 0x104]]);
});

test('a pad word by the names of include/snes.asm', () => {
    const { asarConstants } = require('../../dist/platform/snes/patch-journal');
    const { padText } = require('../../dist/platform/snes/pads');
    const snes = asarConstants(readFileSync(join(dirname(require.resolve('../../package.json')), 'src/platform/snes/asar/snes.asm'), 'utf8'));
    const buttons = [...snes].filter(([n]) => /^PAD_/.test(n) && n !== 'PAD_DPAD');
    assert.strictEqual(buttons.length, 12);
    for (const [name, bit] of buttons) assert.strictEqual(padText(bit), name);
    assert.strictEqual(padText(0x8080), 'PAD_B|PAD_A');
    assert.strictEqual(padText(0), '0');
});

test("a hook's own was: text stands only when it assembles to the game's bytes there", () => {
    const b = build(), hook = b.pieces.find((p: { kind: string }) => p.kind === 'hook');
    const was = (text: string) => asarPatch({ ...input(b), gameName: (n: string) => (n === 'game_tick' ? 0xc09000 : undefined), pieces: b.pieces.map((p: object) => (p === hook ? { ...p, was: text } : p)) }, 'mod')[0].text;
    assert.match(was('jsl game_tick : nop : nop'), /was: jsl game_tick : nop : nop\n/);
    assert.doesNotMatch(was('jsl game_tick : nop : inx'), /: inx/, 'a wrong text gives the decoded bytes');
});
