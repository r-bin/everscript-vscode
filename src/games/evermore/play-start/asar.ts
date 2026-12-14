// Ownership: what an Evermore build's Asar export needs from the game: a name for every address our
// knowledge entries cover (`per_frame_field_tick+$125`), the shared header asar/evermore.asm (and the free
// spaces it names), RAM names for comments, and the base ROM's name. Node only (reads the entries once).
// The patch itself: platform/snes/asar-patch.ts; the pieces and features come from the builders.

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../../../platform/source-dir';
import { hiromFileOffset } from '../../../platform';
import type { AsarInclude, AsarPatchInput, PatchFeature, PatchPiece } from '../../../platform/snes/asar-patch';
import { asarConstants } from '../../../platform/snes/patch-journal';
import { PLAY_MENU, PLAY_STARTS } from './menu';
import type { PlayPick } from './menu';
import { cheatMenu } from './host';

/**
 * The headers every Evermore patch includes, in order, and the values they define (constants and struct fields), which
 * the tabs assemble their code against: the SNES names (platform), then the game's RAM, values and script commands.
 */
const HEADERS: readonly { file: string; dir: 'platform' | 'game' }[] = [
    { file: 'snes.asm', dir: 'platform' }, { file: 'evermore-ram.asm', dir: 'game' }, { file: 'evermore.asm', dir: 'game' }, { file: 'evermore-script.asm', dir: 'game' },
];
let _header: { files: AsarInclude[]; values: Map<string, number>; ram: Map<string, number> } | null = null;
export function evermoreHeader(): { files: AsarInclude[]; values: Map<string, number>; ram: Map<string, number> } {
    if (!_header) {
        const here = join(sourceDir(__dirname), 'asar'), platform = join(sourceDir(__dirname), '..', '..', '..', 'platform', 'snes', 'asar');
        const files = HEADERS.map((h) => ({ file: h.file, text: readFileSync(join(h.dir === 'game' ? here : platform, h.file), 'utf8') }));
        const values = new Map<string, number>();
        let ram = new Map<string, number>();
        for (const f of files) {
            const defined = asarConstants(f.text, values);
            if (f.file === 'evermore-ram.asm') ram = defined;
            for (const [n, v] of defined) values.set(n, v);
        }
        _header = { files, values, ram };
    }
    return _header;
}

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

let _ram: Map<number, string> | null = null;
/** A name for a low WRAM word: evermore-ram.asm's (the Boy's and the Dog's fields as Boy.hp), then the language's MEMORY enum. */
export function evermoreRamNameAt(addr: number): string | undefined {
    if (!_ram) {
        _ram = new Map();
        for (const [n, v] of evermoreHeader().ram) if (v >= 0x100 && v < 0x10000 && !/^(Character|ScriptSlot)\./.test(n) && !_ram.has(v)) _ram.set(v, n);
        const index = JSON.parse(readFileSync(join(sourceDir(__dirname), '..', 'language', 'data', 'index.json'), 'utf8')) as { enums?: Record<string, unknown> };
        const list = index.enums?.MEMORY;
        for (const e of Array.isArray(list) ? list as { name?: string; value?: string }[] : []) {
            const m = /<0x([0-9a-f]+)>/i.exec(e.value ?? '');
            if (e.name && m && !_ram.has(parseInt(m[1], 16))) _ram.set(parseInt(m[1], 16), e.name);
        }
    }
    return _ram.get(addr);
}

/** A name for a 16-bit immediate in the game's code, where it can only be one thing: a character record (#BOY). */
export function evermoreValueAt(v: number): string | undefined {
    const h = evermoreHeader().values;
    return v === h.get('BOY') ? 'BOY' : v === h.get('DOG') ? 'DOG' : undefined;
}

/** A game name a source uses: the headers' first, then a routine, table or RAM word by our records. */
export function evermoreGameName(name: string): number | undefined {
    return evermoreHeader().values.get(name) ?? cheatMenu().resolve(name);
}

/** The Asar export's game side for a build named `title`, with what its builders told (pieces, and the features they declared). */
export function evermoreAsar(title: string, about: readonly string[], pieces: readonly PatchPiece[], features: readonly PatchFeature[] = []): Partial<Omit<AsarPatchInput, 'base' | 'rom'>> {
    const h = evermoreHeader(), v = (n: string) => h.values.get(n)!;
    return {
        title, about, pieces, features, baseName: 'Secret of Evermore (US)', nameAt: evermoreNameAt, ramNameAt: evermoreRamNameAt, valueAt: evermoreValueAt,
        gameName: (n) => cheatMenu().resolve(n),
        includes: h.files,
        spaces: [
            { name: 'FREE_SPACE', at: v('EMPTY_81'), end: v('EMPTY_81_END'), about: 'empty ROM in bank $81 (EMPTY_81 in evermore.asm)' },
            { name: 'EXPANSION', at: v('FOURTH_MB'), end: 0xffffff, about: 'the 4th MB the patch adds (FOURTH_MB in evermore.asm)' },
        ],
    };
}

/** The build menu's pick in one line, for the patch's header. */
export function extrasText(pick: PlayPick): string {
    const extras = PLAY_MENU.extras.filter((e) => pick[e.id as keyof PlayPick] === true).map((e) => e.name);
    const start = PLAY_STARTS.find((s) => s.id === pick.start)?.name ?? pick.start;
    return `Starts in: ${start}. Extras: ${extras.length ? extras.join(', ') : 'none'}.`;
}
