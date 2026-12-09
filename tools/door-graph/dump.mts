// CLI dumper and standalone HTML visualizer for the Evermore World Map & Door Connection Graph.
// Usage: node tools/door-graph/dump.mts [romPath] [--json [file]] [--markdown|-m] [--html [file]] [--room hex,hex]

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScriptRom } from '../../src/games/evermore/script-vm';
import type { WorldGraph } from '../../src/games/evermore/script-model';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const vm = require(join(ROOT, 'dist/games/evermore/script-vm'));
const model = require(join(ROOT, 'dist/games/evermore/script-model'));
const worldTab = require(join(ROOT, 'dist/games/evermore/world-tab'));

interface CliOpts {
    romPath?: string;
    json: boolean;
    jsonOut?: string;
    markdown: boolean;
    html: boolean;
    htmlOut?: string;
    rooms: number[] | null;
    help: boolean;
}

function parseArgs(argv: string[]): CliOpts {
    const opts: CliOpts = { json: false, markdown: false, html: false, rooms: null, help: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') opts.help = true;
        else if (a === '--markdown' || a === '-m') opts.markdown = true;
        else if (a === '--json') {
            opts.json = true;
            if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) opts.jsonOut = argv[++i];
        } else if (a === '--html') {
            opts.html = true;
            if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) opts.htmlOut = argv[++i];
        } else if (a === '--room' && i + 1 < argv.length) {
            opts.rooms = argv[++i].split(',').filter(Boolean).map((x) => parseInt(x.replace(/^0x/i, ''), 16));
        } else if (a.startsWith('--room=')) {
            opts.rooms = a.slice(7).split(',').filter(Boolean).map((x) => parseInt(x.replace(/^0x/i, ''), 16));
        } else if (!a.startsWith('-') && !opts.romPath) {
            opts.romPath = a;
        }
    }
    if (!opts.json && !opts.markdown && !opts.html) opts.markdown = true;
    return opts;
}

function formatMarkdown(g: WorldGraph, roomsFilter: number[] | null): string {
    const s = g.stats;
    const lines: string[] = [
        '# Evermore World Map & Door Connection Graph',
        '',
        `- Rooms: **${s.totalRooms}** · Exits (edges): **${s.totalEdges}** · Entrances: **${s.totalEntrances}**`,
        `- Coupled 1:1 door pairs: **${s.coupledPairs}** (${s.coupledPairs * 2} edges) · Cutscene/Boss chains: **${s.cutsceneChains}**`,
        `- Split cleanliness: **${s.cleanEdges}** clean / **${s.dirtyEdges}** dirty`,
        '',
        '## Connection Mechanisms (`kind`)',
        '| Mechanism | Edges |',
        '|---|---:|',
        ...Object.entries(s.byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| \`${k}\` | ${v} |`),
        '',
        '## Shuffle Pools (`shufflePool`)',
        '| Pool | Edges |',
        '|---|---:|',
        ...Object.entries(s.byShufflePool).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| \`${k}\` | ${v} |`),
        '',
        `## Cutscene & Boss Chains (${g.cutsceneChains.length})`,
        ...g.cutsceneChains.slice(0, 25).map((c) => `- **Chain #${c.id}**: ${c.label} (\`${c.rooms.map((r) => g.rooms[r]?.hex).join(' → ')}\`)`),
        '',
        '## Rooms & Connections',
    ];

    const filterSet = roomsFilter ? new Set(roomsFilter) : null;
    for (const r of g.rooms) {
        if (filterSet && !filterSet.has(r.mapId)) continue;
        lines.push(`### ${r.hex} ${r.name} (${r.act} · \`${r.role}\`)`);
        if (r.outEdgeIds.length === 0 && r.inEdgeIds.length === 0) {
            lines.push('- *(no outgoing or incoming connections)*');
            continue;
        }
        for (const eid of r.outEdgeIds) {
            const e = g.edges[eid];
            const dst = g.rooms[e.targetMap];
            const srcTag = e.sourceKind === 'attach_script' ? `attach(0x${(e.hookMask ?? 0).toString(16)})`
                : e.sourceKind === 'enter' ? 'enter' : `${e.sourceKind}#${e.triggerIndices.join(',')}`;
            const pair = e.bidirectional ? `1:1 ${e.pairMethod} (#${e.pairedEdgeId})` : e.shufflePool;
            lines.push(`- OUT **${e.kind}** via \`${srcTag}\` → ${dst?.hex} ${dst?.shortName} (${e.tileX},${e.tileY}) dir=${e.enterDirection ?? '-'} [${pair}] ${e.splitClean ? 'clean' : `dirty: ${e.unknownPreOps.join('; ')}`}`);
        }
        for (const eid of r.inEdgeIds) {
            const e = g.edges[eid];
            const src = g.rooms[e.sourceMap];
            lines.push(`- IN **${e.kind}** from ${src?.hex} ${src?.shortName} → (${e.tileX},${e.tileY}) dir=${e.enterDirection ?? '-'}`);
        }
    }
    return lines.join('\n');
}

function buildStandaloneHtml(g: WorldGraph): string {
    const css = [
        readFileSync(join(ROOT, 'src/core/webview/ui/tokens.css'), 'utf8'),
        readFileSync(join(ROOT, 'src/core/webview/ui/export-button.css'), 'utf8'),
        readFileSync(join(ROOT, 'src/core/webview/shared.css'), 'utf8'),
        readFileSync(join(ROOT, 'src/core/webview/shared-tabs.css'), 'utf8'),
        readFileSync(join(ROOT, 'src/games/evermore/scripts-tab/webview/scripts-tab.css'), 'utf8'),
        readFileSync(join(ROOT, 'src/games/evermore/world-tab/webview/world-tab.css'), 'utf8'),
    ].join('\n');
    const bundle = readFileSync(join(ROOT, 'dist/webview/world-tab.js'), 'utf8');
    const htmlPane = (worldTab.buildWorldTabHtml() as string).replace('style="display:none"', 'style="display:flex"');
    const graphJson = JSON.stringify(g).replace(/<\/script>/gi, '<\\/script>');

    return `<!doctype html><html><head><meta charset="utf-8"><title>Evermore World Map & Door Graph</title>` +
        `<style>html,body{margin:0;height:100%;display:flex;flex-direction:column;background:#1e1e1e;color:#d4d4d4}${css}</style>` +
        `</head><body class="hrest vscode-dark">${htmlPane}<script>` +
        `window.__WORLD_GRAPH__=${graphJson};` +
        `${bundle}\n` +
        `WorldTab.setupWorldTab(function(m){if(m&&m.command==='worldExport'){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(window.__WORLD_GRAPH__,null,2)],{type:'application/json'}));a.download='evermore-door-graph.json';a.click();}else if(m&&m.command==='worldRenderMap'){window.postMessage({command:'worldMapRender',mapId:m.mapId,imageUri:null,error:'Standalone HTML (no ROM host)'},'*');}else if(m&&m.command==='worldEdgeScript'){window.postMessage({command:'worldEdgeScript',edgeId:m.edgeId,script:null,error:'Standalone HTML (no ROM host)'},'*');}},'world',null);` +
        `</script></body></html>`;
}

function main(): void {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
        console.log('Usage: node tools/door-graph/dump.mts [romPath] [--json [file]] [--markdown|-m] [--html [file]] [--room hex,hex]');
        process.exit(0);
    }
    const romPath: string = require('../rom').romOrExit('evermore', opts.romPath);
    const bytes = new Uint8Array(readFileSync(romPath));
    const rom: ScriptRom = new vm.ScriptRom(bytes);
    const graph: WorldGraph = model.buildWorldGraph(rom);

    if (opts.json) {
        const text = JSON.stringify(graph, null, 2);
        if (opts.jsonOut) { writeFileSync(opts.jsonOut, text, 'utf8'); console.log(`Wrote ${opts.jsonOut}`); }
        else console.log(text);
    }
    if (opts.html) {
        const html = buildStandaloneHtml(graph);
        if (opts.htmlOut) { writeFileSync(opts.htmlOut, html, 'utf8'); console.log(`Wrote ${opts.htmlOut}`); }
        else console.log(html);
    }
    if (opts.markdown) console.log(formatMarkdown(graph, opts.rooms));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
