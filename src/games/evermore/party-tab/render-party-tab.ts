// Ownership: the Party tab's pane scaffold: one slim header row, then three columns (left general
// settings, center stage + 5-act strip, right per-player settings) with dual splitters and narrow-window
// blurred overlay drawers. Pure; filled by webview/party-tab.dom.ts.

import { exportButtonHtml } from '../../../core/webview/ui/export-button';
import { PLAY_MENU } from '../play-start/menu';

export function buildPartyTabHtml(): string {
    return '<div class="tab-pane pty-pane" data-tab="party">' +
        '<header class="pty-top">' +
        '<button type="button" class="pty-btn pty-drawer-btn" id="pty-toggle-left" aria-expanded="false" title="General settings">Settings</button>' +
        '<button type="button" class="pty-btn" id="pty-undo" hidden title="Undo last preset or rule set change">Undo</button>' +
        '<span class="pty-space"></span>' +
        '<button type="button" class="pty-btn pty-info-btn" id="pty-info" aria-haspopup="dialog" aria-expanded="false" title="ROM changes and build notes">ⓘ</button>' +
        '<button type="button" class="pty-btn pty-drawer-btn" id="pty-toggle-right" aria-expanded="false" title="Per-player settings">Player</button>' +
        exportButtonHtml('pty-play', { tip: 'Build this party for two players with the selected act', ...PLAY_MENU }) +
        '</header>' +
        '<p class="pty-status" id="pty-status" role="status" hidden></p>' +
        '<div class="pty-body" id="pty-body">' +
        '<aside class="pty-rules" id="pty-rules" aria-label="General settings"></aside>' +
        '<div class="pty-split" id="pty-split-left" data-pty-split="left" role="separator" aria-orientation="vertical" aria-label="Resize general settings" tabindex="0" title="Drag to resize, double-click to reset"></div>' +
        '<main class="pty-main">' +
        '<div class="pty-stage" id="pty-stage"></div>' +
        '<div class="pty-acts" id="pty-acts"><div class="pty-empty">Loading…</div></div>' +
        '</main>' +
        '<div class="pty-split" id="pty-split-right" data-pty-split="right" role="separator" aria-orientation="vertical" aria-label="Resize player settings" tabindex="0" title="Drag to resize, double-click to reset"></div>' +
        '<aside class="pty-side" id="pty-side" aria-label="Per-player settings"></aside>' +
        '<div class="pty-backdrop" id="pty-backdrop" aria-hidden="true" title="Click to close"></div>' +
        '</div>' +
        '<div class="pty-popover" id="pty-info-pop" role="dialog" aria-label="Build notes" hidden></div>' +
        '</div>';
}
