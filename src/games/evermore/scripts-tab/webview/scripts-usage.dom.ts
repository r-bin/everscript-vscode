// Ownership: pure HTML builders for script-reason summary bars and per-line usage tags in the
// Scripts tab (re-exported by scripts-listing.dom.ts into global ScriptsListing).

export interface LineUsageView { category: string; label: string; detail: string; doorPhase?: string }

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

/** Compact summary bar for a script's inferred purpose, entry guards, door-split status, and enter invariants. */
export function classificationHtml(cls: ScriptClassificationSummary | null | undefined): string {
    if (!cls) return '';
    const pills: string[] = [];
    const role = REASON_ROLE[cls.reason] || '';
    const roleCls = role ? ' scr-role-' + role : '';
    const ev = cls.evidence.join('; ');
    pills.push('<span class="scr-cls-tag scr-cls-reason' + roleCls + '" title="' + esc(ev + ' (' + cls.confidence + ' confidence)') + '">' +
        esc(cls.label) + ' <span class="scr-dim">' + esc(cls.confidence) + '</span></span>');

    if (cls.guards.characterGate) {
        pills.push('<span class="scr-cls-tag" title="Character gate">' + esc(cls.guards.characterGate) + '</span>');
    }
    if (cls.guards.alreadyTakenFlag) {
        pills.push('<span class="scr-cls-tag" title="Already-taken flag">taken: ' + esc(cls.guards.alreadyTakenFlag) + '</span>');
    }
    if (cls.guards.selectorGates.length) {
        pills.push('<span class="scr-cls-tag" title="Selector gates: ' + esc(cls.guards.selectorGates.join(', ')) + '">' +
            'sel: ' + esc(cls.guards.selectorGates.slice(0, 2).join(', ')) + (cls.guards.selectorGates.length > 2 ? '…' : '') + '</span>');
    }
    if (cls.guards.storyFlagGates.length) {
        pills.push('<span class="scr-cls-tag" title="Story flag gates: ' + esc(cls.guards.storyFlagGates.join(', ')) + '">' +
            cls.guards.storyFlagGates.length + ' flag gate' + (cls.guards.storyFlagGates.length > 1 ? 's' : '') + '</span>');
    }

    if (cls.exitSplit) {
        const es = cls.exitSplit;
        if (es.clean) {
            pills.push('<span class="scr-cls-tag scr-cls-ok" title="All ' + es.paths + ' exit path(s) decompose cleanly into preamble / departure / destination prep">✓ clean door split</span>');
        } else {
            pills.push('<span class="scr-cls-tag scr-cls-warn" title="Unknown pre-transition ops: ' + esc(es.unknownPreOps.join('; ')) + '">' +
                '⚠ ' + es.unknownPreOps.length + ' unknown pre-op' + (es.unknownPreOps.length > 1 ? 's' : '') + '</span>');
        }
        if (es.enterDirection != null) {
            pills.push('<span class="scr-cls-tag" title="TRANSITION_ENTER_DIRECTION">dir=' + es.enterDirection + '</span>');
        }
        if (es.selectorWrites.length) {
            pills.push('<span class="scr-cls-tag" title="Handshake selectors written">' + esc(es.selectorWrites.join(', ')) + '</span>');
        }
    }

    if (cls.enterAudit) {
        const ea = cls.enterAudit;
        const checks = [ea.checksInAnimation ? 'IN_ANIMATION' : '', ea.checksChangeMusic ? 'CHANGE_MUSIC' : '', ...ea.selectorsRead].filter(Boolean);
        if (checks.length) {
            pills.push('<span class="scr-cls-tag" title="Transition handshakes read on room entry">reads: ' + esc(checks.join(', ')) + '</span>');
        }
        if (ea.missingInvariants.length) {
            pills.push('<span class="scr-cls-tag scr-cls-warn" title="Cross-act invariants not explicitly written in this enter script">missing: ' + esc(ea.missingInvariants.join(', ')) + '</span>');
        } else {
            pills.push('<span class="scr-cls-tag scr-cls-ok" title="Sets dog breed, currency, pacified, palette, and music volume">✓ invariants ok</span>');
        }
    }

    if (cls.memory.handshakes.length && !cls.exitSplit) {
        pills.push('<span class="scr-cls-tag" title="Handshake RAM writes">' + esc(cls.memory.handshakes.join(', ')) + '</span>');
    }
    if (cls.memory.objectsMutated.length) {
        pills.push('<span class="scr-cls-tag" title="Room objects mutated: ' + esc(cls.memory.objectsMutated.join(', ')) + '">' +
            cls.memory.objectsMutated.length + ' obj' + (cls.memory.objectsMutated.length > 1 ? 's' : '') + '</span>');
    }

    return '<div class="scr-cls-bar">' + pills.join('') + '</div>';
}

const QUIET_CATEGORIES = new Set(['flow', 'temp']);

/** Per-row usage pill cell (`<td class="scr-u">…</td>`); empty string when the Usage toggle is off. */
export function usageCellHtml(usage: LineUsageView | null | undefined, show: boolean): string {
    if (!show) return '';
    if (!usage || (QUIET_CATEGORIES.has(usage.category) && (!usage.doorPhase || usage.doorPhase === 'source_preamble'))) {
        return '<td class="scr-u"></td>';
    }
    return '<td class="scr-u"><span class="scr-usage scr-u-' + esc(usage.category) + '" title="' + esc(usage.detail) + '">' + esc(usage.label) + '</span></td>';
}

/** Optional warning row class when a line blocks clean door-transition decomposition. */
export function usageRowClass(usage: LineUsageView | null | undefined, show: boolean): string {
    return show && usage && usage.category === 'unknown_pre_op' ? ' scr-u-warn' : '';
}
