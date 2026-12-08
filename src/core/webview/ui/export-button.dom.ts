// Ownership: the shared Export button — one split button wherever a tab builds a ROM (Dark Forest,
// World, the map editor). The main part runs the chosen target (Play in emulator by default); the ▾
// menu only picks another (nothing is built), and the main part then shows and runs that one. The host side is
// src/core/roms/export.ts. Styles: export-button.css.
//
//   exportButtonHtml(id, { tip })    the markup, labelled with the id's current target
//   bindExportButton(id, run)        `run(target)` on a click; one delegated listener for the page
//   setExportButtonBusy(id, busy)    disables both parts while the host builds
//
// The menu is position: fixed under the ▾, so a bar's overflow never clips it; Escape, an outside
// click or a pick closes it. State owned: the registry on `globalThis.__uiExportButtons` (shared by
// every bundle that includes this file: one listener, one chosen target per id).

import { EXPORT_ITEMS, EXPORT_LABEL, exportButtonHtml as pureHtml } from './export-button';
import type { ExportTarget } from './export-button';

export type { ExportTarget };
export { exportDoneText } from './export-button';

interface Registry { listening: boolean; chosen: Record<string, ExportTarget>; run: Record<string, (t: ExportTarget) => void> }

function registry(): Registry {
    const g = globalThis as unknown as { __uiExportButtons?: Registry };
    if (!g.__uiExportButtons) g.__uiExportButtons = { listening: false, chosen: {}, run: {} };
    return g.__uiExportButtons;
}

/** The split button for `id` (unique in the page), labelled with the target last picked for it. */
export function exportButtonHtml(id: string, opts: { tip?: string; disabled?: boolean } = {}): string {
    return pureHtml(id, { ...opts, target: registry().chosen[id] ?? 'play' });
}

function closeMenus(except?: Element | null): void {
    document.querySelectorAll<HTMLElement>('.ui-export-menu').forEach((m) => {
        if (m === except) return;
        m.hidden = true;
        m.parentElement?.querySelector('.ui-export-caret')?.setAttribute('aria-expanded', 'false');
    });
}

/** Repaint every copy of `id`'s button in place (label, tooltip, current item) after a pick. */
function relabel(id: string): void {
    const t = registry().chosen[id] ?? 'play';
    document.querySelectorAll<HTMLElement>(`[data-ui-export="${CSS.escape(id)}"]`).forEach((root) => {
        const main = root.querySelector<HTMLButtonElement>('.ui-export-main');
        if (main) { main.textContent = EXPORT_LABEL[t]; main.title = main.title.replace(/[^\n]*$/, EXPORT_ITEMS.find((i) => i[0] === t)?.[2] ?? ''); }
        root.querySelectorAll<HTMLElement>('[data-ui-export-pick]').forEach((b) => b.classList.toggle('is-current', b.dataset.uiExportPick === t));
    });
}

function onClick(ev: MouseEvent): void {
    const el = (ev.target as Element | null)?.closest<HTMLElement>('[data-ui-export-go],[data-ui-export-menu],[data-ui-export-pick]');
    if (!el) { closeMenus(); return; }
    const root = el.closest<HTMLElement>('[data-ui-export]');
    const id = root?.dataset.uiExport;
    if (!root || !id) return;
    const reg = registry();
    if (el.dataset.uiExportMenu !== undefined) {
        const menu = root.querySelector<HTMLElement>('.ui-export-menu');
        if (!menu) return;
        const open = menu.hidden;
        closeMenus(menu);
        menu.hidden = !open;
        el.setAttribute('aria-expanded', String(open));
        if (open) {
            const r = root.getBoundingClientRect();
            menu.style.top = `${Math.round(r.bottom + 2)}px`;
            menu.style.left = `${Math.round(Math.max(4, Math.min(r.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 4)))}px`;
            menu.querySelector<HTMLElement>('.is-current')?.focus();
        }
        return;
    }
    let target: ExportTarget = reg.chosen[id] ?? 'play';
    if (el.dataset.uiExportPick) {
        target = el.dataset.uiExportPick as ExportTarget;
        reg.chosen[id] = target;
        closeMenus();
        relabel(id);
        (root.querySelector('.ui-export-main') as HTMLElement | null)?.focus();
        return;                                   // a pick chooses; the main part runs it
    }
    if ((root.querySelector('.ui-export-main') as HTMLButtonElement | null)?.disabled) return;
    reg.run[id]?.(target);
}

/** Call `run(target)` when `id`'s button is used. Rebinding replaces the handler; markup may be redrawn freely. */
export function bindExportButton(id: string, run: (target: ExportTarget) => void): void {
    const reg = registry();
    reg.run[id] = run;
    if (reg.listening) return;
    reg.listening = true;
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenus(); });
}

/** Disable (or enable) `id`'s button while a build runs. */
export function setExportButtonBusy(id: string, busy: boolean): void {
    document.querySelectorAll<HTMLElement>(`[data-ui-export="${CSS.escape(id)}"]`).forEach((root) => {
        root.querySelectorAll<HTMLButtonElement>('.ui-export-main,.ui-export-caret').forEach((b) => { b.disabled = busy; });
    });
}
