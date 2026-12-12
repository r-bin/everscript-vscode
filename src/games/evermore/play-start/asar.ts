// Ownership: what an Evermore build's Asar export needs from the game: a name for every address our
// knowledge entries cover (`per_frame_field_tick+$125`), and the base ROM's name. Node only (reads the
// entries once). The patch itself: platform/snes/asar-patch.ts; the pieces come from the builders.

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../../../platform/source-dir';
import { hiromFileOffset } from '../../../platform';
import type { AsarPatchInput, PatchPiece } from '../../../platform/snes/asar-patch';
import { PLAY_MENU, PLAY_STARTS } from './menu';
import type { PlayPick } from './menu';

interface Entry { from: number; to: number; name: string }
let _entries: Entry[] | null = null;

/** Every routine and table entry with an address and a size, by file offset. */
function entries(): Entry[] {
    if (_entries) return _entries;
    const dir = join(sourceDir(__dirname), '..', 'localizations', 'knowledge', 'routines'), out: Entry[] = [];
    for (const f of existsSync(dir) ? readdirSync(dir) : []) {
        if (!f.endsWith('.md')) continue;
        const head = readFileSync(join(dir, f), 'utf8').slice(0, 600);
        const addr = /^addr:\s*\$?([0-9A-Fa-f]{2}):?([0-9A-Fa-f]{4})\s*$/m.exec(head), size = /^size:\s*(\d+)\s*$/m.exec(head);
        const name = /^name:\s*(\w+)\s*$/m.exec(head)?.[1] ?? f.slice(0, -3);
        if (!addr || !size) continue;
        const from = hiromFileOffset(parseInt(addr[1] + addr[2], 16));
        out.push({ from, to: from + Number(size[1]), name });
    }
    _entries = out.sort((a, b) => a.from - b.from || (b.to - b.from) - (a.to - a.from));
    return _entries;
}

/** The name of the entry holding `bus`, with the offset into it; the smallest entry when several do. */
export function evermoreNameAt(bus: number): string | undefined {
    if (bus < 0x800000 && (bus & 0xffff) < 0x8000) return undefined;
    const f = hiromFileOffset(bus);
    let best: Entry | undefined;
    for (const e of entries()) {
        if (e.from > f) break;
        if (f < e.to && (!best || e.to - e.from < best.to - best.from)) best = e;
    }
    return best && (f === best.from ? best.name : `${best.name}+$${(f - best.from).toString(16).toUpperCase()}`);
}

/** The Asar export's game side for a build named `title`, with what its builders told. */
export function evermoreAsar(title: string, about: readonly string[], pieces: readonly PatchPiece[]): Partial<Omit<AsarPatchInput, 'base' | 'rom'>> {
    return { title, about, pieces, baseName: 'Secret of Evermore (US)', nameAt: evermoreNameAt };
}

/** The build menu's pick in one line, for the patch's header. */
export function extrasText(pick: PlayPick): string {
    const extras = PLAY_MENU.extras.filter((e) => pick[e.id as keyof PlayPick] === true).map((e) => e.name);
    const start = PLAY_STARTS.find((s) => s.id === pick.start)?.name ?? pick.start;
    return `Starts in: ${start}. Extras: ${extras.length ? extras.join(', ') : 'none'}.`;
}
