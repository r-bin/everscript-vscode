// A two-player ROM as a console with one pad plugged in plays it: our snes9x core always reports a second one.

/** `%pads_both`'s test (and #$0101 : cmp #$0101 : bne) made to fail always. */
export function onePad(rom: Uint8Array): Uint8Array {
    const out = Buffer.from(rom), test = Buffer.from('af164000290101c90101', 'hex');
    let i = out.indexOf(test), n = 0;
    for (; i >= 0; i = out.indexOf(test, i + 1), n++) out.writeUInt16LE(0xffff, i + 8);
    if (n !== 2) throw new Error(`the test for two pads: ${n} places, not 2 (snes.asm, pads_both)`);
    return out;
}
