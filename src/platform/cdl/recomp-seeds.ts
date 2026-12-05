/**
 * platform/cdl/recomp-seeds.ts
 *
 * CDL -> snesrecomp analysis seeds (https://github.com/RetroPortingToolKit/snesrecomp):
 *   recomp/cfg/bankXX.cfg   one per bank code ran in (the runtime bank, e.g. $80, not $C0):
 *                           `func <name> <pc16> entry_mx:M,X [exit_mx:M,X]` per recorded entry,
 *                           exit width variants, indirect_dispatch for recorded jump tables /
 *                           pointer jumps / PEI;RTS, ram_routine for WRAM code (recomp-analysis.ts),
 *                           `data_region` for known regions (rooms, strings, lookup tables),
 *                           `symbol` names for the entries the last generation emitted (symbolLines)
 *   recomp.sh               scaffold once, copy the seeds, `generate`, build the static library
 * The seeds only add roots and widths the recorder saw; snesrecomp's own analysis
 * still walks everything reachable from them and the vectors (`auto_vectors`).
 */

import * as fs from 'fs';
import * as path from 'path';
import { hex } from './rom-map';
import type { RomMap } from './rom-map';
import type { CdlLibrary } from './library';
import type { buildIndex } from './xref-index';
import type { KnownRegion } from './known-regions';

type Index = ReturnType<typeof buildIndex>;
type Names = Map<number, { name: string; note?: string }>;
import { returnsByEntry, exitDirectives, dispatchDirectives, noReturnComments, ramRoutines, brkTraps, NO_EXCLUSIONS } from './recomp-analysis';
import type { RecompExclusions } from './recomp-analysis';
import { hiromFileOffset } from '../snes/hirom';

const CDL_ACC_8 = 0x20, CDL_IDX_8 = 0x10;
const EXT_SEEN_M16 = 0x08, EXT_SEEN_X16 = 0x10;
const FLOW_CALL = 1, FLOW_INTERRUPT = 0x10;

const RECOMP_SH = `#!/bin/sh
# Static recompilation with snesrecomp (https://github.com/RetroPortingToolKit/snesrecomp)
#   SNESRECOMP=/path/to/snesrecomp ./recomp.sh [rom]      (default: build/out.sfc, else rom.bin)
# Needs Python 3.9+, Rust/cargo (the first run builds snesrecomp's native analyzer;
# only a Windows CLI is released), and CMake + Ninja + a C compiler for the library.
# Output: recomp/project/ (generated/*.c + snesrecomp_game static library).
# Seeds: recomp/cfg/bank*.cfg from the CDL. The result is C for the game code, not a
# playable port: that still needs a host (frame driver) on top of snesrecomp's runner.
set -e
cd "$(dirname "$0")"
[ -d "$HOME/.cargo/bin" ] && PATH="$HOME/.cargo/bin:$PATH"   # rustup only adds it to new login shells
: "\${SNESRECOMP:?set SNESRECOMP to a snesrecomp checkout}"
PY="\${PYTHON:-python3}"
ROM="\${1:-build/out.sfc}"
[ -f "$ROM" ] || ROM=rom.bin
ROM="$(cd "$(dirname "$ROM")" && pwd)/$(basename "$ROM")"
OUT="$PWD/recomp/project"
if [ ! -f "$OUT/CMakeLists.txt" ]; then
  rm -rf "$OUT"
  echo "== scaffold (snesrecomp build)"
  "$PY" "$SNESRECOMP/snesrecomp_cli.py" build --rom "$ROM" --output "$OUT"
fi
rm -f "$OUT"/config/bank*.cfg
cp recomp/cfg/bank*.cfg "$OUT/config/"
echo "== generate with CDL seeds ($ROM)"
"$PY" "$SNESRECOMP/snesrecomp_cli.py" generate --rom "$ROM" --project-root "$OUT" \\
  --cfg-dir config --out-dir generated --cfg-roots --no-host-root-scan
if command -v cmake >/dev/null 2>&1 && command -v ninja >/dev/null 2>&1; then
  echo "== build static library"
  sh "$OUT/build.sh"
else
  echo "cmake/ninja not found: generated C is in $OUT/generated"
fi
`;

/** Runtime bus addresses each function entry was reached at (calls, interrupts). */
function entryAddresses(lib: CdlLibrary, map: RomMap, index: Index) {
    const at = new Map<number, Set<number>>();   // rom offset -> Set(bus)
    for (const [key, kind] of lib.edges) {
        if (!(kind & (FLOW_CALL | FLOW_INTERRUPT))) continue;
        const to = key % 0x1000000;
        const off = map.busToRom(to);
        if (off < 0 || index.labels.get(off) !== 'func') continue;
        (at.get(off) || at.set(off, new Set<number>()).get(off)!).add(to);
    }
    return at;
}

/** Known regions merged where one ends exactly where the next starts. */
function mergedRegions(regions: KnownRegion[]) {
    const out: { start: number; end: number; names: string[] }[] = [];
    for (const r of regions) {
        const last = out[out.length - 1];
        if (last && last.end === r.start && (last.start >> 16) === (r.start >> 16)) { last.end = r.end; last.names.push(r.name); }
        else out.push({ start: r.start, end: r.end, names: [r.name] });
    }
    return out;
}

/**
 * Names for the entries snesrecomp found itself (mirror-bank copies, entries into the middle of a routine), which
 * it would otherwise call `bank_8C_9A76`. `symbol` never promotes an entry, so the generated program stays the
 * same; only identifiers change. `nodes` are the entry PCs of the last generation (its program_manifest.json).
 * A known entry keeps its ROM-map name, an entry inside a named routine becomes `<routine>_<pc16>` (also a routine
 * no call reaches, like the reset handler), an entry in data the CDL saw read becomes `not_code_<label>_<pc16>`
 * (a jump table's hole decoded as code: the table form cannot skip one entry); a name already taken gets its
 * bank (`wait_for_nmi_00`), as snesrecomp falls back to the bank_ name on a repeat.
 * The runtime banks ($80-$BF) go first, so the copies the game runs get the bare names.
 */
function symbolLines(nodes: number[], map: RomMap, index: Index, names: Names, named: Set<number>, taken: Set<string>) {
    const out: { pc24: number; line: string }[] = [];
    const runtime = (pc: number) => ((pc >>> 16) & 0xC0) === 0x80 ? 0 : 1;
    const order = [...new Set(nodes)].filter(pc => !named.has(pc)).sort((a, b) => runtime(a) - runtime(b) || a - b);
    const namedOffs = [...names.keys()].sort((a, b) => a - b), labelOffs = [...index.labels.keys()].sort((a, b) => a - b);
    const before = (sorted: number[], off: number) => {
        let lo = 0, hi = sorted.length - 1, best = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= off) { best = sorted[mid]; lo = mid + 1; } else hi = mid - 1; }
        return best >= 0 && (best >>> 16) === (off >>> 16) ? best : -1;
    };
    const DATA = new Set(['data', 'ptrs', 'gfx', 'hdma']);
    for (const pc of order) {
        const off = map.busToRom(pc);
        if (off < 0) continue;
        const at = '_' + hex(pc & 0xFFFF, 4).toLowerCase();
        let base = names.get(off)?.name;
        if (!base) {
            const f = index.functionOf(off), parent = f >= 0 ? names.get(f)?.name : undefined;
            const n = before(namedOffs, off), label = before(labelOffs, off);
            if (parent) base = parent + at;
            else if (label >= 0 && label >= n && DATA.has(index.labels.get(label)!)) base = 'not_code_' + index.labelName(label)!.toLowerCase() + at;
            else if (n >= 0 && off - n < 0x400) base = names.get(n)!.name + at;
            else continue;
        }
        const name = [base, base + '_' + hex(pc >>> 16, 2).toLowerCase(), base + '_' + hex(pc, 6).toLowerCase()].find(n => !taken.has(n));
        if (!name) continue;
        taken.add(name);
        out.push({ pc24: pc, line: `symbol ${hex(pc, 6).toLowerCase()} ${name}` });
    }
    return out;
}

function writeRecompSeeds({ lib, rom, map, index, known, outDir, exclusions = NO_EXCLUSIONS, names, nodes }: {
    lib: CdlLibrary; rom: Uint8Array | null | undefined; map: RomMap; index: Index; known: { regions: KnownRegion[] }; outDir: string;
    exclusions?: RecompExclusions;
    /** Curated ROM names (tools/recomp/names.js) and the last generation's entry PCs, for `symbol` lines. */
    names?: Names; nodes?: number[];
}) {
    const cfgDir = path.join(outDir, 'recomp', 'cfg');
    fs.rmSync(cfgDir, { recursive: true, force: true });
    fs.mkdirSync(cfgDir, { recursive: true });

    const banks = new Map<number, string[]>();   // runtime bank -> lines
    const bankLines = (b: number): string[] => banks.get(b) || banks.set(b, []).get(b)!;
    let funcs = 0, mixed = 0, exits = 0;
    const namedPcs = new Set<number>(), takenNames = new Set<string>();
    const returns = returnsByEntry(lib);
    for (const [off, buses] of entryAddresses(lib, map, index)) {
        const c = lib.cdl[off], e = lib.ext[off];
        const m: number[] = []; if (e & EXT_SEEN_M16) m.push(0); if (c & CDL_ACC_8) m.push(1);
        const x: number[] = []; if (e & EXT_SEEN_X16) x.push(0); if (c & CDL_IDX_8) x.push(1);
        if (!m.length) m.push(1);
        if (!x.length) x.push(1);
        const note = m.length > 1 || x.length > 1 ? `    # entered with M${m.join('/')} X${x.join('/')}` : '';
        if (note) mixed++;
        for (const bus of buses) {
            const pc16 = hex(bus & 0xFFFF, 4).toLowerCase();
            if (exclusions.func.has(bus)) {
                bankLines(bus >>> 16).push(`# func at ${pc16}: excluded (${exclusions.func.get(bus)})`);
                continue;
            }
            const name = index.labelName(off) + (buses.size > 1 ? '_' + hex(bus >>> 16, 2) : '');
            const ex = exitDirectives(returns.get(bus), bus);
            if (ex.inline || ex.lines.length) exits++;
            bankLines(bus >>> 16).push(`func ${name} ${pc16} entry_mx:${m[0]},${x[0]}${ex.inline}${note}`, ...ex.lines);
            namedPcs.add(bus);
            takenNames.add(name);
            funcs++;
        }
    }

    // Interrupt handlers entered through a JML stub (the native vectors point into bank $00, which holds only
    // `JML <body>`): the body is reached by a jump, so no call or interrupt edge makes it a root. Seed it, with
    // the widths the CDL saw at its first instruction (it is entered with the interrupted code's M/X).
    if (rom) {
        for (const [vector, what] of [[0xFFEA, 'nmi'], [0xFFEE, 'irq']] as const) {
            const vo = map.busToRom(vector);
            if (vo < 0 || vo + 1 >= rom.length) continue;
            const stub = map.busToRom(rom[vo] | (rom[vo + 1] << 8));
            if (stub < 0 || stub + 3 >= rom.length || rom[stub] !== 0x5C) continue;
            const body = rom[stub + 1] | (rom[stub + 2] << 8) | (rom[stub + 3] << 16);
            const off = map.busToRom(body);
            if (off < 0 || !lib.cdl[off] || exclusions.func.has(body)) continue;
            const m = (lib.ext[off] & EXT_SEEN_M16) || !(lib.cdl[off] & CDL_ACC_8) ? 0 : 1;
            const x = (lib.ext[off] & EXT_SEEN_X16) || !(lib.cdl[off] & CDL_IDX_8) ? 0 : 1;
            namedPcs.add(body);
            takenNames.add(`${what}_handler_body`);
            bankLines(body >>> 16).push(`func ${what}_handler_body ${hex(body & 0xFFFF, 4).toLowerCase()} entry_mx:${m},${x}    # the ${what.toUpperCase()} vector's JML stub target`);
            funcs++;
        }
    }

    // Dropping the root is not enough: snesrecomp rediscovers an excluded routine as the target of a
    // compiled caller's JSL and compiles it anyway. force_lle keeps it interpreted for every caller.
    const forced = new Set([...exclusions.func.keys()].map(bus => (0x800000 | (hiromFileOffset(bus))) >>> 0));
    for (const pc24 of [...forced].sort((a, b) => a - b)) {
        bankLines(pc24 >>> 16).push(`force_lle ${hex(pc24, 6).toLowerCase()}    # ${exclusions.func.get(pc24)}`);
    }

    const dispatch = rom ? dispatchDirectives({ lib, rom, map, exclusions }) : { lines: new Map(), counts: { indexed: 0, pointer: 0, rtsstack: 0, comments: 0 } };
    for (const [bank, lines] of dispatch.lines) bankLines(bank).push(...lines);
    if (rom) for (const [bank, lines] of brkTraps({ lib, rom })) bankLines(bank).push(...lines);
    const labelOf = (bus: number) => { const o = map.busToRom(bus); return (o >= 0 && index.labelName(o)) || '$' + hex(bus, 6); };
    const noReturn = noReturnComments(returns, labelOf);
    for (const n of noReturn) bankLines(n.bank).push(n.line);
    const ram = ramRoutines(lib, returns);

    // Known data, in the canonical bank and, for the upper half, the $80 mirror code reads it through.
    const data = ['# Known data regions (export seeds: rooms, strings, tables)'];
    const merged = mergedRegions(known.regions);
    for (const r of merged) {
        const bus = map.canonical(r.start), len = r.end - r.start;
        const what = r.names.length > 2 ? `${r.names[0]} .. ${r.names[r.names.length - 1]} (${r.names.length})` : r.names.join(', ');
        const range = (b: number) => `data_region ${hex(b >>> 16, 2).toLowerCase()} ${hex(b & 0xFFFF, 4).toLowerCase()} ${hex((b & 0xFFFF) + len, 5).toLowerCase()}    # ${what}`;
        data.push(range(bus));
        if (map.type === 'HiROM' && (bus & 0xFFFF) >= 0x8000 && r.start < 0x400000) data.push(range(0x800000 | (hiromFileOffset(r.start))));
    }

    // Routines the recomp's glue replaces with C (its seed-exclusions.txt `hle` lines).
    for (const [pc24, h] of exclusions.hle) {
        bankLines(pc24 >>> 16).push(`hle_func ${hex(pc24 & 0xFFFF, 4).toLowerCase()} ${h.fn}    # ${h.reason}`);
        if (h.body !== undefined && namedPcs.has(h.body)) {
            // The body is another routine's entry (anim_vm_tick: a JSL, then it falls into $90:80D2): that `func`
            // root compiles it already, and the glue yields to the body by address. A second `func` at the same pc
            // renames the entry and leaves its other widths' variants undefined (regen: "not link-closed").
            bankLines(h.body >>> 16).push(`# ${h.fn}_body ${hex(h.body & 0xFFFF, 4).toLowerCase()}: the entry of a seeded func, compiled by that root`);
        } else if (h.body !== undefined) {
            const bo = map.busToRom(h.body);
            const bm = bo >= 0 && !(lib.ext[bo] & EXT_SEEN_M16) && (lib.cdl[bo] & CDL_ACC_8) ? 1 : 0;
            const bx = bo >= 0 && !(lib.ext[bo] & EXT_SEEN_X16) && (lib.cdl[bo] & CDL_IDX_8) ? 1 : 0;
            const ex = exitDirectives(returns.get(pc24), pc24);
            bankLines(h.body >>> 16).push(`func ${h.fn}_body ${hex(h.body & 0xFFFF, 4).toLowerCase()} entry_mx:${bm},${bx}${ex.inline}`, ...ex.lines);
        }
    }

    // Symbols go into a bank cfg that exists anyway (a cfg of its own would make a bank snesrecomp translates).
    const symbols = names && nodes ? symbolLines(nodes, map, index, names, namedPcs, takenNames) : [];
    if (symbols.length) {
        const byBank = new Map<number, string[]>();
        for (const s of symbols) {
            const own = 0x80 | ((s.pc24 >>> 16) & 0x3F);
            const b = banks.has(own) ? own : 0x80;
            (byBank.get(b) || byBank.set(b, []).get(b)!).push(s.line);
        }
        for (const [b, lines] of byBank) bankLines(b).push('# Names for the entries snesrecomp found (symbol: names only, no new roots)', ...lines);
    }

    const b0 = bankLines(0);
    b0.unshift('auto_vectors');
    b0.push(...data);
    if (ram.lines.length || ram.skipped.length) b0.push('# Code executed from WRAM (recorded bytes)', ...ram.lines, ...ram.skipped);
    for (const [bank, lines] of [...banks].sort((a, b) => a[0] - b[0])) {
        const head = [`# Generated by Everscript from the CDL library (${lib.hash || ''}); regenerated on every export`, `bank = ${hex(bank, 2).toLowerCase()}`];
        fs.writeFileSync(path.join(cfgDir, `bank${hex(bank, 2).toLowerCase()}.cfg`), head.concat(lines).join('\n') + '\n');
    }
    fs.writeFileSync(path.join(outDir, 'recomp.sh'), RECOMP_SH, { mode: 0o755 });
    return {
        banks: banks.size, funcs, mixed, exits, symbols: symbols.length, dispatch: dispatch.counts, ramRoutines: ram.lines.length,
        step: `snesrecomp seeds: recomp/cfg/ with ${banks.size} bank cfgs, ${funcs} func entries (${mixed} entered with several M/X widths, first one used; ${exits} with recorded exit widths), `
            + `indirect_dispatch: ${dispatch.counts.indexed} indexed tables, ${dispatch.counts.pointer} pointer jumps, ${dispatch.counts.rtsstack} PEI;RTS, ${dispatch.counts.comments} sites as comments; `
            + `${noReturn.length} noreturn candidates (comments), ${ram.lines.length} ram_routines (${ram.skipped.length} skipped), ${symbols.length} symbol names, ${merged.length} data regions (${known.regions.length} known regions merged). Run \`SNESRECOMP=/path/to/snesrecomp ./recomp.sh\`.`,
    };
}

export { writeRecompSeeds };
