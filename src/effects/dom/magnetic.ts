import type { FXOptions, FXPlugin } from '../../core/types';

interface CachedRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export const magneticEffect: FXPlugin = {
    name: 'magnetic',
    mount(el, options) {
        let strength = typeof options.strength === 'number' ? options.strength : 0.35;
        const respectReducedMotion = options.respectReducedMotion ?? true;
        const origTransform = el.style.transform;
        const origWillChange = el.style.willChange;

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        if (!isReducedMotion) {
            el.style.willChange = 'transform';
        }

        let targetX = 0;
        let targetY = 0;
        let curX = 0;
        let curY = 0;
        let isDirty = false;
        let isPaused = false;
        let wake: (() => void) | null = null;

        let cachedRect: CachedRect | null = null;
        let rectDirty = true;

        const invalidateRect = () => {
            rectDirty = true;
        };

        const refreshRect = () => {
            const r = el.getBoundingClientRect();
            cachedRect = {
                left: r.left - curX,
                top: r.top - curY,
                width: r.width,
                height: r.height,
            };
            rectDirty = false;
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            const next = respectReducedMotion && e.matches;
            if (isReducedMotion === next) return;
            isReducedMotion = next;
            if (isReducedMotion) {
                targetX = 0;
                targetY = 0;
                curX = 0;
                curY = 0;
                isDirty = false;
                el.style.transform = origTransform;
                el.style.willChange = origWillChange;
            } else {
                el.style.willChange = 'transform';
                rectDirty = true;
            }
            wake?.();
        };

        const onPointerEnter = () => {
            rectDirty = true;
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion || e.pointerType === 'touch') return;
            if (rectDirty || !cachedRect) {
                refreshRect();
            }
            if (!cachedRect || cachedRect.width <= 0 || cachedRect.height <= 0) return;

            const cx = cachedRect.left + cachedRect.width * 0.5;
            const cy = cachedRect.top + cachedRect.height * 0.5;
            targetX = (e.clientX - cx) * strength;
            targetY = (e.clientY - cy) * strength;
            isDirty = true;
            wake?.();
        };

        const onPointerLeave = () => {
            if (isReducedMotion) return;
            targetX = 0;
            targetY = 0;
            if (Math.abs(curX) > 0.01 || Math.abs(curY) > 0.01) {
                isDirty = true;
                if (!isPaused) wake?.();
            }
        };

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(invalidateRect);
            resizeObserver.observe(el);
        }

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
        }

        el.addEventListener('pointerenter', onPointerEnter, { passive: true });
        el.addEventListener('pointermove', onPointerMove, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        window.addEventListener('resize', invalidateRect, { passive: true });
        window.addEventListener('scroll', invalidateRect, { passive: true, capture: true });

        return {
            update(_time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;

                const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0.016, 0.001), 0.05);
                const ease = 1 - Math.exp(-10 * dt);
                curX += (targetX - curX) * ease;
                curY += (targetY - curY) * ease;

                if (Math.abs(targetX - curX) < 0.05 && Math.abs(targetY - curY) < 0.05) {
                    curX = targetX;
                    curY = targetY;
                    isDirty = false;
                    el.style.transform =
                        targetX === 0 && targetY === 0
                            ? origTransform
                            : `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
                    return;
                }

                el.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
            },
            setOptions(next: FXOptions) {
                if (typeof next.strength === 'number') strength = next.strength;
                isDirty = true;
                wake?.();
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
                rectDirty = true;
                if (isDirty && !isReducedMotion) wake?.();
            },
            destroy() {
                wake = null;
                isDirty = false;
                cachedRect = null;
                resizeObserver?.disconnect();
                resizeObserver = null;
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }
                el.removeEventListener('pointerenter', onPointerEnter);
                el.removeEventListener('pointermove', onPointerMove);
                el.removeEventListener('pointerleave', onPointerLeave);
                window.removeEventListener('resize', invalidateRect);
                window.removeEventListener('scroll', invalidateRect, true);
                el.style.transform = origTransform;
                el.style.willChange = origWillChange;
            },
        };
    },
};
