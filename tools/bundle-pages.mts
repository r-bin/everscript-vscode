// Bundles the code webview pages share with the host into one script per page, from the real
// TypeScript (docs/cleanup.md 5.1 / 5.3): each entry becomes dist/webview/<name>.js, an IIFE that sets
// one global. Run by `npm run build:ts`, so the tests and the package always have them.
//   node tools/bundle-pages.mts
import { build } from 'esbuild';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

/** name → [entry, global, globals]: with `globals` the module's exports are also set on the page's global object, for the page scripts that call them by name. */
const PAGES: Record<string, [string, string, boolean?]> = {
    'emulator-gamepad': ['src/core/emulator/gamepad.ts', 'EmuPad'],
    'evermore-rom': ['src/games/evermore/emulator/page-rom.ts', 'EvsRom'],
    'shell-frame': ['src/core/map-editor/shell/frame.ts', 'ShellFrame', true],
    'export-button': ['src/core/webview/ui/export-button.dom.ts', 'UiExportButton', true],
    'palette-picker': ['src/core/webview/ui/palette-picker.dom.ts', 'UiPalettePicker', true],
    'character-picker': ['src/core/webview/ui/character-picker.dom.ts', 'UiCharacterPicker', true],
    'play-menu': ['src/games/evermore/play-start/menu.ts', 'EvsPlayMenu', true],
    'tab-strip': ['src/core/webview/ui/tab-strip.dom.ts', 'UiTabStrip', true],
    'music-view': ['src/games/evermore/music/webview/music-view.ts', 'MusicView', true],
    'music-engine': ['src/games/evermore/music/webview/music-engine.ts', 'MusicEngine', true],
    'terra-maps': ['src/games/terra/maps/webview/page.dom.ts', 'TerraMaps'],
    'scripts-maps': ['src/games/evermore/scripts-tab/webview/scripts-maps.dom.ts', 'ScriptsMaps'],
    'scripts-listing': ['src/games/evermore/scripts-tab/webview/scripts-listing.dom.ts', 'ScriptsListing'],
    'script-highlight': ['src/games/evermore/script-vm/highlight.ts', 'ScriptHighlight', true],
    'data-tab': ['src/games/evermore/data-tab/webview/data-tab.dom.ts', 'DataTab'],
    'routes-tab': ['src/games/evermore/routes/webview/routes-tab.dom.ts', 'RoutesTab'],
    'world-tab': ['src/games/evermore/world-tab/webview/world-tab.dom.ts', 'WorldTab'],
    'dark-forest-tab': ['src/games/evermore/dark-forest/webview/dark-forest-tab.dom.ts', 'DarkForestTab'],
    'party-tab': ['src/games/evermore/party-tab/webview/party-tab.dom.ts', 'PartyTab'],
    'code-tab': ['src/games/evermore/code-tab/webview/code-tab.dom.ts', 'CodeTab'],
    'fluids-tab': ['src/games/evermore/fluids/webview/fluids-tab.dom.ts', 'FluidsTab'],
    'evermore-fluids': ['src/games/evermore/fluids/webview/emulator-fluids.dom.ts', 'EvermoreFluids'],
    'wram-view': ['src/games/evermore/memory/webview/wram-view.dom.ts', 'WramView'],
    'patcher': ['src/core/patcher/webview/patcher.dom.ts', 'Patcher'],
};

for (const [name, [entry, globalName, globals]] of Object.entries(PAGES)) {
    await build({
        entryPoints: [join(ROOT, entry)],
        outfile: join(ROOT, 'dist', 'webview', name + '.js'),
        bundle: true,
        format: 'iife',
        globalName,
        platform: 'browser',
        target: 'es2020',
        charset: 'ascii',
        legalComments: 'none',
        footer: globals ? { js: `Object.assign(globalThis, ${globalName});` } : undefined,
        logLevel: 'warning',
    });
}
