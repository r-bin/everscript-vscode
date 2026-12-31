// Ownership: the everscript.openMemoryRadar command — the radar for the scope at the cursor: build or
// reuse the panel, render it, and route every message the page sends to the feature that owns it.
// State and helpers: radar-panel.js.

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { VANILLA_ROOMS, buildVanillaRoomDetails, buildRoomTree, setRoomImageUris, handlesCustomMapMessage, handleCustomMapMessage, roomVariantsFor } from './rooms';
import { handlesRomMessage, handleRomMessage } from './rom';
import { handlesMusicMessage, handleMusicMessage, buildMusicModel, trackSequence, trackTimeline } from './music';
import { handlesScriptsMessage, handleScriptsMessage } from './scripts-tab';
import { handlesDataMessage, handleDataMessage } from './data-tab';
import { handlesRoutesMessage, handleRoutesMessage } from './routes';
import { handlesWorldMessage, handleWorldMessage } from './world-tab';
import { handlesPartyMessage, handlePartyMessage } from './party-tab';
import { handlesForestMessage, handleForestMessage, findCompiler } from './dark-forest';
import { handlesCodeMessage, handleCodeMessage } from './code-tab';
import { handlesFluidsMessage, handleFluidsMessage, FLUIDS_CONFIG_KEY } from './fluids';
import { handlesEditorMessage, handleEditorMessage } from './rooms/editor-host';
import { handlesSpritesMessage, handleSpritesMessage } from './sprites/radar-host';
import * as romReaders from './rom-readers';
import * as gameViews from '../../core/game-views';
import { exportBuiltRom } from '../../core/roms/export';
import type { ExportTarget } from '../../core/webview/ui/export-button';
import { readRomCharacters, readRomHitLookup, detectScaleEnemies } from './rom-readers';
import { renderRadarHtml } from './memory/render-radar';
import { renderAnimation, dogFormIcon, dogPortrait, listPalettes } from './sprites';
import { radarDetectScope, radarAnalyzeScope } from './memory/scope-analysis';
import { radar, getMapExportChannel, getRadarMap, getRadarEnums, getSpritesBundle, getExtConfig, radarItemIcons, refreshRadar, ROOMS_UI_PREFS_KEY, radarImportedRooms, radarRoomRom } from './radar-panel';

/** One node of the room tree (an area or a map). */
type RoomNode = NonNullable<typeof radar.roomTree>[number];

/** The Memory Radar for the scope at the cursor (or doc/startLine from a CodeLens): builds or reuses the panel and answers its messages. */
async function openMemoryRadar(doc?: vscode.TextDocument, startLine?: number): Promise<void> {
    const context = radar.context!;
    /** Play for the Forest, World and Party tabs: stage `rom` in the extension's storage and open it in the emulator panel. */
    const playRom = (rom: Uint8Array, name: string, pads?: number): string => {
        let dir = context.globalStorageUri ? context.globalStorageUri.fsPath : require('os').tmpdir();
        try { fs.mkdirSync(dir, { recursive: true }); } catch { dir = require('os').tmpdir(); }
        const filePath = path.join(dir, name + '.sfc');
        fs.writeFileSync(filePath, rom);
        const dataUrl = 'data:application/octet-stream;base64,' + Buffer.from(rom).toString('base64');
        require('../../core/emulator/panel').openEmulatorPanel(context, { dataUrl, name: name + '.sfc', romBuffer: rom, filePath, kind: 'editor', pads });
        return filePath;
    };
    /** The Forest, World and Party tabs' Export button: play, or write an IPS or Asar patch / ROM into the extension's exports folder and open it. */
    const deliverRom = (rom: Uint8Array, name: string, target: ExportTarget, asar?: Parameters<typeof exportBuiltRom>[0]['asar'], pads?: number): string => {
        if (target === 'play') return playRom(rom, name, pads);
        const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
        const base = romReaders.loadRomBuffer(ws, '');
        if (!base) throw new Error('No Secret of Evermore ROM is set up (Switch ROM).');
        return exportBuiltRom({ rom, base, basePath: romReaders.resolveRomPath(ws, ''), name, target, storageDir: context.globalStorageUri?.fsPath, asar });
    };
    // Another game's ROM opens that game's view (multi-game.md §6: one command, any game).
    if (gameViews.openSelectedGameView(undefined, 'evermore')) return;
    const editor   = vscode.window.activeTextEditor;
    const document = (doc && typeof doc.lineCount === 'number') ? doc : editor?.document;
    if (!document) {
        vscode.window.showWarningMessage('No active Everscript file.');
        return;
    }
    const cursorLine   = typeof startLine === 'number' ? startLine : (editor?.selection.active.line ?? 0);
    radar.doc          = document;
    const scope        = radarDetectScope(document, cursorLine);
    radar.currentScope = scope;
    const { refs, pools, argRefs } = radarAnalyzeScope(document, scope.startLine, scope.endLine);
    const mapByAddr    = getRadarMap();
    const wsRoot       = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
    const wsRootUri    = wsRoot ? vscode.Uri.file(wsRoot) : null;

    // Load character data for Scaling tab (ROM read is cached; scale detection is per-document)
    if (!radar.scalingChars) {
        radar.scalingChars = readRomCharacters(wsRoot);
        radar.hitLookup    = readRomHitLookup(wsRoot, radar.scalingChars);
    }
    radar.scaleActive = detectScaleEnemies(wsRoot, document.uri.fsPath);

    // Reuse existing panel if open; otherwise create a new one
    if (!radar.panel) {
        radar.panel = vscode.window.createWebviewPanel(
            'everscriptRadar',
            'Radar: ' + scope.name,
            radar.column,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: wsRootUri ? [wsRootUri] : [],
            },
        );
        radar.panel.onDidDispose(() => {
            require('../../core/emulator/panel').apuStream.setOn(false);
            radar.panel = null;
            radar.pinned = false;
            radar.currentScope = null;
            radar.roomTree = null;
            radar.roomDocPath = null;
            radar.activeTab = 'radar';
            radar.byteScriptFocus = '';
        }, null, context.subscriptions);
    } else {
        radar.panel.title = 'Radar: ' + scope.name;
        radar.panel.reveal(radar.column, true);
    }

    // Build or reuse room tree (rebuild when document changes)
    if (radar.roomDocPath !== document.uri.fsPath) {
        radar.roomTree    = buildRoomTree(document, wsRoot, getExtConfig());
        radar.roomDocPath = document.uri.fsPath;
        setRoomImageUris(radar.roomTree, (p: string) => radar.panel!.webview.asWebviewUri(vscode.Uri.file(p)).toString());
    }

    const selectedMap = scope.kind === 'map' ? scope.name : null;
    const _extCfg2 = getExtConfig();
    const _wsRoot2b = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
    const _vrd2 = buildVanillaRoomDetails(_wsRoot2b, '');
    const _romBuf2 = romReaders.loadRomBuffer(_wsRoot2b, '');
    const _spBundle2 = getSpritesBundle(_romBuf2);
    radar.panel.webview.html = renderRadarHtml(scope, refs, pools, argRefs, mapByAddr, radar.roomTree ?? [], radar.activeTab, selectedMap, radar.scalingChars || [], radar.scaleActive, radarItemIcons(), radar.hitLookup, getRadarEnums(), _vrd2, radar.byteScriptFocus, _spBundle2, radarImportedRooms());

    // `everscript.newMap` asked for a blank room. The webview has just
    // been rebuilt, so this is the first moment it can be told.
    if (radar.pendingNewMap) {
        radar.pendingNewMap = false;
        radar.panel.webview.postMessage({ command: 'newMap' });
    }

    // Webview UI state that should outlive the panel — which tile
    // families are expanded, for one. The webview's own storage is
    // not it: its origin is new every time the panel is built.
    radar.panel.webview.postMessage({
        command: 'uiPrefs', prefs: context.globalState.get(ROOMS_UI_PREFS_KEY, {}),
    });

    // Handle messages from the webview. This block runs on every panel
    // refresh, and each registration used to stay alive — so after N
    // refreshes every request was answered N times (N blank rooms, N
    // save dialogs for Export ROM). One subscription per panel: the
    // previous one is disposed first. Kept on the panel it belongs to,
    // not in a module variable.
    if (radar.panel.__radarMessages) radar.panel.__radarMessages.dispose();
    radar.panel.__radarMessages = radar.panel.webview.onDidReceiveMessage(msg => {
        if (msg.command === 'goToLine') {
            const line = Math.max(0, Math.min(Number(msg.line), document.lineCount - 1));
            const pos  = new vscode.Position(line, 0);
            const range = new vscode.Range(pos, pos);
            const ed = vscode.window.visibleTextEditors.find(e => e.document === radar.doc)
                    || vscode.window.activeTextEditor;
            if (ed) {
                ed.selection = new vscode.Selection(pos, pos);
                ed.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
                vscode.window.showTextDocument(ed.document, ed.viewColumn);
            }
        } else if (msg.command === 'pin') {
            radar.pinned = true;
        } else if (msg.command === 'unpin') {
            radar.pinned = false;
        } else if (msg.command === 'tabChange') {
            radar.activeTab = msg.tab || 'radar';
        } else if (msg.command === 'reloadAndReopenTab') {
            void vscode.commands.executeCommand('everscript.reloadAndReopenTab');
        } else if (msg.command === 'saveUiPref' && typeof msg.key === 'string') {
            const prefs: Record<string, unknown> = { ...context.globalState.get<Record<string, unknown>>(ROOMS_UI_PREFS_KEY, {}) };
            prefs[msg.key] = msg.value;
            context.globalState.update(ROOMS_UI_PREFS_KEY, prefs);
        } else if (handlesEditorMessage(msg.command)) {
            // The map editor (rooms/editor-host.ts).
            handleEditorMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                roomRom: radarRoomRom,
                importedRooms: radar.importedRooms,
                exportChannel: getMapExportChannel,
                openEmulator: (rom) => require('../../core/emulator/panel').openEmulatorPanel(context, rom),
                context,
            });
        } else if (handlesCustomMapMessage(msg.command)) {
            // Custom maps on disk: list, save, delete, export
            // (rooms/custom-host.ts, docs/map-format/custom-map-files.md).
            handleCustomMapMessage(msg, {
                vscode,
                root: path.join(context.globalStorageUri.fsPath, 'custom-maps'),
                widgetsFile: path.join(context.globalStorageUri.fsPath, 'widgets.json'),
                post: (m) => radar.panel?.webview.postMessage(m),
                prefs: () => context.globalState.get(ROOMS_UI_PREFS_KEY, {}),
                setPrefs: (v) => context.globalState.update(ROOMS_UI_PREFS_KEY, v),
                loadRom: () => {
                    const _cfg = getExtConfig();
                    const _ws  = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
                    return {
                        romPath: romReaders.resolveRomPath(_ws, ''),
                        romBuf: romReaders.loadRomBuffer(_ws, ''),
                    };
                },
            });
        } else if (handlesMusicMessage(msg.command)) {
            // The Music tab (src/games/evermore/music/README.md). The emulator's sound
            // chip is injected so the music domain never imports it.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleMusicMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                apu: require('../../core/emulator/panel').apuStream,
                describeSource: (rom, src) => require('./resources/sound-source').describeSoundSource(rom, src),
                open: (uri) => vscode.commands.executeCommand('vscode.open', vscode.Uri.parse(uri)),
            });
        } else if (handlesScriptsMessage(msg.command)) {
            // The Scripts tab (src/games/evermore/scripts-tab/README.md). The animation
            // renderer and the silent music player belong to the
            // Characters and Music tabs; they are injected here so the
            // scripts-tab domain never imports another feature.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
                        handleScriptsMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                // Effect animations have no character (null at runtime); renderAnimation tells them by `Number.isInteger`,
                // which its `number` type does not say.
                animations: (rom) => getSpritesBundle(rom).animations.map(a => ({ ...a, paletteCharacter: a.paletteCharacter as number })),
                renderAnimation,
                music: {
                    list: (rom) => { const m = buildMusicModel(rom); return 'error' in m ? [] : m.music; },
                    sequence: trackSequence,
                    timeline: trackTimeline,
                },
                // The Rooms tab's variants worker: the Everscript view greys what a variant does not run.
                roomVariants: (rom, id) => roomVariantsFor(rom, id),
                // A dog form's picture next to CHANGE_DOGGO = WOLF (the sprites feature draws it).
                dogIcon: dogFormIcon,
                dogPortrait,
                // An object index a line computes, read live from the running game (as soe://ram/ does).
                readMemory: (addr, len) => require('../../core/emulator/panel').readMemory(addr, len),
            });
        } else if (handlesDataMessage(msg.command)) {
            // The Data tab (src/games/evermore/data-tab/README.md). The character list is the
            // Characters tab's bundle, injected so the data-tab domain never imports it.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleDataMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                characters: (rom) => getSpritesBundle(rom).characters,
            });
        } else if (handlesRoutesMessage(msg.command)) {
            // The Routes tab (src/games/evermore/routes/README.md): route files, checked against the room scripts.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleRoutesMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                workspace: () => _ws,
                open: (file) => fs.existsSync(file)
                    ? vscode.window.showTextDocument(vscode.Uri.file(file))
                    : vscode.window.showWarningMessage('Not in this install: ' + path.basename(file) + ' (the notes ship with the repository only).'),
            });
        } else if (handlesWorldMessage(msg.command)) {
            // The World tab (src/games/evermore/world-tab/README.md): its Export button builds the door randomizer's ROM like the Forest tab's.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleWorldMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                saveJson: async (content, defaultName) => {
                    const uri = await vscode.window.showSaveDialog({ defaultUri: _ws ? vscode.Uri.file(path.join(_ws, defaultName)) : undefined, filters: { JSON: ['json'] } });
                    if (!uri) return false;
                    fs.writeFileSync(uri.fsPath, content, 'utf8');
                    vscode.window.showInformationMessage(`Saved ${path.basename(uri.fsPath)}`);
                    return true;
                },
                deliver: deliverRom,
            });
        } else if (msg.command === 'switchRom') {
            vscode.commands.executeCommand('everscript.switchRom');
        } else if (handlesForestMessage(msg.command)) {
            // The Dark Forest tab (src/games/evermore/dark-forest/README.md): its Export button plays the built
            // ROM in the emulator panel or writes it (IPS or ROM) into the extension's exports folder.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleForestMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                deliver: deliverRom,
                // The forest made in the game is Everscript: the configured repository's compiler, else a sibling checkout.
                compiler: () => findCompiler(getExtConfig().repoPath, getExtConfig().pythonPath, _ws ?? undefined),
            });
        } else if (handlesPartyMessage(msg.command)) {
            // The Party tab (src/games/evermore/party-tab/README.md): a setup kept in the extension's storage;
            // its Export button builds what of it the game can do without new code.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handlePartyMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                characters: (rom) => getSpritesBundle(rom).characters ?? [],
                dogPicture: dogFormIcon,
                palettes: (rom) => listPalettes(getSpritesBundle(rom).characters ?? [], rom),
                load: () => context.globalState.get('everscript.partySetup'),
                save: (setup) => { context.globalState.update('everscript.partySetup', setup); },
                readVfs: async (uri) => {
                    try { return await vscode.workspace.fs.readFile(vscode.Uri.parse(uri)); } catch { return null; }
                },
                deliver: deliverRom,
            });
        } else if (handlesFluidsMessage(msg.command)) {
            // The Fluids tab (src/games/evermore/fluids/README.md): dropdown styles for Water, Lava (default V20), Waterfalls, Swamp/Sludge.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleFluidsMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                loadConfig: () => context.globalState.get(FLUIDS_CONFIG_KEY),
                saveConfig: (cfg) => { context.globalState.update(FLUIDS_CONFIG_KEY, cfg); },
                onConfigChanged: (cfg) => { require('../../core/emulator/panel').postGameMessage({ command: 'evermoreFluidsConfig', config: cfg }); },
                switchRom: () => { vscode.commands.executeCommand('everscript.switchRom'); },
            });
        } else if (handlesCodeMessage(msg.command)) {
            // The Code tab (src/games/evermore/code-tab/README.md): every known routine, read from
            // soe://rom/code/ as any VFS client reads it, so the tab shows what agents read.
            handleCodeMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                read: async (uri) => new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.parse(uri))),
                open: (uri) => { vscode.commands.executeCommand('vscode.open', vscode.Uri.parse(uri), { viewColumn: vscode.ViewColumn.Beside, preview: true }); },
            });
        } else if (handlesRomMessage(msg.command)) {
            // The ROM tab: map of every bank, CDL coverage, readers
            // (src/games/evermore/rom/README.md). The CDL library is the emulator's,
            // read here so the rom domain never imports the emulator.
            const _ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
            handleRomMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                loadRom: () => romReaders.loadRomBuffer(_ws, ''),
                loadCdl: (rom) => {
                    const { CdlLibrary, romHash } = require('../../platform/cdl/library');
                    const root = path.join(context.globalStorageUri.fsPath, 'cdl-library');
                    return fs.existsSync(path.join(root, romHash(rom))) ? new CdlLibrary(root, rom) : null;
                },
                rooms: () => new Map(VANILLA_ROOMS.flatMap(a => a.rooms.map(r => [parseInt(r.id, 16), { name: r.name, area: a.area }]))),
            });
        } else if (msg.command === 'globalScope') {
            radar.pinned = true; // freeze auto-updates while in global view
            if (radar.doc) {
                const gscope = { kind: 'global', name: radar.doc.fileName.split(/[\/\\]/).pop() ?? '', startLine: 0, endLine: radar.doc.lineCount - 1 };
                const { refs, pools, argRefs } = radarAnalyzeScope(radar.doc, 0, radar.doc.lineCount - 1);
                radar.scaleActive = detectScaleEnemies(wsRoot, radar.doc.uri?.fsPath ?? null);
                const _extCfg3 = getExtConfig();
                const _wsRoot3 = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
                const _vrd3 = buildVanillaRoomDetails(_wsRoot3, '');
                const _romBuf3 = romReaders.loadRomBuffer(_wsRoot3, '');
                const _spBundle3 = getSpritesBundle(_romBuf3);
                const panel = radar.panel!;
                panel.webview.html = renderRadarHtml(gscope, refs, pools, argRefs, getRadarMap(), radar.roomTree || [], radar.activeTab, null, radar.scalingChars || [], radar.scaleActive, radarItemIcons(), radar.hitLookup, getRadarEnums(), _vrd3, radar.byteScriptFocus, _spBundle3, radarImportedRooms());
                panel.title = 'Radar: (global)';
            }
        } else if (msg.command === 'autoScope') {
            radar.pinned = false;
            refreshRadar(vscode.window.activeTextEditor);
        } else if (msg.command === 'moveEntity') {
            if (!radar.doc || typeof msg.line !== 'number' || msg.line < 0) return;
            const lineIdx = Math.min(Math.max(0, msg.line), radar.doc.lineCount - 1);
            const lineText = radar.doc.lineAt(lineIdx).text;
            const fmt = (n: number) => '0x' + n.toString(16).padStart(2, '0');
            let newText: string | undefined;
            if (msg.kind === 'entrance') {
                newText = lineText.replace(
                    /entrance\s*\(\s*[0-9a-fA-Fx]+\s*,\s*[0-9a-fA-Fx]+\s*,/,
                    `entrance(${fmt(msg.newX)}, ${fmt(msg.newY)},`
                );
            } else if (msg.kind === 'enemy') {
                newText = lineText.replace(
                    /(add_\w*_?enemy\s*\(\s*[^,)]+\s*,\s*)([0-9a-fA-Fx]+)(\s*,\s*)([0-9a-fA-Fx]+)/,
                    (_, pre, _x, sep) => pre + fmt(msg.newX) + sep + fmt(msg.newY)
                );
            }
            if (newText && newText !== lineText) {
                const edit = new vscode.WorkspaceEdit();
                edit.replace(radar.doc.uri, radar.doc.lineAt(lineIdx).range, newText);
                vscode.workspace.applyEdit(edit);
            }
        } else if (msg.command === 'pickRoomImage') {
            // Let user pick an image file and assign it to this room
            vscode.window.showOpenDialog({ filters: { Images: ['png', 'jpg', 'jpeg', 'webp'] }, canSelectMany: false }).then(uris => {
                if (!uris || !uris.length) return;
                const chosen = uris[0].fsPath;
                // Find the node in the room tree and update imagePath
                function patchNode(nodes: RoomNode[] | undefined): boolean {
                    for (const n of nodes || []) {
                        if (n.kind === 'map' && n.name === msg.mapName) { n.imagePath = chosen; return true; }
                        if (n.children && patchNode(n.children)) return true;
                    }
                    return false;
                }
                patchNode(radar.roomTree ?? undefined);
                if (radar.panel && radar.roomTree) setRoomImageUris(radar.roomTree, (p: string) => radar.panel!.webview.asWebviewUri(vscode.Uri.file(p)).toString());
                refreshRadar(vscode.window.activeTextEditor);
            });
        } else if (handlesSpritesMessage(msg.command)) {
            // The Characters tab (sprites/radar-host.ts).
            handleSpritesMessage(msg, {
                post: (m) => radar.panel?.webview.postMessage(m),
                spritesBundle: getSpritesBundle,
            });
        }
    }, undefined, context.subscriptions);
}

export { openMemoryRadar };
