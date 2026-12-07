// Turn the door walk's JSON (walk-doors.mts) into Markdown tables: what fired, what arrived,
// who got control back, music, and the exit × entrance matrix.
//
//   node tools/door-randomizer/walk-report.mts [out/door-randomizer/walk-doors.json] [--graph out/door-graph.json]

import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const argv = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const file = path.resolve(ROOT, argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--'))) ?? 'out/door-randomizer/walk-doors.json');
const graph = JSON.parse(fs.readFileSync(path.resolve(ROOT, opt('graph', 'out/door-graph.json')), 'utf8'));
const j = JSON.parse(fs.readFileSync(file, 'utf8'));

/* eslint-disable @typescript-eslint/no-explicit-any */
const hx = (n: number) => '0x' + n.toString(16).padStart(2, '0');
const rn = (id: number) => `${hx(id)} ${graph.rooms[id]?.shortName ?? ''}`;
const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, k) => { m[k] = (m[k] ?? 0) + 1; return m; }, {});
const table = (head: string[], rows: (string | number)[][]) =>
    [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

/** One verdict per walked exit. */
function verdict(x: any): string {
    const d = x.departure;
    if (x.entry !== 'OK' && x.entry !== 'TRAPPED') return `source room not entered (${x.entry})`;
    if (d.fired === 'none') return 'did not fire';
    if (d.fired === 'no_exit') return 'fired, no room change';
    if (d.fired === 'probe' && x.arrivalEdgeFired !== x.edgeId) return `ran exit #${x.arrivalEdgeFired}`;
    const a = x.arrival;
    if (!a) return 'no arrival';
    if (a.room === x.sourceMap && x.sourceMap !== x.targetMap) return 'round trip (back in source room)';
    if (a.status === 'WRONG_ROOM' || a.status === 'BOUNCED') return `${a.status} (ended in ${hx(a.room)})`;
    return a.status;
}

function music(a: any): string {
    if (!a) return '';
    const bad: string[] = [];
    if (a.song === 0) bad.push('no song');
    if (a.fade >= 0x80) bad.push('fading');
    if (a.changeMusic) bad.push('CHANGE_MUSIC left 1');
    return bad.join(', ');
}

const exits: any[] = j.exits;
const out: string[] = [];
out.push(`Walk of ${exits.length} trigger exits on ${j.rom}: ${j.frames.toLocaleString('en')} frames, ${Math.round(j.seconds)} s.`, '');
out.push('### Verdicts', '', table(['Verdict', 'Exits'], Object.entries(count(exits.map(verdict))).sort((a, b) => b[1] - a[1])), '');
out.push('### Source rooms the walk could not stand in', '');
out.push(table(['Room', 'Entry'], j.rooms.filter((r: any) => !r.outcome || (r.outcome.status !== 'OK' && r.outcome.status !== 'TRAPPED'))
    .map((r: any) => [rn(r.room), r.outcome?.status ?? 'no entrance known'])), '');

const problems = exits.filter((x) => { const v = verdict(x); return v !== 'OK' || music(x.arrival); });
out.push('### Every exit that is not OK', '');
out.push(table(['Edge', 'From', 'Trigger', 'To', 'Pool', 'Verdict', 'How fired', 'Control after (frames)', 'Off load point (px)', 'Music', 'Free moves (px)'],
    problems.map((x) => [
        `#${x.edgeId}`, rn(x.sourceMap), x.trigger, rn(x.targetMap), x.shufflePool, verdict(x), x.departure.how || '',
        x.arrival ? (x.arrival.framesToControl < 0 ? 'never' : x.arrival.framesToLand + x.arrival.framesToControl) + (x.arrival.neededB ? ' (B)' : '') : '',
        x.arrival?.offPx ?? '', music(x.arrival), x.arrival?.moves?.map((m: any) => `${m.dir[0]}${m.dist}${m.left ? '!' : ''}`).join(' ') ?? '',
    ])), '');

if (j.cross?.length) {
    const vanilla = new Map<number, any>();
    for (const x of exits) if (x.arrival && verdict(x) === 'OK') vanilla.set(x.edgeId, x.arrival);
    for (const variant of [...new Set(j.cross.map((c: any) => c.variant))] as string[]) {
        const runs = j.cross.filter((c: any) => c.variant === variant);
        const statuses = Object.keys(count(runs.map((r: any) => r.outcome.status)));
        out.push(`### Exit × entrance matrix: ${variant} arrivals`, '', `${new Set(runs.map((r: any) => r.cls)).size} departure classes × ${new Set(runs.map((r: any) => r.arrival)).size} arrivals = ${runs.length} runs.`, '');
        out.push(table(['Departure class (from edge)', ...statuses, 'other song than vanilla', 'other volume than vanilla'], j.classes.filter(([cls]: [string]) => runs.some((r: any) => r.cls === cls)).map(([cls, from]: [string, number]) => {
            const rows = runs.filter((r: any) => r.cls === cls);
            const c = count(rows.map((r: any) => r.outcome.status));
            const cmp = rows.filter((r: any) => r.outcome.status === 'OK' && vanilla.has(r.arrivalEdge));
            const song = cmp.filter((r: any) => r.outcome.song !== vanilla.get(r.arrivalEdge).song).length;
            const vol = cmp.filter((r: any) => r.outcome.volume !== vanilla.get(r.arrivalEdge).volume).length;
            return [`${cls} (#${from})`, ...statuses.map((k) => c[k] ?? 0), `${song} / ${cmp.length}`, `${vol} / ${cmp.length}`];
        })), '');
        const byArrival = new Map<number, string[]>();
        for (const c of runs) {
            const v = vanilla.get(c.arrivalEdge);
            const note = c.outcome.status !== 'OK' ? c.outcome.status
                : v && c.outcome.song !== v.song ? `song ${c.outcome.song} (vanilla ${v.song})` : '';
            if (note) (byArrival.get(c.arrivalEdge) ?? byArrival.set(c.arrivalEdge, []).get(c.arrivalEdge)!).push(`${note} from #${c.fromEdge}`);
        }
        out.push(table(['Arrival (edge)', 'Lands in', 'Not OK'], [...byArrival].map(([edge, f]) => [`#${edge}`, rn(graph.edges[edge].targetMap), [...new Set(f)].join('; ')])), '');
    }
}
console.log(out.join('\n'));
