// Ownership: tells the emulator panel whether an Evermore ROM reads a second controller. Two-player mode (party-tab/model/two-players.ts)
// always replaces the two instruction pairs of the NMI's pad read, at $80:847A (pads_in) and $80:84A0 (pads_out), by calls into its code;
// so the ROM itself says it, however it was opened. tests/memory/party-rom.test.mts holds this against the ROMs we build.

/** `jsl <any> : bcs +$29` and `jsl <any> : nop : nop`; null: any byte. */
const HOOKS: readonly (readonly [offset: number, bytes: readonly (number | null)[]])[] = [
    [0x00847a, [0x22, null, null, null, 0xb0, 0x29]],
    [0x0084a0, [0x22, null, null, null, 0xea, 0xea]],
];

/** How many controllers the ROM (with or without a copier header) reads. */
export function padsOf(rom: Uint8Array | null | undefined): 1 | 2 {
    if (!rom) return 1;
    const at = rom.length % 1024 === 512 ? 512 : 0;
    return HOOKS.every(([offset, bytes]) => bytes.every((b, i) => b === null || rom[at + offset + i] === b)) ? 2 : 1;
}
