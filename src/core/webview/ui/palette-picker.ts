// Ownership: shared palette picker markup and BGR555 conversion — pure (safe in Node and browser).
// Used by the Characters tab's Palettes pane and the Party tab's character color editor.
// Browser state, indexed-sprite recoloring, and event binding live in palette-picker.dom.ts.

import { uiIconSvg } from './icons';

export interface PaletteItem {
    id: string;
    index: number;
    addrHex: string;
    label: string;
    tip: string;
    png?: string;
    colors: number[];
    isDefault?: boolean;
}

/** 4bpp packed indexed sprite pixels (2 pixels per byte: low nibble even, high nibble odd), base64-encoded. */
export interface IndexedSprite {
    w: number;
    h: number;
    px: string;
}

export interface PalettePickerIds {
    filterGroup?: string;
    btnDefault?: string;
    btnAll?: string;
    btnOwn?: string;
    status?: string;
    grid?: string;
    swatches?: string;
    search?: string;
}

export const escHtml = (s: unknown): string =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/** BGR555 word to `#rrggbb` hex, matching `bgr555` in platform/snes/tiles.ts. */
export const bgrToHex = (c: number): string =>
    '#' + [c & 31, (c >> 5) & 31, (c >> 10) & 31].map((x) => ((x << 3) | (x >> 2)).toString(16).padStart(2, '0')).join('');

/** `#rrggbb` hex to BGR555 word. */
export const hexToBgr = (hex: string): number => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 19) & 31) | (((n >> 11) & 31) << 5) | (((n >> 3) & 31) << 10);
};

const idAttr = (id?: string): string => (id ? ` id="${escHtml(id)}"` : '');

/** Scaffold HTML for the shared palette picker: manual color swatches, filter/search/reset bar, and thumbnail grid. */
export function palettePickerHtml(opts: { ids?: PalettePickerIds; swatchTip?: string } = {}): string {
    const ids = opts.ids ?? {};
    const tip = opts.swatchTip ? ` title="${escHtml(opts.swatchTip)}"` : '';
    return `<div class="ui-pal-picker">` +
        `<div class="ui-pal-swatches" data-ui-pal="swatches"${idAttr(ids.swatches)}${tip}></div>` +
        `<div class="ui-pal-bar">` +
        `<div class="ui-pal-seg" role="group" aria-label="Palette filter" data-ui-pal="filter-group"${idAttr(ids.filterGroup)}>` +
        `<button type="button" class="ui-pal-seg-btn is-sel" data-ui-pal-filter="default"${idAttr(ids.btnDefault)}>Default</button>` +
        `<button type="button" class="ui-pal-seg-btn" data-ui-pal-filter="all"${idAttr(ids.btnAll)}>All</button>` +
        `</div>` +
        `<input type="text" class="ui-pal-search" data-ui-pal="search"${idAttr(ids.search)} placeholder="Filter palettes…" aria-label="Filter palettes" autocomplete="off" spellcheck="false">` +
        `<button type="button" class="ui-pal-reset" data-ui-pal="reset"${idAttr(ids.btnOwn)} aria-label="Reset colors to default" title="Reset colors to default">${uiIconSvg('refresh')}</button>` +
        `</div>` +
        `<div class="ui-pal-status" data-ui-pal="status"${idAttr(ids.status)}></div>` +
        `<div class="ui-pal-grid" data-ui-pal="grid"${idAttr(ids.grid)}></div>` +
        `</div>`;
}
