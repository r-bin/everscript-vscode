---
name: release-ritual
description: "Use at the end of every session that changed a project file: which checks to run, version bump, commit format, push, deploy. Doc-only changes: commit and push only."
---

# Release ritual

One prompt that changed a project file = one commit, released and installed. Skip to step 3 when only
Markdown changed (no version bump, no deploy). The `mechanics-modeler` agent stops before this ritual
unless asked.

## 1. Bump

`version` in `package.json`: patch for fixes, minor for features, major for breaking changes. Re-read it
right before bumping: other agents bump it too.

## 2. Validate

Always; every one must pass. Stage first (`check:knowledge` and `check:legal` read tracked files). Build once, then
three lanes side by side (~100 s; one after the other it takes over 3 minutes):

```sh
npm run -s build:ts || exit 1     # wipes dist/: nothing that reads dist/ may run during it
node tools/test.mts --jobs 4 unit &
( npx vscode-tmgrammar-test -g src/games/evermore/language/syntaxes/everscript.tmLanguage.json \
    'src/games/evermore/language/tests/**/*.test.evs'
  npm run -s typecheck; npx knip --no-gitignore; node tools/check-knowledge.mts ) &
( for c in circular deps dup ai-context ui; do npm run -s check:$c || echo "FAILED $c"; done
  npm run -s check:legal -- --staged ) &
wait
```

These are `npm test`, `typecheck` and every `check:*`; read each one's result, `wait` hides exit codes. `npm test`,
`check:dead` and `check:knowledge` each run `build:ts` themselves: never start two of those at once.

Plus the tier behind what you touched, and only that one (`test-discipline` skill): `test:rom`, `test:dom`,
`test:emulator`. `test:all` is for a major refactor or when files moved. `npm test` does not check
`tools/**/*.mts` types: run the tool you changed.

The baselines and allow lists in `tools/` only shrink: fix the finding, never add to the list. A slow tier you
skipped is named in the commit body or the reply.

Before staging, also check what no command does:
- Everything learned about the game is a knowledge entry (`game-knowledge` skill), and every wrong skill or
  `AGENTS.md` line you met is fixed.
- A hand-written file over 400 lines was split; no logic went into an `extension.ts`.
- A changed Asar patch or export was judged by a fresh `asar-reviewer`: 10/10, or the gap reported.

## 3. Commit

On `develop`, your own paths only (root `AGENTS.md` rule 5):

```
v<version>: [<screen or area>] <what changed>

- <what and why>
```

Documentation only: `[Docs] <what changed>`, no version. Then `git push origin develop`.

## 4. Install

`npm run deploy` builds the bundle, packages the `.vsix` and installs it with
`code --install-extension --force`; it fails when `rbin.everscript` is not listed afterwards. Tell the user to
run *Developer: Reload Window*.

- Install only this way. Copying into `~/.vscode/extensions/` leaves unregistered copies that hide packaging
  bugs; a folder there without the `rbin.` prefix is such a leftover.
- `npm` lives in `/opt/homebrew/bin` when the shell does not find it.
- Traces, dumps and other large evidence stay in `traces/` or `out/` (gitignored).
