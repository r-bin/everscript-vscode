// Ownership: the Dark Forest tab's pane scaffold. Pure; the maze arrives from the host
// (`forestIndex`, `forestMaze`) and is drawn by webview/dark-forest-tab.dom.ts.

export function buildDarkForestTabHtml(): string {
    return '<div class="tab-pane scr-pane dfo-pane" data-tab="forest" style="display:none">' +
        '<div class="scr-top">' +
        '<span class="scr-title">Dark Forest</span>' +
        '<div class="scr-seg" role="group" title="The maze: the game\'s own, or a generated one">' +
        '<button class="scr-seg-btn scr-on" data-dfo-pick="vanilla">Vanilla</button>' +
        '<button class="scr-seg-btn" data-dfo-pick="easy" title="A smaller forest, routes about half as long as the original">Easy</button>' +
        '<button class="scr-seg-btn" data-dfo-pick="medium" title="About the original\'s size and route length">Medium</button>' +
        '<button class="scr-seg-btn" data-dfo-pick="hard" title="Larger (the second part most), the longest routes found">Hard</button>' +
        '<button class="scr-seg-btn" data-dfo-pick="insane" title="As large as the rows allow, the second part doubled, the longest routes found">Insane</button>' +
        '</div>' +
        '<div class="scr-seg" role="group" title="Where the maze comes from">' +
        '<button class="scr-seg-btn scr-on" data-dfo-mode="rom" title="Play writes this maze into the ROM: the same forest on every visit">In the ROM</button>' +
        '<button class="scr-seg-btn" data-dfo-mode="game" title="The game makes a new forest on every visit (Everscript in the enter script); shown: one it could make">In the game</button>' +
        '<button class="scr-seg-btn" data-dfo-mode="shifting" title="Made in the game, and it shifts on every step you take; the cell you stand in stays as it is">Shifting</button>' +
        '</div>' +
        '<label class="scr-check" title="Same seed, same maze">Seed <input class="scr-search dfo-seed" id="dfo-seed" type="number" min="0" step="1"></label>' +
        '<button class="scr-btn" id="dfo-generate" title="Generate a new maze at this difficulty">Generate</button>' +
        '<div class="scr-seg" role="group">' +
        '<button class="scr-seg-btn scr-on" data-dfo-view="tiles" title="Each cell drawn as its template">Tiles</button>' +
        '<button class="scr-seg-btn" data-dfo-view="ascii" title="Box-drawing characters">ASCII</button>' +
        '</div>' +
        '<label class="scr-check"><input type="checkbox" id="dfo-route" checked> Route</label>' +
        '<label class="scr-check" title="Paths that join again (more than one way through). Off: one way between any two cells. Regenerates."><input type="checkbox" id="dfo-loops"> Loops</label>' +
        '<label class="scr-check" id="dfo-twisty-label" style="display:none" title="In the game: grow a twisty forest (a long way with many turns and junctions). It grows in the background for ~5 s (Medium) to ~19 s (Hard, Insane) after the first cell shows; walking on before that waits on a black screen. Off: one fast pass toward a corner, done in under a second. Regenerates."><input type="checkbox" id="dfo-twisty"> Twisty</label>' +
        '<label class="scr-check" title="The owl perches in the canopy of every cell on the way, as in the original. Off: no owl."><input type="checkbox" id="dfo-owls" checked> Owls</label>' +
        '<span class="scr-tools">' +
        '<label class="scr-check" title="Off: no enemies appear in the forest. A Boy fresh from the intro does not survive them."><input type="checkbox" id="dfo-enemies"> Enemies</label>' +
        '<button class="scr-btn dfo-play" id="dfo-play" title="Patch this maze into an extended ROM and start it in the save-point room before the forest">▶ Play</button>' +
        '</span>' +
        '</div>' +
        '<div class="scr-body dfo-body">' +
        '<div class="scr-mid dfo-mid" id="dfo-mid"><div class="scr-empty">Open the tab to read the forest from the ROM…</div></div>' +
        '<div class="scr-side dfo-side" id="dfo-side"></div>' +
        '</div>' +
        '</div>';
}
