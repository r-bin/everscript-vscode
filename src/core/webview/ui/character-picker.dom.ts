// Ownership: browser side of the shared character picker (character-picker.ts) — index-ordered
// list/grid rendering, search + category filters, and delegated events.
// Safe with repeated renders (idempotent dataset guard, per-root state in a WeakMap).

import { escHtml } from './palette-picker';
import { characterPickerHtml } from './character-picker';
import type { CharacterCategory, CharacterFilter, CharacterItem, CharacterLayout, CharacterPickerIds } from './character-picker';

export { characterPickerHtml };
export type { CharacterCategory, CharacterFilter, CharacterItem, CharacterLayout, CharacterPickerIds };

export interface CharacterPickerOptions {
    items: readonly CharacterItem[];
    selectedId?: string | null;
    layout?: CharacterLayout;
    filter?: CharacterFilter;
    query?: string;
    ids?: CharacterPickerIds;
    placeholder?: string;
    emptyText?: string;
    noItemsText?: string;
    canReset?: boolean;
    resetTip?: string;
    onPick?: (item: CharacterItem) => void;
    onReset?: () => void;
    onFilterChange?: (filter: CharacterFilter) => void;
    onQueryChange?: (query: string) => void;
}

interface RootState {
    filter: CharacterFilter;
    query: string;
    opts: CharacterPickerOptions;
    shown: CharacterItem[];
}

const ROOT_STATE = new WeakMap<HTMLElement, RootState>();
const CLICK_KEYS = ['uiCharFilter', 'uiCharItem', 'uiChar'] as const;

function findTarget(el: Element | null, root: HTMLElement): HTMLElement | null {
    for (let n: Node | null = el; n && n !== root; n = n.parentNode) {
        if (!(n instanceof HTMLElement)) continue;
        for (const k of CLICK_KEYS) if (n.dataset[k] !== undefined) return n;
    }
    return null;
}

function bindRoot(root: HTMLElement): void {
    if (root.dataset.uiCharBound) return;
    root.dataset.uiCharBound = '1';

    root.addEventListener('click', (ev) => {
        const st = ROOT_STATE.get(root);
        const t = findTarget(ev.target as Element, root);
        if (!st || !t) return;
        const d = t.dataset;
        if (d.uiCharFilter === 'all' || d.uiCharFilter === 'enemies' || d.uiCharFilter === 'npcs' || d.uiCharFilter === 'heroes') {
            if (st.filter === d.uiCharFilter) return;
            st.filter = d.uiCharFilter;
            st.opts.onFilterChange?.(st.filter);
            renderCharacterPicker(root, { ...st.opts, filter: st.filter, query: st.query });
        } else if (d.uiCharItem !== undefined) {
            const item = st.shown[Number(d.uiCharItem)];
            if (item) st.opts.onPick?.(item);
        } else if (d.uiChar === 'reset') {
            st.opts.onReset?.();
        }
    });

    root.addEventListener('input', (ev) => {
        const t = ev.target;
        const st = ROOT_STATE.get(root);
        if (!st || !(t instanceof HTMLInputElement) || t.dataset.uiChar !== 'search') return;
        st.query = t.value;
        st.opts.onQueryChange?.(st.query);
        renderItemsOnly(root, st);
    });
}

function matchesFilter(item: CharacterItem, filter: CharacterFilter): boolean {
    if (filter === 'enemies') return item.category === 'enemy';
    if (filter === 'npcs') return item.category === 'npc';
    if (filter === 'heroes') return item.category === 'hero';
    return true;
}

function matchesQuery(item: CharacterItem, rawQuery: string): boolean {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return true;
    const bare = q.replace(/^#/, '');
    if (item.name.toLowerCase().includes(q)) return true;
    if (item.indexLabel.toLowerCase().includes(q) || String(Math.floor(item.index)) === bare) return true;
    return !!(item.searchText && item.searchText.toLowerCase().includes(q));
}

function renderItemsOnly(root: HTMLElement, st: RootState): void {
    const opts = st.opts;
    const list = root.querySelector<HTMLElement>('[data-ui-char="list"]');
    if (!list) return;
    const scroll = list.scrollTop;
    const sorted = [...opts.items].sort((a, b) => a.index - b.index);
    if (!sorted.length) {
        st.shown = [];
        list.innerHTML = `<div class="ui-char-empty">${escHtml(opts.noItemsText ?? 'No characters available.')}</div>`;
        return;
    }

    st.shown = sorted.filter((item) => matchesFilter(item, st.filter) && matchesQuery(item, st.query));
    if (!st.shown.length) {
        list.innerHTML = `<div class="ui-char-empty">${escHtml(opts.emptyText ?? 'No characters match.')}</div>`;
        return;
    }

    const layout = opts.layout ?? (root.querySelector<HTMLElement>('[data-ui-char-layout]')?.dataset.uiCharLayout as CharacterLayout) ?? 'list';
    if (layout === 'grid') {
        list.innerHTML = st.shown.map((item, idx) => {
            const sel = opts.selectedId != null && item.id === opts.selectedId;
            const src = item.thumbs[0] || item.thumbs[1] || '';
            const img = src ? `<img src="${src}" alt="">` : '<span class="ui-char-none">?</span>';
            return `<button type="button" class="ui-char-tile${sel ? ' is-sel' : ''}${item.dim ? ' is-dim' : ''}" data-ui-char-item="${idx}" data-ui-char-id="${escHtml(item.id)}" aria-pressed="${sel}" title="${escHtml(item.tip ?? `${item.name} ${item.indexLabel}`)}">` +
                `<span class="ui-char-pic">${img}</span>` +
                `<span class="ui-char-idx">${escHtml(item.indexLabel)}</span>` +
                `<span class="ui-char-name">${escHtml(item.name)}</span>` +
                `</button>`;
        }).join('');
    } else {
        list.innerHTML = st.shown.map((item, idx) => {
            const sel = opts.selectedId != null && item.id === opts.selectedId;
            const thumbs = item.thumbs.map((src) => `<span class="ui-char-thumb">${src ? `<img src="${src}" alt="">` : ''}</span>`).join('');
            const tag = item.tag ? `<span class="ui-char-tag">${escHtml(item.tag)}</span>` : '';
            return `<button type="button" class="ui-char-row${sel ? ' is-sel' : ''}${item.dim ? ' is-dim' : ''}" data-ui-char-item="${idx}" data-ui-char-id="${escHtml(item.id)}" aria-pressed="${sel}" title="${escHtml(item.tip ?? `${item.name} ${item.indexLabel}`)}">` +
                `<span class="ui-char-thumbs">${thumbs}</span>` +
                `<span class="ui-char-text"><span class="ui-char-name">${escHtml(item.name)}${tag}</span><span class="ui-char-idx">${escHtml(item.indexLabel)}</span></span>` +
                `</button>`;
        }).join('');
    }
    list.scrollTop = scroll;
}

/**
 * Mounts or updates the shared index-ordered character picker inside `root`.
 * Keeps the active search `<input>` intact so typing never loses focus.
 */
export function renderCharacterPicker(root: HTMLElement, opts: CharacterPickerOptions): void {
    if (!root) return;
    bindRoot(root);
    const layout = opts.layout ?? 'list';
    if (!root.querySelector('[data-ui-char="list"]')) {
        root.innerHTML = characterPickerHtml({ ids: opts.ids, layout, placeholder: opts.placeholder, showReset: !!opts.onReset, resetTip: opts.resetTip });
    } else {
        const wrap = root.querySelector<HTMLElement>('.ui-char-picker');
        if (wrap) {
            wrap.classList.toggle('ui-char-list', layout === 'list');
            wrap.classList.toggle('ui-char-grid', layout === 'grid');
            wrap.dataset.uiCharLayout = layout;
        }
    }

    const prev = ROOT_STATE.get(root);
    const st: RootState = {
        filter: opts.filter ?? prev?.filter ?? 'all',
        query: opts.query ?? prev?.query ?? '',
        opts,
        shown: [],
    };
    ROOT_STATE.set(root, st);

    const search = root.querySelector<HTMLInputElement>('[data-ui-char="search"]');
    if (search && document.activeElement !== search && search.value !== st.query) search.value = st.query;

    const resetBtn = root.querySelector<HTMLButtonElement>('[data-ui-char="reset"]');
    if (resetBtn) {
        resetBtn.disabled = !opts.canReset;
        if (opts.resetTip) {
            resetBtn.title = opts.resetTip;
            resetBtn.setAttribute('aria-label', opts.resetTip);
        }
    }

    const allBtn = root.querySelector<HTMLButtonElement>('[data-ui-char-filter="all"]');
    if (allBtn) allBtn.textContent = opts.items.length ? `All (${opts.items.length})` : 'All';

    root.querySelectorAll<HTMLButtonElement>('[data-ui-char-filter]').forEach((btn) => {
        const active = btn.dataset.uiCharFilter === st.filter;
        btn.classList.toggle('is-sel', active);
        btn.setAttribute('aria-pressed', String(active));
    });

    renderItemsOnly(root, st);
}

/** Updates only the `.is-sel` state without rebuilding items (smooth selection in long lists). */
export function selectCharacterPickerItem(root: HTMLElement, selectedId: string | null): void {
    const st = ROOT_STATE.get(root);
    if (st) st.opts = { ...st.opts, selectedId };
    root.querySelectorAll<HTMLElement>('[data-ui-char-id]').forEach((el) => {
        const sel = selectedId != null && el.dataset.uiCharId === selectedId;
        el.classList.toggle('is-sel', sel);
        el.setAttribute('aria-pressed', String(sel));
    });
}
