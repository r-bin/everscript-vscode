// Ownership: the shared build button — one wherever a tab builds a ROM (Party, Dark Forest, World, the
// map editors). The button opens a popup with the choices (export-button.ts draws it); its build
// button runs them. The host side is src/core/roms/export.ts. Styles: export-button.css.
//
//   exportButtonHtml(id, opts)        the markup, with the choices last made for the id
//   bindExportButton(id, run)         `run(target, pick)` when the popup's build button is pressed
//   setExportButtonBusy(id, busy)     disables the button while the host builds
//
// The popup is position: fixed under the button, so a bar's overflow never clips it; Escape or a click
// outside closes it. State owned: the registry on `globalThis.__uiExportButtons` (shared by every
// bundle that includes this file: one listener, one set of choices per id).

import { EXPORT_LABEL, exportButtonHtml as pureHtml, exportPick } from './export-button';
import type { ExportOptions, ExportPick, ExportTarget } from './export-button';

export type { ExportOptions, ExportPick, ExportTarget };
export { exportDoneText } from './export-button';

type Run = (target: ExportTarget, pick: ExportPick) => void;
interface Registry { listening: boolean; chosen: Record<string, Partial<ExportPick>>; run: Record<string, Run> }

function registry(): Registry {
    const g = globalThis as unknown as { __uiExportButtons?: Registry };
    if (!g.__uiExportButtons) g.__uiExportButtons = { listening: false, chosen: {}, run: {} };
    return g.__uiExportButtons;
}

/** The button for `id` (unique in the page), showing the choices last made for it. */
export function exportButtonHtml(id: string, opts: ExportOptions = {}): string {
    return pureHtml(id, { ...opts, pick: { ...opts.pick, ...registry().chosen[id] } });
}

function closePanels(except?: Element | null): void {
    document.querySelectorAll<HTMLElement>('.ui-export-panel').forEach((p) => {
        if (p === except) return;
        p.hidden = true;
        p.parentElement?.querySelector('.ui-export-main')?.setAttribute('aria-expanded', 'false');
    });
}

/** The choices as the popup of `root` shows them now. */
function read(root: HTMLElement): ExportPick {
    const checked = (attr: string) => root.querySelector<HTMLInputElement>(`[${attr}]:checked`)?.getAttribute(attr) ?? undefined;
    const extras = [...root.querySelectorAll<HTMLInputElement>('[data-ui-export-extra]')].map((e) => [e.dataset.uiExportExtra!, e.checked] as const);
    const target = (checked('data-ui-export-target') ?? 'rom') as ExportTarget;
    return { target, ...(checked('data-ui-export-start') ? { start: checked('data-ui-export-start') } : {}), ...(extras.length ? { extras: Object.fromEntries(extras) } : {}) };
}

/** Every copy of `id`'s button names what it builds now. */
function relabel(id: string, target: ExportTarget): void {
    document.querySelectorAll<HTMLElement>(`[data-ui-export="${CSS.escape(id)}"]`).forEach((root) => {
        const label = root.querySelector('.ui-export-label'), go = root.querySelector('.ui-export-go');
        if (label) label.textContent = EXPORT_LABEL[target];
        if (go) go.textContent = EXPORT_LABEL[target];
    });
}

function open(root: HTMLElement, button: HTMLElement): void {
    const panel = root.querySelector<HTMLElement>('.ui-export-panel');
    if (!panel) return;
    const opening = panel.hidden;
    closePanels(panel);
    panel.hidden = !opening;
    button.setAttribute('aria-expanded', String(opening));
    if (!opening) return;
    const r = button.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 4)}px`;
    panel.style.left = `${Math.round(Math.max(4, Math.min(r.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 4)))}px`;
    panel.style.maxHeight = `${Math.max(160, window.innerHeight - r.bottom - 12)}px`;
    (panel.querySelector<HTMLElement>('input:checked') ?? panel.querySelector<HTMLElement>('.ui-export-go'))?.focus();
}

function onClick(ev: MouseEvent): void {
    const target = ev.target as Element | null;
    const root = target?.closest<HTMLElement>('[data-ui-export]');
    if (!root) { closePanels(); return; }
    const id = root.dataset.uiExport!, el = target!.closest<HTMLElement>('[data-ui-export-menu],[data-ui-export-go]');
    if (!el) return;                                       // inside the popup: its inputs report through 'change'
    if (el.dataset.uiExportMenu !== undefined) { if (!(el as HTMLButtonElement).disabled) open(root, el); return; }
    if ((el as HTMLButtonElement).disabled) return;
    const pick = root.querySelector('.ui-export-panel') ? read(root) : exportPick({ pick: registry().chosen[id] });
    registry().chosen[id] = pick;
    closePanels();
    registry().run[id]?.(pick.target, pick);
}

function onChange(ev: Event): void {
    const root = (ev.target as Element | null)?.closest<HTMLElement>('[data-ui-export]');
    if (!root || !(ev.target as Element).closest('.ui-export-panel')) return;
    const id = root.dataset.uiExport!, pick = read(root);
    registry().chosen[id] = pick;
    relabel(id, pick.target);
}

/** Call `run(target, pick)` when `id`'s popup builds. Rebinding replaces the handler; markup may be redrawn freely. */
export function bindExportButton(id: string, run: Run): void {
    const reg = registry();
    reg.run[id] = run;
    if (reg.listening) return;
    reg.listening = true;
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        const open = document.querySelector<HTMLElement>('.ui-export-panel:not([hidden])');
        if (!open) return;
        closePanels();
        open.parentElement?.querySelector<HTMLElement>('.ui-export-main')?.focus();
    });
}

/** Disable (or enable) `id`'s button while a build runs. */
export function setExportButtonBusy(id: string, busy: boolean): void {
    document.querySelectorAll<HTMLElement>(`[data-ui-export="${CSS.escape(id)}"]`).forEach((root) => {
        root.querySelectorAll<HTMLButtonElement>('.ui-export-main,.ui-export-go').forEach((b) => { b.disabled = busy; });
        if (busy) closePanels();
    });
}
