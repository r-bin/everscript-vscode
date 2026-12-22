// Ownership: two parts of the Party tab's page that know nothing of a party: the toast that reports a build, and the
// draggable borders of the side bars.

import { esc } from './party-view.dom';

const TOAST_MS = 4500;

export interface Toast { show(title: string, detail: string, kind: 'ok' | 'info' | 'err', fullPath?: string): void; hide(): void; readonly visible: boolean }

/** A message over the page's lower right corner; a good one leaves by itself, unless the pointer rests on it. */
export function createToast(el: HTMLElement): Toast {
    let timer = 0, leaves = false;
    const arm = () => { clearTimeout(timer); if (leaves) timer = window.setTimeout(hide, TOAST_MS); };
    function hide(): void {
        clearTimeout(timer);
        leaves = false;
        el.hidden = true;
        el.innerHTML = '';
        el.className = 'pty-toast';
        el.removeAttribute('title');
    }
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', arm);
    return {
        hide,
        get visible() { return !el.hidden; },
        show(title, detail, kind, fullPath = '') {
            leaves = kind === 'ok';
            el.className = 'pty-toast' + (kind === 'err' ? ' is-err' : kind === 'info' ? ' is-info' : '');
            if (fullPath) el.title = fullPath; else el.removeAttribute('title');
            el.innerHTML = `<div class="pty-toast-body"><div class="pty-toast-title">${esc(title)}</div>` +
                (detail ? `<div class="pty-toast-detail">${esc(detail)}</div>` : '') +
                '</div><button type="button" class="pty-mini-btn pty-toast-close" id="pty-status-close" aria-label="Dismiss" title="Dismiss">✕</button>';
            el.hidden = false;
            arm();
        },
    };
}

export interface BarWidth { min: number; max: number; start: number }

/** Lets `handle` size the bar on its `side` of `body` (drag, arrow keys, double-click for the start width) through the CSS variable `name` on `pane`. */
export function bindSplitter(handle: HTMLElement, side: 'left' | 'right', name: string, width: BarWidth, pane: HTMLElement, body: HTMLElement): void {
    let now = width.start;
    const set = (w: number) => {
        now = Math.max(width.min, Math.min(width.max, w));
        pane.style.setProperty(name, now + 'px');
    };
    handle.addEventListener('pointerdown', (ev) => { handle.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    handle.addEventListener('pointermove', (ev) => {
        if (!handle.hasPointerCapture(ev.pointerId)) return;
        const rect = body.getBoundingClientRect();
        set(side === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX);
    });
    handle.addEventListener('dblclick', () => set(width.start));
    handle.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        ev.preventDefault();
        set(now + ((ev.key === 'ArrowRight') === (side === 'left') ? 16 : -16));
    });
}
