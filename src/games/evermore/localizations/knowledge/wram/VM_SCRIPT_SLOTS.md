---
addr: 7E28FC
size: 1580
kind: struct
name: VM_SCRIPT_SLOTS
title: Script VM thread records (20 x 79 bytes)
lifetime: room
confidence: verified
tags: [script-vm, threads, widescreen, widescreen.cutscene]
evidence: ["disasm: func_CCCEE9 loops from $28FC to $2F28 in 79-byte ($4F) strides across all 20 thread slots", "disasm: func_CCCF18 initializes PC at +$00, bank at +$02, status at +$03, timer at +$05"]
---
The primary thread slots for the Secret of Evermore Event Script VM (`$7E:28FC..$7E:2F27`, 20 slots × 79 bytes).

## Fields
| Offset | Size | Name | Meaning |
|---|---|---|---|
| `+$00` | 2 | `PC` | 16-bit Script PC |
| `+$02` | 1 | `BANK` | 8-bit Script Bank (starts at `$92`) |
| `+$03` | 2 | `STATUS` | Thread status enum (0 = free, 2 = running, 4 = sleeping until `+5/+7` deadline, 6 = waiting for entity busy bits, 8 = waiting for step-on trigger script, 10 = waiting for text box / room object record, 12 = waiting for camera; see `routines/SCRIPT_THREAD_WAKE_TABLE.md`) |
| `+$05` | 4 | `WAKE_PARAM` | Wake parameters: 32-bit sleep deadline (`+5` low, `+7` high), entity busy-bit word address, trigger id, or camera position |
| `+$09` | 2 | `WAIT_MASK` | Wait mask / thread flags |
| `+$0D` | 2 | `OWNER_ENTITY` | Bound actor entity (opcode `0x4E`, read by `script_owner()`; entity refcount at `+$3E` follows it) |
| `+$0F` | 64 (`u16[32]`) | `LOCALS` | 32 local 16-bit variables (`arg[n]` / `local[n]` in Everscript; call arguments 0–9 arrive from `VM_SCRIPT_CALL_ARG_0..9`) |

## Widescreen notes

Cheap cutscene watch: 20 slots x `$4F` bytes, `+$00` script address (24 bit), `+$03` state (2 run, 4 wait, 0 free), `+$0D` entity (layout from the debugger, src/games/evermore/debugger/script-frames.ts). A per-frame scan of 20 states and addresses against a list of cutscene scripts is enough for the recomp (unverified as a cutscene detector).
