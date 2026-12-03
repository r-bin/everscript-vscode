// Ownership: pure HTML builders for script summary bars and semantic block headers in the
// Scripts tab (re-exported by scripts-listing.dom.ts into global ScriptsListing).

export interface ScriptSectionView {
    id: number; kind: string; title: string; summary: string; condition?: string;
    startLine: number; endLine: number; startAddr: number; endAddr: number; instructionCount: number;
    exit?: { targetMap: number; targetName: string; tileX: number; tileY: number; enterDirection: number | null; selectorWrites: string[]; splitClean: boolean; unknownPreOps: string[]; unknownAddrs: number[] };
    init?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[] };
}

export interface ScriptClassificationSummary {
    reason: string; label: string; confidence: string; evidence: string[];
    guards: { characterGate: string | null; selectorGates: string[]; storyFlagGates: string[]; alreadyTakenFlag: string | null };
    memory: { handshakes: string[]; objectsMutated: number[] };
    exitSplit?: { clean: boolean; paths: number; enterDirection: number | null; selectorWrites: string[]; unknownPreOps: string[] };
    enterAudit?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[] };
}

const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

const REASON_ROLE: Record<string, string> = {
    enter: 'init', enter_redirect: 'init',
    exit_door: 'exit', exit_conditional: 'exit', exit_special: 'exit', cutscene_transition: 'exit',
    loot_container: 'loot', loot_sniff: 'sniff',
    cutscene: 'cutscene', dialog: 'dialog', shop_or_trade: 'shop', save_point: 'save', puzzle_or_switch: 'puzzle',
};

const SEC_ICON: Record<string, string> = {
    room_init: '⚙', exit_room: '⇥', loot: '◆', spawns: '👾', cutscene: '🎬', dialog: '💬',
    objects: '▦', shop: '🪙', save_point: '💾', loop: '↻', guard: '⑂', state: '•',
};

/** Compact summary bar for a script's inferred purpose, guards, door-split / enter invariants, and clickable block outline. */
export function classificationHtml(cls: ScriptClassificationSummary | null | undefined, sections?: ScriptSectionView[] | null): string {
    if (!cls) return '';
    const pills: string[] = [];
    const role = REASON_ROLE[cls.reason] || '';
    const roleCls = role ? ' scr-role-' + role : '';
    pills.push('<span class="scr-cls-tag scr-cls-reason' + roleCls + '" title="' + esc(cls.evidence.join('; ') + ' (' + cls.confidence + ' confidence)') + '">' +
        esc(cls.label) + ' <span class="scr-dim">' + esc(cls.confidence) + '</span></span>');

    if (cls.guards.characterGate) pills.push('<span class="scr-cls-tag" title="Character gate">' + esc(cls.guards.characterGate) + '</span>');
    if (cls.guards.alreadyTakenFlag) pills.push('<span class="scr-cls-tag" title="Already-taken flag">taken: ' + esc(cls.guards.alreadyTakenFlag) + '</span>');
    if (cls.guards.selectorGates.length) {
        pills.push('<span class="scr-cls-tag" title="Selector gates: ' + esc(cls.guards.selectorGates.join(', ')) + '">sel: ' +
            esc(cls.guards.selectorGates.slice(0, 2).join(', ')) + (cls.guards.selectorGates.length > 2 ? '…' : '') + '</span>');
    }
    if (cls.guards.storyFlagGates.length) {
        pills.push('<span class="scr-cls-tag" title="Story flag gates: ' + esc(cls.guards.storyFlagGates.join(', ')) + '">' +
            cls.guards.storyFlagGates.length + ' flag gate' + (cls.guards.storyFlagGates.length > 1 ? 's' : '') + '</span>');
    }
    if (cls.exitSplit) {
        const es = cls.exitSplit;
        pills.push(es.clean
            ? '<span class="scr-cls-tag scr-cls-ok" title="All ' + es.paths + ' exit path(s) decompose cleanly">✓ clean door split</span>'
            : '<span class="scr-cls-tag scr-cls-warn" title="Unknown pre-transition ops: ' + esc(es.unknownPreOps.join('; ')) + '">⚠ ' + es.unknownPreOps.length + ' unknown pre-op' + (es.unknownPreOps.length > 1 ? 's' : '') + '</span>');
        if (es.enterDirection != null) pills.push('<span class="scr-cls-tag" title="TRANSITION_ENTER_DIRECTION">dir=' + es.enterDirection + '</span>');
        if (es.selectorWrites.length) pills.push('<span class="scr-cls-tag" title="Handshake selectors written">' + esc(es.selectorWrites.join(', ')) + '</span>');
    }
    if (cls.enterAudit) {
        const ea = cls.enterAudit;
        const checks = [ea.checksInAnimation ? 'IN_ANIMATION' : '', ea.checksChangeMusic ? 'CHANGE_MUSIC' : '', ...ea.selectorsRead].filter(Boolean);
        if (checks.length) pills.push('<span class="scr-cls-tag" title="Transition handshakes read on entry">reads: ' + esc(checks.join(', ')) + '</span>');
        pills.push(ea.missingInvariants.length
            ? '<span class="scr-cls-tag scr-cls-warn" title="Cross-act invariants not written here">missing: ' + esc(ea.missingInvariants.join(', ')) + '</span>'
            : '<span class="scr-cls-tag scr-cls-ok" title="Sets dog breed, currency, pacified, palette, and volume">✓ invariants ok</span>');
    }
    if (cls.memory.objectsMutated.length) {
        pills.push('<span class="scr-cls-tag" title="Room objects mutated: ' + esc(cls.memory.objectsMutated.join(', ')) + '">' +
            cls.memory.objectsMutated.length + ' obj' + (cls.memory.objectsMutated.length > 1 ? 's' : '') + '</span>');
    }
    if (sections && sections.length > 1) {
        pills.push('<span class="scr-dim">·</span>');
        for (const s of sections) {
            pills.push('<button class="scr-cls-sec scr-sec-' + esc(s.kind) + '" data-scr-sec="' + s.id + '" title="Jump to ' + esc(s.title) + '">' +
                (SEC_ICON[s.kind] || '•') + ' ' + esc(s.title) + '</button>');
        }
    }
    return '<div class="scr-cls-bar">' + pills.join('') + '</div>';
}

/** Full-width banner row introducing a logical script block. */
export function sectionHeaderHtml(sec: ScriptSectionView, colSpan: number): string {
    const meta: string[] = [];
    if (sec.condition && sec.condition !== 'else') meta.push('<code class="scr-sec-cond">' + esc(sec.condition) + '</code>');
    meta.push('<span class="scr-dim">' + sec.instructionCount + ' ins</span>');
    if (sec.exit) {
        meta.push(sec.exit.splitClean
            ? '<span class="scr-sec-ok" title="Preamble / departure / destination prep split cleanly">✓ clean split</span>'
            : '<span class="scr-sec-warn" title="Unknown pre-transition ops: ' + esc(sec.exit.unknownPreOps.join('; ')) + '">⚠ ' + sec.exit.unknownPreOps.length + ' unknown</span>');
        if (sec.exit.enterDirection != null) meta.push('<span class="scr-dim">dir=' + sec.exit.enterDirection + '</span>');
        if (sec.exit.selectorWrites.length) meta.push('<span class="scr-dim">[' + esc(sec.exit.selectorWrites.join(', ')) + ']</span>');
    }
    if (sec.init) {
        const checks = [sec.init.checksInAnimation ? 'IN_ANIMATION' : '', sec.init.checksChangeMusic ? 'CHANGE_MUSIC' : '', ...sec.init.selectorsRead].filter(Boolean);
        if (checks.length) meta.push('<span class="scr-dim">reads: ' + esc(checks.join(', ')) + '</span>');
        if (sec.init.missingInvariants.length) meta.push('<span class="scr-sec-warn" title="Cross-act invariants not explicitly written">missing: ' + esc(sec.init.missingInvariants.join(', ')) + '</span>');
    }
    return '<tr class="scr-sec-hdr scr-sec-' + esc(sec.kind) + '" data-sec-id="' + sec.id + '" title="' + esc(sec.summary) + '">' +
        '<td colspan="' + colSpan + '"><span class="scr-sec-badge">' + (SEC_ICON[sec.kind] || '•') + '</span> ' +
        '<span class="scr-sec-title">' + esc(sec.title) + '</span> ' + meta.join(' ') + '</td></tr>';
}

/** Map visible line indices to section headers (`headers`), block membership (`inKind`), and door-blocker addresses (`warn`). */
export function sectionMap<T>(
    sections: ScriptSectionView[] | null | undefined,
    lines: T[],
    isVisible: (line: T) => boolean,
): { headers: Record<number, ScriptSectionView>; inKind: Record<number, string>; warn: Record<number, true> } {
    const headers: Record<number, ScriptSectionView> = {};
    const inKind: Record<number, string> = {};
    const warn: Record<number, true> = {};
    if (!sections || !sections.length) return { headers, inKind, warn };
    for (const s of sections) {
        let first = -1;
        for (let i = Math.max(0, s.startLine); i <= Math.min(lines.length - 1, s.endLine); i++) {
            if (isVisible(lines[i])) { if (first < 0) first = i; inKind[i] = s.kind; }
        }
        if (first >= 0) headers[first] = s;
        for (const a of s.exit?.unknownAddrs ?? []) warn[a] = true;
    }
    return { headers, inKind, warn };
}
