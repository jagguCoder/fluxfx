import type { FXOptions } from '../../core/types';

export function domNum(options: FXOptions, key: string, fallback: number): number {
    const raw = options[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '') {
        const n = Number(raw);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

export function domBool(options: FXOptions, key: string, fallback: boolean): boolean {
    const raw = options[key];
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
        const v = raw.trim().toLowerCase();
        if (v === 'true' || v === '1') return true;
        if (v === 'false' || v === '0') return false;
    }
    return fallback;
}

export function domStr(options: FXOptions, key: string, fallback: string): string {
    const raw = options[key];
    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : fallback;
}

export interface RectCache {
    left: number;
    top: number;
    width: number;
    height: number;
}

/** Creates a rect reader that only touches layout when invalidated. */
export function createRectCache(el: HTMLElement) {
    let rect: RectCache | null = null;
    let dirty = true;
    const ro =
        typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(() => {
                  dirty = true;
              })
            : null;
    ro?.observe(el);
    const invalidate = () => {
        dirty = true;
    };
    const read = (): RectCache => {
        if (!rect || dirty) {
            const r = el.getBoundingClientRect();
            rect = { left: r.left, top: r.top, width: r.width, height: r.height };
            dirty = false;
        }
        return rect;
    };
    const disconnect = () => {
        ro?.disconnect();
    };
    return { read, invalidate, disconnect };
}

export function watchScroll(cb: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    window.addEventListener('scroll', cb, { passive: true });
    return () => window.removeEventListener('scroll', cb);
}

export function watchResize(cb: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    window.addEventListener('resize', cb, { passive: true });
    return () => window.removeEventListener('resize', cb);
}

export function reducedMotionQuery(): MediaQueryList | null {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
    return window.matchMedia('(prefers-reduced-motion: reduce)');
}

export function shouldReduceMotion(options: FXOptions): boolean {
    const respect = domBool(options, 'respectReducedMotion', true);
    return respect && (reducedMotionQuery()?.matches ?? false);
}

/** Snapshot of inline styles for lossless destroy(). */
export function snapshotStyles(el: HTMLElement, props: string[]): () => void {
    const prev = props.map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)] as const);
    return () => {
        for (const [prop, value, priority] of prev) {
            if (value) el.style.setProperty(prop, value, priority);
            else el.style.removeProperty(prop);
        }
    };
}

export function clamp(v: number, min: number, max: number): number {
    return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
    return clamp(v, 0, 1);
}

export function easeOutCubic(t: number): number {
    const p = clamp01(t);
    return 1 - Math.pow(1 - p, 3);
}

export function easeInOutCubic(t: number): number {
    const p = clamp01(t);
    return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}
