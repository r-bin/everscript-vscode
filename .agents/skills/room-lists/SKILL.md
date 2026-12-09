---
name: room-lists
description: Use when any list, tree, picker, dropdown, table or tooltip names Evermore rooms/maps: curated readable names, one order everywhere (the Rooms rail's vanilla order), hex id secondary.
applyTo: "src/games/evermore/**"
---

# Room lists: one name, one order, everywhere

A prompt about "the rooms", "a room list", "the rail", a room picker, a search result, an
exit target, a door or route row, a debug table — anything that shows several rooms or one
room by name — is this skill. Evermore only; Mana and Terranigma name their own rooms
(`supported-games` skill, no facts across games).

**The reference is the Rooms tab's rail** (`rooms/rendering/tree-renderer.ts`, built from
`VANILLA_ROOMS`). Every other list matches it.

## 1. Names — curated, never invented, never raw

- The only source is `src/games/evermore/localizations/data/rooms.json`, read through
  `localizations/maps.ts`: `VANILLA_MAPS`, `VANILLA_ROOMS`, `getMap(id)`, `getMapName(id)`.
  Each room is `region › place › part` (`Prehistoria › Jungle › raptors`), every part with
  its evidence (`docs/cleanup.md` D4). Region = act.
- Do not hand-write a room name, derive one from a script/enum/file name, or fall back to
  the ROM's own strings. A room missing from `rooms.json` shows `0xNN` and is a bug to fix in
  the data (`tools/rooms/write-room-names.js`), not to paper over in the list.
- Under an act header show **`place › part`** (the rail's `name`), not `part` alone: `inside`,
  `outside`, `town, 1995` mean nothing without their place. The act is the group header, so
  it is dropped from the row; the place never is.
- The hex id (`0x31`) is a **secondary tag** — the rail puts the name first and the id in a
  small mono tag at the right (`rn-vid-tag`). It stays searchable (`0xid` in the filter),
  and it is the only thing a list may show for a room it has no curated name for.
- Counts, badges and flags (`1↗ 0↙`, Dog-only, ✓) are tags too; they never replace the name.

## 2. Order — the vanilla order of the rail

- Groups: acts in `AREAS` order of `localizations/maps.ts` (one constant; import it, do not
  retype the act list per tab). Each header carries its count: `PODUNK (6)`.
- Rooms inside an act: the order of `rooms.json` (the playthrough order the rail shows).
  **Never** sort by map id, by hex string, alphabetically, by number of exits or by distance.
- A filter or search only **removes** rows; it never reorders the rest. A selected room
  keeps its place.
- Pseudo rooms (Dark Forest parts, castle sides, waterfall halves; `script-model/pseudo-rooms.ts`)
  sit directly after the room they split, in part order, with the pseudo room's curated name.
- Imported rooms (Mana/Terranigma conversions) and custom maps are their own groups after
  the vanilla one (the rail's `imported` / `Custom rooms` groups), never mixed in.
- A list that is not about rooms in general (a route, a cutscene chain, a path) keeps its own
  order, but each room in it is still named per §1.

## 3. Wiring

- Take the catalogue as data (`VANILLA_ROOMS`, or the graph's rooms joined by id to
  `getMap`), build rows from it, and look rows up by id. Do not keep a second sorted copy of
  names in a tab (`AGENTS.md` §0.9: never duplicate metadata tables).
- One row builder per list kind; a new list reuses `shellRailTreeHtml`
  (`src/core/map-editor/shell/frame.ts`) or the same markup (`rn-map`, `rn-label`,
  `rn-vid-tag`) so it looks and sorts like the rail.
- Test: flatten the rendered row ids and compare to the flattened `VANILLA_ROOMS` ids
  (filtered the same way). A list whose ids come out in numeric order is wrong.

## 4. Known deviations (fix when you touch them)

As of v0.550.0 the World tab's Rooms rail (`world-tab/webview/world-inspector.dom.ts`
`renderRailHtml`) walks the graph's rooms, which come in map-id order, groups them with
Podunk first, and shows only the part (`town, 1965`). The Rooms rail lists
Prehistoria … Omnitopia, Podunk, by `rooms.json` order, and shows `place › part`.
The act order itself (Podunk first or last) is one decision for the owner: whichever is chosen
is changed once, in `AREAS`, and every list follows.
