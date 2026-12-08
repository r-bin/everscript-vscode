---
addr: 8F9AC6
end: 8F9C14
size: 335
kind: code
category: 🧠
name: companion_follow_step_task
title: The follower's step task: moves its targets along the breadcrumb trail ($8F:9AC6)
confidence: confirmed
tags: [companion, dog, navigation, breadcrumbs, task]
evidence: ["disasm: the whole routine $8F:9AC6-$8F:9C14 (pieces sub_8F9ADE .. sub_8F9C12) traced for the bound C (v0.543.0)", "g1: reconstructed-c/8F/8F9AC6_companion_follow_step_task.c equals the ROM on its real G1 states", "trace: field_spare_time_loop runs it as a child task (DP $4E = the list record, $4C = the parent)"]
see: [routines/companion_breadcrumb_advance_step.md, routines/field_spare_time_loop.md, routines/companion_waypoint_raycast_probe.md]
---
A child task of `field_spare_time_loop` (DP `$4E` = the follower's list record X, `$4C` its parent). It moves the
follower's targets along the trail that `companion_breadcrumb_advance_step` (`$8F:9967`) aims:

1. While the next heading's distance (`rec[$3C11]`) is 0, the anchor moves a node on and `$8F:9967` aims again;
   `$FF` (the trail ended) returns.
2. While the heading's distance `rec[$3C0F]` is above the next one's, the target `rec[$3C06..$3C08]` steps along the
   heading `rec[$3C0E]` (`$8F:A458` on DP `$66-$68`). When they meet, a line probe (`$8F:9EA3`) from the target to
   `rec[$3C0A]` that gets through restarts the list from the parent (`$8F:9937`, list longer than 15 nodes) or inserts
   the target as a node (`$8F:9E77`) and aims again.
3. Else the sub-target `rec[$3C03..$3C05]` steps along `rec[$3C0C]` while its distance (doubled with `rec[$3C12]`
   bit 6) is below the next one's (doubled with bit 7). When a probe from it to the next target gets through, the
   anchor moves back two nodes, sub-target and next target become nodes, and `$8F:9967` aims again.
4. Else the next distance drops; at 0 the task returns, otherwise the next target becomes the point that many steps
   along the reversed next heading from the anchor's node (`$8F:9F05`).

C: `reconstructed-c/8F/8F9AC6_companion_follow_step_task.c` (bound in the recomp).
