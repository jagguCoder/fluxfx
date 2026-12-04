import type { FXOptions, FXPlugin } from '../../core/types';

interface SlideSnapshot {
    el: HTMLElement;
    transform: string;
    opacity: string;
    zIndex: string;
    filter: string;
    pointerEvents: string;
    willChange: string;
}

interface ResolvedCarouselConfig {
    activeIndex: number;
    focused: boolean;
    wrap: boolean;
    clickToFocus: boolean;
    spread: number;
    depthScale: number;
    curve: number;
    parallax: number;
    focusOffsetX: number;
    focusScale: number;
    perspective: number;
    respectReducedMotion: boolean;
    onChange?: (detail: { index: number; focused: boolean; element: HTMLElement | null }) => void;
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

function resolveNumber(val: unknown, fallback: number): number {
    return typeof val === 'number' && !Number.isNaN(val) ? val : fallback;
}

function resolveBoolean(val: unknown, fallback: boolean): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true') return true;
        if (lower === 'false') return false;
    }
    return fallback;
}

function resolveParallax(val: unknown): number {
    if (val === false) return 0;
    if (val === true || val === undefined) return 18;
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    return 18;
}

function parseConfig(options: FXOptions, count: number): ResolvedCarouselConfig {
    const rawIdx = Math.round(resolveNumber(options.activeIndex, 0));
    const safeIdx = count > 0 ? clamp(rawIdx, 0, count - 1) : 0;
    return {
        activeIndex: safeIdx,
        focused: resolveBoolean(options.focused, false),
        wrap: resolveBoolean(options.wrap, true),
        clickToFocus: resolveBoolean(options.clickToFocus, true),
        spread: resolveNumber(options.spread, 25),
        depthScale: clamp(resolveNumber(options.depthScale, 0.22), 0.05, 0.45),
        curve: resolveNumber(options.curve, 10),
        parallax: resolveParallax(options.parallax),
        focusOffsetX: resolveNumber(options.focusOffsetX, -15),
        focusScale: clamp(resolveNumber(options.focusScale, 1.07), 0.8, 1.4),
        perspective: resolveNumber(options.perspective, 1100),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onChange: typeof options.onChange === 'function' ? options.onChange : undefined,
    };
}

function getSlides(container: HTMLElement): HTMLElement[] {
    const marked = Array.from(container.querySelectorAll<HTMLElement>('[data-fx-slide]'));
    if (marked.length > 0) return marked;
    return Array.from(container.children).filter(
        (child): child is HTMLElement =>
            child instanceof HTMLElement && !child.hasAttribute('data-fluxfx-canvas')
    );
}

/**
 * Computes shortest circular offset when wrapping is enabled.
 */
function shortestOffset(index: number, virtualActive: number, count: number, wrap: boolean): number {
    let diff = index - virtualActive;
    if (wrap && count > 2) {
        const half = count / 2;
        while (diff > half) diff -= count;
        while (diff < -half) diff += count;
    }
    return diff;
}

export const depthCarouselEffect: FXPlugin = {
    name: 'depth-carousel',
    mount(el, initialOptions) {
        const origPosition = el.style.position;
        const origPerspective = el.style.perspective;
        const origTransformStyle = el.style.transformStyle;

        if (typeof window !== 'undefined' && getComputedStyle(el).position === 'static') {
            el.style.position = 'relative';
        }

        let slides = getSlides(el);
        const snapshots = new Map<HTMLElement, SlideSnapshot>();

        const captureSlides = () => {
            slides = getSlides(el);
            for (const slide of slides) {
                if (!snapshots.has(slide)) {
                    snapshots.set(slide, {
                        el: slide,
                        transform: slide.style.transform,
                        opacity: slide.style.opacity,
                        zIndex: slide.style.zIndex,
                        filter: slide.style.filter,
                        pointerEvents: slide.style.pointerEvents,
                        willChange: slide.style.willChange,
                    });
                }
            }
        };
        captureSlides();

        let cfg = parseConfig(initialOptions, slides.length);
        el.style.perspective = `${cfg.perspective}px`;
        el.style.transformStyle = 'preserve-3d';

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        let curIndex = cfg.activeIndex;
        let targetIndex = cfg.activeIndex;
        let curFocus = cfg.focused ? 1 : 0;
        let targetFocus = cfg.focused ? 1 : 0;
        let curMouseX = 0;
        let curMouseY = 0;
        let targetMouseX = 0;
        let targetMouseY = 0;

        let isDirty = true;
        let isPaused = false;
        let wake: (() => void) | null = null;
        let dragStartX: number | null = null;
        let dragPointerId: number | null = null;
        let dragged = false;

        const applyLayout = (snapImmediate = false) => {
            if (snapImmediate || isReducedMotion) {
                curIndex = targetIndex;
                curFocus = targetFocus;
                curMouseX = targetMouseX;
                curMouseY = targetMouseY;
            }

            const count = slides.length;
            if (count === 0) return;

            for (let i = 0; i < count; i++) {
                const slide = slides[i];
                const offset = shortestOffset(i, curIndex, count, cfg.wrap);
                const absOff = Math.abs(offset);

                // Base carousel transforms
                const carouselX = offset * cfg.spread;
                const carouselScale = Math.max(0.45, 1 - absOff * cfg.depthScale);
                const carouselZ = -absOff * 160;
                const carouselRotY = clamp(-offset * cfg.curve, -32, 32);
                const carouselOpacity = absOff > 2.35 ? 0 : Math.max(0.18, 1 - absOff * 0.32);

                // Focused detail-mode transforms: center character moves left-center & scales up; others fade away
                const isActiveNearest = absOff < 0.5;
                const targetFocusX = isActiveNearest ? cfg.focusOffsetX : carouselX * 1.45;
                const targetFocusScale = isActiveNearest ? cfg.focusScale : carouselScale * 0.85;
                const targetFocusOpacity = isActiveNearest ? 1 : 0;

                const xPct = carouselX + (targetFocusX - carouselX) * curFocus;
                const scale = carouselScale + (targetFocusScale - carouselScale) * curFocus;
                const zPx = carouselZ * (1 - curFocus * 0.5);
                const rotY = carouselRotY * (1 - curFocus);
                const opacity = carouselOpacity + (targetFocusOpacity - carouselOpacity) * curFocus;

                // Depth-aware pointer parallax (foreground shifts more than background)
                const depthWeight = Math.max(0.25, 1 - absOff * 0.25);
                const px = curMouseX * cfg.parallax * depthWeight;
                const py = curMouseY * (cfg.parallax * 0.55) * depthWeight;

                const zLayer = Math.max(1, 20 - Math.round(absOff * 4));
                const blurPx = absOff > 1.2 && curFocus < 0.5 ? Math.min(2.5, (absOff - 1.2) * 1.5) : 0;

                if (!isReducedMotion) {
                    slide.style.willChange = 'transform, opacity';
                }
                slide.style.zIndex = String(zLayer);
                slide.style.opacity = opacity.toFixed(3);
                slide.style.pointerEvents = opacity < 0.08 ? 'none' : 'auto';
                slide.style.filter = blurPx > 0.1 ? `blur(${blurPx.toFixed(2)}px)` : '';
                slide.style.transform =
                    `translate3d(calc(${xPct.toFixed(2)}% + ${px.toFixed(2)}px), ${py.toFixed(2)}px, ${zPx.toFixed(1)}px) ` +
                    `rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;

                const activeFlag = i === Math.round(targetIndex) ? 'true' : 'false';
                if (slide.getAttribute('data-fx-active') !== activeFlag) {
                    slide.setAttribute('data-fx-active', activeFlag);
                }
            }
        };

        const emitChange = () => {
            const idx = clamp(Math.round(targetIndex), 0, Math.max(0, slides.length - 1));
            const activeEl = slides[idx] ?? null;
            cfg.onChange?.({ index: idx, focused: targetFocus > 0.5, element: activeEl });
            el.dispatchEvent(
                new CustomEvent('fluxfx:change', {
                    bubbles: true,
                    detail: { index: idx, focused: targetFocus > 0.5, element: activeEl },
                })
            );
        };

        const setTargetIndex = (nextIdx: number, nextFocused?: boolean) => {
            const count = slides.length;
            if (count === 0) return;

            let normalized = nextIdx;
            if (cfg.wrap) {
                normalized = ((nextIdx % count) + count) % count;
            } else {
                normalized = clamp(nextIdx, 0, count - 1);
            }

            const prevIdx = targetIndex;
            const prevFocus = targetFocus;

            // Keep shortest rotational direction on curIndex when wrapping across ends
            if (cfg.wrap && count > 2) {
                const diff = shortestOffset(normalized, curIndex, count, true);
                targetIndex = curIndex + diff;
                // Snap modularly once settled, or store modular target separately:
                // Actually keeping modular index in [0..count-1] works directly because shortestOffset handles wrap!
                targetIndex = normalized;
            } else {
                targetIndex = normalized;
            }

            if (typeof nextFocused === 'boolean') {
                targetFocus = nextFocused ? 1 : 0;
            }

            if (targetIndex !== prevIdx || targetFocus !== prevFocus) {
                emitChange();
            }

            isDirty = true;
            if (isReducedMotion) {
                applyLayout(true);
                isDirty = false;
            } else if (!isPaused) {
                wake?.();
            }
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion) return;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            targetMouseX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
            targetMouseY = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);

            if (dragStartX !== null && dragPointerId === e.pointerId) {
                if (Math.abs(e.clientX - dragStartX) > 22) {
                    dragged = true;
                }
            }

            isDirty = true;
            wake?.();
        };

        const onPointerLeave = () => {
            if (isReducedMotion) return;
            targetMouseX = 0;
            targetMouseY = 0;
            isDirty = true;
            if (!isPaused) wake?.();
        };

        const onPointerDown = (e: PointerEvent) => {
            if (isPaused || e.button !== 0) return;
            dragStartX = e.clientX;
            dragPointerId = e.pointerId;
            dragged = false;
        };

        const onPointerUp = (e: PointerEvent) => {
            if (dragStartX === null || dragPointerId !== e.pointerId) return;
            const dx = e.clientX - dragStartX;
            dragStartX = null;
            dragPointerId = null;

            if (Math.abs(dx) > 48 && targetFocus < 0.5) {
                const step = dx < 0 ? 1 : -1;
                setTargetIndex(targetIndex + step);
            }
        };

        const onClick = (e: MouseEvent) => {
            if (isPaused) return;
            if (dragged) {
                dragged = false;
                return;
            }
            const target = e.target as HTMLElement | null;
            if (!target) return;

            if (target.closest('[data-fx-prev]')) {
                setTargetIndex(targetIndex - 1, false);
                return;
            }
            if (target.closest('[data-fx-next]')) {
                setTargetIndex(targetIndex + 1, false);
                return;
            }

            for (let i = 0; i < slides.length; i++) {
                if (slides[i] === target || slides[i].contains(target)) {
                    if (i !== Math.round(targetIndex)) {
                        setTargetIndex(i, false);
                    } else if (cfg.clickToFocus) {
                        setTargetIndex(i, targetFocus < 0.5);
                    }
                    return;
                }
            }
        };

        const onReducedMotionChange = (e: MediaQueryListEvent) => {
            isReducedMotion = cfg.respectReducedMotion && e.matches;
            if (isReducedMotion) {
                applyLayout(true);
                isDirty = false;
            }
            wake?.();
        };

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', onReducedMotionChange);
        }

        el.addEventListener('pointermove', onPointerMove, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        window.addEventListener('pointerup', onPointerUp, { passive: true });
        el.addEventListener('click', onClick);

        applyLayout(true);
        isDirty = false;

        return {
            update(_time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;

                const dt = Math.min(delta, 0.05);
                const ease = 1 - Math.exp(-10.5 * dt);
                const pEase = 1 - Math.exp(-8.0 * dt);

                const diff = shortestOffset(targetIndex, curIndex, slides.length, cfg.wrap);
                curIndex += diff * ease;
                if (cfg.wrap && slides.length > 0) {
                    curIndex = ((curIndex % slides.length) + slides.length) % slides.length;
                }

                curFocus += (targetFocus - curFocus) * ease;
                curMouseX += (targetMouseX - curMouseX) * pEase;
                curMouseY += (targetMouseY - curMouseY) * pEase;

                applyLayout(false);

                const settledIdx = Math.abs(shortestOffset(targetIndex, curIndex, slides.length, cfg.wrap)) < 0.002;
                const settledFocus = Math.abs(targetFocus - curFocus) < 0.003;
                const settledMouse =
                    Math.abs(targetMouseX - curMouseX) < 0.003 &&
                    Math.abs(targetMouseY - curMouseY) < 0.003;

                if (settledIdx && settledFocus && settledMouse) {
                    applyLayout(true);
                    isDirty = false;
                }
            },
            setOptions(next) {
                captureSlides();
                const prevCfg = cfg;
                cfg = parseConfig(next, slides.length);
                if (cfg.perspective !== prevCfg.perspective) {
                    el.style.perspective = `${cfg.perspective}px`;
                }
                const nextFocused = next.focused !== undefined ? cfg.focused : targetFocus > 0.5;
                const nextIdx = next.activeIndex !== undefined ? cfg.activeIndex : targetIndex;

                const changed =
                    Math.round(nextIdx) !== Math.round(targetIndex) ||
                    nextFocused !== (targetFocus > 0.5);

                targetIndex = nextIdx;
                targetFocus = nextFocused ? 1 : 0;

                if (changed) {
                    emitChange();
                }

                isDirty = true;
                if (isReducedMotion) {
                    applyLayout(true);
                    isDirty = false;
                } else if (!isPaused) {
                    wake?.();
                }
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
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
                }
                el.removeEventListener('pointermove', onPointerMove);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('pointerdown', onPointerDown);
                window.removeEventListener('pointerup', onPointerUp);
                el.removeEventListener('click', onClick);

                snapshots.forEach((snap) => {
                    snap.el.style.transform = snap.transform;
                    snap.el.style.opacity = snap.opacity;
                    snap.el.style.zIndex = snap.zIndex;
                    snap.el.style.filter = snap.filter;
                    snap.el.style.pointerEvents = snap.pointerEvents;
                    snap.el.style.willChange = snap.willChange;
                    snap.el.removeAttribute('data-fx-active');
                });
                snapshots.clear();

                el.style.position = origPosition;
                el.style.perspective = origPerspective;
                el.style.transformStyle = origTransformStyle;
            },
        };
    },
};
