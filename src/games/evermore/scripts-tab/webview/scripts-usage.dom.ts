// Ownership: pure HTML builders for script summary bars and hierarchical semantic block headers
// in the Scripts tab (re-exported by scripts-listing.dom.ts into global ScriptsListing).

export interface ScriptSectionView {
    id: number; parentId?: number; depth?: number; kind: string; title: string; summary: string; condition?: string;
    startLine: number; endLine: number; lines?: number[]; ownLines?: number[];
    startAddr: number; endAddr: number; instructionCount: number; ownInstructionCount?: number;
    exit?: {
        targetMap: number; targetName: string; tileX: number; tileY: number; enterDirection: number | null;
        selectorWrites: string[]; splitClean: boolean; unknownPreOps: string[]; unknownAddrs: number[];
        logic?: {
            exitLines: number[]; excludedLines: number[]; excludedKinds?: string[]; nestedSectionIds: number[];
            /** The door contract's halves: what stays at the trigger, what runs for the entrance (incl. load_map). */
            departureLines?: number[]; destinationPrepLines?: number[];
        };
    };
    init?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[]; contains?: string[] };
}

export interface ScriptClassificationSummary {
    reason: string; label: string; confidence: string; evidence: string[];
    guards: { characterGate: string | null; selectorGates: string[]; storyFlagGates: string[]; alreadyTakenFlag: string | null };
    memory: { handshakes: string[]; objectsMutated: number[] };
    exitSplit?: { clean: boolean; paths: number; enterDirection: number | null; selectorWrites: string[]; unknownPreOps: string[] };
    enterAudit?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[] };
}

export interface SectionRowMap {
    headers: Record<number, ScriptSectionView[]>;
    parentKinds: Record<number, string>;
    inKinds: Record<number, string[]>;
    exitExcluded: Record<number, true>;
    /** Door contract half per line: 'exit' stays at the trigger, 'entry' moves to the entrance. */
    doorPart: Record<number, 'exit' | 'entry'>;
    warn: Record<number, true>;
}

const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

const REASON_ROLE: Record<string, string> = {
    enter: 'init', enter_redirect: 'init',
    exit_door: 'exit', exit_conditional: 'exit', exit_special: 'exit', cutscene_transition: 'exit',
    loot_container: 'loot', loot_sniff: 'sniff',
    cutscene: 'cutscene', dialog: 'dialog', shop_or_trade: 'shop', save_point: 'save', puzzle_or_switch: 'puzzle',
};

const SEC_ICON: Record<string, string> = {
    room_init: '⚙', enter: '⇤', exit_room: '⇥', boss: '⚔', cutscene: '🎬', dialog: '💬',
    loot: '◆', shop: '🪙', save_point: '💾', debug: '⚑', loop: '↻',
};

const trunc = (s: string, max: number): string => (s.length > max ? s.slice(0, max - 1) + '…' : s);

/** Compact summary bar for a script's inferred purpose, key guards/audits, and clickable block outline. */
export function classificationHtml(cls: ScriptClassificationSummary | null | undefined, sections?: ScriptSectionView[] | null): string {
    if (!cls) return '';
    const pills: string[] = [];
    const role = REASON_ROLE[cls.reason] || '';
    const roleCls = role ? ' scr-role-' + role : '';
    const tipParts = [...cls.evidence];
    if (cls.confidence) tipParts.push(cls.confidence + ' confidence');
    if (cls.guards.selectorGates.length) tipParts.push('selectors: ' + cls.guards.selectorGates.join(', '));
    if (cls.guards.storyFlagGates.length) tipParts.push('flags: ' + cls.guards.storyFlagGates.join(', '));
    pills.push('<span class="scr-cls-tag scr-cls-reason' + roleCls + '" title="' + esc(tipParts.join(' · ')) + '">' + esc(cls.label) + '</span>');

    if (cls.guards.characterGate) pills.push('<span class="scr-cls-tag" title="Character gate">' + esc(cls.guards.characterGate) + '</span>');
    if (cls.guards.alreadyTakenFlag) pills.push('<span class="scr-cls-tag" title="Already-taken flag">taken: ' + esc(cls.guards.alreadyTakenFlag) + '</span>');

    if (cls.exitSplit) {
        const es = cls.exitSplit;
        const tip: string[] = [es.clean ? `All ${es.paths} exit path(s) decompose cleanly` : `Unknown pre-transition ops: ${es.unknownPreOps.join('; ')}`];
        if (es.enterDirection != null) tip.push('dir=' + es.enterDirection);
        if (es.selectorWrites.length) tip.push('writes: ' + es.selectorWrites.join(', '));
        pills.push(es.clean
            ? '<span class="scr-cls-tag scr-cls-ok" title="' + esc(tip.join(' · ')) + '">✓ clean split</span>'
            : '<span class="scr-cls-tag scr-cls-warn" title="' + esc(tip.join(' · ')) + '">⚠ ' + es.unknownPreOps.length + ' unknown</span>');
    }
    if (cls.enterAudit) {
        const ea = cls.enterAudit;
        const checks = [ea.checksInAnimation ? 'IN_ANIMATION' : '', ea.checksChangeMusic ? 'CHANGE_MUSIC' : '', ...ea.selectorsRead].filter(Boolean);
        const tip: string[] = [];
        if (checks.length) tip.push('reads: ' + checks.join(', '));
        if (ea.missingInvariants.length) tip.push('missing cross-act invariants: ' + ea.missingInvariants.join(', '));
        else tip.push('Sets dog breed, currency, pacified, palette, and volume');
        const missN = ea.missingInvariants.length;
        pills.push(missN
            ? '<span class="scr-cls-tag scr-cls-warn" title="' + esc(tip.join(' · ')) + '">⚠ ' + missN + ' missing invariant' + (missN > 1 ? 's' : '') + '</span>'
            : '<span class="scr-cls-tag scr-cls-ok" title="' + esc(tip.join(' · ')) + '">✓ invariants ok</span>');
    }
    if (sections && sections.length > 1) {
        pills.push('<span class="scr-dim">·</span>');
        for (const s of sections) {
            const sub = (s.depth || 0) > 0;
            pills.push('<button class="scr-cls-sec scr-sec-' + esc(s.kind) + (sub ? ' scr-cls-sub' : '') + '" data-scr-sec="' + s.id + '" title="Jump to ' + esc(s.title) + '">' +
                (SEC_ICON[s.kind] || '•') + ' ' + esc(s.title) + '</button>');
        }
    }
    return '<div class="scr-cls-bar">' + pills.join('') + '</div>';
}

/** Single-line quiet banner row introducing a logical script block. */
export function sectionHeaderHtml(sec: ScriptSectionView, colSpan: number, parentKind?: string): string {
    const depth = sec.depth || 0;
    const nestCls = depth > 0
        ? ' scr-sec-nested scr-sec-d' + Math.min(depth, 2) + (parentKind ? ' scr-in-outer-' + esc(parentKind) : '')
        : '';
    const tip: string[] = [sec.summary];
    if (sec.condition && sec.condition !== 'else') tip.push('if (' + sec.condition + ')');
    if (sec.init) {
        if (sec.init.contains?.length) tip.push(`${sec.ownInstructionCount ?? sec.instructionCount} own / ${sec.instructionCount} total · contains: ${sec.init.contains.join(', ')}`);
        const checks = [sec.init.checksInAnimation ? 'IN_ANIMATION' : '', sec.init.checksChangeMusic ? 'CHANGE_MUSIC' : '', ...sec.init.selectorsRead].filter(Boolean);
        if (checks.length) tip.push('reads: ' + checks.join(', '));
        if (sec.init.missingInvariants.length) tip.push('missing: ' + sec.init.missingInvariants.join(', '));
    }
    if (sec.exit) {
        tip.push(sec.exit.splitClean ? 'Clean transition split' : 'Unknown pre-ops: ' + sec.exit.unknownPreOps.join('; '));
        if (sec.exit.enterDirection != null) tip.push('dir=' + sec.exit.enterDirection);
        if (sec.exit.selectorWrites.length) tip.push(sec.exit.selectorWrites.join(', '));
        if (sec.exit.logic && sec.exit.logic.excludedLines.length > 0 && sec.lines) {
            const excl = sec.exit.logic.excludedKinds?.length ? ` (excluded: ${sec.exit.logic.excludedKinds.join(', ')})` : '';
            tip.push(`exit logic: ${sec.exit.logic.exitLines.length}/${sec.lines.length} lines${excl}`);
        }
    }
    const parts: string[] = [
        '<span class="scr-sec-badge">' + (depth > 0 ? '↳ ' : '') + (SEC_ICON[sec.kind] || '•') + '</span>',
        '<span class="scr-sec-title">' + esc(sec.title) + '</span>',
    ];
    if (sec.condition && sec.condition !== 'else') {
        parts.push('<code class="scr-sec-cond" title="' + esc(sec.condition) + '">' + esc(trunc(sec.condition, 34)) + '</code>');
    }
    if (sec.exit?.logic?.departureLines || sec.exit?.logic?.destinationPrepLines) {
        const nx = sec.exit.logic.departureLines?.length ?? 0, nn = sec.exit.logic.destinationPrepLines?.length ?? 0;
        parts.push('<span class="scr-door-leg scr-door-leg-exit" title="Exit part: stays at the trigger (walk-out, fade, door objects, sounds)">exit ' + nx + '</span>' +
            '<span class="scr-door-leg scr-door-leg-entry" title="Entrance part: runs for any exit that leads to this landing (next-room prep and load_map); the World tab\'s door lens shows the full contract">entrance ' + nn + '</span>');
    }
    if (sec.exit) {
        parts.push(sec.exit.splitClean
            ? '<span class="scr-sec-ok">✓</span>'
            : '<span class="scr-sec-warn">⚠ ' + sec.exit.unknownPreOps.length + '</span>');
    }
    parts.push('<span class="scr-sec-count">' + sec.instructionCount + ' ins</span>');
    return '<tr class="scr-sec-hdr scr-sec-' + esc(sec.kind) + nestCls + '" data-sec-id="' + sec.id + '" title="' + esc(tip.join(' · ')) + '">' +
        '<td colspan="' + colSpan + '"><div class="scr-sec-row">' + parts.join('') + '</div></td></tr>';
}

export function sectionHeadersHtml(
    secs: ScriptSectionView[] | undefined,
    colSpan: number,
    parentKinds?: Record<number, string>,
): string {
    return secs && secs.length ? secs.map((s) => sectionHeaderHtml(s, colSpan, parentKinds?.[s.id])).join('') : '';
}

/** Map visible line indices to section header arrays (`headers`), parent kinds, stacked block memberships (`inKinds`), exit exclusions, and door-blocker addresses (`warn`). */
export function sectionMap<T>(
    sections: ScriptSectionView[] | null | undefined,
    lines: T[],
    isVisible: (line: T) => boolean,
): SectionRowMap {
    const headers: Record<number, ScriptSectionView[]> = {};
    const parentKinds: Record<number, string> = {};
    const inKinds: Record<number, string[]> = {};
    const exitExcluded: Record<number, true> = {};
    const doorPart: Record<number, 'exit' | 'entry'> = {};
    const warn: Record<number, true> = {};
    if (!sections || !sections.length) return { headers, parentKinds, inKinds, exitExcluded, doorPart, warn };
    const byId = new Map<number, ScriptSectionView>();
    for (const s of sections) byId.set(s.id, s);
    for (const s of sections) {
        if (s.parentId !== undefined) {
            const p = byId.get(s.parentId);
            if (p) parentKinds[s.id] = p.kind;
        }
        let first = -1;
        const lo = Math.max(0, s.startLine), hi = Math.min(lines.length - 1, s.endLine);
        const idxs = s.lines && s.lines.length ? s.lines : (() => { const a: number[] = []; for (let i = lo; i <= hi; i++) a.push(i); return a; })();
        for (const i of idxs) {
            if (i < 0 || i >= lines.length || !isVisible(lines[i])) continue;
            if (first < 0) first = i;
            (inKinds[i] ??= []).push(s.kind);
        }
        if (first >= 0) (headers[first] ??= []).push(s);
        for (const idx of s.exit?.logic?.excludedLines ?? []) exitExcluded[idx] = true;
        for (const idx of s.exit?.logic?.departureLines ?? []) doorPart[idx] = 'exit';
        for (const idx of s.exit?.logic?.destinationPrepLines ?? []) doorPart[idx] = 'entry';
        for (const a of s.exit?.unknownAddrs ?? []) warn[a] = true;
    }
    return { headers, parentKinds, inKinds, exitExcluded, doorPart, warn };
}

export function sectionRowClass(sec: SectionRowMap | null | undefined, lineIdx: number, addr: number, bare: boolean): string {
    const kinds = sec?.inKinds[lineIdx];
    if (!kinds || !kinds.length) return '';
    const inner = kinds[kinds.length - 1];
    const outer = kinds.length > 1 ? ' scr-in-outer-' + kinds[0] : '';
    const excl = sec!.exitExcluded[lineIdx] ? ' scr-exit-excl' : '';
    const door = sec!.doorPart[lineIdx] ? ' scr-door-' + sec!.doorPart[lineIdx] : '';
    const warn = !bare && sec!.warn[addr] ? ' scr-u-warn' : '';
    return ' scr-in-' + inner + outer + excl + door + warn;
}

export function sectionRowAttr(sec: SectionRowMap | null | undefined, lineIdx: number): string {
    const kinds = sec?.inKinds[lineIdx];
    return kinds && kinds.length ? ' data-secs="' + kinds.join(',') + '"' : '';
}
