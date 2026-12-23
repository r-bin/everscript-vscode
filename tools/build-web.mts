// Builds the static GitHub Pages bundle into out/web/ without needing a ROM.
//   npm run build:web
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'out', 'web');
const CSP = "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'none';";

const THEME_CSS = `/* Browser definitions for --vscode-* theme tokens consumed by tokens.css. */
body.vscode-dark {
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
  --vscode-font-size: 13px;
  --vscode-editor-background: #1e1e1e;
  --vscode-editor-foreground: #cccccc;
  --vscode-sideBar-background: #252526;
  --vscode-editorWidget-background: #252526;
  --vscode-panel-border: #3c3c3c;
  --vscode-widget-border: #454545;
  --vscode-descriptionForeground: #9d9d9d;
  --vscode-disabledForeground: #6b6b6b;
  --vscode-focusBorder: #007fd4;
  --vscode-list-hoverBackground: #2a2d2e;
  --vscode-list-activeSelectionBackground: #04395e;
  --vscode-list-activeSelectionForeground: #ffffff;
  --vscode-list-inactiveSelectionBackground: #37373d;
  --vscode-button-background: #0e639c;
  --vscode-button-foreground: #ffffff;
  --vscode-button-secondaryBackground: #3a3d41;
  --vscode-button-secondaryForeground: #ffffff;
  --vscode-input-background: #3c3c3c;
  --vscode-input-border: #3c3c3c;
  --vscode-textLink-foreground: #3794ff;
  --vscode-testing-iconPassed: #73c991;
  --vscode-editorWarning-foreground: #cca700;
  --vscode-errorForeground: #f48771;
}

body.vscode-light {
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --vscode-editor-font-family: "SF Mono", "Cascadia Code", ui-monospace, Menlo, monospace;
  --vscode-font-size: 13px;
  --vscode-editor-background: #ffffff;
  --vscode-editor-foreground: #3b3b3b;
  --vscode-sideBar-background: #f3f3f3;
  --vscode-editorWidget-background: #f3f3f3;
  --vscode-panel-border: #e5e5e5;
  --vscode-widget-border: #c8c8c8;
  --vscode-descriptionForeground: #616161;
  --vscode-disabledForeground: #999999;
  --vscode-focusBorder: #005fb8;
  --vscode-list-hoverBackground: #e8e8e8;
  --vscode-list-activeSelectionBackground: #0060c0;
  --vscode-list-activeSelectionForeground: #ffffff;
  --vscode-list-inactiveSelectionBackground: #e4e6f1;
  --vscode-button-background: #005fb8;
  --vscode-button-foreground: #ffffff;
  --vscode-button-secondaryBackground: #e5e5e5;
  --vscode-button-secondaryForeground: #3b3b3b;
  --vscode-input-background: #ffffff;
  --vscode-input-border: #cecece;
  --vscode-textLink-foreground: #006ab1;
  --vscode-testing-iconPassed: #388a34;
  --vscode-editorWarning-foreground: #bf8803;
  --vscode-errorForeground: #e51400;
}
`;

function escapeHtml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

function pageShell(opts: {
    title: string;
    basePrefix: string;
    version: string;
    navCurrent: 'home' | 'legal' | 'none';
    bodyHtml: string;
    includeScript?: boolean;
}): string {
    const { title, basePrefix, version, navCurrent, bodyHtml, includeScript } = opts;
    const homeCurrent = navCurrent === 'home' ? ' aria-current="page"' : '';
    const legalCurrent = navCurrent === 'legal' ? ' aria-current="page"' : '';
    const scriptTag = includeScript ? `\n  <script src="${basePrefix}app.js" defer></script>` : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${CSP}">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${basePrefix}theme.css">
  <link rel="stylesheet" href="${basePrefix}tokens.css">
  <link rel="stylesheet" href="${basePrefix}shell.css">${scriptTag}
</head>
<body class="vscode-dark">
  <div class="web-app">
    <header class="web-header">
      <div class="web-brand">
        <h1 class="web-title">Everscript</h1>
        <span class="web-badge">Web Shell</span>
      </div>
      <nav class="web-nav" aria-label="Primary">
        <a class="web-nav-link" href="${basePrefix}index.html"${homeCurrent}>Overview</a>
        <a class="web-nav-link" href="${basePrefix}legal/index.html"${legalCurrent}>Legal &amp; Credits</a>
        ${includeScript ? '<button id="web-theme-toggle" class="web-btn" type="button">Light theme</button>' : ''}
      </nav>
    </header>
    <main id="web-stage" class="web-main">
      ${bodyHtml}
    </main>
    <footer class="web-footer">
      <span>Unofficial, non-commercial fan tool &middot; Not affiliated with Square Enix</span>
      <span>v${escapeHtml(version)} &middot; <a href="${basePrefix}legal/index.html">Legal &amp; Privacy</a></span>
    </footer>
  </div>
</body>
</html>
`;
}

export async function buildWeb(outDir = OUT): Promise<void> {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };

    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(join(outDir, 'legal'), { recursive: true });

    writeFileSync(join(outDir, 'theme.css'), THEME_CSS, 'utf8');
    copyFileSync(join(ROOT, 'src', 'core', 'webview', 'ui', 'tokens.css'), join(outDir, 'tokens.css'));
    copyFileSync(join(ROOT, 'src', 'web', 'shell.css'), join(outDir, 'shell.css'));

    await build({
        entryPoints: [join(ROOT, 'src', 'web', 'main.dom.ts')],
        outfile: join(outDir, 'app.js'),
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'es2020',
        charset: 'ascii',
        legalComments: 'none',
        logLevel: 'warning',
    });

    const homeHtml = pageShell({
        title: 'Everscript Web',
        basePrefix: './',
        version: pkg.version,
        navCurrent: 'home',
        includeScript: true,
        bodyHtml: `<section class="web-card">
        <h2>Hello from Everscript Web</h2>
        <p>This static site is the browser shell for Everscript. Everything runs locally in your browser with zero uploads and no server.</p>
        <div class="web-status">Loading shell…</div>
      </section>`,
    });

    const legalHtml = pageShell({
        title: 'Legal & Credits — Everscript Web',
        basePrefix: '../',
        version: pkg.version,
        navCurrent: 'legal',
        bodyHtml: `<section class="web-card">
        <h2>Legal &amp; Privacy</h2>
        <p>Everscript Web is an unofficial, non-commercial tool for inspecting and modding SNES ROMs that you own.</p>
        <ul class="web-list">
          <li><strong>No ROMs or game assets:</strong> This site ships only our own code and written facts. No ROM bytes, graphics, audio, text, or extracted game data are stored on or served by this site.</li>
          <li><strong>Local processing only:</strong> Any ROM or patch you open stays in your browser. Nothing is uploaded, and this page enforces <code>connect-src 'none'</code>.</li>
          <li><strong>Trademarks:</strong> Secret of Evermore, Secret of Mana, and Terranigma are trademarks of their respective owners. This project is not affiliated with or endorsed by them.</li>
          <li><strong>License:</strong> Project code is licensed under the MIT License; bundled third-party components keep their respective licenses.</li>
        </ul>
      </section>`,
    });

    const notFoundHtml = pageShell({
        title: 'Page Not Found — Everscript Web',
        basePrefix: './',
        version: pkg.version,
        navCurrent: 'none',
        bodyHtml: `<section class="web-card">
        <h2>404 — Page not found</h2>
        <p>The requested page does not exist on this static site.</p>
        <p><a href="./index.html">Return to Overview</a> &middot; <a href="./legal/index.html">Legal &amp; Credits</a></p>
      </section>`,
    });

    writeFileSync(join(outDir, 'index.html'), homeHtml, 'utf8');
    writeFileSync(join(outDir, 'legal', 'index.html'), legalHtml, 'utf8');
    writeFileSync(join(outDir, '404.html'), notFoundHtml, 'utf8');
}

if (import.meta.main) {
    await buildWeb();
}
