// Ownership: shared character picker markup — pure (safe in Node and browser).
// Used by the Characters tab's left rail (list layout) and the Party tab's Character inspector (grid layout).
// Browser state, index-ordered sorting, filtering, and delegated events live in character-picker.dom.ts.

import { uiIconSvg } from './icons';
import { escHtml } from './palette-picker';

export type CharacterFilter = 'all' | 'enemies' | 'npcs' | 'heroes';
export type CharacterCategory = 'hero' | 'enemy' | 'npc';
export type CharacterLayout = 'list' | 'grid';

export interface CharacterItem {
    id: string;
    index: number;
    indexLabel: string;
    name: string;
    category: CharacterCategory;
    thumbs: (string | null)[];
    tip?: string;
    tag?: string;
    searchText?: string;
    dim?: boolean;
}

export interface CharacterPickerIds {
    search?: string;
    filters?: string;
    list?: string;
}

const idAttr = (id?: string): string => (id ? ` id="${escHtml(id)}"` : '');

export const CHARACTER_FILTERS: readonly { id: CharacterFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'enemies', label: 'Enemies' },
    { id: 'npcs', label: 'NPCs' },
    { id: 'heroes', label: 'Heroes' },
];

/** Scaffold HTML for the shared character picker: search input, optional reset icon button, category chips, and list/grid container. */
export function characterPickerHtml(opts: { ids?: CharacterPickerIds; layout?: CharacterLayout; placeholder?: string; showReset?: boolean; resetTip?: string } = {}): string {
    const ids = opts.ids ?? {};
    const layout = opts.layout ?? 'list';
    const placeholder = opts.placeholder ?? 'Filter by name or #index…';
    const resetTip = opts.resetTip ?? 'Reset to default';
    const resetBtn = opts.showReset
        ? `<button type="button" class="ui-char-reset" data-ui-char="reset" aria-label="${escHtml(resetTip)}" title="${escHtml(resetTip)}" disabled>${uiIconSvg('refresh')}</button>`
        : '';
    return `<div class="ui-char-picker ui-char-${layout}" data-ui-char-layout="${layout}">` +
        `<div class="ui-char-search-wrap">` +
        `<input type="text" class="ui-char-search" data-ui-char="search"${idAttr(ids.search)} placeholder="${escHtml(placeholder)}" aria-label="Filter characters" autocomplete="off" spellcheck="false">` +
        resetBtn +
        `</div>` +
        `<div class="ui-char-filters" role="group" aria-label="Character filter" data-ui-char="filters"${idAttr(ids.filters)}>` +
        CHARACTER_FILTERS.map((f, i) =>
            `<button type="button" class="ui-char-chip${i === 0 ? ' is-sel' : ''}" data-ui-char-filter="${f.id}" aria-pressed="${i === 0}">${f.label}</button>`).join('') +
        `</div>` +
        `<div class="ui-char-items" data-ui-char="list"${idAttr(ids.list)}></div>` +
        `</div>`;
}
