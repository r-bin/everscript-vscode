// Ownership: the Party tab's pane scaffold: one header row, the stage over the act board on the
// left, the inspector of the picked member on the right. Pure; filled by webview/party-tab.dom.ts.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';
import { MAX_PLAYERS, PRESETS } from './model/setup';

export function buildPartyTabHtml(): string {
    const count = Array.from({ length: MAX_PLAYERS }, (_, i) =>
        `<button type="button" class="pty-seg-btn" data-pty-players="${i + 1}" aria-pressed="false">${i + 1}</button>`).join('');
    return '<div class="tab-pane pty-pane" data-tab="party">' +
        '<header class="pty-top">' +
        '<span class="pty-label" id="pty-players-label">Players</span>' +
        `<div class="pty-seg" role="group" aria-labelledby="pty-players-label">${count}</div>` +
        '<label class="pty-label" for="pty-preset">Start from</label>' +
        '<select class="pty-select" id="pty-preset"><option value="">Custom</option>' +
        PRESETS.map((p) => `<option value="${p.id}" title="${p.tip}">${p.name}</option>`).join('') + '</select>' +
        '<button type="button" class="pty-btn" id="pty-undo" hidden>Undo</button>' +
        '<span class="pty-space"></span>' +
        '<button type="button" class="pty-btn" id="pty-copy" title="Copy the whole setup as JSON">Copy JSON</button>' +
        exportButtonHtml('pty-play', { tip: 'Play starts in the picked act with every weapon, some spells and items, and a party that takes no damage. The exports are the whole game from its beginning.' }) +
        '</header>' +
        '<p class="pty-status" id="pty-status" role="status" hidden></p>' +
        '<div class="pty-body" id="pty-body">' +
        '<main class="pty-main">' +
        '<div class="pty-stage" id="pty-stage"></div>' +
        '<div class="pty-board" id="pty-board"><div class="pty-empty">Loading…</div></div>' +
        '<section class="pty-rules" id="pty-rules" aria-label="Rules for two players" hidden></section>' +
        '<section class="pty-notes" id="pty-notes" aria-live="polite"></section>' +
        '</main>' +
        '<div class="pty-split" id="pty-split" role="separator" aria-orientation="vertical" aria-label="Resize the inspector" tabindex="0" title="Drag to resize, double-click to reset"></div>' +
        '<aside class="pty-side" id="pty-side" aria-label="Selected party member"></aside>' +
        '</div></div>';
}
