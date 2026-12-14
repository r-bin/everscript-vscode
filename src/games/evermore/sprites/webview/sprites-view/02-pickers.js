// TODO port to TS (docs/todo/port-to-ts.md)

  /**
   * The second character, when the Target box is on: enemies are shown against the Boy
   * (in his first weapon's palette), the Boy, the Dog and NPCs against a Wimpy Flower.
   */
  function targetRequest(c) {
    if (!chkTarget || !chkTarget.checked) return null;
    var chars = getCharacters();
    var hostile = c.id > 1 && c.disposition && c.disposition.hostile;
    var t = hostile ? chars[0] : chars.find(function(x) { return x.name === 'Wimpy Flower'; }) || chars[0];
    var paletteAddr = t.id === 0 && t.weapons && t.weapons[0] ? t.weapons[0].paletteAddr : 0;
    var d = targetDist ? parseInt(targetDist.value, 10) : 40;
    return { on: true, character: t.id, name: t.name, paletteAddr: paletteAddr, distance: isFinite(d) ? d : 40 };
  }

  /** The Boy has weapons and the Dog has forms: each an animation set with its own palette. */
  var DOG = 1;
  function hasVariants(c) {
    return (c.id === 0 || c.id === 1) && c.weapons && c.weapons.length > 0;
  }

  /**
   * The Default list, in groups. General: every animation field of the record (+0x32..+0x48),
   * empty ones too; the Boy's weapon ($8F:81C9) or the Dog's form ($8F:9471) overwrites nine of
   * them, as in WRAM. Form: the Dog form's other six slots (they go to $1443-$144D, not the
   * record). animate(): the compiler's named ids; ids from $8000 read the ROM record
   * ($8C:E139), so no weapon or form changes them. A record shows once: later entries that play it
   * fold into the first one's tile (`also`, shown as "+n" and named in its tooltip; `merged`).
   */
  function effectiveAnims(c) {
    var out = [];
    var w = hasVariants(c) ? c.weapons[selectedWeaponId] : null;
    var byField = {};
    if (w) (w.anims || []).forEach(function(a) { if (a.field) byField[a.field] = a; });
    (c.anims || []).filter(function(a) { return a.category === 'standard'; })
      .concat((c.emptyFields || []).map(function(f) { return { key: f.key, label: f.label, offset: f.offset, animRec: 0, category: 'standard' }; }))
      .sort(function(a, b) { return a.offset - b.offset; })
      .forEach(function(f) {
        var wa = byField[f.offset];
        out.push({ key: f.key, label: wa ? wa.label : f.label, group: 'Base', anim: wa || f, weapon: wa ? w.name : '', overridden: !!wa });
      });
    if (w) {
      var extGroup = c.id === DOG ? 'Dog Form Extension' : 'Weapon Extension';
      (w.anims || []).forEach(function(a) {
        if (!a.field) out.push({ key: a.key, label: a.label, group: extGroup, anim: a, weapon: w.name, isExt: true });
      });
    }
    (c.anims || []).forEach(function(a) {
      if (a.category === 'external') out.push({ key: a.key, label: a.label + (a.valueHex ? ' (' + a.valueHex + ')' : ''), group: 'animate()', anim: a });
    });
    var first = {};
    out.forEach(function(e) {
      var r = e.anim.animRec;
      if (!r) return;
      if (first[r]) { first[r].also.push(e.label); e.merged = true; } else { first[r] = e; e.also = []; }
    });
    return out;
  }

  /** Whether the selected key is one of the entries folded into tile `e` (same record). */
  function isAlso(c, e, key) {
    var hit = effectiveAnims(c).find(function(x) { return x.key === key; });
    return !!(hit && hit.merged && hit.anim.animRec === e.anim.animRec);
  }

  /** The hidden select keeps the keys (stamina and facing code ask it which attack keys exist). */
  function populateAnimationDropdown(c) {
    if (!animSel) return;
    animSel.innerHTML = '';
    var list = effectiveAnims(c);
    list.forEach(function(e) {
      var opt = document.createElement('option');
      opt.value = e.key;
      opt.textContent = e.label;
      animSel.appendChild(opt);
    });
    if (!list.some(function(e) { return e.key === selectedAnimKey; })) selectedAnimKey = list.length ? list[0].key : 'stand';
    animSel.value = selectedAnimKey;
    renderAnimGrid(c);
  }

  /**
   * The Animations tab. Default: the character's own animations (and the Boy's weapon / the
   * Dog's form), as tiles. All: every record in the ROM, previewed as it looks played on this
   * character in its palette, even where that is not the palette the game would use. Each tile
   * names the animation and its index (#n, the record's place in the record table).
   */
  var animGrid = document.getElementById('sp-anim-grid');
  var animFilter = 'default';
  var animSearch = document.getElementById('sp-anim-search');
  var ALL_LIMIT = 240;              // tiles drawn at once in All; the search narrows the rest
  function animMatches(q, label, index) {
    if (!q) return true;
    var idx = q.replace(/^#/, '');
    return label.toLowerCase().indexOf(q) >= 0 || (/^\d+$/.test(idx) && String(index) === idx);
  }
  function animTile(key, label, sub, record, active, thumb, onPick) {
    var tile = document.createElement('div');
    tile.className = 'sp-anim-tile' + (active ? ' sp-active' : '');
    tile.dataset.key = key;
    var index = record ? animIndexOf(record) : -1;
    tile.title = label + (sub ? ' ' + sub : '') + (record ? '\nRecord $' + record.toString(16) : '');
    if (record && window.SpritesThumbs) tile.appendChild(window.SpritesThumbs.box(thumb));
    else { var empty = document.createElement('span'); empty.className = 'sp-li-thumb'; tile.appendChild(empty); }
    var name = document.createElement('span'); name.className = 'sp-anim-label'; name.textContent = label; tile.appendChild(name);
    var idx = document.createElement('span'); idx.className = 'sp-anim-sub'; idx.textContent = record ? (index >= 0 ? '#' + index : '—') + (sub ? ' ' + sub : '') : sub || '—'; tile.appendChild(idx);
    tile.addEventListener('click', function() {
      animGrid.querySelectorAll('.sp-anim-tile').forEach(function(t) { t.classList.toggle('sp-active', t === tile); });
      onPick();
    });
    return tile;
  }
  function renderAnimGrid(c) {
    if (!animGrid || !animSel) return;
    animGrid.innerHTML = '';
    document.querySelectorAll('[data-anim-filter]').forEach(function(b) { b.classList.toggle('sp-active', b.dataset.animFilter === animFilter); });
    var q = animSearch && animSearch.value ? animSearch.value.toLowerCase().trim() : '';
    var variantPal = hasVariants(c) && c.weapons[selectedWeaponId] ? c.weapons[selectedWeaponId].paletteAddr : 0;
    if (animFilter === 'all') {
      // Played on this character: its palette (the Boy's weapon's), not the record owner's.
      var pal = paletteOverride || homePalette || variantPal || 0;
      var shown = 0, matched = 0;
      getAnimations().forEach(function(a, i) {
        if (!animMatches(q, a.label, i)) return;
        matched++;
        if (shown >= ALL_LIMIT) return;
        shown++;
        animGrid.appendChild(animTile('rec:' + a.record, a.label, a.facingCount > 1 ? '×' + a.facingCount : '', a.record,
          !!(pickedRecord && pickedRecord.record === a.record),
          { key: 'anim:' + c.id + ':' + a.record + ':' + selectedFacing + ':' + pal, record: a.record, facing: selectedFacing, character: c.id, paletteAddr: pal },
          function() { pickedRecord = a; loadCurrentAnimation(); }));
      });
      if (matched > shown) {
        var more = document.createElement('div');
        more.className = 'sp-anim-group';
        more.textContent = (matched - shown) + ' more — search to narrow';
        animGrid.appendChild(more);
      }
      return;
    }
    var entries = effectiveAnims(c);
    var wpn = hasVariants(c) ? c.weapons[selectedWeaponId] : null;
    var errCount = 0, warnCount = 0, extErrCount = 0, extWarnCount = 0;
    var baseTotal = 0, baseShown = 0;
    entries.forEach(function(e) {
      if (e.group === 'Base') {
        baseTotal++;
        if (!e.merged) baseShown++;
      }
      if (e.merged) return;
      var a = e.anim;
      var missingCore = !a.animRec && !c.noVisuals && (a.offset === 0x32 || a.offset === 0x34);
      var isErr = (a.emptyFacings && a.emptyFacings.length) || missingCore;
      var isWarn = !isErr && ((a.duplicateGroups && a.duplicateGroups.length) || a.copiedFrom);
      if (e.group === 'animate()') {
        if (isErr) extErrCount++;
        else if (isWarn) extWarnCount++;
      } else {
        if (isErr) errCount++;
        else if (isWarn) warnCount++;
      }
    });
    var baseFolded = baseTotal - baseShown;

    var bar = document.createElement('div');
    bar.className = 'sp-struct-bar';
    var basePill = document.createElement('span');
    basePill.className = 'sp-struct-pill';
    basePill.textContent = baseFolded > 0 ? 'Base (' + baseShown + '/' + baseTotal + ')' : 'Base (' + baseTotal + ')';
    if (baseFolded > 0) basePill.title = baseFolded + ' repeated Base slot(s) folded into +n on their first tile';
    bar.appendChild(basePill);
    if (wpn) {
      var extPill = document.createElement('span');
      extPill.className = 'sp-struct-pill is-ext';
      extPill.textContent = c.id === DOG ? '+ Dog Form (15)' : '+ Weapon (9 + 2)';
      bar.appendChild(extPill);
    }
    var healthPill = document.createElement('span');
    healthPill.className = 'sp-struct-pill ' + (errCount ? 'is-err' : warnCount ? 'is-warn' : 'is-ok');
    healthPill.textContent = errCount ? (errCount + ' err' + (warnCount ? ' · ' + warnCount + ' warn' : '')) : warnCount ? (warnCount + ' warn') : 'All unique';
    healthPill.title = 'Health of Base + Extension slots' + (extErrCount || extWarnCount ? ' (animate() has ' + [extErrCount ? extErrCount + ' err' : '', extWarnCount ? extWarnCount + ' warn' : ''].filter(Boolean).join(', ') + ')' : '');
    bar.appendChild(healthPill);
    animGrid.appendChild(bar);

    var group = '';
    var DIR_TAG = { '1_way': '1w', '4_way': '4w', '8_way': '8w' };
    entries.forEach(function(e) {
      var a = e.anim;
      if (e.merged) return;
      var names = [e.label].concat(e.also || []).join(' ');
      if (!animMatches(q, names, a.animRec ? animIndexOf(a.animRec) : -1)) return;
      if (e.group !== group) {
        group = e.group;
        var head = document.createElement('div');
        head.className = 'sp-anim-group' + (e.isExt ? ' sp-anim-group-ext' : group === 'Base' ? ' sp-anim-group-base' : '');
        if (group === 'Base') {
          var shownNote = baseFolded > 0 ? ' (' + baseShown + ' shown · +' + baseFolded + ' shared)' : '';
          head.textContent = 'Base Record · ' + baseTotal + ' slots' + shownNote + (wpn ? ' · 9 overridden by ' + wpn.name : hasVariants(c) ? ' · own record' : '');
          if (baseFolded > 0) head.title = 'Repeated slots (such as Attack Lvl 1–3 sharing Attack Lvl 0) fold into +n on the first tile.';
        } else if (e.isExt) {
          head.textContent = c.id === DOG ? 'Dog Form Extension · +6 slots · 15 total (' + wpn.name + ')' : 'Weapon Extension · +2 slots (' + wpn.name + ')';
        } else {
          var extSummary = [extErrCount ? extErrCount + ' err' : '', extWarnCount ? extWarnCount + ' warn' : ''].filter(Boolean).join(' · ');
          head.textContent = 'animate() · Script IDs' + (extSummary ? ' · ' + extSummary : '');
        }
        animGrid.appendChild(head);
      }
      var pal = paletteOverride || homePalette || variantPal || a.paletteAddr || 0;
      var also = e.also || [];
      var dirStr = a.animRec && DIR_TAG[a.facingMode] ? DIR_TAG[a.facingMode] : '';
      var subParts = [];
      if (dirStr) subParts.push(dirStr);
      if (also.length) subParts.push('+' + also.length);
      if (!a.animRec) subParts.push('none');
      var sub = subParts.join(' ');
      var tile = animTile(e.key, e.label, sub, a.animRec || 0, !pickedRecord && (e.key === selectedAnimKey || also.length && isAlso(c, e, selectedAnimKey)),
        { key: 'anim:' + c.id + ':' + a.animRec + ':' + selectedFacing + ':' + pal, record: a.animRec, facing: selectedFacing, character: c.id, paletteAddr: pal },
        function() {
          pickedRecord = null;
          animSel.value = e.key;
          selectedAnimKey = e.key;
          syncStaminaTo(e.key);
          loadCurrentAnimation();
        });
      if (e.overridden) tile.classList.add('is-override');
      if (e.isExt) tile.classList.add('is-ext');
      if (also.length) { tile.classList.add('sp-anim-repeat'); tile.title += '\nAlso played as: ' + also.join(', '); }
      if (!a.animRec) tile.classList.add('sp-anim-empty');
      if (e.weapon) tile.title += (e.isExt ? '\nExtension slot of ' : '\nOverridden by ') + e.weapon;

      var missingCore = !a.animRec && !c.noVisuals && (a.offset === 0x32 || a.offset === 0x34);
      var chipText = '';
      var chipKind = '';
      if ((a.emptyFacings && a.emptyFacings.length) || missingCore) {
        chipKind = 'is-error';
        chipText = missingCore ? 'ERR empty' : 'ERR ' + a.emptyFacings.join(',');
        tile.title += missingCore ? '\nError: core animation slot is empty' : '\nError: missing facing(s): ' + a.emptyFacings.join(', ');
      } else if (a.duplicateGroups && a.duplicateGroups.length) {
        chipKind = 'is-warn';
        var dupStr = a.duplicateGroups.map(function(g) { return g.join('='); }).join(' ');
        chipText = '⚠ ' + dupStr;
        tile.title += '\nWarning: shared facings (' + dupStr + ')';
      } else if (a.copiedFrom) {
        chipKind = 'is-warn';
        chipText = '⚠ ' + a.copiedFrom.replace(/\s*\(.*/, '');
        tile.title += '\nWarning: copied from ' + a.copiedFrom + ' (no custom animation in this form)';
      }
      if (chipKind) {
        tile.classList.add(chipKind);
        var chip = document.createElement('span');
        chip.className = 'sp-anim-chip ' + chipKind;
        chip.textContent = chipText;
        tile.appendChild(chip);
      }
      animGrid.appendChild(tile);
    });
  }
  document.querySelectorAll('[data-anim-filter]').forEach(function(b) {
    b.addEventListener('click', function() {
      animFilter = b.dataset.animFilter;
      var fc = getCharacters().find(function(x) { return x.id === selectedCharId; });
      if (fc) renderAnimGrid(fc);
    });
  });
  if (animSearch) animSearch.addEventListener('input', function() {
    var fc = getCharacters().find(function(x) { return x.id === selectedCharId; });
    if (fc) renderAnimGrid(fc);
  });

  // ── Load Animation Data ─────────────────────────────────────────────────────
  function loadCurrentAnimation() {
    syncStaminaTo(selectedAnimKey);
    var chars = getCharacters();
    var c = chars.find(function(x) { return x.id === selectedCharId; });
    if (!c) return;

    // A record picked under All plays on this character, in its palette (below).
    var animOpt = null;
    if (pickedRecord) animOpt = { key: 'record', category: 'external', animRec: pickedRecord.record };
    if (!animOpt) {
      var entry = effectiveAnims(c).find(function(e) { return e.key === selectedAnimKey; });
      animOpt = entry ? entry.anim : { key: 'stand', offset: 0x32 };
    }
    // Palette, weakest first: the character's own; the Boy's weapon's or the Dog's form's (each loader
    // writes it to +0x09, so every animation draws in it, animate() ids too); a palette an earlier
    // animation loaded and the character kept (homePalette); the script's own (server side); one
    // picked in the Palettes tab (forced).
    if (hasVariants(c) && c.weapons[selectedWeaponId]) {
      animOpt = Object.assign({}, animOpt, { paletteAddr: c.weapons[selectedWeaponId].paletteAddr });
    }
    if (homePalette) animOpt = Object.assign({}, animOpt, { paletteAddr: homePalette });
    if (paletteCustomColors) animOpt = Object.assign({}, animOpt, { customColors: paletteCustomColors, paletteForced: true });
    else if (paletteOverride) animOpt = Object.assign({}, animOpt, { paletteAddr: paletteOverride, paletteForced: true });
    requestedRecord = animOpt.animRec || 0;
    var target = targetRequest(c);
    if (target) animOpt = Object.assign({}, animOpt, { target: target });

    if (vsApi) {
      vsApi.postMessage({
        command: 'getSpriteAnimation',
        characterId: selectedCharId,
        animKey: pickedRecord ? 'record' : selectedAnimKey,
        animOpt: animOpt,
        facing: selectedFacing,
      });
      if (allFacingsMode) {
        vsApi.postMessage({
          command: 'getSpriteAnimationAllFacings',
          characterId: selectedCharId,
          animOpt: animOpt,
        });
      }
    }
  }

  // ── Animation Playback Controls ─────────────────────────────────────────────
  if (weaponSel) {
    weaponSel.addEventListener('change', function() {
      selectedWeaponId = parseInt(weaponSel.value, 10);
      if (!isFinite(selectedWeaponId)) selectedWeaponId = -1;
      setHomePalette(0);               // equipping loads the weapon's palette (+0x09) over any kept one
      var chars = getCharacters();
      var c = chars.find(function(x) { return x.id === selectedCharId; });
      if (c) populateAnimationDropdown(c);
      loadCurrentAnimation();
    });
  }

  if (animSel) {
    animSel.addEventListener('change', function() {
      selectedAnimKey = animSel.value;
      loadCurrentAnimation();
    });
  }

  document.querySelectorAll('.sp-facing-btn[data-facing]').forEach(function(b) {
    b.addEventListener('click', function() {
      allFacingsMode = false;
      if (typeof syncAllFacingsVisibility === 'function') syncAllFacingsVisibility();
      document.querySelectorAll('.sp-facing-btn').forEach(function(x) { x.classList.remove('sp-active'); });
      b.classList.add('sp-active');
      selectedFacing = parseInt(b.dataset.facing);
      var fc = getCharacters().find(function(x) { return x.id === selectedCharId; });
      if (fc) renderAnimGrid(fc);
      loadCurrentAnimation();
    });
  });

  if (btnAllFacings) {
    btnAllFacings.addEventListener('click', function() {
      allFacingsMode = !allFacingsMode;
      document.querySelectorAll('.sp-facing-btn').forEach(function(x) {
        if (x === btnAllFacings) x.classList.toggle('sp-active', allFacingsMode);
        else x.classList.toggle('sp-active', !allFacingsMode && parseInt(x.dataset.facing, 10) === selectedFacing);
      });
      if (typeof syncAllFacingsVisibility === 'function') syncAllFacingsVisibility();
      if (allFacingsMode) loadCurrentAnimation();
      else drawFrame();
    });
  }
