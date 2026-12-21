// Ownership: reading an Evermizer seed for the door randomizer (docs/door-randomizer/evermizer-logic.md).
// The spoiler log is the one source of the seed's information (owner's decision 2026-12-21); the ROM
// header is only a check that the log belongs to the ROM. Pure, no game data: the user's log and ROM
// are read at run time.

/** One row of a spoiler-log table: its row number, its place, and the other columns as printed. */
export interface SpoilerRow {
    readonly index: number;
    readonly place: string;
    /** The columns right of the place, trimmed, in print order (a drop; or two ingredients and a location). */
    readonly values: readonly string[];
}

/** An ingredient column of the alchemy table: `2x Water` → amount 2, name `Water`. */
export interface SpoilerIngredient {
    readonly amount: number;
    readonly name: string;
}

export interface SpoilerFormula {
    readonly index: number;
    readonly formula: string;
    readonly ingredients: readonly SpoilerIngredient[];
    /** The place that teaches it (an alchemist's name, a boss, a gourd or sniff place). */
    readonly location: string;
}

/** The tables a log may hold; `gourds` only when gourds are shuffled, `sniffs` only when sniffs are pooled. */
export type SpoilerSection = 'alchemy' | 'bosses' | 'alchemists' | 'gourds' | 'sniffs';

export interface EvermizerSpoilerLog {
    /** As printed, e.g. `v051`. */
    readonly version: string;
    /** The short settings string, e.g. `n`. */
    readonly settings: string;
    /** The 64-bit seed as lower-case hex, no leading zeros dropped from the print. */
    readonly seed: string;
    readonly placementFromFile: boolean;
    readonly expPercent: number | null;
    readonly moneyPercent: number | null;
    readonly formulas: readonly SpoilerFormula[];
    readonly tables: Readonly<Partial<Record<SpoilerSection, readonly SpoilerRow[]>>>;
}

/** The first column's title of each table, as the log prints it. */
const SECTION_TITLES: Readonly<Record<string, SpoilerSection>> = {
    Spell: 'alchemy', Boss: 'bosses', Alchemist: 'alchemists', Gourd: 'gourds', Sniff: 'sniffs',
};

const HEADER_RE = /^Spoiler log for evermizer (\S+) settings (\S*) seed ([0-9a-fA-F]+)/;
const RULE_RE = /^-{20,}\s*$/;
const ROW_RE = /^\((\d+)\) /;

/** Column start positions of a table's title row: every word group after a run of 2+ spaces. */
function columnStarts(titleRow: string): number[] {
    const starts: number[] = [];
    const re = /\S+(?: \S+)*/g;
    for (let m = re.exec(titleRow); m; m = re.exec(titleRow)) starts.push(m.index);
    return starts;
}

function cutRow(row: string, starts: readonly number[], lineNo: number): string[] {
    const cells: string[] = [];
    for (let i = 0; i < starts.length; i++) {
        const from = starts[i];
        if (i > 0 && from <= row.length && row[from - 1] !== ' ') {
            throw new Error(`Spoiler log line ${lineNo}: a value runs into the next column: "${row}"`);
        }
        const to = i + 1 < starts.length ? starts[i + 1] : row.length;
        cells.push(row.slice(from, to).trim());
    }
    return cells;
}

function parseIngredient(cell: string, lineNo: number): SpoilerIngredient {
    const m = /^(\d+)x (.+?)(?: \+)?$/.exec(cell.trim());
    if (!m) throw new Error(`Spoiler log line ${lineNo}: not an ingredient: "${cell}"`);
    return { amount: Number(m[1]), name: m[2].trim() };
}

/** Parse an Evermizer spoiler log (CRLF or LF). Throws on a line it cannot place, never guesses. */
export function parseEvermizerSpoilerLog(text: string): EvermizerSpoilerLog {
    const lines = text.split(/\r?\n/);
    const header = HEADER_RE.exec(lines[0] ?? '');
    if (!header) throw new Error('Not an Evermizer spoiler log: the first line has no version, settings and seed');
    let placementFromFile = false;
    let expPercent: number | null = null;
    let moneyPercent: number | null = null;
    const formulas: SpoilerFormula[] = [];
    const tables: Partial<Record<SpoilerSection, SpoilerRow[]>> = {};

    let section: SpoilerSection | null = null;
    let starts: number[] = [];
    let inBody = false;
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        if (line.startsWith('Placement from file')) { placementFromFile = true; continue; }
        const pct = /^Exp%: (\d+), Money%: (\d+)/.exec(line);
        if (pct) { expPercent = Number(pct[1]); moneyPercent = Number(pct[2]); continue; }
        if (RULE_RE.test(line)) {
            // The rule under a title row opens the body; the next rule closes it.
            if (section && !inBody) inBody = true;
            else { section = null; inBody = false; }
            continue;
        }
        if (section && inBody) {
            const row = ROW_RE.exec(line);
            if (!row) throw new Error(`Spoiler log line ${lineNo}: expected a "(NN) …" row in the ${section} table`);
            const cells = cutRow(line, starts, lineNo);
            const index = Number(row[1]);
            if (section === 'alchemy') {
                if (cells.length !== 4) throw new Error(`Spoiler log line ${lineNo}: an alchemy row needs 4 columns`);
                formulas.push({
                    index, formula: cells[0],
                    ingredients: [parseIngredient(cells[1], lineNo), parseIngredient(cells[2], lineNo)],
                    location: cells[3],
                });
            } else {
                (tables[section] ??= []).push({ index, place: cells[0], values: cells.slice(1) });
            }
            continue;
        }
        const title = /^\s+(\S+)/.exec(line);
        if (title && SECTION_TITLES[title[1]] && !inBody) {
            section = SECTION_TITLES[title[1]];
            // The row number "(NN) " sits left of the first title; rows are cut at the title's columns.
            starts = columnStarts(line);
            inBody = false;
        }
    }
    return {
        version: header[1], settings: header[2], seed: header[3].toLowerCase(),
        placementFromFile, expPercent, moneyPercent, formulas, tables,
    };
}

/** What an Evermizer ROM says about itself at `$FD:0000` (file `0x3D0000`, evermizer-logic.md §3.1). */
export interface EvermizerRomHeader {
    readonly seed: string;
    readonly version: string;
    readonly settings: string;
}

/** File offset of the seed and settings block Evermizer writes into its 4 MiB ROM. */
const EVERMIZER_HEADER_OFFSET = 0x3D0000;
const EVERMIZER_HEADER_SIZE = 48;

/**
 * Read the seed (8 bytes, little endian), version and settings (NUL-separated ASCII) from an Evermizer
 * ROM. Null when the image is not 4 MiB or the block does not hold a 3-digit version.
 */
export function readEvermizerRomHeader(image: Uint8Array): EvermizerRomHeader | null {
    const base = image.length % 1024 === 512 ? image.subarray(512) : image;
    if (base.length !== 0x400000) return null;
    const block = base.subarray(EVERMIZER_HEADER_OFFSET, EVERMIZER_HEADER_OFFSET + EVERMIZER_HEADER_SIZE);
    let seed = '';
    for (let i = 7; i >= 0; i--) seed += block[i].toString(16).padStart(2, '0');
    const words: string[] = [];
    let word = '';
    for (let i = 8; i < block.length; i++) {
        const b = block[i];
        if (b === 0) { if (word) { words.push(word); word = ''; } continue; }
        if (b < 0x20 || b > 0x7E) return null;
        word += String.fromCharCode(b);
    }
    if (word) words.push(word);
    if (!words[0] || !/^\d{3}$/.test(words[0])) return null;
    return { seed, version: words[0], settings: words[1] ?? '' };
}

/** Why a log does not belong to a ROM; empty when it does (evermizer-logic.md §4.7, safety check 1). */
export function spoilerLogMismatches(log: EvermizerSpoilerLog, rom: EvermizerRomHeader | null): string[] {
    if (!rom) return ['the ROM has no Evermizer header'];
    const out: string[] = [];
    const strip = (s: string) => s.replace(/^0+(?=.)/, '');
    if (strip(log.seed) !== strip(rom.seed)) out.push(`seed: log ${log.seed}, ROM ${rom.seed}`);
    if (log.version.replace(/^v/i, '') !== rom.version) out.push(`version: log ${log.version}, ROM ${rom.version}`);
    if (log.settings !== rom.settings) out.push(`settings: log ${log.settings}, ROM ${rom.settings}`);
    return out;
}
