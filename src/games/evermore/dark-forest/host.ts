// Ownership: the Dark Forest tab's host side — reads the vanilla maze from the user's ROM, renders
// the 14 templates, generates mazes and builds the Play ROM. No VS Code dependency: the ROM loader
// and the emulator opener are injected by radar-open.ts.
//
//   page -> forestInit                                 host -> forestIndex { templates, vanilla, keep, rom } | { error }
//   page -> forestGenerate { difficulty, seed, loops }               host -> forestMaze { maze } | { error }
//   page -> forestPlay { cells, exits, seed, enemies, owls, name }   host -> forestPlayed { report } | { error }
//
// State owned: `_cache` (the vanilla forest and the template pictures, for one ROM buffer).

import { DIFFICULTIES, ascii, generate, routes, stats } from './model/maze';
import type { Difficulty, Exit, Maze } from './model/maze';
import { buildForestRom, extraCells, owlCells, readForest } from './model/rom';
import type { ForestScripts } from './model/rom';
import { templatePictures } from './render';
import type { TemplatePicture } from './render';

type Rom = Uint8Array;
export interface ForestDeps {
    post(message: object): void;
    loadRom(): Buffer | Uint8Array | null;
    /** Stage `rom` and open it in the emulator panel; returns where it was staged. */
    play(rom: Uint8Array, name: string): string;
}

const COMMANDS = new Set(['forestInit', 'forestGenerate', 'forestPlay']);
export const handlesForestMessage = (command: unknown): boolean => COMMANDS.has(String(command));

let _cache: { rom: Rom | null; forest: ForestScripts | null; pictures: TemplatePicture[] | null } = { rom: null, forest: null, pictures: null };

function forestOf(rom: Rom): ForestScripts {
    if (_cache.rom !== rom) _cache = { rom, forest: null, pictures: null };
    if (!_cache.forest) _cache.forest = readForest(rom);
    return _cache.forest;
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A maze as the page draws it. */
function view(maze: Maze, base: ForestScripts, label: string, seed: number | null, owls: number[]) {
    const s = stats(maze);
    const r = routes(maze).map((x) => x.cells);
    const changed = [...maze.cells].filter(([c, t]) => base.cells.get(c) !== t).map(([c]) => c);
    const keep = extraCells(base);
    return {
        label, seed, cells: [...maze.cells], exits: maze.exits, stats: s, ascii: ascii(maze),
        routes: r, changed, owls,
        // A cell left out of a new footprint loses its extra like a changed one.
        extrasKept: keep.filter((c) => maze.cells.get(c) === base.cells.get(c)), extrasLost: keep.filter((c) => maze.cells.get(c) !== base.cells.get(c)),
    };
}

export function handleForestMessage(msg: { command: string; [k: string]: unknown }, deps: ForestDeps): void {
    const raw = deps.loadRom();
    const rom = raw ? (raw instanceof Uint8Array ? raw : new Uint8Array(raw)) : null;
    const reply = (command: string, body: object) => deps.post({ command, ...body });
    if (!rom) { reply(msg.command === 'forestInit' ? 'forestIndex' : msg.command === 'forestPlay' ? 'forestPlayed' : 'forestMaze', { error: 'No Secret of Evermore ROM is set up (Switch ROM).' }); return; }
    try {
        const forest = forestOf(rom);
        const vanilla: Maze = { cells: forest.cells, exits: forest.exits };
        if (msg.command === 'forestInit') {
            if (!_cache.pictures) _cache.pictures = templatePictures(rom);
            reply('forestIndex', { templates: _cache.pictures, vanilla: view(vanilla, forest, 'Vanilla', null, owlCells(forest)), keep: extraCells(forest), rom: true });
        } else if (msg.command === 'forestGenerate') {
            const difficulty = ((DIFFICULTIES as readonly string[]).includes(String(msg.difficulty)) ? msg.difficulty : 'medium') as Difficulty;
            const seed = Number(msg.seed) >>> 0;
            const maze = generate(vanilla, difficulty, seed, extraCells(forest), { loops: msg.loops === true });
            // Owls: every route cell (what Play writes with owls on).
            const owls = [...new Set(routes(maze).flatMap((x) => x.cells))].sort((a, b) => a - b);
            reply('forestMaze', { maze: view(maze, forest, difficulty[0].toUpperCase() + difficulty.slice(1), seed, owls), difficulty, loops: msg.loops === true });
        } else if (msg.command === 'forestPlay') {
            const cells = new Map((msg.cells as [number, number][]) ?? []);
            const exits = Array.isArray(msg.exits) ? (msg.exits as Exit[]) : forest.exits;
            const { rom: built, report } = buildForestRom(rom, { cells, exits }, { seed: Number(msg.seed) || 0, enemies: msg.enemies !== false, owls: msg.owls !== false });
            const where = deps.play(built, String(msg.name || 'dark-forest').replace(/[^\w.-]+/g, '_'));
            reply('forestPlayed', { report, staged: where });
        }
    } catch (e) {
        reply(msg.command === 'forestInit' ? 'forestIndex' : msg.command === 'forestPlay' ? 'forestPlayed' : 'forestMaze', { error: errorText(e) });
    }
}
