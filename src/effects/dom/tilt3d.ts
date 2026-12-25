import type { FXOptions, FXPlugin } from '../../core/types';

interface CachedRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export const tilt3dEffect: FXPlugin = {
    name: 'tilt-3d',
    mount(el, options) {
        let maxTilt = typeof options.maxTilt === 'number' ? options.maxTilt : 12;
        let scale = typeof options.scale === 'number' ? options.scale : 1.03;
        let perspective = typeof options.perspective === 'number' ? options.perspective : 900;
        let enableGlare = options.glare !== false;
        let currentGlareColor =
            typeof options.glareColor === 'string' && options.glareColor.trim()
                ? options.glareColor.trim()
                : 'var(--flux-glare-color, rgba(255,255,255,0.22))';
        const respectReducedMotion = options.respectReducedMotion ?? true;

        const origTransform = el.style.transform;
        const origPosition = el.style.position;
        const origOverflow = el.style.overflow;
        const origWillChange = el.style.willChange;

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        if (!isReducedMotion) {
            el.style.willChange = 'transform';
        }

        let glareEl: HTMLDivElement | null = null;
        if (enableGlare) {
            if (getComputedStyle(el).position === 'static') {
                el.style.position = 'relative';
            }
            el.style.overflow = 'hidden';

            glareEl = document.createElement('div');
            Object.assign(glareEl.style, {
                position: 'absolute',
                inset: '0',
                pointerEvents: 'none',
                borderRadius: 'inherit',
                opacity: '0',
                transition: 'opacity 0.25s ease',
                zIndex: '2',
            });
            el.appendChild(glareEl);
        }

        let targetRx = 0;
        let targetRy = 0;
        let targetScale = 1;
        let curRx = 0;
        let curRy = 0;
        let curScale = 1;
        let mouseX = 50;
        let mouseY = 50;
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
                left: r.left,
                top: r.top,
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
                targetRx = 0;
                targetRy = 0;
                targetScale = 1;
                curRx = 0;
                curRy = 0;
                curScale = 1;
                isDirty = false;
                if (glareEl) glareEl.style.opacity = '0';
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

            const px = (e.clientX - cachedRect.left) / cachedRect.width;
            const py = (e.clientY - cachedRect.top) / cachedRect.height;

            targetRx = (0.5 - py) * maxTilt * 2;
            targetRy = (px - 0.5) * maxTilt * 2;
            targetScale = scale;
            mouseX = px * 100;
            mouseY = py * 100;
            isDirty = true;

            if (glareEl) glareEl.style.opacity = '1';
            wake?.();
        };

        const onPointerLeave = () => {
            if (isReducedMotion) return;
            targetRx = 0;
            targetRy = 0;
            targetScale = 1;
            if (glareEl) glareEl.style.opacity = '0';

            if (
                Math.abs(curRx) > 0.01 ||
                Math.abs(curRy) > 0.01 ||
                Math.abs(curScale - 1) > 0.001
            ) {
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
                const ease = 1 - Math.exp(-12 * dt);
                curRx += (targetRx - curRx) * ease;
                curRy += (targetRy - curRy) * ease;
                curScale += (targetScale - curScale) * ease;

                if (glareEl) {
                    glareEl.style.background = `radial-gradient(circle at ${mouseX.toFixed(1)}% ${mouseY.toFixed(1)}%, ${currentGlareColor}, transparent 60%)`;
                }

                if (
                    Math.abs(targetRx - curRx) < 0.02 &&
                    Math.abs(targetRy - curRy) < 0.02 &&
                    Math.abs(targetScale - curScale) < 0.001
                ) {
                    curRx = targetRx;
                    curRy = targetRy;
                    curScale = targetScale;
                    isDirty = false;
                    el.style.transform =
                        targetScale === 1 && targetRx === 0 && targetRy === 0
                            ? origTransform
                            : `perspective(${perspective}px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) scale3d(${curScale.toFixed(3)}, ${curScale.toFixed(3)}, 1)`;
                    return;
                }

                el.style.transform = `perspective(${perspective}px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) scale3d(${curScale.toFixed(3)}, ${curScale.toFixed(3)}, 1)`;
            },
            setOptions(next: FXOptions) {
                if (typeof next.maxTilt === 'number') maxTilt = next.maxTilt;
                if (typeof next.scale === 'number') scale = next.scale;
                if (typeof next.perspective === 'number') perspective = next.perspective;
                if (typeof next.glareColor === 'string' && next.glareColor.trim()) {
                    currentGlareColor = next.glareColor.trim();
                }
                if (typeof next.glare === 'boolean') {
                    enableGlare = next.glare;
                    if (!enableGlare && glareEl) {
                        glareEl.remove();
                        glareEl = null;
                    } else if (enableGlare && !glareEl) {
                        if (getComputedStyle(el).position === 'static') {
                            el.style.position = 'relative';
                        }
                        el.style.overflow = 'hidden';
                        glareEl = document.createElement('div');
                        Object.assign(glareEl.style, {
                            position: 'absolute',
                            inset: '0',
                            pointerEvents: 'none',
                            borderRadius: 'inherit',
                            opacity: '0',
                            transition: 'opacity 0.25s ease',
                            zIndex: '2',
                        });
                        el.appendChild(glareEl);
                    }
                }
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
                glareEl?.remove();
                el.style.transform = origTransform;
                el.style.position = origPosition;
                el.style.overflow = origOverflow;
                el.style.willChange = origWillChange;
            },
        };
    },
};
