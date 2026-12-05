// CLI tool for Secret of Evermore script-reason inference and door-transition auditing.
// Usage: node tools/script-classify/audit.mts [romPath] [options]
// Options:
//   --room <hex[,hex...]>  Inspect specific room IDs (e.g. --room 25,48,51,35,7b,7d,18)
//   --doors-only           Show only exits, entrances, collisions, and enter invariants
//   --reasons              Show full per-script reason, guard, memory, and opcode table
//   --blocks               Show segmented semantic blocks per script (room_init, exit_room, etc.)
//   --unknowns             Show only `other` scripts and exits with unknownPreOps
//   --markdown | -m        Emit GitHub-Flavored Markdown report
//   --json                 Emit structured JSON
//   --help | -h            Show usage

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScriptRom } from '../../src/games/evermore/script-vm';
import type {
    DecomposedExit, EnterInvariantAudit, EntranceCandidate, ExitGroup, ScriptProfile, ScriptReason, ScriptSection,
} from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const model = require('../../dist/games/evermore/script-model');

export interface CliOptions {
    romPath?: string;
    rooms: number[] | null;
    doorsOnly: boolean;
    reasons: boolean;
    blocks: boolean;
    unknowns: boolean;
    markdown: boolean;
    json: boolean;
    help: boolean;
}

export interface AuditReport {
    roomsScanned: number;
    roomsFailed: Array<{ mapId: number; error: string }>;
    reasonCounts: Record<string, number>;
    profiles: ScriptProfile[];
    sections: Array<{ mapId: number; kind: string; index: number; entry: number; blocks: ScriptSection[] }>;
    exits: DecomposedExit[];
    exitGroups: ExitGroup[];
    entrances: EntranceCandidate[];
    enterAudits: EnterInvariantAudit[];
}

export function parseArgs(argv: string[]): CliOptions {
    const opts: CliOptions = {
        rooms: null, doorsOnly: false, reasons: false, blocks: false, unknowns: false, markdown: false, json: false, help: false,
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') opts.help = true;
        else if (a === '--doors-only') opts.doorsOnly = true;
        else if (a === '--reasons') opts.reasons = true;
        else if (a === '--blocks') opts.blocks = true;
        else if (a === '--unknowns') opts.unknowns = true;
        else if (a === '--markdown' || a === '-m') opts.markdown = true;
        else if (a === '--json') opts.json = true;
        else if (a === '--room' && i + 1 < argv.length) {
            opts.rooms = argv[++i].split(',').filter(Boolean).map((x) => parseInt(x.replace(/^0x/i, ''), 16));
        } else if (a.startsWith('--room=')) {
            opts.rooms = a.slice(7).split(',').filter(Boolean).map((x) => parseInt(x.replace(/^0x/i, ''), 16));
        } else if (!a.startsWith('-') && !opts.romPath) {
            opts.romPath = a;
        }
    }
    return opts;
}

export function runAudit(rom: ScriptRom, roomIds: number[] | null = null, withBlocks = false): AuditReport {
    const totalRooms: number = vm.roomCount(rom);
    const ids = roomIds ?? Array.from({ length: totalRooms }, (_, i) => i);
    const globals = model.inspectTransitionGlobals(rom);
    const profiles: ScriptProfile[] = [];
    const sections: AuditReport['sections'] = [];
    const exits: DecomposedExit[] = [];
    const enterAudits: EnterInvariantAudit[] = [];
    const roomsFailed: AuditReport['roomsFailed'] = [];
    const reasonCounts: Record<string, number> = {};

    const bump = (r: ScriptReason) => { reasonCounts[r] = (reasonCounts[r] ?? 0) + 1; };
    const collectBlocks = (p: ScriptProfile, scriptExits: DecomposedExit[], ea?: EnterInvariantAudit) => {
        if (!withBlocks) return;
        const m = model.mergedScript(rom, p.meta.entry);
        const blocks = model.segmentMergedScript(rom, m, { kind: p.meta.kind, globals, exitPaths: scriptExits, enterAudit: ea });
        sections.push({ mapId: p.meta.mapId, kind: p.meta.kind, index: p.meta.index, entry: p.meta.entry, blocks });
    };

    for (const mapId of ids) {
        if (!Number.isInteger(mapId) || mapId < 0 || mapId >= totalRooms) {
            roomsFailed.push({ mapId, error: 'out of range' });
            continue;
        }
        let rs;
        try { rs = vm.roomScripts(rom, mapId); }
        catch (e) { roomsFailed.push({ mapId, error: e instanceof Error ? e.message : String(e) }); continue; }
        const mapName: string = model.mapName(mapId) || `room_0x${mapId.toString(16)}`;

        if (rs.enter !== null && rom.contains(rs.enter)) {
            const p: ScriptProfile = model.classifyRomScript(rom, { mapId, mapName, kind: 'enter', index: -1, entry: rs.enter });
            profiles.push(p);
            bump(p.reason);
            const ea: EnterInvariantAudit = model.auditEnterScript(p);
            enterAudits.push(ea);
            const scriptExits = p.transitions.length > 0 ? model.decomposeExitPaths(p.meta, model.paths(rom, rs.enter).paths, globals) : [];
            exits.push(...scriptExits);
            collectBlocks(p, scriptExits, ea);
        }

        let stepIdx = 0;
        let bIdx = 0;
        for (const t of rs.triggers) {
            const kind = t.kind === 'step' ? 'step-on' : 'b-trigger';
            const index = t.kind === 'step' ? stepIdx++ : bIdx++;
            if (!rom.contains(t.script)) continue;
            const meta = {
                mapId, mapName, kind: kind as 'step-on' | 'b-trigger', index, scriptId: t.id,
                rect: { x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2 }, entry: t.script,
            };
            const p: ScriptProfile = model.classifyRomScript(rom, meta);
            profiles.push(p);
            bump(p.reason);
            const scriptExits = p.transitions.length > 0 ? model.decomposeExitPaths(meta, model.paths(rom, t.script).paths, globals) : [];
            exits.push(...scriptExits);
            collectBlocks(p, scriptExits);
        }
    }

    return {
        roomsScanned: ids.length - roomsFailed.length,
        roomsFailed,
        reasonCounts,
        profiles,
        sections,
        exits,
        exitGroups: model.groupWideDoorways(exits),
        entrances: model.extractEntrances(exits),
        enterAudits,
    };
}

const hex2 = (n: number) => `0x${n.toString(16).padStart(2, '0')}`;
const hexSnes = (n: number) => `$${n.toString(16).toUpperCase()}`;

function formatBlockSummary(blocks: ScriptSection[]): string {
    const byParent = new Map<number, ScriptSection[]>();
    for (const b of blocks) {
        if (b.parentId === undefined) continue;
        const list = byParent.get(b.parentId) ?? [];
        list.push(b);
        byParent.set(b.parentId, list);
    }
    const kidCounts = (kids: ScriptSection[]): string => {
        const counts = new Map<string, number>();
        for (const k of kids) counts.set(k.kind, (counts.get(k.kind) ?? 0) + 1);
        return [...counts.entries()].map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(', ');
    };
    return blocks.filter((b) => b.depth === 0).map((b) => {
        const kids = byParent.get(b.id) ?? [];
        const nestedNote = kids.length ? ` (${kidCounts(kids)})` : '';
        if (b.kind === 'room_init') return `room_init[${b.instructionCount}ins, ${b.ownInstructionCount}own${nestedNote}]`;
        if (b.kind === 'exit_room' && b.exit) {
            const exitOnly = b.exit.logic.exitAddrs.length;
            const excl = b.exit.logic.excludedKinds?.length ? `, excl: ${b.exit.logic.excludedKinds.join(',')}` : '';
            const detail = b.exit.logic.excludedLines.length > 0 ? `, ${exitOnly} exit-only${excl}${nestedNote}` : '';
            return `exit_room[${b.instructionCount}ins${detail}:${b.title}]`;
        }
        return `${b.kind}[${b.instructionCount}ins${nestedNote}:${b.title}]`;
    }).join(' -> ');
}

function formatSummary(r: AuditReport, opts: CliOptions): string {
    const lines: string[] = [];
    const h = (s: string) => opts.markdown ? `## ${s}` : `=== ${s} ===`;
    const cleanGroups = r.exitGroups.filter((g) => g.splitClean).length;
    const collisions = r.entrances.filter((e) => e.coordCollision);

    lines.push(opts.markdown ? '# Script Classification & Door Transition Audit' : 'Script Classification & Door Transition Audit');
    lines.push(`Rooms scanned: ${r.roomsScanned} (failed: ${r.roomsFailed.length})`);
    lines.push(`Scripts classified: ${r.profiles.length} (` +
        `high: ${r.profiles.filter((p) => p.confidence === 'high').length}, ` +
        `med: ${r.profiles.filter((p) => p.confidence === 'medium').length}, ` +
        `low: ${r.profiles.filter((p) => p.confidence === 'low').length})`);
    lines.push(`Exits: ${r.exits.length} transition paths -> ${r.exitGroups.length} exit groups (${cleanGroups} clean split, ${r.exitGroups.length - cleanGroups} with unknownPreOps)`);
    lines.push(`Entrances: ${r.entrances.length} logical entrances (${collisions.length} coordinate collisions)`);
    lines.push('');

    if (!opts.doorsOnly && !opts.unknowns) {
        lines.push(h('Reason Breakdown'));
        const sorted = Object.entries(r.reasonCounts).sort((a, b) => b[1] - a[1]);
        for (const [k, v] of sorted) lines.push(`- ${k}: ${v}`);
        lines.push('');
    }

    if (opts.reasons && !opts.doorsOnly) {
        lines.push(h('Scripts'));
        for (const p of r.profiles) {
            if (opts.unknowns && p.reason !== 'other') continue;
            const guards = [
                p.guards.characterGate,
                ...p.guards.selectorGates,
                ...p.guards.storyFlagGates,
                p.guards.alreadyTakenFlag ? `taken:${p.guards.alreadyTakenFlag}` : null,
            ].filter(Boolean).join(', ') || 'none';
            const writes = p.memory.saveWrites.map((w) => `${w.name}(${w.role})`).join(', ') || 'none';
            const ops = p.opcodes.counts.slice(0, 5).map((o) => `${o.name}×${o.count}`).join(', ');
            lines.push(`- [${hex2(p.meta.mapId)}] ${p.meta.kind}#${p.meta.index} ${hexSnes(p.meta.entry)} -> **${p.reason}** (${p.confidence}) | guards: ${guards} | writes: ${writes} | ops: ${ops}`);
        }
        lines.push('');
    }

    if (opts.blocks && r.sections.length > 0) {
        lines.push(h('Script Blocks'));
        for (const s of r.sections) {
            lines.push(`- [${hex2(s.mapId)}] ${s.kind}#${s.index} ${hexSnes(s.entry)}: ${formatBlockSummary(s.blocks) || '(empty)'}`);
        }
        lines.push('');
    }

    if (opts.unknowns) {
        const others = r.profiles.filter((p) => p.reason === 'other');
        lines.push(h(`Unclassified 'other' Scripts (${others.length})`));
        for (const p of others) {
            const ops = p.opcodes.counts.map((o) => `${o.opcodeHex}:${o.name}×${o.count}`).join(', ');
            lines.push(`- [${hex2(p.meta.mapId)}] ${p.meta.kind}#${p.meta.index} ${hexSnes(p.meta.entry)} (${p.meta.mapName}) | ops: ${ops}`);
        }
        lines.push('');
        const dirty = r.exitGroups.filter((g) => !g.splitClean);
        lines.push(h(`Exits With unknownPreOps (${dirty.length})`));
        for (const g of dirty) {
            lines.push(`- [${hex2(g.sourceMap)}] ${g.kind}#${g.triggerIndices.join(',')} -> ${hex2(g.targetMap)} (${g.tileX},${g.tileY}) | unknown: ${g.unknownPreOps.join('; ')}`);
        }
        lines.push('');
    } else {
        lines.push(h('Exit Groups'));
        for (const g of r.exitGroups) {
            const sel = g.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`).join(', ');
            const note = g.splitClean ? 'clean' : `unknown: ${g.unknownPreOps.join('; ')}`;
            lines.push(`- exit#${g.exitId} [${hex2(g.sourceMap)}] ${g.kind}#${g.triggerIndices.join(',')} -> ${hex2(g.targetMap)} (${g.tileX},${g.tileY}) dir=${g.enterDirection ?? '-'}${sel ? ` [${sel}]` : ''} (${note})`);
        }
        lines.push('');
        if (collisions.length > 0) {
            lines.push(h(`Entrance Coordinate Collisions (${collisions.length})`));
            for (const c of collisions) {
                const sel = c.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`).join(', ') || 'no-selector';
                lines.push(`- enter#${c.enterId} -> ${hex2(c.targetMap)} (${c.tileX},${c.tileY}) dir=${c.enterDirection ?? '-'} [${sel}] from ${c.sources.map((s) => `${hex2(s.sourceMap)}:${s.kind}#${s.triggerIndex}`).join(', ')}`);
            }
            lines.push('');
        }
        lines.push(h('Enter Script Invariants'));
        for (const ea of r.enterAudits) {
            const inv = ea.invariants;
            const missing = [
                !inv.setsDogBreed ? 'dog' : '',
                !inv.setsCurrency ? 'currency' : '',
                !inv.setsPacified ? 'pacified' : '',
                !inv.setsMapPalette ? 'palette' : '',
                !inv.setsMusicVolume ? 'vol' : '',
            ].filter(Boolean);
            lines.push(`- [${hex2(ea.mapId)}] ${ea.mapName}: inAnim=${ea.checksInAnimation} chgMus=${ea.checksChangeMusic} sel=[${ea.selectorsRead.join(',')}] missing=[${missing.join(',')}]${ea.hasOwnLoadMap ? ' [REDIRECT]' : ''}`);
        }
    }
    return lines.join('\n');
}

function main(): void {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
        console.log('Usage: node tools/script-classify/audit.mts [romPath] [--room 25,48,51] [--doors-only] [--reasons] [--unknowns] [--markdown] [--json]');
        process.exit(0);
    }
    const romPath: string = require('../rom').romOrExit('evermore', opts.romPath);
    const bytes = new Uint8Array(readFileSync(romPath));
    const rom: ScriptRom = new vm.ScriptRom(bytes);
    const report = runAudit(rom, opts.rooms, opts.blocks);
    if (opts.json) console.log(JSON.stringify(report, null, 2));
    else console.log(formatSummary(report, opts));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
