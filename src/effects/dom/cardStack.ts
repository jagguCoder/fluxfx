import type { FXOptions, FXPlugin } from '../../core/types';

interface CardStackConfig {
    cardSelector: string;
    tabSelector: string;
    stickyTop?: number;
    offsetStep: number;
    scaleStep: number;
    opacityStep: number;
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
    return typeof val === 'number' && !Number.isNaN(val) ? val : fallback;
}

function parseConfig(options: FXOptions): CardStackConfig {
    return {
        cardSelector:
            typeof options.cardSelector === 'string' && options.cardSelector.trim()
                ? options.cardSelector.trim()
                : '[data-fx-stack-card]',
        tabSelector:
            typeof options.tabSelector === 'string' && options.tabSelector.trim()
                ? options.tabSelector.trim()
                : '[data-fx-stack-tab]',
        stickyTop:
            typeof options.stickyTop === 'number' && !Number.isNaN(options.stickyTop)
                ? options.stickyTop
                : undefined,
        offsetStep: clamp(resolveNumber(options.offsetStep, 16), 0, 80),
        scaleStep: clamp(resolveNumber(options.scaleStep, 0.045), 0, 0.2),
        opacityStep: clamp(resolveNumber(options.opacityStep, 0.08), 0, 0.4),
        damping: clamp(resolveNumber(options.damping, 14), 1, 45),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onChange: typeof options.onChange === 'function' ? options.onChange : undefined,
    };
}

interface SavedCardStyle {
    position: string;
    top: string;
    zIndex: string;
    transform: string;
    transformOrigin: string;
    opacity: string;
    willChange: string;
    transition: string;
}

function snapshotCardStyle(card: HTMLElement): SavedCardStyle {
    return {
        position: card.style.position,
        top: card.style.top,
        zIndex: card.style.zIndex,
        transform: card.style.transform,
        transformOrigin: card.style.transformOrigin,
        opacity: card.style.opacity,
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
    card.style.willChange = saved.willChange;
    card.style.transition = saved.transition;
    delete card.dataset.stackDepth;
    delete card.dataset.active;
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

        const navEl = el.querySelector<HTMLElement>('[data-fx-stack-nav]');
        let cards: HTMLElement[] = [];
        let tabs: HTMLElement[] = [];
        const savedStyles = new Map<HTMLElement, SavedCardStyle>();
        const origContainerActive = el.style.getPropertyValue('--fx-stack-active');

        const resolveElements = () => {
            const explicitCards = Array.from(el.querySelectorAll<HTMLElement>(cfg.cardSelector));
            const nextCards =
                explicitCards.length > 0
                    ? explicitCards
                    : Array.from(el.children).filter(
                          (child): child is HTMLElement =>
                              child instanceof HTMLElement && !child.hasAttribute('data-fx-stack-nav')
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

        const isSelfScrollable = (): boolean => {
            if (typeof window === 'undefined') return false;
            const style = getComputedStyle(el);
            const overflowY = style.overflowY;
            return (
                (overflowY === 'auto' || overflowY === 'scroll') &&
                el.scrollHeight > el.clientHeight + 4
            );
        };

        const getEffectiveStickyTop = (selfScroll: boolean): number => {
            if (cfg.stickyTop !== undefined) return cfg.stickyTop;
            const navH = navEl ? navEl.offsetHeight + 12 : 0;
            return selfScroll ? 12 + navH : 92 + navH;
        };

        let cardRelTops: number[] = [];
        let cardHeights: number[] = [];
        let curDepths: number[] = cards.map(() => 0);
        let targetDepths: number[] = cards.map(() => 0);
        let activeIndex = -1;
        let isDirty = false;
        let isPaused = false;
        let wake: (() => void) | null = null;

        const measureLayout = () => {
            if (cards.length === 0) return;
            const selfScroll = isSelfScrollable();
            const pinTop = getEffectiveStickyTop(selfScroll);

            // Temporarily un-stick cards within a single synchronous read to record true flow offsets
            for (let i = 0; i < cards.length; i++) {
                cards[i].style.position = 'static';
                cards[i].style.transform = 'none';
            }

            const elRect = el.getBoundingClientRect();
            const scrollOffset = selfScroll ? el.scrollTop : 0;
            cardRelTops = new Array(cards.length);
            cardHeights = new Array(cards.length);

            for (let i = 0; i < cards.length; i++) {
                const c = cards[i];
                const r = c.getBoundingClientRect();
                cardRelTops[i] = r.top - elRect.top + scrollOffset;
                cardHeights[i] = Math.max(120, r.height || c.offsetHeight || 360);
            }

            for (let i = 0; i < cards.length; i++) {
                const c = cards[i];
                c.style.position = 'sticky';
                c.style.top = `${pinTop}px`;
                c.style.zIndex = String(i + 1);
                c.style.transformOrigin = 'center top';
                c.style.willChange = 'transform, opacity';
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
            const selfScroll = isSelfScrollable();
            const pinTop = getEffectiveStickyTop(selfScroll);
            const anchorY = selfScroll ? -el.scrollTop : el.getBoundingClientRect().top;

            const overlaps = new Array<number>(cards.length).fill(0);
            let nextActive = 0;

            for (let k = 1; k < cards.length; k++) {
                const cardTopFromPin = anchorY + cardRelTops[k];
                const span = Math.max(140, Math.min(cardHeights[k] * 0.85, 460));
                const ov = isReducedMotion ? 0 : clamp01((pinTop + span - cardTopFromPin) / span);
                overlaps[k] = ov;
                if (cardTopFromPin <= pinTop + span * 0.55) {
                    nextActive = k;
                }
            }

            for (let i = 0; i < cards.length; i++) {
                let depth = 0;
                for (let k = i + 1; k < cards.length; k++) {
                    depth += overlaps[k];
                }
                targetDepths[i] = depth;
            }

            setActiveIndex(nextActive);
        };

        const applyCardTransforms = (depths: number[]) => {
            for (let i = 0; i < cards.length; i++) {
                const d = isReducedMotion ? 0 : depths[i] ?? 0;
                const y = -d * cfg.offsetStep;
                const sc = Math.max(0.55, 1 - d * cfg.scaleStep);
                const op = Math.max(0.25, 1 - d * cfg.opacityStep);
                const card = cards[i];
                card.style.transform =
                    d < 0.001
                        ? 'translate3d(0px, 0px, 0px) scale(1)'
                        : `translate3d(0px, ${y.toFixed(2)}px, 0px) scale(${sc.toFixed(4)})`;
                card.style.opacity = op.toFixed(3);
                card.dataset.stackDepth = d.toFixed(3);
            }
        };

        const syncImmediate = () => {
            measureLayout();
            computeTargets();
            curDepths = targetDepths.slice();
            applyCardTransforms(curDepths);
            isDirty = false;
        };

        const onScroll = () => {
            if (isPaused) return;
            computeTargets();
            if (isReducedMotion) {
                curDepths = targetDepths.slice();
                applyCardTransforms(curDepths);
                return;
            }
            for (let i = 0; i < targetDepths.length; i++) {
                if (Math.abs((targetDepths[i] ?? 0) - (curDepths[i] ?? 0)) > 0.0005) {
                    isDirty = true;
                    wake?.();
                    break;
                }
            }
        };

        const onResize = () => {
            measureLayout();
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

            const selfScroll = isSelfScrollable();
            const pinTop = getEffectiveStickyTop(selfScroll);
            if (selfScroll) {
                const top = Math.max(0, (cardRelTops[idx] ?? 0) - pinTop + 2);
                el.scrollTo({ top, behavior: isReducedMotion ? 'auto' : 'smooth' });
            } else {
                const elAbsTop = el.getBoundingClientRect().top + window.scrollY;
                const top = Math.max(0, elAbsTop + (cardRelTops[idx] ?? 0) - pinTop + 2);
                window.scrollTo({ top, behavior: isReducedMotion ? 'auto' : 'smooth' });
            }
        };

        const onReducedMotionChange = (e: MediaQueryListEvent) => {
            isReducedMotion = cfg.respectReducedMotion && e.matches;
            syncImmediate();
        };

        syncImmediate();

        const handleWindowScroll = () => {
            if (!isSelfScrollable()) onScroll();
        };

        if (typeof window !== 'undefined') {
            window.addEventListener('scroll', handleWindowScroll, { passive: true });
            window.addEventListener('resize', onResize, { passive: true });
        }
        el.addEventListener('scroll', onScroll, { passive: true });
        el.addEventListener('click', onTabClick);
        reducedMotionQuery?.addEventListener('change', onReducedMotionChange);

        const ro =
            typeof ResizeObserver !== 'undefined'
                ? new ResizeObserver(() => onResize())
                : null;
        ro?.observe(el);

        return {
            onWake(cb) {
                wake = cb;
            },
            isIdle() {
                return !isDirty;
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
                    const target = targetDepths[i] ?? 0;
                    const cur = curDepths[i] ?? 0;
                    const diff = Math.abs(target - cur);
                    if (diff < 0.0005) {
                        curDepths[i] = target;
                    } else {
                        curDepths[i] = cur + (target - cur) * factor;
                        if (diff > maxDiff) maxDiff = diff;
                    }
                }

                applyCardTransforms(curDepths);
                if (maxDiff < 0.0005) {
                    isDirty = false;
                }
            },
            updateOptions(next) {
                cfg = parseConfig(next);
                isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);
                resolveElements();
                syncImmediate();
            },
            destroy() {
                ro?.disconnect();
                el.removeEventListener('scroll', onScroll);
                el.removeEventListener('click', onTabClick);
                if (typeof window !== 'undefined') {
                    window.removeEventListener('scroll', handleWindowScroll);
                    window.removeEventListener('resize', onResize);
                }
                reducedMotionQuery?.removeEventListener('change', onReducedMotionChange);
                if (origContainerActive) {
                    el.style.setProperty('--fx-stack-active', origContainerActive);
                } else {
                    el.style.removeProperty('--fx-stack-active');
                }
                savedStyles.forEach((saved, card) => restoreCardStyle(card, saved));
                for (const t of tabs) {
                    delete t.dataset.active;
                    t.classList.remove('is-active');
                }
            },
        };
    },
};
