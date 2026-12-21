// Ownership: the shared build button's markup — pure, safe in the host and the page. A split button: its
// label builds what is chosen, its caret opens the choices, one line each: what to make (Export ROM by
// default, an IPS or Asar patch, or Play in the emulator), where the game starts and the extras (on/off),
// both only when the tab offers them. Pick, then press the label: the popup has no build button of its own. Game-neutral: a game passes its own starts and extras (Evermore: play-start's
// PLAY_MENU). The page side (opening, picking, binding) is export-button.dom.ts; the host side
// src/core/roms/export.ts.

export type ExportTarget = 'play' | 'ips' | 'rom' | 'asm';
/** The targets that write a file (all but Play). */
export type FileTarget = Exclude<ExportTarget, 'play'>;
/** A target from a page's message: a file target, else Play. */
export const exportTargetOf = (raw: unknown): ExportTarget => (raw === 'ips' || raw === 'rom' || raw === 'asm' ? raw : 'play');
export const isFileTarget = (t: unknown): t is FileTarget => t === 'ips' || t === 'rom' || t === 'asm';
/** What the button builds until something else is picked. */
export const DEFAULT_TARGET: ExportTarget = 'rom';

export const EXPORT_LABEL: Record<ExportTarget, string> = { play: '▶ Play', ips: 'Export IPS', rom: 'Export ROM', asm: 'Export Asar' };
export const EXPORT_ITEMS: [ExportTarget, string, string][] = [
    ['rom', 'Export ROM', 'Build the ROM, save it in the Everscript exports folder, and open it'],
    ['ips', 'Export IPS patch', 'Build the ROM, save an IPS patch against your ROM in the Everscript exports folder, and open it'],
    ['asm', 'Export Asar patch', 'Build the ROM and write it as a readable Asar patch against your ROM: the hooks, the new code from its source, the tables, each with what it does'],
    ['play', '▶ Play in emulator', 'Build the ROM and start it in the emulator panel'],
];

/** A start a tab offers: its id, its name, and one line about it (the tooltip). */
export interface ExportStart { id: string; name: string; tip?: string }
/** An extra a tab offers: on unless `off`; under its own heading when it names a `group` (else under Extras). */
export interface ExportExtra { id: string; name: string; tip?: string; off?: boolean; group?: string }
/** Everything the popup was set to when the build button was pressed: `extras` by id. */
export interface ExportPick { target: ExportTarget; start?: string; extras?: Record<string, boolean> }
export interface ExportOptions {
    /** What gets built, shown on the button. */
    tip?: string;
    disabled?: boolean;
    /** The choices now (the page keeps them per button). */
    pick?: Partial<ExportPick>;
    /** Where the game may start; the first is the default. None: the row is not shown. */
    starts?: readonly ExportStart[];
    /** On/off choices: none, the row is not shown. */
    extras?: readonly ExportExtra[];
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/** The choices `opts` leads to: the given ones where valid, the defaults otherwise. */
export function exportPick(opts: ExportOptions): ExportPick {
    const p = opts.pick ?? {}, target = EXPORT_ITEMS.some((i) => i[0] === p.target) ? p.target! : DEFAULT_TARGET;
    const starts = opts.starts ?? [], extras = opts.extras ?? [];
    return {
        target,
        ...(starts.length ? { start: starts.some((s) => s.id === p.start) ? p.start : starts[0].id } : {}),
        ...(extras.length ? { extras: Object.fromEntries(extras.map((e) => [e.id, p.extras?.[e.id] ?? !e.off])) } : {}),
    };
}

/** One line of a group: a radio or a checkbox and its name; what it means is the tooltip. */
function option(type: 'radio' | 'checkbox', name: string, attr: string, value: string, on: boolean, title: string, tip: string): string {
    return `<label class="ui-export-opt"${tip ? ` title="${esc(tip)}"` : ''}><input type="${type}" name="${esc(name)}" ${attr}="${esc(value)}"${on ? ' checked' : ''}>${esc(title)}</label>`;
}

/** The button for `id` (unique in the page) and its popup; `opts.tip` (what gets built) is its tooltip. */
export function exportButtonHtml(id: string, opts: ExportOptions = {}): string {
    const pick = exportPick(opts), dis = opts.disabled ? ' disabled' : '';
    const group = (title: string, body: string) => `<fieldset class="ui-export-group"><legend class="ui-export-h">${esc(title)}</legend>${body}</fieldset>`;
    const outputs = EXPORT_ITEMS.map(([k, label, tip]) => option('radio', `ui-export-target-${id}`, 'data-ui-export-target', k, k === pick.target, label, tip)).join('');
    const starts = (opts.starts ?? []).map((s) => option('radio', `ui-export-start-${id}`, 'data-ui-export-start', s.id, s.id === pick.start, s.name, s.tip ?? '')).join('');
    const extra = (e: ExportExtra) => option('checkbox', `ui-export-extra-${id}-${e.id}`, 'data-ui-export-extra', e.id, !!pick.extras?.[e.id], e.name, e.tip ?? '');
    const all = opts.extras ?? [], extras = all.filter((e) => !e.group).map(extra).join('');
    const headings = [...new Set(all.map((e) => e.group).filter((g): g is string => !!g))];
    const grouped = headings.map((g) => group(g, all.filter((e) => e.group === g).map(extra).join(''))).join('');
    return `<span class="ui-export" data-ui-export="${esc(id)}">` +
        `<button type="button" class="ui-export-main" id="${esc(id)}" data-ui-export-go="${esc(id)}" title="${esc(opts.tip ?? '')}"${dis}>` +
        `<span class="ui-export-label">${esc(EXPORT_LABEL[pick.target])}</span></button>` +
        `<button type="button" class="ui-export-caret" data-ui-export-menu="${esc(id)}" aria-haspopup="dialog" aria-expanded="false" aria-label="What to build" title="What to build: the output, the start, the extras"${dis}>▾</button>` +
        `<span class="ui-export-panel" role="dialog" aria-label="Build" hidden>` +
        group('Make', outputs) + (starts ? group('Start in', starts) : '') + (extras ? group('Extras', extras) : '') + grouped +
        `</span></span>`;
}

/** What a finished target is called in a note. */
export const exportDoneText = (t: ExportTarget): string => (t === 'ips' ? 'Exported the IPS patch' : t === 'rom' ? 'Exported the ROM' : t === 'asm' ? 'Exported the Asar patch' : 'Playing');
