// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: the Scripts tab's wiring — one delegated click listener on the
// pane, the filter, the host messages, and the first request when the tab is
// opened. Loaded last: every render function it calls is defined by then.
// Bound once per page (the panel rebuilds the page on every re-render).

function scrClosest(el, attr, root) {
  for (var n = el; n && n !== root; n = n.parentNode) if (n.dataset && n.dataset[attr] !== undefined) return n;
  return null;
}

function scrPick(value) {
  var i = value.indexOf(':'), kind = value.slice(0, i), v = Number(value.slice(i + 1));
  if (kind === 'room') scrSelectRoom(v);
  else if (kind === 'map') scrSelectMap(v);
  else if (kind === 'record') { _scr.record = v; _scr.player.playing = true; }
  else if (kind === 'track') scrSelectTrack(v);
  scrRender();
}

/** A `goto` target clicked: scroll to that row of the listing (in the same merged body first) and flash it. */
function scrGoto(label) {
  var tr = label.closest('tr'), table = tr && tr.closest('.scr-rows');
  if (!table) return;
  var all = table.querySelectorAll('tr[data-addr="' + label.getAttribute('data-goto') + '"]'), hit = null;
  for (var i = 0; i < all.length && !hit; i++) if (all[i].getAttribute('data-in') === tr.getAttribute('data-in')) hit = all[i];
  hit = hit || all[0];
  if (!hit) return;
  hit.scrollIntoView({ block: 'center' });
  hit.classList.remove('sx-flash');
  void hit.offsetWidth;
  hit.classList.add('sx-flash');
}

function scrFlashRow(el) {
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('sx-flash');
  void el.offsetWidth;
  el.classList.add('sx-flash');
}

function scrJumpSection(id) { scrFlashRow(document.querySelector('#scr-mid tr[data-sec-id="' + id + '"]')); }

function scrJumpToAddr(atHex) {
  var hit = document.querySelector('#scr-mid tr[data-addr="' + atHex + '"]');
  if (hit) { scrFlashRow(hit); return true; }
  var m = scrShownMerged();
  if (!m) return false;
  var addr = parseInt(atHex, 16);
  var line = m.lines.find(function (l) { return l.addressSnes === addr; });
  if (!line || line.in < 0) return false;
  var k = _scr.room + ':' + _scr.script, folds = (_scr.folds[k] = _scr.folds[k] || {});
  for (var b = line.in; b >= 0; b = m.blocks[b].parent) folds[b] = false;
  scrRenderMain();
  hit = document.querySelector('#scr-mid tr[data-addr="' + atHex + '"]');
  scrFlashRow(hit);
  return !!hit;
}

function scrRunPendingJump() {
  var p = _scr.pendingJump;
  if (!p || p.scriptKey !== _scr.script) return;
  if (scrJumpToAddr(p.atHex)) _scr.pendingJump = null;
}

function scrJumpExit(value) {
  var i = value.indexOf('|'), scriptKey = value.slice(0, i), atHex = value.slice(i + 1);
  _scr.script = scriptKey;
  _scr.pendingJump = { scriptKey: scriptKey, atHex: atHex };
  scrAskSim();
  scrRenderMain();
  scrRunPendingJump();
}

/** The World tab's "Open in Scripts" (a page global): that room's trigger script, flashed at the door's load_map. */
function scrOpenDoor(mapId, scriptKey, atHex) {
  _scr.view = 'room';
  if (_scr.room !== mapId) scrSelectRoom(mapId);
  _scr.script = scriptKey;
  _scr.pendingJump = { scriptKey: scriptKey, atHex: atHex };
  scrAskSim();
  scrRender();
  scrRunPendingJump();
}

/** A door picked on the map or in the list: open the room it is in at that script. */
function scrArrive(value) {
  var i = value.indexOf('|');
  scrSelectRoom(Number(value.slice(0, i)));
  _scr.script = value.slice(i + 1);
  scrRender();
}

function scrOnClick(e, pane) {
  var t;
  if ((t = scrClosest(e.target, 'scrView', pane))) { _scr.view = t.dataset.scrView; scrStopPlayer(); scrStopMusic(); scrRender(); return; }
  if ((t = scrClosest(e.target, 'scrPick', pane))) { scrPick(t.dataset.scrPick); return; }
  if ((t = scrClosest(e.target, 'scrScript', pane))) { _scr.pendingJump = null; _scr.script = t.dataset.scrScript; scrAskSim(); scrRenderMain(); return; }
  if ((t = scrClosest(e.target, 'scrExit', pane))) { scrJumpExit(t.dataset.scrExit); return; }
  if ((t = scrClosest(e.target, 'scrVariant', pane))) { _scr.variantPick[_scr.room] = Number(t.dataset.scrVariant); scrRenderMain(); return; }
  if ((t = scrClosest(e.target, 'scrFold', pane))) { scrToggleFold(Number(t.dataset.scrFold)); return; }
  if ((t = scrClosest(e.target, 'scrAssume', pane))) { _scr.assume[t.dataset.scrAssume] = !_scr.assume[t.dataset.scrAssume]; scrRenderMain(); return; }
  if ((t = scrClosest(e.target, 'scrSec', pane))) { scrJumpSection(t.dataset.scrSec); return; }
  if ((t = scrClosest(e.target, 'scrArrive', pane))) { scrArrive(t.dataset.scrArrive); return; }
  if ((t = scrClosest(e.target, 'goto', pane))) { scrGoto(t); return; }
  if ((t = scrClosest(e.target, 'scrFacing', pane))) { _scr.facing = Number(t.dataset.scrFacing); _scr.player.key = ''; scrRender(); return; }
  if ((t = scrClosest(e.target, 'scrMsel', pane))) { scrSelectMapPart(t.dataset.scrMsel); return; }
  if ((t = scrClosest(e.target, 'scrMall', pane))) { _scr.mapAll[t.dataset.scrMall] = true; scrRenderMain(); return; }
  if ((t = scrClosest(e.target, 'scrMpick', pane))) { var key = ScriptsMaps.mapPickKey(t, e); if (key) scrSelectMapPart(key); return; }
  if ((t = scrClosest(e.target, 'scrPlay', pane))) { _scr.player.playing = !_scr.player.playing; t.textContent = _scr.player.playing ? '❚❚' : '▶'; return; }
  if ((t = scrClosest(e.target, 'scrStep', pane))) { scrStepFrame(Number(t.dataset.scrStep)); return; }
  if ((t = scrClosest(e.target, 'scrMplay', pane))) {
    var d = _scr.tracks[_scr.track];
    if (d && d.timeline && _scr.music.t >= d.timeline.seconds) _scr.music.t = 0;
    _scr.music.playing = !_scr.music.playing; t.textContent = _scr.music.playing ? '❚❚' : '▶'; return;
  }
  if ((t = scrClosest(e.target, 'scrMrestart', pane))) { _scr.music.t = 0; scrDrawMusic(); return; }
  if (e.target && e.target.id === 'scr-overview') { scrSeekMusic(e.target, e); return; }
}

function scrOnChange(e) {
  var t = e.target;
  if (!t || !t.dataset || t.dataset.scrToggle === undefined) return;
  _scr[t.dataset.scrToggle] = !!t.checked;
  scrAskSim();
  scrRenderMain();
}

/** The running game's answer: redraw only when an object it names changed. */
function scrOnLive(msg) {
  Object.assign(_scr.icons, msg.icons || {});
  var was = _scr.live[msg.id] || {}, now = msg.keys || {};
  _scr.live[msg.id] = now;
  if (JSON.stringify(was) !== JSON.stringify(now) && _scr.view === 'room' && _scr.room === msg.id) scrRenderMain();
}

/** Once a second while a shown line computes an object index: ask the running game which object it names now. */
function scrPollLive() {
  var pane = document.querySelector('.scr-pane');
  if (_scr.view !== 'room' || _scr.room == null || document.hidden || !pane || !pane.offsetParent) return;
  var ids = Object.keys(_scr.liveWant[_scr.room] || {});
  if (ids.length) scrPost({ command: 'scriptsLive', id: _scr.room, ids: ids });
}

function setupScriptsTab() {
  var pane = document.querySelector('.scr-pane');
  // A node-only harness (tests/memory/ui.test.js) runs this bundle without a browser.
  if (!pane || !pane.dataset || pane.dataset.scrBound || typeof window === 'undefined' || !window.addEventListener) return;
  pane.dataset.scrBound = '1';
  pane.addEventListener('click', function (e) { scrOnClick(e, pane); });
  pane.addEventListener('change', scrOnChange);
  // Maps: hovering an item, a byte, a box or a picture lights everything with the same key.
  pane.addEventListener('mouseover', function (e) { if (_scr.view === 'map') ScriptsMaps.mapHover(e.target, pane); });
  pane.addEventListener('mouseleave', function () { ScriptsMaps.mapHover(null, pane); });
  document.getElementById('scr-search').addEventListener('input', function (e) {
    _scr.query = e.target.value.trim();
    var rail = document.getElementById('scr-rail');
    if (rail && _scr.index) rail.innerHTML = scrRailHtml();
  });
  var tab = document.querySelector('.tab[data-tab="scripts"]');
  if (tab) tab.addEventListener('click', function () { if (!_scr.index && !_scr.requested) scrRequestIndex(); else scrRenderMain(); });
  window.addEventListener('message', function (ev) {
    var msg = ev.data || {};
    if (msg.command === 'scriptsIndex') {
      if (msg.error) { _scr.error = msg.error; _scr.requested = false; }
      else _scr.index = { rooms: msg.rooms, animations: msg.animations, music: msg.music };
      scrRender();
    } else if (msg.command === 'scriptsRoom' || msg.command === 'scriptsSim' || msg.command === 'scriptsVariants' || msg.command === 'scriptsMerged') scrOnRoomMessage(msg);
    else if (msg.command === 'scriptsMap' || msg.command === 'scriptsMapView') scrOnMapMessage(msg);
    else if (msg.command === 'scriptsAnim') scrOnAnimMessage(msg);
    else if (msg.command === 'scriptsMusic') scrOnMusicMessage(msg);
    else if (msg.command === 'scriptsLive') scrOnLive(msg);
  });
  setInterval(scrPollLive, 1000);
  if (typeof ACTIVE_TAB !== 'undefined' && ACTIVE_TAB === 'scripts') scrRequestIndex();
}

setupScriptsTab();
