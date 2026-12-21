# platform/patches

Combining ROM patches made for one clean ROM, game-neutral. How to read a result: the `patch-collisions` skill.

| File | What |
|---|---|
| `collisions.ts` | Each patch applied alone; the bytes two patches both write, as runs of one kind (conflict, revert, same, checksum); merging in order; file offset ↔ bus address per map |
| `relocate.ts` | Autocorrect: moves later patches' extension pieces by whole banks, rewriting the pointers and bank bytes into them |
| `files.ts` | A patch file's bytes (IPS, BPS, built ROM) applied to the clean ROM, its growth fill taken out; the merged ROM's padding, size byte and checksum |

Users: the Patcher panel (`src/core/patcher/`) and `tools/patch-collisions/` (CLI, through `dist/platform/patches`).
Test: `tests/tools/patch-collisions.test.mts`.
