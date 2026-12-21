// Ownership: the cheat menu as the build needs it: its .asm, read beside this file, and its names
// resolved from our own records: a game routine or table by its knowledge entry (`addr:`), a WRAM
// variable by the language's MEMORY enum. Node only; the ROM side is index.ts.

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../../../platform/source-dir';
import { fixHiromChecksum } from '../../../platform';
import { applyPlay, playPick } from './index';
import type { CheatMenu } from './index';
import type { ScriptCommand } from './script';
import { evermoreHeader } from './headers';

let _menu: CheatMenu | null = null;

/** The code a build may add (the cheat menu, the held extras), read once. */
export function cheatMenu(): CheatMenu {
    if (_menu) return _menu;
    const here = sourceDir(__dirname), evermore = join(here, '..');
    const asm = readFileSync(join(here, 'cheat-menu', 'code', 'cheat_menu.asm'), 'utf8');
    const memory = new Map<string, number>();
    const index = JSON.parse(readFileSync(join(evermore, 'language', 'data', 'index.json'), 'utf8')) as { enums?: Record<string, unknown> };
    const list = index.enums?.MEMORY;
    for (const e of Array.isArray(list) ? list as { name?: string; value?: string }[] : []) {
        const m = /<0x([0-9a-f]+)>/i.exec(e.value ?? '');
        if (e.name && m) memory.set(e.name, 0x7e0000 + parseInt(m[1], 16));
    }
    const knowledge = join(evermore, 'localizations', 'knowledge'), kinds = readdirSync(knowledge);
    const entry = (name: string): number | undefined => {
        if (!/^\w+$/.test(name)) return undefined;
        for (const kind of kinds) {
            const file = join(knowledge, kind, name + '.md');
            if (!existsSync(file)) continue;
            // `80858C` (routines) or `$7E:05A9` (WRAM).
            const m = /^addr:\s*\$?([0-9A-Fa-f]{2}):?([0-9A-Fa-f]{4})\s*$/m.exec(readFileSync(file, 'utf8'));
            if (m) return parseInt(m[1] + m[2], 16);
        }
        return undefined;
    };
    const holds = readFileSync(join(here, 'holds.asm'), 'utf8'), god = readFileSync(join(here, 'god.asm'), 'utf8'), start = readFileSync(join(here, 'start_alchemy.asm'), 'utf8');
    const header = evermoreHeader().values;
    _menu = { asm, holds, god, start, resolve: (name) => header.get(name) ?? memory.get(name) ?? entry(name), library: evermoreHeader().files.map((f) => f.text).join('\n') };
    return _menu;
}

/** `rom` as the build menu of a page's message asks: its start, the intro skip and the cheat menu. What every Evermore Play button calls. */
export function withPlayMenu(rom: Uint8Array, msg: { readonly [k: string]: unknown }, prelude: readonly ScriptCommand[] = []): Uint8Array {
    const out = applyPlay(rom, playPick(msg), cheatMenu(), prelude);
    fixHiromChecksum(out);
    return out;
}
