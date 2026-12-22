# 3D renderer: progress

What it is and how it works: [README.md](README.md).

## Status

| Step | State |
|---|---|
| R0 Research, feasibility | ✅ v0.607.0 |
| R1 Strong Heart's hut `0x34` as a model, pictures from any angle | ✅ v0.607.0, still pictures only |
| R2 Object states change the model | ✅ v0.607.0, by full rebuild |
| R3 The nine huts `0x51` with the same profile | open: split one map into nine rooms |
| R4 A box room: the inn `0x0C` | open: flat walls, box shapes for crates, beds, counters |
| R5 A viewer you can turn, in the extension | open |
| R6 In the recomp: `draw_frame`, live grid, characters, HUD | open, see README §7 |
| R7 Outdoors: `0x33`, then a village | open: roofs, heights |
| R8 Lighting and shaders | later (owner's call) |

## Known faults of the prototype

- The outline still has small steps at the front corners.
- Repeated wall texture shows a mirrored pattern and a visible seam where it starts.
- Gourd stems darken the top; the back of a thing is its front, mirrored.
- Through the game's camera, standing things do not match the picture as the shell does: their real depth differs from
  the drawn one on purpose.
- The table's depth, the gourds' roundness and the wall and floor colours are set by hand (`profiles.mts`).
- The picture is brightened (`--gain 1.6`) and shaded a little so shapes read; `--flat` removes the shading.
- Strong Heart's position is typed in from the enter script, not read from it.

## Questions for the owner

Each has a default the prototype follows until decided.

1. **Camera:** fixed and tilted like the Zelda video, or free to turn? *Default: tilted, turning a little.* A mostly
   fixed camera hides the invented front walls and backs, which saves much of the work.
2. **Characters:** flat cards or models? *Default: cards.*
3. **Hut floor:** as drawn (222 × 180) or a true circle? *Default: as drawn*, so walking matches the picture.
4. **Near walls:** open, or see-through? *Default: open.*
5. **Next room:** the inn `0x0C`, or straight outdoors? *Default: the inn.*
6. **Where next:** a viewer in the extension, or the recomp? *Default: the viewer first*; it makes profiles quick to tune
   without building the recomp.
