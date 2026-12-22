# Undo over a positionally addressed dictionary

Part of the `webview-dom-safety` skill.

When a stroke appends dictionary entries (stamps) that cells reference **by index**, undo must
drop the ones it created — or "used N of M slots" lies — but only from the **tail**
(`editPruneAdded`: pop while the last entry is unused and not the brush). Removing from the
middle repoints every later entry to the wrong picture: index `i` names a position, not an
identity. Any "remove unused entries" feature over such a format needs the same tail-only rule
or a re-indexing pass over every reference.
