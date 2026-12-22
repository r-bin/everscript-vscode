# Everscript VS Code Extension — Agent Rules

For every AI agent in this repository. Goal: make Everscript readable in VS Code (highlighting, hover,
diagnostics, live debugger) and SNES romhacking workable from the editor: understand Secret of Evermore,
extend it, and see all its data; Secret of Mana and Terranigma share the core.

Every session that changes a project file ends with the `release-ritual` skill.

## 0. Standing rules

Other files cite these by number (`AGENTS.md §0.5`): never renumber.

1. **Legal first.** The repo holds only our code and our own descriptions of facts; the extension decodes
   the *user's own ROM at runtime*. Never in the repo: ROM bytes, extracted graphics, palettes, music, text,
   maps or script dumps, screenshots, code or data from other projects. `SoETilesViewer` and `SoEScriptDumper`
   (GPLv3) are off limits: no code, tables, layouts or structure from them, and never read their source.
   The room, enemy, item and flag names already here stay for now; add no new ones (`docs/cleanup.md` D3, D4).
   Guide §3.8; `npm run check:legal`.
2. **Write down what you learn.** Every address, routine, script, flag, struct or format, even partial, is
   recorded in the same commit in our own words with purpose and evidence. Look it up before re-researching
   it (`game-knowledge`).
3. **Keep the AI files true.** Fix a wrong, stale or incomplete skill, `AGENTS.md` or guide in the same
   commit. Edit an existing file before adding one; `npm run check:ai-context` holds the limits.
4. **Games stay apart.** Nothing known about one game is assumed for another; only SNES hardware facts carry
   over (`src/platform/`). `src/games/<game>/` never imports another game, except the explicit translation
   tables in `src/games/evermore/imports/`. Each game's facts go to its own docs, checked against the running
   game (`supported-games`).
5. **Shared working tree.** Several agents work in this checkout at once. Stage and commit only the files you
   changed, by path (`git commit -- <paths>`); never `git add -A`, `.`, `-u`, `git commit -a` or `git stash`.
   Check `git diff --cached --name-only` before committing; re-read `package.json`'s version before bumping it.
6. **One map editor, one core.** All games reuse `src/core/map-editor/` and the core UI shells. Compare a new
   game's feature with the core first (Mana objects → Evermore's object system); extend the core after
   discussion.
7. **Working means seen working.** A map renders in the core map editor as in the game, a tab was looked at in
   Dark, Light and No-ROM, a ROM plays a replay (`feature-validation`). Tabs use the shared UI layer
   (`ui-kit`, `npm run check:ui`).
8. **Language: wasm > ts (default, strict) > js.** WASM only for heavy compute; JS becomes TS when touched.
9. **VFS first.** `soe://` / `som://` / `terra://` is the data plane for AI and UI: no duplicated metadata
   tables, facts linked to names, systems and tabs (`vfs-and-knowledge`). Propose creative data combinations
   in `docs/todo/README.md`.
10. **Respect developer time and the machine.** The touched test file, then `npm test`, while iterating; the slow tiers (`rom`, `dom`,
    `emulator`, `all`) on demand, always with a timeout, never the same replay again and again. The MacBook Air
    is fanless: every long run goes under `npm run govern -- -- <cmd>`, `--jobs 4` at most, unless the task
    says to bypass it (`test-discipline`).
11. **Reconstructed C preserves the game, it does not improve it.** Never change documented C in
    `reconstructed-c/` to make it faster or nicer. If the compiled C costs more than 1.0x the ROM's assembly,
    add a variant or inline `__asm` under `#ifdef SOE_OPTIMIZE` (or `SOE_USE_ASM`) (`code-vfs` §4).

## 1. Finding your way

`src/` has three layers: `platform/` (SNES facts; no game, no VS Code) ← `core/` (game-neutral features, the
emulator) ← `games/<game>/`. `src/extension.ts` wires them. Each folder has an `AGENTS.md`: read it before
working there.

| Need | Read |
|---|---|
| Which folder does what | `src/README.md` |
| The laws: dependencies, removable features, file size, data provenance | `AI_ARCHITECTURE_GUIDE.md` |
| Before deleting, moving or deduplicating; the owner's decisions D1–D13 | `docs/cleanup.md` |
| Target structure for several games | `docs/architecture/multi-game.md` |
| What is worth doing, project ranks | `docs/projects/README.md`; open work: `docs/todo/README.md` |
| Evermore: scripts and opcodes, maps, entities | `docs/scripts/`, `docs/map-format/`, `docs/entities/` |
| Mana, Terranigma | `docs/mana/`, `docs/terra/` |
| Evermore releases (US addresses do not apply to PAL) | `docs/evermore-releases.md` |
| RE approaches, recompilation, ExHiROM | the `README.md` in `docs/reverse-engineering/`, `docs/recomp/`, `docs/exhirom/` |

The compiler is the sibling repo `everscript`: the reference for the formats it decodes.

## 2. Skills by task

`.agents/skills/<name>/SKILL.md` (`.claude/skills` links there). Read the one that fits before working; its
`references/` only when it sends you there.

| Task | Skills |
|---|---|
| Any code change | `architecture`, `test-discipline`, `feature-validation`, `release-ritual` |
| A fact about a game | `game-knowledge`, `memory-map`, `vfs-and-knowledge`, `wiki-entries` |
| Another game, a ROM variant | `supported-games`, `games-and-roms` |
| Webviews and tabs | `ui-kit`, `webview-dom-safety`, `input-and-gestures`, `room-lists`; per tab: `rooms-tab`, `memory-radar`, `party-tab` |
| Maps | `map-format`, `map-construction`, `map-entities`, `map-editor-rules` |
| How Evermore plays | `secret-of-evermore-engine`, `simulation`, `alchemy-spell-mechanics`, `animation-script` |
| Modding, doors, sprites | `open-evermore-modding`, `open-evermore` (its code), `door-randomizer`, `character-skins`, `missing-sprites` |
| ROM patches | `snes-asm-asar-patching`, `asar-export`, `patch-collisions`, `sample-playbacks` |
| Reverse engineering, C | `snes-re`, `code-vfs`, `c-style`, `ghidra-analysis`, `cdl-recorder` |
| Emulators, recomp | `emulator-subsystem`, `emulator-script-debugging`, `reference-emulators`, `replay-testing`, `recomp` |
| The `.evs` language | `grammar-rules`, `debugger-protocol` |

Personas for delegated work: `.agents/agents/` (`.claude/agents`).
