// TODO port to TS (docs/todo/port-to-ts.md)
// Ownership: the room's Export button (core/webview/ui/export-button.dom.ts:
// Play in emulator, Export IPS patch, Export ROM) — handing a custom map to
// the host as a fully resolved grid, and reporting what came back. All three
// build the same ROM: played in the embedded emulator, or written by the host
// into the extension's exports folder (as the ROM or as an IPS).
//
// The host (rooms/rendering/rom-export.ts) builds the blob, puts it in
// Brian's Test Ground's slot, points the intro at it and re-decodes the
// result; this file only says what the map *is*. So it sends words, not
// dictionary indices: every cell's Layer 1, Layer 2 and collision word,
// exactly what the canvas drew — the draft's stamp where one was painted,
// the blank room's empty stamp everywhere else.
//
// Custom maps and converted rooms (romExportImported). A ROM room's slot is its
// own; writing a vanilla room's draft into Brian's is a different feature with
// different questions.
//
// Owns: _romExportBusy.

var _romExportBusy = false;

/**
 * The draft as the host wants it, or null (with the reason in `why`) when
 * there is nothing exportable on screen.
 */
function romExportPayload(why) {
  var d = editDraft();
  if (!d || !d.blank) { why.text = 'Export ROM works on a custom map — make one with + New Map'; return null; }
  if (!_mtPalette) { why.text = 'the map is still loading'; return null; }
  var room = d.blank;
  var w = room.widthTiles;
  var h = room.heightTiles;
  var floor = room.floor;
  var cells = [];
  // Stamped groups are kept apart from the map (map-editor-groups.js); the export bakes them in.
  var baked = typeof editBakedCells === 'function' ? editBakedCells(_mtPalette) : d.cells;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var k = editKey(x, y);
      var s = Object.prototype.hasOwnProperty.call(baked, k) ? editStampWords(_mtPalette, baked[k]) : null;
      var words = s || floor;
      // A shape set by hand wins over the tile's estimate (map-editor-collision-tab.js).
      var cw = typeof editCollisionApplied === 'function' ? editCollisionApplied(x, y, words.collision) : words.collision;
      cells.push(words.layer1, words.layer2, cw);
    }
  }
  return {
    borrowFrom: d.roomId,
    widthTiles: w,
    heightTiles: h,
    cells: cells,
    graphics: (d.addedGraphics || []).slice(),
    families: (d.families || []).slice(),
    start: d.start ? { x: d.start.x, y: d.start.y } : null,
    // Header fields set on the Info tab (map-editor-info.js); the rest are the donor's.
    header: d.header ? JSON.parse(JSON.stringify(d.header)) : null,
    // Tiles the player can cut; `cells` above is what cutting reveals.
    cut: typeof editCutPayload === 'function' ? editCutPayload() : [],
    // The Animation tab's channels; a slot none drives stays still (maps/custom-animation.ts).
    channels: typeof editAnimChannels === 'function' ? editAnimChannels(_mtPalette) : [],
    objects: (typeof editObjects === 'function' ? editObjects() : []).map(function (o) {
      var frames = typeof editObjectFrames === 'function' ? editObjectFrames(o) : [];
      return {
        x: o.x, y: o.y, w: o.w, h: o.h,
        states: frames.length + 1,
        // Ticks each state is held on the way through (map-editor-object-holds.js).
        holds: typeof objectHolds === 'function' ? objectHolds(o).slice() : [],
        frames: frames.map(function (f) {
          var delta = {};
          Object.keys(f || {}).forEach(function (k) {
            var s = editStampWords(_mtPalette, typeof editObjectFrameIndex === 'function' ? editObjectFrameIndex(o, k, f[k]) : f[k]);
            if (s) delta[k] = { layer1: s.layer1, layer2: s.layer2, collision: s.collision };
          });
          return delta;
        }),
      };
    }),
    bTrigger: typeof editTriggerList === 'function' ? editTriggerList('b').map(function (t) {
      var sId = (typeof t.scriptId === 'number' && !isNaN(t.scriptId) && t.scriptId !== 0) ? Number(t.scriptId) : 477;
      return {
        x1: t.x1,
        y1: t.y1,
        x2: Math.max(t.x1, t.x2),
        y2: Math.max(t.y1, t.y2),
        scriptId: sId,
      };
    }) : [],
    stepOn: typeof editTriggerList === 'function' ? editTriggerList('step').map(function (t) {
      var sId = (typeof t.scriptId === 'number' && !isNaN(t.scriptId) && t.scriptId !== 0) ? Number(t.scriptId) : 477;
      return {
        x1: t.x1,
        y1: t.y1,
        x2: Math.max(t.x1, t.x2),
        y2: Math.max(t.y1, t.y2),
        scriptId: sId,
      };
    }) : [],
  };
}

/** Export: ask the host for a file — `target` 'rom' (default), 'ips' or 'asm' (an Asar patch). */
function editExportRom(target) {
  var t = target === 'ips' || target === 'asm' ? target : 'rom';
  romExportSend('mapExportRom', t === 'ips' ? 'building the ROM for the IPS patch…' : t === 'asm' ? 'building the ROM for the Asar patch…' : 'building the ROM…', t);
}

/** The build menu's start and extras as the host reads them (play-start/menu.ts `playPick`). */
var _romExportPick = {};

/** The Export button's pick (`rg-export`, map-editor-toolbar.js): play, or export an IPS patch or the ROM. */
function editExportTarget(target, pick) {
  _romExportPick = Object.assign({ start: pick && pick.start }, pick && pick.extras);
  if (target === 'ips' || target === 'rom' || target === 'asm') editExportRom(target);
  else editPlayRom();
}
if (typeof bindExportButton === 'function') bindExportButton('rg-export', editExportTarget);

/** Play: the same ROM, run in the embedded emulator. */
function editPlayRom() {
  if (typeof collapseSidebarsForEmulator === 'function' && window.innerWidth < 1200) {
    collapseSidebarsForEmulator();
  }
  romExportSend('mapPlayRom', 'building the ROM for the emulator…');
}

/** One build at a time: the Export button is off while the host builds. */
function romExportSetBusy(busy) {
  _romExportBusy = busy;
  if (typeof setExportButtonBusy === 'function') setExportButtonBusy('rg-export', busy);
}

function romExportSend(command, busyNote, target) {
  if (_romExportBusy) return;
  if (romExportImported(command, busyNote, target)) return;
  var why = { text: '' };
  var draft = romExportPayload(why);
  if (!draft) { editNote(why.text); renderEditChrome(); return; }
  if (typeof vs === 'undefined' || !vs) return;
  var m = typeof customFind === 'function' ? customFind(_customActive) : null;
  romExportSetBusy(true);
  editNote(busyNote);
  renderEditChrome();
  vs.postMessage(Object.assign({ command: command, target: target || 'play', name: m ? m.name : 'custom map', draft: draft }, _romExportPick));
}

/**
 * A converted room (rooms-imported.js) is built by the host from the converted map itself
 * (rendering/rom-export-own.ts), entered at the Boy's marker. Changes made to it in the editor
 * are not in that ROM: the note says so. Returns false for any other room.
 */
function romExportImported(command, busyNote, target) {
  var d = editDraft();
  if (!d || d.blank || d.customKey || !(d.roomId > 0x7e)) return false;
  if (typeof vs === 'undefined' || !vs) return true;
  var room = typeof _editPanelRoom !== 'undefined' && _editPanelRoom ? _editPanelRoom : null;
  romExportSetBusy(true);
  editNote(busyNote + (d.undo && d.undo.length ? ' (the converted map as it is: changes made here are not in it)' : ''));
  renderEditChrome();
  vs.postMessage({ command: command === 'mapPlayRom' ? 'mapPlayImported' : 'mapExportImported', target: target || 'play', roomId: d.roomId,
    name: room && room.name ? room.name : 'converted map', start: d.start ? { x: d.start.x, y: d.start.y } : null, play: _romExportPick });
  return true;
}

/** The host's answer (bootstrap.js routes `mapExportRomDone` here). */
function applyRomExportDone(msg) {
  romExportSetBusy(false);
  if (!msg) return;
  if (msg.error) editNote('export failed: ' + msg.error);
  else if (msg.cancelled) editNote('export cancelled');
  else if (msg.played) editNote('running ' + msg.played + (msg.tempPath ? ' [' + msg.tempPath + ']' : '') + ' in the emulator — the game starts in this map');
  else editNote((msg.target === 'ips' ? 'IPS patch' : msg.target === 'asm' ? 'Asar patch' : 'ROM') + ' exported to ' + msg.path + ' — the game starts in this map; the folder is open');
  renderEditChrome();
}
