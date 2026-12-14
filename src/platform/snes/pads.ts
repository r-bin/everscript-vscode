// Ownership: pads: how a ROM tells a player of it how many controllers it reads, and the buttons of a pad word by the
// names include/snes.asm gives them, so an export writes a pad word as Asar reads it (`PAD_B|PAD_A`). Pure, SNES fact only.

/** A ROM that wants a second controller carries these bytes anywhere. The emulator page switches the second pad on for it. */
export const TWO_PADS_MARK = 'EVS:PADS=2';

/** Each button's bit, from the top (B) to the bottom (R). */
export const PAD_BITS: readonly (readonly [string, number])[] = [
    ['PAD_B', 0x8000], ['PAD_Y', 0x4000], ['PAD_SELECT', 0x2000], ['PAD_START', 0x1000],
    ['PAD_UP', 0x0800], ['PAD_DOWN', 0x0400], ['PAD_LEFT', 0x0200], ['PAD_RIGHT', 0x0100],
    ['PAD_A', 0x0080], ['PAD_X', 0x0040], ['PAD_L', 0x0020], ['PAD_R', 0x0010],
];

/** A pad word by its buttons (`PAD_B|PAD_A`); 0 for none; bits that are no button (0-3) as a number after them. */
export function padText(v: number): string {
    const names = PAD_BITS.filter(([, bit]) => v & bit).map(([name]) => name), rest = v & 0x000f;
    if (rest) names.push(`$${rest.toString(16).toUpperCase().padStart(4, '0')}`);
    return names.join('|') || '0';
}
