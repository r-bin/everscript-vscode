---
name: input-and-gestures
description: Use when implementing zoom, pan, drag, scroll, or keyboard shortcuts in webviews: Mac trackpad gestures first, with full Windows/Linux mouse and keyboard equivalents.
applyTo: "src/**/webview/**,src/core/map-editor/**"
---

# Input & Cross-Platform Gestures

Every interactive canvas, timeline, or editor feature must feel effortless on **macOS**
(trackpad / Magic Mouse — our primary testable environment) **and** work predictably for
**Windows and Linux** users (scroll-wheel mice, precision touchpads, standard keyboards).
Never ship a control that only responds to a single OS-specific event.

Reference implementations: `src/core/map-editor/shell/zoom-pan.js`,
`src/games/evermore/world-tab/webview/world-canvas-input.dom.ts`,
`src/games/evermore/dark-forest/webview/dark-forest-tab.dom.ts`.

---

## 1. Zoom (Pinch + Wheel + Buttons + Keys)

| Platform / Device | Expected Gesture | Event Handling |
|---|---|---|
| Mac trackpad (VS Code / Chromium) | Two-finger pinch | `wheel` with `e.ctrlKey === true` |
| Mac trackpad (standalone Safari) | Native pinch | `gesturestart` / `gesturechange` |
| Mac mouse / Magic Mouse | `⌘ + Scroll` | `wheel` with `e.metaKey === true` |
| Windows / Linux precision touchpad | Two-finger pinch | `wheel` with `e.ctrlKey === true` |
| Windows / Linux scroll mouse | `Ctrl + Scroll` | `wheel` with `e.ctrlKey === true` |
| Keyboard (any OS) | `+` / `=` and `-`, `0` to fit | `keydown` (outside text inputs) |
| Pointer / Accessibility (any OS) | On-screen zoom pill (`−`, `+`, `Fit`) | Clickable buttons in top-right corner |

- **Proportional math:** Normalize `deltaY` by `deltaMode` (`1` → `×16`, `2` → `×400`), clamp
  bursts (`[-120, 120]`), and scale exponentially: `nextScale = cur.scale * Math.exp(-dy * 0.01)`.
- **Cursor-anchored:** Keep the world point under `(e.clientX - rect.left, e.clientY - rect.top)`
  stationary while zooming.

---

## 2. Pan (2D Scroll + Mouse Drag + Keyboard)

| Platform / Device | Expected Gesture | Event Handling |
|---|---|---|
| Mac trackpad | Two-finger 2D swipe | Plain `wheel` (`!e.ctrlKey && !e.metaKey`) using `deltaX` & `deltaY` |
| Windows / Linux mouse | Drag on canvas | `pointerdown` (`button === 0` or `button === 1` middle-drag when left-click paints) |
| Windows / Linux mouse wheel | `Shift + Scroll` horizontal | When `e.shiftKey && e.deltaX === 0`, map `e.deltaY` to horizontal pan |
| Keyboard (any OS) | Arrow keys (optional when canvas focused) | `keydown` step pan |

- **Never trap scrollable overlays:** Before calling `e.preventDefault()` on `wheel` or starting
  a pan on `pointerdown`, ignore targets inside floating docks, popups, HUDs, or form controls
  (`tgt.closest('#wld-filters, #wld-zoom-pill, #wld-hud, button, select, input, label, a')`).

---

## 3. Pointer Drag & Click Separation

- Bind `pointermove` and `pointerup` on `window`, not the canvas element, so fast drags past
  the viewport edge never get stuck.
- Set `touch-action: none` on the canvas wrapper so browser scroll/back-swipe gestures don't
  fight canvas panning.
- Require a small movement threshold (`Math.hypot(dx, dy) > 6`) before marking a drag as `moved`,
  and expose `consumeCanvasDrag()` so the following `click` does not trigger item selection.

---

## 4. Keyboard Shortcuts & Focus Safety

- Always treat `e.metaKey || e.ctrlKey` as the primary modifier (`⌘` on Mac, `Ctrl` on
  Windows/Linux).
- Never intercept typing keys when the target or `document.activeElement` is an `INPUT`,
  `TEXTAREA`, `SELECT`, or `[contenteditable]`.
- `Escape` must check that the tab pane is visible (`pane.style.display !== 'none' && pane.offsetParent`)
  and close the topmost layer in order: **popover → open filter menu → active tool/selection**.
