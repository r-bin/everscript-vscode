// Ownership: browser side of the shared palette picker (palette-picker.ts) — manual BGR555 swatch
// editing, indexed sprite recoloring, filtering, and delegated events.
// Safe with repeated renders (idempotent dataset guard, per-root state in a WeakMap).

import { uiIconSvg } from './icons';
import { bgrToHex, escHtml, hexToBgr, palettePickerHtml } from './palette-picker';
import type { IndexedSprite, PaletteItem, PalettePickerIds } from './palette-picker';

export { bgrToHex, hexToBgr, palettePickerHtml };
export type { IndexedSprite, PaletteItem, PalettePickerIds };

export interface PalettePickerOptions {
    items: readonly PaletteItem[];
    selectedId?: string | null;
    colors: readonly number[];
    editableCount?: number;
    baseColors?: readonly number[];
    sprite?: IndexedSprite | null;
    hasCustom?: boolean;
    filter?: 'default' | 'all';
    query?: string;
    swatchTip?: string;
    editableLabel?: string;
    lockedLabel?: string;
    lockedTip?: string;
    ids?: PalettePickerIds;
    emptyText?: string;
    onPickPalette?: (item: PaletteItem) => void;
    onChangeColors?: (colors: number[], commit: boolean) => void;
    onReset?: () => void;
    onFilterChange?: (filter: 'default' | 'all') => void;
    onQueryChange?: (query: string) => void;
}

interface RootState {
    filter: 'default' | 'all';
    query: string;
    opts: PalettePickerOptions;
    shown: PaletteItem[];
}

const ROOT_STATE = new WeakMap<HTMLElement, RootState>();
const SPRITE_CACHE = new Map<string, string>();
const SPRITE_CACHE_LIMIT = 2000;

const bgrToRgb = (c: number): [number, number, number] => {
    const r = ((c & 31) << 3) | ((c & 31) >> 2);
    const g = (((c >> 5) & 31) << 3) | (((c >> 5) & 31) >> 2);
    const b = (((c >> 10) & 31) << 3) | (((c >> 10) & 31) >> 2);
    return [r, g, b];
};

/**
 * Renders a 4bpp packed `IndexedSprite` using `colors` (indices `1..editableCount`) and optional
 * `baseColors` (indices `editableCount+1..15`), returning a PNG data URI. Cached.
 */
export function renderIndexedSprite(
    sprite: IndexedSprite,
    colors: readonly number[],
    baseColors?: readonly number[],
    editableCount = colors.length,
): string {
    if (!sprite.w || !sprite.h || !sprite.px) return '';
    const pal: [number, number, number][] = [[0, 0, 0]];
    for (let i = 0; i < 15; i++) {
        const c = i < editableCount ? (colors[i] ?? baseColors?.[i] ?? 0) : (baseColors?.[i] ?? colors[i] ?? 0);
        pal.push(bgrToRgb(c));
    }
    const key = `${sprite.w}x${sprite.h}|${sprite.px}|${pal.map((p) => p.join(',')).join(';')}`;
    const hit = SPRITE_CACHE.get(key);
    if (hit) return hit;

    const raw = atob(sprite.px);
    const canvas = document.createElement('canvas');
    canvas.width = sprite.w;
    canvas.height = sprite.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const img = ctx.createImageData(sprite.w, sprite.h);
    const out = img.data;
    const total = sprite.w * sprite.h;
    for (let i = 0; i < total; i++) {
        const byte = raw.charCodeAt(i >> 1) || 0;
        const idx = (i & 1) ? (byte >> 4) & 15 : byte & 15;
        if (idx <= 0) continue;
        const [r, g, b] = pal[idx];
        const o = i * 4;
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const uri = canvas.toDataURL();
    if (SPRITE_CACHE.size >= SPRITE_CACHE_LIMIT) SPRITE_CACHE.clear();
    SPRITE_CACHE.set(key, uri);
    return uri;
}

const CLICK_KEYS = ['uiPalFilter', 'uiPalTile', 'uiPal'] as const;
function findTarget(el: Element | null, root: HTMLElement): HTMLElement | null {
    for (let n: Node | null = el; n && n !== root; n = n.parentNode) {
        if (!(n instanceof HTMLElement)) continue;
        for (const k of CLICK_KEYS) if (n.dataset[k] !== undefined) return n;
    }
    return null;
}

function bindRoot(root: HTMLElement): void {
    if (root.dataset.uiPalBound) return;
    root.dataset.uiPalBound = '1';

    root.addEventListener('click', (ev) => {
        const st = ROOT_STATE.get(root);
        const t = findTarget(ev.target as Element, root);
        if (!st || !t) return;
        const d = t.dataset;
        if (d.uiPalFilter === 'default' || d.uiPalFilter === 'all') {
            if (st.filter === d.uiPalFilter) return;
            st.filter = d.uiPalFilter;
            st.opts.onFilterChange?.(st.filter);
            renderPalettePicker(root, { ...st.opts, filter: st.filter, query: st.query });
        } else if (d.uiPal === 'reset') {
            st.opts.onReset?.();
        } else if (d.uiPalTile !== undefined) {
            const item = st.shown[Number(d.uiPalTile)];
            if (item) st.opts.onPickPalette?.(item);
        }
    });

    const emitColor = (t: HTMLInputElement, commit: boolean) => {
        const st = ROOT_STATE.get(root);
        if (!st || t.dataset.uiPalSwatch === undefined) return;
        const idx = Number(t.dataset.uiPalSwatch);
        const count = st.opts.editableCount ?? st.opts.colors.length;
        const next = Array.from({ length: count }, (_, i) => st.opts.colors[i] ?? 0);
        next[idx] = hexToBgr(t.value);
        st.opts = { ...st.opts, colors: next };
        st.opts.onChangeColors?.(next, commit);
    };

    root.addEventListener('input', (ev) => {
        const t = ev.target;
        const st = ROOT_STATE.get(root);
        if (!st || !(t instanceof HTMLInputElement)) return;
        if (t.dataset.uiPal === 'search') {
            st.query = t.value;
            st.opts.onQueryChange?.(st.query);
            renderGridOnly(root, st);
        } else if (t.dataset.uiPalSwatch !== undefined) {
            emitColor(t, false);
        }
    });

    root.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLInputElement && t.dataset.uiPalSwatch !== undefined) emitColor(t, true);
    });
}

function renderGridOnly(root: HTMLElement, st: RootState): void {
    const opts = st.opts;
    const grid = root.querySelector<HTMLElement>('[data-ui-pal="grid"]');
    const status = root.querySelector<HTMLElement>('[data-ui-pal="status"]');
    if (!grid) return;
    const scroll = grid.scrollTop;

    const defaults = opts.items.filter((p) => p.isDefault);
    let base = st.filter === 'default' && defaults.length ? defaults : opts.items;
    const q = st.query.trim().toLowerCase();
    if (q) {
        base = base.filter((p) =>
            p.label.toLowerCase().includes(q)
            || p.tip.toLowerCase().includes(q)
            || p.addrHex.toLowerCase().includes(q)
            || ('#' + p.index).includes(q));
    }
    st.shown = [...base];

    if (status) {
        status.textContent = st.shown.length
            ? `${st.shown.length} palette${st.shown.length === 1 ? '' : 's'}`
            : (opts.emptyText ?? 'No palettes match.');
    }

    const count = opts.editableCount ?? opts.colors.length;
    grid.innerHTML = st.shown.map((p, idx) => {
        const sel = opts.selectedId != null && p.id === opts.selectedId;
        const uri = p.png ?? (opts.sprite ? renderIndexedSprite(opts.sprite, p.colors, opts.baseColors ?? p.colors, count) : '');
        const img = uri ? `<img src="${uri}" alt="">` : '';
        return `<button type="button" class="ui-pal-tile${sel ? ' is-sel' : ''}" data-ui-pal-tile="${idx}" aria-pressed="${sel}" title="${escHtml(p.tip)}">` +
            img +
            `<span class="ui-pal-idx">#${p.index}</span>` +
            `<span class="ui-pal-name">${escHtml(p.label)}</span>` +
            `</button>`;
    }).join('');
    grid.scrollTop = scroll;
}

/**
 * Mounts or updates the shared palette picker inside `root`. Preserves active `<input type="color">`
 * and search `<input>` elements in place so dragging a color or typing never loses focus.
 */
export function renderPalettePicker(root: HTMLElement, opts: PalettePickerOptions): void {
    if (!root) return;
    bindRoot(root);
    if (!root.querySelector('[data-ui-pal="grid"]')) {
        root.innerHTML = palettePickerHtml({ ids: opts.ids, swatchTip: opts.swatchTip });
    }
    const prev = ROOT_STATE.get(root);
    const st: RootState = {
        filter: opts.filter ?? prev?.filter ?? 'default',
        query: opts.query ?? prev?.query ?? '',
        opts,
        shown: [],
    };
    ROOT_STATE.set(root, st);

    const swatchesEl = root.querySelector<HTMLElement>('[data-ui-pal="swatches"]');
    const count = opts.editableCount ?? opts.colors.length;
    const totalCount = Math.max(count, opts.baseColors?.length ?? count);
    const lockedCount = totalCount - count;
    if (swatchesEl) {
        if (opts.swatchTip) swatchesEl.title = opts.swatchTip;
        swatchesEl.classList.toggle('has-locked', lockedCount > 0);
        const existing = swatchesEl.querySelectorAll<HTMLInputElement>('input[data-ui-pal-swatch]');
        const existingLocked = swatchesEl.querySelectorAll<HTMLInputElement>('input.ui-pal-swatch-locked');
        if (existing.length === count && existingLocked.length === lockedCount) {
            existing.forEach((inp, i) => {
                if (document.activeElement !== inp) inp.value = bgrToHex(opts.colors[i] ?? 0);
            });
            existingLocked.forEach((inp, idx) => {
                inp.value = bgrToHex(opts.baseColors?.[count + idx] ?? 0);
            });
            const edHead = swatchesEl.querySelector<HTMLElement>('[data-ui-pal-group="editable"] .ui-pal-group-h');
            if (edHead) edHead.textContent = opts.editableLabel ?? `Editable (1–${count})`;
            const lkHead = swatchesEl.querySelector<HTMLElement>('[data-ui-pal-group="locked"] .ui-pal-group-h span');
            if (lkHead) lkHead.textContent = opts.lockedLabel ?? `Locked (${count + 1}–${totalCount})`;
        } else {
            const swatchInput = (i: number) =>
                `<input type="color" class="ui-pal-swatch" data-ui-pal-swatch="${i}" value="${bgrToHex(opts.colors[i] ?? 0)}" aria-label="Color ${i + 1}" title="Color ${i + 1}">`;
            if (lockedCount > 0) {
                const edLabel = opts.editableLabel ?? `Editable (1–${count})`;
                const lkLabel = opts.lockedLabel ?? `Locked (${count + 1}–${totalCount})`;
                const lkTip = opts.lockedTip ?? 'locked';
                const editableHtml = Array.from({ length: count }, (_, i) => swatchInput(i)).join('');
                const lockedHtml = Array.from({ length: lockedCount }, (_, idx) => {
                    const i = count + idx;
                    return `<span class="ui-pal-locked-slot" title="${escHtml(`Color ${i + 1} — ${lkTip}`)}">` +
                        `<input type="color" class="ui-pal-swatch-locked" value="${bgrToHex(opts.baseColors?.[i] ?? 0)}" disabled tabindex="-1" aria-label="Color ${i + 1} (locked)">` +
                        `<span class="ui-pal-lock-mark" aria-hidden="true">${uiIconSvg('lock')}</span>` +
                        `</span>`;
                }).join('');
                swatchesEl.innerHTML =
                    `<div class="ui-pal-group" data-ui-pal-group="editable">` +
                    `<div class="ui-pal-group-h">${escHtml(edLabel)}</div>` +
                    `<div class="ui-pal-row">${editableHtml}</div>` +
                    `</div>` +
                    `<div class="ui-pal-group is-locked" data-ui-pal-group="locked">` +
                    `<div class="ui-pal-group-h is-locked">${uiIconSvg('lock')}<span>${escHtml(lkLabel)}</span></div>` +
                    `<div class="ui-pal-row">${lockedHtml}</div>` +
                    `</div>`;
            } else {
                swatchesEl.innerHTML = Array.from({ length: count }, (_, i) => swatchInput(i)).join('');
            }
        }
    }

    const btnDef = root.querySelector<HTMLButtonElement>('[data-ui-pal-filter="default"]');
    const btnAll = root.querySelector<HTMLButtonElement>('[data-ui-pal-filter="all"]');
    if (btnDef) {
        btnDef.classList.toggle('is-sel', st.filter === 'default');
        btnDef.setAttribute('aria-pressed', String(st.filter === 'default'));
    }
    if (btnAll) {
        btnAll.classList.toggle('is-sel', st.filter === 'all');
        btnAll.setAttribute('aria-pressed', String(st.filter === 'all'));
    }

    const search = root.querySelector<HTMLInputElement>('[data-ui-pal="search"]');
    if (search && document.activeElement !== search && search.value !== st.query) search.value = st.query;

    const reset = root.querySelector<HTMLButtonElement>('[data-ui-pal="reset"]');
    if (reset) reset.disabled = opts.hasCustom === false;

    renderGridOnly(root, st);
}

/** Resets filter & search state for `root` (e.g. when switching characters). */
export function resetPalettePickerFilter(root: HTMLElement): void {
    const st = ROOT_STATE.get(root);
    if (!st) return;
    st.filter = 'default';
    st.query = '';
}
