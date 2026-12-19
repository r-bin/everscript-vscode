// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: the floating tool pill above the canvas card — which tools
// exist and their icons — and the room's actions on its name line: the
// overflow menu and the lock.
//
// Split out of map-editor-ui.js in Phase 7a
// (docs/map-editor-redesign-plan.md §7a), which still owns the docked
// sidebar, the composer and the construct library. The pill's verbs are
// map-editor-actions.js (`editAction`); the clicks reach them through
// map-editor-input.js's one delegated handler, so nothing here binds a
// listener of its own.
//
// Tooltips are `data-tip` (map-editor-canvas.css), not `title`: the native
// tooltip never showed on the pill, which hangs over the card's top edge.
//
// Owns no state — the pill renders `editDraft()`.

var EDIT_TOOLS = [
  ['select', 'select', 'Click a trigger to select it; drag its own cells to move it. '
    + 'Backspace/Delete removes it, Cmd/Ctrl+C/V copies and pastes it'],
  ['paint', 'pencil', 'Draw what the open tab has selected: a tile (Tile), a special (Special), '
    + 'a trigger — drag out its box (Trigger), a widget (Widgets)'],
  ['erase', 'erase', 'Erase what the open tab draws. Tile: the cuttable tile with Cuttable on; '
    + 'the front art with Foreground; the ground with Background; with both, the front art first, '
    + 'then the tile itself. Special: the special. Trigger: the trigger under the cursor'],
  ['pick', 'pick', 'Click the map to pick up what is there — the Boy, a special, a trigger or the tile — '
    + 'with the tab, the tool and the level that draw it'],
  ['copy', 'copy', 'Drag to select a region, Cmd/Ctrl+C to copy it, Cmd/Ctrl+V to paste it as one object — '
    + 'drag it where it goes while it is selected'],
  ['move', 'move', 'Drag to take a region, then click to move it; the source is backfilled with the selected tile'],
  ['stamp', 'stamp', 'Click to place the selected construct, with its triggers and objects'],
];

/**
 * The `room`/`deco` phase pair that used to live here (through v0.58.1) is
 * gone as of §8a.2 (docs/map-editor-redesign-plan.md): "the side panel
 * selection should dictate if it is being drawn in the fg/bg." Both of what
 * the toggle decided are now read directly off the brush and the cell in
 * `editResolve` (map-editor-phases.js) — see that file's header for the
 * derivation. There is no replacement control here: layer targeting is the
 * Tile tab's own `auto|front|ground` segmented row (map-editor-tiles.js's
 * `_layerForce`), not a second thing the pill needs to offer.
 */

/** The pill's groups, in order, separated by a thin divider each. */
var EDIT_TOOL_GROUPS = [
  ['select', 'paint', 'erase', 'pick'],
  ['copy', 'move', 'stamp'],
];

/**
 * One glyph per tool, since the pill is icon-only.
 *
 * The mock's own pill also shows `S`/`B` (start a step / B trigger draft) and
 * `◆` (paint a collision override directly). **This codebase has no such
 * tools** — there is no trigger-drawing draft and no collision brush — so no
 * button is rendered for them. A dead control is worse than an honest gap;
 * see §7a of the plan, where the gap is recorded.
 */
var EDIT_TOOL_ICONS = SHELL_TOOL_ICONS;   // the glyphs are the shell's (frame.js): both games' pills use them

/**
 * The actions that did not earn a permanent slot.
 *
 * `new room` **stays here** — Phase 7a expected §7b to move it to the rail's
 * `+ New Map` footer, but checking the two turned up two different actions,
 * not one. This one opens an inline w/h form and drafts a blank room
 * borrowing *the room currently open in the editor*: an in-editor tool, only
 * meaningful once a room is rendered. The rail's `+ New Map` is the
 * project-level entry point — the same thing the `everscript.newMap` command
 * runs (`roomsNewMap()`, map-editor-newroom.js): a fixed 24×16 grid borrowing
 * Strong Heart's Hut, usable with nothing open at all. Collapsing them into
 * one control would have lost the size form or lost the no-room-open entry
 * point, so both stay, in the place each belongs.
 */
var EDIT_OVERFLOW_ACTS = [
  ['copy-map', 'Copy map', 'Duplicate this room as a new custom map'],
  ['save-widget', 'Save as widget', 'Save the current selection or stamped object as a widget in the library'],
  ['export', 'Copy draft as JSON', 'Copy the draft as JSON for the encoder'],
  ['export-map', 'Export map…', 'Save this custom map as a .zip: the room blob, the editor file, a sample .evs and its stamps'],
  ['delete-map', 'Delete map…', 'Delete this custom map and its whole edit history (asks first)'],
];

/** The tools that change the map: off while it is locked (map-editor-gestures.js refuses them too). */
var EDIT_LOCKED_TOOLS = { paint: true, erase: true, move: true, stamp: true };

/** A padlock, shut or open — the lock button's icon. */
function editLockIconSvg(locked) {
  return '<svg class="rg-lock-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">'
    + '<rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="currentColor"/>'
    + '<path d="' + (locked ? 'M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2' : 'M5.2 7V5a2.8 2.8 0 0 1 5.4-1') + '" fill="none"'
    + ' stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
}

/**
/** Left rail and right dock visibility toggles for responsive map workspace. */
function editSidebarTogglesHtml() {
  return shellSidebarTogglesHtml(typeof isRailVisible === 'function' ? isRailVisible() : true,
    typeof isDockVisible === 'function' ? isDockVisible() : true);
}

/**
 * The room's own actions, at the right end of its name line (detail-renderer.js
 * `#rg-head-acts`): the sidebar toggles, the `⋯` menu, then the lock.
 */
function editHeadActsHtml() {
  // Editing a widget, the bar is the widget's (map-editor-widget-edit.js).
  if (typeof widgetEditing === 'function' && widgetEditing()) return widgetEditActsHtml();
  // Native tooltips here: the styled `data-tip` is the pill's own (map-editor-canvas.css).
  return (editSidebarTogglesHtml() + editExportButtonHtml() + buildEditOverflowHtml() + editLockButtonHtml()).replace(/ data-tip="/g, ' title="');
}

/**
 * The Export button (core/webview/ui/export-button.dom.ts; picks handled in map-editor-rom-export.js):
 * what to make, and every Evermore build menu's starts and extras (`PLAY_MENU`, play-start/menu.ts).
 */
function editExportButtonHtml() {
  if (typeof exportButtonHtml !== 'function') return '';
  return exportButtonHtml('rg-export', Object.assign({}, typeof PLAY_MENU === 'object' ? PLAY_MENU : {}, {
    tip: 'A playable ROM: this custom map (or converted room) in Brian’s room (0x15), entered straight from the intro',
    disabled: typeof _romExportBusy !== 'undefined' && _romExportBusy,
  }));
}

/** Redraw the name line's actions — the lock's icon follows the draft. */
function renderEditHeadActs() {
  var el = document.getElementById('rg-head-acts');
  if (el) el.innerHTML = editDraft() ? editHeadActsHtml() : '';
  if (typeof widgetEditHeadSync === 'function') widgetEditHeadSync();
}

/** The lock: locked, the map can be looked at, picked from and copied. */
function editLockButtonHtml() {
  var locked = editLocked();
  return '<button class="rdf rg-edit-tool-icon rg-lock' + (locked ? ' on' : '') + '" id="rg-lock-btn"'
    + ' data-edit-act="lock" aria-pressed="' + locked + '" aria-label="' + (locked ? 'unlock map' : 'lock map') + '"'
    + ' data-tip="' + escH(locked ? 'Locked — look, pick and copy; nothing changes. Click to unlock'
      : 'Unlocked — edits go into this map’s draft. Click to lock') + '">' + editLockIconSvg(locked) + '</button>';
}

function editToolButtonHtml(key) {
  var def = null;
  EDIT_TOOLS.forEach(function (t) { if (t[0] === key) def = t; });
  if (!def) return '';
  var d = editDraft();
  // Erase used to be dimmed outside `deco` phase; §8a.2 dropped the phase,
  // and editResolve's own erase branch is already a no-op on a bare cell, so
  // there is nothing left to gate the button on.
  // The pencil says what it draws: a badge, and the tooltip's first line.
  var tip = def[2];
  var badge = '';
  if (key === 'paint' && typeof editDrawable === 'function') {
    tip = 'Pencil — draws ' + editDrawable().label + '\n' + def[2];
    badge = editDrawBadgeHtml(false);
  } else if (key === 'erase' && typeof editEraseTarget === 'function') {
    tip = 'Eraser — takes off ' + editEraseTarget().label + '\n' + def[2];
    badge = editDrawBadgeHtml(true);
  }
  var off = EDIT_LOCKED_TOOLS[key] && editLocked();
  if (off) tip = 'Locked — unlock the map to use this\n' + tip;
  return shellToolButtonHtml({ key: key, icon: EDIT_TOOL_ICONS[key], tip: tip, label: def[1],
    on: !!(d && d.tool === key), off: !!off, badge: badge });
}

/**
 * The pill, plus the level bar, inside one wrapper that `renderEditChrome`
 * replaces in one `outerHTML` write.
 */
function buildEditToolbarHtml() {
  var d = editDraft();
  var dis = editLocked();
  var undoN = (d && d.undo) ? d.undo.length : 0;
  var redoN = (d && d.redo) ? d.redo.length : 0;
  var undoSvg = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7H10a3.5 3.5 0 0 1 0 7H7"/><path d="M6 4.5L3.5 7 6 9.5"/></svg>';
  var redoSvg = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 7H6a3.5 3.5 0 0 0 0 7h3"/><path d="M10 4.5l2.5 2.5L10 9.5"/></svg>';
  var saveWidgetSvg = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2" stroke-dasharray="2.5 2"/><path d="M8 5.5v5M5.5 8h5"/></svg>';
  var groups = EDIT_TOOL_GROUPS.map(function (group, i) {
    var buttons = group.map(function (key) { return editToolButtonHtml(key); });
    if (i === 1) {
      var hasSel = (typeof widgetHasSelection === 'function') ? widgetHasSelection() : !!_editSel;
      if (hasSel) {
        buttons.push('<button class="rdf rg-edit-tool-icon" data-edit-act="save-widget" data-tip="Save selection as a widget in library" aria-label="save widget"><span class="rg-edit-icon" aria-hidden="true">' + saveWidgetSvg + '</span></button>');
      }
    }
    return buttons;
  });
  groups.push([
    shellActButtonHtml({ act: 'undo', icon: undoSvg,
      tip: dis ? 'Locked — unlock the map to undo' : undoN ? 'Undo (' + undoN + ' step' + (undoN === 1 ? '' : 's') + ')' : 'Nothing to undo',
      label: 'undo', disabled: dis || !undoN }),
    shellActButtonHtml({ act: 'redo', icon: redoSvg,
      tip: dis ? 'Locked — unlock the map to redo' : redoN ? 'Redo (' + redoN + ' step' + (redoN === 1 ? '' : 's') + ')' : 'Nothing to redo',
      label: 'redo', disabled: dis || !redoN }),
  ]);
  return shellPillHtml(groups, (typeof buildLevelBarHtml === 'function' ? buildLevelBarHtml() : '')
    + (typeof buildVariantBarHtml === 'function' ? buildVariantBarHtml() : '')
    + (typeof importedNotSavedHtml === 'function' ? importedNotSavedHtml() : ''));
}

/**
 * The `⋯` menu. Same three classes and the same single
 * close-on-outside-click list (`EDIT_FILTER_MENUS`, map-editor-input.js) as
 * the filter bar's dropdowns — opening downward instead of up, since this
 * one hangs off the top of the card rather than the bottom.
 */
function buildEditOverflowHtml() {
  var items = EDIT_OVERFLOW_ACTS.map(function (a) {
    return '<button class="rdf" data-edit-act="' + a[0] + '" title="' + escH(a[2]) + '">'
      + escH(a[1]) + '</button>';
  }).join('');
  return '<span class="rg-filter-group">'
    + '<button class="rdf rg-edit-tool-icon rg-filter-caret" data-edit-tool-menu="1"'
    + ' data-tip="More: copy the map or the draft, save a widget, export or delete the map" aria-label="more actions">'
    + '<span class="rg-edit-icon" aria-hidden="true">⋯</span></button>'
    + '<div class="rg-filter-popup rg-filter-popup-down" id="rg-tool-dropdown" hidden>'
    + items + '</div></span>';
}
