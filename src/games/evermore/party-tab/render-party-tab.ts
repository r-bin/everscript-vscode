// Ownership: the Party tab's pane scaffold: one header row (the controls of both pads, the party,
// the build), the stage over the act board on the left, the inspector on the right. Pure; filled by
// webview/party-tab.dom.ts. The tab is for two players.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';
import { CONTROLS, PRESETS } from './model/setup';
import { PLAY_MENU } from '../play-start/menu';

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export function buildPartyTabHtml(): string {
    const controls = CONTROLS.map((c) =>
        `<button type="button" class="pty-seg-btn" data-pty-controls="${c.id}" aria-pressed="false" title="${esc(c.tip)}">${esc(c.name)}</button>`).join('');
    return '<div class="tab-pane pty-pane" data-tab="party">' +
        '<header class="pty-top">' +
        '<span class="pty-label" id="pty-controls-label">Controls</span>' +
        `<div class="pty-seg" role="group" aria-labelledby="pty-controls-label">${controls}</div>` +
        '<label class="pty-label" for="pty-preset">Party</label>' +
        '<select class="pty-select" id="pty-preset"><option value="">Custom</option>' +
        PRESETS.map((p) => `<option value="${p.id}" title="${p.tip}">${p.name}</option>`).join('') + '</select>' +
        '<button type="button" class="pty-btn" id="pty-undo" hidden>Undo</button>' +
        '<span class="pty-space"></span>' +
        '<button type="button" class="pty-btn" id="pty-copy" title="Copy the whole setup as JSON">Copy JSON</button>' +
        exportButtonHtml('pty-play', { tip: 'This party for two players, with the act on the stage: its Dog, its colors. Every start but Vanilla hands out every weapon, some spells and items, and takes no damage.', ...PLAY_MENU }) +
        '</header>' +
        '<p class="pty-status" id="pty-status" role="status" hidden></p>' +
        '<div class="pty-body" id="pty-body">' +
        '<main class="pty-main">' +
        '<div class="pty-stage" id="pty-stage"></div>' +
        '<div class="pty-board" id="pty-board"><div class="pty-empty">Loading…</div></div>' +
        '<section class="pty-notes" id="pty-notes" aria-live="polite"></section>' +
        '</main>' +
        '<div class="pty-split" id="pty-split" role="separator" aria-orientation="vertical" aria-label="Resize the inspector" tabindex="0" title="Drag to resize, double-click to reset"></div>' +
        '<aside class="pty-side" id="pty-side" aria-label="Selected party member"></aside>' +
        '</div></div>';
}
