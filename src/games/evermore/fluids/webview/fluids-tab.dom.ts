// Ownership: browser controller for the Radar panel's Fluids tab.
// Bundled by tools/bundle-pages.mts as dist/webview/fluids-tab.js (global FluidsTab).

import {
    DEFAULT_FLUID_CONFIG,
    FLUID_CATEGORIES,
    FLUID_ROOMS,
    findPreset,
    presetsForCategory,
    readFluidConfig,
    type FluidCategory,
    type FluidConfig,
} from '../model/catalog';
import { processFluidFrame, renderProceduralBase } from '../model/processor';

type ViewMode = 'vanilla' | 'split' | 'active';
type PostFn = (msg: unknown) => void;

interface RoomPayload {
    roomId: number;
    width: number;
    height: number;
    camX: number;
    camY: number;
    pixels: Uint8Array | number[];
}

export function setupFluidsTab(post: PostFn, initialActiveTab: string): void {
    const pane = document.querySelector('.tab-pane[data-tab="fluids"]') as HTMLElement | null;
    if (!pane) return;

    const _catTabsEl = pane.querySelector('#fl-cat-tabs') as HTMLElement | null;
    const _selectorsEl = pane.querySelector('#fl-selectors') as HTMLElement | null;
    const _roomSel = pane.querySelector('#fl-room-select') as HTMLSelectElement | null;
    const _badgeEl = pane.querySelector('#fl-rom-badge') as HTMLElement | null;
    const _noromEl = pane.querySelector('#fl-norom-banner') as HTMLElement | null;
    const _switchRomBtn = pane.querySelector('#fl-switch-rom-btn') as HTMLButtonElement | null;
    const _enabledCb = pane.querySelector('#fl-enabled') as HTMLInputElement | null;
    const _animateCb = pane.querySelector('#fl-animate') as HTMLInputElement | null;
    const _shoreCb = pane.querySelector('#fl-shore') as HTMLInputElement | null;
    const _resetBtn = pane.querySelector('#fl-reset-btn') as HTMLButtonElement | null;
    const _infoTitle = pane.querySelector('#fl-info-title') as HTMLElement | null;
    const _infoMeta = pane.querySelector('#fl-info-meta') as HTMLElement | null;
    const _infoDesc = pane.querySelector('#fl-info-desc') as HTMLElement | null;
    const _stageMeta = pane.querySelector('#fl-stage-meta') as HTMLElement | null;
    const _canvas = pane.querySelector('#fl-canvas') as HTMLCanvasElement | null;
    const _splitLine = pane.querySelector('#fl-split-line') as HTMLElement | null;
    const _splitRange = pane.querySelector('#fl-split-range') as HTMLInputElement | null;
    if (!_catTabsEl || !_selectorsEl || !_roomSel || !_badgeEl || !_noromEl || !_switchRomBtn
        || !_enabledCb || !_animateCb || !_shoreCb || !_resetBtn || !_infoTitle || !_infoMeta
        || !_infoDesc || !_stageMeta || !_canvas || !_splitLine || !_splitRange) return;
    const catTabsEl = _catTabsEl;
    const selectorsEl = _selectorsEl;
    const roomSel = _roomSel;
    const badgeEl = _badgeEl;
    const noromEl = _noromEl;
    const switchRomBtn = _switchRomBtn;
    const enabledCb = _enabledCb;
    const animateCb = _animateCb;
    const shoreCb = _shoreCb;
    const resetBtn = _resetBtn;
    const infoTitle = _infoTitle;
    const infoMeta = _infoMeta;
    const infoDesc = _infoDesc;
    const stageMeta = _stageMeta;
    const canvas = _canvas;
    const splitLine = _splitLine;
    const splitRange = _splitRange;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    const getNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

    const PREVIEW_W = 512;
    const PREVIEW_H = 448;
    const BASE_W = 256;
    const BASE_H = 224;

    let config: FluidConfig = DEFAULT_FLUID_CONFIG;
    let activeCategory: FluidCategory = 'water';
    let viewMode: ViewMode = 'split';
    let splitPct = 50;
    let hasRom = false;
    let activeRoomId = FLUID_CATEGORIES[0].defaultRoomId;
    let camX = 0;
    let camY = 0;
    let base256 = new Uint8ClampedArray(BASE_W * BASE_H * 4);
    const workData = ctx ? ctx.createImageData(PREVIEW_W, PREVIEW_H) : null;
    const vanillaData = ctx ? ctx.createImageData(PREVIEW_W, PREVIEW_H) : null;
    const baseImg = new Uint8ClampedArray(PREVIEW_W * PREVIEW_H * 4);
    const selectEls = new Map<FluidCategory, HTMLSelectElement>();
    const fieldEls = new Map<FluidCategory, HTMLElement>();
    const catBtns = new Map<FluidCategory, HTMLButtonElement>();
    let rafId: number | null = null;
    let startTime = getNow();
    let initialized = false;
    const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function isTabVisible(): boolean {
        return pane!.style.display !== 'none';
    }

    function upscaleBase(): void {
        for (let y = 0; y < PREVIEW_H; y++) {
            const sy = y >> 1;
            for (let x = 0; x < PREVIEW_W; x++) {
                const sx = x >> 1;
                const si = (sy * BASE_W + sx) * 4;
                const di = (y * PREVIEW_W + x) * 4;
                baseImg[di] = base256[si];
                baseImg[di + 1] = base256[si + 1];
                baseImg[di + 2] = base256[si + 2];
                baseImg[di + 3] = 255;
            }
        }
        if (vanillaData) vanillaData.data.set(baseImg);
    }

    function loadProceduralFallback(): void {
        renderProceduralBase(base256, BASE_W, BASE_H, activeCategory);
        camX = 0;
        camY = 0;
        upscaleBase();
    }

    function applyRoomPayload(room: RoomPayload | null): void {
        if (!room || !room.pixels) {
            loadProceduralFallback();
            return;
        }
        const src = room.pixels instanceof Uint8Array ? room.pixels : new Uint8Array(room.pixels);
        base256 = new Uint8ClampedArray(BASE_W * BASE_H * 4);
        base256.set(src.subarray(0, base256.length));
        camX = room.camX || 0;
        camY = room.camY || 0;
        upscaleBase();
    }

    function syncControls(): void {
        enabledCb.checked = config.enabled;
        animateCb.checked = config.animate;
        shoreCb.checked = config.shorelineEffects;
        for (const cat of FLUID_CATEGORIES) {
            const sel = selectEls.get(cat.id);
            if (sel) sel.value = config.selected[cat.id];
            catBtns.get(cat.id)?.classList.toggle('is-sel', cat.id === activeCategory);
            fieldEls.get(cat.id)?.classList.toggle('is-current', cat.id === activeCategory);
        }
        const atDefault = config.enabled === DEFAULT_FLUID_CONFIG.enabled
            && config.animate === DEFAULT_FLUID_CONFIG.animate
            && config.shorelineEffects === DEFAULT_FLUID_CONFIG.shorelineEffects
            && FLUID_CATEGORIES.every((c) => config.selected[c.id] === DEFAULT_FLUID_CONFIG.selected[c.id]);
        resetBtn.disabled = atDefault;

        const preset = findPreset(activeCategory, config.selected[activeCategory]);
        const gridLabel = preset.grid === 1 ? 'SNES 1x (256x224)' : preset.grid === 2 ? 'HD-2D 2x' : 'Full res';
        infoTitle.textContent = preset.label;
        infoMeta.textContent = `${preset.style} | ${gridLabel} | id: ${preset.id}`;
        infoDesc.textContent = preset.summary;

        badgeEl.textContent = hasRom ? 'ROM ready' : 'No ROM';
        badgeEl.classList.toggle('is-ok', hasRom);
        noromEl.hidden = hasRom;
        roomSel.disabled = !hasRom;
        const roomMeta = FLUID_ROOMS.find((r) => r.roomId === activeRoomId);
        stageMeta.textContent = hasRom && roomMeta
            ? `${roomMeta.hex} | cam (${camX}, ${camY})`
            : 'Synthetic preview';

        const showSplit = viewMode === 'split';
        splitLine.hidden = !showSplit;
        splitRange.hidden = !showSplit;
        splitLine.style.left = `${splitPct}%`;
        pane!.querySelectorAll('[data-fl-view]').forEach((b) => {
            b.classList.toggle('is-sel', b.getAttribute('data-fl-view') === viewMode);
        });
    }

    function renderFrame(nowMs: number): void {
        if (!ctx || !workData || !vanillaData) return;
        const tSec = config.animate && !reduceMotion ? (nowMs - startTime) * 0.001 : 0;
        const roomEntry = FLUID_ROOMS.find((r) => r.roomId === activeRoomId);
        const cats: readonly FluidCategory[] = hasRom && roomEntry ? roomEntry.categories : [activeCategory];

        workData.data.set(baseImg);
        if (viewMode !== 'vanilla') {
            processFluidFrame(workData.data, PREVIEW_W, PREVIEW_H, {
                config,
                categories: cats,
                camX,
                camY,
                timeSec: tSec,
                snesScale: 2,
                protectHud: false,
            });
        }
        if (viewMode === 'split') {
            const splitX = Math.floor((splitPct / 100) * PREVIEW_W);
            const dst = workData.data;
            const src = vanillaData.data;
            for (let y = 0; y < PREVIEW_H; y++) {
                const row = y * PREVIEW_W * 4;
                for (let x = 0; x < splitX; x++) {
                    const i = row + x * 4;
                    dst[i] = src[i];
                    dst[i + 1] = src[i + 1];
                    dst[i + 2] = src[i + 2];
                }
            }
        }
        ctx.putImageData(workData, 0, 0);
    }

    function stopLoop(): void {
        if (rafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafId);
        }
        rafId = null;
    }

    function ensureLoop(): void {
        stopLoop();
        renderFrame(getNow());
        if (!config.animate || reduceMotion || !isTabVisible() || typeof requestAnimationFrame !== 'function') return;
        const tick = (now: number) => {
            if (!isTabVisible() || !config.animate) { rafId = null; return; }
            renderFrame(now);
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
    }

    function sendConfig(next: FluidConfig): void {
        config = next;
        syncControls();
        ensureLoop();
        post({ command: 'fluidsSetConfig', config });
    }

    function selectCategory(cat: FluidCategory): void {
        activeCategory = cat;
        const meta = FLUID_CATEGORIES.find((c) => c.id === cat)!;
        activeRoomId = meta.defaultRoomId;
        roomSel.value = String(activeRoomId);
        if (hasRom) post({ command: 'fluidsLoadRoom', roomId: activeRoomId });
        else loadProceduralFallback();
        syncControls();
        ensureLoop();
    }

    // Build category tabs & dropdown selectors from the single catalog source
    for (const meta of FLUID_CATEGORIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fl-chip';
        btn.textContent = meta.shortLabel;
        btn.setAttribute('role', 'tab');
        btn.addEventListener('click', () => selectCategory(meta.id));
        catTabsEl.appendChild(btn);
        catBtns.set(meta.id, btn);

        const field = document.createElement('div');
        field.className = 'fl-field';
        const top = document.createElement('div');
        top.className = 'fl-field-top';
        const lbl = document.createElement('label');
        lbl.className = 'fl-field-label';
        lbl.htmlFor = `fl-sel-${meta.id}`;
        lbl.textContent = meta.label;
        const note = document.createElement('span');
        note.className = 'fl-field-note';
        note.textContent = `${presetsForCategory(meta.id).length} options`;
        top.appendChild(lbl);
        top.appendChild(note);

        const sel = document.createElement('select');
        sel.id = `fl-sel-${meta.id}`;
        sel.className = 'fl-select';
        for (const p of presetsForCategory(meta.id)) {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.label;
            sel.appendChild(opt);
        }
        sel.addEventListener('change', () => {
            activeCategory = meta.id;
            sendConfig({ ...config, selected: { ...config.selected, [meta.id]: sel.value } });
        });
        field.appendChild(top);
        field.appendChild(sel);
        selectorsEl.appendChild(field);
        selectEls.set(meta.id, sel);
        fieldEls.set(meta.id, field);
    }

    for (const r of FLUID_ROOMS) {
        const opt = document.createElement('option');
        opt.value = String(r.roomId);
        opt.textContent = `${r.area} / ${r.name} (${r.hex})`;
        roomSel.appendChild(opt);
    }
    roomSel.value = String(activeRoomId);

    roomSel.addEventListener('change', () => {
        activeRoomId = Number(roomSel.value);
        const meta = FLUID_ROOMS.find((r) => r.roomId === activeRoomId);
        if (meta && !meta.categories.includes(activeCategory)) activeCategory = meta.categories[0];
        if (hasRom) post({ command: 'fluidsLoadRoom', roomId: activeRoomId });
        else loadProceduralFallback();
        syncControls();
        ensureLoop();
    });

    enabledCb.addEventListener('change', () => sendConfig({ ...config, enabled: enabledCb.checked }));
    animateCb.addEventListener('change', () => sendConfig({ ...config, animate: animateCb.checked }));
    shoreCb.addEventListener('change', () => sendConfig({ ...config, shorelineEffects: shoreCb.checked }));
    resetBtn.addEventListener('click', () => {
        config = DEFAULT_FLUID_CONFIG;
        syncControls();
        ensureLoop();
        post({ command: 'fluidsResetConfig' });
    });
    switchRomBtn.addEventListener('click', () => post({ command: 'fluidsSwitchRom' }));
    splitRange.addEventListener('input', () => {
        splitPct = Number(splitRange.value);
        splitLine.style.left = `${splitPct}%`;
        renderFrame(getNow());
    });
    pane.querySelectorAll('[data-fl-view]').forEach((b) => {
        b.addEventListener('click', () => {
            viewMode = (b.getAttribute('data-fl-view') as ViewMode) || 'split';
            syncControls();
            renderFrame(getNow());
        });
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('message', (ev: MessageEvent) => {
        const m = ev.data;
        if (!m || typeof m !== 'object') return;
        if (m.command === 'fluidsState') {
            config = readFluidConfig(m.config);
            hasRom = !!m.hasRom;
            if (hasRom && m.room) applyRoomPayload(m.room);
            else loadProceduralFallback();
            syncControls();
            ensureLoop();
        } else if (m.command === 'fluidsConfig') {
            config = readFluidConfig(m.config);
            syncControls();
            ensureLoop();
        } else if (m.command === 'fluidsRoom') {
            hasRom = !!m.hasRom;
            if (hasRom && m.room) applyRoomPayload(m.room);
            else loadProceduralFallback();
            syncControls();
            ensureLoop();
        }
    });

    const onTabShown = () => {
        if (!initialized) {
            initialized = true;
            loadProceduralFallback();
            syncControls();
            post({ command: 'fluidsInit', roomId: activeRoomId });
        }
        ensureLoop();
    };

    if (typeof MutationObserver === 'function') {
        const obs = new MutationObserver(() => {
            if (isTabVisible()) onTabShown();
            else stopLoop();
        });
        obs.observe(pane, { attributes: true, attributeFilter: ['style'] });
    }

    if (initialActiveTab === 'fluids' || isTabVisible()) onTabShown();
    else {
        loadProceduralFallback();
        syncControls();
    }
}
