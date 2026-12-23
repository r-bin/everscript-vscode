// Browser entry point for the GitHub Pages shell.
// Provides theme switching and a hash-route registry so future plugin views
// (Patcher, Maps, Memory Radar, Emulator) can mount into #web-stage without rewriting the shell.

type ThemeMode = 'dark' | 'light';

interface WebRoute {
    readonly id: string;
    readonly label: string;
    mount(container: HTMLElement): void;
}

const THEME_KEY = 'everscript-web:theme';

function preferredTheme(): ThemeMode {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved === 'dark' || saved === 'light') return saved;
    } catch {
        // Ignore storage access errors under strict browser settings.
    }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function applyTheme(mode: ThemeMode, toggleBtn: HTMLButtonElement | null): void {
    document.body.classList.remove('vscode-dark', 'vscode-light');
    document.body.classList.add(mode === 'light' ? 'vscode-light' : 'vscode-dark');
    if (toggleBtn) {
        toggleBtn.textContent = mode === 'light' ? 'Dark theme' : 'Light theme';
        toggleBtn.setAttribute('aria-pressed', String(mode === 'dark'));
    }
}

function saveTheme(mode: ThemeMode): void {
    try {
        localStorage.setItem(THEME_KEY, mode);
    } catch {
        // Ignore storage access errors.
    }
}

function createHomeRoute(): WebRoute {
    return {
        id: 'home',
        label: 'Overview',
        mount(container: HTMLElement): void {
            const hero = document.createElement('section');
            hero.className = 'web-card';

            const heading = document.createElement('h2');
            heading.textContent = 'Hello from Everscript Web';

            const intro = document.createElement('p');
            intro.textContent =
                'This static site is the browser shell for Everscript. Everything runs locally in your browser with zero uploads and no server.';

            const status = document.createElement('div');
            status.className = 'web-status';
            status.textContent = 'Shell ready · ROM stays in this browser · connect-src: none';

            hero.append(heading, intro, status);

            const modules = document.createElement('section');
            modules.className = 'web-card';

            const modHeading = document.createElement('h2');
            modHeading.textContent = 'Plugin modules';

            const modIntro = document.createElement('p');
            modIntro.textContent =
                'Each tool from the VS Code extension plugs into this shell as an independent route as it becomes browser-ready:';

            const grid = document.createElement('div');
            grid.className = 'web-grid';

            const planned: Array<[string, string]> = [
                ['Patcher', 'IPS / BPS collision map, Autocorrect, and local ROM/patch export.'],
                ['Maps', 'Read-only and editable room viewer backed by IndexedDB.'],
                ['Radar & Data', 'Scripts, tables, music, world graph, and party tools.'],
                ['Emulator', 'In-browser snes9x WASM playback and live memory inspection.'],
            ];

            for (const [title, desc] of planned) {
                const slot = document.createElement('div');
                slot.className = 'web-slot';

                const slotTitle = document.createElement('h3');
                slotTitle.className = 'web-slot-title';
                slotTitle.textContent = title;

                const slotMeta = document.createElement('p');
                slotMeta.className = 'web-slot-meta';
                slotMeta.textContent = desc;

                slot.append(slotTitle, slotMeta);
                grid.append(slot);
            }

            modules.append(modHeading, modIntro, grid);
            container.replaceChildren(hero, modules);
        },
    };
}

function init(): void {
    const toggleBtn = document.getElementById('web-theme-toggle') as HTMLButtonElement | null;
    let currentTheme = preferredTheme();
    applyTheme(currentTheme, toggleBtn);

    toggleBtn?.addEventListener('click', () => {
        currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
        saveTheme(currentTheme);
        applyTheme(currentTheme, toggleBtn);
    });

    const stage = document.getElementById('web-stage');
    if (!stage) return;

    const routes = new Map<string, WebRoute>();
    const home = createHomeRoute();
    routes.set(home.id, home);

    const renderRoute = () => {
        const raw = window.location.hash.replace(/^#\/?/, '').trim();
        const route = routes.get(raw) ?? home;
        route.mount(stage);
    };

    window.addEventListener('hashchange', renderRoute);
    renderRoute();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
