---
name: feature-validation
description: "Use before calling a map, tab, ROM or hack working: what must be seen running (core map editor, screenshots in three states, a replay), and with which tool."
---

# Feature validation: when may I say "it works"

"Works" names the run that showed it. A green unit test, a decoder that did not throw, or a ROM that boots is
progress, not proof. If you could not run the check below, say what was not seen.

## 1. Maps

A map works when it is **in the core map editor** (`src/core/map-editor/`) and **looks like the game**. Blank,
black or glitched is broken, whatever the decoder returned.

- Compare with the running game: `tools/mana/check-map.js`, `tools/terra/check-room.mts` (screen vs render);
  `check-exit.mts`, `check-walk.mts`, `check-chest.mts`, `check-change.mts` (exits, collision, chests, map changes).
- A new game's concept maps onto the editor's existing one (Mana objects → the object system). A concept the core
  lacks extends the core after discussion; never a second viewer.

## 2. Tabs and webviews

Look at it in **Dark, Light and No-ROM**:
`node tools/ui/shoot.mts --out <dir outside the repo> --tabs <id>`, then open the pictures. Look for clipped
popups, overlapping labels, unreadable light-theme text, a selected control that does not stand out, invented
data without a ROM. `npm run test:dom` and `npm run check:ui` pass. The design rules: `ui-kit` skill.

## 3. ROMs, hacks, emulator features

- A **replay** runs and WRAM moves as expected: boot to title, a room change, a dialogue (`sample-playbacks`).
- A hack that must feel like the game is **compared with the game**: the same input on vanilla and on the built
  ROM, compared at game events in WRAM and as screenshots (`docs/2p/plan.md` §5). A state set by hand proves the
  hook, not the scene.
- Which emulator may decide: `reference-emulators` skill.

## 4. Written down

Every WRAM address and routine you touched has its knowledge entry (`game-knowledge` skill).
