import type {
    FXOptions,
    FXPlugin,
    PendulumBadgeConfig,
    PendulumSlide,
} from '../../core/types';

/**
 * Circular Doubly-Linked Ring Node.
 * Eliminates runtime array indexing & modulo arithmetic during 60/120fps sweeps.
 */
interface SlideRingNode {
    readonly index: number;
    readonly slide: PendulumSlide;
    next: SlideRingNode;
    prev: SlideRingNode;
}

class CircularSlideRing {
    private cursor: SlideRingNode | null = null;
    public size = 0;

    constructor(source?: Iterable<PendulumSlide>) {
        if (source) this.load(source);
    }

    public load(source: Iterable<PendulumSlide>): void {
        let head: SlideRingNode | null = null;
        let tail: SlideRingNode | null = null;
        let count = 0;

        for (const slide of source) {
            const node = {
                index: count,
                slide,
                next: null as unknown as SlideRingNode,
                prev: null as unknown as SlideRingNode,
            };
            if (!head) {
                head = node;
                tail = node;
                node.next = node;
                node.prev = node;
            } else {
                node.prev = tail!;
                node.next = head;
                tail!.next = node;
                head.prev = node;
                tail = node;
            }
            count++;
        }

        this.cursor = head;
        this.size = count;
    }

    public get current(): SlideRingNode | null {
        return this.cursor;
    }

    public advance(): SlideRingNode | null {
        if (!this.cursor) return null;
        this.cursor = this.cursor.next;
        return this.cursor;
    }

    public retreat(): SlideRingNode | null {
        if (!this.cursor) return null;
        this.cursor = this.cursor.prev;
        return this.cursor;
    }
}

// Float32Array physics & geometry state indices (zero GC per frame)
const THETA = 0;
const OMEGA = 1;
const TARGET_E = 2;
const PIVOT_X = 3;
const PIVOT_Y = 4;
const ROPE_LEN = 5;
const WIDTH = 6;
const HEIGHT = 7;
const PREV_PTR_THETA = 8;
const PTR_VEL = 9;
const FULL_SWEEP = 10;
const OMEGA_SQ = 11;

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'fluxfx-pendulum-base-styles';

function ensureBaseStyles(): void {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
        '.flux-pendulum-host{position:relative;overflow:hidden;touch-action:pan-y;}',
        '.flux-pendulum-layer{position:absolute;inset:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;pointer-events:auto;box-sizing:border-box;}',
        '.flux-pendulum-base{z-index:1;}',
        '.flux-pendulum-reveal{z-index:2;will-change:clip-path;}',
        '.flux-pendulum-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;overflow:visible;}',
        '.flux-pendulum-rope{stroke:var(--flux-rope-color,currentColor);stroke-width:var(--flux-rope-width,2px);stroke-linecap:round;vector-effect:non-scaling-stroke;}',
        '.flux-pendulum-badge{position:absolute;top:0;left:0;z-index:4;width:var(--flux-badge-size,56px);height:var(--flux-badge-size,56px);border-radius:var(--flux-badge-radius,14px);background:var(--flux-badge-bg,CanvasText);color:var(--flux-badge-color,Canvas);box-shadow:var(--flux-badge-shadow,0 10px 28px rgba(0,0,0,0.28));display:inline-flex;align-items:center;justify-content:center;user-select:none;-webkit-user-select:none;touch-action:none;cursor:grab;will-change:transform;border:none;padding:0;font:inherit;font-weight:700;overflow:hidden;transform-origin:center center;}',
        '.flux-pendulum-badge:active{cursor:grabbing;}',
        '.flux-pendulum-badge:focus-visible{outline:2px solid currentColor;outline-offset:3px;}',
        '.flux-pendulum-badge img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;-webkit-user-drag:none;}',
        '.flux-pendulum-badge-pin{position:absolute;top:5px;left:50%;width:5px;height:5px;border-radius:999px;background:currentColor;opacity:0.45;transform:translateX(-50%);pointer-events:none;}',
        '.flux-pendulum-text{margin:0;text-align:center;max-width:86%;line-height:0.95;font-weight:800;letter-spacing:-0.03em;font-size:clamp(2rem,7vw,5.5rem);}',
    ].join('');
    document.head.appendChild(style);
}

/**
 * Sutherland-Hodgman half-plane clip of rectangle [0..W, 0..H]
 * against the line through (px, py) with direction (dx, dy).
 * side = -1 keeps left half-plane (dist <= 0); side = +1 keeps right half-plane (dist >= 0).
 * Uses pre-allocated Float32Arrays to avoid per-frame allocations.
 */
function clipRectHalfPlane(
    w: number,
    h: number,
    px: number,
    py: number,
    dx: number,
    dy: number,
    side: -1 | 1,
    bufA: Float32Array,
    bufB: Float32Array
): string {
    bufA[0] = 0; bufA[1] = 0;
    bufA[2] = w; bufA[3] = 0;
    bufA[4] = w; bufA[5] = h;
    bufA[6] = 0; bufA[7] = h;

    let outCount = 0;
    for (let i = 0; i < 4; i++) {
        const prev = (i + 3) & 3;
        const ax = bufA[prev * 2];
        const ay = bufA[prev * 2 + 1];
        const bx = bufA[i * 2];
        const by = bufA[i * 2 + 1];

        const da = ((ax - px) * dy - (ay - py) * dx) * side;
        const db = ((bx - px) * dy - (by - py) * dx) * side;
        const inA = da >= 0;
        const inB = db >= 0;

        if (inA && inB) {
            bufB[outCount * 2] = bx;
            bufB[outCount * 2 + 1] = by;
            outCount++;
        } else if (inA && !inB) {
            const denom = da - db;
            const t = denom !== 0 ? da / denom : 0;
            bufB[outCount * 2] = ax + (bx - ax) * t;
            bufB[outCount * 2 + 1] = ay + (by - ay) * t;
            outCount++;
        } else if (!inA && inB) {
            const denom = da - db;
            const t = denom !== 0 ? da / denom : 0;
            bufB[outCount * 2] = ax + (bx - ax) * t;
            bufB[outCount * 2 + 1] = ay + (by - ay) * t;
            outCount++;
            bufB[outCount * 2] = bx;
            bufB[outCount * 2 + 1] = by;
            outCount++;
        }
    }

    if (outCount < 3) {
        return 'polygon(0px 0px, 0px 0px, 0px 0px)';
    }

    let poly = 'polygon(';
    for (let i = 0; i < outCount; i++) {
        if (i > 0) poly += ', ';
        poly += bufB[i * 2].toFixed(1) + 'px ' + bufB[i * 2 + 1].toFixed(1) + 'px';
    }
    poly += ')';
    return poly;
}

function parseSlidesFromDOM(el: HTMLElement): PendulumSlide[] {
    const slides: PendulumSlide[] = [];
    const pairNodes = el.querySelectorAll<HTMLElement | HTMLTemplateElement>(
        'template[data-pair], template[data-flux-pair], [data-flux-pair]'
    );

    pairNodes.forEach((node) => {
        const root: ParentNode =
            node instanceof HTMLTemplateElement ? node.content : node;

        const qEl = root.querySelector('[slot="q"], [data-q], [data-question], [data-flux-q]');
        const aEl = root.querySelector('[slot="a"], [data-a], [data-answer], [data-flux-a]');
        const ds = node.dataset;

        const slide: PendulumSlide = {
            qClass: ds.qClass,
            aClass: ds.aClass,
            qBg: ds.qBg || ds.bg,
            aBg: ds.aBg || ds.revealBg,
            qColor: ds.qColor || ds.color,
            aColor: ds.aColor || ds.revealColor,
        };

        if (qEl) {
            slide.qNode = qEl.cloneNode(true);
            slide.q = qEl.textContent?.trim() ?? '';
        } else if (ds.q !== undefined) {
            slide.q = ds.q;
        }

        if (aEl) {
            slide.aNode = aEl.cloneNode(true);
            slide.a = aEl.textContent?.trim() ?? '';
        } else if (ds.a !== undefined) {
            slide.a = ds.a;
        }

        if (slide.qNode || slide.aNode || slide.q || slide.a) {
            slides.push(slide);
        }
    });

    return slides;
}

function isOpaqueCssBg(bg: string): boolean {
    if (!bg || bg === 'transparent' || bg === 'none') return false;
    if (bg === 'rgba(0, 0, 0, 0)') return false;
    return true;
}

export const pendulumWipeEffect: FXPlugin = {
    name: 'pendulum',
    mount(el, initialOptions) {
        ensureBaseStyles();

        let opts: FXOptions = { ...initialOptions };

        const hadHostClass = el.classList.contains('flux-pendulum-host');
        const origPosition = el.style.position;
        const origOverflow = el.style.overflow;

        if (!hadHostClass) {
            el.classList.add('flux-pendulum-host');
        }
        const computedHostPos =
            typeof window !== 'undefined' ? window.getComputedStyle(el).position : '';
        if (computedHostPos === 'static') {
            el.style.position = 'relative';
        }

        // Resolve layers: either developer-provided custom slots OR 2 managed double-buffer slots
        const customBase = el.querySelector<HTMLElement>(':scope > [data-flux-base], :scope > [data-flux-before]');
        const customReveal = el.querySelector<HTMLElement>(':scope > [data-flux-reveal], :scope > [data-flux-after]');
        const customBadge = el.querySelector<HTMLElement>(':scope > [data-flux-badge], :scope > [slot="badge"]');

        const isCustomLayers = Boolean(customBase && customReveal);
        let baseLayer: HTMLElement;
        let revealLayer: HTMLElement;
        let managedBase: HTMLElement | null = null;
        let managedReveal: HTMLElement | null = null;

        let origBaseClass = '';
        let origRevealClass = '';
        let origBaseClip = '';
        let origRevealClip = '';

        if (isCustomLayers && customBase && customReveal) {
            baseLayer = customBase;
            revealLayer = customReveal;
            origBaseClass = baseLayer.className;
            origRevealClass = revealLayer.className;
            origBaseClip = baseLayer.style.clipPath;
            origRevealClip = revealLayer.style.clipPath;
            baseLayer.classList.add('flux-pendulum-layer', 'flux-pendulum-base');
            revealLayer.classList.add('flux-pendulum-layer', 'flux-pendulum-reveal');
        } else {
            managedBase = document.createElement('div');
            managedBase.dataset.fluxManaged = 'base';
            managedBase.className = 'flux-pendulum-layer flux-pendulum-base';
            managedBase.setAttribute('aria-live', 'polite');

            managedReveal = document.createElement('div');
            managedReveal.dataset.fluxManaged = 'reveal';
            managedReveal.className = 'flux-pendulum-layer flux-pendulum-reveal';
            managedReveal.setAttribute('aria-live', 'polite');

            el.appendChild(managedBase);
            el.appendChild(managedReveal);
            baseLayer = managedBase;
            revealLayer = managedReveal;
        }

        // Rope SVG overlay
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'flux-pendulum-svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.dataset.fluxManaged = 'svg';
        const ropeLine = document.createElementNS(SVG_NS, 'line');
        ropeLine.setAttribute('class', 'flux-pendulum-rope');
        svg.appendChild(ropeLine);
        el.appendChild(svg);

        // Hanging badge (custom node OR managed button supporting alphabet/text/image)
        let badgeEl: HTMLElement;
        let managedBadge: HTMLButtonElement | null = null;
        let origBadgeClass = '';
        let origBadgeTransform = '';

        if (customBadge) {
            badgeEl = customBadge;
            origBadgeClass = badgeEl.className;
            origBadgeTransform = badgeEl.style.transform;
            badgeEl.classList.add('flux-pendulum-badge');
            if (!badgeEl.hasAttribute('tabindex')) {
                badgeEl.setAttribute('tabindex', '0');
            }
        } else {
            managedBadge = document.createElement('button');
            managedBadge.type = 'button';
            managedBadge.dataset.fluxManaged = 'badge';
            managedBadge.className = 'flux-pendulum-badge';
            managedBadge.setAttribute('aria-label', 'Drag or press to swing reveal');
            el.appendChild(managedBadge);
            badgeEl = managedBadge;
        }

        // Circular Linked Ring for Q&A pairs
        const ring = new CircularSlideRing();
        const domParsedSlides = isCustomLayers ? [] : parseSlidesFromDOM(el);

        // Physics & geometry scratchpads (TypedArrays = zero per-frame allocations)
        const phys = new Float32Array(12);
        const polyA = new Float32Array(16);
        const polyB = new Float32Array(16);

        let isDragging = false;
        let activePointerId: number | null = null;
        let isPaused = false;
        let isSettled = false;
        let lastSwapSide: -1 | 0 | 1 = -1;
        let wake: (() => void) | null = null;
        let hostBgFallback = '';

        // Reduced motion watcher
        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let respectReducedMotion = opts.respectReducedMotion ?? true;
        let isReducedMotion = respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        function applyBadgeConfig(): void {
            if (opts.ropeColor !== undefined) {
                el.style.setProperty('--flux-rope-color', String(opts.ropeColor));
            }
            if (typeof opts.ropeWidth === 'number') {
                el.style.setProperty('--flux-rope-width', opts.ropeWidth + 'px');
            }
            if (opts.badgeBg !== undefined) el.style.setProperty("--flux-badge-bg", String(opts.badgeBg));
            if (opts.badgeColor !== undefined) el.style.setProperty("--flux-badge-color", String(opts.badgeColor));
            if (opts.badgeRadius !== undefined) el.style.setProperty("--flux-badge-radius", typeof opts.badgeRadius === "number" ? opts.badgeRadius + "px" : String(opts.badgeRadius));
            if (typeof opts.badgeSize === 'number') {
                el.style.setProperty('--flux-badge-size', opts.badgeSize + 'px');
            }

            if (!managedBadge) return;

            const rawBadge = opts.badge;
            let text = '';
            let src = typeof opts.badgeImage === 'string' ? opts.badgeImage : '';
            let alt = typeof opts.badgeAlt === 'string' ? opts.badgeAlt : 'Badge';
            let extraClass = '';

            if (typeof rawBadge === 'string') {
                text = rawBadge;
            } else if (rawBadge && typeof rawBadge === 'object') {
                const cfg = rawBadge as PendulumBadgeConfig;
                if (cfg.text) text = cfg.text;
                if (cfg.src) src = cfg.src;
                if (cfg.alt) alt = cfg.alt;
                if (cfg.className) extraClass = cfg.className;
            }

            managedBadge.className = extraClass
                ? 'flux-pendulum-badge ' + extraClass
                : 'flux-pendulum-badge';

            managedBadge.textContent = '';

            if (src) {
                const img = document.createElement('img');
                img.src = src;
                img.alt = alt;
                img.draggable = false;
                managedBadge.appendChild(img);
            } else if (text) {
                const pin = document.createElement('span');
                pin.className = 'flux-pendulum-badge-pin';
                pin.setAttribute('aria-hidden', 'true');
                managedBadge.appendChild(pin);

                const span = document.createElement('span');
                span.textContent = text;
                managedBadge.appendChild(span);
            } else {
                const pin = document.createElement('span');
                pin.className = 'flux-pendulum-badge-pin';
                pin.setAttribute('aria-hidden', 'true');
                managedBadge.appendChild(pin);
            }
        }

        function renderSlot(
            slotEl: HTMLElement,
            role: 'base' | 'reveal',
            slide: PendulumSlide
        ): void {
            const baseCls =
                role === 'base'
                    ? 'flux-pendulum-layer flux-pendulum-base'
                    : 'flux-pendulum-layer flux-pendulum-reveal';
            const customCls = role === 'base' ? slide.qClass : slide.aClass;
            slotEl.className = customCls ? baseCls + ' ' + customCls : baseCls;

            const bg = role === 'base' ? slide.qBg : slide.aBg;
            const color = role === 'base' ? slide.qColor : slide.aColor;

            if (bg !== undefined) {
                slotEl.style.background = bg;
            } else if (role === 'reveal' && !opts.clipBoth && hostBgFallback) {
                // Prevent text bleed-through when developer omits explicit bg
                slotEl.style.background = hostBgFallback;
            } else {
                slotEl.style.background = '';
            }

            slotEl.style.color = color !== undefined ? color : '';

            const node = role === 'base' ? slide.qNode : slide.aNode;
            const text = role === 'base' ? slide.q : slide.a;

            slotEl.textContent = '';
            if (node) {
                slotEl.appendChild(node.cloneNode(true));
            } else if (text !== undefined) {
                if (opts.allowHtml) {
                    const wrap = document.createElement('div');
                    wrap.className = 'flux-pendulum-text';
                    wrap.innerHTML = text;
                    slotEl.appendChild(wrap);
                } else {
                    const heading = document.createElement('div');
                    heading.className = 'flux-pendulum-text';
                    heading.textContent = text;
                    slotEl.appendChild(heading);
                }
            }
        }

        function syncRingFromOptions(): void {
            if (isCustomLayers) return;

            if (opts.slides) {
                ring.load(opts.slides);
            } else if (domParsedSlides.length > 0) {
                ring.load(domParsedSlides);
            }

            if (ring.current) {
                renderSlot(baseLayer, 'base', ring.current.slide);
                renderSlot(revealLayer, 'reveal', ring.current.slide);
            }
        }

        function measure(): void {
            const rect = el.getBoundingClientRect();
            const w = Math.max(1, rect.width);
            const h = Math.max(1, rect.height);

            const pivotXRatio = typeof opts.pivotX === 'number' ? opts.pivotX : 0.5;
            const pivotYRatio = typeof opts.pivotY === 'number' ? opts.pivotY : -0.82;
            const ropeLenRatio = typeof opts.ropeLength === 'number' ? opts.ropeLength : 1.42;

            const px = w * pivotXRatio;
            const py = h * pivotYRatio;
            const len = h * ropeLenRatio;

            phys[WIDTH] = w;
            phys[HEIGHT] = h;
            phys[PIVOT_X] = px;
            phys[PIVOT_Y] = py;
            phys[ROPE_LEN] = len;

            // Compute exact angle at which the rope cleanly sweeps past left/right container edges
            const distToEdgeX = Math.max(px, w - px) + 12;
            const vertSpan = Math.max(20, Math.abs(py));
            const edgeAngle = Math.min(1.44, Math.atan2(distToEdgeX, vertSpan) + 0.03);
            phys[FULL_SWEEP] = Math.max(0.28, edgeAngle);

            const rawG = typeof opts.gravity === 'number' ? opts.gravity : 14;
            const gravity = rawG > 60 ? rawG / 70 : rawG;
            const speed = typeof opts.speed === 'number' ? opts.speed : 1.0;
            // Normalized natural frequency squared (scaled so desktop & mobile feel identical)
            const effL = Math.max(0.5, ropeLenRatio);
            const omegaSq = (gravity / effL) * 0.32 * speed * speed;
            phys[OMEGA_SQ] = omegaSq;
            phys[TARGET_E] = omegaSq * (1 - Math.cos(Math.min(1.46, phys[FULL_SWEEP] + 0.02)));

            if (typeof window !== 'undefined') {
                const bg = window.getComputedStyle(el).backgroundColor;
                hostBgFallback = isOpaqueCssBg(bg) ? bg : '';
            }
        }

        function renderFrame(): void {
            const w = phys[WIDTH];
            const h = phys[HEIGHT];
            if (w <= 0 || h <= 0) return;

            const px = phys[PIVOT_X];
            const py = phys[PIVOT_Y];
            const len = phys[ROPE_LEN];
            const theta = phys[THETA];

            const dx = Math.sin(theta);
            const dy = Math.cos(theta);

            // Badge center sits along the rope, clamped nicely to stay reachable
            const halfB = (badgeEl.offsetWidth || 56) * 0.5;
            const minT = dy > 0.05 ? (halfB + 12 - py) / dy : len;
            const maxT = dy > 0.05 ? (h - halfB - 12 - py) / dy : len;
            const clampedLen = Math.max(minT, Math.min(maxT, len));
            const bobX = px + clampedLen * dx;
            const bobY = py + clampedLen * dy;

            ropeLine.setAttribute('x1', px.toFixed(1));
            ropeLine.setAttribute('y1', py.toFixed(1));
            ropeLine.setAttribute('x2', bobX.toFixed(1));
            ropeLine.setAttribute('y2', bobY.toFixed(1));

            const halfBadge = (badgeEl.offsetWidth || 56) * 0.5;
            const bx = bobX - halfBadge;
            const by = bobY - halfBadge;
            badgeEl.style.transform =
                'translate3d(' +
                bx.toFixed(2) +
                'px, ' +
                by.toFixed(2) +
                'px, 0) rotate(' +
                (-theta).toFixed(4) +
                'rad)';

            // Clip reveal layer to left half-plane of rope
            const leftPoly = clipRectHalfPlane(w, h, px, py, dx, dy, -1, polyA, polyB);
            revealLayer.style.clipPath = leftPoly;

            if (opts.clipBoth) {
                const rightPoly = clipRectHalfPlane(w, h, px, py, dx, dy, 1, polyA, polyB);
                baseLayer.style.clipPath = rightPoly;
            } else if (baseLayer.style.clipPath) {
                baseLayer.style.clipPath = '';
            }
        }

        function handleHiddenEdgeSwap(): void {
            if (isCustomLayers || ring.size <= 1) return;
            if (opts.cycleOnSwing === false) return;

            const theta = phys[THETA];
            const edge = phys[FULL_SWEEP] - 0.025;

            // Swung fully RIGHT -> Reveal covers 100%, Base is 100% hidden -> advance ring & swap Base!
            if (theta >= edge && lastSwapSide !== 1) {
                lastSwapSide = 1;
                const nextNode = ring.advance();
                if (nextNode) {
                    renderSlot(baseLayer, 'base', nextNode.slide);
                    opts.onSlideChange?.(nextNode.slide, nextNode.index, 'reveal');
                }
            }
            // Swung fully LEFT -> Reveal is 0% clipped (hidden), Base is 100% visible -> swap Reveal!
            else if (theta <= -edge && lastSwapSide !== -1) {
                lastSwapSide = -1;
                const curNode = ring.current;
                if (curNode) {
                    renderSlot(revealLayer, 'reveal', curNode.slide);
                    opts.onSlideChange?.(curNode.slide, curNode.index, 'base');
                }
            }
        }

        // Pointer Grab & Throw
        const onPointerDown = (e: PointerEvent) => {
            if (opts.draggable === false || opts.interactive === false) return;
            if (e.button !== 0 && e.pointerType === 'mouse') return;

            isDragging = true;
            isSettled = false;
            activePointerId = e.pointerId;
            try {
                badgeEl.setPointerCapture(e.pointerId);
            } catch {
                // Ignore if synthetic event
            }

            const rect = el.getBoundingClientRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            const angle = Math.atan2(lx - phys[PIVOT_X], Math.max(10, ly - phys[PIVOT_Y]));
            const limit = Math.min(1.38, phys[FULL_SWEEP] + 0.14);
            const clamped = Math.max(-limit, Math.min(limit, angle));

            phys[THETA] = clamped;
            phys[PREV_PTR_THETA] = clamped;
            phys[PTR_VEL] = 0;
            phys[OMEGA] = 0;

            handleHiddenEdgeSwap();
            renderFrame();
            wake?.();
        };

        let lastMoveTime = 0;

        const onPointerMove = (e: PointerEvent) => {
            if (!isDragging || e.pointerId !== activePointerId) return;

            const rect = el.getBoundingClientRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            const angle = Math.atan2(lx - phys[PIVOT_X], Math.max(10, ly - phys[PIVOT_Y]));
            const limit = Math.min(1.38, phys[FULL_SWEEP] + 0.14);
            const clamped = Math.max(-limit, Math.min(limit, angle));

            const now = performance.now();
            const dt = lastMoveTime > 0 ? Math.max(0.004, (now - lastMoveTime) * 0.001) : 0.016;
            lastMoveTime = now;

            const instVel = (clamped - phys[PREV_PTR_THETA]) / dt;
            phys[PTR_VEL] = phys[PTR_VEL] * 0.55 + instVel * 0.45;
            phys[PREV_PTR_THETA] = clamped;
            phys[THETA] = clamped;

            handleHiddenEdgeSwap();
            renderFrame();
        };

        const endDrag = (e: PointerEvent) => {
            if (!isDragging || e.pointerId !== activePointerId) return;
            isDragging = false;
            lastMoveTime = 0;
            try {
                badgeEl.releasePointerCapture(e.pointerId);
            } catch {
                // Ignore
            }
            activePointerId = null;

            // Inject throw momentum (clamped safely)
            phys[OMEGA] = Math.max(-7.5, Math.min(7.5, phys[PTR_VEL]));
            isSettled = false;
            wake?.();
        };

        // Accessible keyboard toggle / cycle (works great in reduced-motion mode too)
        const onBadgeKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                phys[THETA] = phys[FULL_SWEEP];
                phys[OMEGA] = 0;
                handleHiddenEdgeSwap();
                renderFrame();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                phys[THETA] = -phys[FULL_SWEEP];
                phys[OMEGA] = 0;
                handleHiddenEdgeSwap();
                renderFrame();
            } else if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                if (isReducedMotion || opts.autoSwing === false) {
                    const target = phys[THETA] < 0 ? phys[FULL_SWEEP] : -phys[FULL_SWEEP];
                    phys[THETA] = target;
                    phys[OMEGA] = 0;
                    handleHiddenEdgeSwap();
                    renderFrame();
                } else {
                    // Kick pendulum to opposite side
                    phys[OMEGA] = phys[THETA] <= 0 ? 3.2 : -3.2;
                    isSettled = false;
                    wake?.();
                }
            }
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            isReducedMotion = respectReducedMotion && e.matches;
            if (isReducedMotion) {
                phys[OMEGA] = 0;
                phys[THETA] = -phys[FULL_SWEEP];
                isSettled = true;
                renderFrame();
            } else {
                isSettled = false;
                wake?.();
            }
        };

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
                measure();
                renderFrame();
            });
            resizeObserver.observe(el);
        }

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
        }

        badgeEl.addEventListener('pointerdown', onPointerDown);
        badgeEl.addEventListener('pointermove', onPointerMove);
        badgeEl.addEventListener('pointerup', endDrag);
        badgeEl.addEventListener('pointercancel', endDrag);
        badgeEl.addEventListener('keydown', onBadgeKeyDown);

        // Initial setup
        measure();
        applyBadgeConfig();
        syncRingFromOptions();

        // Start cleanly on the left peak so the first Question is 100% readable, then swing right
        phys[THETA] = -phys[FULL_SWEEP];
        phys[OMEGA] = 0;
        lastSwapSide = -1;
        isSettled = isReducedMotion || opts.autoSwing === false;
        renderFrame();

        return {
            update(_time, delta) {
                if (isPaused || isDragging || isReducedMotion) return;

                const dt = Math.min(delta, 0.05);
                const autoSwing = opts.autoSwing ?? true;
                const damping = typeof opts.damping === 'number' ? opts.damping : 0.45;
                const omegaSq = phys[OMEGA_SQ];
                const targetE = phys[TARGET_E];

                // Semi-implicit Euler in 2 substeps for rock-solid stability
                const subDt = dt * 0.5;
                for (let s = 0; s < 2; s++) {
                    const theta = phys[THETA];
                    const omega = phys[OMEGA];

                    let accel = -omegaSq * Math.sin(theta);

                    if (autoSwing) {
                        const currentE = 0.5 * omega * omega + omegaSq * (1 - Math.cos(theta));
                        const energyErr = targetE - currentE;
                        if (energyErr < 0) {
                            // Excess throw energy -> smoothly damp down to target arc
                            accel -= damping * 2.2 * omega;
                        } else {
                            // Gently pump along velocity direction to sustain natural arc
                            const dir = omega !== 0 ? (omega > 0 ? 1 : -1) : theta <= 0 ? 1 : -1;
                            accel += Math.min(3.5, energyErr * 1.45) * dir;
                        }
                    } else {
                        accel -= damping * omega;
                    }

                    const nextOmega = omega + accel * subDt;
                    const limit = Math.min(1.42, phys[FULL_SWEEP] + 0.18);
                    let nextTheta = theta + nextOmega * subDt;

                    if (nextTheta > limit) {
                        nextTheta = limit;
                        phys[OMEGA] = -Math.abs(nextOmega) * 0.65;
                    } else if (nextTheta < -limit) {
                        nextTheta = -limit;
                        phys[OMEGA] = Math.abs(nextOmega) * 0.65;
                    } else {
                        phys[OMEGA] = nextOmega;
                    }
                    phys[THETA] = nextTheta;
                }

                handleHiddenEdgeSwap();
                renderFrame();

                if (!autoSwing && Math.abs(phys[OMEGA]) < 0.008 && Math.abs(phys[THETA]) < 0.008) {
                    phys[OMEGA] = 0;
                    phys[THETA] = 0;
                    isSettled = true;
                    renderFrame();
                }
            },

            setOptions(nextOptions) {
                opts = { ...opts, ...nextOptions };
                respectReducedMotion = opts.respectReducedMotion ?? true;
                isReducedMotion = respectReducedMotion && (reducedMotionQuery?.matches ?? false);
                measure();
                applyBadgeConfig();
                if (nextOptions.slides !== undefined) {
                    syncRingFromOptions();
                }
                isSettled = isReducedMotion || (opts.autoSwing === false && Math.abs(phys[OMEGA]) < 0.01);
                renderFrame();
                if (!isSettled) wake?.();
            },

            resize() {
                measure();
                renderFrame();
            },

            isIdle() {
                return isPaused || isDragging || isReducedMotion || isSettled;
            },

            onWake(cb) {
                wake = cb;
            },

            pause() {
                isPaused = true;
            },

            resume() {
                isPaused = false;
                measure();
                renderFrame();
                if (!isSettled && !isReducedMotion) wake?.();
            },

            destroy() {
                wake = null;
                isDragging = false;
                activePointerId = null;

                resizeObserver?.disconnect();
                resizeObserver = null;

                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }

                badgeEl.removeEventListener('pointerdown', onPointerDown);
                badgeEl.removeEventListener('pointermove', onPointerMove);
                badgeEl.removeEventListener('pointerup', endDrag);
                badgeEl.removeEventListener('pointercancel', endDrag);
                badgeEl.removeEventListener('keydown', onBadgeKeyDown);

                svg.remove();
                managedBase?.remove();
                managedReveal?.remove();
                managedBadge?.remove();

                if (isCustomLayers && customBase && customReveal) {
                    customBase.className = origBaseClass;
                    customReveal.className = origRevealClass;
                    customBase.style.clipPath = origBaseClip;
                    customReveal.style.clipPath = origRevealClip;
                }
                if (customBadge) {
                    customBadge.className = origBadgeClass;
                    customBadge.style.transform = origBadgeTransform;
                }

                if (!hadHostClass) {
                    el.classList.remove('flux-pendulum-host');
                }
                el.style.position = origPosition;
                el.style.overflow = origOverflow;
            },
        };
    },
};
