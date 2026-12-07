import type { CardRevealOptions, FXOptions, FXPlugin } from '../../core/types';

function toNum(v: unknown, fallback: number): number {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

function toBool(v: unknown, fallback: boolean): boolean {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (s === 'true' || s === '1' || s === '') return true;
        if (s === 'false' || s === '0') return false;
    }
    return fallback;
}

function toTrigger(v: unknown, fallback: 'auto' | 'hover' | 'click'): 'auto' | 'hover' | 'click' {
    if (v === 'auto' || v === 'hover' || v === 'click') return v;
    return fallback;
}

export const cardRevealEffect: FXPlugin = {
    name: 'card-reveal',
    mount(el, rawOptions) {
        const opts = rawOptions as CardRevealOptions;

        let speed = Math.max(0.25, toNum(opts.speed, 1.0));
        let mediaScale = Math.max(1.0, Math.min(1.25, toNum(opts.mediaScale, 1.05)));
        let fadeHidden = toBool(opts.fadeHidden, true);
        let trigger = toTrigger(opts.trigger, 'auto');
        const respectReducedMotion = toBool(rawOptions.respectReducedMotion, true);

        const panel =
            el.querySelector<HTMLElement>('[data-fx-reveal-panel]') ||
            (el.lastElementChild instanceof HTMLElement ? el.lastElementChild : null);
        const hidden =
            (panel ? panel.querySelector<HTMLElement>('[data-fx-reveal-hidden]') : null) ||
            el.querySelector<HTMLElement>('[data-fx-reveal-hidden]');
        const media = el.querySelector<HTMLElement>('[data-fx-reveal-media]');

        const origOverflow = el.style.overflow;
        const origPanelTransform = panel?.style.transform ?? '';
        const origPanelWillChange = panel?.style.willChange ?? '';
        const origHiddenOpacity = hidden?.style.opacity ?? '';
        const origHiddenPointer = hidden?.style.pointerEvents ?? '';
        const origMediaTransform = media?.style.transform ?? '';
        const origMediaWillChange = media?.style.willChange ?? '';

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        el.style.overflow = 'hidden';
        if (panel && !isReducedMotion) panel.style.willChange = 'transform';
        if (media && !isReducedMotion) media.style.willChange = 'transform';

        let hiddenHeight = 0;
        let target = 0;
        let progress = 0;
        let isOpen = false;
        let isDirty = false;
        let isPaused = false;
        let lastTouchTime = 0;
        let wake: (() => void) | null = null;

        const measureHidden = () => {
            if (!hidden) {
                hiddenHeight = 0;
                return;
            }
            const cs = window.getComputedStyle(hidden);
            const mt = parseFloat(cs.marginTop) || 0;
            const mb = parseFloat(cs.marginBottom) || 0;
            hiddenHeight = Math.max(0, hidden.offsetHeight + mt + mb);
        };

        const render = () => {
            const p = progress;
            el.style.setProperty('--fx-reveal-progress', p.toFixed(3));
            el.dataset.fxRevealed = p > 0.5 ? 'true' : 'false';

            if (panel) {
                const offsetY = (1 - p) * hiddenHeight;
                panel.style.transform = `translate3d(0, ${offsetY.toFixed(2)}px, 0)`;
            }

            if (hidden) {
                if (fadeHidden) {
                    const op = Math.max(0, Math.min(1, (p - 0.12) / 0.88));
                    hidden.style.opacity = op.toFixed(3);
                } else {
                    hidden.style.opacity = '1';
                }
                hidden.style.pointerEvents = p > 0.6 ? 'auto' : 'none';
            }

            if (media) {
                const sc = 1 + (mediaScale - 1) * p;
                media.style.transform = `translate3d(0, 0, 0) scale(${sc.toFixed(4)})`;
            }
        };

        const setOpen = (nextOpen: boolean) => {
            if (isOpen === nextOpen && target === (nextOpen ? 1 : 0)) return;
            isOpen = nextOpen;
            target = nextOpen ? 1 : 0;

            if (isReducedMotion) {
                progress = target;
                isDirty = false;
                render();
                return;
            }

            isDirty = true;
            if (!isPaused) wake?.();
        };

        const onPointerEnter = (e: PointerEvent) => {
            if (trigger === 'click') return;
            if (e.pointerType === 'touch' || Date.now() - lastTouchTime < 500) return;
            measureHidden();
            setOpen(true);
        };

        const onPointerLeave = (e: PointerEvent) => {
            if (trigger === 'click') return;
            if (e.pointerType === 'touch' || Date.now() - lastTouchTime < 500) return;
            if (el.contains(document.activeElement)) return;
            setOpen(false);
        };

        const onPointerDown = (e: PointerEvent) => {
            if (e.pointerType === 'touch') {
                lastTouchTime = Date.now();
            }
        };

        const onClick = (e: MouseEvent) => {
            const isTouch = Date.now() - lastTouchTime < 600;
            if (trigger === 'hover') return;
            if (trigger === 'auto' && !isTouch) return;

            const clickedNode = e.target as Node | null;
            const clickedInsideHidden =
                hidden && clickedNode ? hidden.contains(clickedNode) : false;

            if (isOpen && clickedInsideHidden) {
                return;
            }
            measureHidden();
            setOpen(!isOpen);
        };

        const onDocPointerDown = (e: PointerEvent) => {
            if (!isOpen) return;
            const targetNode = e.target as Node | null;
            if (targetNode && !el.contains(targetNode)) {
                setOpen(false);
            }
        };

        const onFocusIn = () => {
            measureHidden();
            setOpen(true);
        };

        const onFocusOut = (e: FocusEvent) => {
            const nextFocused = e.relatedTarget as Node | null;
            if (nextFocused && el.contains(nextFocused)) return;
            setOpen(false);
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            isReducedMotion = respectReducedMotion && e.matches;
            if (isReducedMotion) {
                progress = target;
                isDirty = false;
                render();
            }
        };

        measureHidden();
        render();

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
                measureHidden();
                render();
            });
            resizeObserver.observe(el);
            if (hidden) resizeObserver.observe(hidden);
        }

        el.addEventListener('pointerenter', onPointerEnter, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        el.addEventListener('click', onClick);
        el.addEventListener('focusin', onFocusIn);
        el.addEventListener('focusout', onFocusOut);
        document.addEventListener('pointerdown', onDocPointerDown, { passive: true });

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
        }

        return {
            update(_time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;

                const ease = 1 - Math.exp(-12 * speed * delta);
                progress += (target - progress) * ease;

                if (Math.abs(target - progress) < 0.002) {
                    progress = target;
                    isDirty = false;
                }

                render();
            },
            setOptions(next: FXOptions) {
                if ('speed' in next) speed = Math.max(0.25, toNum(next.speed, speed));
                if ('mediaScale' in next) mediaScale = Math.max(1.0, Math.min(1.25, toNum(next.mediaScale, mediaScale)));
                if ('fadeHidden' in next) fadeHidden = toBool(next.fadeHidden, fadeHidden);
                if ('trigger' in next) trigger = toTrigger(next.trigger, trigger);
                measureHidden();
                render();
            },
            isIdle() {
                return !isDirty || isPaused || isReducedMotion;
            },
            onWake(cb) {
                wake = cb;
            },
            pause() {
                isPaused = true;
            },
            resume() {
                isPaused = false;
                if (isDirty && !isReducedMotion) wake?.();
            },
            destroy() {
                wake = null;
                isDirty = false;
                resizeObserver?.disconnect();
                resizeObserver = null;
                el.removeEventListener('pointerenter', onPointerEnter);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('click', onClick);
                el.removeEventListener('focusin', onFocusIn);
                el.removeEventListener('focusout', onFocusOut);
                document.removeEventListener('pointerdown', onDocPointerDown);
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }
                el.style.overflow = origOverflow;
                el.style.removeProperty('--fx-reveal-progress');
                delete el.dataset.fxRevealed;
                if (panel) {
                    panel.style.transform = origPanelTransform;
                    panel.style.willChange = origPanelWillChange;
                }
                if (hidden) {
                    hidden.style.opacity = origHiddenOpacity;
                    hidden.style.pointerEvents = origHiddenPointer;
                }
                if (media) {
                    media.style.transform = origMediaTransform;
                    media.style.willChange = origMediaWillChange;
                }
            },
        };
    },
};
