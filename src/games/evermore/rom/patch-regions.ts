// Ownership: Evermore's annotator for the Patcher (src/core/patcher/annotate.ts): the ROM tab's catalogue
// (romRegions) in plain kinds — Strings, Maps, Scripts, Music, Graphics, … — with a string named by its key
// number. Pure: the catalogue is measured from the user's ROM; extension.ts registers it. The shape matches
// the core's RomAnnotator structurally, so this folder imports nothing from core.

import { romRegions } from './build';
import { stringKeys } from './model/catalog';

interface Region { s: number; e: number; kind: string; name: string }

/** The catalogue's categories (its emoji) in the Patcher's words. */
const KIND: Record<string, string> = {
    '💬': 'Strings', '🗺️': 'Maps', '📜': 'Scripts', '📋': 'Tables', '🎵': 'Music', '🖼️': 'Graphics', '🧍': 'Sprites',
    '🎞️': 'Animations', '🎨': 'Palettes', '👾': 'Characters', '⚔️': 'Weapons', '🎒': 'Ring menu', '🐶': 'Dog',
    '⚗️': 'Alchemy', '🏷️': 'Header',
};

/** Plain ASCII text the string key table does not reach (menus, debug text): runs this long, mostly letters. */
const TEXT_RUN = 64;

function looseText(rom: Uint8Array, covered: Uint8Array): Region[] {
    const out: Region[] = [];
    const isText = (b: number) => (b >= 0x20 && b < 0x7f) || b === 0;
    for (let i = 0; i < rom.length;) {
        if (covered[i] || !isText(rom[i])) { i++; continue; }
        let e = i, letters = 0;
        while (e < rom.length && !covered[e] && isText(rom[e])) { if ((rom[e] | 0x20) >= 0x61 && (rom[e] | 0x20) <= 0x7a) letters++; e++; }
        if (e - i >= TEXT_RUN && letters * 2 >= e - i) out.push({ s: i, e, kind: 'Strings', name: 'Text outside the string table' });
        i = e;
    }
    return out;
}

export function evermorePatchAnnotator(clean: Uint8Array) {
    const regions: Region[] = romRegions(clean).map((r) => ({ s: r.s, e: r.e, kind: KIND[r.cat] ?? 'Tables', name: r.name }));
    if (!regions.length) return null;
    const covered = new Uint8Array(clean.length);
    for (const r of regions) covered.fill(1, r.s, Math.min(r.e, clean.length));
    regions.push(...looseText(clean, covered));
    // A string is named by the last key at or before the byte, in the same bank.
    const keys = stringKeys(clean).sort((a, b) => a.off - b.off);
    const stringAt = (offset: number): number | null => {
        let lo = 0, hi = keys.length - 1, hit = -1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (keys[m].off <= offset) { hit = m; lo = m + 1; } else hi = m - 1; }
        return hit >= 0 && keys[hit].off >> 16 === offset >> 16 ? keys[hit].id : null;
    };
    return {
        regions,
        detail(offset: number, region: Region): string | null {
            if (region.name !== 'Strings') return null;
            const id = stringAt(offset);
            return id === null ? null : `String #${id}`;
        },
    };
}
