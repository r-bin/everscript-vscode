// Ownership: Evermore's annotator for the Patcher (src/core/patcher/annotate.ts): the ROM tab's catalogue
// (romRegions) and knowledge entries (routines/tables) in plain kinds — Strings, Maps, Scripts, Music,
// Graphics, Code, Tables, … — with strings named by key number, code bytes named by nearest routine, and
// Evermore-specific pointer/block/hunk detectors from patch-detect.ts. Pure; extension.ts registers it.

import { hiromFileOffset } from '../../../platform/snes/hirom';
import { entries } from '../localizations/knowledge';
import { romRegions } from './build';
import { stringKeys } from './model/catalog';
import { classifyEvermoreBlock, describeEvermoreHunk, findEvermorePointers } from './patch-detect';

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

    // Infuse documented routines & sized tables from Evermore knowledge entries.
    const routinePoints: Array<{ off: number; name: string }> = [];
    try {
        for (const e of entries('rom')) {
            if (!Number.isFinite(e.addr) || e.addr < 0x800000) continue;
            const off = hiromFileOffset(e.addr);
            if (off < 0 || off >= clean.length) continue;
            const label = e.title || e.name || '';
            if (!label) continue;
            if (e.size && e.size > 1 && !covered[off]) {
                regions.push({ s: off, e: Math.min(clean.length, off + e.size), kind: e.kind === 'table' ? 'Tables' : 'Code', name: label });
            }
            if (e.kind === 'code') routinePoints.push({ off, name: label });
        }
    } catch { /* knowledge optional */ }
    routinePoints.sort((a, b) => a.off - b.off);

    // A string is named by the last key at or before the byte, in the same bank.
    const keys = stringKeys(clean).sort((a, b) => a.off - b.off);
    const stringAt = (offset: number): number | null => {
        let lo = 0, hi = keys.length - 1, hit = -1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (keys[m].off <= offset) { hit = m; lo = m + 1; } else hi = m - 1; }
        return hit >= 0 && keys[hit].off >> 16 === offset >> 16 ? keys[hit].id : null;
    };
    const routineAt = (offset: number): string | null => {
        let lo = 0, hi = routinePoints.length - 1, hit = -1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (routinePoints[m].off <= offset) { hit = m; lo = m + 1; } else hi = m - 1; }
        if (hit < 0) return null;
        const r = routinePoints[hit];
        const delta = offset - r.off;
        if (delta > 512 || (r.off >> 16) !== (offset >> 16)) return null;
        return delta === 0 ? r.name : `${r.name} +$${delta.toString(16).toUpperCase()}`;
    };

    return {
        regions,
        detail(offset: number, region: Region | null): string | null {
            if (region?.name === 'Strings') {
                const id = stringAt(offset);
                if (id !== null) return `String #${id}`;
            }
            if (!region || region.kind === 'Code') return routineAt(offset);
            return null;
        },
        findPointers: findEvermorePointers,
        classifyBlock: classifyEvermoreBlock,
        describeHunk: (c: Uint8Array, img: Uint8Array, at: number, len: number, reg: Region | null) =>
            describeEvermoreHunk(c, img, at, len, reg, stringAt),
    };
}
