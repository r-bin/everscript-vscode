import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildWeb } from '../../tools/build-web.mts';
import { checkWebOutput } from '../../tools/check-web-output.mts';

test('buildWeb produces a valid, CSP-locked static site', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'evs-web-test-'));
    try {
        await buildWeb(dir);
        const res = checkWebOutput(dir);
        assert.ok(res.files >= 7);

        for (const rel of ['index.html', '404.html', 'legal/index.html', 'app.js', 'theme.css', 'tokens.css', 'shell.css']) {
            assert.ok(existsSync(join(dir, rel)), `missing ${rel}`);
        }

        const indexHtml = readFileSync(join(dir, 'index.html'), 'utf8');
        assert.match(indexHtml, /connect-src 'none'/);
        assert.match(indexHtml, /src="\.\/app\.js"/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
