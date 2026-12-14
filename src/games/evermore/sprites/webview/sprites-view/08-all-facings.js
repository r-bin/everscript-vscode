// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: All-Directions 3x3 compass view inside the Characters tab stage, highlighting missing or shared facings.

  var ALL_COMPASS_ORDER = ['NW', 'N', 'NE', 'W', 'CENTER', 'E', 'SW', 'S', 'SE'];
  var ALL_MODE_LABELS = { '8_way': '8-way', '4_way': '4-way', 'any': '1-way', 'none': 'Empty' };

  function syncAllFacingsVisibility() {
    var stage = canvas ? canvas.parentElement : null;
    if (stage) stage.classList.toggle('sp-stage-all', !!allFacingsMode);
    if (canvas) canvas.hidden = !!allFacingsMode;
    if (allGridEl) allGridEl.hidden = !allFacingsMode;
  }

  function facingFrameAt(entry, tick) {
    if (!entry || !entry.frames || !entry.frames.length) return null;
    if (entry.frames.length === 1) return entry.frames[0];
    var total = entry.totalTicks > 0 ? entry.totalTicks : entry.frames.reduce(function(s, f) { return s + (f.ticks || 1); }, 0);
    if (total <= 0) return entry.frames[0];
    var loopFrom = entry.loopFrom > 0 && entry.loopFrom < total ? entry.loopFrom : 0;
    var looping = typeof isLooping === 'undefined' ? true : isLooping;
    var t = tick < total ? tick : (looping ? loopFrom + ((tick - loopFrom) % Math.max(1, total - loopFrom)) : total - 1);
    var acc = 0;
    for (var i = 0; i < entry.frames.length; i++) {
      var dur = entry.frames[i].ticks > 0 ? entry.frames[i].ticks : 1;
      if (t < acc + dur) return entry.frames[i];
      acc += dur;
    }
    return entry.frames[entry.frames.length - 1];
  }

  function renderAllFacingsCenter(data) {
    var center = document.createElement('div');
    center.className = 'sp-all-center';
    var modeText = ALL_MODE_LABELS[data.facingMode] || data.facingMode;
    var title = document.createElement('div');
    title.className = 'sp-all-center-title';
    title.textContent = modeText + ' · ' + data.uniqueCount + '/' + data.declaredCount + ' unique';
    center.appendChild(title);

    var note = document.createElement('div');
    if (data.duplicateGroups && data.duplicateGroups.length > 0) {
      center.classList.add('is-warn');
      note.className = 'sp-all-center-warn';
      note.textContent = 'Shared: ' + data.duplicateGroups.map(function(g) { return g.join(' = '); }).join(', ');
    } else if (data.facingMode === 'any') {
      note.className = 'sp-all-center-ok';
      note.textContent = 'Non-directional (intentional)';
    } else if (data.facingMode === '4_way') {
      note.className = 'sp-all-center-ok';
      note.textContent = '4 cardinals unique · diagonals round';
    } else if (data.facingMode === '8_way') {
      note.className = 'sp-all-center-ok';
      note.textContent = 'All 8 directions unique';
    } else {
      note.className = 'sp-all-center-warn';
      note.textContent = 'No script assigned';
    }
    center.appendChild(note);

    var rec = document.createElement('div');
    rec.className = 'sp-all-center-sub';
    rec.textContent = 'Rec ' + (data.recordHex || '—');
    center.appendChild(rec);
    return center;
  }

  function pickSingleFacing(facing) {
    allFacingsMode = false;
    syncAllFacingsVisibility();
    selectedFacing = facing;
    document.querySelectorAll('.sp-facing-btn').forEach(function(x) {
      x.classList.toggle('sp-active', x !== btnAllFacings && parseInt(x.dataset.facing, 10) === selectedFacing);
    });
    var fc = getCharacters().find(function(x) { return x.id === selectedCharId; });
    if (fc) renderAnimGrid(fc);
    loadCurrentAnimation();
  }

  function renderAllFacingsGrid() {
    if (!allGridEl) return;
    syncAllFacingsVisibility();
    allGridEl.innerHTML = '';
    if (!allFacingsData || !allFacingsData.facings) {
      var empty = document.createElement('div');
      empty.className = 'sp-all-empty';
      empty.textContent = 'No animation loaded for All-Directions inspection.';
      allGridEl.appendChild(empty);
      return;
    }

    var byName = {};
    allFacingsData.facings.forEach(function(f) { byName[f.name] = f; });

    ALL_COMPASS_ORDER.forEach(function(slot) {
      if (slot === 'CENTER') {
        allGridEl.appendChild(renderAllFacingsCenter(allFacingsData));
        return;
      }
      var entry = byName[slot];
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'sp-all-cell is-' + (entry ? entry.status : 'empty');
      cell.dataset.facing = String(entry ? entry.facing : 8);
      var tip = slot + (entry && entry.relation ? ' (' + entry.relation + ')' : '') +
        (entry ? '\nScript ' + entry.scriptHex + ' · ' + entry.frames.length + ' frame(s)' : '') +
        '\nClick to focus this direction';
      cell.title = tip;

      var head = document.createElement('div');
      head.className = 'sp-all-head';
      var dirSpan = document.createElement('span');
      dirSpan.className = 'sp-all-dir';
      dirSpan.textContent = slot;
      head.appendChild(dirSpan);
      if (entry && entry.relation) {
        var badge = document.createElement('span');
        badge.className = 'sp-all-badge is-' + entry.status;
        badge.textContent = entry.relation;
        head.appendChild(badge);
      }
      cell.appendChild(head);

      var stageBox = document.createElement('div');
      stageBox.className = 'sp-all-canvas-wrap';
      var c = document.createElement('canvas');
      c.className = 'sp-all-canvas';
      c.width = 72;
      c.height = 64;
      c.dataset.dir = slot;
      stageBox.appendChild(c);
      cell.appendChild(stageBox);

      var foot = document.createElement('div');
      foot.className = 'sp-all-foot';
      foot.textContent = entry && entry.frames.length
        ? entry.frames.length + 'f · ' + entry.scriptHex
        : '—';
      cell.appendChild(foot);

      cell.addEventListener('click', function() {
        if (entry) pickSingleFacing(entry.facing);
      });
      allGridEl.appendChild(cell);
    });
    drawAllFacingsFrame();
  }

  function drawAllFacingsFrame() {
    if (!allGridEl || !allFacingsData || !allFacingsData.facings) return;
    var byName = {};
    allFacingsData.facings.forEach(function(f) { byName[f.name] = f; });
    allGridEl.querySelectorAll('canvas.sp-all-canvas').forEach(function(c) {
      var entry = byName[c.dataset.dir];
      var wrap = c.parentElement;
      var W = Math.max(48, wrap ? wrap.clientWidth : 72);
      var H = Math.max(40, wrap ? wrap.clientHeight : 64);
      if (c.width !== W) c.width = W;
      if (c.height !== H) c.height = H;
      var c2 = c.getContext('2d');
      if (!c2) return;
      c2.clearRect(0, 0, W, H);
      c2.imageSmoothingEnabled = false;
      var fr = facingFrameAt(entry, allTickElapsed);
      if (!fr || !fr.png) return;
      var img = imageFor(fr.png);
      if (!img) return;
      var maxScale = Math.max(1, Math.min(animScale, Math.floor((W - 8) / Math.max(1, entry.width)), Math.floor((H - 8) / Math.max(1, entry.height))));
      var scale = Math.min(animScale, (W - 8) / Math.max(1, entry.width), (H - 8) / Math.max(1, entry.height));
      if (scale >= 1) scale = Math.floor(scale * 2) / 2;
      else scale = Math.max(0.5, scale);
      if (!isFinite(scale) || scale <= 0) scale = maxScale;
      var dw = entry.width * scale;
      var dh = entry.height * scale;
      c2.drawImage(img, Math.floor((W - dw) / 2), Math.floor((H - dh) / 2), dw, dh);
    });
  }
