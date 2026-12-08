// Ownership: the shared Export button's markup — pure, safe in the host and the page. The page side
// (picking, the menu, binding) is export-button.dom.ts; the host side src/core/roms/export.ts.

export type ExportTarget = 'play' | 'ips' | 'rom';

export const EXPORT_LABEL: Record<ExportTarget, string> = { play: '▶ Play', ips: 'Export IPS', rom: 'Export ROM' };
export const EXPORT_ITEMS: [ExportTarget, string, string][] = [
    ['play', '▶ Play in emulator', 'Build the ROM and start it in the emulator panel'],
    ['ips', 'Export IPS patch', 'Build the ROM, save an IPS patch against your ROM in the Everscript exports folder, and open it'],
    ['rom', 'Export ROM', 'Build the ROM, save it in the Everscript exports folder, and open it'],
];

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/** The split button for `id` (unique in the page): the main part runs `target`, the ▾ menu picks another. `tip` says what gets built. */
export function exportButtonHtml(id: string, opts: { tip?: string; disabled?: boolean; target?: ExportTarget } = {}): string {
    const t = opts.target ?? 'play';
    const dis = opts.disabled ? ' disabled' : '';
    const tip = (opts.tip ? opts.tip + '\n' : '') + (EXPORT_ITEMS.find((i) => i[0] === t)?.[2] ?? '');
    return `<span class="ui-export" data-ui-export="${esc(id)}">` +
        `<button type="button" class="ui-export-main" id="${esc(id)}" data-ui-export-go="${esc(id)}" title="${esc(tip)}"${dis}>${esc(EXPORT_LABEL[t])}</button>` +
        `<button type="button" class="ui-export-caret" data-ui-export-menu="${esc(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="more ways to export" title="Choose what the button does: play, export an IPS patch or export the ROM"${dis}>▾</button>` +
        `<span class="ui-export-menu" role="menu" hidden>` +
        EXPORT_ITEMS.map(([k, label, itemTip]) => `<button type="button" role="menuitem" class="ui-export-item${k === t ? ' is-current' : ''}" data-ui-export-pick="${k}" title="${esc(itemTip)}">${esc(label)}</button>`).join('') +
        `</span></span>`;
}

/** What a finished target is called in a note. */
export const exportDoneText = (t: ExportTarget): string => (t === 'ips' ? 'Exported the IPS patch' : t === 'rom' ? 'Exported the ROM' : 'Playing');
