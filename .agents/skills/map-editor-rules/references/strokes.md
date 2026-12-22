# Stamps, the pencil, what a stroke and an erase write

Part of the `map-editor-rules` skill.

A stamp is `{layer1: canopy, layer2: terrain, collision}` — one dictionary entry.

- **The blank canopy is derived, never hardcoded.** `editBlankCanopy` takes the room's
  most-placed canopy word. It is `$A800` in every room measured, and it is still
  derived, because "no decoration here" is a fact about the room.
- **Reuse before appending.** `editAddStamp` is find-or-create: an identical combination
  already in the room costs nothing. An editor that appends per click turns a 500-entry
  dictionary into thousands.
- **The dictionary is implicit.** Stamps are created as a byproduct of painting; do not
  make the user manage them. A manual "new metatiles" list and a hand-composer were
  both removed for this reason.

**The pencil draws the open tab's pick, and only that** (`map-editor-drawable.js`):
the Tile tab's tile, the Special tab's special, a new trigger box on the Trigger tab
(B first), on the Object tab a new object's area or the selected object's tiles, the
Widgets tab's widget. Info keeps the last tab's. The Trigger tab's **Enter** tab only shows the enter script: it has no box, so choosing it never arms the pencil (`_triggerEnterView`, not `_editTriggerKind`). Arming a widget selects the *pencil*,
never the old Stamp tool: Stamp stamps on every tab. The eraser follows the
same choice. A click never carries two drawables. **What a click would do is shown
before it is done** (map-editor-preview.js): the pencil's, stamp's and eraser's
hover ghosts, and a resize drag's new outline. A preview must never write — no
`editAddStamp`, no family or graphic adopted — so a widget's ghost is rendered by
the host from its portable cells, not by stamping and undoing. Before this rule, an armed stairs
special rode along with every tile stroke.

**What a stroke writes is read off the brush, not a mode toggle** (there is no `phase`
field — §8a.2 removed it):

| The brush | Meaning | A paint stroke |
|---|---|---|
| real art in `layer1`, blank `layer2` | a **front**/decoration pick | keeps the cell's existing terrain, replaces canopy + collision |
| blank `layer1`, real art in `layer2` | a **ground**/floor pick | replaces all three words outright |

Which of the two a picked tile becomes is the Tile tab's `auto | front | ground`
selector (`_layerForce`), falling back to what vanilla does with that graphic
(`editLayerPreference`, ≥60% one-sided). **A tile badged `front` must not land in the
terrain** — the badge and the brush are two readings of the same decision and may never
disagree. Note `_layerForce` is module-level: set it in a test and reset it, or it
leaks into every later layer decision.

**Erase** reads the *cell*, not the brush: if the canopy is already blank there is
nothing to erase; otherwise the canopy goes back to blank and the collision back to
whatever the room does on bare ground of that terrain (`editFloorCollisionFor`).
Removing a decoration must take its collision with it, or a removed gourd leaves a hole
you still cannot walk through.
Which layer it takes is the Tile tab's `auto | front | ground` (`editEraseLayers`):
front takes only front art, ground only the ground (front art over it stays), and
auto the top-most layer the bottom bar shows — front art first, then the painted
tile. A stroke with nothing on the chosen layer writes nothing, and one gesture
erases each cell **once** (`_eraseSeen`): the stroke runs on down, move and up, and a
second pass on a layered cell put a vanilla cell straight back.
