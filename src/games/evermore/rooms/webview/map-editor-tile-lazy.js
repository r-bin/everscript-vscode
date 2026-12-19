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
  var wasLazy = !!el.querySelector('.rg-group-lazy');
  el.outerHTML = tileGroupHtml(family, el.getBoundingClientRect().width || 360);
  if (wasLazy) {
    var next = body.querySelector('.rg-tile-group[data-group-fam="' + family + '"] .rg-group-sheet:not(.rg-group-lazy)');
    if (next) next.classList.add('rg-sheet-fade');
  }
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

function tileTipShapeSvg(code, ariaLabel) {
  if (code >= 0x101 && code <= 0x103) {
    var k = code - 0x100;
    var g = typeof STAIRS_GLYPH !== 'undefined' ? STAIRS_GLYPH[k] : '◢';
    return '<span class="rg-tt-coll-box rg-tt-coll-glyph" aria-label="' + escH(ariaLabel) + '">' + g + '</span>';
  }
  var poly = typeof COLL_SHAPES !== 'undefined' ? COLL_SHAPES[code] : '';
  return '<svg class="rg-tt-coll-box" viewBox="0 0 16 16" aria-label="' + escH(ariaLabel) + '">'
    + '<rect x="1" y="1" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"'
    + (code === 0 ? ' stroke-dasharray="2.5 2"' : '') + '/>'
    + (poly ? '<polygon points="' + poly + '" fill="currentColor" fill-opacity=".65"/>' : '')
    + '</svg>';
}

function tileTipCollRow(sheet, slot, layer) {
  var id = slot[2];
  var dist = sheet.collDist && sheet.collDist[id] ? sheet.collDist[id][layer === 'canopy' ? 1 : 0] : null;
  if (!dist || !dist.length) {
    var stairs = typeof tileStairsFor === 'function' ? tileStairsFor(slot, layer, 0) : 0;
    if (stairs) dist = [[0x100 + stairs, 100]];
    else {
      var c = typeof tileCollisionFor === 'function' ? tileCollisionFor(slot, layer) : null;
      dist = c ? [[c.shape, c.pct]] : [];
    }
  }
  var items = dist.length
    ? dist.map(function (pair) {
      var lbl = pair[0] >= 0x101 ? 'stairs' : (pair[0] === 0 ? 'open' : pair[0] === 0x0f ? 'solid' : '0x' + pair[0].toString(16));
      return '<div class="rg-tt-coll-item">' + tileTipShapeSvg(pair[0], lbl + ' ' + pair[1] + '%')
        + '<span class="rg-tt-coll-pct">' + pair[1] + '%</span></div>';
    }).join('')
    : '<div class="rg-tt-coll-item">' + tileTipShapeSvg(0, 'no vanilla data')
      + '<span class="rg-tt-coll-pct">—</span></div>';
  return '<div class="rg-tt-sec"><div class="rg-tt-sec-h">Collision</div>'
    + '<div class="rg-tt-coll-row">' + items + '</div></div>';
}

function tileTipStatGroup(title, pairs, fmt) {
  if (!pairs || !pairs.length) return '';
  var items = pairs.map(function (p) {
    var info = fmt(p[0]);
    return '<div class="rg-tt-coll-item" title="' + escH(info.lbl + ' ' + p[1] + '%') + '">'
      + '<span class="rg-tt-ico ' + info.cls + '" aria-label="' + escH(info.lbl) + '">' + info.txt + '</span>'
      + '<span class="rg-tt-coll-pct">' + p[1] + '%</span></div>';
  }).join('');
  return '<div class="rg-tt-sec rg-tt-metric"><div class="rg-tt-sec-h">' + title + '</div>'
    + '<div class="rg-tt-stat-row">' + items + '</div></div>';
}

function tileTipFlipSvg(code) {
  if (code === 0) return '—';
  var s = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  if (code === 1) return s + '<path d="M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3"/></svg>';
  if (code === 2) return s + '<path d="M8 2v12M5 5l3-3 3 3M5 11l3 3 3-3"/></svg>';
  return s + '<path d="M3 13L13 3M8 3h5v5M3 8v5h5"/></svg>';
}

function tileTipMetricsHtml(sheet, slot) {
  var st = sheet.tileStats && sheet.tileStats[slot[2]];
  var lay = st && st.lay && st.lay.length ? st.lay : null;
  if (!lay) {
    var c = slot[4] || 0, t = slot[5] || 0, tot = c + t;
    if (tot > 0) {
      lay = [];
      if (c > 0) lay.push([0, Math.round((c * 100) / tot)]);
      if (t > 0) lay.push([1, Math.round((t * 100) / tot)]);
      lay.sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; });
      lay = lay.filter(function (p) { return p[1] > 0; });
    }
  }
  var layHtml = tileTipStatGroup('Layer', lay, function (k) {
    return k === 0 ? { txt: 'FG', cls: 'rg-tt-ico-fg', lbl: 'FG' } : { txt: 'BG', cls: 'rg-tt-ico-bg', lbl: 'BG' };
  });
  var flipHtml = tileTipStatGroup('Mirror', st && st.flip, function (k) {
    var lbl = k === 1 ? 'H-flip' : k === 2 ? 'V-flip' : k === 3 ? 'HV-flip' : 'normal';
    return { txt: tileTipFlipSvg(k), cls: k === 0 ? 'rg-tt-ico-norm' : 'rg-tt-ico-flip', lbl: lbl };
  });
  var priHtml = tileTipStatGroup('Priority', st && st.pri, function (k) {
    return k === 1 ? { txt: 'P1', cls: 'rg-tt-ico-p1', lbl: 'priority 1' } : { txt: 'P0', cls: 'rg-tt-ico-p0', lbl: 'priority 0' };
  });
  var inner = layHtml + flipHtml + priHtml;
  return inner ? '<div class="rg-tt-metrics">' + inner + '</div>' : '';
}

function tileTipTagsHtml(sheet, slot, catFlags) {
  var id = slot[2];
  var st = sheet.tileStats && sheet.tileStats[id];
  var items = [];
  var push = function (pct, html) { items.push({ pct: pct, idx: items.length, html: html }); };
  var fmtTag = function (k, pct, sub) {
    if (k === 'cuttable') return '<span class="rg-tt-pill">' + (sub === 'cut' ? 'Cut ' : 'Cuttable ') + pct + '%</span>';
    if (k === 'drift') return '<span class="rg-tt-pill rg-tt-drift">Drift' + (sub ? ' ' + sub : '') + ' ' + pct + '%</span>';
    if (k === 'btrig') return '<span class="rg-tt-pill rg-tt-btrig">B-trigger ' + pct + '%</span>';
    if (k === 'stepon') return '<span class="rg-tt-pill rg-tt-stepon">Step-on ' + pct + '%</span>';
    if (k === 'deflect') return '<span class="rg-tt-pill">Deflect ' + pct + '%</span>';
    if (k === 'stairs') return '<span class="rg-tt-pill">Stairs' + (sub ? ' ' + sub : '') + ' ' + pct + '%</span>';
    if (k === 'canopy') return '<span class="rg-tt-pill rg-tt-lay-front">Canopy ' + pct + '%</span>';
    if (k === 'dual') return '<span class="rg-tt-pill">2-layer ' + pct + '%</span>';
    if (k === 'object') return '<span class="rg-tt-pill">Object ' + pct + '%</span>';
    return '';
  };
  if (st && st.tags) {
    for (var i = 0; i < st.tags.length; i++) {
      var tg = st.tags[i];
      var h = fmtTag(tg[0], tg[1], tg[2]);
      if (h) push(tg[1], h);
    }
  } else {
    if (slot[10]) push(100, '<span class="rg-tt-pill">' + (slot[10] === 2 ? 'Cut' : slot[10] === 1 ? 'Cuttable' : 'Cut±') + '</span>');
    var sp = slot[16] & 0x0f;
    if (sp & 1) {
      var dArr = { 8: '↑', 9: '↗', 10: '→', 11: '↘', 12: '↖', 13: '←', 14: '↙', 15: '↓' }[(slot[16] >> 4) & 0x0f] || '';
      push(100, '<span class="rg-tt-pill rg-tt-drift">Drift' + (dArr ? ' ' + dArr : '') + '</span>');
    }
    if (sp & 2) push(100, '<span class="rg-tt-pill">Deflect</span>');
    if (sp & 4) push(100, '<span class="rg-tt-pill rg-tt-btrig">B-trigger</span>');
    if (sp & 8) push(100, '<span class="rg-tt-pill rg-tt-stepon">Step-on</span>');
    if (catFlags & 2) push(100, '<span class="rg-tt-pill rg-tt-lay-front">Canopy</span>');
    if (catFlags & 4) push(100, '<span class="rg-tt-pill">2-layer</span>');
  }
  if (slot[13] === 1 || slot[13] === 2) {
    var a = sheet.animations && sheet.animations[slot[14]];
    var n = a ? a.frames.length : 0;
    var aTxt = slot[13] === 1 ? ('Anim ' + (n ? n + 'f' : '')) : ('Frame ' + (slot[15] + 1) + (n ? '/' + n : ''));
    push(100, '<span class="rg-tt-pill rg-tt-anim">' + aTxt.trim() + '</span>');
  } else if (sheet.paletteCycle && sheet.paletteCycle.tiles && sheet.paletteCycle.tiles[id]) {
    push(100, '<span class="rg-tt-pill rg-tt-anim">Pal ×' + sheet.paletteCycle.tiles[id].span + '</span>');
  }
  var rel = typeof relatedScore === 'function' ? relatedScore(id) : 0;
  if (rel >= 50) push(rel, '<span class="rg-tt-pill rg-tt-rel">Match ' + rel + '%</span>');
  if (!items.length) return '';
  items.sort(function (x, y) { return y.pct - x.pct || x.idx - y.idx; });
  return '<div class="rg-tt-tags">' + items.map(function (it) { return it.html; }).join('') + '</div>';
}

function tileTipCombosHtml(sheet, slot) {
  var list = sheet.combos && sheet.combos[slot[2]];
  if (!list || !list.length || list.length > 6) return '';
  var chips = list.map(function (m, i) {
    // [partner, partnerFamily, role, shape, uses]
    return '<div class="rg-tt-combo" data-combo-i="' + i + '" title="#' + m[0] + ' · ' + m[2].toUpperCase() + ' · ×' + m[4] + '">'
      + '<i class="rg-tt-combo-bg"></i><i class="rg-tt-combo-fg"></i>'
      + '<span class="rg-tt-combo-id">#' + m[0] + '</span></div>';
  }).join('');
  return '<div class="rg-tt-combos"><div class="rg-tt-combos-h">Combos · ' + list.length + '</div>'
    + '<div class="rg-tt-combo-list">' + chips + '</div></div>';
}

function tileTipBuildHtml(sheet, slot) {
  var id = slot[2];
  var catFlags = (slot.length > 17 ? slot[17] : 0) || ((slot[16] || 0) >> 8);
  var isUnused = (catFlags & 1) !== 0;
  var count = isUnused ? 'unused' : tileTipFmtCount(slot[3]);
  var layer = typeof tilePaintLayer === 'function' ? tilePaintLayer(id) : 'terrain';
  return '<div class="rg-tt-thumb"><i class="rg-tt-art"></i></div>'
    + '<div class="rg-tt-info">'
    + '<div class="rg-tt-head"><b class="rg-tt-id">#' + id + '</b><span class="rg-tt-cnt">' + escH(count) + '</span></div>'
    + tileTipCollRow(sheet, slot, layer)
    + tileTipMetricsHtml(sheet, slot)
    + tileTipTagsHtml(sheet, slot, catFlags)
    + tileTipCombosHtml(sheet, slot)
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
  var boxes = tip.querySelectorAll('.rg-tt-coll-box:not(.rg-tt-coll-glyph)');
  if (typeof LEVEL_COLORS !== 'undefined' && typeof editLevel === 'function') {
    var lvColor = LEVEL_COLORS[editLevel()];
    for (var bi = 0; bi < boxes.length; bi++) boxes[bi].style.color = lvColor;
  }
  var comboList = sheet.combos && sheet.combos[gid];
  if (comboList && comboList.length <= 6) {
    var findInSheets = function (targetGid, prefFam) {
      var order = prefFam != null && _famSheets[prefFam] ? [prefFam, fam] : [fam];
      for (var oi = 0; oi < order.length; oi++) {
        var s = _famSheets[order[oi]];
        if (!s || s === 'pending' || !s.slots || !s.imageUri) continue;
        for (var si = 0; si < s.slots.length; si++) {
          if (s.slots[si][2] === targetGid) return { s: s, at: si };
        }
      }
      return null;
    };
    var paintMini = function (el, hit) {
      if (!el || !hit) return false;
      var col2 = hit.at % hit.s.columns, row2 = Math.floor(hit.at / hit.s.columns);
      el.style.width = hit.s.cell + 'px';
      el.style.height = hit.s.cell + 'px';
      el.style.backgroundImage = 'url(' + hit.s.imageUri + ')';
      el.style.backgroundPosition = '-' + (col2 * hit.s.cell) + 'px -' + (row2 * hit.s.cell) + 'px';
      return true;
    };
    var cEls = tip.querySelectorAll('.rg-tt-combo[data-combo-i]');
    for (var ci = 0; ci < cEls.length; ci++) {
      var m = comboList[Number(cEls[ci].dataset.comboI)];
      if (!m) continue;
      var partnerHit = findInSheets(m[0], m[1]);
      if (!partnerHit) continue;
      var selfHit = { s: sheet, at: at };
      var bgHit = m[2] === 'bg' ? partnerHit : selfHit;
      var fgHit = m[2] === 'fg' ? partnerHit : selfHit;
      var okBg = paintMini(cEls[ci].querySelector('.rg-tt-combo-bg'), bgHit);
      var okFg = paintMini(cEls[ci].querySelector('.rg-tt-combo-fg'), fgHit);
      if (okBg && okFg) {
        cEls[ci].classList.add('has-art');
        var lblEl = cEls[ci].querySelector('.rg-tt-combo-id');
        if (lblEl) lblEl.hidden = true;
      }
    }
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
