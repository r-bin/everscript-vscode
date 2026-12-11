// Ownership: declarative tab-strip HTML builder (Node- and browser-safe).
// Runtime behaviour (ARIA keyboard nav, overflow scroll chevrons, `ui:tabchange`): tab-strip.dom.ts.

import { escapeHtml } from '../html';
import { uiIconSvg, type UiIconName } from './icons';

export interface TabItem {
    id: string;
    label: string;
    icon?: UiIconName;
    tooltip: string;
    paneId?: string;
}

/** A button at the strip's right end, outside the tabs (`ui:tabaction` / `onAction` in tab-strip.dom.ts). */
export interface TabAction {
    id: string;
    icon: UiIconName;
    tooltip: string;
}

export interface TabStripOptions {
    actions?: readonly TabAction[];
    id?: string;
    active?: string;
    ariaLabel?: string;
    className?: string;
}

/** Build the HTML for a scrollable, accessible tab strip with monochrome icons. */
export function tabStripHtml(items: readonly TabItem[], opts: TabStripOptions = {}): string {
    const active = opts.active ?? items[0]?.id ?? '';
    const extra = opts.className ? ' ' + escapeHtml(opts.className) : '';
    const idAttr = opts.id ? ` id="${escapeHtml(opts.id)}"` : '';
    const ariaLabel = opts.ariaLabel || 'Sections';

    const buttons = items.map((item) => {
        const isSel = item.id === active;
        const paneId = item.paneId ? ` aria-controls="${escapeHtml(item.paneId)}"` : '';
        const iconHtml = item.icon
            ? `<span class="ui-tab-icon">${uiIconSvg(item.icon)}</span>`
            : '';
        return (
            `<button type="button" class="ui-tab tab${isSel ? ' is-sel tab-active' : ''}" ` +
            `role="tab" data-tab="${escapeHtml(item.id)}" aria-selected="${isSel ? 'true' : 'false'}" ` +
            `tabindex="${isSel ? '0' : '-1'}"${paneId} title="${escapeHtml(item.tooltip)}">` +
            `${iconHtml}<span class="ui-tab-label">${escapeHtml(item.label)}</span></button>`
        );
    }).join('');

    const actions = (opts.actions ?? []).map((a) =>
        `<button type="button" class="ui-tabs-action" data-ui-tabs-action="${escapeHtml(a.id)}" ` +
        `aria-label="${escapeHtml(a.tooltip)}" title="${escapeHtml(a.tooltip)}">${uiIconSvg(a.icon)}</button>`,
    ).join('');

    return (
        `<div class="ui-tabs tabs${extra}" data-ui-tabs="1"${idAttr}>` +
        `<button type="button" class="ui-tabs-scroll ui-tabs-prev" data-ui-tabs-scroll="-1" aria-label="Scroll tabs left" title="Scroll tabs left" hidden>${uiIconSvg('chevron-left', 'ui-tabs-chevron')}</button>` +
        `<div class="ui-tabs-track" role="tablist" aria-label="${escapeHtml(ariaLabel)}">${buttons}</div>` +
        `<button type="button" class="ui-tabs-scroll ui-tabs-next" data-ui-tabs-scroll="1" aria-label="Scroll tabs right" title="Scroll tabs right" hidden>${uiIconSvg('chevron-right', 'ui-tabs-chevron')}</button>` +
        actions +
        '</div>'
    );
}
