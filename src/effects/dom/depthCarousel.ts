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
    draggable: boolean;
    keyboard: boolean;
    wheel: boolean;
    spread: number;
    depthScale: number;
    curve: number;
    parallax: number;
    focusOffsetX: number;
    focusScale: number;
    perspective: number;
    inactiveOpacity: number;
    inactiveBlur: number;
    autoplay: boolean;
    autoplayDelay: number;
    pauseOnHover: boolean;
    respectReducedMotion: boolean;
    onChange?: (detail: { index: number; focused: boolean; element: HTMLElement | null }) => void;
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

function resolveNumber(val: unknown, fallback: number): number {
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
        const parsed = Number(val);
        if (!Number.isNaN(parsed)) return parsed;
    }
    return fallback;
}

function resolveBoolean(val: unknown, fallback: boolean): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true' || lower === '1' || lower === 'yes') return true;
        if (lower === 'false' || lower === '0' || lower === 'no') return false;
    }
    return fallback;
}

function resolveParallax(val: unknown): number {
    if (val === undefined || val === false || val === 'false') return 0;
    if (val === true || val === 'true') return 16;
    const n = resolveNumber(val, 0);
    return clamp(n, 0, 60);
}

function parseConfig(options: FXOptions, count: number): ResolvedCarouselConfig {
    const rawIdx = Math.round(resolveNumber(options.activeIndex, 0));
    const safeIdx = count > 0 ? clamp(rawIdx, 0, count - 1) : 0;
    return {
        activeIndex: safeIdx,
        focused: resolveBoolean(options.focused, false),
        wrap: resolveBoolean(options.wrap, true),
        clickToFocus: resolveBoolean(options.clickToFocus, true),
        draggable: resolveBoolean(options.draggable, true),
        keyboard: resolveBoolean(options.keyboard, true),
        wheel: resolveBoolean(options.wheel, true),
        spread: resolveNumber(options.spread, 25),
        depthScale: clamp(resolveNumber(options.depthScale, 0.22), 0.05, 0.45),
        curve: resolveNumber(options.curve, 10),
        parallax: resolveParallax(options.parallax),
        focusOffsetX: resolveNumber(options.focusOffsetX, -15),
        focusScale: clamp(resolveNumber(options.focusScale, 1.07), 0.8, 1.4),
        perspective: resolveNumber(options.perspective, 1100),
        inactiveOpacity: clamp(resolveNumber(options.inactiveOpacity, 0.68), 0.05, 1),
        inactiveBlur: clamp(resolveNumber(options.inactiveBlur, 1.5), 0, 10),
        autoplay: resolveBoolean(options.autoplay, false),
        autoplayDelay: clamp(resolveNumber(options.autoplayDelay, 4000), 1200, 20000),
        pauseOnHover: resolveBoolean(options.pauseOnHover, true),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onChange: typeof options.onChange === 'function' ? options.onChange : undefined,
    };
}

const DC_STYLE_ID = 'fluxfx-depth-carousel-base-styles';

function ensureCarouselStyles(): void {
    if (typeof document === 'undefined' || document.getElementById(DC_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = DC_STYLE_ID;
    style.textContent = [
        '.flux-dc-host{display:grid !important;place-items:center !important;position:relative;overflow:var(--fxp-dc-overflow,hidden);touch-action:pan-y;user-select:none;-webkit-user-select:none;}',
        '.flux-dc-host > .flux-dc-slide{grid-area:1/1 !important;position:relative;box-sizing:border-box;transform-style:preserve-3d;cursor:grab;}',
        '.flux-dc-host.is-dragging,.flux-dc-host.is-dragging > .flux-dc-slide{cursor:grabbing !important;}',
    ].join('');
    document.head.appendChild(style);
}

function getSlides(container: HTMLElement): HTMLElement[] {
    const marked = Array.from(container.querySelectorAll<HTMLElement>('[data-fx-slide]'));
    if (marked.length > 0) return marked;
    return Array.from(container.children).filter(
        (child): child is HTMLElement =>
            child instanceof HTMLElement &&
            !child.hasAttribute('data-fluxfx-canvas') &&
            !child.hasAttribute('data-fx-prev') &&
            !child.hasAttribute('data-fx-next') &&
            !child.hasAttribute('data-fx-nav') &&
            !child.hasAttribute('data-fx-dots') &&
            !child.hasAttribute('data-fx-dot') &&
            !child.hasAttribute('data-fx-counter') &&
            !child.hasAttribute('data-fx-progress') &&
            !child.classList.contains('fluxfx-editor-badge') &&
            !child.classList.contains('fxp-dc-nav') &&
            !child.classList.contains('fxp-dc-pagination')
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
        ensureCarouselStyles();
        const hadHostClass = el.classList.contains('flux-dc-host');
        if (!hadHostClass) el.classList.add('flux-dc-host');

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
                slide.classList.add('flux-dc-slide');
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
        let isHovered = false;
        let wake: (() => void) | null = null;
        let isDragging = false;
        let dragStartX: number | null = null;
        let dragStartY: number | null = null;
        let dragLastX = 0;
        let dragLastTime = 0;
        let dragVelocityX = 0;
        let dragOffsetSlides = 0;
        let dragUnitPx = 240;
        let dragLockedHorizontal: boolean | null = null;
        let dragPointerId: number | null = null;
        let suppressClickUntil = 0;
        let wheelAccum = 0;
        let wheelLastTime = 0;
        let wheelLockUntil = 0;
        let autoplayTimer: number | null = null;

        const syncControls = () => {
            const count = slides.length;
            const active = clamp(Math.round(targetIndex), 0, Math.max(0, count - 1));

            // Auto-populate dot buttons for nested custom slides (Bricks Query Loop / Gutenberg InnerBlocks)
            const autoDotContainers = el.querySelectorAll<HTMLElement>('[data-fx-dots][data-fx-auto-dots="true"]');
            for (let c = 0; c < autoDotContainers.length; c++) {
                const wrapEl = autoDotContainers[c];
                if (wrapEl.querySelectorAll('[data-fx-dot]').length !== count && count > 0) {
                    wrapEl.innerHTML = '';
                    for (let i = 0; i < count; i++) {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'fxp-dc-dot';
                        btn.setAttribute('data-fx-dot', String(i));
                        btn.setAttribute('aria-label', `Go to slide ${i + 1}`);
                        wrapEl.appendChild(btn);
                    }
                }
            }

            const dots = el.querySelectorAll<HTMLElement>('[data-fx-dot]');
            for (let i = 0; i < dots.length; i++) {
                const dot = dots[i];
                const rawAttr = dot.getAttribute('data-fx-dot');
                const dotIdx = rawAttr !== null && rawAttr !== '' && !Number.isNaN(Number(rawAttr)) ? Number(rawAttr) : i;
                const isAct = dotIdx === active;
                dot.setAttribute('data-fx-active', isAct ? 'true' : 'false');
                if (isAct) {
                    dot.setAttribute('aria-current', 'true');
                    dot.classList.add('is-active');
                } else {
                    dot.removeAttribute('aria-current');
                    dot.classList.remove('is-active');
                }
            }

            const counters = el.querySelectorAll<HTMLElement>('[data-fx-counter]');
            for (let i = 0; i < counters.length; i++) {
                const node = counters[i];
                const plain = node.getAttribute('data-fx-counter') === 'plain';
                const curStr = plain ? String(active + 1) : String(active + 1).padStart(2, '0');
                const totStr = plain ? String(count) : String(count).padStart(2, '0');
                node.textContent = `${curStr} / ${totStr}`;
            }

            const bars = el.querySelectorAll<HTMLElement>('[data-fx-progress]');
            const ratio = count > 1 ? (active + 1) / count : 1;
            for (let i = 0; i < bars.length; i++) {
                bars[i].style.setProperty('--fx-progress', ratio.toFixed(4));
                const fill = bars[i].querySelector<HTMLElement>('[data-fx-progress-fill]');
                if (fill) {
                    fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
                }
            }

            const prevBtns = el.querySelectorAll<HTMLButtonElement>('[data-fx-prev]');
            const nextBtns = el.querySelectorAll<HTMLButtonElement>('[data-fx-next]');
            const disablePrev = !cfg.wrap && active <= 0;
            const disableNext = !cfg.wrap && active >= count - 1;
            for (let i = 0; i < prevBtns.length; i++) {
                prevBtns[i].disabled = disablePrev;
                prevBtns[i].setAttribute('aria-disabled', disablePrev ? 'true' : 'false');
            }
            for (let i = 0; i < nextBtns.length; i++) {
                nextBtns[i].disabled = disableNext;
                nextBtns[i].setAttribute('aria-disabled', disableNext ? 'true' : 'false');
            }
        };

        const stopAutoplay = () => {
            if (autoplayTimer !== null && typeof window !== 'undefined') {
                window.clearInterval(autoplayTimer);
                autoplayTimer = null;
            }
        };

        const startAutoplay = () => {
            stopAutoplay();
            if (!cfg.autoplay || isPaused || isReducedMotion || slides.length < 2 || typeof window === 'undefined') return;
            autoplayTimer = window.setInterval(() => {
                if (isPaused || targetFocus > 0.5 || (cfg.pauseOnHover && isHovered)) return;
                if (!cfg.wrap && Math.round(targetIndex) >= slides.length - 1) {
                    setTargetIndex(0, false);
                } else {
                    setTargetIndex(targetIndex + 1, false);
                }
            }, cfg.autoplayDelay);
        };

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
                const opStep = 1 - cfg.inactiveOpacity;
                const carouselOpacity = absOff > 2.35 ? 0 : Math.max(0.12, 1 - absOff * opStep);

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
                const blurPx =
                    cfg.inactiveBlur > 0.05 && absOff > 0.85 && curFocus < 0.5
                        ? Math.min(cfg.inactiveBlur * 1.8, (absOff - 0.85) * cfg.inactiveBlur)
                        : 0;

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
            syncControls();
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
            targetIndex = normalized;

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

        let cachedRect: { left: number; top: number; width: number; height: number } | null = null;
        let rectDirty = true;
        const invalidateRect = () => { rectDirty = true; };

        const ensureCachedRect = () => {
            if (rectDirty || !cachedRect) {
                const r = el.getBoundingClientRect();
                cachedRect = { left: r.left, top: r.top, width: r.width, height: r.height };
                rectDirty = false;
            }
            return cachedRect;
        };

        const onPointerEnter = () => {
            isHovered = true;
            rectDirty = true;
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion || cfg.parallax <= 0 || isDragging) return;
            const rect = ensureCachedRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            targetMouseX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
            targetMouseY = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
            isDirty = true;
            wake?.();
        };

        const onPointerLeave = () => {
            isHovered = false;
            if (isReducedMotion) return;
            targetMouseX = 0;
            targetMouseY = 0;
            if (cfg.parallax > 0) {
                isDirty = true;
                if (!isPaused) wake?.();
            }
        };

        const onPointerDown = (e: PointerEvent) => {
            if (isPaused || !cfg.draggable || e.button !== 0 || targetFocus > 0.5) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('[data-fx-prev], [data-fx-next], [data-fx-dot], a, button, input, textarea, select')) return;
            const rect = ensureCachedRect();
            dragUnitPx = clamp((rect.width || 600) * 0.42, 160, 340);
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            dragLastX = e.clientX;
            dragLastTime = performance.now();
            dragVelocityX = 0;
            dragOffsetSlides = 0;
            dragLockedHorizontal = null;
            dragPointerId = e.pointerId;
            isDragging = false;
        };

        const onWindowPointerMove = (e: PointerEvent) => {
            if (dragStartX === null || dragStartY === null || dragPointerId !== e.pointerId) return;
            if (isPaused || !cfg.draggable) return;

            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;

            // Lock axis intent so vertical page scrolling on mobile is never hijacked
            if (dragLockedHorizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                if (Math.abs(dx) >= Math.abs(dy) * 1.15) {
                    dragLockedHorizontal = true;
                    isDragging = true;
                    el.classList.add('is-dragging');
                } else {
                    dragLockedHorizontal = false;
                    dragStartX = null;
                    dragStartY = null;
                    dragPointerId = null;
                    return;
                }
            }

            if (dragLockedHorizontal !== true) return;

            const now = performance.now();
            const dtMs = Math.max(4, now - dragLastTime);
            const instVel = ((e.clientX - dragLastX) / dtMs) * 1000;
            dragVelocityX = dragVelocityX * 0.65 + instVel * 0.35;
            dragLastX = e.clientX;
            dragLastTime = now;

            let rawDelta = -dx / dragUnitPx;
            const count = slides.length;
            if (!cfg.wrap && count > 0) {
                const projected = targetIndex + rawDelta;
                if (projected < 0) {
                    rawDelta = -targetIndex + projected * 0.28;
                } else if (projected > count - 1) {
                    rawDelta = (count - 1 - targetIndex) + (projected - (count - 1)) * 0.28;
                }
            } else if (count <= 2) {
                rawDelta = clamp(rawDelta, -0.85, 0.85);
            } else {
                rawDelta = clamp(rawDelta, -2.2, 2.2);
            }

            dragOffsetSlides = rawDelta;
            isDirty = true;
            if (isReducedMotion) {
                applyLayout(false);
            } else {
                wake?.();
            }
        };

        const finishDrag = (e: PointerEvent, cancelled = false) => {
            if (dragStartX === null || dragPointerId !== e.pointerId) return;
            const wasDragging = isDragging;
            const offsetSnap = dragOffsetSlides;
            const velSnap = dragVelocityX;

            dragStartX = null;
            dragStartY = null;
            dragPointerId = null;
            dragLockedHorizontal = null;
            isDragging = false;
            dragOffsetSlides = 0;
            dragVelocityX = 0;
            el.classList.remove('is-dragging');

            if (!wasDragging) return;
            suppressClickUntil = performance.now() + 260;

            if (cancelled || !cfg.draggable || targetFocus > 0.5) {
                isDirty = true;
                wake?.();
                return;
            }

            // Velocity-assisted flick + gentle threshold snap
            const projected = offsetSnap - (velSnap / dragUnitPx) * 0.14;
            let step = clamp(Math.round(projected), -2, 2);
            if (step === 0 && Math.abs(offsetSnap) > 0.22) {
                step = offsetSnap > 0 ? 1 : -1;
            }
            setTargetIndex(targetIndex + step, false);
        };

        const onPointerUp = (e: PointerEvent) => finishDrag(e, false);
        const onPointerCancel = (e: PointerEvent) => finishDrag(e, true);

        const onWheel = (e: WheelEvent) => {
            if (isPaused || !cfg.wheel || targetFocus > 0.5 || slides.length < 2) return;
            // Strictly horizontal gestures ONLY (never block vertical page scroll!)
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.25 || Math.abs(e.deltaX) < 4) return;
            e.preventDefault();

            const now = performance.now();
            if (now < wheelLockUntil) return;
            if (now - wheelLastTime > 150) {
                wheelAccum = 0;
            }
            wheelLastTime = now;
            wheelAccum += e.deltaX;

            if (Math.abs(wheelAccum) >= 42) {
                const step = wheelAccum > 0 ? 1 : -1;
                wheelAccum = 0;
                wheelLockUntil = now + 340;
                setTargetIndex(targetIndex + step, false);
            }
        };

        const onClick = (e: MouseEvent) => {
            if (isPaused) return;
            if (performance.now() < suppressClickUntil) {
                e.preventDefault();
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
            const dotBtn = target.closest<HTMLElement>('[data-fx-dot]');
            if (dotBtn) {
                const rawAttr = dotBtn.getAttribute('data-fx-dot');
                if (rawAttr !== null && rawAttr !== '' && !Number.isNaN(Number(rawAttr))) {
                    setTargetIndex(Number(rawAttr), false);
                }
                return;
            }

            for (let i = 0; i < slides.length; i++) {
                if (slides[i] === target || slides[i].contains(target)) {
                    if (i !== Math.round(targetIndex)) {
                        // Clicking an inactive side card brings it to center (prevent accidental link navigation on background cards)
                        if (target.closest('a')) e.preventDefault();
                        setTargetIndex(i, false);
                    } else if (target.closest('a, button, input, textarea, select')) {
                        // Allow interactive CTA links & buttons inside the active center card to work natively!
                        return;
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
                stopAutoplay();
                applyLayout(true);
                isDirty = false;
            } else {
                startAutoplay();
            }
            wake?.();
        };

        const onKeyDown = (e: KeyboardEvent) => {
            if (isPaused || !cfg.keyboard) return;
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                setTargetIndex(targetIndex + 1, false);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setTargetIndex(targetIndex - 1, false);
            } else if (e.key === 'Escape' && targetFocus > 0.5) {
                e.preventDefault();
                setTargetIndex(Math.round(targetIndex), false);
            }
        };

        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', onReducedMotionChange);
        }

        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(invalidateRect);
            ro.observe(el);
        }
        el.addEventListener('pointerenter', onPointerEnter, { passive: true });
        el.addEventListener('pointermove', onPointerMove, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        el.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp, { passive: true });
        window.addEventListener('pointercancel', onPointerCancel, { passive: true });
        window.addEventListener('scroll', invalidateRect, { passive: true });
        el.addEventListener('keydown', onKeyDown);
        el.addEventListener('click', onClick);

        applyLayout(true);
        syncControls();
        startAutoplay();
        isDirty = false;

        return {
            update(_time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;

                const dt = Math.min(delta, 0.05);
                const ease = 1 - Math.exp(-(isDragging ? 26.0 : 10.5) * dt);
                const pEase = 1 - Math.exp(-8.0 * dt);

                const count = slides.length;
                let goalIndex = targetIndex + (isDragging ? dragOffsetSlides : 0);
                if (cfg.wrap && count > 2) {
                    goalIndex = ((goalIndex % count) + count) % count;
                }

                const diff = shortestOffset(goalIndex, curIndex, count, cfg.wrap);
                curIndex += diff * ease;
                if (cfg.wrap && count > 2) {
                    curIndex = ((curIndex % count) + count) % count;
                }

                curFocus += (targetFocus - curFocus) * ease;
                curMouseX += (targetMouseX - curMouseX) * pEase;
                curMouseY += (targetMouseY - curMouseY) * pEase;

                applyLayout(false);

                if (isDragging) return;

                const settledIdx = Math.abs(shortestOffset(targetIndex, curIndex, count, cfg.wrap)) < 0.002;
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
                if (cfg.parallax <= 0) {
                    targetMouseX = 0;
                    targetMouseY = 0;
                }
                if (cfg.autoplay !== prevCfg.autoplay || cfg.autoplayDelay !== prevCfg.autoplayDelay) {
                    startAutoplay();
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
                } else {
                    syncControls();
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
                stopAutoplay();
            },
            resume() {
                isPaused = false;
                startAutoplay();
                if (isDirty && !isReducedMotion) wake?.();
            },
            destroy() {
                stopAutoplay();
                wake = null;
                isDirty = false;
                isDragging = false;
                el.classList.remove('is-dragging');
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
                }
                ro?.disconnect();
                ro = null;
                el.removeEventListener('pointerenter', onPointerEnter);
                el.removeEventListener('pointermove', onPointerMove);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('wheel', onWheel);
                window.removeEventListener('pointermove', onWindowPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerCancel);
                window.removeEventListener('scroll', invalidateRect);
                el.removeEventListener('keydown', onKeyDown);
                el.removeEventListener('click', onClick);

                snapshots.forEach((snap) => {
                    snap.el.classList.remove('flux-dc-slide');
                    snap.el.style.transform = snap.transform;
                    snap.el.style.opacity = snap.opacity;
                    snap.el.style.zIndex = snap.zIndex;
                    snap.el.style.filter = snap.filter;
                    snap.el.style.pointerEvents = snap.pointerEvents;
                    snap.el.style.willChange = snap.willChange;
                    snap.el.removeAttribute('data-fx-active');
                });
                snapshots.clear();

                if (!hadHostClass) el.classList.remove('flux-dc-host');
                el.style.position = origPosition;
                el.style.perspective = origPerspective;
                el.style.transformStyle = origTransformStyle;
            },
        };
    },
};
