# Readable reconstructed C: how we compare, and what good bindings look like

> Written 2026-12-05 (v0.500.0). It compares the hand-written game C of two other snesrecomp projects with ours.
> The rules that came out of it are in the `c-style` skill (`.agents/skills/c-style/SKILL.md`). This page
> holds the evidence and the open work. Nothing from those projects is copied here: no code, names or tables.
> The MMX recomp is under PolyForm Noncommercial, so we compare it and use none of it.

## 1. The question

Our bound C in `reconstructed-c/` feels hard to read. Do other SNES recomps do better, or is their C just as
generated and mechanical? We looked at two projects that also build on snesrecomp (shallow clones, 2026-12-05):

| | MegaManXSNESRecomp | Lufia2SNESRecomp | Ours (`reconstructed-c/`) |
|---|---|---|---|
| Game C in the repo | none: the recompiler's C is generated into `build/generated/` and kept out of Git | `src/decomp_bridge/`: 344 `.c` files, ~171,000 lines | 519 files, one routine per file |
| How a routine is named | — | by address (`<prefix>_<addr>`), 2,307 bindings in a TOML file | by what it does (`random_number_generator`), address in the file name |
| What the C models | — | the CPU: one `goto` label per instruction (9,259 `goto`s), each with a cycle-budget check, an instruction fetch, a flag update and a step | the routine, but with register-level helpers (`soe_regs r`, `DP16(r, 0x..)`, `soe_nz16`) |
| Timing | — | in the routine: checks of beam position, HDMA state, coprocessor flags, cycle budgets | outside the routine: the recomp charges cycles by walking the ROM between `SOE_AT` marks |
| ROM safety check | — | inline strings of the routine's own ROM bytes (dozens of bytes per span) | a rating hash of the C file; no ROM bytes (AGENTS.md §0.1 bans them) |
| Per-routine header | — | none | purpose in game terms, knowledge entry, rating block (G1, expansion, hash) |
| Mod / runtime code | readable, but reads WRAM by raw offsets (`r[0x1f7a]`) | — | — |

**Verdict.** Neither is better for a human reader. MMX has no reconstructed game C at all. Lufia 2's is much
longer and harder to read than ours: it writes an interpreter out by hand per routine, for speed and exact
timing. Only the label names describe the game. Ours is the most readable of the three, but only in places.

## 2. Where ours stands

Counted on 2026-12-05 in `reconstructed-c/`:

- 900 `DP16(r, 0x..)` uses with a raw direct-page offset. `include/soe_dp.h` names two slots.
- 220 `soe_call_rtl(0x......u, r)` calls by address. One call site uses a name.
- `SOE_AT` marks, which the recomp needs at every branch target, are spreading. They can turn a one-line
  condition into a branch tree, and that rewrite is where logic flips (§3).

The good files show the target: [80859B random_number_generator](../../reconstructed-c/80/80859B_random_number_generator.c)
(the algorithm is visible as four rotate-and-add rounds) and
[8F9817 field_spare_time_loop](../../reconstructed-c/8F/8F9817_field_spare_time_loop.c)
(enums for the tasks, named record fields, javadoc in game terms).

## 3. Worked example: script opcode 0x6E

[8CDA60 script_op_6e_walk_to_tile_direct](../../reconstructed-c/8C/8CDA60_opcode_6e_walk_to_tile_direct.c) as bound
today (abridged):

```c
DP16(r, 0x12u) = 0x0001u;
soe_call_rtl(0x8CEC8Eu, r);
uint16_t tx = (uint16_t)((LONG16(SOE_DPPTR(r, 0x82u)) & 0x00FFu) << 3);
DP16(r, 0x82u) = (uint16_t)(DP16(r, 0x82u) + 1u);
DP16(r, 0x46u) = tx;
/* ... the same for Y into $48 ... */
r->y = DP16(r, 0x4Cu);
if (r->y >= 0x4E89u || ABSI16(r, 0x002Au, r->y) == 0u) {
    /* ... */
    if (r->y != 0u) soe_call_rtl(0x8FAAD3u, r); else soe_call_rtl(0x8FAA82u, r);
}
```

Everything needed to read it is already known, in the VFS and the docs:

| Raw | Known as | Where |
|---|---|---|
| `0x8CEC8E` | `script_entity_operand`: reads an entity operand into DP `$4C` and Y | `soe://bus/8cec8e` |
| `0x8FAAD3` | `entity_dispatch_direct_waypoint_movement`: walk with no collision checks | `soe://bus/8faad3` |
| `0x8FAA82` | `entity_dispatch_waypoint_movement_with_collision_check` | `soe://bus/8faa82` |
| DP `$82..$84` | the running thread's script pointer | `docs/scripts/engine.md` |
| DP `$46` / `$48` | target X / Y in pixels (the callee reads them) | the callee's knowledge entry |
| DP `$12` | this handler: 1 = direct (ignore terrain); the shared tail picks the callee by it | the asm: 0x6E stores 1, then branches into shared code |

The same routine written to the `c-style` standard. It compiles to the same code: only names change, and the
addressing macros stay.

```c
#define DP_WALK_DIRECT   0x12   /* scratch here: 1 = ignore terrain (op 0x6E), 0 = check it */
#define DP_TARGET_X      0x46   /* pixels; read by the waypoint dispatchers */
#define DP_TARGET_Y      0x48
#define TILE_SHIFT       3      /* a tile operand is in 8-pixel units */

DP16(r, DP_WALK_DIRECT) = 1u;
soe_call_rtl(SCRIPT_ENTITY_OPERAND, r);              /* Y = DP $4C = the entity to walk */
DP16(r, DP_TARGET_X) = script_read_u8(r) << TILE_SHIFT;
DP16(r, DP_TARGET_Y) = script_read_u8(r) << TILE_SHIFT;
/* ... */
soe_call_rtl(DP16(r, DP_WALK_DIRECT) ? ENTITY_WALK_DIRECT : ENTITY_WALK_CHECKED, r);
```

`script_read_u8` is a static inline in the file or in a shared header: read one byte at the script pointer,
then advance it. That is exactly what the two raw lines do. The routine constants come from the generated
header proposed in §4.

**The trap the marks set.** An uncommitted edit (2026-12-05) added marks to this file. To place them, it split
`y >= limit || word == 0` into a branch tree. The old condition walks when the word is 0; the tree walks when it
is not. One of the two versions is wrong.
When marks force a branch tree, name each condition once (`bool past_pool = ...`) and run G1 on the file before
committing. The recomp's replay shows a flipped branch only as a desync many frames later.

## 4. What to do next

1. **Generated routine names.** `include/soe_routines.h`, generated from the code VFS the same way
   `soe_ram.h` comes from `knowledge/wram/`: one `#define <NAME> 0x......` per pinned routine, upper case.
   Then every `soe_call_rtl(0x...)` can use a name with no hand lookup. Until it exists, a file names its
   callees with local `#define`s (the `c-style` skill).
2. **Direct-page names per subsystem.** Start with the script VM (`$7E`, `$80`, `$82..$84` from
   `docs/scripts/engine.md`) and the entity record pointer, in `include/soe_dp.h`.
3. **Byte-stream helpers.** `script_read_u8` / `script_read_u16` as static inlines: the opcode handlers in
   bank `$8C` repeat the read-and-advance pair dozens of times.
4. **Raise files when they are touched.** No separate sweep (`c-style`: old files). After 1–3, the script
   opcodes in bank `$8C` are the cheapest batch: they share the names.

## 5. What not to copy

These came from looking at the other projects. They are listed so we do not drift into them:

- **One label per instruction.** The C then models the CPU, not the routine. Our default C follows the asm
  instruction by instruction in *meaning*, as statements, never as an interpreter loop.
- **Names that are only addresses.** A binding named `<prefix>_8299` tells a reader nothing.
- **Timing inside the routine.** Beam position, cycle budgets and DMA state belong to the recomp's glue (our
  `SOE_AT` walk), not to the C that documents the game.
- **ROM bytes as a guard.** Legally out (AGENTS.md §0.1). The rating hash does this job for us.
