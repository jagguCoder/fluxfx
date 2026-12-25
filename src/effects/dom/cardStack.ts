import type { FXOptions, FXPlugin } from '../../core/types';

interface CardStackConfig {
    cardSelector: string;
    tabSelector: string;
    navSelector: string;
    stickyTop?: number;
    offsetStep: number;
    maxVisiblePeek: number;
    scaleStep: number;
    opacityStep: number;
    dimStep: number;
    shadow: boolean;
    hideNavOnEnd: boolean;
    damping: number;
    respectReducedMotion: boolean;
    onChange?: FXOptions['onChange'];
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

function clamp01(v: number): number {
    return clamp(v, 0, 1);
}

function resolveNumber(val: unknown, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
        const n = Number(val);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

function resolveBool(val: unknown, fallback: boolean): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const v = val.trim().toLowerCase();
        if (v === 'true' || v === '1') return true;
        if (v === 'false' || v === '0') return false;
    }
    return fallback;
}

function parseConfig(options: FXOptions): CardStackConfig {
    const raw = options as Record<string, unknown>;
    const rawSticky =
        typeof options.stickyTop === 'number' && Number.isFinite(options.stickyTop)
            ? options.stickyTop
            : typeof options.topOffset === 'number' && Number.isFinite(options.topOffset)
              ? options.topOffset
              : undefined;
    const rawOffsetStep =
        typeof options.offsetStep === 'number' && !Number.isNaN(options.offsetStep)
            ? options.offsetStep
            : resolveNumber(options.peekOffset, 12);
    const onChange =
        typeof options.onChange === 'function'
            ? options.onChange
            : typeof options.onActiveChange === 'function'
              ? (detail: { index: number; element: HTMLElement | null }) => {
                    if (detail.element) options.onActiveChange?.(detail.index, detail.element);
                }
              : undefined;

    return {
        cardSelector:
            typeof options.cardSelector === 'string' && options.cardSelector.trim()
                ? options.cardSelector.trim()
                : '[data-fx-stack-card]',
        tabSelector:
            typeof options.tabSelector === 'string' && options.tabSelector.trim()
                ? options.tabSelector.trim()
                : '[data-fx-stack-tab]',
        navSelector:
            typeof raw.navSelector === 'string' && raw.navSelector.trim()
                ? raw.navSelector.trim()
                : '[data-fx-stack-nav]',
        stickyTop: rawSticky,
        offsetStep: clamp(rawOffsetStep, 0, 64),
        maxVisiblePeek: clamp(Math.round(resolveNumber(raw.maxVisiblePeek, 4)), 1, 12),
        scaleStep: clamp(resolveNumber(options.scaleStep, 0.032), 0, 0.16),
        opacityStep: clamp(resolveNumber(options.opacityStep, 0), 0, 0.4),
        dimStep: clamp(resolveNumber(raw.dimStep, 0.055), 0, 0.35),
        shadow: resolveBool(raw.shadow, true),
        hideNavOnEnd: resolveBool(raw.hideNavOnEnd, true),
        damping: clamp(resolveNumber(options.damping, 18), 2, 60),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onChange,
    };
}

interface SavedCardStyle {
    position: string;
    top: string;
    zIndex: string;
    transform: string;
    transformOrigin: string;
    opacity: string;
    filter: string;
    boxShadow: string;
    willChange: string;
    transition: string;
}

interface SavedNavStyle {
    position: string;
    top: string;
    zIndex: string;
    opacity: string;
    transform: string;
    transition: string;
    pointerEvents: string;
}

function snapshotCardStyle(card: HTMLElement): SavedCardStyle {
    return {
        position: card.style.position,
        top: card.style.top,
        zIndex: card.style.zIndex,
        transform: card.style.transform,
        transformOrigin: card.style.transformOrigin,
        opacity: card.style.opacity,
        filter: card.style.filter,
        boxShadow: card.style.boxShadow,
        willChange: card.style.willChange,
        transition: card.style.transition,
    };
}

function restoreCardStyle(card: HTMLElement, saved: SavedCardStyle): void {
    card.style.position = saved.position;
    card.style.top = saved.top;
    card.style.zIndex = saved.zIndex;
    card.style.transform = saved.transform;
    card.style.transformOrigin = saved.transformOrigin;
    card.style.opacity = saved.opacity;
    card.style.filter = saved.filter;
    card.style.boxShadow = saved.boxShadow;
    card.style.willChange = saved.willChange;
    card.style.transition = saved.transition;
    card.style.removeProperty('--fx-stack-depth');
    card.style.removeProperty('--fx-stack-progress');
    delete card.dataset.stackDepth;
    delete card.dataset.active;
}

type Scroller = HTMLElement | Window;

function isWin(s: Scroller): s is Window {
    return typeof window !== 'undefined' && s === window;
}

function isScrollableEl(node: HTMLElement): boolean {
    if (typeof window === 'undefined') return false;
    const oy = getComputedStyle(node).overflowY;
    return (
        (oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
        node.scrollHeight > node.clientHeight + 2
    );
}

function findScrollContainer(el: HTMLElement): Scroller {
    if (typeof window === 'undefined') return el;
    if (isScrollableEl(el)) return el;
    let cur = el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
        if (isScrollableEl(cur)) return cur;
        cur = cur.parentElement;
    }
    return window;
}

function getScrollTop(scroller: Scroller): number {
    return isWin(scroller) ? window.scrollY : scroller.scrollTop;
}

function getViewportHeight(scroller: Scroller): number {
    return isWin(scroller) ? window.innerHeight || 800 : scroller.clientHeight || 600;
}

function getScrollerOriginY(scroller: Scroller): number {
    return isWin(scroller) ? 0 : scroller.getBoundingClientRect().top;
}

export const cardStackEffect: FXPlugin = {
    name: 'card-stack',
    mount(el, initialOptions) {
        let cfg = parseConfig(initialOptions);

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        let navEl: HTMLElement | null = null;
        let savedNav: SavedNavStyle | null = null;
        let cards: HTMLElement[] = [];
        let tabs: HTMLElement[] = [];
        const savedStyles = new Map<HTMLElement, SavedCardStyle>();
        const origContainerActive = el.style.getPropertyValue('--fx-stack-active');

        const restoreNav = () => {
            if (navEl && savedNav) {
                navEl.style.position = savedNav.position;
                navEl.style.top = savedNav.top;
                navEl.style.zIndex = savedNav.zIndex;
                navEl.style.opacity = savedNav.opacity;
                navEl.style.transform = savedNav.transform;
                navEl.style.transition = savedNav.transition;
                navEl.style.pointerEvents = savedNav.pointerEvents;
                delete navEl.dataset.hidden;
            }
            savedNav = null;
        };

        const resolveElements = () => {
            const nextNav = el.querySelector<HTMLElement>(cfg.navSelector);
            if (nextNav !== navEl) {
                restoreNav();
                navEl = nextNav;
                if (navEl) {
                    savedNav = {
                        position: navEl.style.position,
                        top: navEl.style.top,
                        zIndex: navEl.style.zIndex,
                        opacity: navEl.style.opacity,
                        transform: navEl.style.transform,
                        transition: navEl.style.transition,
                        pointerEvents: navEl.style.pointerEvents,
                    };
                }
            }

            const explicitCards = Array.from(el.querySelectorAll<HTMLElement>(cfg.cardSelector));
            const nextCards =
                explicitCards.length > 0
                    ? explicitCards
                    : Array.from(el.children).filter(
                          (child): child is HTMLElement =>
                              child instanceof HTMLElement &&
                              child !== navEl &&
                              !child.hasAttribute('data-fx-stack-nav')
                      );

            for (const c of nextCards) {
                if (!savedStyles.has(c)) {
                    savedStyles.set(c, snapshotCardStyle(c));
                }
            }
            cards = nextCards;
            tabs = Array.from(el.querySelectorAll<HTMLElement>(cfg.tabSelector));
        };

        resolveElements();

        let scroller: Scroller = findScrollContainer(el);
        let cardFlowTops: number[] = [];
        let cardHeights: number[] = [];
        let cardPinTops: number[] = [];
        let curDepths: number[] = cards.map(() => 0);
        let targetDepths: number[] = cards.map(() => 0);
        let curCover: number[] = cards.map(() => 0);
        let targetCover: number[] = cards.map(() => 0);
        let activeIndex = -1;
        let navHidden = false;
        let isDirty = false;
        let isPaused = false;
        let wake: (() => void) | null = null;
        let lastWidth = -1;

        const getBaseStickyTop = (s: Scroller): number => {
            if (cfg.stickyTop !== undefined) return cfg.stickyTop;
            const navH = navEl ? navEl.offsetHeight + 12 : 0;
            return isWin(s) ? 24 + navH : 10 + navH;
        };

        const setNavHidden = (hidden: boolean) => {
            if (!navEl) return;
            const next = cfg.hideNavOnEnd && hidden;
            if (next === navHidden && navEl.dataset.hidden === String(next)) return;
            navHidden = next;
            navEl.dataset.hidden = next ? 'true' : 'false';
            el.dataset.stackComplete = next ? 'true' : 'false';
            navEl.style.transition = isReducedMotion
                ? 'none'
                : 'opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1), transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
            navEl.style.opacity = next ? '0' : '1';
            navEl.style.transform = next ? 'translate3d(0px, -16px, 0px)' : 'translate3d(0px, 0px, 0px)';
            navEl.style.pointerEvents = next ? 'none' : '';
        };

        const attachScroller = (next: Scroller) => {
            if (next === scroller) return;
            detachScroller(scroller);
            scroller = next;
            if (isWin(scroller)) {
                window.addEventListener('scroll', onScroll, { passive: true });
            } else {
                scroller.addEventListener('scroll', onScroll, { passive: true });
            }
        };

        const detachScroller = (target: Scroller) => {
            if (isWin(target)) {
                window.removeEventListener('scroll', onScroll);
            } else {
                target.removeEventListener('scroll', onScroll);
            }
        };

        const measureLayout = (force = false) => {
            if (cards.length === 0) return;

            const nextScroller = findScrollContainer(el);
            attachScroller(nextScroller);

            const curW = Math.round(el.getBoundingClientRect().width);
            if (!force && curW === lastWidth && cardFlowTops.length === cards.length) {
                return;
            }
            lastWidth = curW;

            const savedScrollTop = getScrollTop(scroller);
            const basePinTop = getBaseStickyTop(scroller);

            if (navEl) {
                navEl.style.position = 'sticky';
                navEl.style.top = isWin(scroller) ? '12px' : '0px';
                navEl.style.zIndex = String(cards.length + 25);
            }

            // Single synchronous read to record true flow offsets
            for (let i = 0; i < cards.length; i++) {
                cards[i].style.position = 'static';
                cards[i].style.transform = 'none';
            }

            const originY = getScrollerOriginY(scroller);
            const scrollNow = getScrollTop(scroller);
            cardFlowTops = new Array(cards.length);
            cardHeights = new Array(cards.length);
            cardPinTops = new Array(cards.length);

            for (let i = 0; i < cards.length; i++) {
                const c = cards[i];
                const r = c.getBoundingClientRect();
                cardFlowTops[i] = r.top - originY + scrollNow;
                cardHeights[i] = Math.max(120, r.height || c.offsetHeight || 360);
                const stepIdx = Math.min(i, cfg.maxVisiblePeek);
                cardPinTops[i] = basePinTop + stepIdx * cfg.offsetStep;
            }

            for (let i = 0; i < cards.length; i++) {
                const c = cards[i];
                c.style.position = 'sticky';
                c.style.top = `${cardPinTops[i]}px`;
                c.style.zIndex = String(i + 1);
                c.style.transformOrigin = 'center top';
                c.style.willChange = 'transform, filter, opacity';
            }

            if (!isWin(scroller) && Math.abs(scroller.scrollTop - savedScrollTop) > 1) {
                scroller.scrollTop = savedScrollTop;
            }
        };

        const setActiveIndex = (nextIdx: number) => {
            if (nextIdx === activeIndex) return;
            activeIndex = nextIdx;
            el.style.setProperty('--fx-stack-active', String(nextIdx));

            for (let i = 0; i < cards.length; i++) {
                cards[i].dataset.active = i === nextIdx ? 'true' : 'false';
            }
            for (let i = 0; i < tabs.length; i++) {
                const active = i === nextIdx;
                tabs[i].dataset.active = active ? 'true' : 'false';
                tabs[i].classList.toggle('is-active', active);
                tabs[i].setAttribute('aria-current', active ? 'true' : 'false');
            }

            const activeCard = cards[nextIdx] ?? null;
            cfg.onChange?.({
                index: nextIdx,
                total: cards.length,
                focused: false,
                element: activeCard,
            });
            el.dispatchEvent(
                new CustomEvent('fluxfx:stackchange', {
                    bubbles: true,
                    detail: {
                        index: nextIdx,
                        total: cards.length,
                        element: activeCard,
                    },
                })
            );
        };

        const computeTargets = () => {
            if (cards.length === 0) return;
            const scrollNow = getScrollTop(scroller);
            const vh = getViewportHeight(scroller);

            const overlaps = new Array<number>(cards.length).fill(0);
            let nextActive = 0;

            for (let k = 1; k < cards.length; k++) {
                const distToPin = cardFlowTops[k] - scrollNow - cardPinTops[k];
                const prevH = cardHeights[k - 1] || 360;
                const coverSpan = Math.max(140, Math.min(prevH * 0.9, vh * 0.85));
                const rawOv = clamp01(1 - distToPin / coverSpan);
                const ov = isReducedMotion ? 0 : rawOv * rawOv * (3 - 2 * rawOv);
                overlaps[k] = ov;
                if (distToPin <= coverSpan * 0.45) {
                    nextActive = k;
                }
            }

            for (let i = 0; i < cards.length; i++) {
                let depth = 0;
                for (let k = i + 1; k < cards.length; k++) {
                    depth += overlaps[k];
                }
                targetDepths[i] = depth;
                targetCover[i] = i > 0 ? overlaps[i] : 0;
            }

            // Hide sticky tab bar once the final card finishes stacking and scrolls past
            const lastIdx = cards.length - 1;
            const lastDistToPin = cardFlowTops[lastIdx] - scrollNow - cardPinTops[lastIdx];
            const exitThreshold = Math.min(110, (cardHeights[lastIdx] || 280) * 0.38);
            setNavHidden(lastDistToPin < -exitThreshold);

            setActiveIndex(nextActive);
        };

        const applyCardTransforms = (depths: number[], covers: number[]) => {
            for (let i = 0; i < cards.length; i++) {
                const d = isReducedMotion ? 0 : depths[i] ?? 0;
                const cov = isReducedMotion ? 0 : covers[i] ?? 0;
                const card = cards[i];
                const sc = Math.max(0.72, 1 - d * cfg.scaleStep);
                const yRecess = cfg.offsetStep === 0 ? -d * 6 : 0;

                card.style.transform =
                    d < 0.001
                        ? 'translate3d(0px, 0px, 0px) scale(1)'
                        : `translate3d(0px, ${yRecess.toFixed(2)}px, 0px) scale(${sc.toFixed(4)})`;

                if (cfg.dimStep > 0) {
                    const bright = Math.max(0.55, 1 - d * cfg.dimStep);
                    card.style.filter = d < 0.001 ? '' : `brightness(${bright.toFixed(3)})`;
                } else {
                    card.style.filter = '';
                }

                if (cfg.opacityStep > 0) {
                    const op = Math.max(0.25, 1 - d * cfg.opacityStep);
                    card.style.opacity = op.toFixed(3);
                } else {
                    const saved = savedStyles.get(card);
                    card.style.opacity = saved ? saved.opacity : '';
                }

                if (cfg.shadow && i > 0) {
                    const shAlpha = (0.28 * cov).toFixed(3);
                    card.style.boxShadow =
                        cov > 0.01
                            ? `0 -18px 42px -12px rgba(2, 6, 23, ${shAlpha}), 0 8px 24px -8px rgba(2, 6, 23, ${(0.18 * cov).toFixed(3)})`
                            : savedStyles.get(card)?.boxShadow ?? '';
                } else {
                    card.style.boxShadow = savedStyles.get(card)?.boxShadow ?? '';
                }

                const nextOv = i + 1 < covers.length ? covers[i + 1] ?? 0 : 0;
                card.style.setProperty('--fx-stack-depth', d.toFixed(3));
                card.style.setProperty('--fx-stack-progress', nextOv.toFixed(3));
                card.dataset.stackDepth = d.toFixed(3);
            }
        };

        const syncImmediate = (forceMeasure = true) => {
            measureLayout(forceMeasure);
            computeTargets();
            curDepths = targetDepths.slice();
            curCover = targetCover.slice();
            applyCardTransforms(curDepths, curCover);
            isDirty = false;
        };

        const onScroll = () => {
            if (isPaused) return;
            computeTargets();
            if (isReducedMotion) {
                curDepths = targetDepths.slice();
                curCover = targetCover.slice();
                applyCardTransforms(curDepths, curCover);
                return;
            }
            for (let i = 0; i < targetDepths.length; i++) {
                if (
                    Math.abs((targetDepths[i] ?? 0) - (curDepths[i] ?? 0)) > 0.0005 ||
                    Math.abs((targetCover[i] ?? 0) - (curCover[i] ?? 0)) > 0.0005
                ) {
                    isDirty = true;
                    wake?.();
                    break;
                }
            }
        };

        const onResize = () => {
            measureLayout(true);
            computeTargets();
            isDirty = true;
            wake?.();
        };

        const onTabClick = (e: Event) => {
            const target = e.target as HTMLElement | null;
            const tab = target?.closest<HTMLElement>(cfg.tabSelector);
            if (!tab || !el.contains(tab)) return;

            const rawAttr = tab.getAttribute('data-fx-stack-tab');
            const parsedAttr =
                rawAttr !== null && rawAttr !== '' && !Number.isNaN(Number(rawAttr))
                    ? Number(rawAttr)
                    : -1;
            const idx = parsedAttr >= 0 ? parsedAttr : tabs.indexOf(tab);
            if (idx < 0 || idx >= cards.length) return;

            const top = Math.max(0, (cardFlowTops[idx] ?? 0) - (cardPinTops[idx] ?? 0) + 2);
            if (isWin(scroller)) {
                window.scrollTo({ top, behavior: isReducedMotion ? 'auto' : 'smooth' });
            } else {
                scroller.scrollTo({ top, behavior: isReducedMotion ? 'auto' : 'smooth' });
            }
        };

        const onReducedMotionChange = (e: MediaQueryListEvent) => {
            isReducedMotion = cfg.respectReducedMotion && e.matches;
            syncImmediate(false);
        };

        if (isWin(scroller)) {
            window.addEventListener('scroll', onScroll, { passive: true });
        } else {
            scroller.addEventListener('scroll', onScroll, { passive: true });
        }

        syncImmediate(true);

        if (typeof window !== 'undefined') {
            window.addEventListener('resize', onResize, { passive: true });
        }
        el.addEventListener('click', onTabClick);
        reducedMotionQuery?.addEventListener('change', onReducedMotionChange);

        let lastHeight = Math.round(el.getBoundingClientRect().height);
        const ro =
            typeof ResizeObserver !== 'undefined'
                ? new ResizeObserver(() => {
                      const rect = el.getBoundingClientRect();
                      const nextW = Math.round(rect.width);
                      const nextH = Math.round(rect.height);
                      if (nextW !== lastWidth || Math.abs(nextH - lastHeight) > 2) {
                          lastHeight = nextH;
                          onResize();
                      }
                  })
                : null;
        ro?.observe(el);

        return {
            onWake(cb) {
                wake = cb;
            },
            isIdle() {
                return !isDirty || isPaused || isReducedMotion;
            },
            pause() {
                isPaused = true;
            },
            resume() {
                isPaused = false;
                onScroll();
            },
            update(_timeSec, deltaSec) {
                if (isPaused || !isDirty || isReducedMotion) return;
                const factor = 1 - Math.exp(-cfg.damping * clamp(deltaSec, 0.001, 0.05));
                let maxDiff = 0;

                for (let i = 0; i < targetDepths.length; i++) {
                    const tD = targetDepths[i] ?? 0;
                    const cD = curDepths[i] ?? 0;
                    const dDiff = Math.abs(tD - cD);
                    curDepths[i] = dDiff < 0.0005 ? tD : cD + (tD - cD) * factor;
                    if (dDiff > maxDiff) maxDiff = dDiff;

                    const tC = targetCover[i] ?? 0;
                    const cC = curCover[i] ?? 0;
                    const cDiff = Math.abs(tC - cC);
                    curCover[i] = cDiff < 0.0005 ? tC : cC + (tC - cC) * factor;
                    if (cDiff > maxDiff) maxDiff = cDiff;
                }

                applyCardTransforms(curDepths, curCover);
                if (maxDiff < 0.0005) {
                    isDirty = false;
                }
            },
            setOptions(next: FXOptions) {
                cfg = parseConfig(next);
                isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);
                resolveElements();
                syncImmediate(true);
            },
            destroy() {
                ro?.disconnect();
                detachScroller(scroller);
                el.removeEventListener('click', onTabClick);
                if (typeof window !== 'undefined') {
                    window.removeEventListener('resize', onResize);
                }
                reducedMotionQuery?.removeEventListener('change', onReducedMotionChange);
                if (origContainerActive) {
                    el.style.setProperty('--fx-stack-active', origContainerActive);
                } else {
                    el.style.removeProperty('--fx-stack-active');
                }
                delete el.dataset.stackComplete;
                restoreNav();
                savedStyles.forEach((saved, card) => restoreCardStyle(card, saved));
                for (const t of tabs) {
                    delete t.dataset.active;
                    t.classList.remove('is-active');
                    t.removeAttribute('aria-current');
                }
            },
        };
    },
};
