/** @type {import('dependency-cruiser').IConfiguration} */
/**
 * Dependency-Cruiser Configuration — Everscript VS Code Extension
 *
 * All rules start as 'warn' (informational, not blocking) unless marked error.
 * Rules graduate to 'error' as domain boundaries become stable.
 *
 * Run: npx depcruise --config .depcruise.js src/
 * HTML report: npx depcruise --config .depcruise.js --output-type html src/ > deps.html
 */
module.exports = {
  forbidden: [

    // ── CURRENTLY ENFORCED (error) ─────────────────────────────────────────

    {
      name: 'no-circular',
      comment: 'Circular dependencies cause unpredictable initialization order in CJS.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },

    // ── GAME-NEUTRAL LAYERS (docs/architecture/multi-game.md §2) ───────────
    {
      name: 'platform-knows-no-game',
      comment: 'platform/ is SNES facts and machinery only: it imports neither core/ nor any game.',
      severity: 'error',
      from: { path: '^src/platform/' },
      to: { path: '^(src/(core|games)/|dist/(core|games)/)' },
    },
    {
      name: 'platform-stands-alone',
      comment: 'platform/ imports only itself (and node built-ins): SNES facts, the CDL engine, the ROM library.',
      severity: 'error',
      from: { path: '^src/platform/' },
      to: { path: '^src/(?!platform/)' },
    },
    {
      name: 'core-knows-no-game',
      comment: 'core/ is game-neutral: it imports platform/ only. Games register through registerGame().',
      severity: 'error',
      from: { path: '^src/core/' },
      to: { path: '^(src/games/|dist/games/)' },
    },
    {
      name: 'emulator-knows-no-game',
      comment: 'The emulator panel is game-neutral on the host side: a game hands in its half through configureEmulator({ game, cdlTools }).',
      severity: 'error',
      from: { path: '^src/core/emulator/' },
      to: { path: '^(src|dist)/games/' },
    },
    {
      name: 'webview-is-game-neutral',
      comment: 'core/webview/ is game-neutral: it imports only itself and platform/ helpers.',
      severity: 'error',
      from: { path: '^src/core/webview/' },
      to: { path: '^(src|dist)/(?!core/webview/|platform/)' },
    },
    {
      name: 'no-webview-to-vscode',
      comment: 'core/webview/ stays host/browser pure without direct vscode API imports.',
      severity: 'error',
      from: { path: '^src/core/webview/' },
      to: { path: '^vscode$' },
    },
    {
      name: 'games-stay-apart',
      comment: 'A game never imports another game (the only bridge is games/<game>/imports/<other>/).',
      severity: 'error',
      from: { path: '^src/games/([^/]+)/', pathNot: '^src/games/[^/]+/imports/' },
      to: { path: '^src/games/', pathNot: ['^src/games/$1/', '^src/games/index\\.ts$'] },
    },

    // ── DOMAIN ISOLATION RULES (warn) ──────────────────────────────────────

    {
      name: 'no-language-to-debugger',
      comment: 'Language features must not depend on the debugger.',
      severity: 'warn',
      from: { path: '^src/games/evermore/language/' },
      to: { path: '^src/games/evermore/debugger/' },
    },

    {
      name: 'no-rom-to-emulator',
      comment: 'The ROM tab takes CDL data as plain arrays injected by extension.js, never the emulator itself.',
      severity: 'warn',
      from: { path: '^src/games/evermore/rom/' },
      to: { path: '^src/core/emulator/' },
    },

    {
      name: 'no-music-to-emulator',
      comment: 'The Music tab gets the emulator sound-chip stream injected by extension.js, never the emulator itself.',
      severity: 'warn',
      from: { path: '^src/games/evermore/music/' },
      to: { path: '^src/core/emulator/' },
    },

    {
      name: 'scripts-tab-no-features',
      comment: 'The Scripts tab gets the animation renderer (sprites) and the silent music player (music) injected by extension.js; it imports libraries only.',
      severity: 'error',
      from: { path: '^src/games/evermore/scripts-tab/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|world-tab)/' },
    },

    {
      name: 'data-tab-no-features',
      comment: 'The Data tab gets the character list (sprites) injected by extension.js; it imports libraries only.',
      severity: 'error',
      from: { path: '^src/games/evermore/data-tab/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|world-tab)/' },
    },

    {
      name: 'routes-no-features',
      comment: 'The Routes tab reads the room scripts through script-model; it imports libraries only.',
      severity: 'error',
      from: { path: '^src/games/evermore/routes/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|data-tab|world-tab)/' },
    },

    {
      name: 'world-tab-no-features',
      comment: 'The World tab builds the door/world graph through script-model; it imports libraries only.',
      severity: 'error',
      from: { path: '^src/games/evermore/world-tab/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|data-tab|routes)/' },
    },

    {
      name: 'dark-forest-no-features',
      comment: 'The Dark Forest tab reads room 0x22 through script-vm and draws it through maps; it imports libraries only.',
      severity: 'error',
      from: { path: '^src/games/evermore/dark-forest/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|data-tab|routes|world-tab|code-tab)/' },
    },

    {
      name: 'party-tab-no-features',
      comment: 'The Party tab draws through maps; characters and Dog pictures are injected by radar-open.ts.',
      severity: 'error',
      from: { path: '^src/games/evermore/party-tab/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|data-tab|routes|world-tab|dark-forest|code-tab)/' },
    },

    {
      name: 'fluids-no-features',
      comment: 'The Fluids plugin uses maps and shared UI icons only; emulator updates are injected by radar-open.ts and extension.ts.',
      severity: 'error',
      from: { path: '^src/games/evermore/fluids/' },
      to: { path: '^src/core/(emulator|mcp)/|^src/games/evermore/(rooms|memory|docs-tab|sprites|music|rom|scaling|debugger|resources|scripts-tab|data-tab|routes|world-tab|dark-forest|party-tab|code-tab)/' },
    },

    {
      name: 'code-tab-no-imports',
      comment: 'The Code tab reads soe://rom/code/ only, through the read and open extension.js injects; it imports only itself and core/webview/.',
      severity: 'error',
      from: { path: '^src/games/evermore/code-tab/' },
      to: { path: '^src/', pathNot: ['^src/games/evermore/code-tab/', '^src/core/webview/'] },
    },

    {
      name: 'no-resources-to-emulator',
      comment: 'The soe:// file system gets the emulator ROM and memory reads injected by extension.js.',
      severity: 'warn',
      from: { path: '^src/games/evermore/resources/' },
      to: { path: '^src/core/emulator/' },
    },

    // ── Secret of Mana stays apart from Evermore (src/games/mana/*/AGENTS.md) ─────────

    {
      name: 'mana-decoder-is-alone',
      comment: 'games/mana/decoder is a pure Secret of Mana library: no Evermore code; SNES facts from platform/snes only.',
      severity: 'error',
      from: { path: '^src/games/mana/decoder/' },
      to: { path: '^(src|dist)/(?!games/mana/decoder/|platform/snes/)' },
    },

    {
      name: 'mana-resources-only-mana',
      comment: 'The som:// file system uses the Mana decoder and nothing Evermore (platform/ is SNES facts, open to every game).',
      severity: 'error',
      from: { path: '^src/games/mana/resources/' },
      to: { path: '^src/(?!games/mana/(resources|decoder)/|platform/)' },
    },

    {
      name: 'terra-decoder-is-alone',
      comment: 'games/terra/decoder is a pure Terranigma library: no other game, no VS Code; SNES facts and ROM headers from platform/ only.',
      severity: 'error',
      from: { path: '^src/games/terra/decoder/' },
      to: { path: '^(src|dist)/(?!games/terra/(decoder/|descriptor)|platform/)' },
    },

    {
      name: 'terra-resources-reads-decoder',
      comment: 'terra:// is the decoder served as files: games/terra/resources uses the decoder, platform/ and the game-neutral provider in core/resources/.',
      severity: 'error',
      from: { path: '^src/games/terra/resources/' },
      to: { path: '^src/(?!games/terra/(resources|decoder)/|platform/|core/resources/)' },
    },

    {
      name: 'terra-maps-reads-terra-only',
      comment: 'The Terranigma Maps panel reads Terranigma data through terra:// only (platform/ helpers and core/webview/ page helpers allowed).',
      severity: 'error',
      from: { path: '^src/games/terra/maps/' },
      to: { path: '^src/(?!games/terra/maps/|platform/|core/webview/)' },
    },

    {
      name: 'mana-maps-reads-som-only',
      comment: 'The Mana Maps panel reads Mana data through som:// only (platform/ helpers and core/webview/ page helpers allowed).',
      severity: 'error',
      from: { path: '^src/games/mana/maps/' },
      to: { path: '^src/(?!games/mana/maps/|platform/|core/webview/)' },
    },

    {
      name: 'no-evermore-to-mana',
      comment: 'Evermore domains never use Mana code; only Evermore\'s extension.js wires the bridge, and the root lists the games.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/games/mana/|^src/games/evermore/imports/(mana/|index\\.ts$)|^src/games/index\\.ts$|^src/extension\\.ts$|^src/games/evermore/extension\\.ts$' },
      to: { path: '^src/games/(mana/|evermore/imports/mana/)' },
    },

    {
      name: 'no-evermore-to-terra',
      comment: 'Evermore domains never use Terranigma code; only the imports facade (wired by extension.ts) reaches the Terranigma bridge.',
      severity: 'error',
      from: { path: '^src/games/evermore/', pathNot: '^src/games/evermore/imports/(terra/|index\\.ts$)' },
      to: { path: '^src/games/(terra/|evermore/imports/terra/)' },
    },

    {
      name: 'mana-import-bridges-libraries',
      comment: 'The one converter between the games (games/evermore/imports/mana): the Mana decoder, the Evermore maps library and shared helpers, nothing else.',
      severity: 'error',
      from: { path: '^src/games/evermore/imports/mana/' },
      to: { path: '^src/(?!games/evermore/imports/(mana|common)/|games/mana/decoder/|games/evermore/maps/|games/evermore/rom-readers\.ts$|shared/)' },
    },

    {
      name: 'terra-import-bridges-libraries',
      comment: 'The Terranigma converter (games/evermore/imports/terra): the Terranigma decoder, the Evermore maps library and the bridges\' shared Evermore side, nothing else.',
      severity: 'error',
      from: { path: '^src/games/evermore/imports/terra/' },
      to: { path: '^src/(?!games/evermore/imports/(terra|common)/|games/terra/decoder/|games/evermore/maps/|games/evermore/rom-readers\.ts$|shared/)' },
    },

    {
      name: 'import-common-is-evermore-only',
      comment: 'games/evermore/imports/common is the converted rooms\' Evermore side (image ids, virtual ROM, graphics, boxes): no other game\'s code.',
      severity: 'error',
      from: { path: '^src/games/evermore/imports/common/' },
      to: { path: '^src/(?!games/evermore/imports/common/|games/evermore/maps/)' },
    },

    {
      name: 'map-editor-core-is-game-neutral',
      comment: 'The shared map-editor core (history, sessions, grid strokes, tool strip) knows no game: it imports nothing from src/ outside itself.',
      severity: 'error',
      from: { path: '^src/core/map-editor/core/' },
      to: { path: '^src/(?!core/map-editor/core/)' },
    },

    {
      name: 'map-editor-shell-is-game-neutral',
      comment: 'The shared editor shell (frame, rail, layout, zoom/pan, pill, status bar, dock) knows no game: it imports only itself and core/webview/.',
      severity: 'error',
      from: { path: '^src/core/map-editor/shell/' },
      to: { path: '^src/(?!core/(map-editor/shell|webview)/)' },
    },

    {
      name: 'simulation-is-a-library',
      comment: 'src/games/evermore/simulation is pure: it may use the script decoder (script-vm), the script model, the SNES helpers and the hex formatter, nothing else in src/.',
      severity: 'error',
      from: { path: '^src/games/evermore/simulation/(?!combat/)' },
      to: { path: '^src/(?!games/evermore/(simulation|script-vm|script-model)/|platform/snes/|platform/hex)' },
    },

    {
      name: 'simulation-combat-is-a-library',
      comment: 'src/games/evermore/simulation/combat is pure too; it reads character records and animation timings through maps/ (animation VM, character record), nothing else in src/.',
      severity: 'error',
      from: { path: '^src/games/evermore/simulation/combat/' },
      to: { path: '^src/(?!games/evermore/(simulation|maps)/|platform/snes/)' },
    },

    {
      name: 'door-randomizer-is-a-library',
      comment: 'src/games/evermore/door-randomizer is pure: it builds on script-vm, script-model, the variant tables, the derived-ROM marker and the SNES helpers; the World tab and tools/door-randomizer use it.',
      severity: 'error',
      from: { path: '^src/games/evermore/door-randomizer/' },
      to: { path: '^src/(?!games/evermore/(door-randomizer/|script-vm/|script-model/|variant-resolver|derived)|platform/snes/)' },
    },

    {
      name: 'script-vm-from-the-game',
      comment: 'src/games/evermore/script-vm is written from the game: it uses SNES helpers, the hex formatter and the variant tables, never the legacy decoder (docs/cleanup.md D3).',
      severity: 'error',
      from: { path: '^src/games/evermore/script-vm/' },
      to: { path: '^(src|dist)/(?!games/evermore/(script-vm/|variant-resolver)|platform/snes/|platform/hex)' },
    },

    {
      name: 'script-model-on-script-vm',
      comment: 'src/games/evermore/script-model builds on script-vm and names from the localizations and the compiler\'s data file (its enums); never the legacy decoder (docs/cleanup.md D3).',
      severity: 'error',
      from: { path: '^src/games/evermore/script-model/' },
      to: { path: '^(src|dist)/(?!games/evermore/(script-model/|script-vm/|localizations/|language/data/index\\.json)|platform/snes/|platform/hex)' },
    },

    {
      name: 'no-mcp-to-domains',
      comment: 'The MCP server reads soe:// through vscode.workspace.fs only.',
      severity: 'warn',
      from: { path: '^src/core/mcp/' },
      to: { path: '^src/(?!core/mcp/)' },
    },

    {
      name: 'no-language-to-emulator',
      comment: 'Language features must not depend on the emulator.',
      severity: 'warn',
      from: { path: '^src/games/evermore/language/' },
      to: { path: '^src/core/emulator/' },
    },

    {
      name: 'no-language-to-memory-ui',
      comment: 'Language providers may use shared/radar-utils but not memory rendering.',
      severity: 'warn',
      from: { path: '^src/games/evermore/language/' },
      to: { path: '^src/games/evermore/memory/(render-|webview/)' },
    },

    {
      name: 'no-debugger-to-memory',
      comment: 'The debugger must not trigger radar rendering. IPC routes through extension.js.',
      severity: 'warn',
      from: { path: '^src/games/evermore/debugger/' },
      to: { path: '^src/games/evermore/memory/' },
    },

    {
      name: 'no-memory-to-debugger-dap',
      comment: 'Memory radar has no reason to call the debugger.',
      severity: 'warn',
      from: { path: '^src/games/evermore/memory/' },
      to: { path: '^src/games/evermore/debugger/' },
    },

    {
      name: 'no-sibling-tabs',
      comment: 'Rooms and scaling are sibling tab domains — no direct coupling.',
      severity: 'warn',
      from: { path: '^src/games/evermore/rooms/' },
      to: { path: '^src/games/evermore/scaling/' },
    },

    {
      name: 'no-scaling-to-rooms',
      comment: 'Scaling tab must not depend on rooms tab.',
      severity: 'warn',
      from: { path: '^src/games/evermore/scaling/' },
      to: { path: '^src/games/evermore/rooms/' },
    },

    {
      name: 'no-platform-to-vscode',
      comment: 'platform/ must be importable in any Node.js environment (tests, tools, the MCP server).',
      severity: 'error',
      from: { path: '^src/platform/' },
      to: { path: '^vscode$' },
    },

    {
      name: 'no-maps-to-vscode',
      comment: 'ROM analysis models are pure and must not depend on VS Code.',
      severity: 'warn',
      from: { path: '^src/games/evermore/maps/' },
      to: { path: '^vscode$' },
    },

    {
      name: 'no-maps-to-memory-ui',
      comment: 'ROM analysis models must not import memory tab rendering code.',
      severity: 'warn',
      from: { path: '^src/games/evermore/maps/' },
      to: { path: '^src/games/evermore/memory/(render-|webview/)' },
    },

    {
      name: 'web-no-vscode-or-node',
      comment: 'src/web/ is the browser Pages entry and must never import vscode or Node built-ins.',
      severity: 'error',
      from: { path: '^src/web/' },
      to: { path: '^(vscode|node:.*)$' },
    },

  ],


  // ── MODULE OPTIONS ──────────────────────────────────────────────────────────

  options: {
    doNotFollow: {
      path: [
        'node_modules',
        'src/core/emulator/core/',
        '\\.bak$',
      ],
    },
    exclude: {
      path: [
        '\\.test\\.js$',
        'tmp/',
      ],
    },
    moduleSystems: ['cjs', 'es6'],
    tsPreCompilationDeps: false,  // type-only imports are not runtime edges
    enhancedResolveOptions: { extensions: ['.js', '.ts', '.json'] },
    combinedDependencies: false,
    reporterOptions: {
      dot: {
        collapsePattern: 'node_modules/[^/]+',
      },
      archi: {
        collapsePattern: '^(node_modules|src/core/emulator/webview|src/games/evermore/memory/webview|src/games/evermore/rooms/webview|src/games/evermore/scaling/webview)/[^/]+',
      },
    },
  },
};
