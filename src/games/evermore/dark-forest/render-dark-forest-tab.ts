// Ownership: the Dark Forest tab's pane scaffold. Pure; the maze arrives from the host
// (`forestIndex`, `forestMaze`) and is drawn by webview/dark-forest-tab.dom.ts. The bar: an algorithm, a
// difficulty, then settings (Origin Shift for the algorithms the game runs; loops, owls, enemies for all), seed,
// view, the Export button (Play in emulator, Export IPS patch, Export ROM: core/webview/ui/export-button.ts). The algorithms carry the names they have in the literature (Wandering is our own).

import { exportButtonHtml } from '../../../core/webview/ui/export-button';

export function buildDarkForestTabHtml(): string {
    return '<div class="tab-pane scr-pane dfo-pane" data-tab="forest" style="display:none">' +
        '<div class="scr-top">' +
        '<span class="scr-title">Dark Forest</span>' +
        '<div class="scr-seg" role="group" title="Algorithm: how the forest is made">' +
        '<button class="scr-seg-btn scr-on" data-dfo-algo="vanilla" title="The original maze, as the ROM has it">Vanilla</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="baked" title="Growing Tree, searched here: many candidates carved from the entrance, the best written into the ROM. The same forest on every visit">Growing Tree (ROM)</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="binary" title="Binary Tree, made by the game on every visit (Everscript): one fast pass, every cell joined south or toward one corner. The way is an L">Binary Tree</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="growing" title="Growing Tree, made by the game on every visit (Everscript): the way first, a depth-first walk that turns often (more the harder), then side passages and the rest grown from it. Grows in the background, the cells near you first (a room change into a cell not grown yet waits a moment)">Growing Tree</button>' +
        '<button class="scr-seg-btn" data-dfo-algo="wandering" title="Wandering (our own), made by the game on every visit: the forest cut into blocks of 2-3 cells, a long way that wanders through them (side blocks are dead ends), each block a random tree (hunt and kill). With Origin Shift it shifts inside the blocks only, so the way keeps its shape">Wandering</button>' +
        '</div>' +
        '<div class="scr-seg" role="group" id="dfo-levels" title="Difficulty: the forest\'s size and how long the way is">' +
        '<button class="scr-seg-btn" data-dfo-level="easy" title="A smaller forest, a short way">Easy</button>' +
        '<button class="scr-seg-btn scr-on" data-dfo-level="medium" title="About the original\'s size">Medium</button>' +
        '<button class="scr-seg-btn" data-dfo-level="hard" title="Larger (the second part most), a longer way">Hard</button>' +
        '<button class="scr-seg-btn" data-dfo-level="insane" title="As large as the rows allow, the longest way">Insane</button>' +
        '</div>' +
        '<label class="scr-check" id="dfo-shift-label" style="display:none" title="Origin Shift (CaptainLuma, 2023): the forest shifts on every step you take: the origin moves to a neighbour, a passage closes and another opens; the cell you walk into stays as it is, and there is always a way out. For the algorithms the game runs."><input type="checkbox" id="dfo-shift"> Origin Shift</label>' +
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
        exportButtonHtml('dfo-play', { tip: 'Build an extended ROM with this algorithm, difficulty and settings; it starts in the save-point room before the forest' }) +
        '</span>' +
        '</div>' +
        '<div class="scr-body dfo-body">' +
        '<div class="scr-mid dfo-mid" id="dfo-mid"><div class="scr-empty">Open the tab to read the forest from the ROM…</div></div>' +
        '<div class="scr-side dfo-side" id="dfo-side"></div>' +
        '</div>' +
        '</div>';
}
