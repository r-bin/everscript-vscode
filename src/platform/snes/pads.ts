// Ownership: how a ROM tells a player of it how many controllers it reads. Pure.

/** A ROM that wants a second controller carries these bytes anywhere. The emulator page switches the second pad on for it. */
export const TWO_PADS_MARK = 'EVS:PADS=2';
