---
name: vfs-and-knowledge
description: "Use when exposing decoded data to more than one consumer, or linking addresses, names and tabs to each other: the VFS (soe://, som://, terra://) comes first."
---

# The VFS is the data plane

`soe://` (Evermore), `som://` (Mana) and `terra://` (Terranigma) serve ROM and RAM data as files to the editor,
the tabs, tests and AI alike (MCP `soe_read` / `soe_list`). Start at `soe://rom/index.md` or
`soe://tags/index.md`. Laws: guide §3.4.

## Adding data

1. Look for it first: `soe://tags/search/<word>.md`, the folder's `index.md`, the knowledge entries.
2. A decoder is a library function; the VFS handler in `src/games/<game>/resources/` turns its result into a file.
   Expose it there before the first tab uses it. A tab that lacks something adds it to the VFS (as the Code tab
   did with `routine.json`), so agents get it too.
3. Offer what the reader needs: `.md` to read, `.json` for code, `.png`/`.gif` to look at; every folder has an
   `index.md`. Rules for paths, links and caching: `src/games/evermore/resources/AGENTS.md`.

## Linking

- One source per name: knowledge entries, `localizations/`. A view that needs a name reads it; it never keeps a
  second table.
- Wherever an address shows (listing, hover, table), show its name, a plain sentence on what it is for, and a link
  to the `soe://` file or the tab that explains it (enemy → animation → command).
- Everscript features (hover, diagnostics, debugger) read the same data.

## Ideas

A useful combination of two data sets (collision + spawns + loot) becomes a short proposal in `docs/todo/`
(index: `docs/todo/README.md`), with the `soe://` files it would read.
