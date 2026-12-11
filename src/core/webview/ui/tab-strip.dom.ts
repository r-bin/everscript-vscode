// Ownership: shared tab-strip browser runtime (tab-strip.ts + tab-strip.css).
// Manages ARIA tablist/tabpanel state, keyboard navigation (ArrowLeft/ArrowRight/Home/End),
// overflow scroll chevrons, and `ui:tabchange` custom events.

export interface MountTabStripOptions {
    active?: string;
    paneContainer?: HTMLElement | null;
    onChange?: (id: string, previousId: string | null) => void;
    /** A click on one of the strip's action buttons (TabStripOptions.actions). */
    onAction?: (id: string) => void;
}

export interface ActivateTabOptions {
    paneContainer?: HTMLElement | null;
    notify?: boolean;
    scroll?: boolean;
}

interface TabStripState {
    paneContainer?: HTMLElement | null;
    onChange?: (id: string, previousId: string | null) => void;
    onAction?: (id: string) => void;
    updateOverflow: () => void;
}

const stripStates = new WeakMap<HTMLElement, TabStripState>();

function getTabs(root: HTMLElement): HTMLElement[] {
    const list = root.querySelectorAll('.ui-tab[data-tab], .tab[data-tab]');
    return Array.prototype.slice.call(list) as HTMLElement[];
}

function getPanes(container: HTMLElement | Document): HTMLElement[] {
    const list = container.querySelectorAll('.tab-pane[data-tab]');
    return Array.prototype.slice.call(list) as HTMLElement[];
}

function currentActiveId(root: HTMLElement): string | null {
    const active = root.querySelector<HTMLElement>('.ui-tab.is-sel[data-tab], .tab.tab-active[data-tab]');
    return active?.dataset.tab ?? null;
}

function updateOverflowFor(root: HTMLElement): void {
    const track = root.querySelector<HTMLElement>('.ui-tabs-track');
    const prevBtn = root.querySelector<HTMLButtonElement>('.ui-tabs-prev');
    const nextBtn = root.querySelector<HTMLButtonElement>('.ui-tabs-next');
    if (!track || !prevBtn || !nextBtn) return;

    const maxScroll = Math.max(0, (track.scrollWidth || 0) - (track.clientWidth || 0));
    const hasPrev = (track.scrollLeft || 0) > 2;
    const hasNext = maxScroll - (track.scrollLeft || 0) > 2;

    prevBtn.hidden = !hasPrev;
    nextBtn.hidden = !hasNext;
    root.classList.toggle('has-prev', hasPrev);
    root.classList.toggle('has-next', hasNext);
}

/** Activate a tab by id inside `root`, syncing panes, ARIA attributes, and `ui:tabchange`. */
export function activateTab(root: HTMLElement | null, id: string, opts: ActivateTabOptions = {}): void {
    if (!root || !id) return;
    const tabs = getTabs(root);
    const target = tabs.find((b) => b.dataset.tab === id) ?? tabs[0];
    if (!target) return;

    const nextId = target.dataset.tab ?? id;
    const previousId = currentActiveId(root);
    const state = stripStates.get(root);

    for (const b of tabs) {
        const isSel = b === target;
        b.classList.toggle('is-sel', isSel);
        b.classList.toggle('tab-active', isSel);
        if (typeof b.setAttribute === 'function') {
            b.setAttribute('aria-selected', isSel ? 'true' : 'false');
            b.setAttribute('tabindex', isSel ? '0' : '-1');
        }
    }

    const paneHost = opts.paneContainer ?? state?.paneContainer ?? (typeof document !== 'undefined' ? document : null);
    if (paneHost) {
        for (const p of getPanes(paneHost)) {
            const show = p.dataset.tab === nextId;
            if (p.style) p.style.display = show ? 'flex' : 'none';
            if (typeof p.setAttribute === 'function') {
                p.setAttribute('role', 'tabpanel');
                p.setAttribute('aria-hidden', show ? 'false' : 'true');
            }
        }
    }

    if (opts.scroll !== false && typeof target.scrollIntoView === 'function') {
        try {
            target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch {
            // Minimal DOM mocks may not implement ScrollIntoViewOptions.
        }
    }
    if (state) state.updateOverflow();
    else updateOverflowFor(root);

    if (previousId !== nextId && typeof CustomEvent !== 'undefined' && typeof root.dispatchEvent === 'function') {
        root.dispatchEvent(new CustomEvent('ui:tabchange', {
            bubbles: true,
            detail: { id: nextId, previousId },
        }));
    }

    if (opts.notify !== false && previousId !== nextId) {
        state?.onChange?.(nextId, previousId);
    }
}

/** Bind delegated click, keyboard, wheel, and overflow listeners once on `root`. */
export function mountTabStrip(root: HTMLElement | null, opts: MountTabStripOptions = {}): void {
    if (!root) return;

    const existing = stripStates.get(root);
    const state: TabStripState = existing ?? {
        updateOverflow: () => updateOverflowFor(root),
    };
    state.paneContainer = opts.paneContainer;
    state.onChange = opts.onChange;
    state.onAction = opts.onAction;
    stripStates.set(root, state);

    if (!root.dataset.uiTabStripBound) {
        root.dataset.uiTabStripBound = '1';

        const track = root.querySelector<HTMLElement>('.ui-tabs-track');

        root.addEventListener('click', (ev: Event) => {
            const raw = ev.target as HTMLElement | null;
            if (!raw || typeof raw.closest !== 'function') return;

            const scrollBtn = raw.closest<HTMLElement>('[data-ui-tabs-scroll]');
            if (scrollBtn && root.contains(scrollBtn)) {
                if (track) {
                    const dir = Number(scrollBtn.dataset.uiTabsScroll || '1');
                    const step = Math.max(120, Math.round((track.clientWidth || 240) * 0.65));
                    if (typeof track.scrollBy === 'function') {
                        track.scrollBy({ left: dir * step, behavior: 'smooth' });
                    } else {
                        track.scrollLeft = (track.scrollLeft || 0) + dir * step;
                    }
                    state.updateOverflow();
                }
                return;
            }

            const actionBtn = raw.closest<HTMLElement>('[data-ui-tabs-action]');
            if (actionBtn && root.contains(actionBtn)) {
                state.onAction?.(actionBtn.dataset.uiTabsAction || '');
                return;
            }

            const tabBtn = raw.closest<HTMLElement>('[data-tab]');
            if (tabBtn && root.contains(tabBtn) && tabBtn.dataset.tab) {
                activateTab(root, tabBtn.dataset.tab, { notify: true, scroll: true });
            }
        });

        if (track) {
            track.addEventListener('keydown', (ev: KeyboardEvent) => {
                const tabs = getTabs(root);
                if (!tabs.length) return;
                const focused = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
                let idx = tabs.findIndex((b) => b === focused || b === ev.target);
                if (idx < 0) idx = Math.max(0, tabs.findIndex((b) => b.classList.contains('is-sel') || b.classList.contains('tab-active')));

                let nextIdx = -1;
                if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
                else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
                else if (ev.key === 'Home') nextIdx = 0;
                else if (ev.key === 'End') nextIdx = tabs.length - 1;
                if (nextIdx < 0) return;

                ev.preventDefault();
                const target = tabs[nextIdx];
                if (typeof target.focus === 'function') target.focus();
                if (typeof target.click === 'function') target.click();
                else if (target.dataset.tab) activateTab(root, target.dataset.tab, { notify: true, scroll: true });
            });

            track.addEventListener('scroll', () => state.updateOverflow(), { passive: true });
            track.addEventListener('wheel', (ev: WheelEvent) => {
                if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) && (track.scrollWidth || 0) > (track.clientWidth || 0)) {
                    track.scrollLeft = (track.scrollLeft || 0) + ev.deltaY;
                    state.updateOverflow();
                    ev.preventDefault();
                }
            }, { passive: false });

            if (typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => state.updateOverflow());
                ro.observe(root);
                ro.observe(track);
            }
        }

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', () => state.updateOverflow());
        }
    }

    if (opts.active) {
        activateTab(root, opts.active, { paneContainer: opts.paneContainer, notify: false, scroll: false });
    } else {
        state.updateOverflow();
    }
}
