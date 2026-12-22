# SVG in webviews: viewBox units and baked geometry

Part of the `webview-dom-safety` skill.

Everything inside an SVG that declares `viewBox="0 0 W H"` is positioned in **viewBox
units**, and the `width`/`height` HTML attributes on the `<svg>` element (or on an
`<image>` inside it) only control final on-screen scaling — they are two different
coordinate spaces. Setting an `<image>`'s `width` to its *pixel* width when the viewBox
unit is 8px-per-tile makes the image 8x too large on screen. Always compute element
sizes in the same unit the viewBox is declared in (`pixels / TILE_PX`, not raw pixels).

A second, independent trap: if a builder function **bakes** derived markup (grid line
paths, clip rects, anything computed from the currently-rendered content's extent) at
render time, swapping the underlying content for something a different size — a new
blank room, say — leaves the old baked markup on screen pointing at the old extent.
Regenerating that markup is not automatic just because the image changed; call the
regeneration function explicitly whenever the size changes:

```js
function regridMap(unitsW, unitsH) { /* rebuilds the grid <path> `d` attributes */ }
```

And check whether the builder enforces a **minimum** viewBox size "so small content
isn't blown up absurdly" — that same floor makes genuinely small content (a 2x2 room)
draw grid lines past its own edge, looking like a larger room with empty cells. If the
content is meant to be small, the viewBox has to be allowed to be exactly that small.
