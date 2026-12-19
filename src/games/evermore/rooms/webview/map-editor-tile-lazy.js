// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: lazy loading of the Tile tab's family groups — fetching a
// family's sheet as its placeholder nears the view, and putting it in place
// when it arrives.
//
// Split out of map-editor-tiles.js (400-line limit). Every group is drawn at
// its final height before its sheet exists (tileGroupHtml), so neither
// loading nor swapping in moves anything below it.
//
// Owns: _tileObserver.

/**
 * Loads a family's sheet as its placeholder nears the visible part of the
 * list. Rebuilt on every render, because every render replaces the nodes it
 * was watching.
 */
var _tileObserver = null;
/** How far outside the view a group starts loading, in px. */
var TILE_LAZY_MARGIN = 2400; // several screens: loading ahead of the scroll, not at it

/**
 * Put one family's freshly arrived sheet into the list in place.
 *
 * Rebuilding the whole panel for every sheet re-decoded every image in the
 * list and restored the scroll after the fact — "very jumpy when
 * scrolling". The placeholder is already the final height, so swapping just
 * that group moves nothing. False when the group is not on screen.
 */
function tileGroupSwap(family) {
  var body = document.getElementById('rg-tab-body');
  if (!body || _editActiveTab !== 'tile') return false;
  var el = body.querySelector('.rg-tile-group[data-group-fam="' + family + '"]');
  if (!el) return false;
  el.outerHTML = tileGroupHtml(family, el.getBoundingClientRect().width || 360);
  return true;
}

function tileLazyObserve() {
  tileTipBind();
  if (_tileObserver) { _tileObserver.disconnect(); _tileObserver = null; }
  var body = document.getElementById('rg-tab-body');
  if (!body) return;
  var scroller = typeof panelScroller === 'function' ? panelScroller(body) : body;
  if (scroller && !scroller._rgTipScrollBound) {
    scroller._rgTipScrollBound = true;
    scroller.addEventListener('scroll', tileTipHide, { passive: true });
  }
  var lazy = body.querySelectorAll('[data-lazy-fam]');
  if (!lazy.length) return;
  if (typeof IntersectionObserver === 'undefined') {
    // No observer (an old host): load the first screenful, never all 329.
    for (var i = 0; i < Math.min(lazy.length, 8); i++) ensureFamilySheet(Number(lazy[i].dataset.lazyFam));
    return;
  }
  _tileObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      _tileObserver.unobserve(e.target);
      ensureFamilySheet(Number(e.target.dataset.lazyFam));
    });
  }, { root: scroller, rootMargin: TILE_LAZY_MARGIN + 'px 0px' });
  for (var j = 0; j < lazy.length; j++) _tileObserver.observe(lazy[j]);
}

// ── Compact graphical hover card for tile swatches ───────────────────────────

function tileTipFmtCount(n) {
  if (!n) return 'unused';
  if (n >= 1000) return '×' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return '×' + n;
}

function tileTipCollRow(slot, layer) {
  var stairs = typeof tileStairsFor === 'function' ? tileStairsFor(slot, layer, 0) : 0;
  var flags = [];
  var sp = slot[16] & 0x0f;
  if (sp & 1) flags.push('Drift');
  if (sp & 2) flags.push('Deflect');
  if (sp & 4) flags.push('Interact');
  if (sp & 8) flags.push('Step-on');
  var flagHtml = flags.map(function (f) { return '<span class="rg-tt-pill">' + f + '</span>'; }).join('');
  if (stairs) {
    var g = typeof STAIRS_GLYPH !== 'undefined' ? STAIRS_GLYPH[stairs] : '◢';
    return '<div class="rg-tt-coll-row"><span class="rg-tt-coll-glyph" aria-hidden="true">' + g + '</span>'
      + '<b class="rg-tt-coll-label">Stairs</b>' + flagHtml + '</div>';
  }
  var c = typeof tileCollisionFor === 'function' ? tileCollisionFor(slot, layer) : null;
  if (!c) {
    return '<div class="rg-tt-coll-row"><svg class="rg-tt-coll-box" viewBox="0 0 16 16" aria-hidden="true">'
      + '<rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2"/>'
      + '</svg><b class="rg-tt-coll-label">Open</b>' + flagHtml + '</div>';
  }
  var poly = typeof COLL_SHAPES !== 'undefined' ? COLL_SHAPES[c.shape] : '';
  var svg = '<svg class="rg-tt-coll-box" viewBox="0 0 16 16" aria-hidden="true">'
    + '<rect x="1" y="1" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"/>'
    + (poly ? '<polygon points="' + poly + '" fill="currentColor" fill-opacity=".6"/>' : '')
    + '</svg>';
  var label = c.shape === 0x0f ? 'Solid'
    : c.shape === 0x00 ? 'Open'
    : [0x03, 0x04, 0x0c, 0x0b, 0x08, 0x07].indexOf(c.shape) >= 0 ? 'Half' : 'Diagonal';
  var mixed = c.pct < 60 ? '<span class="rg-tt-pill rg-tt-mixed">mixed</span>' : '';
  return '<div class="rg-tt-coll-row">' + svg
    + '<b class="rg-tt-coll-label">' + label + '</b>'
    + '<span class="rg-tt-coll-pct">' + c.pct + '%</span>' + mixed + flagHtml + '</div>';
}

function tileTipBuildHtml(sheet, slot) {
  var id = slot[2];
  var catFlags = (slot.length > 17 ? slot[17] : 0) || ((slot[16] || 0) >> 8);
  var isUnused = (catFlags & 1) !== 0 || (slot[3] === 0 && !slot[10]);
  var count = isUnused ? 'unused' : tileTipFmtCount(slot[3]);
  var layer = typeof tilePaintLayer === 'function' ? tilePaintLayer(id) : 'terrain';
  var badge = typeof tileLayerBadge === 'function' ? tileLayerBadge(id) : ['', ''];
  var layPill = '';
  if (badge[0]) {
    var layTxt = (badge[0] === 'front' ? 'Front' : 'Ground')
      + (badge[1] === 'forced' ? ' (forced)' : badge[1] ? ' ' + badge[1].replace(/\s*in vanilla$/, '') : '');
    layPill = '<span class="rg-tt-pill rg-tt-lay-' + badge[0] + '">' + escH(layTxt) + '</span>';
  }
  var pills = [];
  if (slot[10]) {
    var gTxt = slot[10] === 1 ? 'Cuttable' : slot[10] === 2 ? 'Cut' : 'Cut±';
    pills.push('<span class="rg-tt-pill">' + gTxt + '</span>');
  }
  if (slot[13] === 1 || slot[13] === 2) {
    var a = sheet.animations && sheet.animations[slot[14]];
    var n = a ? a.frames.length : 0;
    var aTxt = slot[13] === 1 ? ('Anim ' + (n ? n + 'f' : '')) : ('Frame ' + (slot[15] + 1) + (n ? '/' + n : ''));
    pills.push('<span class="rg-tt-pill rg-tt-anim">' + aTxt.trim() + '</span>');
  } else if (sheet.paletteCycle && sheet.paletteCycle.tiles && sheet.paletteCycle.tiles[id]) {
    pills.push('<span class="rg-tt-pill rg-tt-anim">Pal ×' + sheet.paletteCycle.tiles[id].span + '</span>');
  }
  if (catFlags & 2) pills.push('<span class="rg-tt-pill rg-tt-lay-front">Canopy</span>');
  var rel = typeof relatedScore === 'function' ? relatedScore(id) : 0;
  if (rel >= 50) pills.push('<span class="rg-tt-pill rg-tt-rel">Match ' + rel + '%</span>');

  return '<div class="rg-tt-thumb"><i class="rg-tt-art"></i></div>'
    + '<div class="rg-tt-info">'
    + '<div class="rg-tt-head"><b class="rg-tt-id">#' + id + '</b>' + layPill + '<span class="rg-tt-cnt">' + escH(count) + '</span></div>'
    + tileTipCollRow(slot, layer)
    + (pills.length ? '<div class="rg-tt-tags">' + pills.join('') + '</div>' : '')
    + '</div>';
}

function tileTipShow(cell) {
  if (!cell || !cell.dataset || typeof document === 'undefined') return;
  var fam = Number(cell.dataset.famOf);
  var gid = Number(cell.dataset.famTile);
  var sheet = _famSheets[fam];
  if (!sheet || sheet === 'pending' || !sheet.slots) return;
  var slot = null, at = -1;
  for (var i = 0; i < sheet.slots.length; i++) {
    if (sheet.slots[i][2] === gid) { slot = sheet.slots[i]; at = i; break; }
  }
  if (!slot) return;
  var tip = document.getElementById('rg-tile-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'rg-tile-tip';
    tip.className = 'rg-theme rg-tile-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
  }
  tip.innerHTML = tileTipBuildHtml(sheet, slot);
  var art = tip.querySelector('.rg-tt-art');
  if (art) {
    var col = at % sheet.columns;
    var row = Math.floor(at / sheet.columns);
    art.style.width = sheet.cell + 'px';
    art.style.height = sheet.cell + 'px';
    art.style.backgroundImage = 'url(' + sheet.imageUri + ')';
    art.style.backgroundPosition = '-' + (col * sheet.cell) + 'px -' + (row * sheet.cell) + 'px';
    art.style.backgroundRepeat = 'no-repeat';
    var armed = _brushTile && _brushTile.graphic === gid && _brushTile.family === fam;
    var sx = armed && _brushFlip.h ? -3 : 3;
    var sy = armed && _brushFlip.v ? -3 : 3;
    art.style.transform = 'scale(' + sx + ',' + sy + ')';
    art.style.transformOrigin = (sx < 0 ? sheet.cell + 'px ' : '0 ') + (sy < 0 ? sheet.cell + 'px' : '0');
  }
  var box = tip.querySelector('.rg-tt-coll-box');
  if (box && typeof LEVEL_COLORS !== 'undefined' && typeof editLevel === 'function') {
    box.style.color = LEVEL_COLORS[editLevel()];
  }
  tip.hidden = false;
  var r = cell.getBoundingClientRect();
  var tw = tip.offsetWidth || 220;
  var th = tip.offsetHeight || 76;
  var pad = 8;
  var bottomBar = 60;
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
  var vh = (typeof window !== 'undefined' && window.innerHeight) || 768;
  var left = r.left - tw - 8;
  var top = r.top;
  if (left < pad) left = Math.min(vw - tw - pad, r.right + 8);
  if (left < pad) left = Math.max(pad, Math.min(vw - tw - pad, r.left));
  var maxTop = Math.max(pad, vh - th - bottomBar);
  if (top > maxTop) top = maxTop;
  if (top < pad) top = pad;
  tip.style.left = Math.round(left) + 'px';
  tip.style.top = Math.round(top) + 'px';
}

function tileTipHide() {
  var tip = typeof document !== 'undefined' ? document.getElementById('rg-tile-tip') : null;
  if (tip) tip.hidden = true;
}

function tileTipBind() {
  if (typeof document === 'undefined' || document._rgTileTipBound) return;
  document._rgTileTipBound = true;
  document.addEventListener('mouseover', function (e) {
    var cell = e.target && e.target.closest ? e.target.closest('.rs-mt-cell[data-fam-tile]') : null;
    if (cell) tileTipShow(cell);
  });
  document.addEventListener('mouseout', function (e) {
    var cell = e.target && e.target.closest ? e.target.closest('.rs-mt-cell[data-fam-tile]') : null;
    if (!cell) return;
    var to = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('.rs-mt-cell[data-fam-tile]') : null;
    if (to !== cell) tileTipHide();
  });
  document.addEventListener('pointerdown', tileTipHide);
}
