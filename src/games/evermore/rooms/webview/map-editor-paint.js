// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: drawing the draft onto the map, and the mouse gestures that
// produce it. State lives in map-editor.js; markup lives in
// map-editor-ui.js.
//
// An edited cell is drawn client-side from the palette atlas the tab has
// already loaded — a nested <svg> whose viewBox crops one 16x16 stamp out
// of the sheet. So a stroke is instant and costs no round trip; the host is
// only involved when a *new* stamp needs rendering.
//
// Owns: _editSel (the rectangle gesture in progress) and _editClip (the
// copied region).

var _editSel = null;
var _editClip = null;

/** A metatile is 16 px; the map's SVG grid is one unit per 8 px. */
var EDIT_UNITS = 2;

/** Map units for the top-left of metatile cell (tx, ty). */
function editCellPos(origin, tx, ty) {
  return { x: origin.x + tx * EDIT_UNITS, y: origin.y + ty * EDIT_UNITS };
}

/**
 * One stamp, cropped out of whichever atlas holds it.
 *
 * Indices below the room's own count come from the palette sheet; the rest
 * are composed stamps and come from the preview sheet the host rendered for
 * the draft.
 */
function editStampSvg(palette, composed, index, x, y, cls) {
  var sheet = palette;
  var i = index;
  if (palette && index >= palette.count) {
    sheet = composed;
    i = index - palette.count;
  }
  if (!sheet || !sheet.imageUri || i < 0 || i >= sheet.count) return '';
  var still = editCropSvg(cls, x, y, sheet, sheet.imageUri, sheet.imageWidth, sheet.imageHeight, i, '');
  return typeof editStampAnimSvg === 'function' ? editStampAnimSvg(sheet, i, still, cls, x, y, palette, index) : still;
}

/**
 * Hide a ROM room's canopy picture (#rg-fg, and the overlay redrawn on it)
 * over every cell the draft paints. The picture is the room's own canopy,
 * laid above the edit layer to cover the characters; over a painted cell it
 * is stale and drew the old tile's front art over the new one — or over the
 * frames of an animated tile the draft placed there.
 */
function editCanopyMask(svg, keys, origin) {
  var ids = ['rg-fg', 'rg-canopy-ov'];
  var old = document.getElementById('rg-fg-mask');
  if (!keys.length) {
    if (old && old.parentNode) old.parentNode.removeChild(old);
    ids.forEach(function (id) { var el = document.getElementById(id); if (el && el.removeAttribute) el.removeAttribute('mask'); });
    return;
  }
  if (!document.getElementById('rg-fg')) return;
  // Bounds well past any map, so a re-render that moves the picture never leaves it outside the mask.
  var x = -4096, y = -4096, w = 8192, h = 8192;
  var d = '';
  keys.forEach(function (k) {
    var c = k.split(','), a = editCellPos(origin, Number(c[0]), Number(c[1]));
    d += 'M' + a.x + ' ' + a.y + 'h' + EDIT_UNITS + 'v' + EDIT_UNITS + 'h' + -EDIT_UNITS + 'z';
  });
  var ns = 'http://www.w3.org/2000/svg';
  var mask = old || document.createElementNS(ns, 'mask');
  mask.setAttribute('id', 'rg-fg-mask');
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', x); mask.setAttribute('y', y); mask.setAttribute('width', w); mask.setAttribute('height', h);
  mask.innerHTML = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#fff"/><path d="' + d + '" fill="#000"/>';
  if (!old) svg.insertBefore(mask, svg.firstChild);
  ids.forEach(function (id) { var el = document.getElementById(id); if (el && el.setAttribute) el.setAttribute('mask', 'url(#rg-fg-mask)'); });
}

/** Cell `i` of an atlas image as a nested <svg>, optionally with an <animate> inside. */
function editCropSvg(cls, x, y, grid, uri, w, h, i, inner) {
  var cx = (i % grid.columns) * grid.cell;
  var cy = Math.floor(i / grid.columns) * grid.cell;
  return '<svg class="' + cls + '" x="' + x + '" y="' + y + '" width="' + EDIT_UNITS + '" height="' + EDIT_UNITS
    + '" viewBox="' + cx + ' ' + cy + ' ' + grid.cell + ' ' + grid.cell + '">' + inner
    + '<image href="' + uri + '" width="' + w + '" height="' + h
    + '" style="image-rendering:pixelated"/></svg>';
}

/** Highlight occurrences of the armed Tile tab graphic: solid when visible, dotted when hidden behind FG/canopy. */
function editBrushMatchSvg(palette, origin) {
  if (typeof _editActiveTab === 'undefined' || _editActiveTab !== 'tile') return '';
  if (typeof _brushTile === 'undefined' || !_brushTile || !palette || !palette.grid) return '';
  if (typeof editGraphicOfWord !== 'function') return '';
  var gid = _brushTile.graphic;
  var blank = typeof editBlankCanopy === 'function' ? editBlankCanopy(palette) : 0xa800;
  var hideFg = typeof _currentLayer === 'string' && _currentLayer === 'layer2';
  var hideP1 = typeof _hidePriority1 === 'boolean' && _hidePriority1;
  var cache = {};
  var stateOf = function (idx) {
    if (idx < 0) return 0;
    if (cache[idx] !== undefined) return cache[idx];
    var w = editStampWords(palette, idx);
    if (!w) { cache[idx] = 0; return 0; }
    var hasFg = w.layer1 !== blank && !(hideP1 && (w.layer1 & 0x2000) !== 0);
    var mFg = !hideFg && hasFg && editGraphicOfWord(w.layer1) === gid;
    var mBg = editGraphicOfWord(w.layer2) === gid;
    var st = mFg ? 1 : (mBg ? ((hasFg && !hideFg) ? 2 : 1) : 0);
    cache[idx] = st;
    return st;
  };
  var cutOn = typeof editCutLayerOn === 'function' && editCutLayerOn();
  var cutMap = {};
  if (palette.cuttable) {
    palette.cuttable.forEach(function (c) {
      if (c[2] != null && c[2] >= 0) cutMap[c[0] + ',' + c[1]] = c[2];
    });
  }
  var html = '';
  for (var y = 0; y < palette.heightTiles; y++) {
    for (var x = 0; x < palette.widthTiles; x++) {
      var k = x + ',' + y;
      var cutIdx = cutOn && typeof editCutAt === 'function' ? editCutAt(x, y) : -1;
      var active = cutIdx >= 0 ? cutIdx : editCellAt(palette, x, y);
      var st = stateOf(active);
      if (!st && cutMap[k] !== undefined) {
        var cs = stateOf(cutMap[k]);
        if (cs) st = cutOn ? 2 : cs;
      }
      if (!st) continue;
      var pos = editCellPos(origin, x, y);
      var behind = st === 2;
      html += '<rect class="rg-tile-find' + (behind ? ' rg-tile-find-behind' : '') + '" x="' + pos.x + '" y="' + pos.y
        + '" width="' + EDIT_UNITS + '" height="' + EDIT_UNITS + '"><title>graphic #' + gid
        + (behind ? ' (behind FG canopy)' : '') + '</title></rect>';
    }
  }
  return html;
}

/**
 * Rebuild the edit layer: every painted cell, plus the selection outline.
 *
 * Inserted directly above the map image and below everything else, because
 * an edit replaces map pixels — it is scenery, not annotation, and the
 * canopy and the overlay still belong on top of it.
 */
function renderEditLayer(palette, composed, origin) {
  var svg = document.getElementById('rg-svg');
  var img = document.getElementById('rg-img');
  if (!svg || !img) return;
  var g = document.getElementById('rg-edit');
  if (!g) {
    g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('id', 'rg-edit');
    img.parentNode.insertBefore(g, img.nextSibling);
  }
  g.setAttribute('pointer-events', 'none');
  var overlay = document.getElementById('rg-edit-overlay');
  if (!overlay) {
    overlay = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    overlay.setAttribute('id', 'rg-edit-overlay');
    svg.appendChild(overlay);
  }
  overlay.setAttribute('pointer-events', 'none');
  var d = editDraft();
  if (!d) { g.innerHTML = ''; overlay.innerHTML = ''; return; }

  // The painted tiles alone, in their own group: the Trigger tab's row
  // previews show them by `<use href="#rg-edit-tiles">`, and a copy made
  // that way loses the page's CSS, so the overlays below would draw black.
  var tiles = '';
  var html = '';
  var romRoom = editOnRomRoom();
  // Stamped groups are kept apart from the map and baked in only here and in the exports.
  var cells = typeof editBakedCells === 'function' ? editBakedCells(palette) : d.cells;
  Object.keys(cells).forEach(function (k) {
    var p = k.split(',');
    // A map made smaller keeps the cells past its edge, undrawn and unencoded
    // (map-editor-newroom.js applyBlankRoom): they come back if it grows.
    if (!editInBounds(palette, Number(p[0]), Number(p[1]))) return;
    var pos = editCellPos(origin, Number(p[0]), Number(p[1]));
    tiles += editStampSvg(palette, composed, cells[k], pos.x, pos.y, 'rg-edit-cell');
    // A stairs cell painted from a stair tile says so (map-editor-collision.js);
    // one drawn with the Special tab already shows that pick's glyph. A ROM
    // room's cells show theirs below, with the rest of the room's.
    if (!romRoom && typeof editStairsSvg === 'function' && !(d.specialCells || {})[k]) {
      html += editStairsSvg(palette, cells[k], pos.x, pos.y);
    }
  });
  // The cuttable layer, over the cells it covers (map-editor-cutlayer.js).
  if (typeof editCutSvg === 'function') tiles += editCutSvg(palette, composed, origin);
  html = '<g id="rg-edit-tiles">' + tiles + '</g>' + html;
  // Objects and special glyphs go in the overlay group, over the canopy: on a
  // ROM room the host's canopy layer (#rg-fg) sits above this group and hid
  // them. A custom map has no canopy picture, so it looked fine there.
  var marks = (typeof editCutMarksSvg === 'function' ? editCutMarksSvg(origin) : '')
    + (typeof editRoomCutSvg === 'function' ? editRoomCutSvg(palette, origin) : '');
  // Off, a ROM room's grass shows what is beneath it (map-editor-cutlayer.js).
  if (typeof editRoomCutBeneathSvg === 'function') marks = editRoomCutBeneathSvg(palette, composed, origin) + marks;
  if (typeof editBrushMatchSvg === 'function') marks += editBrushMatchSvg(palette, origin);
  // Objects: their areas, and with the Object tab open their tiles on top (map-editor-objects.js).
  if (typeof editObjectSvg === 'function') marks += editObjectSvg(palette, composed, origin);
  if (typeof editAnimSvg === 'function') marks += editAnimSvg(origin);
  // Collision shapes set by hand (map-editor-collision-tab.js).
  if (typeof editCollisionOverlaySvg === 'function') marks += editCollisionOverlaySvg(origin);
  // Special glyphs (stairs/drift, gate, entrance) sit on their own key
  // space (see map-editor.js's specialCells), so they are drawn in their
  // own pass rather than folded into the cell loop above — a cell can be
  // painted with a tile, a special, both, or neither. Non-blocking of the
  // base tile colour, per the design mock.
  var drawnKeys = {};
  var objList = typeof editObjects === 'function' ? editObjects() : [];
  var activeSpecials = [];
  objList.forEach(function (o) {
    var isSel = (typeof _objectSel !== 'undefined' && o.uid === _objectSel);
    var af = isSel ? (typeof _objectActiveFrame !== 'undefined' ? _objectActiveFrame : 1)
      : (o.activeFrame || 0);
    if (af >= 1 && o.frameSpecials && o.frameSpecials[af - 1]) {
      activeSpecials.push({ obj: o, fs: o.frameSpecials[af - 1] });
    }
  });
  Object.keys(d.specialCells || {}).forEach(function (k) {
    var p0 = k.split(','), tx = Number(p0[0]), ty = Number(p0[1]);
    for (var i = 0; i < activeSpecials.length; i++) {
      var item = activeSpecials[i], ao = item.obj;
      if (tx >= ao.x && ty >= ao.y && tx < ao.x + ao.w && ty < ao.y + ao.h) {
        var fk = (tx - ao.x) + ',' + (ty - ao.y);
        if (Object.prototype.hasOwnProperty.call(item.fs, fk)) return;
      }
    }
    drawnKeys[k] = true;
    var pos = editCellPos(origin, tx, ty);
    marks += editSpecialGlyphSvg(d.specialCells[k], pos.x, pos.y);
  });
  // A ROM room's own specials live only in its collision words: shown with
  // the same glyphs the Special tab draws, read off each cell as it is now.
  if (romRoom && palette && palette.grid) marks += editRoomSpecialsSvg(palette, origin, d, drawnKeys);
  activeSpecials.forEach(function (item) {
    var ao = item.obj;
    Object.keys(item.fs).forEach(function (fk) {
      if (!item.fs[fk]) return;
      var p = fk.split(','), tx = ao.x + Number(p[0]), ty = ao.y + Number(p[1]);
      var pos = editCellPos(origin, tx, ty);
      marks += editSpecialGlyphSvg(item.fs[fk], pos.x, pos.y);
    });
  });
  // The Boy's start, over the tiles — map-editor-start.js.
  html += editStartSvg(origin);
  g.innerHTML = html;
  var maskKeys = romRoom ? Object.keys(cells).concat(
    typeof editCutLayerOn === 'function' && editCutLayerOn() ? Object.keys(d.cut || {}) : []
  ).filter(function (k) {
    var c = k.split(',');
    return editInBounds(palette, Number(c[0]), Number(c[1]));
  }) : [];
  editCanopyMask(svg, maskKeys, origin);

  var ovHtml = marks;
  // The Select tool's own outlines: the selected trigger, and a live preview
  // of where a drag would land it — see map-editor-trigger-select.js.
  if (d.selectedTriggerRef) {
    var selTrig = editTriggerFind(d.selectedTriggerRef);
    if (selTrig) ovHtml += triggerOutlineSvg(selTrig, d.selectedTriggerRef.kind, origin, 'rg-trigger-sel');
  }
  if (_triggerDrag) {
    ovHtml += triggerOutlineSvg({
      x1: _triggerDrag.x, y1: _triggerDrag.y,
      x2: _triggerDrag.x + _triggerDrag.w - 1, y2: _triggerDrag.y + _triggerDrag.h - 1,
    }, _triggerDrag.ref.kind, origin, 'rg-trigger-drag');
  }
  // Triggers this draft placed, and one being dragged out (map-editor-drawable.js).
  if (typeof editTriggerSvg === 'function') ovHtml += editTriggerSvg(origin);
  // Stamped objects, while selecting or selected (map-editor-groups.js).
  if (typeof editGroupSvg === 'function') ovHtml += editGroupSvg(origin);
  if (typeof editSpecialSelSvg === 'function') ovHtml += editSpecialSelSvg(origin);
  if (typeof editPasteGhostSvg === 'function') ovHtml += editPasteGhostSvg(palette, composed, origin);
  if (_editSel) {
    var a = editCellPos(origin, _editSel.x1, _editSel.y1);
    ovHtml += '<rect class="rg-edit-sel" x="' + a.x + '" y="' + a.y
      + '" width="' + ((_editSel.x2 - _editSel.x1 + 1) * EDIT_UNITS)
      + '" height="' + ((_editSel.y2 - _editSel.y1 + 1) * EDIT_UNITS) + '" pointer-events="none"/>';
  }
  if (typeof flagOverlaySvg === 'function' && flagOverlaysOn()) {
    ovHtml += flagOverlaySvg(palette, origin, drawnKeys);
  }
  overlay.innerHTML = ovHtml;
  // The hover ghost, over all of it: the tool or the map just changed under it.
  if (typeof renderEditPreview === 'function') renderEditPreview();
  // Drawing a group makes its stamps on the fly; the sheet must have them.
  if (typeof ensureComposedPreview === 'function') ensureComposedPreview();
}

/**
 * A selection/drag outline for a trigger box, in the accent colour of its
 * kind (step ~ pink, B ~ yellow — `--rg-trigger-step`/`--rg-trigger-b`,
 * reserved in map-editor-theme.css since Phase 1 for exactly this).
 */
function triggerOutlineSvg(box, kind, origin, cls) {
  var a = editCellPos(origin, box.x1, box.y1);
  return '<rect class="' + cls + ' ' + cls + '-' + kind + '" x="' + a.x + '" y="' + a.y
    + '" width="' + ((box.x2 - box.x1 + 1) * EDIT_UNITS)
    + '" height="' + ((box.y2 - box.y1 + 1) * EDIT_UNITS) + '" pointer-events="none"/>';
}

/**
 * What a cell shows right now: the map's cell (editBaseCellAt) with any
 * stamped group over it (map-editor-groups.js editGroupOver).
 */
function editCellAt(palette, tx, ty) {
  var i = editBaseCellAt(palette, tx, ty);
  return typeof editGroupOver === 'function' ? editGroupOver(palette, tx, ty, i) : i;
}

/** The map's own cell, under any group: the draft first, then the room's own grid. */
function editBaseCellAt(palette, tx, ty) {
  var d = editDraft();
  if (d) {
    var k = editKey(tx, ty);
    if (Object.prototype.hasOwnProperty.call(d.cells, k)) return d.cells[k];
  }
  if (!palette || !palette.grid) return -1;
  var row = palette.grid[ty];
  return row && row[tx] != null ? row[tx] : -1;
}

function editInBounds(palette, tx, ty) {
  return palette && tx >= 0 && ty >= 0 && tx < palette.widthTiles && ty < palette.heightTiles;
}

/**
 * Fill a rectangle with the brush.
 *
 * Through the brush **resolved against each cell** (map-editor-phases.js's
 * `editResolve`), not written raw. Writing `index` straight in was a real
 * bug: a front-composed brush is `{layer1: art, layer2: blank}`, so a rect
 * (or a `move`'s backfill, which shares this function) laid the art down
 * *and blanked the terrain under it* — the drag did not honour the
 * foreground/background distinction that the same brush honours perfectly
 * under the paint tool, which has always gone through `editResolve`. One
 * owner decides what a stroke writes; two tools must not answer differently
 * for the same brush.
 */
function editRectWrites(x1, y1, x2, y2, index, palette) {
  var w = [];
  for (var y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
    for (var x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
      if (!editInBounds(palette, x, y)) continue;
      var at = editResolve(palette, x, y, index, false);
      if (at >= 0) w.push({ x: x, y: y, index: at });
    }
  }
  return w;
}

/** Stamp the copied region with its top-left at (tx, ty). */
function editPasteWrites(tx, ty, palette) {
  if (!_editClip) return [];
  var w = [];
  for (var dy = 0; dy < _editClip.h; dy++) {
    for (var dx = 0; dx < _editClip.w; dx++) {
      var v = _editClip.cells[dy * _editClip.w + dx];
      if (v < 0 || !editInBounds(palette, tx + dx, ty + dy)) continue;
      w.push({ x: tx + dx, y: ty + dy, index: v });
    }
  }
  return w;
}

/**
 * Take the selected rectangle into the clipboard.
 *
 * `move` also backfills the source with the current brush, because the
 * format has no concept of an empty cell — every cell holds some metatile,
 * so "move this window" has to say what is left behind.
 */
function editTakeSelection(palette, move) {
  if (!_editSel) return [];
  var w = _editSel.x2 - _editSel.x1 + 1;
  var h = _editSel.y2 - _editSel.y1 + 1;
  var cells = [];
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) cells.push(editCellAt(palette, _editSel.x1 + x, _editSel.y1 + y));
  }
  _editClip = { w: w, h: h, cells: cells };
  var d = editDraft();
  if (!move || !d || d.brush < 0) return [];
  return editRectWrites(_editSel.x1, _editSel.y1, _editSel.x2, _editSel.y2, d.brush, palette);
}
