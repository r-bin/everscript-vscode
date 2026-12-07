// CLI frontend for the Evermore Door Randomizer (extract + 4th-MB relocation + Chaos Mode).
// Usage: node tools/door-randomizer/cli.mts [romPath] [options]

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    type PoolFilter,
    formatReportMarkdown,
    runDoorRandomizer,
} from './extract.mts';

const require = createRequire(import.meta.url);

interface CliOpts {
    romPath?: string;
    out?: string;
    offset?: string;
    chaos: boolean;
    seed?: string;
    pool: PoolFilter;
    crossActFix: boolean;
    fixes: boolean;
    dogDoors: boolean;
    bossRooms: boolean;
    rooms: number[] | null;
    report?: string;
    spoiler?: string;
    dryRun: boolean;
    help: boolean;
}

function parseArgs(argv: string[]): CliOpts {
    const opts: CliOpts = {
        chaos: false,
        pool: 'all',
        crossActFix: true,
        fixes: true,
        dogDoors: false,
        bossRooms: false,
        rooms: null,
        dryRun: false,
        help: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') opts.help = true;
        else if (a === '--chaos') opts.chaos = true;
        else if (a === '--no-cross-act-fix') opts.crossActFix = false;
        else if (a === '--no-fixes') opts.fixes = false;
        else if (a === '--shuffle-dog-doors') opts.dogDoors = true;
        else if (a === '--shuffle-boss-rooms') opts.bossRooms = true;
        else if (a === '--dry-run') opts.dryRun = true;
        else if (a === '--out' && i + 1 < argv.length) opts.out = argv[++i];
        else if (a.startsWith('--out=')) opts.out = a.slice(6);
        else if (a === '--offset' && i + 1 < argv.length) opts.offset = argv[++i];
        else if (a.startsWith('--offset=')) opts.offset = a.slice(9);
        else if (a === '--seed' && i + 1 < argv.length) opts.seed = argv[++i];
        else if (a.startsWith('--seed=')) opts.seed = a.slice(7);
        else if (a === '--pool' && i + 1 < argv.length) opts.pool = parsePool(argv[++i]);
        else if (a.startsWith('--pool=')) opts.pool = parsePool(a.slice(7));
        else if (a === '--room' && i + 1 < argv.length) opts.rooms = parseRooms(argv[++i]);
        else if (a.startsWith('--room=')) opts.rooms = parseRooms(a.slice(7));
        else if (a === '--report' && i + 1 < argv.length) opts.report = argv[++i];
        else if (a.startsWith('--report=')) opts.report = a.slice(9);
        else if (a === '--spoiler' && i + 1 < argv.length) opts.spoiler = argv[++i];
        else if (a.startsWith('--spoiler=')) opts.spoiler = a.slice(10);
        else if (!a.startsWith('-') && !opts.romPath) opts.romPath = a;
        else throw new Error(`Unknown or incomplete option: ${a}`);
    }
    return opts;
}

function parsePool(v: string): PoolFilter {
    if (v === 'all' || v === 'coupled' || v === 'clean') return v;
    throw new Error(`Invalid --pool "${v}": expected all, coupled, or clean`);
}

function parseRooms(v: string): number[] {
    return v.split(',').filter(Boolean).map((x) => parseInt(x.replace(/^0x/i, ''), 16));
}

function printHelp(): void {
    console.log([
        'Usage: npm run door:rando -- [romPath] [options]',
        '',
        'Options:',
        '  --out <file>          Output ROM path (default: out/door-randomizer/evermore-doors[-chaos-<seed>].sfc)',
        '  --offset <addr>       4th-MB extension start (hex file offset or $Bx:8000 bus, default: 0x318000)',
        '  --chaos               Shuffle coupled doors symmetrically (2-way) & one-way doors among themselves',
        '  --seed <n|str|random> Chaos PRNG seed (default: 1, or random integer when "random")',
        '  --pool <mode>         all (default) | coupled | clean',
        '  --no-cross-act-fix    Disable cross-act invariant hygiene in Chaos Mode',
        '  --no-fixes            Chaos Mode without the per-arrival fixes and vanilla locks (door-fixes.ts)',
        '  --shuffle-dog-doors   Chaos Mode: shuffle Dog-only doors too (vents, Dog mazes; kept vanilla by default)',
        '  --shuffle-boss-rooms  Chaos Mode: shuffle the doors of boss rooms too (kept vanilla by default)',
        '  --room <hex,hex>      Restrict extraction to source rooms (e.g. 33,34,25,51)',
        '  --report <file>       Write Markdown extraction & verification report',
        '  --spoiler <file>      Write JSON spoiler log',
        '  --dry-run             Extract, relocate & verify in memory without writing a ROM file',
        '  -h, --help            Show this help',
    ].join('\n'));
}

function writeWithMkdir(filePath: string, data: Uint8Array | string): void {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, data);
}

function main(): void {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
        printHelp();
        return;
    }

    const romPath: string = require('../rom').romOrExit('evermore', opts.romPath);
    const bytes = new Uint8Array(readFileSync(romPath));

    let seed: number | string | undefined = opts.seed;
    if (seed === 'random') {
        seed = (Date.now() ^ (process.pid << 16)) >>> 0;
    }

    const res = runDoorRandomizer(bytes, {
        offset: opts.offset,
        chaos: opts.chaos,
        seed,
        pool: opts.pool,
        crossActFix: opts.crossActFix,
        fixes: opts.fixes,
        exclude: { dogOnly: !opts.dogDoors, bossRooms: !opts.bossRooms },
        rooms: opts.rooms,
    });

    const outPath = opts.out ?? (
        res.chaos
            ? `out/door-randomizer/evermore-doors-chaos-${res.seed}.sfc`
            : 'out/door-randomizer/evermore-doors.sfc'
    );

    if (!opts.dryRun) {
        writeWithMkdir(outPath, res.image);
        console.log(`Wrote patched 4 MB ROM: ${outPath}`);
    } else {
        console.log('Dry-run complete (no ROM written).');
    }

    const reportMd = formatReportMarkdown(res);
    if (opts.report) {
        writeWithMkdir(opts.report, reportMd);
        console.log(`Wrote report: ${opts.report}`);
    }

    if (opts.spoiler) {
        const payload = {
            chaos: res.chaos,
            seed: res.seed,
            pool: res.pool,
            extensionStartOffset: `0x${res.extensionStartOffset.toString(16)}`,
            extensionEndOffset: `0x${res.extensionEndOffset.toString(16)}`,
            coupledPairs: res.wiring?.coupledPairs ?? [],
            oneWayLinks: res.wiring?.oneWayLinks ?? [],
            spoiler: res.spoiler,
            allocations: res.allocations,
            skipped: res.skipped,
            excluded: res.excluded,
        };
        writeWithMkdir(opts.spoiler, JSON.stringify(payload, null, 2));
        console.log(`Wrote spoiler JSON: ${opts.spoiler}`);
    }

    console.log(
        `Extracted ${res.extracted.length} doors (${res.verifiedSites} sites -> $${res.extensionStartBus.toString(16).toUpperCase()}..0x${res.extensionEndOffset.toString(16)}, ` +
        `${res.extensionBytesUsed} B), skipped ${res.skipped.length}, checksum valid=${res.checksum.valid}.`,
    );
    if (res.chaos && res.wiring) {
        console.log(
            `Chaos seed ${res.seed}: ${res.wiring.coupledPairs.length} bidirectional pairs + ${res.wiring.oneWayLinks.length} one-way exits shuffled.`,
        );
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
