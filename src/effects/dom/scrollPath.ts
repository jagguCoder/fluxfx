import type { FXOptions, FXPlugin } from '../../core/types';

interface ScrollPathConfig {
    pathSelector: string;
    damping: number;
    offsetTop: number;
    offsetBottom: number;
    once: boolean;
    respectReducedMotion: boolean;
    onWaypoint?: FXOptions['onWaypoint'];
}

function clamp01(v: number): number {
    return Math.min(1, Math.max(0, v));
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

function parseConfig(options: FXOptions): ScrollPathConfig {
    return {
        pathSelector: typeof options.pathSelector === 'string' && options.pathSelector.trim()
            ? options.pathSelector.trim()
            : '[data-fx-path], path',
        damping: clamp(resolveNumber(options.damping, 10), 1, 40),
        offsetTop: clamp(resolveNumber(options.offsetTop, 0.72), 0.05, 0.98),
        offsetBottom: clamp(resolveNumber(options.offsetBottom, 0.35), 0.02, 0.95),
        once: resolveBoolean(options.once, false),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onWaypoint: typeof options.onWaypoint === 'function' ? options.onWaypoint : undefined,
    };
}

let maskIdCounter = 0;

export const scrollPathEffect: FXPlugin = {
    name: 'scroll-path',
    mount(el, initialOptions) {
        let cfg = parseConfig(initialOptions);

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        const targetPath = el.querySelector<SVGGeometryElement>(cfg.pathSelector);
        const svgEl = targetPath?.ownerSVGElement ?? null;
        const followers = Array.from(el.querySelectorAll<SVGGraphicsElement>('[data-fx-follower]'));
        const waypoints = Array.from(el.querySelectorAll<HTMLElement>('[data-fx-waypoint]'));

        const origFollowerTransforms = followers.map((f) => f.getAttribute('transform'));
        const origDashArray = targetPath ? targetPath.style.strokeDasharray : '';
        const origDashOffset = targetPath ? targetPath.style.strokeDashoffset : '';
        const origMaskAttr = targetPath ? targetPath.getAttribute('mask') : null;
        const origContainerProgress = el.style.getPropertyValue('--fx-scroll-progress');

        let pathLength = 0;
        let usesMask = false;
        let revealPath: SVGGeometryElement | null = null;
        let createdMask: SVGMaskElement | null = null;
        let createdDefs: SVGDefsElement | null = null;

        const setupPath = () => {
            if (!targetPath || typeof targetPath.getTotalLength !== 'function') return;
            pathLength = Math.max(1, targetPath.getTotalLength());

            const computedDash =
                targetPath.getAttribute('stroke-dasharray') ||
                (typeof window !== 'undefined' ? getComputedStyle(targetPath).strokeDasharray : 'none');

            const isDashed =
                computedDash &&
                computedDash !== 'none' &&
                computedDash !== '0px' &&
                !computedDash.startsWith(`${Math.round(pathLength)}`);

            if (isDashed && svgEl) {
                usesMask = true;
                const svgNS = 'http://www.w3.org/2000/svg';
                let defs = svgEl.querySelector('defs');
                if (!defs) {
                    defs = document.createElementNS(svgNS, 'defs');
                    svgEl.prepend(defs);
                    createdDefs = defs;
                }

                const maskId = `fluxfx-scroll-mask-${++maskIdCounter}`;
                const mask = document.createElementNS(svgNS, 'mask');
                mask.setAttribute('id', maskId);
                mask.setAttribute('maskUnits', 'userSpaceOnUse');

                const clone = targetPath.cloneNode(false) as SVGGeometryElement;
                clone.removeAttribute('id');
                clone.removeAttribute('data-fx-path');
                clone.removeAttribute('stroke-dasharray');
                clone.removeAttribute('stroke-dashoffset');
                clone.setAttribute('fill', 'none');
                clone.setAttribute('stroke', '#ffffff');
                const strokeW = parseFloat(
                    targetPath.getAttribute('stroke-width') ||
                        getComputedStyle(targetPath).strokeWidth ||
                        '3'
                );
                clone.setAttribute('stroke-width', String(Math.max(4, strokeW + 6)));
                clone.style.strokeDasharray = `${pathLength}`;
                clone.style.strokeDashoffset = `${pathLength}`;

                mask.appendChild(clone);
                defs.appendChild(mask);
                targetPath.setAttribute('mask', `url(#${maskId})`);

                createdMask = mask;
                revealPath = clone;
            } else {
                usesMask = false;
                targetPath.style.strokeDasharray = `${pathLength}`;
                targetPath.style.strokeDashoffset = `${pathLength}`;
            }
        };

        setupPath();
        const customStroke = initialOptions.strokeColor || initialOptions.color;
        if (targetPath && typeof customStroke === 'string' && customStroke.trim()) {
            targetPath.style.stroke = customStroke.trim();
        }

        const reachedMap = new WeakMap<HTMLElement, boolean>();
        let curProgress = 0;
        let targetProgress = 0;
        let isDirty = false;
        let isPaused = false;
        let wake: (() => void) | null = null;

        const isSelfScrollable = (): boolean => {
            if (typeof window === 'undefined') return false;
            const style = getComputedStyle(el);
            const overflowY = style.overflowY;
            return (
                (overflowY === 'auto' || overflowY === 'scroll') &&
                el.scrollHeight > el.clientHeight + 4
            );
        };

        const computeScrollProgress = (): number => {
            if (typeof window === 'undefined') return 1;
            if (isSelfScrollable()) {
                const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
                return clamp01(el.scrollTop / maxScroll);
            }
            const rect = el.getBoundingClientRect();
            const vh = window.innerHeight || document.documentElement.clientHeight || 800;
            const startY = vh * cfg.offsetTop;
            const endY = vh * cfg.offsetBottom;
            const totalScrollable = Math.max(1, rect.height + (startY - endY));
            const traveled = startY - rect.top;
            return clamp01(traveled / totalScrollable);
        };

        const applyProgress = (p: number) => {
            const clamped = clamp01(p);
            el.style.setProperty('--fx-scroll-progress', clamped.toFixed(4));

            if (targetPath && pathLength > 0) {
                const offset = pathLength * (1 - clamped);
                if (usesMask && revealPath) {
                    revealPath.style.strokeDashoffset = offset.toFixed(2);
                } else {
                    targetPath.style.strokeDashoffset = offset.toFixed(2);
                }

                if (followers.length > 0 && typeof targetPath.getPointAtLength === 'function') {
                    const dist = pathLength * clamped;
                    const pt = targetPath.getPointAtLength(dist);
                    const delta = Math.min(4, pathLength * 0.01);
                    const pPrev = targetPath.getPointAtLength(Math.max(0, dist - delta));
                    const pNext = targetPath.getPointAtLength(Math.min(pathLength, dist + delta));
                    const angleDeg = (Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x) * 180) / Math.PI;
                    for (const follower of followers) {
                        const rotateAlong = follower.getAttribute('data-fx-rotate') !== 'false';
                        const offsetDeg = Number(follower.getAttribute('data-fx-rotate-offset') ?? '0') || 0;
                        const rot = rotateAlong ? ` rotate(${(angleDeg + offsetDeg).toFixed(2)})` : '';
                        follower.setAttribute('transform', `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})${rot}`);
                    }
                }
            }

            const containerRect = el.getBoundingClientRect();
            const selfScroll = isSelfScrollable();
            const containerHeight = Math.max(1, selfScroll ? el.scrollHeight : containerRect.height);

            for (let i = 0; i < waypoints.length; i++) {
                const wp = waypoints[i];
                const explicitAt = wp.getAttribute('data-fx-at');
                let threshold: number;
                if (explicitAt !== null && !Number.isNaN(Number(explicitAt))) {
                    threshold = clamp01(Number(explicitAt));
                } else if (selfScroll) {
                    threshold = clamp01((wp.offsetTop - el.clientHeight * 0.35) / containerHeight);
                } else {
                    const wpRect = wp.getBoundingClientRect();
                    threshold = clamp01((wpRect.top - containerRect.top) / containerHeight);
                }

                const wasReached = reachedMap.get(wp) ?? false;
                const reached = clamped >= threshold || (cfg.once && wasReached);

                if (reached !== wasReached) {
                    reachedMap.set(wp, reached);
                    if (reached) {
                        wp.setAttribute('data-fx-reached', 'true');
                        cfg.onWaypoint?.({ element: wp, index: i, progress: clamped });
                        wp.dispatchEvent(
                            new CustomEvent('fluxfx:waypoint', {
                                bubbles: true,
                                detail: { element: wp, index: i, progress: clamped },
                            })
                        );
                    } else if (!cfg.once) {
                        wp.removeAttribute('data-fx-reached');
                    }
                }
            }
        };

        const syncNow = () => {
            targetProgress = isReducedMotion ? 1 : computeScrollProgress();
            if (isReducedMotion) {
                curProgress = 1;
                isDirty = false;
                applyProgress(1);
            } else {
                isDirty = true;
                wake?.();
            }
        };

        const onScroll = () => {
            if (isPaused || isReducedMotion) return;
            targetProgress = computeScrollProgress();
            if (Math.abs(targetProgress - curProgress) > 0.0005) {
                isDirty = true;
                wake?.();
            }
        };

        const onResize = () => {
            if (targetPath && typeof targetPath.getTotalLength === 'function') {
                pathLength = Math.max(1, targetPath.getTotalLength());
                if (usesMask && revealPath) {
                    revealPath.style.strokeDasharray = `${pathLength}`;
                } else {
                    targetPath.style.strokeDasharray = `${pathLength}`;
                }
            }
            syncNow();
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            const next = cfg.respectReducedMotion && e.matches;
            if (isReducedMotion === next) return;
            isReducedMotion = next;
            syncNow();
        };

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(onResize);
            resizeObserver.observe(el);
        }

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
        }

        el.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize, { passive: true });

        curProgress = isReducedMotion ? 1 : computeScrollProgress();
        targetProgress = curProgress;
        applyProgress(curProgress);

        return {
            update(_time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;
                const ease = 1 - Math.exp(-cfg.damping * delta);
                curProgress += (targetProgress - curProgress) * ease;
                if (Math.abs(targetProgress - curProgress) < 0.0008) {
                    curProgress = targetProgress;
                    isDirty = false;
                }
                applyProgress(curProgress);
            },
            setOptions(nextOptions) {
                cfg = parseConfig(nextOptions);
                syncNow();
            },
            resize: onResize,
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
                syncNow();
            },
            destroy() {
                wake = null;
                isDirty = false;
                resizeObserver?.disconnect();
                resizeObserver = null;
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }
                el.removeEventListener('scroll', onScroll);
                window.removeEventListener('scroll', onScroll);
                window.removeEventListener('resize', onResize);

                if (targetPath) {
                    targetPath.style.strokeDasharray = origDashArray;
                    targetPath.style.strokeDashoffset = origDashOffset;
                    if (origMaskAttr !== null) targetPath.setAttribute('mask', origMaskAttr);
                    else targetPath.removeAttribute('mask');
                }
                createdMask?.remove();
                createdDefs?.remove();
                for (let i = 0; i < followers.length; i++) {
                    const orig = origFollowerTransforms[i];
                    if (orig !== null) followers[i].setAttribute('transform', orig);
                    else followers[i].removeAttribute('transform');
                }
                for (const wp of waypoints) {
                    wp.removeAttribute('data-fx-reached');
                }
                if (origContainerProgress) {
                    el.style.setProperty('--fx-scroll-progress', origContainerProgress);
                } else {
                    el.style.removeProperty('--fx-scroll-progress');
                }
            },
        };
    },
};
