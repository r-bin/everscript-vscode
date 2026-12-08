// Ownership: what a tab's Export button does with a ROM it built (the shared button:
// src/core/webview/export-button.ts). Play stays the caller's (it knows what to hand the emulator);
// Export ROM and Export IPS patch write the file into one export folder beside the user's own ROM
// and open that folder with the file selected. No save dialog: the button prepares everything.
// Game-neutral.

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ipsDiff } from '../../platform';

/** The folder exports go to: beside the ROM they are built from, else the extension's storage. */
const EXPORT_FOLDER = 'everscript-exports';

export interface RomExport {
    /** The built ROM. */
    rom: Uint8Array;
    /** The user's ROM it was built from: the IPS is made against it. */
    base: Uint8Array;
    /** The user's ROM file (its folder holds the export folder), or null. */
    basePath: string | null;
    /** The file name without extension. */
    name: string;
    target: 'rom' | 'ips';
    /** Used when there is no `basePath` (or its folder is read-only). */
    storageDir?: string;
}

/** Write the export, open its folder with the file selected, and return the file's path. */
export function exportBuiltRom(x: RomExport): string {
    const stem = x.name.replace(/[^\w.-]+/g, '_') || 'export';
    const bytes = x.target === 'ips' ? ipsDiff(x.base, x.rom) : x.rom;
    const file = stem + (x.target === 'ips' ? '.ips' : '.sfc');
    const dirs = [x.basePath ? path.join(path.dirname(x.basePath), EXPORT_FOLDER) : null,
        x.storageDir ? path.join(x.storageDir, EXPORT_FOLDER) : null, path.join(os.tmpdir(), EXPORT_FOLDER)];
    let lastError: unknown = null;
    for (const dir of dirs) {
        if (!dir) continue;
        const target = path.join(dir, file);
        if (x.basePath && path.resolve(target) === path.resolve(x.basePath)) throw new Error('refusing to overwrite the ROM the export is built from');
        try {
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(target, bytes);
        } catch (e) { lastError = e; continue; }
        void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(target));
        return target;
    }
    throw lastError instanceof Error ? lastError : new Error('could not write the export');
}
