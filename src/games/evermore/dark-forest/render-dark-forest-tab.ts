// Ownership: the Dark Forest tab's pane scaffold. Pure; the maze arrives from the host
// (`forestIndex`, `forestMaze`) and is drawn by webview/dark-forest-tab.dom.ts. The bar: an algorithm, a
// difficulty, then settings (Twisty for Grown and Drifting only; loops, owls, enemies for all), seed, view, Play.

export function buildDarkForestTabHtml(): string {
    return '<div class="tab-pane scr-pane dfo-pane" data-tab="forest" style="display:none">' +
        '<div class="scr-top">' +
        '<span class="scr-title">Dark Forest</span>' +
        '<div class="scr-seg" role="group" title="Algorithm: how the forest is made">' +
        '<button class="scr-seg-btn scr-on" data-dfo-algo="vanilla" title="The original maze, as the ROM has it">Vanilla</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="carved" title="Carved: many candidates searched here, the best written into the ROM. The same forest on every visit">Carved</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="grown" title="Grown: the game grows a new forest on every visit (Everscript). Fast: one pass toward a corner, the way an L; Twisty: a zigzag, the way a diagonal">Grown</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="drifting" title="Drifting: grown, and it shifts on every step you take (Origin Shift); the cell you walk into stays as it is">Drifting</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="wandering" title="Wandering: the forest cut into blocks, a long way that wanders through them (side blocks are dead ends), grown on every visit; it shifts as you walk, inside the blocks only, so the way keeps its shape">Wandering</button>' +
        '</div>' +
        '<div class="scr-seg" role="group" id="dfo-levels" title="Difficulty: the forest\'s size and how long the way is">' +
        '<button class="scr-seg-btn" data-dfo-level="easy" title="A smaller forest, a short way">Easy</button>' +
        '<button class="scr-seg-btn scr-on" data-dfo-level="medium" title="About the original\'s size">Medium</button>' +
        '<button class="scr-seg-btn" data-dfo-level="hard" title="Larger (the second part most), a longer way">Hard</button>' +
        '<button class="scr-seg-btn" data-dfo-level="insane" title="As large as the rows allow, the longest way">Insane</button>' +
        '</div>' +
        '<label class="scr-check" id="dfo-twisty-label" style="display:none" title="Grown and Drifting: grow a twisty forest (a long way with many turns and junctions). It grows in the background, the cells near you first; a room change into a cell not grown yet settles it on the spot (a short black screen at most, mostly none). Off: one fast pass toward a corner. Regenerates."><input type="checkbox" id="dfo-twisty"> Twisty</label>' +
        '<label class="scr-check" title="Paths that join again (more than one way through). Off: one way between any two cells. Regenerates."><input type="checkbox" id="dfo-loops"> Loops</label>' +
        '<label class="scr-check" title="The owl perches in the canopy of every cell on the way, as in the original. Off: no owl."><input type="checkbox" id="dfo-owls" checked> Owls</label>' +
        '<label class="scr-check" title="Off: no enemies appear in the forest. A Boy fresh from the intro does not survive them."><input type="checkbox" id="dfo-enemies"> Enemies</label>' +
        '<label class="scr-check" title="Same seed, same maze">Seed <input class="scr-search dfo-seed" id="dfo-seed" type="number" min="0" step="1"></label>' +
        '<button class="scr-btn" id="dfo-generate" title="A new seed: another forest of this algorithm and difficulty">Generate</button>' +
        '<div class="scr-seg" role="group">' +
        '<button class="scr-seg-btn scr-on" data-dfo-view="tiles" title="Each cell drawn as its template">Tiles</button>' +
        '<button class="scr-seg-btn" data-dfo-view="ascii" title="Box-drawing characters">ASCII</button>' +
        '</div>' +
        '<label class="scr-check"><input type="checkbox" id="dfo-route" checked> Route</label>' +
        '<span class="scr-tools">' +
        '<button class="scr-btn dfo-play" id="dfo-play" title="Build an extended ROM with this algorithm, difficulty and settings and start it in the save-point room before the forest">▶ Play</button>' +
        '</span>' +
        '</div>' +
        '<div class="scr-body dfo-body">' +
        '<div class="scr-mid dfo-mid" id="dfo-mid"><div class="scr-empty">Open the tab to read the forest from the ROM…</div></div>' +
        '<div class="scr-side dfo-side" id="dfo-side"></div>' +
        '</div>' +
        '</div>';
}
