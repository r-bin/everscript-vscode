// Ownership: static HTML scaffold for the Radar panel's Fluids tab.
// Uses shared --ui-* tokens; hydrated and driven by webview/fluids-tab.dom.ts.

import { uiIconSvg } from '../../../core/webview/ui/icons';

export function buildFluidsTabHtml(): string {
    return `<div class="tab-pane" data-tab="fluids">
  <div class="fl-root">
    <header class="fl-header">
      <div class="fl-title-group">
        <span class="fl-title">Fluids</span>
        <span class="fl-badge" id="fl-rom-badge">No ROM</span>
      </div>
      <div class="fl-seg" id="fl-cat-tabs" role="tablist" aria-label="Fluid category"></div>
      <div class="fl-spacer"></div>
      <div class="fl-view-seg" role="group" aria-label="Preview mode">
        <button type="button" class="fl-chip" data-fl-view="vanilla">Vanilla</button>
        <button type="button" class="fl-chip is-sel" data-fl-view="split">Split</button>
        <button type="button" class="fl-chip" data-fl-view="active">Active</button>
      </div>
      <button type="button" class="fl-icon-btn" id="fl-reset-btn" title="Reset all fluid presets to defaults" aria-label="Reset fluid presets">${uiIconSvg('refresh')}</button>
    </header>
    <div class="fl-body">
      <aside class="fl-rail" aria-label="Fluid controls">
        <section class="fl-card">
          <div class="fl-sec-head">Live Emulator</div>
          <label class="fl-toggle-row">
            <span class="fl-toggle-label">Enable live fluid override</span>
            <input type="checkbox" class="fl-switch" id="fl-enabled" />
          </label>
          <label class="fl-toggle-row">
            <span class="fl-toggle-label">Animate fluids</span>
            <input type="checkbox" class="fl-switch" id="fl-animate" />
          </label>
          <label class="fl-toggle-row">
            <span class="fl-toggle-label">Shoreline shadows &amp; foam</span>
            <input type="checkbox" class="fl-switch" id="fl-shore" />
          </label>
        </section>
        <section class="fl-card">
          <div class="fl-sec-head">Fluid Presets</div>
          <div id="fl-selectors"></div>
        </section>
        <section class="fl-card fl-info-card" id="fl-preset-info">
          <div class="fl-sec-head">Selected Preset</div>
          <div class="fl-info-title" id="fl-info-title"></div>
          <div class="fl-info-meta" id="fl-info-meta"></div>
          <p class="fl-info-desc" id="fl-info-desc"></p>
        </section>
      </aside>
      <main class="fl-stage">
        <div class="fl-norom-banner" id="fl-norom-banner" hidden>
          <span class="fl-norom-text">No ROM loaded - showing a synthetic rocky-bank preview. Open a Secret of Evermore ROM to preview actual rooms.</span>
          <button type="button" class="fl-primary-btn" id="fl-switch-rom-btn">Switch ROM\u2026</button>
        </div>
        <div class="fl-stage-bar">
          <label class="fl-room-label" for="fl-room-select">Preview room</label>
          <select class="fl-select fl-room-select" id="fl-room-select"></select>
          <span class="fl-spacer"></span>
          <span class="fl-stage-meta" id="fl-stage-meta"></span>
        </div>
        <div class="fl-canvas-wrap" id="fl-canvas-wrap">
          <div class="fl-canvas-box">
            <canvas id="fl-canvas" width="512" height="448"></canvas>
            <div class="fl-split-line" id="fl-split-line" hidden></div>
            <input type="range" class="fl-split-range" id="fl-split-range" min="0" max="100" value="50" aria-label="Split comparison position" hidden />
          </div>
        </div>
        <div class="fl-stage-hint" id="fl-stage-hint">Drag the center divider to compare Vanilla vs. Active. Docs live in <code>docs/fluids/</code>.</div>
      </main>
    </div>
  </div>
</div>`;
}
