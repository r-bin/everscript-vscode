// AI context budget (docs/cleanup.md D10, 7.1): the files agents load stay small, load at all, and point at things that exist.
//   node tools/check-ai-context.mts             report; fails on problems that are not in the allowance list
//   node tools/check-ai-context.mts --baseline  drop allowances that are fixed (the list only shrinks)
//   node tools/check-ai-context.mts --sizes     also print what an agent loads, and the largest files
// The limits are in LIMITS below: lines keep a file scannable, bytes keep long lines from evading that.
// Checked in root AGENTS.md, the guide, src/README.md, skills with their references/, personas and nested AGENTS.md:
//   links and `paths` exist (folders too), `npm run` scripts exist. Skills and personas: valid frontmatter, name = file.
//   Every skill is routed from the root, every reference from its SKILL.md. Every tracked Markdown file: relative links.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = join(import.meta.dirname, '..');
// Known overruns, removed as cleanup step 7 slims them. Only ever shrinks.
const ALLOW_FILE = join(ROOT, 'tools/check-ai-context.allow.json');
const allowJson = JSON.parse(readFileSync(ALLOW_FILE, 'utf8'));
const ALLOW = new Set<string>(allowJson.allow);

type Limit = { lines: number; bytes: number };
const LIMITS = {
    root: { lines: 150, bytes: 8_000 },
    guide: { lines: 300, bytes: 12_500 },
    skill: { lines: 200, bytes: 10_500 },
    reference: { lines: 300, bytes: 16_000 },
    persona: { lines: 90, bytes: 5_000 },
    nested: { lines: 70, bytes: 6_500 },
} satisfies Record<string, Limit>;
const DESCRIPTION_MAX = 200;
/** Root file + every skill and persona description: what each session pays before its first word. */
const ALWAYS_LOADED_MAX = 18_000;

type Problem = { file: string; what: string };
const problems: Problem[] = [];
const report = (file: string, what: string) => { problems.push({ file, what }); };
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
const sizes: { file: string; bytes: number }[] = [];
const npmScripts = new Set(Object.keys(JSON.parse(read('package.json')).scripts));

function limit(file: string, max: Limit) {
    const text = read(file);
    const lines = text.split('\n').length;
    const bytes = Buffer.byteLength(text);
    sizes.push({ file, bytes });
    if (lines > max.lines) report(file, `${lines} lines (max ${max.lines})`);
    if (bytes > max.bytes) report(file, `${bytes} bytes (max ${max.bytes})`);
}

function links(file: string) {
    const text = read(file);
    const base = dirname(join(ROOT, file));
    const missing = new Set<string>();
    // A markdown link is relative to the file; agents also write repo-root paths in links, so either counts.
    for (const m of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
        if (/^[a-z]+:/i.test(m[1]) || m[1].startsWith('UPSTREAM')) continue;
        if (!existsSync(join(base, m[1])) && !existsSync(join(ROOT, m[1]))) missing.add(m[1]);
    }
    // `src/…` in code marks, a file (with an optional :line) or a folder. Patterns (*, <name>, {a,b}, …) are not paths.
    for (const m of text.matchAll(/`((?:src|docs|tools|tests|scripts|reconstructed-c|\.agents)\/[^`\s]*)`/g)) {
        const path = m[1].replace(/:\d+(-\d+)?$/, '').replace(/#.*$/, '');
        if (!/[*<>{}…$()]|\.\.\./.test(path) && !existsSync(join(ROOT, path))) missing.add(path);
    }
    for (const path of missing) report(file, `missing ${path}`);
    for (const m of text.matchAll(/npm run ([a-z][\w:-]*)(?![\w:*<-])/g)) {
        if (!npmScripts.has(m[1]) && !m[1].endsWith(':')) report(file, `no npm script "${m[1]}"`);
    }
}

/** Quoted descriptions only: an unquoted `: ` inside one is invalid YAML, and strict readers then drop the whole file. */
function frontmatter(file: string, name: string, keys: string[]): string {
    const block = read(file).match(/^---\n([\s\S]*?)\n---\n/)?.[1];
    if (!block) { report(file, 'no frontmatter'); return ''; }
    const fields = new Map<string, string>();
    for (const line of block.split('\n')) {
        const m = line.match(/^([\w-]+): (.+)$/);
        if (!m) report(file, `frontmatter line is not "key: value": ${line.slice(0, 40)}`);
        else if (!keys.includes(m[1])) report(file, `frontmatter key nothing reads: ${m[1]}`);
        else fields.set(m[1], m[2]);
    }
    if (fields.get('name') !== name) report(file, `frontmatter name is not "${name}"`);
    let description = '';
    try { description = String(JSON.parse(fields.get('description') ?? '')); } catch { report(file, 'description is not a double-quoted string'); }
    if (description.length > DESCRIPTION_MAX) report(file, `description ${description.length} chars (max ${DESCRIPTION_MAX})`);
    return description;
}

limit('AGENTS.md', LIMITS.root);
links('AGENTS.md');
limit('AI_ARCHITECTURE_GUIDE.md', LIMITS.guide);
links('AI_ARCHITECTURE_GUIDE.md');
links('src/README.md');
let alwaysLoaded = Buffer.byteLength(read('AGENTS.md'));

const rootText = read('AGENTS.md');
const skillNames = readdirSync(join(ROOT, '.agents/skills')).filter((s) => existsSync(join(ROOT, `.agents/skills/${s}/SKILL.md`)));
for (const s of skillNames) {
    const file = `.agents/skills/${s}/SKILL.md`;
    limit(file, LIMITS.skill);
    links(file);
    alwaysLoaded += frontmatter(file, s, ['name', 'description']).length;
    if (!rootText.includes(`\`${s}\``)) report('AGENTS.md', `does not route to skill ${s}`);
    const refDir = `.agents/skills/${s}/references`;
    if (!existsSync(join(ROOT, refDir))) continue;
    for (const ref of readdirSync(join(ROOT, refDir)).filter((f) => f.endsWith('.md'))) {
        limit(`${refDir}/${ref}`, LIMITS.reference);
        links(`${refDir}/${ref}`);
        if (!read(file).includes(`references/${ref}`)) report(file, `does not mention references/${ref}`);
    }
}
for (const m of rootText.slice(rootText.indexOf('## 2.')).matchAll(/^\|[^|]*\|(.*)\|$/gm)) {
    for (const s of m[1].matchAll(/`([a-z][a-z-]+)`/g)) if (!skillNames.includes(s[1])) report('AGENTS.md', `routes to missing skill ${s[1]}`);
}
for (const f of readdirSync(join(ROOT, '.agents/agents')).filter((f) => f.endsWith('.md'))) {
    const file = `.agents/agents/${f}`;
    limit(file, LIMITS.persona);
    links(file);
    alwaysLoaded += frontmatter(file, f.replace(/\.md$/, ''), ['name', 'description', 'tools', 'model']).length;
}
if (alwaysLoaded > ALWAYS_LOADED_MAX) report('AGENTS.md', `${alwaysLoaded} bytes loaded every session with all descriptions (max ${ALWAYS_LOADED_MAX})`);

const walk = (d: string): string[] => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (['node_modules', 'dist', 'core'].includes(e.name) && d === 'src/core/emulator' ? [] : walk(`${d}/${e.name}`))
        : e.name === 'AGENTS.md' ? [`${d}/${e.name}`] : []);
for (const f of walk('src')) { limit(f, LIMITS.nested); links(f); }

// Every tracked Markdown file (docs, READMEs): relative links resolve (cleanup 6.5). Fenced code
// blocks are examples, not links. The generated legal history lists paths of old commits.
const mdFiles = execFileSync('git', ['ls-files', '*.md'], { cwd: ROOT }).toString().split('\n')
    .filter((f) => f && f !== 'docs/legal-history.md' && existsSync(join(ROOT, f)));
for (const file of mdFiles) {
    const text = readFileSync(join(ROOT, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '');
    const base = dirname(join(ROOT, file));
    for (const m of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
        const href = m[1];
        if (/^[a-z]+:/i.test(href) || href.startsWith('UPSTREAM') || href.startsWith('/')) continue;
        let target = href;
        try { target = decodeURIComponent(href); } catch { /* keep as written */ }
        if (!existsSync(join(base, target)) && !existsSync(join(ROOT, target))) problems.push({ file, what: `link to missing ${href}` });
    }
}

const key = (p: Problem) => `${p.file}: ${p.what.replace(/\d+ (lines|chars|bytes)/, 'N $1')}`;
if (process.argv.includes('--sizes')) {
    console.log(`loaded every session: ${alwaysLoaded} bytes`);
    for (const s of sizes.sort((x, y) => y.bytes - x.bytes).slice(0, 15)) console.log(`  ${s.bytes}  ${s.file}`);
}
const fresh = problems.filter((p) => !ALLOW.has(key(p)));
if (process.argv.includes('--list')) for (const p of problems) console.log(key(p));
for (const p of fresh) console.log(`${p.file}: ${p.what}`);
const seen = new Set(problems.map(key));
const fixed = [...ALLOW].filter((k) => !seen.has(k));
if (process.argv.includes('--baseline')) {
    allowJson.allow = allowJson.allow.filter((k: string) => seen.has(k));
    writeFileSync(ALLOW_FILE, JSON.stringify(allowJson, null, 1) + '\n');
    console.log(`allowance list: ${fixed.length} fixed entries dropped, ${allowJson.allow.length} left`);
} else if (fixed.length) {
    console.log(`${fixed.length} allowances are fixed; run --baseline to drop them:`);
    for (const k of fixed) console.log(`  ${k}`);
}
console.log(`check:ai-context: ${problems.length} problems, ${problems.length - fresh.length} allowed, ${fresh.length} new`);
process.exitCode = fresh.length ? 1 : 0;
