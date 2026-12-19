// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: the Tile tab's TILE FAMILIES section — the seven families this
// draft has loaded.
//
// A family id is not a name. The old picker made you choose one out of a
// paged list of 329 numbers before it would show you anything; a card shows
// its most-placed tiles first, so the art is the label. Cards also do the
// filtering: select some and the tile list narrows to them, select none and
// it is unfiltered.
//
// **Adopted families only** (§8a.2, docs/map-editor-redesign-plan.md).
// Phase 8a put the ~320 unadopted candidates behind their own "add a family"
// disclosure — a search-by-id menu and a paged candidate grid. §8a.2 removed
// that disclosure: "add family is obsolete (especially if there are already
// 7 families loaded)." The **implicit** adoption path it was in front of is
// untouched and does all the same work — clicking any tile from a family
// this draft has not loaded yet (`editUseFamilyTile` -> `editPlanFamilyFor`)
// plans it a free slot, and painting one of its tiles loads it, which is why
// the explicit browse-first control was obsolete rather than load-bearing.
//
// Two states, like the mock: collapsed is a strip of seven slots (art plus
// graphic count, empty slots dashed), expanded is the card grid. The collapse
// rides `_panelOpen.families` and `data-panel`, the same mechanism every other
// section uses — this one just draws something when it is shut.
//
// The adjacency model that used to live here is map-editor-relations.js.
//
// Owns: _chipSel, _chipPreviews.
//
// See docs/map-format/map-editor-window.md §4.

/** familyId -> true for every family currently filtering the tile list. */
var _chipSel = {};
/** The two-tiles-per-family sheet, once fetched. */
var _chipPreviews = null;
/** Whether the inline family picker is open, its search query, and locked notice. */
var _famPickerOpen = false;
var _famPickerFilter = '';
var _famLockedHint = false;

/**
 * Ask for every family's chip art.
 *
 * Two tiles each, and that is a host constraint rather than a taste one:
 * `buildFamilyPreviews` (room-draft.ts) caps the sheet at 40 families unless
 * `columns <= CHIP_TILES` (2), and all 329 have to fit one PNG. So a card
 * shows two swatches where the mock draws three.
 */
function requestChipPreviews() {
  if (_chipPreviews || !_famCatalogue || typeof vs === 'undefined' || !vs) return;
  _chipPreviews = 'pending';
  vs.postMessage({
    command: 'requestFamilyPreviews', tiles: 2,
    families: _famCatalogue.map(function (f) { return f.id; }),
  });
}

function applyChipPreviews(msg) {
  _chipPreviews = msg.previews;
  renderEditPanels();
}

function chipArtStyle(familyId) {
  // A converted room's families come with their own strip (rooms-imported.js).
  var pv = importedFamily(familyId) ? importedPreviews(familyId) : _chipPreviews;
  if (!pv || pv === 'pending') return '';
  var row = pv.families.indexOf(familyId);
  if (row < 0) return '';
  return 'background-image:url(' + pv.imageUri + ');background-position:0 -' + (row * pv.cell) + 'px';
}

/** The catalogue entry for a family, or null — a slot can hold an id it never knew. */
function chipMeta(familyId) {
  var all = _famCatalogue || [];
  for (var i = 0; i < all.length; i++) if (all[i].id === familyId) return all[i];
  return importedFamily(familyId);
}

/** Short single-line family tooltip. */
function chipTitle(familyId, slot) {
  var f = chipMeta(familyId);
  return escH('Family ' + familyName(familyId)
    + (f && f.areas.length ? ' · ' + f.areas.join(', ') : '')
    + (f ? ' · ' + f.tiles + ' tiles' : '')
    + (slot >= 0 ? ' · slot ' + (slot + 1) : ' · click to load'));
}

// ---------------------------------------------------------------------------
// The section
// ---------------------------------------------------------------------------

/** Collapsed: the seven slots as art, with what each one buys. */
function familyStripHtml(fams) {
  var html = '<div class="rg-fam-strip">';
  for (var i = 0; i < 7; i++) {
    var id = fams[i];
    if (id === undefined) {
      html += '<button class="rg-fam-slot empty" data-fam-add="1"'
        + ' title="' + escH('Palette slot ' + (i + 1) + ' is free — ' + (editLocked()
          ? 'unlock the map to add a family' : 'click to go to the other families; picking one of '
          + 'their tiles adopts it')) + '">+</button>';
      continue;
    }
    var meta = chipMeta(id);
    html += '<button class="rg-fam-slot' + (_chipSel[id] ? ' sel' : '') + '"'
      + ' data-chip="' + id + '" title="' + chipTitle(id, i) + '">'
      + '<i class="rg-chip-art" style="' + chipArtStyle(id) + '"></i>'
      + '<span class="rg-fam-n">' + (meta ? meta.tiles : '?') + '</span></button>';
  }
  return html + '</div>';
}

/** One card: art, id, where it is from, how much art it has, and its action. */
function familyCardHtml(f, slot) {
  return '<div class="rg-fam-card' + (_chipSel[f.id] ? ' sel' : '')
    + (slot >= 0 ? ' adopted' : '') + '">'
    + '<button class="rg-fam-body" data-chip="' + f.id + '" title="' + chipTitle(f.id, slot) + '">'
    + '<i class="rg-chip-art" style="' + chipArtStyle(f.id) + '"></i>'
    + '<span class="rg-fam-meta"><b>' + escH(familyName(f.id)) + '</b>'
    + (f.tiles ? '<span class="rg-fam-n">' + f.tiles + '</span>' : '') + '</span>'
    + '<span class="rg-fam-where">' + escH(f.areas[0] || 'unused') + '</span>'
    + '</button>'
    + (slot >= 0
      ? '<button class="rg-fam-x" data-chip-drop="' + slot + '"'
        + ' title="' + escH('Free palette slot ' + (slot + 1)
          + '. Cells already drawn in family ' + familyName(f.id) + ' go invalid until it comes back.') + '">×</button>'
      : '<button class="rg-fam-x rg-fam-plus" data-chip-adopt="' + f.id + '"'
        + ' title="' + escH('Load family ' + familyName(f.id) + ' into a free palette slot') + '">+</button>')
    + '</div>';
}

function chipArtObj(familyId) {
  var pv = importedFamily(familyId) ? importedPreviews(familyId) : _chipPreviews;
  if (!pv || pv === 'pending') return null;
  var row = pv.families.indexOf(familyId);
  if (row < 0) return null;
  return { uri: pv.imageUri, y: row * pv.cell };
}

function positionFamPicker() {
  var menu = typeof document !== 'undefined' ? document.getElementById('rg-fam-menu') : null;
  if (!menu) return;
  var anchor = document.querySelector('.rg-fam-addcard') || document.querySelector('.rg-fam-strip') || document.querySelector('.rg-fam-sec');
  if (!anchor || !anchor.getBoundingClientRect) return;
  var a = anchor.getBoundingClientRect();
  var mw = menu.offsetWidth || 320;
  var mh = menu.offsetHeight || 280;
  var pad = 8;
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
  var vh = (typeof window !== 'undefined' && window.innerHeight) || 768;
  var left = a.left - mw - 8;
  var top = a.top;
  if (left < pad) {
    left = Math.max(pad, Math.min(vw - mw - pad, a.left));
    top = a.bottom + 6;
  }
  if (top + mh > vh - pad) top = Math.max(pad, vh - mh - pad);
  if (top < pad) top = pad;
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

function applyFamPickerArt() {
  var menu = typeof document !== 'undefined' ? document.getElementById('rg-fam-menu') : null;
  if (!menu) return;
  var nodes = menu.querySelectorAll('[data-picker-art]');
  for (var i = 0; i < nodes.length; i++) {
    var art = chipArtObj(Number(nodes[i].dataset.pickerArt));
    if (!art) continue;
    nodes[i].style.backgroundImage = 'url(' + art.uri + ')';
    nodes[i].style.backgroundPosition = '0 -' + art.y + 'px';
  }
}

/** Inline picker for adding an unadopted family into a free palette slot. */
function familyPickerHtml(fams) {
  if (!_famCatalogue) {
    return '<div class="rg-fam-menu" id="rg-fam-menu"><div class="rg-fam-note">loading families…</div></div>';
  }
  var q = (_famPickerFilter || '').trim().toLowerCase();
  var matches = _famCatalogue.filter(function (f) {
    if (fams.indexOf(f.id) >= 0) return false;
    if (!q) return true;
    var hay = (f.id + ' ' + familyName(f.id) + ' ' + (f.areas || []).join(' ') + ' ' + (f.names || []).join(' ')).toLowerCase();
    return hay.indexOf(q) >= 0;
  }).sort(function (a, b) {
    return b.tiles - a.tiles || a.id - b.id;
  });
  var shown = matches.slice(0, 60);
  var html = '<div class="rg-fam-menu" id="rg-fam-menu">'
    + '<div class="rg-fam-menu-h">'
    + '<input class="rg-fam-filter" id="rg-fam-picker-q" type="search" autocomplete="off" spellcheck="false"'
    + ' placeholder="Search id, area, or room…" value="' + escH(_famPickerFilter) + '">'
    + '<button class="rg-fam-close" data-fam-add="close" title="Close" aria-label="Close">×</button>'
    + '</div>';
  if (!shown.length) {
    return html + '<div class="rg-fam-note">No matching families</div></div>';
  }
  html += '<div class="rg-fam-picker-grid">';
  for (var i = 0; i < shown.length; i++) {
    var f = shown[i];
    html += '<button class="rg-fam-pick" data-chip-adopt="' + f.id + '" title="' + chipTitle(f.id, -1) + '">'
      + '<i class="rg-chip-art" data-picker-art="' + f.id + '"></i>'
      + '<span class="rg-fam-meta"><b>' + escH(familyName(f.id)) + '</b>'
      + (f.tiles ? '<span class="rg-fam-n">' + f.tiles + '</span>' : '') + '</span>'
      + '<span class="rg-fam-where">' + escH((f.areas && f.areas[0]) || 'unused') + '</span>'
      + '</button>';
  }
  html += '</div>';
  if (matches.length > shown.length) {
    html += '<div class="rg-fam-note">Showing ' + shown.length + ' of ' + matches.length + ' — type to narrow</div>';
  }
  return html + '</div>';
}

/**
 * The whole section: its own header, then one of the two states.
 *
 * The header is unconditional — including before the catalogue arrives. A
 * section that is simply absent for the first second reads as a missing
 * feature, and the count is the one thing that is knowable without the
 * catalogue at all (it is the draft's own `families` array).
 */
function familiesSectionHtml() {
  if (!_famCatalogue) requestFamilyCatalogue();
  else requestChipPreviews();

  var fams = editFamilies();
  var used = 0;
  for (var i = 0; i < 7; i++) if (fams[i] !== undefined) used += 1;
  var open = _panelOpen.families !== false;
  var locked = editLocked();
  var hasFree = editFreeFamilySlot() >= 0;
  if (!locked) _famLockedHint = false;
  if (locked || !hasFree) _famPickerOpen = false;

  var html = '<div class="rg-fam-sec">'
    + '<div class="rg-sec-h" data-panel="families" title="' + escH(used + '/7 palette slots · click a family to filter') + '">'
    + '<span class="rg-panel-caret">' + (open ? '▾' : '▸') + '</span>'
    + '<span class="rg-sec-name">tile families</span>'
    + '<span class="rg-sec-count' + (used >= 7 ? ' full' : '') + '">' + used + '/7 active</span>'
    + '</div>';

  if (!_famCatalogue) {
    return html + '<div class="rg-fam-note">loading the families…</div></div>';
  }

  html += open
    ? '<div class="rg-fam-grid">'
      // A slot can hold an id the catalogue never listed (a drafted room
      // borrowing one, say) — it still gets a card, so the palette is never
      // silently one slot short. Only the art and count are missing.
      + fams.map(function (id, slot) {
        if (id === undefined) return '';
        return familyCardHtml(chipMeta(id) || { id: id, tiles: 0, areas: [], names: [] }, slot);
      }).join('')
      + (hasFree && !locked ? '<button class="rg-fam-card rg-fam-addcard' + (_famPickerOpen ? ' on' : '') + '" data-fam-add="1"'
        + ' title="' + (_famPickerOpen ? 'Close family picker' : 'Add a tile family to a free slot') + '">'
        + (_famPickerOpen ? 'Close picker' : '+ add a family') + '</button>' : '')
      + '</div>'
    : familyStripHtml(fams);

  if (_famLockedHint && locked) {
    html += '<div class="rg-fam-note">Map is locked — click the lock button in the top-right header to unlock</div>';
  }
  if (_famPickerOpen && !locked && hasFree) {
    html += familyPickerHtml(fams);
  }

  var picked = Object.keys(_chipSel).length;
  if (picked) {
    html += '<button class="rg-fam-clear" data-chip="clear">showing ' + picked + ' famil'
      + (picked === 1 ? 'y' : 'ies') + ' — show all</button>';
  }
  return html + '</div>';
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Toggle a family's place in the tile-list filter. */
function chipToggle(id) {
  if (id === 'clear') { _chipSel = {}; renderEditPanels(); return; }
  var key = Number(id);
  if (_chipSel[key]) delete _chipSel[key];
  else _chipSel[key] = true;
  renderEditPanels();
}

/** Open/close the inline family picker, or show an inline hint when locked. */
function chipAddFamily(mode) {
  if (mode === 'close') {
    _famPickerOpen = false;
    _famPickerFilter = '';
    renderEditPanels();
    return;
  }
  if (editLocked()) {
    _famLockedHint = true;
    editNote('This map is locked — unlock it in the top-right header to add a family');
    renderEditChrome();
    var lock = document.getElementById('rg-lock-btn');
    if (lock) {
      lock.classList.remove('rg-flash');
      void lock.offsetWidth;
      lock.classList.add('rg-flash');
      setTimeout(function () { lock.classList.remove('rg-flash'); }, 750);
    }
    return;
  }
  if (editFreeFamilySlot() < 0) {
    editNote('All 7 family slots are full — remove one (×) first');
    return;
  }
  if (!_famCatalogue) {
    _famPickerOpen = true;
    requestFamilyCatalogue();
    renderEditPanels();
    return;
  }
  _famPickerOpen = !_famPickerOpen;
  if (!_famPickerOpen) _famPickerFilter = '';
  else requestChipPreviews();
  renderEditPanels();
  if (_famPickerOpen) {
    positionFamPicker();
    var q = document.getElementById('rg-fam-picker-q');
    if (q && q.focus) q.focus();
  }
}

/** Put a family in a free slot from the inline picker (undoable). */
function chipAdopt(id) {
  var fid = Number(id);
  editBegin();
  var got = editAdoptFamilyFor(fid);
  editEnd();
  if (got.ok) {
    _famPickerOpen = false;
    _famPickerFilter = '';
    if (Object.keys(_chipSel).length) _chipSel = {};
    if (typeof ensureFamilySheet === 'function') ensureFamilySheet(fid);
    editNote(got.added ? 'family ' + familyName(fid) + ' loaded into slot ' + (got.slot + 1)
      : 'family ' + familyName(fid) + ' is already in slot ' + (got.slot + 1));
  } else {
    editNote(got.why);
  }
  renderEditChrome();
}

/**
 * Free a slot — and mean it.
 *
 * The old `×` carried the picker's own data attribute, so it opened the
 * browser to *swap* the family and never cleared anything. This clears it,
 * and the Tile tab's invalid-family banner (map-editor-stranded.js) picks up
 * whatever that invalidated.
 */
function chipDrop(slot) {
  var fams = editFamilies();
  var gone = fams[Number(slot)];
  editBegin(); // one undo step (map-editor-history.js)
  editClearFamily(Number(slot));
  editEnd();
  delete _chipSel[gone];
  var stranded = editStrandedCells().length;
  editNote('family ' + gone + ' removed from slot ' + (Number(slot) + 1)
    + (stranded ? ' — ' + stranded + ' placed cell' + (stranded === 1 ? '' : 's')
      + ' still need it' : ''));
  renderEditChrome();
}
