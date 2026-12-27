// Ownership: an Asar patch that turns one HiROM image into another, written to be read. A builder hands in
// what it did as pieces (a hook into the game's own code, new code with its source, a table), each under the
// feature the player asked for; the patch puts every feature under a switch, with its settings at the top, and
// every byte no piece explains still goes in, so the patch with its settings as exported rebuilds the ROM
// exactly. How a good export reads: .agents/skills/asar-export/SKILL.md. Hardware facts only, no game.

import { readFileSync } from 'fs';
import { join } from 'path';
import { sourceDir } from '../source-dir';
import { fixHiromChecksum, hiromFileOffset } from './hirom';
import { asarConstants, assembleTold } from './patch-journal';
import { asInstructions, bus, busColon, colorRows, commentAbove, commentWrap, dbRows, dwRows, hex, isLabel, readable, spaceOf, textRow, valueText, word } from './asar-pieces';

/** What a builder did, as it wants it told. `at` is a bus address; `bytes` what lands there in the built ROM. */
export interface PatchPiece {
    /** hook: a few bytes of the game's code changed to reach new code; code: new code, from its source; data: a table or other bytes. */
    kind: 'hook' | 'code' | 'data';
    at: number;
    bytes: readonly number[];
    /** One line: what it is. */
    title: string;
    /** Why, in a few lines of plain words. */
    why?: string;
    /** The source a code piece was assembled from, with every name it took from outside (game routines, WRAM, layout constants). */
    source?: PieceSource;
    /** A data piece: the name its first byte gets, and 2 to write it as words (`dw`). */
    label?: string;
    width?: 1 | 2;
    /** The feature it belongs to (`PatchFeature.id`); the journal sets it inside `inFeature`. */
    feature?: string;
    /** A hook: the M and X flags at its place (P bits $20, $10), when known; the game's code there then reads as instructions. */
    mx?: number;
    /** A hook: the goal it serves with others; the patch puts them together, under `title` and `why` told once. */
    group?: { title: string; why: string };
    /** A hook, in words: when the game runs this place, what the game did there, and what happens now. `why` says why here. */
    when?: string;
    before?: string;
    after?: string;
    /** A hook: the game's code it replaces, by name (`ldy.w LEADER : lda.w Character.flags,y`). The export prints it
     *  as the `was:` line when it assembles to the game's bytes there, else the bytes decoded. */
    was?: string;
    /** Data: what places it, as Asar reads it (`%palette($AE0B)`), instead of an `org`. */
    org?: string;
    /** Data: 'colors' writes the words as `rgb(red, green, blue)` (include/colors.asm). */
    format?: 'colors';
    /** Data: Asar lines the builder wrote for it, before its `org` (a macro it and later pieces use) and after (instead of rows). A hook that jumps nowhere: `lines` are its new code by name. */
    prelude?: readonly string[];
    lines?: readonly string[];
    /** Data that is a setting (a labelled word): its value as Asar reads it (`PAD_START`), else a number. */
    value?: string;
    /** Data whose rows are the player's choices: each a setting at the top, which `lines` use as `!name`. */
    choices?: readonly { name: string; value: string; why: string }[];
    /** Constants emitted above those choices in Settings so the choice lines read top-down. */
    choiceConstants?: readonly string[];
    /** A hook or data that only a switch of its feature puts in (`PatchFeature.switches`): the Asar condition, `!SWAP` or `!A || !B`. */
    condition?: string;
}
export interface PieceSource {
    file: string;
    text: string;
    /** Names the source uses but does not define, and their values. */
    symbols: Record<string, number>;
    /** Labels the source defines, at their bus addresses (hooks name their targets by them). */
    labels: Record<string, number>;
    /** What a name the builder gives means, written after it (`STAND_POSES = $04    ; ...`). */
    about?: Record<string, string>;
    /** The bytes the source alone assembles to, when the builder changed some afterwards (a setting in a table). */
    assembled?: readonly number[];
    /** Labels whose word the build sets from the player's choice, and what it means: each becomes a setting (its value by
     *  name when given: `CHAR_INVINCIBLE`). */
    settings?: Record<string, string | { why: string; value: string }>;
    /** A symbol naming another feature's code, and its value when that feature is switched off. */
    otherwise?: Record<string, number>;
    /** Defines the source reads (`!JOIN_BUTTON`, without the `!`): each a setting at the top, its value as Asar reads it. */
    defines?: Record<string, { value: string; why: string }>;
}
/** What the player asked for, as one switch of the patch. */
export interface PatchFeature {
    /** The switch: one upper-case word (`TWO_PLAYERS`). */
    id: string;
    name: string;
    /** One line: what it does, as the player picked it. */
    about?: string;
    /** Why its new code cannot move (its tables hold addresses into itself): its place is checked, not free. */
    fixed?: string;
    /** Its parts a reader may turn off, each a define the code's `if !ID` blocks and the pieces' `condition` read; all 1 as built. */
    switches?: readonly { id: string; about: string }[];
    /** What it always does while it is in, no switch for it (the core it cannot work without): the header names each. */
    always?: readonly string[];
    /** What it leaves open or has not been checked: the header's Limits. */
    limits?: readonly string[];
    /** What its switches need of each other, as Asar asserts: checked first, right under the settings. */
    needs?: readonly string[];
}
/** Room for new code: a setting of the patch, and each feature's place is an offset in one. */
export interface PatchSpace {
    name: string; at: number; end: number; about: string;
    /** Its bounds by the names an include gives them (`EMPTY_81`), so the setting reads `!FREE_SPACE = EMPTY_81`. */
    atName?: string; endName?: string;
}
/** A header the patch includes (`include/<file>`): the game's shared constants. */
export interface AsarInclude { file: string; text: string }
export interface AsarPatchInput {
    /** The first line of the file. */
    title: string;
    /** Lines under it: what the patch makes, for whom. */
    about?: readonly string[];
    /** The ROM the patch applies to, and how to call it in the header ("Secret of Evermore (US)"). */
    base: Uint8Array;
    baseName: string;
    rom: Uint8Array;
    pieces?: readonly PatchPiece[];
    features?: readonly PatchFeature[];
    spaces?: readonly PatchSpace[];
    includes?: readonly AsarInclude[];
    /** A name for a bus address in the game ("per_frame_field_tick+$125"), if one is known. */
    nameAt?: (bus: number) => string | undefined;
    /** The value of a game name (routine, table, RAM) by our records: the patch defines it in names.asm. */
    gameName?: (name: string) => number | undefined;
    /** A name for a RAM word (`lda.w $0EC6` in a comment), if one is known. */
    ramNameAt?: (addr: number) => string | undefined;
    /** A name for a 16-bit immediate of the game's code (`cpy.w #$4E89` is `#BOY`), where it can only be that. */
    valueAt?: (v: number) => string | undefined;
    /** The game's empty byte by its include name (`EMPTY_FILL`): a grown ROM's new part filled with it says so. */
    emptyByte?: { name: string; value: number };
}
export interface AsarFile { path: string; text: string }

const busOfFile = (f: number): number => 0xc00000 | f;
const RULE = '; ' + '-'.repeat(100), BIG = '; ' + '='.repeat(100);
const HEADER_SUM = 0xffdc;

/** The patch: `<stem>.asm` first, then its includes. Throws only on input that cannot be one (a piece outside the ROM). */
export function asarPatch(x: AsarPatchInput, stem = 'patch'): AsarFile[] {
    const { base, rom } = x, all = x.pieces ?? [], spaces = x.spaces ?? [];
    const alive = (p: PatchPiece) => p.bytes.length > 0 && p.bytes.every((b, i) => rom[hiromFileOffset(p.at) + i] === b);
    // A hook another feature later wrote over stays: it is the game's code path while that feature is off.
    const overtaken = new Map<PatchPiece, PatchPiece>();
    const pieces = all.filter((p, i) => {
        if (alive(p)) return true;
        const q = p.kind === 'hook' && p.feature ? all.slice(i + 1).find((o) => o.kind === 'hook' && o.feature && o.feature !== p.feature && o.at === p.at && o.bytes.length === p.bytes.length && alive(o)) : undefined;
        if (q) overtaken.set(p, q);
        return !!q;
    });
    const nameAt = (a: number) => x.nameAt?.(a) ?? (hiromFileOffset(a) >= 0xffb0 && hiromFileOffset(a) < 0x10000 ? 'the cartridge header' : undefined);
    const includes = x.includes ?? [], defined = new Map<string, number>();
    // What the includes define (constants, struct fields), each knowing the ones before it.
    for (const inc of includes) for (const [n, v] of asarConstants(inc.text, defined)) defined.set(n, v);

    // Features in the order the build declared them; pieces of none go last, without a switch.
    const features: PatchFeature[] = [...(x.features ?? [])];
    for (const p of pieces) if (p.feature && !features.some((f) => f.id === p.feature)) features.push({ id: p.feature, name: p.feature });
    const groups = [...features.map((f) => ({ f: f as PatchFeature | null, list: pieces.filter((p) => p.feature === f.id) })), { f: null, list: pieces.filter((p) => !p.feature || !features.some((f) => f.id === p.feature)) }].filter((g) => g.list.length);
    const featureName = (id: string) => features.find((f) => f.id === id)?.name ?? id;

    // Each feature's place in each space it uses: `!<ID>_AT`, the lowest address of its pieces there.
    const places: { feature: string; space: PatchSpace; define: string; at: number; end: number }[] = [];
    for (const g of groups) {
        if (!g.f) continue;
        for (const s of spaces) {
            const inside = g.list.filter((p) => p.kind !== 'hook' && p.at >= s.at && p.at < s.end);
            if (!inside.length) continue;
            const define = `${g.f.id}_AT${places.some((pl) => pl.feature === g.f!.id) ? '_' + s.name : ''}`;
            places.push({ feature: g.f.id, space: s, define, at: Math.min(...inside.map((p) => p.at)), end: Math.max(...inside.map((p) => p.at + p.bytes.length)) });
        }
    }
    const placeOf = (a: number) => places.find((pl) => a >= pl.at && a < pl.end);
    /** The next feature's place in the same space; a place ends where it starts, else at the space's end. */
    const placeAfter = (pl: (typeof places)[number]) => places.filter((o) => o.space === pl.space && o.at > pl.at).sort((a, b) => a.at - b.at)[0];
    const endOf = (pl: (typeof places)[number]) => pl.define.replace(/_AT(?=_|$)/, '_END');
    /** An address in a feature's new code, by its place setting: it moves with the feature. */
    const relative = (a: number): string | null => { const pl = placeOf(a); return pl ? `!${pl.define}${a > pl.at ? '+$' + hex(a - pl.at, 4) : ''}` : null; };

    // The names the patch takes from the game, for names.asm; and where each source label lands, for hooks.
    const tableAt = new Map<number, string>(), tableNames = new Set<string>();
    for (const p of pieces) if (p.kind === 'data' && p.label) { tableAt.set(p.at, p.label); tableNames.add(p.label); }
    const used = new Map<string, number>();
    const useName = (n: string, v: number): boolean => {
        if (!isLabel(n) || tableNames.has(n) || (defined.has(n) && defined.get(n) !== v) || (used.has(n) && used.get(n) !== v)) return false;
        if (!defined.has(n)) used.set(n, v);
        return true;
    };
    /** A game address as `name+$off`, defined in names.asm; null when it has no usable name. */
    const named = (a: number): string | null => {
        const n = nameAt(a), m = n && /^(\w+)(?:\+\$([0-9A-F]+))?$/.exec(n);
        if (!m) return null;
        const off = m[2] ? parseInt(m[2], 16) : 0;
        return useName(m[1], a - off) ? n! : null;
    };
    const target = new Map<number, { name: string; about: string[]; feature?: string }>();
    for (const p of pieces) if (p.source) for (const [l, a] of Object.entries(p.source.labels)) if (!target.has(a)) target.set(a, { name: `${spaceOf(p.source.file)}_${l}`, about: commentAbove(p.source.text, l), feature: p.feature });

    // Settings: the switches, the spaces and places, and the words the player's choices set.
    const settings: { group: string; lines: string[] }[] = [];
    const setting = (group: string, line: string) => { const g = settings.find((s) => s.group === group) ?? settings[settings.push({ group, lines: [] }) - 1]; g.lines.push(line); };
    const pad = (s: string, n = 32) => s.padEnd(n - 1) + ' ';
    for (const g of groups) if (g.f) setting('What goes in: 1 puts a feature in, 0 leaves the game\'s own code and data there', `${pad(`!${g.f.id} = 1`)}; ${g.f.name}`);
    // Each switch says how many of the game's places it changes: the hooks that stand under its `if` alone.
    const hooksOf = (g: (typeof groups)[number], id: string) => g.list.filter((p) => p.kind === 'hook' && p.condition === `!${id}`).length;
    for (const g of groups) for (const sw of g.f?.switches ?? []) {
        const n = hooksOf(g, sw.id);
        setting(`${g.f!.name}: its parts (1 in, 0 out; what is left still plays)`, `${pad(`!${sw.id} = 1`)}; ${n ? `${n} hook${n > 1 ? 's' : ''}: ` : ''}${sw.about}`);
    }
    const usedSpaces = spaces.filter((s) => places.some((pl) => pl.space === s));
    for (const s of usedSpaces) {
        setting('Where new code goes: the free space, and each feature\'s place in it', `${pad(`!${s.name} = ${s.atName ?? bus(s.at)}`)}; ${s.about}`);
        setting('Where new code goes: the free space, and each feature\'s place in it', `${pad(`!${s.name}_END = ${s.endName ?? bus(s.end)}`)}; new code must not pass it`);
    }
    for (const pl of places) {
        const fixed = features.find((f) => f.id === pl.feature)?.fixed;
        setting('Where new code goes: the free space, and each feature\'s place in it', `${pad(`!${pl.define} = !${pl.space.name}${pl.at > pl.space.at ? '+$' + hex(pl.at - pl.space.at, 4) : ''}`)}; ${featureName(pl.feature)}${fixed ? ` (fixed: ${fixed})` : ''}`);        setting('Where new code goes: the free space, and each feature\'s place in it', `${pad(`!${endOf(pl)} = !${placeAfter(pl)?.define ?? `${pl.space.name}_END`}`)}; ${featureName(pl.feature)} must not pass it`);
    }
    const settingName = new Set<string>(), emittedChoiceConsts = new Set<string>();
    const choice = (feature: string | undefined, name: string, value: string, why: string): string => {
        const n = settingName.has(name) && feature ? `${feature}_${name}` : name;
        settingName.add(n);
        setting(`${feature ? featureName(feature) : 'Other'}: the choices`, `${pad(`!${n} = ${value}`)}; ${why.split('\n')[0]}`);
        return n;
    };

    const body: string[] = [];
    const out = (...l: string[]) => body.push(...l);
    const head = (p: PatchPiece, why = p.why) => { out(`; ${p.title}`); for (const l of (why ?? '').split('\n').filter(Boolean)) out(`; ${l}`); };
    const covered = new Uint8Array(rom.length);
    const mark = (p: PatchPiece) => covered.fill(1, hiromFileOffset(p.at), hiromFileOffset(p.at) + p.bytes.length);

    // A larger ROM: the new part, filled as the builder filled it; only when a feature that uses it is in.
    let filler: number | null = null;
    if (rom.length > base.length) {
        const counts = new Map<number, number>();
        for (const b of rom.subarray(base.length)) counts.set(b, (counts.get(b) ?? 0) + 1);
        filler = [...counts].sort((a, b) => b[1] - a[1])[0][0];
        const first = busOfFile(base.length), last = busOfFile(rom.length - 1);
        const users = groups.filter((g) => g.list.some((p) => p.at >= first));
        const when = users.length && users.every((g) => g.f) ? users.map((g) => '!' + g.f!.id).join(' || ') : null;
        out(BIG, `; The ROM grows from ${base.length / 0x100000} MB to ${rom.length / 0x100000} MB${users.length ? ` (for ${users.map((g) => g.f?.name ?? 'other changes').join(', ')})` : ''}; the new part is filled with ${x.emptyByte?.value === filler ? `${x.emptyByte.name} ($${hex(filler, 2)}), the game's empty byte` : `$${hex(filler, 2)}`}.`, BIG);
        // By the space the new part is, and the game's empty byte, where they have names.
        const space = usedSpaces.find((s) => s.at === first && s.end === last);
        // With the space by name, by where the features that are in sit: one moved into it grows the ROM too.
        const byPlace = space && places.length && places.every((pl) => features.some((f) => f.id === pl.feature));
        if (byPlace) {
            out(`!GROW = 0                       ; 1 when a feature that is in sits in !${space.name}`);
            for (const pl of places) out(`if !${pl.feature} && !${pl.define} >= !${space.name}`, '    !GROW = 1', 'endif');
            out('if !GROW');
        } else if (when) out(`if ${when}`);
        const bank = (v: number, name: string | undefined) => (name ? `${name}>>16` : `$${hex(v >> 16, 2)}`);
        const fillText = x.emptyByte?.value === filler ? x.emptyByte.name : `$${hex(filler, 2)}`;
        if (!(base.length & 0xffff) && !(rom.length & 0xffff)) out(`    %hirom_grow(${bank(first, space && `!${space.name}`)}, ${bank(last, space && `!${space.name}_END`)}, ${fillText})`);
        else out(`    fillbyte $${hex(filler, 2)}`, `    org ${bus(first)}`, `    fill $${hex(rom.length - base.length, 6)}`);
        if (byPlace || when) out('endif');
        out('');
    } else if (places.length) {
        // The ROM keeps its size: a place moved past its end would leave an odd-sized file.
        const endAddr = busOfFile(base.length);
        const end = spaces.find((s) => s.at === endAddr)?.atName ?? bus(endAddr);
        for (const pl of places) out(`assert !${pl.define} < ${end}, "!${pl.define}: this patch does not grow the ROM; keep it below ${end}"`);
        out('');
    }
    const was = (f: number): number => (f < base.length ? base[f] : filler ?? 0);

    // A hook's own words for the game's code, if they assemble to exactly what was there.
    const wasText = (p: PatchPiece, old: readonly number[]): string | undefined => {
        if (!p.was) return undefined;
        try {
            const b = assembleTold('was', p.was.split(' : ').join('\n'), p.at, (n) => defined.get(n) ?? x.gameName?.(n)).bytes;
            return b.length === old.length && b.every((v, i) => v === old[i]) ? p.was : undefined;
        } catch { return undefined; }
    };
    let lastHook = '';
    const hookLines = (p: PatchPiece) => {
        const f = hiromFileOffset(p.at), old = Array.from({ length: p.bytes.length }, (_, i) => was(f + i));
        const jump = (p.bytes[0] === 0x22 || p.bytes[0] === 0x5c) && p.bytes.length >= 4 ? p.bytes[1] | p.bytes[2] << 8 | p.bytes[3] << 16 : null;
        const to = jump === null ? undefined : target.get(jump);
        // Without a reason of its own, a hook says what its target's source says about it; once for hooks in a row with the same.
        const why = p.why || !to?.about.length ? p.why : to.about.join('\n'), told = !!(p.when || p.before || p.after), said = told ? `${why}\n${p.when}\n${p.before}\n${p.after}` : `${p.title}\n${why}`;
        if (said === lastHook) out(`; ${p.title} (as above)`);
        else if (told) {
            out(`; ${p.title}`);
            for (const [lead, text] of [['Why here: ', why], ['When: ', p.when], ['The game: ', p.before], ['Now: ', p.after]])
                if (text) out(...commentWrap(text, `  ${lead}`));
        } else head(p, why);
        lastHook = said;
        const where = nameAt(p.at);
        out(`;   ${where ? `in ${where}, ` : ''}was: ${wasText(p, old) ?? readable(old, p.at, p.mx, nameAt, x.ramNameAt, x.valueAt)}`);
        const later = overtaken.get(p);
        if (later) out(`;   ${featureName(later.feature!)} writes its own hook here later, which wins while !${later.feature} is 1.`);
        const site = named(p.at);
        out(`org ${site ?? bus(p.at)}${site ? `    ; ${busColon(p.at)}` : ''}`);
        let rest = p.bytes;
        if (jump !== null) {
            out(`    ${p.bytes[0] === 0x22 ? 'jsl' : 'jml'} ${to?.name ?? named(jump) ?? bus(jump)}`);
            rest = p.bytes.slice(4);
        }
        const at = p.at + p.bytes.length - rest.length;
        let lines = p.lines ? [...p.lines] : rest.length ? asInstructions(rest, at, p.mx, named) ?? dbRows(rest).map((r, i) => i ? r : `${r}    ; ${readable(rest, at, p.mx, nameAt, x.ramNameAt, x.valueAt)}`) : [];
        // After a jml the rest only fills what is left of the game's code (asInstructions says so after its own jumps).
        if (jump !== null && p.bytes[0] === 0x5c) lines = lines.map((l) => (/^\s*nop\b(?!.*;)/.test(l) ? `${l}    ; not reached: fills the rest of the replaced code` : l));
        if (lines.length) out(...lines);
        out('');
        if (!later) mark(p);
    };

    /** A source's names from outside: the builder's layout, other features' code (by their places), game names to names.asm. */
    const outsideNames = (p: PatchPiece, s: PieceSource, asDefine: Set<string>): string[] => {
        const lines: string[] = [];
        for (const [n, v] of Object.entries(s.symbols).sort((a, b) => a[1] - b[1])) {
            if (n.startsWith('!') || tableAt.get(v) === n || defined.get(n) === v || emittedChoiceConsts.has(`${n} = ${v}`)) continue;
            if (x.gameName?.(n) === v && useName(n, v)) continue;
            const rel = relative(v), owner = placeOf(v)?.feature, label = target.get(v)?.name;
            if (rel && owner && owner !== p.feature) {
                const alt = s.otherwise?.[n];
                if (alt === undefined) { lines.push(`assert !${owner}, "${p.title} needs ${featureName(owner)}"`, `${n} = ${rel}${label ? `    ; ${label}` : ''}`); continue; }
                // By the other feature's label: a define, since Asar sets no name from a code label.
                if (label) { asDefine.add(n); lines.push(`if !${owner}`, `    !${n} = ${label}    ; in ${featureName(owner)}`, 'else', `    !${n} = ${named(alt) ?? bus(alt)}`, 'endif'); continue; }
                lines.push(`if !${owner}`, `    ${n} = ${rel}`, 'else', `    ${n} = ${named(alt) ?? bus(alt)}`, 'endif');
            } else if (rel) lines.push(`${n} = ${rel}`);
            else if (s.about?.[n]) lines.push(`${`${n} = ${v}`.padEnd(23)} ; ${s.about[n]}`);
            else {
                // A game routine by its name (names.asm holds values only, which Asar lets a name take).
                const game = v >= 0x800000 ? named(v) : null;
                if (game === n) continue;
                lines.push(`${n} = ${game && !game.includes('+') ? game : `$${hex(v, v > 0xffff ? 6 : v > 0xff ? 4 : 2)}`}`);
            }
        }
        return lines;
    };

    /** A code piece; false when it leaves the assembly pc elsewhere than its end (builder-set words). */
    const codeLines = (p: PatchPiece): boolean => {
        const s = p.source!;
        const ns = spaceOf(s.file), labels = Object.entries(s.labels).sort((a, b) => a[1] - b[1]);
        out(`namespace ${ns}`);
        const asDefine = new Set<string>(), names = outsideNames(p, s, asDefine);
        if (names.length) out('; The builder\'s layout, and what the code takes from other features:', ...names, '');
        // The player's choices: a setting each, in the line under its label (`holds_flags:` / `dw 0` becomes
        // `dw !HOLDS_FLAGS`); written over the label after the code when the source has no such line.
        const asm = s.assembled ?? p.bytes, set = new Uint8Array(p.bytes.length), over: string[] = [];
        let text = s.text.replace(/\s+$/, ''), moved = false;
        for (const n of asDefine) text = text.split('\n').map((l) => {
            const c = l.indexOf(';'), code = c < 0 ? l : l.slice(0, c);
            return code.replace(new RegExp(`(?<![\\w.!])${n}(?!\\w)`, 'g'), `!${n}`) + (c < 0 ? '' : l.slice(c));
        }).join('\n');
        for (const [d, told] of Object.entries(s.defines ?? {})) {
            if (!new RegExp(`!${d}(?!\\w)`).test(text)) continue;
            const n = choice(p.feature, d, told.value, told.why);
            if (n !== d) text = text.replace(new RegExp(`!${d}(?!\\w)`, 'g'), `!${n}`);
        }
        for (const [l, told] of Object.entries(s.settings ?? {})) {
            const at = s.labels[l], k = labels.findIndex(([n]) => n === l);
            if (at === undefined) continue;
            const o = at - p.at, size = Math.min(2, (labels[k + 1]?.[1] ?? p.at + p.bytes.length) - at);
            const v = size === 2 ? word(p.bytes, o) : p.bytes[o], d = size === 2 ? 'dw' : 'db';
            const why = typeof told === 'string' ? told : told.why;
            const n = choice(p.feature, l.toUpperCase(), typeof told === 'string' ? valueText(v, size) : told.value, why);
            const line = new RegExp(`^(${l}:[ \\t]*\\r?\\n[ \\t]*)${d}([ \\t]+)([^;\\s]+)([ \\t]*)(;.*)?$`, 'm');
            const m = line.exec(text);
            if (m) text = text.replace(line, (_all, a: string, gap: string, value: string, pad: string, note?: string) =>
                `${a}${d}${gap}!${n}${note ? ' '.repeat(Math.max(1, value.length + pad.length - n.length - 1)) + note : ''}`);
            else { over.push(`org ${l}`, `    ${d} !${n}`); moved = true; }
            set.fill(1, o, o + size);
        }
        out(text, '');
        out(...over);
        // Other bytes the builder set after assembling: by the label they sit under.
        for (let i = 0; i < p.bytes.length; i++) {
            if (asm[i] === p.bytes[i] || set[i]) continue;
            let j = i;
            while (j < p.bytes.length && asm[j] !== p.bytes[j] && !set[j]) j++;
            const a = p.at + i, under = labels.filter(([, v]) => v <= a).pop();
            out(`org ${under ? under[0] + (a > under[1] ? `+${a - under[1]}` : '') : bus(a)}    ; set by the builder`, ...dbRows(p.bytes.slice(i, j)));
            moved = true;
            i = j;
        }
        out('namespace off');
        return !moved;
    };

    const dataLines = (p: PatchPiece) => {
        if (p.label) out(`${p.label}:`);
        if (p.label && p.width === 2 && p.bytes.length === 2 && p.feature) out(`    dw !${choice(p.feature, p.label, p.value ?? valueText(word(p.bytes, 0), 2), p.why ?? p.title)}`);
        else if (p.lines) {
            if (p.choiceConstants?.length) {
                const group = `${p.feature ? featureName(p.feature) : 'Other'}: the choices`;
                for (const line of p.choiceConstants) if (!emittedChoiceConsts.has(line)) { emittedChoiceConsts.add(line); setting(group, line); }
            }
            out(...(p.choices ?? []).reduce((lines, c) => {
                const n = choice(p.feature, c.name, c.value, c.why);
                return lines.map((l) => l.replace(new RegExp(`!${c.name}(?!\\w)`, 'g'), `!${n}`));
            }, [...p.lines]));
        }
        else if (p.format === 'colors') out(...colorRows(p.bytes));
        else if (p.width === 2 && !(p.bytes.length & 1)) out(...dwRows(p.bytes));
        else out(...[textRow(p.bytes) ?? dbRows(p.bytes)].flat());
    };

    for (const g of groups) {
        const f = g.f, hooks = g.list.filter((p) => p.kind === 'hook'), rest = g.list.filter((p) => p.kind !== 'hook').sort((a, b) => a.at - b.at);
        out(BIG, `; ${f ? `${f.name}    (!${f.id})` : 'Other changes'}`, BIG);   // what it does stands in the header
        if (f) out(`if !${f.id}`, '');
        for (const pl of places.filter((q) => q.feature === f?.id)) if (f?.fixed) out(`assert !${pl.define} == ${bus(pl.at)}, "${f.name} stays at ${bus(pl.at)}: ${f.fixed}"`, '');
        if (f?.needs?.length) out('; What the switches need of each other', ...f.needs, '');
        lastHook = '';
        if (hooks.length) out(RULE, `; Hooks: where the game's own code changes (${hooks.length})`, RULE, '');
        // Hooks that serve one goal stand together, under what they do together.
        for (const title of [...new Set(hooks.map((h) => h.group?.title))]) {
            const group = hooks.filter((h) => h.group?.title === title), about = group[0].group;
            // Hooks in a row with one switch stand in one `if`; the group's heading names a switch that takes the whole group.
            const cond = group[0].condition && group.every((h) => h.condition === group[0].condition) ? group[0].condition : undefined;
            if (about) out(`; ---- ${about.title}${cond ? `    (${cond})` : ''} `.padEnd(RULE.length, '-'), ...commentWrap(about.why), ...(cond ? [] : ['']));
            lastHook = '';
            group.forEach((h, i) => {
                const own = h.condition, opens = own && group[i - 1]?.condition !== own, closes = own && group[i + 1]?.condition !== own;
                if (opens) out(`if ${own}`);
                hookLines(h);
                if (closes) { body.pop(); out(`endif    ; ${own}`, ''); }   // right under its last hook
            });
        }
        // Bytes written over the game's own, not into free space.
        const over = rest.every((p) => p.kind === 'data' && !placeOf(p.at) && hiromFileOffset(p.at) < base.length);
        if (rest.length) out(RULE, over ? `; Changes to the game's own tables (${rest.length})` : `; New code and data (${rest.length})`, RULE, '');
        let pc: number | null = null;
        rest.forEach((p, i) => {
            if (p.prelude) out(...p.prelude, '');
            head(p);
            // The place is set whether or not the piece is in, so what follows lands right after what is.
            if (p.org) out(`${p.org}    ; ${busColon(p.at)}`);
            else if (p.at !== pc) out(`org ${relative(p.at) ?? named(p.at) ?? bus(p.at)}${relative(p.at) ? `    ; ${busColon(p.at)} with the settings as exported` : named(p.at) ? `    ; ${busColon(p.at)}` : ''}`);
            if (p.condition) out(`if ${p.condition}`);
            const ends = p.kind === 'code' && p.source ? codeLines(p) : (dataLines(p), true);
            if (p.condition) out('endif');
            pc = ends ? p.at + p.bytes.length : null;
            mark(p);
            // The end of a run in a space: it must not run past it.
            const pl = placeOf(p.at), next = rest[i + 1];
            if (pl && (!next || next.at !== p.at + p.bytes.length || placeOf(next.at) !== pl)) {
                if (pc === null) out(`org !${pl.define}+$${hex(p.at + p.bytes.length - pl.at, 4)}`);
                out(`warnpc !${endOf(pl)}`);    // its own end, a setting
                pc = p.at + p.bytes.length;
            }
            out('');
        });
        if (f) out(`endif    ; ${f.name}`, '');
    }

    // The header checksum: Asar writes it, when the builder's is the standard one.
    const summed = Uint8Array.from(rom);
    fixHiromChecksum(summed);
    const standard = [0, 1, 2, 3].every((i) => summed[HEADER_SUM + i] === rom[HEADER_SUM + i]);
    if (standard) covered.fill(1, HEADER_SUM, HEADER_SUM + 4);

    // Whatever no piece told: every changed run, under the name of its place.
    const runs: [number, number][] = [];
    for (let f = 0; f < rom.length; f++) {
        if (covered[f] || rom[f] === was(f)) continue;
        let e = f + 1;
        while (e < rom.length && !covered[e] && (rom[e] !== was(e) || (e + 1 < rom.length && rom[e + 1] !== was(e + 1) && !covered[e + 1]))) e++;
        runs.push([f, e]);
        f = e;
    }
    if (runs.length) {
        out(BIG, `; Other changed bytes (${runs.length} places the builder did not describe)`, BIG, '');
        for (const [f, e] of runs) {
            const a = busOfFile(f), name = nameAt(a);
            out(`; ${name ?? 'unnamed'}: ${e - f} byte${e - f > 1 ? 's' : ''}`, `org ${bus(a)}`, ...dbRows(Array.from(rom.subarray(f, e))), '');
        }
    }

    // The top: what it is, what it does, how to apply it; then the settings and the includes.
    const top: string[] = [`; ${x.title}`, ';'];
    for (const l of x.about ?? []) top.push(`; ${l}`);
    if (x.about?.length) top.push(';');
    const switched = groups.filter((g) => g.f);
    if (switched.length) {
        top.push('; What it does (each is a switch under Settings):');
        for (const g of switched) {
            top.push(...commentWrap(`${g.f!.name}${g.f!.about ? `: ${g.f!.about}` : ''} (!${g.f!.id})`, '   - ').map((l) => l.replace(/^; /, ';')));
            for (const a of g.f!.always ?? []) top.push(...commentWrap(a, '      · ').map((l) => l.replace(/^; /, ';')));
            if (g.f!.switches?.length) top.push(`;     Its ${g.f!.switches.length} parts are switches too: see Settings.`);
            if (g.f!.limits?.length) top.push(';     Limits:', ...g.f!.limits.flatMap((a) => commentWrap(a, '      · ').map((l) => l.replace(/^; /, ';'))));
        }
        top.push(';');
    }
    // An include goes in only when the patch, or another include that goes in, uses one of its names or macros.
    const bodyText = body.join('\n'), namesOf = (t: string) => [...t.matchAll(/^\s*(?:struct\s+(\w+)|macro\s+(\w+)|(\w+)\s*=)/gm)].map((m) => m[2] ? `%${m[2]}(` : (m[1] ?? m[3]));
    const usesAny = (text: string, names: string[]) => names.some((n) => (n.startsWith('%') ? text.includes(n) : new RegExp(`(?<![\\w!])${n}\\b`).test(text)));
    let kept = [...includes];
    for (let changed = true; changed;) {
        changed = false;
        for (const inc of kept) {
            const others = [bodyText, ...kept.filter((k) => k !== inc).map((k) => k.text)].join('\n');
            if (!usesAny(others, namesOf(inc.text))) { kept = kept.filter((k) => k !== inc); changed = true; break; }
        }
    }
    const patchText = [...settings.flatMap((g) => g.lines), bodyText].join('\n');
    // What one include drops may be all that another needed, so the includes are trimmed against each other until stable.
    for (let again = true; again;) {
        const next = kept.map((inc) => ({ ...inc, text: trimUnused(inc, patchText, kept) }));
        again = next.some((n, i) => n.text !== kept[i].text);
        kept = next;
    }
    kept = kept.map((inc, _, all) => ({ ...inc, text: withoutEmptySections(dropAsserts(inc.text, all).split('\n')) }));
    const files = kept.map((i) => i.file), grows = rom.length > base.length && !(base.length & 0xffff) && !(rom.length & 0xffff);
    top.push(`; Applies to an unchanged ${x.baseName} ROM, with Asar 1.9 and the include folder beside this file:`,
        `;     asar --no-title-check ${standard ? '' : '--fix-checksum=off '}${stem}.asm rom.sfc    (the clean ROM's title fails Asar's title check)`,
        `; With the settings as exported it gives the same ROM as the build it was exported from, byte for byte. ${standard ? 'Asar writes the header checksum.' : 'The builder wrote the header checksum (last section).'}`,
        `; Hooks change the game's own code; everything they reach is new code or data in space the game leaves empty.`, '');
    if (settings.length) {
        top.push(BIG, '; Settings', BIG);
        for (const s of settings) top.push(`; -- ${s.group}`, ...s.lines, '');
    }
    top.push('hirom');
    const colors = pieces.some((p) => p.format === 'colors');
    if (grows) top.push('incsrc "include/hirom.asm"        ; growing the ROM');
    if (colors) top.push('incsrc "include/colors.asm"       ; rgb(red, green, blue)');
    for (const file of files) top.push(`incsrc "include/${file}"`);
    if (used.size) top.push('incsrc "include/names.asm"        ; the game\'s routines and RAM this patch uses');
    top.push('');

    const noRuns = (t: string) => t.replace(/\n{3,}/g, '\n\n');
    const result: AsarFile[] = [{ path: `${stem}.asm`, text: noRuns([...top, ...body].join('\n') + '\n') }];
    for (const [file, wanted] of [['hirom.asm', grows], ['colors.asm', colors]] as const)
        if (wanted) result.push({ path: `include/${file}`, text: readFileSync(join(sourceDir(__dirname), 'asar', file), 'utf8') });
    for (const inc of kept) result.push({ path: `include/${inc.file}`, text: noRuns(inc.text) });
    if (used.size) result.push({ path: 'include/names.asm', text: namesFile(used, x.baseName) });
    return result;
}

/** names.asm: the game's names the patch uses, one line each, by address. */
function namesFile(used: Map<string, number>, baseName: string): string {
    const lines = [`; ${baseName}: the routines, tables and RAM the patch beside this file uses, by our own names`,
        '; (Everscript\'s knowledge entries). Generated with the patch: only what it needs. Values only.', ''];
    for (const [n, v] of [...used].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))) lines.push(`${n} = $${hex(v, v > 0xffff ? 6 : 4)}`);
    return lines.join('\n') + '\n';
}

/**
 * An include as the patch needs it: a single-line `NAME = value` nothing else in the export reads is dropped (repeating
 * until none is left), and then a `; ---- Section ----` heading with nothing under it. Macros, structs and code stay whole.
 */
function trimUnused(inc: AsarInclude, bodyText: string, all: readonly AsarInclude[]): string {
    // A macro's removal frees the names it used, so go round until nothing changes.
    let text = inc.text;
    for (let before = ''; before !== text;) { before = text; text = trimOnce({ ...inc, text }, bodyText, all); }
    return text;
}
/** An include without the asserts about names the trimming took out. */
function dropAsserts(text: string, kept: readonly AsarInclude[]): string {
    const names = new Map<string, number>();
    for (const k of kept) for (const [n, v] of asarConstants(k.text, names)) names.set(n, v);
    return text.split('\n').filter((l) => !/^assert\b/.test(l) || (l.replace(/"[^"]*"/g, '').match(/(?<![\w$!%.])[A-Za-z_][\w.]*/g) ?? []).every((n) => n === 'assert' || names.has(n))).join('\n');
}
/** A macro call that only gives a record its fields (`%character_stats(DogStats, DOG_STATS)`), when nothing names one. */
function withoutEmptyCalls(lines: readonly string[], elsewhere: string): string[] {
    const text = lines.map((l) => l.replace(/;.*$/, '')).filter((l) => !/^assert\b/.test(l)).join('\n');
    return lines.filter((l) => {
        const name = /^%\w+\(([A-Z]\w*[a-z]\w*),/.exec(l)?.[1];
        if (!name) return true;
        const re = new RegExp(`(?<![\\w!])${name}\\b`, 'g');
        return re.test(elsewhere) || (text.match(re)?.length ?? 0) > 1;
    });
}
/** `lines` without those `gone`, and without a comment that stood right above nothing but gone lines. */
function withoutComments(lines: readonly string[], gone: ReadonlySet<number>): string[] {
    const out = new Set(gone), comment = (l: string | undefined) => !!l && l.startsWith(';') && !/^; ----/.test(l);
    for (let i = 0; i < lines.length; i++) {
        if (!comment(lines[i]) || comment(lines[i - 1])) continue;
        let j = i;
        while (comment(lines[j])) j++;
        let k = j;
        while (k < lines.length && lines[k].trim() !== '' && !lines[k].startsWith(';')) k++;
        if (k > j && Array.from({ length: k - j }, (_, n) => j + n).every((n) => gone.has(n))) for (let n = i; n < j; n++) out.add(n);
    }
    return lines.filter((_, i) => !out.has(i));
}
/** The buttons of a pad word: a patch that names one gets all twelve, so a reader can pick another. */
const PAD_NAME = /^PAD_(?:[ABXYLR]|SELECT|START|UP|DOWN|LEFT|RIGHT)$/;
function trimOnce(inc: AsarInclude, bodyText: string, all: readonly AsarInclude[]): string {
    // A name in a comment is not a use, nor is one in an include's assert (dropAsserts takes that out with the name).
    const code = (t: string) => t.split('\n').map((l) => l.replace(/;.*$/, '')).join('\n');
    const noAsserts = (t: string) => t.replace(/^assert\b.*$/gm, '');
    const elsewhere = code([bodyText, ...all.filter((k) => k.file !== inc.file).map((k) => noAsserts(k.text))].join('\n'));
    const pads = [...elsewhere.matchAll(/(?<![\w!])PAD_\w+/g)].some((m) => PAD_NAME.test(m[0]));
    let lines = withoutEmptyCalls(inc.text.split('\n'), elsewhere);
    for (let changed = true; changed;) {
        changed = false;
        const text = noAsserts(code(lines.join('\n')));
        let dropping = false;
        const from = lines, gone = new Set<number>();
        lines.forEach((l, i) => { if (!stays(l)) gone.add(i); });
        lines = withoutComments(from, gone);
        function stays(l: string): boolean {
            if (dropping && /^\s{8,};/.test(l)) return false;   // the rest of a dropped line's comment
            dropping = false;
            const m = /^([A-Z_][A-Z0-9_]*)\s*=[^=]/.exec(l);
            if (!m) return true;
            const re = new RegExp(`(?<![\\w!])${m[1]}\\b`, 'g');
            const used = re.test(elsewhere) || (text.match(re)?.length ?? 0) > 1 || (pads && PAD_NAME.test(m[1]));
            if (!used) { changed = true; dropping = true; }
            return used;
        }
    }
    // A macro nothing calls goes with the comment lines right above it.
    for (let changed = true; changed;) {
        changed = false;
        const text = code(lines.join('\n'));
        for (let i = 0; i < lines.length; i++) {
            const m = /^macro\s+(\w+)\(/.exec(lines[i]);
            if (!m) continue;
            let end = i;
            while (end < lines.length && !/^endmacro/.test(lines[end])) end++;
            const body = code(lines.slice(i, end + 1).join('\n')), call = `%${m[1]}(`;
            if (elsewhere.includes(call) || text.replace(body, '').includes(call)) continue;
            let from = i;
            while (from > 0 && lines[from - 1].startsWith(';') && !/^; ----/.test(lines[from - 1])) from--;
            lines.splice(from, end + 1 - from);
            changed = true;
            break;
        }
    }
    // A struct nothing names goes the same way.
    for (let changed = true; changed;) {
        changed = false;
        const text = code(lines.join('\n'));
        for (let i = 0; i < lines.length; i++) {
            const m = /^struct\s+(\w+)/.exec(lines[i]);
            if (!m) continue;
            let end = i;
            while (end < lines.length && !/^endstruct/.test(lines[end])) end++;
            const re = new RegExp(`(?<![\\w!])${m[1]}\\b`);
            if (re.test(elsewhere) || re.test(text.replace(code(lines.slice(i, end + 1).join('\n')), ''))) continue;
            let from = i;
            while (from > 0 && lines[from - 1].startsWith(';') && !/^; ----/.test(lines[from - 1])) from--;
            lines.splice(from, end + 1 - from);
            changed = true;
            break;
        }
    }
    return withoutEmptySections(lines);
}
/** Without a `; ---- Section ----` heading that has nothing but comments under it. */
function withoutEmptySections(lines: readonly string[]): string {
    const heading = /^; ----.*-{3,}\s*$/;
    const out: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (heading.test(lines[i])) {
            let j = i + 1;
            while (j < lines.length && !heading.test(lines[j]) && (lines[j].trim() === '' || lines[j].startsWith(';'))) j++;
            if (j >= lines.length || heading.test(lines[j]) ? true : false) { i = j - 1; continue; }
        }
        out.push(lines[i]);
    }
    return out.join('\n');
}
