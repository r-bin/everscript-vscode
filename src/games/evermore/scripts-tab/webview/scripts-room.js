// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: Scripts tab Everscript view (enter, step-on, B-triggers, decoded or simulated,
// merged listings, variants, roles, entry state, camera bounds, arrivals, per-line usage).
// State lives in _scr (scripts-tab.js). Line marks (script-vm print.ts) render as squiggles.

var SCR_KIND = { entrance: 'Entrance', enter: 'Enter', step: 'Step-on', b: 'B-trigger' };
var SCR_CLUSTER_ICON = { loot: '◆', transition: '⇥', dialog: '💬', cutscene: '🎬', script: '·' };

function scrRoomData() { return _scr.room == null ? null : _scr.rooms[_scr.room]; }

function scrSelectRoom(id) {
  _scr.room = id; _scr.script = 'enter'; _scr.pendingJump = null;
  if (!_scr.rooms[id]) { _scr.rooms[id] = 'pending'; scrPost({ command: 'scriptsRoom', id: id }); }
  if (!_scr.variants[id]) { _scr.variants[id] = 'pending'; scrPost({ command: 'scriptsVariants', id: id }); }
  scrAskSim();
}
function scrAskSim() {
  if (!(_scr.everscript || _scr.clusters) || _scr.room == null) return;
  var k = _scr.room + ':' + _scr.script;
  if (!_scr.sims[k]) { _scr.sims[k] = 'pending'; scrPost({ command: 'scriptsSim', room: _scr.room, key: _scr.script }); }
}
function scrRoomClusters() {
  for (var k in _scr.sims) { var s = _scr.sims[k]; if (k.indexOf(_scr.room + ':') === 0 && s && s.clusters) return s.clusters; }
  return null;
}

function scrExitChip(x) {
  var pic = x.box ? ScriptsListing.chipPicture(x.box, scrRoomData().picture, null) : ' <span class="scr-dim">' + scrEsc(x.sourceLabel) + '</span>';
  var on = _scr.script === x.scriptKey ? ' scr-on' : '';
  return '<button class="scr-chip scr-role-exit' + on + '" data-scr-exit="' + scrEsc(x.scriptKey + '|' + x.atHex) + '" title="' +
    scrEsc('Exit #' + x.index + ' · ' + x.sourceLabel + ' → ' + x.toName + ' (' + x.x + ', ' + x.y + ') · $' + x.atHex) + '">X' + x.index + pic + '</button>';
}

function scrScriptChip(s) {
  var name = s.kind === 'enter' ? 'Enter' : (s.kind === 'b' ? 'B' : s.kind === 'entrance' ? 'E' : 'S') + s.index;
  var clsNote = s.classification ? ' · ' + s.classification.label + (s.classification.exitSplit && !s.classification.exitSplit.clean ? ' ⚠' : '') : '';
  return '<button class="scr-chip' + (s.role ? ' scr-role-' + s.role : '') + (s.key === _scr.script ? ' scr-on' : '') + '" data-scr-script="' + scrEsc(s.key) + '" title="' +
    scrEsc(SCR_KIND[s.kind] + (s.index != null ? ' #' + s.index : '') + clsNote + ' · ' + s.addrHex + ' · ' + s.label) + '">' + name +
    ScriptsListing.chipPicture(s.box, scrRoomData().picture, s.lootKey ? _scr.icons[ScriptsListing.roomKey(s.lootKey, _scr.room)] : null) + '</button>';
}

function scrScriptListHtml(room) {
  var byKey = {}, out = [];
  room.scripts.forEach(function (s) { byKey[s.key] = s; });
  var exitsRow = room.exits && room.exits.length ? '<div class="scr-chips-row"><span class="scr-chips-h">Exit</span>' + room.exits.map(scrExitChip).join('') + '</div>' : '';
  var clusters = _scr.clusters ? scrRoomClusters() : null;
  if (_scr.clusters && !clusters) out.push('<div class="scr-note">Simulating the room…</div>');
  if (clusters && clusters.error) out.push('<div class="scr-note scr-warn">Clusters: ' + scrEsc(clusters.error) + '</div>');
  if (clusters && !clusters.error) {
    var used = {}, entrances = room.scripts.filter(function (s) { return s.kind === 'entrance'; });
    if (entrances.length) out.push('<div class="scr-chips-row"><span class="scr-chips-h">Entrance</span>' + entrances.map(scrScriptChip).join('') + '</div>');
    if (exitsRow) out.push(exitsRow);
    out.push('<div class="scr-chips-row"><span class="scr-chips-h">Enter</span>' + scrScriptChip(byKey.enter) + '</div>');
    clusters.forEach(function (c) {
      out.push('<div class="scr-chips-row"><span class="scr-chips-h" title="' + scrEsc(c.kind) + '">' + (SCR_CLUSTER_ICON[c.kind] || '·') + ' ' + scrEsc(c.title) + '</span>' +
        c.keys.map(function (k) { used[k] = 1; return byKey[k] ? scrScriptChip(byKey[k]) : ''; }).join('') + '</div>');
    });
    var rest = room.scripts.filter(function (s) { return s.kind !== 'enter' && s.kind !== 'entrance' && !used[s.key]; });
    if (rest.length) out.push('<div class="scr-chips-row"><span class="scr-chips-h">Not clustered</span>' + rest.map(scrScriptChip).join('') + '</div>');
    return out.join('');
  }
  ['entrance', 'enter', 'step', 'b'].forEach(function (kind) {
    var list = room.scripts.filter(function (s) { return s.kind === kind; });
    if (list.length) out.push('<div class="scr-chips-row"><span class="scr-chips-h">' + SCR_KIND[kind] + '</span>' + list.map(scrScriptChip).join('') + '</div>');
    if (kind === 'entrance' && exitsRow) out.push(exitsRow);
  });
  return out.join('');
}

/** One script line, coloured (script-vm/highlight.ts, the Rooms tab's too); `marks` drawn as squiggles. */
function scrLine(text, marks, icons) {
  if (_scr.hex) { text = ScriptsListing.toHex(text); marks = ScriptsListing.marksToHex(marks); }
  var html = typeof highlightScript === 'function' ? highlightScript(text, marks || []) : scrEsc(text);
  if (!icons) return html;
  ScriptsListing.liveIds(icons, _scr.liveWant[_scr.room] || (_scr.liveWant[_scr.room] = {}));
  return ScriptsListing.withIcons(html, icons, _scr.icons, _scr.room, _scr.live[_scr.room] || {});
}

function scrRowsHtml(s) {
  var sec = _scr.blocks ? ScriptsListing.sectionMap(s.sections, s.rows, function () { return true; }) : null;
  var hasBlk = sec && s.sections && s.sections.length ? ' scr-has-blocks' : '';
  return '<table class="scr-rows' + hasBlk + '"><tbody>' + s.rows.map(function (r, i) {
    var hdr = ScriptsListing.sectionHeadersHtml(sec && sec.headers[i], 3, sec && sec.parentKinds);
    var addr = parseInt(r.a.slice(1), 16) || 0;
    var inCls = ScriptsListing.sectionRowClass(sec, i, addr, false);
    return hdr + '<tr class="' + (r.u ? 'scr-unk' : '') + (r.t ? ' scr-term' : '') + inCls + '" data-in="-1" data-addr="' + r.a.slice(1) + '"' + ScriptsListing.sectionRowAttr(sec, i) + '><td class="scr-a">' + r.a + '</td>' +
      '<td class="scr-b" title="' + scrEsc(r.b) + '">' + scrEsc(r.b.length > 24 ? r.b.slice(0, 23) + '…' : r.b) + '</td>' +
      '<td class="scr-s" style="padding-left:' + (8 + r.d * 14) + 'px">' + scrLine(r.s, r.m, r.i) + '</td></tr>';
  }).join('') + '</tbody></table>';
}

function scrEverscriptHtml() {
  var sim = _scr.sims[_scr.room + ':' + _scr.script];
  if (!sim || sim === 'pending') return '<div class="scr-note">Simulating…</div>';
  var e = sim.everscript;
  if (!e || e.error) return '<div class="scr-note scr-warn">The simulation could not write this script: ' + scrEsc(e ? e.error : 'no result') + '</div>';
  return (e.structured ? '' : '<div class="scr-note">Not structured: the flow is written as raw <code>code(...)</code>.</div>') +
    '<pre class="scr-evs">' + scrEsc(e.text) + '</pre>';
}

function scrRenderRoom(mid, side) {
  var d = scrRoomData();
  if (_scr.room == null) { mid.innerHTML = '<div class="scr-empty">Pick a room on the left.</div>'; side.innerHTML = ''; return; }
  if (!d || d === 'pending') { mid.innerHTML = '<div class="scr-empty">Decoding the room\'s scripts…</div>'; side.innerHTML = ''; return; }
  if (d.room.error) { mid.innerHTML = '<div class="scr-empty scr-warn">' + scrEsc(d.room.error) + '</div>'; side.innerHTML = ''; return; }
  var s = d.room.scripts.find(function (x) { return x.key === _scr.script; }) || d.room.scripts[0];
  var facts = [];
  if (s.loot && s.loot.length) facts.push('gives <code>' + scrEsc(s.loot.join(' · ')) + '</code>');
  if (s.to && s.to.length) facts.push('→ ' + scrEsc(s.to.join(' · ')));
  var sm = scrShownMerged(), secs = _scr.blocks && !_scr.everscript ? ((sm && sm.sections) || s.sections) : null;
  mid.innerHTML = '<div class="scr-h">' + scrEsc(d.room.name) + ' <span class="scr-dim">room $' + d.room.idHex + '</span></div>' +
    '<div class="scr-chips"' + ScriptsListing.chipsStyle(d.picture) + '>' + scrScriptListHtml(d.room) + '</div>' +
    '<div class="scr-sub"><b>' + SCR_KIND[s.kind] + (s.index != null ? ' #' + s.index : '') + '</b> <code>' + s.addrHex + '</code>' +
    (s.scriptId != null ? ' · script id <code>$' + scrHex(s.scriptId, 4) + '</code>' : '') +
    (s.fromName ? ' · from <b>' + scrEsc(s.fromName) + '</b> (' + scrEsc(s.fromTrigger || '') + ')' : '') +
    ' · ' + s.rows.length + ' instructions' + (s.stop !== 'terminated' ? ' · <span class="scr-warn">' + scrEsc(s.stop) + '</span>' : '') +
    (facts.length ? '<br>' + facts.join(' · ') : '') + '</div>' +
    (_scr.blocks ? ScriptsListing.classificationHtml(s.classification, secs) : '') +
    (_scr.everscript ? scrEverscriptHtml() : s.kind !== 'enter' ? scrTriggerHtml(s) : d.room.merged ? scrVariantsHtml() + scrMergedHtml(d.room.merged, s) : scrRowsHtml(s));
  scrRenderRoomSide(side, d, s);
}

/** The chosen variant of the selected room, or null before the variants are in. */
function scrVariant() {
  var got = _scr.variants[_scr.room];
  return got && got !== 'pending' && !got.error ? got.variants[_scr.variantPick[_scr.room] || 0] || null : null;
}

function scrVariantsHtml() {
  var got = _scr.variants[_scr.room];
  if (!got || got === 'pending') return '<div class="scr-note">Simulating the variants…</div>';
  if (got.error) return '<div class="scr-note scr-warn">Variants: ' + scrEsc(got.error) + '</div>';
  var pick = _scr.variantPick[_scr.room] || 0;
  return '<div class="scr-chips-row"><span class="scr-chips-h">Variant</span>' + got.variants.map(function (v, i) {
    return '<button class="scr-chip' + (i === pick ? ' scr-on' : '') + '" data-scr-variant="' + i + '" title="' + scrEsc(v.name + '\n' + v.when.join('\n')) + '">'
      + (i + 1) + ' · ' + scrEsc(v.title || v.name) + '</button>';
  }).join('') + '</div>';
}

/** A trigger's script merged like the enter script, asked for when first shown (scriptsMerged); its rows until then. */
function scrTriggerHtml(s) {
  var k = _scr.room + ':' + s.key, t = _scr.merged[k];
  if (!t) { _scr.merged[k] = 'pending'; scrPost({ command: 'scriptsMerged', id: _scr.room, key: s.key }); }
  if (!t || t === 'pending' || t.error) return (t && t.error ? '<div class="scr-note scr-warn">' + scrEsc(t.error) + '</div>' : '') + scrRowsHtml(s);
  return scrMergedHtml(t.merged, s);
}

/** The merged listing shown now: the enter script's, or the selected trigger's once it is in. */
function scrShownMerged() {
  var d = scrRoomData();
  if (!d || d === 'pending') return null;
  if (_scr.script === 'enter') return d.room.merged;
  var t = _scr.merged[_scr.room + ':' + _scr.script];
  return t && t.merged ? t.merged : null;
}

function scrFolded(b) {
  var mine = _scr.folds[_scr.room + ':' + _scr.script];
  return mine && mine[b.id] != null ? mine[b.id] : !!b.folded;
}

function scrToggleFold(id) {
  var m = scrShownMerged(), k = _scr.room + ':' + _scr.script;
  if (!m || !m.blocks[id]) return;
  (_scr.folds[k] = _scr.folds[k] || {})[id] = !scrFolded(m.blocks[id]);
  scrRenderMain();
}

/** Each merged line's state ('' runs, 'off', 'dead') under the chosen variant and the entry state. */
function scrLiveness(m) {
  var v = scrVariant(), got = _scr.variants[_scr.room], mine = null, any = {};
  if (v) {
    mine = {};
    v.reached.forEach(function (a) { mine[a] = 1; });
    got.variants.forEach(function (x) { x.reached.forEach(function (a) { any[a] = 1; }); });
  }
  return ScriptsListing.liveness(m.lines, mine, any, _scr.structured !== false ? _scr.assume : null);
}

/** A script with its calls merged in: folds; the enter script's lines the chosen variant and entry state do not run greyed. */
function scrMergedHtml(m, s) {
  var enter = s.kind === 'enter', folded = {}, structured = _scr.structured !== false;
  var live = enter ? scrLiveness(m) : ScriptsListing.liveness(m.lines, null, {}, null);
  var layout = ScriptsListing.callLayout(m.lines, m.blocks, function (r) { return structured ? (r.indent != null ? r.indent : r.depth) : (r.flat || 0); });
  m.blocks.forEach(function (b) { folded[b.id] = scrFolded(b) || (b.parent >= 0 && folded[b.parent]); });
  var sec = _scr.blocks ? ScriptsListing.sectionMap(m.sections, m.lines, function (r) { return !(r.in >= 0 && folded[r.in]) && !(r.brace && !structured); }) : null;
  var hasBlk = sec && m.sections && m.sections.length ? ' scr-has-blocks' : '';
  return (structured && enter ? ScriptsListing.entryHtml(_scr.assume) : '') + '<table class="scr-rows' + hasBlk + '"><tbody>' + m.lines.map(function (r, i) {
    if (r.in >= 0 && folded[r.in]) return '';
    if (r.brace && !structured) return '';
    var b = r.opens != null ? m.blocks[r.opens] : null, shut = b && scrFolded(b);
    var bare = r.note || r.brace, text = !structured && r.raw ? r.raw : r.summary, place = layout[i];
    var hdr = ScriptsListing.sectionHeadersHtml(sec && sec.headers[i], 2, sec && sec.parentKinds);
    var inCls = ScriptsListing.sectionRowClass(sec, i, r.addressSnes, bare);
    var cls = (r.note ? 'scr-note-row' : r.untraced ? 'scr-unk' : '') + (r.terminal ? ' scr-term' : '') + (ScriptsListing.roleAt(r, m.blocks, s.role || '') ? ' scr-role-' + ScriptsListing.roleAt(r, m.blocks, s.role || '') : '')
      + (live[i] ? ' scr-' + live[i] : '') + inCls;
    return hdr + '<tr class="' + cls + '" data-in="' + r.in + '"' + (bare ? '' : ' data-addr="' + scrHex(r.addressSnes, 6) + '"') + ScriptsListing.sectionRowAttr(sec, i) + (structured && r.raw ? ' title="' + scrEsc(r.raw) + '"' : '')
      + '><td class="scr-a">' + (bare ? '' : '$' + scrHex(r.addressSnes, 6)) + '</td>'
      + '<td class="scr-s' + (place.bars.length ? ' scr-called' : '') + '" style="' + ScriptsListing.layoutStyle(place) + '">'
      + (b ? '<button class="scr-fold" data-scr-fold="' + b.id + '" aria-expanded="' + !shut + '" title="' + (shut ? 'Show' : 'Hide') + ' the '
        + (b.kind === 'call' ? 'called script' : 'thread') + ' (' + b.size + ' lines)">' + (shut ? '▸' : '▾') + '</button>' : '')
      + (r.note ? scrEsc(r.summary) : scrLine(text, r.marks, r.icons)) + (shut ? ' <span class="scr-dim">· ' + b.size + ' lines</span>' : '') + '</td></tr>';
  }).join('') + '</tbody></table>';
}

/** The characters on the picture: the chosen variant's (those it places on entry), every candidate before the variants are in. */
function scrSpritesSvg(d) {
  var v = scrVariant(), at = null;
  if (v) { at = {}; v.spawns.forEach(function (s) { if (!s.later) at[s.at] = 1; }); }
  return (d.room.sprites || []).filter(function (s) { return !at || at[s.at]; }).map(function (s) {
    return '<image class="scr-sprite" href="' + s.uri + '" x="' + s.x + '" y="' + s.y + '" width="' + s.w + '" height="' + s.h + '"><title>' + scrEsc(s.name) + '</title></image>';
  }).join('');
}

function scrRenderRoomSide(side, d, sel) {
  // The chosen variant's own picture when it sets object states.
  var got = _scr.variants[_scr.room], vp = got && got !== 'pending' && got.pictures ? got.pictures[_scr.variantPick[_scr.room] || 0] : null;
  var p = vp && !vp.error ? vp : d.picture;
  if (!p || p.error) { side.innerHTML = '<div class="scr-empty">' + scrEsc(p ? p.error : 'No picture') + '</div>'; return; }
  var boxes = d.room.scripts.filter(function (s) { return s.box && s.kind !== 'entrance'; }).map(function (s) {
    var b = s.box;
    return '<rect class="scr-box scr-box-' + s.kind + (s.role ? ' scr-role-' + s.role : '') + (s.key === sel.key ? ' scr-on' : '') + '" data-scr-script="' + s.key + '" x="' + b.x + '" y="' + b.y +
      '" width="' + b.w + '" height="' + b.h + '"><title>' + scrEsc(SCR_KIND[s.kind] + ' #' + s.index + ' · ' + s.label) + '</title></rect>';
  }).join('');
  var m = d.room.merged, live = {};
  if (m) scrLiveness(m).forEach(function (st, i) { if (!st) live[m.lines[i].addressSnes] = 1; });
  side.innerHTML = '<div class="scr-side-h">Map <span class="scr-dim">' + p.width + '×' + p.height + ' · <i class="scr-key scr-box-step"></i> step-on <i class="scr-key scr-box-b"></i> B-trigger · '
    + '<i class="scr-key scr-bounds-key"></i> camera bounds · <i class="scr-key scr-arrival-key"></i> arrival</span></div>'
    + '<div class="scr-legend scr-dim">' + ScriptsListing.rolesLegend() + '</div>'
    + '<div class="scr-map"><img src="' + p.uri + '" width="' + p.width + '" height="' + p.height + '" alt="">'
    + '<svg viewBox="0 0 ' + p.width + ' ' + p.height + '" preserveAspectRatio="none">' + ScriptsListing.boundsSvg(p.width, p.height, d.room.bounds || [], live)
    + scrSpritesSvg(d) + boxes + ScriptsListing.arrivalsSvg(d.room.arrivals || []) + '</svg></div>'
    + ScriptsListing.arrivalsHtml(d.room.arrivals || []) + (m ? ScriptsListing.slicesHtml(m.slices || [], m.blocks, _scr.icons, _scr.room) : '');
}

function scrOnRoomMessage(msg) {
  if (msg.command === 'scriptsRoom') {
    _scr.rooms[msg.id] = msg.error ? { room: { error: msg.error } } : { room: msg.room, picture: msg.picture };
    Object.assign(_scr.icons, msg.icons || {});
  } else if (msg.command === 'scriptsVariants') {
    _scr.variants[msg.id] = { variants: msg.variants || [], pictures: msg.pictures || [], error: msg.error || null };
  } else if (msg.command === 'scriptsMerged') {
    _scr.merged[msg.id + ':' + msg.key] = msg.error ? { error: msg.error } : { merged: msg.merged };
    Object.assign(_scr.icons, msg.icons || {});
  } else if (msg.command === 'scriptsSim') {
    _scr.sims[msg.room + ':' + msg.key] = msg.error ? { everscript: { error: msg.error }, clusters: { error: msg.error } }
      : { everscript: msg.everscript, clusters: msg.clusters };
  }
  if (_scr.view === 'room') { scrRenderMain(); if (msg.command === 'scriptsMerged' || msg.command === 'scriptsRoom') scrRunPendingJump(); }
}
