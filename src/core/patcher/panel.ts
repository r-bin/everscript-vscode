// Ownership: the Patcher panel (Everscript: Open Patcher) — the VS Code side. Holds one session (session.ts)
// against the selected ROM of the library, answers the page (webview/patcher.dom.ts), remembers the list's
// files between sessions and builds the merged ROM for the shared Export button (Play / IPS / ROM / Asar).
// Game-neutral: any SNES ROM; the patch-collisions skill tells how to read what it shows.

import * as vscode from 'vscode';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as lib from '../../platform';
import { sourceDir } from '../../platform/source-dir';
import { pageBundle, pageBundlePath } from '../webview/page-bundle';
import { exportBuiltRom } from '../roms/export';
import { onDidChangeRoms } from '../roms/host';
import { exportTargetOf } from '../webview/ui/export-button';
import { buildMerged, effectivePatches, patcherView } from './model';
import type { PatcherOptions } from './model';
import { inspectCell } from './inspect';
import { PatcherSession } from './session';
import { annotatorFor } from './annotate';
import type { RegionIndex } from './annotate';

const PAGE = path.join(sourceDir(__dirname), 'webview');
const UI = path.join(sourceDir(__dirname), '..', 'webview', 'ui');
const REMEMBER = 'everscript.patcher.files';
const REMEMBER_OPTS = 'everscript.patcher.options';

type Msg = { command: string; id?: string; index?: number; key?: string; on?: boolean; cell?: number; focusAt?: number | null; uris?: string[];
    files?: Array<{ name: string; data: string }>; target?: string };

let panel: vscode.WebviewPanel | null = null;

/** The selected ROM, its file, and the game's names for its regions (built once per ROM: the catalogue is not free). */
function selectedClean(): { rom: Uint8Array | null; name: string; path: string | null; index: RegionIndex | null } {
    const entry = lib.selectedRom();
    const none = { rom: null, name: '', path: null, index: null };
    if (!entry) return none;
    try {
        const rom = lib.stripCopierHeader(new Uint8Array(fs.readFileSync(entry.path)));
        return { rom, name: path.basename(entry.path), path: entry.path, index: annotatorFor(entry.game, rom) };
    } catch { return none; }
}

export function patcherAssetFiles(): string[] {
    return [
        path.join(UI, 'tokens.css'),
        path.join(UI, 'export-button.css'),
        path.join(PAGE, 'patcher.css'),
        pageBundlePath('patcher'),
    ];
}

function html(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    const css = [path.join(UI, 'tokens.css'), path.join(UI, 'export-button.css'), path.join(PAGE, 'patcher.css')]
        .map((f) => fs.readFileSync(f, 'utf8').replace(/<\/style/gi, '<\\/style'))
        .join('\n');
    const js = pageBundle('patcher').replace(/<\/script/gi, '<\\/script');
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}' ${webview.cspSource}; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">${css}</style></head>
<body><main id="app" class="pt-app"><div class="pt-boot">Loading Patcher…</div></main>
<script nonce="${nonce}">(function(){function show(m){if(document.getElementById('pt-patches'))return;var a=document.getElementById('app');if(!a)return;var d=document.createElement('div');d.className='pt-boot pt-boot-err';d.textContent='Patcher failed to start: '+String(m||'unknown error');a.replaceChildren(d);}window.addEventListener('error',function(e){show(e.message||e.error);});window.addEventListener('unhandledrejection',function(e){show(e.reason&&e.reason.message||e.reason);});})();</script>
<script nonce="${nonce}">${js}</script></body></html>`;
}

function attachPatcherPanel(context: vscode.ExtensionContext, created: vscode.WebviewPanel): void {
    panel = created;
    created.webview.options = {
        enableScripts: true,
        localResourceRoots: [context.extensionUri, vscode.Uri.file(PAGE), vscode.Uri.file(UI), vscode.Uri.file(path.dirname(pageBundlePath('patcher')))],
    };
    const clean = selectedClean();
    const s = new PatcherSession(clean.rom);
    const savedOpts = context.globalState.get<Partial<PatcherOptions>>(REMEMBER_OPTS);
    if (savedOpts) {
        s.options = {
            autocorrect: !!savedOpts.autocorrect,
            fixChecksum: savedOpts.fixChecksum !== undefined ? !!savedOpts.fixChecksum : true,
        };
    }
    let romName = clean.name, romPath = clean.path, index = clean.index;
    for (const f of context.globalState.get<Array<{ path: string; enabled: boolean }>>(REMEMBER, [])) {
        try { s.add(path.basename(f.path), new Uint8Array(fs.readFileSync(f.path)), f.path, f.enabled); } catch { /* moved or deleted: dropped */ }
    }
    const post = (m: object) => void created.webview.postMessage(m);
    const toast = (text: string, kind: 'ok' | 'err' | 'info' = 'info') => post({ command: 'toast', text, kind });
    const push = () => {
        try {
            post({ command: 'state', view: patcherView(s.rom, romName, s.entries, s.options, index, s.soloId) });
            void context.globalState.update(REMEMBER, s.remembered());
            void context.globalState.update(REMEMBER_OPTS, s.options);
        } catch (e) {
            toast(`Patcher error: ${(e as Error).message}`, 'err');
        }
    };
    const addFile = (name: string, bytes: Uint8Array, file: string | null) => {
        const r = s.add(name, bytes, file);
        if (r.message) toast(r.message, r.added && !r.added.error ? 'info' : 'err');
    };
    const subs: vscode.Disposable[] = [];
    subs.push(onDidChangeRoms(() => {
        const next = selectedClean();
        romName = next.name; romPath = next.path; index = next.index;
        s.setRom(next.rom);
        push();
    }));
    created.webview.onDidReceiveMessage(async (msg: Msg) => {
        try {
            switch (msg.command) {
                case 'ready': return push();
                // A drop that carried nothing readable: the file dialog instead.
                case 'add': case 'dropNothing': {
                    const picked = await vscode.window.showOpenDialog({ canSelectMany: true, openLabel: 'Add Patch',
                        filters: { 'Patches': ['ips', 'bps', 'asm', 'asar', 'sfc', 'smc', 'bin', 'rom'] } });
                    for (const u of picked ?? []) addFile(path.basename(u.fsPath), new Uint8Array(fs.readFileSync(u.fsPath)), u.fsPath);
                    return push();
                }
                case 'drop':
                    for (const u of msg.uris ?? []) {
                        // A URI (file://…) from the Explorer or the OS, or a plain path (VS Code's codefiles list).
                        const file = /^([a-z][\w+.-]+:)\/\//i.test(u) ? vscode.Uri.parse(u).fsPath : u;
                        try { addFile(path.basename(file), new Uint8Array(fs.readFileSync(file)), file); } catch { toast(`Cannot read ${path.basename(file)}`, 'err'); }
                    }
                    return push();
                case 'dropFiles':
                    for (const f of msg.files ?? []) addFile(f.name, new Uint8Array(Buffer.from(f.data, 'base64')), null);
                    return push();
                case 'toggle': s.toggle(msg.id ?? '', msg.on); return push();
                case 'solo': s.solo(msg.id ?? ''); return push();
                case 'setAll': s.setAllEnabled(!!msg.on); return push();
                case 'clear': s.clear(); toast('Cleared patch list', 'info'); return push();
                case 'reload': {
                    const res = s.reload(msg.id);
                    if (res.errors.length) toast(res.errors[0], 'err');
                    else if (res.reloaded) toast(`Reloaded ${res.reloaded} patch${res.reloaded === 1 ? '' : 'es'}`, 'ok');
                    else toast('No disk-backed patches to reload', 'info');
                    return push();
                }
                case 'inspect': {
                    const inspection = s.rom && typeof msg.cell === 'number'
                        ? inspectCell(s.rom, s.entries, s.options, msg.cell, index)
                        : null;
                    return post({ command: 'inspected', inspection, focusAt: msg.focusAt ?? null });
                }
                case 'exportMoved': {
                    if (!s.rom) throw new Error('No ROM selected: Switch ROM first');
                    const entry = s.entries.find((e) => e.id === msg.id);
                    if (!entry) return;
                    const eff = effectivePatches(s.rom, s.entries, s.options);
                    const movedIdx = eff.on.findIndex((e) => e.id === entry.id);
                    if (movedIdx < 0) return;
                    const stem = path.basename(entry.name, path.extname(entry.name)) + '.moved';
                    const file = exportBuiltRom({
                        rom: eff.patches[movedIdx].image,
                        base: s.rom,
                        basePath: romPath,
                        name: stem,
                        target: 'ips',
                        storageDir: context.globalStorageUri?.fsPath,
                    });
                    toast(`Wrote ${path.basename(file)}`, 'ok');
                    return;
                }
                case 'remove': s.remove(msg.id ?? ''); return push();
                case 'move': s.move(msg.id ?? '', msg.index ?? 0); return push();
                case 'option':
                    if (msg.key === 'autocorrect' || msg.key === 'fixChecksum') s.options = { ...s.options, [msg.key]: !!msg.on };
                    return push();
                case 'switchRom': return void vscode.commands.executeCommand('everscript.switchRom');
                case 'reveal': {
                    const e = s.entries.find((x) => x.id === msg.id);
                    if (e?.path) void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(e.path));
                    return;
                }
                case 'export': return exportMerged(context, s, exportTargetOf(msg.target), romPath, post, toast);
            }
        } catch (e) { toast((e as Error).message, 'err'); post({ command: 'exported', target: msg.target, error: true }); }
    }, null, subs);
    created.onDidDispose(() => { panel = null; subs.forEach((d) => d.dispose()); }, null, context.subscriptions);
    created.webview.html = html(created.webview);
}

function openPatcher(context: vscode.ExtensionContext): void {
    if (panel) { panel.reveal(); return; }
    const created = vscode.window.createWebviewPanel('everscript.patcher', 'Patcher', vscode.ViewColumn.Active, {
        enableScripts: true, retainContextWhenHidden: true,
        localResourceRoots: [context.extensionUri, vscode.Uri.file(PAGE), vscode.Uri.file(UI), vscode.Uri.file(path.dirname(pageBundlePath('patcher')))],
    });
    attachPatcherPanel(context, created);
}

function exportMerged(context: vscode.ExtensionContext, s: PatcherSession, target: ReturnType<typeof exportTargetOf>, basePath: string | null,
    post: (m: object) => void, toast: (t: string, k?: 'ok' | 'err' | 'info') => void): void {
    const clean = s.rom;
    if (!clean) throw new Error('No ROM selected: Switch ROM first');
    const view = patcherView(clean, '', s.entries, s.options);
    if (view.blocked) throw new Error(view.blocked);
    const rom = buildMerged(clean, s.entries, s.options);
    const name = (basePath ? path.basename(basePath, path.extname(basePath)) : 'rom') + '-patched';
    if (target === 'play') {
        let dir = context.globalStorageUri?.fsPath ?? os.tmpdir();
        try { fs.mkdirSync(dir, { recursive: true }); } catch { dir = os.tmpdir(); }
        const filePath = path.join(dir, name + '.sfc');
        fs.writeFileSync(filePath, rom);
        const dataUrl = 'data:application/octet-stream;base64,' + Buffer.from(rom).toString('base64');
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- the emulator loads only when played
        require('../emulator/panel').openEmulatorPanel(context, { dataUrl, name: name + '.sfc', romBuffer: rom, filePath, kind: 'editor' });
    } else {
        const file = exportBuiltRom({ rom, base: clean, basePath, name, target, storageDir: context.globalStorageUri?.fsPath });
        toast(`Wrote ${path.basename(file)}`, 'ok');
    }
    post({ command: 'exported', target });
}

function activatePatcher(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('everscript.openPatcher', () => openPatcher(context)),
        vscode.window.registerWebviewPanelSerializer('everscript.patcher', {
            async deserializeWebviewPanel(restored: vscode.WebviewPanel) { attachPatcherPanel(context, restored); },
        }),
    );
}

export { activatePatcher };
