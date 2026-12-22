# What each goal still needs from the CDL

Part of the `cdl-recorder` skill.

Cross-tool plan (CDL + snesrecomp + Ghidra/ghidra-snes + REA, per goal): `docs/reverse-engineering/README.md`.
The CDL library also seeds Ghidra/REA (functions at their `$8x` execution address, names, WRAM labels): `docs/reverse-engineering/rea.md` §10.1.

- **Recomp (snesrecomp):** playable in the field (village, jungle, combat; `recomp` skill,
  `docs/recomp/README.md`: its own repository); lockstep vs snes9x drifts from NMI counter ~315 (timing);
  PHA/PEA+RTS sites need `hle_dispatch`; observed-only target lists are incomplete until played.
  The library used so far is a ~10 s recording (9.3 % of the ROM): a full-play CDL is the next input.
  `FUNC_EXCLUSIONS` also emit `force_lle`: dropping a root alone lets snesrecomp compile the routine
  as a JSL target (v0.201.19).
- **Decomp:** names. The assets give shapes (tables.h, structs.h, enums) but every name is still an
  address; `hle_func` replacements are checked against the lockstep diff (§6 of the port doc).
- **SA-1 port:** `functions.json` lists, per function, what keeps it on the S-CPU. Of 987 SoE functions (2026-11-10), 53 have
  no blockers and 805 only touch WRAM (`docs/sa1/other-hacks.md` §5.1): the first candidates; their WRAM
  ranges are what would move to BW-RAM / I-RAM. Cycles per function are recorded since v0.212.1 (`functions.json`, `bus.md`).
- **ExHiROM / SA-1 layout ports:** `bus.md` is the audit (what ran or was read through which mirror); plan and gates in `docs/exhirom/layout-options.md` §5.
