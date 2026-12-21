// Ownership: a patch's hooks — the long jumps (JSL $22, JML $5C) it writes into the game's own bytes that land
// past the clean ROM's end, in extension memory. Read from the bytes (no disassembly), so only an instruction
// at least one of whose four bytes the patch writes counts. A hook whose target no patch fills is reported as
// broken: the game would jump into empty space. Pure, game-neutral.

import { fileOf } from '../../platform/patches';
import type { MapKind } from '../../platform/roms/header';

export interface Hook {
    /** File offset of the JSL/JML, and of the byte it jumps to. */
    at: number; target: number;
    op: 'JSL' | 'JML';
    /** No enabled patch writes the target byte. */
    broken: boolean;
}

/** At most this many hooks per patch: past that it is data that happens to look like jumps. */
const MAX_HOOKS = 64;

/** `own`: the bytes this patch writes; `filled(i)`: some enabled patch writes byte i. */
export function findHooks(image: Uint8Array, own: Uint8Array, cleanLength: number, map: MapKind | null, filled: (i: number) => boolean): Hook[] {
    const out: Hook[] = [];
    for (let i = 0; i + 3 < cleanLength && out.length < MAX_HOOKS; i++) {
        const op = image[i];
        if (op !== 0x22 && op !== 0x5c) continue;
        if (!own[i] && !own[i + 1] && !own[i + 2] && !own[i + 3]) continue;
        const bus = image[i + 1] | (image[i + 2] << 8) | (image[i + 3] << 16);
        const target = fileOf(bus, map);
        if (target === null || target < cleanLength) continue;
        out.push({ at: i, target, op: op === 0x22 ? 'JSL' : 'JML', broken: !filled(target) });
        i += 3;
    }
    return out;
}
