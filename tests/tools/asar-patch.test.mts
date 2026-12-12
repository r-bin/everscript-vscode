// Unit: the readable Asar export (src/platform/snes/asar-patch.ts) and the build journal (patch-journal.ts),
// on a made-up ROM (Asar's title check off: it has no real title). With Asar on the PATH the patch is applied and must give the built ROM back byte for byte.
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { asarPatch } = require('../../dist/platform/snes/asar-patch');
const { assembleTold, journaled, notePiece } = require('../../dist/platform/snes/patch-journal');

const asar = (() => { try { execFileSync('asar', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

/** A 1 MB "game" with code at $C0:8000, and a build that hooks it, adds code and a table, and grows the ROM to 2 MB. */
function build() {
    const base = new Uint8Array(0x100000).fill(0xff);
    base.set([0x22, 0x00, 0x90, 0xc0, 0xea, 0xea], 0x8000);        // jsl $C09000 : nop : nop
    const src = 'TABLE_LEN = 2\nnew_tick:\n    lda.l SPEED\n    jml game_tick\nflag:\n    dw $0000\n';
    return journaled(() => {
        const rom = new Uint8Array(0x200000).fill(0x00);
        rom.set(base);
        const told = assembleTold('mod.asm', src, 0xd00000, (n: string) => ({ game_tick: 0xc09000, SPEED: 0xd00100 } as Record<string, number>)[n]);
        const bytes = [...told.bytes];
        bytes[bytes.length - 2] = 0x05;                                        // the build sets `flag` afterwards
        rom.set(bytes, 0x100000);
        notePiece({ kind: 'code', at: 0xd00000, bytes, title: 'The new tick', source: { file: 'mod.asm', text: src, symbols: told.symbols, labels: Object.fromEntries(told.labels), assembled: told.bytes } });
        rom.set([0x03, 0x00, 0x07, 0x00], 0x100100);
        notePiece({ kind: 'data', at: 0xd00100, bytes: [0x03, 0x00, 0x07, 0x00], label: 'SPEED', width: 2, title: 'Speeds', why: 'One word per mode.' });
        const hook = [0x5c, ...[0, 0, 0xd0].map((b, i) => (i < 2 ? (told.labels.get('new_tick') >> (8 * i)) & 0xff : b))];
        rom.set(hook, 0x8000);
        notePiece({ kind: 'hook', at: 0xc08000, bytes: hook, title: 'The loop calls the new tick' });
        rom[0x4000] = 0x42;                                                    // told by nobody
        return { base, rom };
    });
}

test('hooks, code from its source, named tables, and every other byte under its place', () => {
    const { value: { base, rom }, pieces } = build();
    assert.strictEqual(pieces.length, 3);
    const text: string = asarPatch({ title: 'Test mod', baseName: 'Test', base, rom, pieces, nameAt: (a: number) => (a === 0xc09000 ? 'game_tick' : undefined) });
    assert.match(text, /^; Test mod\n/);
    assert.match(text, /\nhirom\n/);
    assert.match(text, /; The loop calls the new tick\n;   was: jsl game_tick\norg \$C08000\n    jml mod_new_tick\n/);
    assert.match(text, /namespace mod\n[^]*game_tick = \$C09000    ; game_tick\norg \$D00000\n\nTABLE_LEN = 2\nnew_tick:/, 'the source as written, with what it takes from outside');
    assert.doesNotMatch(text, /SPEED = /, 'a table the patch names is not defined twice');
    assert.match(text, /org flag    ; set by the builder\n    db \$05\n/);
    assert.match(text, /org \$D00100\nSPEED:\n    dw \$0003,\$0007\n/);
    assert.match(text, /Other changed bytes \(1 places/);
    assert.match(text, /org \$C04000\n    db \$42\n/);
    assert.match(text, /fillbyte \$00\norg \$D00000 : fill \$10000\n/);
});

test('Asar rebuilds the ROM from the patch, byte for byte', { skip: asar ? false : 'asar is not on the PATH' }, () => {
    const { value: { base, rom }, pieces } = build();
    const dir = mkdtempSync(join(tmpdir(), 'asar-patch-'));
    writeFileSync(join(dir, 'p.asm'), asarPatch({ title: 'Test mod', baseName: 'Test', base, rom, pieces }));
    writeFileSync(join(dir, 'r.sfc'), base);
    const r = spawnSync('asar', ['--fix-checksum=off', '--no-title-check', join(dir, 'p.asm'), join(dir, 'r.sfc')], { encoding: 'utf8', timeout: 30_000 });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(Buffer.from(readFileSync(join(dir, 'r.sfc'))).equals(Buffer.from(rom)));
});

test('notes outside a journal go nowhere', () => {
    assert.doesNotThrow(() => notePiece({ kind: 'data', at: 0, bytes: [1], title: 'x' }));
    assert.deepStrictEqual(journaled(() => 1).pieces, []);
});
