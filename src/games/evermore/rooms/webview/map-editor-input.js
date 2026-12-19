// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: clicks on the editor's *chrome* — the tool bar, the panels,
// the composer — routed to whatever they mean, plus the status line and
// the edit-mode toggle. The map's own pointer gestures are
// map-editor-gestures.js.
//
// Owns: _editPendingNote, _editPanelRoom.

/** A stamp was clicked in the palette or the composer preview. */
function editOnStampPicked(index) {
  var d = editDraft();
  if (!d || !d.on) return false;
  var slot = _editCompose.pick;
  if (slot && _editCompose.armed) {
    var w = editStampWords(_mtPalette, index);
    if (w) _editCompose[slot] = slot === 'collision' ? w.collision : w[slot];
    _editCompose.armed = false;
    renderComposer();
    return true;
  }
  d.brush = index;
  renderEditChrome();
  return false;
}

/** Raw graphic clicked: fill armed composer slot or arm as brush. */
function editOnTilePicked(word, graphicId) {
  var d = editDraft();
  if (!d || !d.on || word == null) return false;

  if (_editCompose.armed) {
    if (_editCompose.pick === 'collision') {
      editNote('a graphic carries no collision — click a stamp for that');
      return false;
    }
    _editCompose[_editCompose.pick] = word;
    _editCompose.armed = false;
    renderComposer();
    return true;
  }

  // Match editUseFamilyTile precedence: explicit override, else vanilla majority layer hint.
  var prefer = _layerForce || editLayerPreference(graphicId);
  var index = editBrushFromTile(_mtPalette, word, prefer);
  if (index < 0) return false;
  _brushTile = null;   // the room's own sheet marks its selection with _mtSlot
  editArmBrush();
  editNote('brush: stamp #' + index + ' — '
    + (prefer === 'canopy' ? 'drawn over what it is painted on' : 'ground, nothing over it')
    + ', no collision yet. Paint on the map.');
  if (index >= _mtPalette.count) requestComposedPreview();
  renderEditChrome();
  return true;
}

/** Hold a one-shot message for the next renderEditChrome() status-bar write. */
var _editPendingNote = '';
function editNote(text) {
  _editPendingNote = text;
  var el = document.getElementById('rg-edit-count');
  if (el) el.textContent = text;
}

/** Redraw just the composer block, keeping the palette sheet untouched. */
function renderComposer() {
  var host = document.getElementById('rg-compose');
  if (!host) return;
  host.innerHTML = buildComposerHtml() + buildConstructsHtml();
  renderComposerPreview();
}

/** All clickable dataset keys (walk-up handles nested icons/spans inside buttons). */
var EDIT_CLICK_KEYS = ['editTool', 'editAct', 'editPick', 'panel',
  'famTile', 'famAdd', 'construct', 'chip', 'chipDrop', 'chipAdopt',
  'brushFlip', 'tileFilter', 'tileFilterClear', 'tileShape', 'tileFrames', 'strandedFix', 'strandedDrop', 'nbSide', 'nbCentre', 'nbUse',
  'nbMode', 'nbRegenerate', 'nbFillSize', 'nbFillStamp', 'nbExampleStamp', 'nbExampleRoom', 'nbTilePick', 'nbFamPick',
  'layerForce', 'deco', 'decoSave', 'widget', 'widgetArmVar', 'widgetEdit', 'widgetAct', 'animSel', 'animFrame', 'animAct', 'animTiming', 'animPreset',
  'palAnimSel', 'palAnimAct', 'palAnimFrame',
  'placedSel', 'placedRemove', 'placedDisband', 'placedToggle', 'placedVarIdx', 'placedObjFrame',
  'objectSel', 'objectToggle', 'objectFrame', 'objectAddFrame', 'objectRemove', 'objectRemoveFrame',
  'objectConfirmRemoveFrame', 'objectCancelRemoveFrame', 'objectMoveFrame', 'objectPlay', 'editInfoSub', 'editAnimSub', 'familySet',
  'decoFlag', 'mtIndex', 'mtSlot', 'editActiveTab',
  'editSpecial', 'editSpecialMenu', 'editLayersMenu', 'editTriggerMenu', 'editObjectMenu', 'editAnimMenu', 'editMoreMenu',
  'editToolMenu', 'triggerRef', 'triggerRemove', 'triggerKind', 'triggerEnter', 'triggerToggle', 'listLoot', 'editLevel', 'editCollisionMenu', 'collisionMode', 'collPick', 'collMode', 'collSlide', 'collVanilla'];

/** All filter/action dropdown menus sharing one toggle and outside-click sweep. */
var EDIT_FILTER_MENUS = [
  { key: 'editSpecialMenu', id: 'rg-special-dropdown' },
  { key: 'editLayersMenu', id: 'rg-layers-dropdown' },
  { key: 'editTriggerMenu', id: 'rg-trigger-dropdown' },
  { key: 'editObjectMenu', id: 'rg-object-dropdown' },
  { key: 'editAnimMenu', id: 'rg-anim-dropdown' },
  { key: 'editMoreMenu', id: 'rg-more-dropdown' },
  { key: 'editToolMenu', id: 'rg-tool-dropdown' },
  { key: 'editCollisionMenu', id: 'rg-collision-dropdown' },
];

/** The nearest ancestor (including `el`) that carries one of those keys. */
function editClickTarget(el, root) {
  for (var n = el; n && n !== root; n = n.parentNode) {
    if (!n.dataset) continue;
    for (var i = 0; i < EDIT_CLICK_KEYS.length; i++) {
      var v = n.dataset[EDIT_CLICK_KEYS[i]];
      if (v !== undefined && v !== '') return n;
    }
  }
  return el;
}

/** The room the delegated handler acts on; re-pointed on every render. */
var _editPanelRoom = null;

/** Clamp an open filter popup horizontally within the viewport so it never clips off-screen. */
function positionFilterPopup(menu) {
  if (!menu || typeof window === 'undefined') return;
  menu.style.left = '';
  menu.style.right = '';
  menu.style.transform = '';
  var r = menu.getBoundingClientRect();
  if (!r.width) return;
  var pad = 8;
  if (r.right > window.innerWidth - pad) {
    menu.style.left = 'auto';
    menu.style.right = '0';
    r = menu.getBoundingClientRect();
  }
  if (r.left < pad) {
    menu.style.left = '0';
    menu.style.right = 'auto';
    menu.style.transform = 'translateX(' + Math.round(pad - r.left) + 'px)';
  }
}

/** Close all open editor filter popups. Returns true if at least one was open. */
function closeAllFilterMenus(exceptId) {
  var closed = false;
  EDIT_FILTER_MENUS.forEach(function (m) {
    if (m.id === exceptId) return;
    var menu = document.getElementById(m.id);
    if (menu && !menu.hidden) { menu.hidden = true; closed = true; }
  });
  return closed;
}

/** Global click-outside dismissal so clicking rail, dock, or top tabs closes open popups. */
function bindGlobalMenuClose() {
  if (typeof document === 'undefined' || document._rgMenusBound) return;
  document._rgMenusBound = true;
  document.addEventListener('click', function (e) {
    var tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('.rg-filter-group')) return;
    closeAllFilterMenus(null);
    if (typeof _famPickerOpen !== 'undefined' && _famPickerOpen) {
      var inside = tgt && tgt.closest && (tgt.closest('#rg-fam-menu') || tgt.closest('[data-fam-add]'));
      if (!inside && typeof chipAddFamily === 'function') chipAddFamily('close');
    }
  });
}

/** Delegated click/input/change handler bound once per panel node. */
function bindEditControls(panel, room) {
  _editPanelRoom = room;
  bindGlobalMenuClose();
  if (!panel || panel.dataset.editBound) return;
  panel.dataset.editBound = '1';

  // The Widgets search is the one text input left in the editor — the Tile
  // tab's family filter went with the add-a-family disclosure (§8a.2).
  // Delegated on `input` so it survives the redraws it causes.
  panel.addEventListener('input', function (e) {
    if (!e.target) return;
    if (e.target.id === 'rg-deco-filter') {
      _decoFilter = e.target.value;
      renderEditPanels();
    }
    if (e.target.id === 'rg-fam-picker-q') {
      _famPickerFilter = e.target.value;
      renderEditPanels();
    }
    if (typeof animInputHandler === 'function' && animInputHandler(e)) return;
  });

  // A header field (map-editor-info.js) takes its value when you leave it or press Enter.
  panel.addEventListener('change', function (e) {
    if (e.target && e.target.dataset && e.target.dataset.headerField) infoHeaderInput(e.target);
    if (typeof animInputHandler === 'function' && animInputHandler(e)) return;
    if (typeof objectHoldInputHandler === 'function' && objectHoldInputHandler(e)) return;
  });
  // The map's or widget's name on the name line (map-editor-custom-store.js).
  bindNameFields(panel);

  // Scroll-to-cycle on the neighbour card's sides (map-editor-neighbours.js).
  // Not passive: it has to preventDefault, or the dock scrolls as well.
  // Stop propagation from the dock so the same wheel event is not handled
  // twice when the dock is inside #room-detail.
  panel.addEventListener('wheel', function (e) {
    if (panel.id === 'rg-dock') e.stopPropagation();
    neighbourWheel(e);
  }, { passive: false });

  panel.addEventListener('click', function (e) {
    // The dock contains its own tab panels; when it is nested inside
    // #room-detail the room-detail copy of this listener would otherwise
    // see the same click and toggle state twice.
    if (panel.id === 'rg-dock') e.stopPropagation();
    var t = editClickTarget(e.target, panel);
    if (!t || !t.dataset) return;

    var hitMenu = null;
    EDIT_FILTER_MENUS.forEach(function (m) { if (t.dataset[m.key]) hitMenu = m; });
    closeAllFilterMenus(hitMenu ? hitMenu.id : (e.target && e.target.closest ? (e.target.closest('.rg-filter-popup') || {}).id : null));
    if (hitMenu) {
      var open = document.getElementById(hitMenu.id);
      if (open) {
        open.hidden = !open.hidden;
        if (!open.hidden) positionFilterPopup(open);
      }
      return;
    }

    if (editLocked() && editLockBlocks(t)) {
      editNote('This map is locked — click the lock button in the top-right header to unlock it');
      renderEditChrome();
      return;
    }
    if (t.dataset.editSpecial) {
      var ds = editDraft();
      if (ds) {
        // A radio pick, but click-again clears it — the Special tab has no
        // separate "none" chip, and painting nothing is a real intent too.
        ds.currentSpecialId = ds.currentSpecialId === t.dataset.editSpecial ? null : t.dataset.editSpecial;
        editNote(ds.currentSpecialId ? 'special: ' + ds.currentSpecialId + ' armed' : 'special cleared');
        renderEditChrome();
      }
      return;
    }
    if (t.dataset.editTool) {
      var d = editDraft();
      if (d) {
        var fromTool = d.tool;
        d.tool = t.dataset.editTool;
        // A tool change lets go of what is selected (the mock's own rule,
        // docs/map-editor-redesign-plan.md Phase 4) — the Select tool's
        // selection survives picking Select again.
        if (d.tool !== fromTool) {
          _editSel = null;
          editDeselectAll();
        }
        renderEditChrome();
      }
      return;
    }
    if (t.dataset.triggerKind) { triggerKindPick(t.dataset.triggerKind); return; }
    if (t.dataset.triggerEnter) { triggerEnterPick(true); return; }
    if (t.dataset.triggerToggle) { triggerToggle(t.dataset.triggerToggle); return; }
    if (t.dataset.listLoot) { lootFilterToggle(t.dataset.listLoot); return; }
    if (t.dataset.editLevel) { editLevelPick(t.dataset.editLevel); return; }
    if (t.dataset.collisionMode) { collisionModeSet(t.dataset.collisionMode); return; }
    if (t.dataset.triggerRef) { triggerSelect(triggerParseRef(t.dataset.triggerRef)); return; }
    if (t.dataset.triggerRemove) { triggerSelect(triggerParseRef(t.dataset.triggerRemove)); triggerDeleteSelected(); return; }
    if (t.dataset.panel) { panelToggle(t.dataset.panel); return; }
    if (t.dataset.editActiveTab) {
      // Leaving a tab drops what was selected on it; the Boy pick is the
      // Special tab's, so it is let go too. Groups and regions stay selected
      // so "+ From selection" on Widgets can keep them.
      if (t.dataset.editActiveTab !== _editActiveTab) {
        editDeselectAll(true);
        var dt = editDraft();
        if (dt && dt.currentSpecialId === START_SPECIAL_ID) dt.currentSpecialId = null;
      }
      _editActiveTab = t.dataset.editActiveTab;
      // The pencil draws the tab's pick, so its badge changes with the tab.
      renderEditChrome();
      return;
    }
    if (t.dataset.chip) { chipToggle(t.dataset.chip); return; }
    if (t.dataset.chipDrop !== undefined && t.dataset.chipDrop !== '') { chipDrop(t.dataset.chipDrop); return; }
    if (t.dataset.chipAdopt) { chipAdopt(t.dataset.chipAdopt); return; }
    if (t.dataset.headerBit) { infoHeaderBit(t.dataset.headerBit); return; }
    if (t.dataset.editInfoSub) { editInfoSubPick(t.dataset.editInfoSub); return; }
    if (t.dataset.editAnimSub) { editAnimSubPick(t.dataset.editAnimSub); return; }
    if (t.dataset.familySet !== undefined && t.dataset.familySet !== '') { familySetPick(Number(t.dataset.familySet)); return; }
    if (t.dataset.famAdd) { chipAddFamily(t.dataset.famAdd); return; }
    if (t.dataset.brushFlip) { brushFlipToggle(t.dataset.brushFlip); return; }
    if (t.dataset.tileFilter) { tileFilterToggle(t.dataset.tileFilter); return; }
    if (t.dataset.tileFilterClear) { tileFiltersClear(); return; }
    if (t.dataset.tileShape) { tileShapePick(t.dataset.tileShape); return; }
    if (t.dataset.tileFrames) { tileFramesPick(t.dataset.tileFrames); return; }
    if (t.dataset.nbSide) { nbSideClick(t.dataset.nbSide); return; }
    if (t.dataset.nbCentre) { brushLayerToggle(); return; }
    if (t.dataset.nbUse) { nbUse(t.dataset.nbUse); return; }
    if (t.dataset.nbMode) { setNbMode(t.dataset.nbMode); return; }
    if (t.dataset.nbRegenerate) { regenerateProceduralFill(); return; }
    if (t.dataset.nbFillStamp) { armProceduralFillStamp(); return; }
    if (t.dataset.nbFillSize) { setProceduralFillSize(Number(t.dataset.nbFillSize)); return; }
    if (t.dataset.nbExampleRoom) { openVanillaRoom(t.dataset.nbExampleRoom); return; }
    if (t.dataset.nbExampleStamp !== undefined) { armExampleStamp(Number(t.dataset.nbExampleStamp)); return; }
    if (t.dataset.nbTilePick) { editUseFamilyTile(Number(t.dataset.nbTilePick), t.dataset.nbFamPick ? Number(t.dataset.nbFamPick) : null); return; }
    if (t.dataset.strandedFix) { strandedFix(t.dataset.strandedFix); return; }
    if (t.dataset.strandedDrop) { strandedDrop(t.dataset.strandedDrop); return; }
    if (t.dataset.layerForce) {
      _layerForce = t.dataset.layerForce === 'auto' ? null : t.dataset.layerForce;
      renderEditPanels();
      return;
    }
    if (t.dataset.decoFlag) {
      _decoFlags[t.dataset.decoFlag] = !_decoFlags[t.dataset.decoFlag];
      renderEditPanels();
      return;
    }
    if (t.dataset.collPick !== undefined || t.dataset.collMode || t.dataset.collSlide || t.dataset.collVanilla) { collClick(t); return; }
    if (t.dataset.decoSave) { decoSaveAsMine(Number(t.dataset.decoSave)); return; }
    if (t.dataset.deco) { decoUse(Number(t.dataset.deco)); return; }
    // The user's own widgets: arm, edit, and the tab's actions (map-editor-widgets.js).
    if ((t.dataset.widget || t.dataset.widgetArmVar || t.dataset.widgetEdit || t.dataset.widgetAct) && widgetClick(t)) return;
    if ((t.dataset.animSel || t.dataset.animFrame != null || t.dataset.animAct || t.dataset.animTiming || t.dataset.animPreset != null
      || t.dataset.palAnimSel || t.dataset.palAnimAct || t.dataset.palAnimFrame != null) && animClick(t)) return;
    // What is stamped on the map: select, remove, disband, variations (map-editor-placed-list.js).
    if ((t.dataset.placedSel || t.dataset.placedRemove || t.dataset.placedDisband || t.dataset.placedToggle || t.dataset.placedVarIdx || t.dataset.placedObjFrame) && placedClick(t)) return;
    if ((t.dataset.objectSel || t.dataset.objectRemove || t.dataset.objectToggle
        || t.dataset.objectFrame || t.dataset.objectAddFrame || t.dataset.objectRemoveFrame
        || t.dataset.objectConfirmRemoveFrame || t.dataset.objectCancelRemoveFrame
        || t.dataset.objectMoveFrame || t.dataset.objectPlay) && objectClick(t)) return;
    if (t.dataset.famTile) {
      // A tile from a family strip: pulls in the family, the graphic, and
      // the metatile that can draw it, all at once. The redraw keeps this
      // tile's group where it is on screen, even if adopting the family
      // moves it up the list (map-editor-panels.js's panelScrollAnchor).
      _tileAnchorFam = Number(t.dataset.famOf);
      editUseFamilyTile(Number(t.dataset.famTile), Number(t.dataset.famOf));
      return;
    }
    if (t.dataset.construct) {
      _editConstruct = Number(t.dataset.construct);
      var dc = editDraft();
      if (dc) dc.tool = 'stamp';
      renderEditChrome();
      renderComposer();
      return;
    }
    if (t.dataset.editPick) {
      _editCompose.pick = t.dataset.editPick;
      _editCompose.armed = true;
      renderComposer();
      return;
    }
    if (t.dataset.editAct) { editAction(t.dataset.editAct); return; }
    // A composed stamp in the preview strip.
    if (t.dataset.mtIndex && t.parentNode && t.parentNode.parentNode
        && t.parentNode.parentNode.id === 'rg-compose-preview') {
      editOnStampPicked(Number(t.dataset.mtIndex));
      renderComposerPreview();
    }
  });
}

/** Turn edit mode on or off for the room on screen. */
function editToggle(room, btn) {
  var id = (typeof roomVanillaIdNum === 'function') ? roomVanillaIdNum(room) : null;
  if (id == null) return;
  var d = editDraft();
  if (!d || d.roomId !== id) d = editReset(id);
  d.on = !d.on;
  if (btn) btn.classList.toggle('on', d.on);
  var panel = document.getElementById('room-detail');
  if (panel) panel.classList.toggle('rg-editing', d.on);
  editDock(d.on, room);
  // A ROM room's render bakes its triggers, objects and specials only while
  // it is not edited (romOverlayFlags), so the picture changes with the mode.
  if (!room.custom && typeof _romRerender === 'function') _romRerender();

  var chrome = document.getElementById('rg-edit-chrome');
  if (d.on && !chrome) {
    // Inside the canvas card, not above it: the pill is positioned against
    // the card's own top edge (map-editor-canvas.css), so it has to be a
    // descendant of the node that establishes that containing block.
    // #rg-outer is the fallback for a room with no canvas at all.
    var host = document.getElementById('rg-canvas-card') || document.getElementById('rg-outer');
    if (host) host.insertAdjacentHTML('afterbegin', buildEditToolbarHtml());
    // The composer lives in the panel column now; renderEditPanels builds
    // it, so there is nothing to inject here.
  } else if (!d.on && chrome) {
    chrome.parentNode.removeChild(chrome);
  }
  renderEditChrome();
}

