# How builders tell their pieces

Part of the `asar-export` skill.

A host wraps the build in `journaled(() => build())` and hands `pieces` and `features` to `evermoreAsar(...)` →
`exportBuiltRom({ asar })`. A builder:

- wraps what one checkbox or choice adds in `inFeature({ id, name, about, fixed? }, () => ...)`; `about` is one line as the
  player picked it. `fixed`: why its code cannot move (its tables hold addresses into itself).
- calls `notePiece` where it writes: `kind: 'hook'` (give `mx: 0` when the site runs with 16-bit A/X/Y), `kind: 'code'` with
  `source` from `assembleTold` / `assembleSource` (`settings`, `otherwise`), `kind: 'data'` with `label` and `width: 2`,
  or `lines` (fields, script commands) so no data piece is bare bytes; a one-word setting gives its `value` by name, a
  code setting `{ why, value }`.
- assembles against the shared header (`evermoreHeader().values`), not its own copy of a game constant.

A piece overwritten later drops out, except a hook another feature overwrote: it stays, so switching that one off works.
