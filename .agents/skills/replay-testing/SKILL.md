---
name: replay-testing
description: Use before running a MesenCE replay or any sync test of the recomp: pick the test budget (memories, interval), reuse cached MesenCE hashes, bracket a fault frame by frame.
applyTo: "**"
---

# Skill: test sync on a budget (pointer)

The skill lives in the recomp repository, beside the compare tools it drives: read
`../SecretOfEvermoreRecomp/.agents/skills/replay-testing/SKILL.md` (https://github.com/r-bin/SecretOfEvermoreRecomp) and
follow it. In short: MesenCE's hashes for a replay are truth, kept and reused; test the memories and interval the user
asks for (WRAM every 10 s for a scan, all memories every key only before a claim of "identical"); bracket a fault from
the last good checkpoint at every key.
