// The C generator (tools/c-to-rom/draft.mts) on synthetic routines: which C a shape of asm becomes. What the C does is not
// judged here (that needs the ROM: the recomp's bind-check). No ROM. Run: node tests/tools/c-to-rom-draft.test.mts
import assert from 'node:assert';
import { draft, type Project } from '../../tools/c-to-rom/draft.mts';
import { imageFiles } from '../../tools/c-to-rom/build.mts';

const AT = 0x808000;

/** The draft of one routine at $80:8000 that a JSL enters, given as its instructions' bytes. */
function drafted(...ops: number[][]): string {
    const rom = new Uint8Array(0x300000), cdl = new Uint8Array(0x300000);
    let o = AT & 0x3FFFFF;
    for (const bytes of ops) { rom.set(bytes, o); cdl.fill(0x01, o, o + bytes.length); o += bytes.length; }
    const own = new Set([AT & 0x3FFFFF]);
    const p: Project = {
        rom, cdl, ram: new Map(), tables: new Map(), bound: new Map(), called: own, jsr: new Set(), jsl: own, bounds: new Map(), freeDb: new Set(),
        byAddr: new Map([[AT & 0x3FFFFF, { name: 'sample', addr: AT, end: (AT & 0xC00000) + o - 1, title: 'Sample' }]]),
    };
    return draft(p, AT).text;
}
const REP30 = [0xC2, 0x30], PHA = [0x48], PLA = [0x68], RTL = [0x6B], INX = [0xE8];
const LDA = (v: number) => [0xA9, v & 0xFF, v >> 8], STA_LONG = (a: number) => [0x8F, a & 0xFF, a >> 8 & 0xFF, a >> 16];

// A backward branch is a do-while whose head is a loop mark: the scheduler can stop there, so the registers live in `r`.
const loop = drafted(REP30, [0xA2, 0, 0], [0x9E, 0x00, 0x20], INX, INX, [0xE0, 0x10, 0x00], [0xD0, 0xF6], RTL);
assert.match(loop, /do \{\s+SOE_AT_LOOP\(0x8005, r\);/, 'the loop head is marked at its own address');
assert.match(loop, /\} while \(r->x != 0x0010u\);/, 'the test is at the end, as in the asm');
assert.match(loop, /ABSI16\(r, 0x2000u, r->x\) = 0/, 'an absolute operand follows DB');

// A slot that `STA n,s` writes is not the pushed value any more.
const slot = drafted(REP30, LDA(0x1111), PHA, LDA(0x2222), [0x83, 0x01], PLA, STA_LONG(0x7E2000), RTL);
assert.doesNotMatch(slot, /RAM16\([^;]*\) = 0x1111u/, 'the pull does not give the pushed value back');
assert.match(slot, /SOE_BIND\(sample, 0x808000, RTL\)/);

// A register's address through a DB nobody knows: RAM or a register, decided at run time.
const io = drafted(REP30, [0xAD, 0x40, 0x43], STA_LONG(0x7E2000), RTL);
assert.match(io, /soe_db_read16\(r, 0x4340u\)/, 'a register read under the entry DB');

// The ROM image leaves out the drafts, and with them every file that would not link without them.
const bind = (n: string, body = '') => `SOE_BIND(${n}, 0x808000, RTL)\nvoid ${n}_bind(soe_regs r) { ${body} }`;
const image = imageFiles(new Map([
    ['draft.c', '/*\n * Drafted from the asm by tools/c-to-rom/draft.mts\n */\n' + bind('drafted')],
    ['calls.c', bind('calls', 'drafted_bind(soe_pass(r));')],
    ['deep.c', bind('deep', 'calls_bind(soe_pass(r));')],
    ['stack.c', bind('stack', 'r->a = soe_pull16(0x8000);')],
    ['hand.c', '/* not drafted_bind() any more, no soe_s() */\n' + bind('hand')],
    ['user.c', bind('user', 'hand_bind(soe_pass(r));')],
]));
assert.deepStrictEqual(image, ['hand.c', 'user.c']);
console.log('c-to-rom draft: ok');
