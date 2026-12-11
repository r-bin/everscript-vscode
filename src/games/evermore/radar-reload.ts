// Ownership: the everscript.reloadAndReopenTab command — the ⟳ button at the right end of the Memory Radar's tab strip.
// It remembers the radar's tab and document, reloads the window, and reopens the radar on that tab
// once the extension starts again (the radar has no webview serializer, so VS Code would drop it).

import * as vscode from 'vscode';
import { radar } from './radar-panel';
import { openMemoryRadar } from './radar-open';

const PENDING_KEY = 'everscript.reopenRadarTab';

interface PendingReopen { tab: string; doc: string | null }

/** Register the command and reopen the radar if the last window reload asked for it. */
function registerRadarReload(context: vscode.ExtensionContext): void {
    context.subscriptions.push(vscode.commands.registerCommand('everscript.reloadAndReopenTab', async () => {
        const doc = radar.doc && !radar.doc.isUntitled ? radar.doc.uri.toString() : null;
        const pending: PendingReopen = { tab: radar.activeTab || 'radar', doc };
        await context.globalState.update(PENDING_KEY, pending);
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }));

    const pending = context.globalState.get<PendingReopen>(PENDING_KEY);
    if (!pending) return;
    void context.globalState.update(PENDING_KEY, undefined);
    void reopen(pending);
}

async function reopen(pending: PendingReopen): Promise<void> {
    let doc: vscode.TextDocument | undefined;
    if (pending.doc) {
        try { doc = await vscode.workspace.openTextDocument(vscode.Uri.parse(pending.doc)); } catch { doc = undefined; }
    }
    // The radar needs a document to read a scope from; tabs that read the ROM do not care which.
    if (!doc) doc = await vscode.workspace.openTextDocument({ content: '', language: 'everscript' });
    radar.activeTab = pending.tab;
    radar.column = vscode.ViewColumn.Active;
    await openMemoryRadar(doc, 0);
}

export { registerRadarReload };
