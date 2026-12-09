// Ownership: World tab canvas pan, drag, hover, Mac trackpad pinch-zoom, and two-finger scroll handling.
// Bundled with world-tab.dom.ts; mirrors src/core/map-editor/shell/zoom-pan.js gesture math.

export interface CanvasTransform {
    tx: number;
    ty: number;
    scale: number;
}

export interface WorldCanvasInputOptions {
    elWrap: HTMLElement;
    elSvg: SVGSVGElement;
    elViewport: Element;
    getTransform: () => CanvasTransform;
    setTransform: (next: CanvasTransform) => void;
    getZoomBounds: () => { min: number; max: number };
    getHasFocus: () => boolean;
    clearHover: () => void;
    onPanChange: () => void;
    onZoomChange: () => void;
    onResize: () => void;
}

export interface WorldCanvasInputHandle {
    zoomByCenter: (factor: number) => void;
    consumeCanvasDrag: () => boolean;
}

interface SafariGestureEvent extends Event {
    scale: number;
    clientX: number;
    clientY: number;
}

export function bindWorldCanvasInput(opts: WorldCanvasInputOptions): WorldCanvasInputHandle {
    const { elWrap, elSvg, elViewport } = opts;
    let dragging = false;
    let moved = false;
    let downX = 0;
    let downY = 0;
    let dragX = 0;
    let dragY = 0;
    let movedTimer: ReturnType<typeof setTimeout> | null = null;
    let gestureBaseScale = 1;

    function zoomAt(nextScale: number, mx: number, my: number): void {
        const bounds = opts.getZoomBounds();
        const cur = opts.getTransform();
        const s = Math.max(bounds.min, Math.min(bounds.max, nextScale));
        const tx = mx - ((mx - cur.tx) / cur.scale) * s;
        const ty = my - ((my - cur.ty) / cur.scale) * s;
        opts.setTransform({ tx, ty, scale: s });
        opts.onZoomChange();
    }

    elWrap.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const tgt = e.target as Element | null;
        if (tgt?.closest('#wld-zoom-pill, #wld-hud, #wld-filters, button, select, input, label, a')) return;
        opts.clearHover();
        if (movedTimer !== null) { clearTimeout(movedTimer); movedTimer = null; }
        dragging = true;
        moved = false;
        downX = dragX = e.clientX;
        downY = dragY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - dragX;
        const dy = e.clientY - dragY;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
        dragX = e.clientX;
        dragY = e.clientY;
        const cur = opts.getTransform();
        opts.setTransform({ tx: cur.tx + dx, ty: cur.ty + dy, scale: cur.scale });
        opts.onPanChange();
    });

    window.addEventListener('pointerup', () => {
        dragging = false;
        if (moved) movedTimer = setTimeout(() => { moved = false; movedTimer = null; }, 0);
    });

    // Trackpad pinch arrives as wheel with ctrlKey (or metaKey+scroll), while plain wheel/two-finger pans 2D.
    elWrap.addEventListener('wheel', (e) => {
        if ((e.target as Element | null)?.closest('#wld-filters')) return;
        e.preventDefault();
        const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        if (e.ctrlKey || e.metaKey) {
            const rect = elWrap.getBoundingClientRect();
            const dy = Math.max(-120, Math.min(120, e.deltaY * k));
            const cur = opts.getTransform();
            zoomAt(cur.scale * Math.exp(-dy * 0.01), e.clientX - rect.left, e.clientY - rect.top);
            return;
        }
        const cur = opts.getTransform();
        opts.setTransform({ tx: cur.tx - e.deltaX * k, ty: cur.ty - e.deltaY * k, scale: cur.scale });
        opts.onPanChange();
    }, { passive: false });

    // Safari native trackpad gesture events (when standalone HTML is opened outside VS Code/Chromium).
    elWrap.addEventListener('gesturestart', ((e: SafariGestureEvent) => {
        e.preventDefault();
        gestureBaseScale = opts.getTransform().scale;
    }) as EventListener, { passive: false });
    elWrap.addEventListener('gesturechange', ((e: SafariGestureEvent) => {
        e.preventDefault();
        const rect = elWrap.getBoundingClientRect();
        zoomAt(gestureBaseScale * e.scale, e.clientX - rect.left, e.clientY - rect.top);
    }) as EventListener, { passive: false });

    elSvg.addEventListener('pointerover', (e) => {
        if (dragging || opts.getHasFocus()) return;
        const target = e.target as Element | null;
        const node = target?.closest<HTMLElement>('[data-wld-node]');
        if (node) {
            const id = node.dataset.wldNode!;
            opts.clearHover();
            elViewport.classList.add('wld-hovering');
            node.classList.add('wld-hlit');
            elViewport.querySelectorAll<HTMLElement>(`[data-src="${id}"], [data-dst="${id}"]`).forEach((el) => {
                el.classList.add('wld-hlit');
                const peer = el.dataset.src === id ? el.dataset.dst : el.dataset.src;
                if (peer) elViewport.querySelector(`[data-wld-node="${peer}"]`)?.classList.add('wld-hlit');
            });
            return;
        }
        const chainEl = target?.closest<HTMLElement>('[data-wld-chain]');
        if (chainEl) {
            const cid = chainEl.dataset.wldChain!;
            const src = chainEl.dataset.src;
            const dst = chainEl.dataset.dst;
            opts.clearHover();
            elViewport.classList.add('wld-hovering');
            elViewport.querySelectorAll<HTMLElement>(`[data-wld-chain="${cid}"]`).forEach((el) => el.classList.add('wld-hlit'));
            if (src) elViewport.querySelector(`[data-wld-node="${src}"]`)?.classList.add('wld-hlit');
            if (dst) elViewport.querySelector(`[data-wld-node="${dst}"]`)?.classList.add('wld-hlit');
            return;
        }
        opts.clearHover();
    });
    elSvg.addEventListener('pointerleave', opts.clearHover);

    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => {
            const w = elWrap.clientWidth;
            const h = elWrap.clientHeight;
            if (!w || !h) return;
            elSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
            opts.onResize();
        }).observe(elWrap);
    }

    return {
        zoomByCenter(factor: number) {
            const vw = elWrap.clientWidth || 900;
            const vh = elWrap.clientHeight || 580;
            zoomAt(opts.getTransform().scale * factor, vw / 2, vh / 2);
        },
        consumeCanvasDrag() {
            if (!moved) return false;
            moved = false;
            return true;
        },
    };
}
