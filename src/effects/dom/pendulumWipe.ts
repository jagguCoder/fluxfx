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
const OMEGA_0 = 12;
const TARGET_AMP = 13;
const THETA_CLEAR = 14;
const BADGE_R = 15;

const FIXED_SUB_DT = 1 / 120;
const MAX_SUBSTEPS = 8;

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'fluxfx-pendulum-base-styles';

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

/**
 * Arithmetic-geometric mean (AGM). Quadratic convergence to machine precision.
 * Used to compute the complete elliptic integral of the first kind exactly.
 */
function agm(a: number, b: number): number {
    for (let i = 0; i < 16; i++) {
        const an = (a + b) * 0.5;
        const bn = Math.sqrt(a * b);
        if (Math.abs(an - bn) < 1e-15) return an;
        a = an;
        b = bn;
    }
    return (a + b) * 0.5;
}

/**
 * Complete elliptic integral of the first kind K(k), modulus k in [0,1).
 * K(k) = pi / (2 * agm(1, sqrt(1 - k^2)))
 * Small-angle limit: K(0) = pi/2.
 */
function completeEllipticIntegralK(k: number): number {
    const k2 = clamp(k * k, 0, 0.9999999999);
    const complementary = Math.sqrt(1 - k2);
    return Math.PI / (2 * agm(1, complementary));
}

/**
 * Exact natural angular frequency of the nonlinear pendulum:
 *   theta'' + (g/L) * sin(theta) = 0
 *   T(theta0) = 4 * sqrt(L/g) * K(sin(theta0/2))
 *   omega0 = 2*pi / T = pi / (2 * sqrt(L/g) * K(sin(theta0/2)))
 *
 * Small-angle limit (k -> 0): omega0 -> sqrt(g/L).
 * L = effective pendulum length, g = gravity, theta0 = swing amplitude (rad).
 */
function exactPendulumOmega0(L: number, g: number, theta0: number): number {
    if (L <= 0 || g <= 0) return 2.1;
    const k = Math.sin(Math.abs(theta0) * 0.5);
    const K = completeEllipticIntegralK(k);
    const denom = 2 * Math.sqrt(L / Math.max(0.01, g)) * K;
    return denom <= 0 ? 2.1 : Math.PI / denom;
}

/**
 * Sutherland-Hodgman half-plane clip of rectangle [0..W, 0..H]
 * against the EXACT rope line through (px, py) at angle theta.
 *
 * The left half-plane is defined by the rope-locked predicate:
 *   f(x, y) = -(x - px) * cos(theta) + (y - py) * sin(theta) >= 0
 *
 * `cosT`/`sinT` are the SAME theta that drives the rope and badge, so the clip
 * line passes exactly through (pivotX, pivotY) and (bobX, bobY) at every frame
 * (zero detachment from the rope or FX badge). Pass side = 1 for the left half-plane,
 * side = -1 for the right half-plane (opt-in clipBoth).
 * Uses pre-allocated Float32Arrays to avoid per-frame allocations.
 */
function clipRectRopeLocked(
    w: number,
    h: number,
    px: number,
    py: number,
    cosT: number,
    sinT: number,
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

        // f = -(x - px) * cos + (y - py) * sin, sign-flipped by side.
        const fa = (-(ax - px) * cosT + (ay - py) * sinT) * side;
        const fb = (-(bx - px) * cosT + (by - py) * sinT) * side;
        const inA = fa >= 0;
        const inB = fb >= 0;

        if (inA && inB) {
            bufB[outCount * 2] = bx;
            bufB[outCount * 2 + 1] = by;
            outCount++;
        } else if (inA && !inB) {
            const denom = fa - fb;
            const t = denom !== 0 ? fa / denom : 0;
            bufB[outCount * 2] = ax + (bx - ax) * t;
            bufB[outCount * 2 + 1] = ay + (by - ay) * t;
            outCount++;
        } else if (!inA && inB) {
            const denom = fa - fb;
            const t = denom !== 0 ? fa / denom : 0;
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

function sanitizeSlideHtml(raw: string): DocumentFragment {
    const frag = document.createDocumentFragment();
    if (typeof DOMParser === 'undefined') {
        frag.appendChild(document.createTextNode(raw));
        return frag;
    }
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    const blocked = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'STYLE', 'META', 'BASE', 'FORM']);
    const walk = (node: Node) => {
        for (let i = node.childNodes.length - 1; i >= 0; i--) {
            const child = node.childNodes[i];
            if (child.nodeType === Node.ELEMENT_NODE) {
                const el = child as Element;
                if (blocked.has(el.tagName.toUpperCase())) {
                    el.remove();
                    continue;
                }
                for (let a = el.attributes.length - 1; a >= 0; a--) {
                    const attr = el.attributes[a];
                    const name = attr.name.toLowerCase();
                    const val = attr.value.trim().toLowerCase();
                    if (
                        name.startsWith('on') ||
                        ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action') &&
                            (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html')))
                    ) {
                        el.removeAttribute(attr.name);
                    }
                }
                walk(el);
            }
        }
    };
    walk(doc.body);
    while (doc.body.firstChild) {
        frag.appendChild(document.adoptNode(doc.body.firstChild));
    }
    return frag;
}

function isOpaqueCssBg(bg: string): boolean {
    if (!bg || bg === 'transparent' || bg === 'none') return false;
    if (bg === 'rgba(0, 0, 0, 0)') return false;
    return true;
}

/**
 * Parse a CSS color (#hex, #rgb, rgb(), rgba()) into [r,g,b]. Falls back to black.
 */
function parseRgb(css: string | undefined): [number, number, number] {
    if (!css) return [0, 0, 0];
    const s = css.trim();
    let m: RegExpMatchArray | null = null;
    if (s.startsWith('#')) {
        const h = s.slice(1);
        if (h.length === 3) {
            m = [s, h[0] + h[0], h[1] + h[1], h[2] + h[2]];
        } else if (h.length === 6) {
            m = [s, h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
        }
        if (m) {
            return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
        }
        return [0, 0, 0];
    }
    m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*/);
    if (m) {
        return [+m[1], +m[2], +m[3]];
    }
    return [0, 0, 0];
}

function lerpRgb(c1: [number, number, number], c2: [number, number, number], t: number): string {
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
    return `rgb(${r},${g},${b})`;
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

        // Resolve layers:
        // 1) Explicit custom slots ([data-flux-base]/[data-flux-before]/[data-flux-slot-a] + [data-flux-reveal]/[data-flux-after])
        // 2) Hybrid SSR slotA adoption: an existing unclipped [data-flux-base] rendered in initial SSR HTML
        //    alongside <template data-flux-pair> / opts.slides (instant LCP at clock 0 with zero duplicate slotA!)
        // 3) Auto-detected direct custom child elements (e.g. Bricks nestable Divs / Gutenberg InnerBlocks)
        // 4) Managed double-buffer slots populated from slides ring / templates
        let customBase = el.querySelector<HTMLElement>(':scope > [data-flux-base], :scope > [data-flux-before], :scope > [data-flux-slot-a]');
        let customReveal = el.querySelector<HTMLElement>(':scope > [data-flux-reveal], :scope > [data-flux-after], :scope > [data-flux-slot-b]');
        const customBadge = el.querySelector<HTMLElement>(':scope > [data-flux-badge], :scope > [slot="badge"]');

        const hasDomTemplates = Boolean(el.querySelector('template[data-pair], template[data-flux-pair], [data-flux-pair]'));
        const rawSlidesOpt: unknown = opts.slides;
        const hasOptSlides =
            (Array.isArray(rawSlidesOpt) && rawSlidesOpt.length > 0) ||
            (typeof rawSlidesOpt === 'string' && rawSlidesOpt.trim().length > 2);

        if ((!customBase || !customReveal) && !hasDomTemplates && !hasOptSlides) {
            const directSlides = Array.from(el.children).filter(
                (child): child is HTMLElement =>
                    child instanceof HTMLElement &&
                    child.tagName !== 'TEMPLATE' &&
                    child.tagName !== 'STYLE' &&
                    child.tagName !== 'SCRIPT' &&
                    child !== customBadge &&
                    !child.hasAttribute('data-flux-managed') &&
                    !child.hasAttribute('data-fx-nav') &&
                    !child.hasAttribute('data-fx-dots') &&
                    !child.hasAttribute('data-fx-prev') &&
                    !child.hasAttribute('data-fx-next') &&
                    !child.hasAttribute('data-fx-toggle') &&
                    !child.hasAttribute('data-fx-controls') &&
                    !child.classList.contains('fluxfx-editor-badge') &&
                    !child.classList.contains('fxp-pend-controls')
            );
            if (directSlides.length >= 2) {
                customBase = directSlides[0];
                customReveal = directSlides[1];
            }
        }

        const isCustomLayers = Boolean(customBase && customReveal);
        const isHybridSsrBase = Boolean(customBase && !customReveal);
        let baseLayer: HTMLElement;
        let revealLayer: HTMLElement;
        let managedBase: HTMLElement | null = null;
        let managedReveal: HTMLElement | null = null;

        let origBaseClass = '';
        let origRevealClass = '';
        let origBaseClip = '';
        let origRevealClip = '';
        let origBaseBg = '';
        let origBaseColor = '';
        let origBaseHtml: Node[] | null = null;

        if (isCustomLayers && customBase && customReveal) {
            baseLayer = customBase;
            revealLayer = customReveal;
            origBaseClass = baseLayer.className;
            origRevealClass = revealLayer.className;
            origBaseClip = baseLayer.style.clipPath;
            origRevealClip = revealLayer.style.clipPath;
            baseLayer.classList.add('flux-pendulum-layer', 'flux-pendulum-base');
            revealLayer.classList.add('flux-pendulum-layer', 'flux-pendulum-reveal');
        } else if (isHybridSsrBase && customBase) {
            // Adopt SSR-rendered slotA in-place so the initial heading/LCP node is NEVER hidden or recreated
            baseLayer = customBase;
            origBaseClass = baseLayer.className;
            origBaseClip = baseLayer.style.clipPath;
            origBaseBg = baseLayer.style.background;
            origBaseColor = baseLayer.style.color;
            origBaseHtml = Array.from(baseLayer.childNodes).map((n) => n.cloneNode(true));
            baseLayer.classList.add('flux-pendulum-layer', 'flux-pendulum-base');

            managedReveal = document.createElement('div');
            managedReveal.dataset.fluxManaged = 'reveal';
            managedReveal.className = 'flux-pendulum-layer flux-pendulum-reveal';
            el.appendChild(managedReveal);
            revealLayer = managedReveal;
        } else {
            managedBase = document.createElement('div');
            managedBase.dataset.fluxManaged = 'base';
            managedBase.className = 'flux-pendulum-layer flux-pendulum-base';

            managedReveal = document.createElement('div');
            managedReveal.dataset.fluxManaged = 'reveal';
            managedReveal.className = 'flux-pendulum-layer flux-pendulum-reveal';

            el.appendChild(managedBase);
            el.appendChild(managedReveal);
            baseLayer = managedBase;
            revealLayer = managedReveal;
        }

        // Rope SVG overlay (quadratic Bezier <path> supports subtle realistic cord flex)
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'flux-pendulum-svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.dataset.fluxManaged = 'svg';
        const ropeHaloLine = document.createElementNS(SVG_NS, 'path');
        ropeHaloLine.setAttribute('fill', 'none');
        ropeHaloLine.setAttribute('stroke', 'rgba(0,0,0,0.28)');
        ropeHaloLine.setAttribute('stroke-width', '3');
        ropeHaloLine.setAttribute('stroke-linecap', 'round');
        ropeHaloLine.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(ropeHaloLine);

        const ropeLine = document.createElementNS(SVG_NS, 'path');
        ropeLine.setAttribute('class', 'flux-pendulum-rope');
        ropeLine.setAttribute('fill', 'none');
        ropeLine.setAttribute('stroke', 'rgba(255,255,255,0.88)');
        ropeLine.setAttribute('stroke-width', '1.5');
        ropeLine.setAttribute('stroke-linecap', 'round');
        ropeLine.setAttribute('vector-effect', 'non-scaling-stroke');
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
        const phys = new Float32Array(16);
        const polyA = new Float32Array(16);
        const polyB = new Float32Array(16);

        let isDragging = false;
        let isStageDrag = false;
        let stageStartX = 0;
        let stageStartY = 0;
        let stageAxisLocked: boolean | null = null;
        let activePointerId: number | null = null;
        let isPaused = false;
        let isHoveredStage = false;
        let isHoveringCta = false;
        let isSettled = false;
        let wasZeroSized = false;
        let restingSide: -1 | 1 = -1;
        let physicsAccum = 0;
        let badgeLag = 0;
        let cachedBadgeHalfW = 28;
        let cachedBadgeHalfH = 28;
        let cachedHostRect: { left: number; top: number; width: number; height: number } | null = null;
        let suppressClickUntil = 0;
        let wake: (() => void) | null = null;
        let hostBgFallback = '';

        function resolveInitialTheta(): number {
            const amp = phys[TARGET_AMP] || 0.45;
            const start = typeof opts.startSide === 'string' ? opts.startSide.toLowerCase() : 'left';
            if (start === 'center') return 0;
            if (start === 'right') return amp;
            return -amp;
        }

        function syncExternalControls(): void {
            const total = Math.max(1, ring.size);
            const activeIdx = ring.current ? ring.current.index : 0;

            const dots = el.querySelectorAll<HTMLElement>('[data-fx-dot]');
            for (let i = 0; i < dots.length; i++) {
                const dot = dots[i];
                const raw = dot.getAttribute('data-fx-dot');
                const idx = raw !== null && raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : i;
                const on = idx === activeIdx;
                dot.classList.toggle('is-active', on);
                dot.setAttribute('data-fx-active', on ? 'true' : 'false');
                if (on) dot.setAttribute('aria-current', 'true');
                else dot.removeAttribute('aria-current');
            }

            const counters = el.querySelectorAll<HTMLElement>('[data-fx-counter]');
            for (let i = 0; i < counters.length; i++) {
                counters[i].textContent =
                    String(activeIdx + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0');
            }
        }

        function goToSlideIndex(targetIdx: number): void {
            if (isCustomLayers || ring.size <= 1) {
                // Single-slide or custom 2-layer: simply swing/flip to opposite side
                const amp = phys[TARGET_AMP] || 0.45;
                if (isReducedMotion || opts.autoSwing === false) {
                    phys[THETA] = phys[THETA] < 0 ? amp : -amp;
                    phys[OMEGA] = 0;
                    renderFrame();
                } else {
                    phys[OMEGA] = phys[THETA] <= 0 ? Math.max(2.6, phys[OMEGA_0] * 1.4) : -Math.max(2.6, phys[OMEGA_0] * 1.4);
                    isSettled = false;
                    wake?.();
                }
                return;
            }
            const normalized = ((targetIdx % ring.size) + ring.size) % ring.size;
            let guard = 0;
            while (ring.current && ring.current.index !== normalized && guard < ring.size + 1) {
                ring.advance();
                guard++;
            }
            if (ring.current) {
                renderSlot(baseLayer, 'base', ring.current.slide);
                renderSlot(revealLayer, 'reveal', ring.current.slide);
                opts.onSlideChange?.(ring.current.slide, ring.current.index, 'base');
                syncExternalControls();
            }
            const amp = phys[TARGET_AMP] || 0.45;
            phys[THETA] = -amp;
            phys[OMEGA] = 0;
            restingSide = -1;
            isSettled = isReducedMotion || opts.autoSwing === false;
            renderFrame();
            if (!isSettled) wake?.();
        }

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
                ropeHaloLine.setAttribute('stroke-width', String(Math.max(2.5, opts.ropeWidth + 1.5)));
                ropeLine.setAttribute('stroke-width', String(Math.max(1, opts.ropeWidth)));
            }
            const rStyle = typeof opts.ropeStyle === 'string' ? opts.ropeStyle.toLowerCase() : 'solid';
            if (rStyle === 'dashed') {
                ropeLine.setAttribute('stroke-dasharray', '8 6');
                ropeHaloLine.setAttribute('stroke-dasharray', '8 6');
            } else if (rStyle === 'dotted') {
                ropeLine.setAttribute('stroke-dasharray', '2 7');
                ropeHaloLine.setAttribute('stroke-dasharray', '2 7');
            } else {
                ropeLine.removeAttribute('stroke-dasharray');
                ropeHaloLine.removeAttribute('stroke-dasharray');
            }
            if (opts.badgeBg !== undefined) el.style.setProperty("--flux-badge-bg", String(opts.badgeBg));
            if (opts.badgeColor !== undefined) el.style.setProperty("--flux-badge-color", String(opts.badgeColor));
            if (opts.badgeRadius !== undefined) el.style.setProperty("--flux-badge-radius", typeof opts.badgeRadius === "number" ? opts.badgeRadius + "px" : String(opts.badgeRadius));
            if (typeof opts.badgeSize === 'number') {
                el.style.setProperty('--flux-badge-size', opts.badgeSize + 'px');
            }
            ropeHaloLine.style.display = opts.ropeHalo === false ? 'none' : '';
            badgeEl.dataset.glint = opts.badgeGlint === false ? 'false' : 'true';
            if (opts.dynamicShadow === false) {
                badgeEl.style.filter = '';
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
                    wrap.appendChild(sanitizeSlideHtml(text));
                    slotEl.appendChild(wrap);
                } else {
                    const heading = document.createElement('div');
                    heading.className = 'flux-pendulum-text';
                    heading.textContent = text;
                    slotEl.appendChild(heading);
                }
            }
        }

        function syncRingFromOptions(preserveInitialSsrBase = false): void {
            if (isCustomLayers) return;

            let resolvedSlides = opts.slides;
            if (typeof resolvedSlides === 'string') {
                try {
                    const parsed = JSON.parse(resolvedSlides);
                    resolvedSlides = Array.isArray(parsed) ? parsed : undefined;
                } catch {
                    resolvedSlides = undefined;
                }
            }

            if (Array.isArray(resolvedSlides) && resolvedSlides.length > 0) {
                ring.load(resolvedSlides);
            } else if (domParsedSlides.length > 0) {
                ring.load(domParsedSlides);
            }

            if (ring.current) {
                if (!(preserveInitialSsrBase && isHybridSsrBase)) {
                    renderSlot(baseLayer, 'base', ring.current.slide);
                } else {
                    // Keep the already-painted SSR slotA DOM node untouched on initial hydration;
                    // only apply background/color if SSR didn't specify inline colors.
                    if (ring.current.slide.qBg !== undefined && !baseLayer.style.background) {
                        baseLayer.style.background = ring.current.slide.qBg;
                    }
                    if (ring.current.slide.qColor !== undefined && !baseLayer.style.color) {
                        baseLayer.style.color = ring.current.slide.qColor;
                    }
                }
                renderSlot(revealLayer, 'reveal', ring.current.slide);
            }
            syncExternalControls();
        }

        function measure(): void {
            const rect = el.getBoundingClientRect();
            const rawW = rect.width;
            const rawH = rect.height;
            if (rawW <= 2 || rawH <= 2) {
                wasZeroSized = true;
                phys[WIDTH] = 0;
                phys[HEIGHT] = 0;
                return;
            }
            cachedHostRect = { left: rect.left, top: rect.top, width: rawW, height: rawH };
            const w = Math.max(1, rawW);
            const h = Math.max(1, rawH);

            // High virtual pivot & true circular pendulum arc (zero wall clamping,
            // rope & diagonal wipe line stay 100% collinear on every single frame):
            //   pivotX = W * 0.5, pivotY = -H * 1.15
            //   ropeLength = -pivotY + H * 0.66  (bob hangs cleanly below center headline)
            //   targetAmp solved so bob sweeps cleanly across ~85% of stage width (~24°–31°)
            const px = w * (typeof opts.pivotX === 'number' ? opts.pivotX : 0.5);
            const py = h * (typeof opts.pivotY === 'number' ? opts.pivotY : -1.15);
            // If opts.ropeLength is a visible hang ratio (0.15..0.95), place bob cleanly INSIDE the stage at y = h * ropeLength!
            // If > 1.0, treat as raw distance from virtual pivot, clamped so bob never hides above top edge.
            let ropeLength: number;
            if (typeof opts.ropeLength === 'number' && Number.isFinite(opts.ropeLength) && opts.ropeLength > 0) {
                if (opts.ropeLength <= 0.98) {
                    ropeLength = -py + h * clamp(opts.ropeLength, 0.25, 0.88);
                } else {
                    ropeLength = Math.max(-py + h * 0.30, h * opts.ropeLength);
                }
            } else {
                ropeLength = -py + h * 0.66;
            }

            const badgeW = badgeEl.offsetWidth || 56;
            const badgeH = badgeEl.offsetHeight || 56;
            cachedBadgeHalfW = badgeW * 0.5;
            cachedBadgeHalfH = badgeH * 0.5;
            const badgeR = Math.max(badgeW, badgeH) * 0.5 + 14;

            // Safe horizontal clamp works cleanly on 320px narrow mobile, square cards, and ultra-wide strips
            const safeMaxX = Math.max(20, w * 0.5 - badgeR);
            const sinLimit = clamp(safeMaxX / Math.max(1, ropeLength), 0.12, 0.88);
            const safeMaxAmp = clamp(Math.asin(sinLimit), 0.22, 0.78);
            const autoAmp = clamp(safeMaxAmp, 0.24, 0.58);
            const targetAmp =
                typeof opts.maxAngle === 'number' && Number.isFinite(opts.maxAngle)
                    ? Math.min(safeMaxAmp, clamp((opts.maxAngle * Math.PI) / 180, 0.12, 1.15))
                    : autoAmp;
            const thetaClear = targetAmp * 0.96;

            phys[WIDTH] = w;
            phys[HEIGHT] = h;
            phys[PIVOT_X] = px;
            phys[PIVOT_Y] = py;
            phys[ROPE_LEN] = ropeLength;
            phys[BADGE_R] = badgeR;
            phys[TARGET_AMP] = targetAmp;
            phys[THETA_CLEAR] = thetaClear;
            phys[FULL_SWEEP] = targetAmp;

            // Recover cleanly when unhidden from a collapsed Tab / Accordion / Popup!
            if (wasZeroSized) {
                wasZeroSized = false;
                phys[THETA] = resolveInitialTheta();
                phys[OMEGA] = 0;
                restingSide = phys[THETA] > 0 ? 1 : -1;
                if (!isReducedMotion && opts.autoSwing !== false) {
                    isSettled = false;
                    wake?.();
                }
            }

            // Exact nonlinear pendulum frequency calibrated so default gravity = 10
            // yields a silky, weighty T ≈ 3.0s full cycle (1.5s per sweep).
            const rawG = typeof opts.gravity === 'number' ? opts.gravity : 10;
            const gravity = rawG > 60 ? rawG / 70 : rawG;
            const speed = typeof opts.speed === 'number' ? opts.speed : 1.0;
            const effectiveLengthScale = 2.28;
            const omega0 = exactPendulumOmega0(effectiveLengthScale, gravity, targetAmp) * speed;
            phys[OMEGA_0] = omega0;
            phys[OMEGA_SQ] = omega0 * omega0;
            phys[TARGET_E] = 1 - Math.cos(targetAmp);

            if (typeof window !== 'undefined') {
                const bg = window.getComputedStyle(el).backgroundColor;
                hostBgFallback = isOpaqueCssBg(bg) ? bg : '';
            }
        }

        function renderFrame(frameDtSec = 1 / 60): void {
            const w = phys[WIDTH];
            const h = phys[HEIGHT];
            if (w <= 0 || h <= 0) return;

            const px = phys[PIVOT_X];
            const py = phys[PIVOT_Y];
            const theta = phys[THETA];

            // CRITICAL: thetaClip === theta ALWAYS. The diagonal cut line passes
            // directly through (pivotX, pivotY) and (bobX, bobY) on a pure circular arc
            // — zero clamping detachment, zero muddy background morphing.
            const thetaClip = theta;
            const cosT = Math.cos(thetaClip);
            const sinT = Math.sin(thetaClip);

            const bobX = px + phys[ROPE_LEN] * sinT;
            const bobY = py + phys[ROPE_LEN] * cosT;

            // Subtle realistic braided-cord bowing opposite angular velocity (0 = rigid rod)
            const flexFactor = typeof opts.ropeFlex === 'number' ? clamp(opts.ropeFlex, 0, 2.0) : 0.6;
            const omega = phys[OMEGA];
            const bowPx = clamp(-omega * 4.2 * flexFactor, -10, 10);
            const midX = (px + bobX) * 0.5 + cosT * bowPx;
            const midY = (py + bobY) * 0.5 - sinT * bowPx;

            const pathD =
                'M ' +
                px.toFixed(1) +
                ' ' +
                py.toFixed(1) +
                ' Q ' +
                midX.toFixed(1) +
                ' ' +
                midY.toFixed(1) +
                ' ' +
                bobX.toFixed(1) +
                ' ' +
                bobY.toFixed(1);

            ropeHaloLine.setAttribute('d', pathD);
            ropeLine.setAttribute('d', pathD);

            // Authentic trailing micro-inertia (correct physical sign: moving right -> +omega -> bottom trails slightly left -> +rotate).
            // Kept subtle (max ±3.7 deg) so badge NEVER droops or separates from the rope at turning points!
            const rawInertia = typeof opts.badgeInertia === 'number' ? clamp(opts.badgeInertia, 0, 1.0) : 0.45;
            const inertiaScale = rawInertia * 0.032;
            const targetLag = isDragging ? 0 : clamp(omega * inertiaScale, -0.065, 0.065);
            const lagAlpha = 1 - Math.exp(-16 * clamp(frameDtSec, 0.001, 0.05));
            badgeLag += (targetLag - badgeLag) * lagAlpha;
            const badgeAngle = -thetaClip + badgeLag;

            const bx = bobX - cachedBadgeHalfW;
            const by = bobY - cachedBadgeHalfH;
            badgeEl.style.transform =
                'translate3d(' +
                bx.toFixed(2) +
                'px, ' +
                by.toFixed(2) +
                'px, 0) rotate(' +
                badgeAngle.toFixed(4) +
                'rad)';

            // Overhead studio specular glint glides across the badge face as it swings
            if (opts.badgeGlint !== false) {
                const glintPct = 50 - sinT * 38;
                badgeEl.style.setProperty('--flux-glint-x', glintPct.toFixed(1) + '%');
            }

            // World-space moving studio drop-shadow (applied AFTER rotate() so shadow never spins)
            if (opts.dynamicShadow !== false) {
                const lift = 1 - cosT;
                const shX = (8 + sinT * 18).toFixed(1);
                const shY = (16 + lift * 14).toFixed(1);
                const shBlur = (14 + lift * 10).toFixed(1);
                badgeEl.style.filter =
                    'drop-shadow(' + shX + 'px ' + shY + 'px ' + shBlur + 'px rgba(0,0,0,0.34))';
            }

            // slotA (z-index 1): ALWAYS unclipped so the page background can never flash.
            // With the opt-in clipBoth we clip it to the OPPOSITE half-plane instead.
            if (opts.clipBoth) {
                const rightPoly = clipRectRopeLocked(w, h, px, py, cosT, sinT, -1, polyA, polyB);
                baseLayer.style.clipPath = rightPoly;
            } else {
                baseLayer.style.clipPath = 'none';
            }

            // slotB (z-index 2): clipped to the exact left half-plane of the rope.
            revealLayer.style.clipPath = clipRectRopeLocked(w, h, px, py, cosT, sinT, 1, polyA, polyB);

            // Screen-reader & interactive visibility sync: prevent hidden-side buttons from stealing clicks or double-reading
            const amp = Math.max(0.1, phys[TARGET_AMP] || 0.45);
            const revealFrac = clamp((theta + amp) / (2 * amp), 0, 1);
            const baseHidden = revealFrac > 0.72;
            const revealHidden = revealFrac < 0.28;
            if (baseLayer.getAttribute('aria-hidden') !== (baseHidden ? 'true' : 'false')) {
                baseLayer.setAttribute('aria-hidden', baseHidden ? 'true' : 'false');
            }
            if (revealLayer.getAttribute('aria-hidden') !== (revealHidden ? 'true' : 'false')) {
                revealLayer.setAttribute('aria-hidden', revealHidden ? 'true' : 'false');
            }
        }

        function handleHiddenEdgeSwap(): void {
            if (isDragging || isCustomLayers || ring.size <= 1) return;
            if (opts.cycleOnSwing === false) return;

            const theta = phys[THETA];
            const thetaClear = phys[THETA_CLEAR] || 1.25;

            // Hysteresis slide ring: swap ONLY when the rope-locked swing reaches the
            // opposite extreme (thetaClear). Partial drags (|theta| < thetaClear) never swap.
            if (restingSide === -1 && theta >= thetaClear) {
                // slotB now covers 100% of the viewport -> advance ring, update ONLY hidden slotA.
                restingSide = 1;
                const nextNode = ring.advance();
                if (nextNode) {
                    renderSlot(baseLayer, 'base', nextNode.slide);
                    opts.onSlideChange?.(nextNode.slide, nextNode.index, 'base');
                    syncExternalControls();
                }
            } else if (restingSide === 1 && theta <= -thetaClear) {
                // slotB now covers 0% -> advance ring, update ONLY hidden slotB.
                restingSide = -1;
                const curNode = ring.current;
                if (curNode) {
                    renderSlot(revealLayer, 'reveal', curNode.slide);
                    opts.onSlideChange?.(curNode.slide, curNode.index, 'reveal');
                    syncExternalControls();
                }
            }
        }

        function getFreshRect(): { left: number; top: number; width: number; height: number } {
            const r = el.getBoundingClientRect();
            cachedHostRect = { left: r.left, top: r.top, width: r.width, height: r.height };
            return cachedHostRect;
        }

        // Direct Badge Pointer Grab & Throw
        let lastMoveTime = 0;

        const onBadgePointerDown = (e: PointerEvent) => {
            if (opts.draggable === false || opts.interactive === false) return;
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            e.stopPropagation();

            isDragging = true;
            isStageDrag = false;
            stageAxisLocked = true;
            isSettled = false;
            activePointerId = e.pointerId;
            try {
                badgeEl.setPointerCapture(e.pointerId);
            } catch {
                // Ignore if synthetic event
            }

            const rect = getFreshRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            const limit = (phys[TARGET_AMP] || 0.78) * 1.05;
            const clamped = clamp(
                Math.atan2(lx - phys[PIVOT_X], ly - phys[PIVOT_Y]),
                -limit,
                limit
            );

            phys[THETA] = clamped;
            phys[PREV_PTR_THETA] = clamped;
            phys[PTR_VEL] = 0;
            phys[OMEGA] = 0;

            handleHiddenEdgeSwap();
            renderFrame();
            wake?.();
        };

        // Stage-Wide Horizontal Drag (strict axis-intent lock so mobile vertical scroll is NEVER hijacked,
        // and interactive CTA links/buttons inside slides are NEVER blocked!)
        const onStagePointerDown = (e: PointerEvent) => {
            if (opts.draggable === false || opts.interactive === false || opts.stageDrag === false) return;
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            const target = e.target as HTMLElement | null;
            if (
                !target ||
                target === badgeEl ||
                badgeEl.contains(target) ||
                target.closest('a, button, input, textarea, select, [data-fx-prev], [data-fx-next], [data-fx-dot], [data-fx-toggle]')
            ) {
                return;
            }
            getFreshRect();
            stageStartX = e.clientX;
            stageStartY = e.clientY;
            stageAxisLocked = null;
            isStageDrag = true;
            isDragging = false;
            activePointerId = e.pointerId;
            phys[PTR_VEL] = 0;
            lastMoveTime = performance.now();
        };

        const onPointerMove = (e: PointerEvent) => {
            if (activePointerId === null || e.pointerId !== activePointerId) return;

            if (isStageDrag && stageAxisLocked === null) {
                const dx = e.clientX - stageStartX;
                const dy = e.clientY - stageStartY;
                if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
                    if (Math.abs(dx) >= Math.abs(dy) * 1.15) {
                        stageAxisLocked = true;
                        isDragging = true;
                        isSettled = false;
                        el.classList.add('is-dragging');
                        phys[PREV_PTR_THETA] = phys[THETA];
                        phys[OMEGA] = 0;
                    } else {
                        // User is scrolling vertically on mobile -> release immediately!
                        stageAxisLocked = false;
                        isStageDrag = false;
                        activePointerId = null;
                        return;
                    }
                } else {
                    return;
                }
            }

            if (!isDragging) return;

            const rect = cachedHostRect || getFreshRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            const limit = (phys[TARGET_AMP] || 0.78) * 1.05;
            const thetaPtr = clamp(
                Math.atan2(lx - phys[PIVOT_X], ly - phys[PIVOT_Y]),
                -limit,
                limit
            );

            const now = performance.now();
            const dt = lastMoveTime > 0 ? Math.max(0.004, (now - lastMoveTime) * 0.001) : 0.016;
            lastMoveTime = now;

            const rawOmega = (thetaPtr - phys[PREV_PTR_THETA]) / dt;
            const omega0 = phys[OMEGA_0] || 2.1;
            phys[PTR_VEL] = clamp(
                phys[PTR_VEL] * 0.55 + rawOmega * 0.45,
                -5.5 * omega0,
                5.5 * omega0
            );
            phys[PREV_PTR_THETA] = thetaPtr;
            phys[THETA] = thetaPtr;

            handleHiddenEdgeSwap();
            renderFrame();
        };

        const endDrag = (e: PointerEvent) => {
            if (activePointerId !== null && e.pointerId !== activePointerId) return;
            const wasDragging = isDragging;
            const wasStage = isStageDrag;
            isDragging = false;
            isStageDrag = false;
            stageAxisLocked = null;
            lastMoveTime = 0;
            el.classList.remove('is-dragging');
            try {
                badgeEl.releasePointerCapture(e.pointerId);
            } catch {
                // Ignore
            }
            activePointerId = null;

            if (!wasDragging) return;
            if (wasStage) {
                suppressClickUntil = performance.now() + 240;
            }

            const omega0 = phys[OMEGA_0] || 2.1;
            phys[OMEGA] = clamp(phys[PTR_VEL], -5.5 * omega0, 5.5 * omega0);
            isSettled = false;
            wake?.();
        };

        // Pause-on-hover + auto-pause while cursor hovers an interactive CTA button inside a slide
        const onHostPointerEnter = () => {
            isHoveredStage = true;
        };
        const onHostPointerLeave = () => {
            isHoveredStage = false;
            isHoveringCta = false;
            if (!isPaused && !isReducedMotion && opts.autoSwing !== false) {
                wake?.();
            }
        };
        const onHostPointerOver = (e: PointerEvent) => {
            const t = e.target as HTMLElement | null;
            const overCta = Boolean(
                t &&
                t !== badgeEl &&
                !badgeEl.contains(t) &&
                t.closest('a, button:not(.flux-pendulum-badge)')
            );
            if (overCta !== isHoveringCta) {
                isHoveringCta = overCta;
                if (!overCta && !isPaused && !isReducedMotion && opts.autoSwing !== false) {
                    wake?.();
                }
            }
        };

        const onHostClick = (e: MouseEvent) => {
            if (performance.now() < suppressClickUntil) {
                e.preventDefault();
                return;
            }
            const t = e.target as HTMLElement | null;
            if (!t) return;
            if (t.closest('[data-fx-prev]')) {
                e.preventDefault();
                goToSlideIndex((ring.current ? ring.current.index : 0) - 1);
                return;
            }
            if (t.closest('[data-fx-next]')) {
                e.preventDefault();
                goToSlideIndex((ring.current ? ring.current.index : 0) + 1);
                return;
            }
            if (t.closest('[data-fx-toggle]')) {
                e.preventDefault();
                const amp = phys[TARGET_AMP] || 0.45;
                if (isReducedMotion || opts.autoSwing === false) {
                    phys[THETA] = phys[THETA] <= 0 ? amp : -amp;
                    phys[OMEGA] = 0;
                    handleHiddenEdgeSwap();
                    renderFrame();
                } else {
                    phys[OMEGA] = phys[THETA] <= 0 ? Math.max(2.6, phys[OMEGA_0] * 1.4) : -Math.max(2.6, phys[OMEGA_0] * 1.4);
                    isSettled = false;
                    wake?.();
                }
                return;
            }
            const dotBtn = t.closest<HTMLElement>('[data-fx-dot]');
            if (dotBtn) {
                e.preventDefault();
                const raw = dotBtn.getAttribute('data-fx-dot');
                if (raw !== null && raw !== '' && !Number.isNaN(Number(raw))) {
                    goToSlideIndex(Number(raw));
                }
            }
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

        badgeEl.addEventListener('pointerdown', onBadgePointerDown);
        el.addEventListener('pointerdown', onStagePointerDown, { passive: true });
        el.addEventListener('pointerenter', onHostPointerEnter, { passive: true });
        el.addEventListener('pointerleave', onHostPointerLeave, { passive: true });
        el.addEventListener('pointerover', onHostPointerOver, { passive: true });
        el.addEventListener('click', onHostClick);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', endDrag, { passive: true });
        window.addEventListener('pointercancel', endDrag, { passive: true });
        badgeEl.addEventListener('lostpointercapture', endDrag);
        badgeEl.addEventListener('keydown', onBadgeKeyDown);

        // Progressive overlay reveal for physics chrome (rope SVG + hanging badge) so SSR slotA never shifts/flashes
        const progressiveOverlay = opts.progressive !== false && !isReducedMotion;
        if (progressiveOverlay) {
            svg.style.opacity = '0';
            svg.style.transition = 'opacity 180ms ease';
            if (managedBadge) {
                managedBadge.style.opacity = '0';
                managedBadge.style.transition = 'opacity 180ms ease';
            }
        }

        // Initial setup (preserve SSR slotA untouched on initial mount for zero-CLS LCP)
        measure();
        applyBadgeConfig();
        syncRingFromOptions(true);

        // Start cleanly at configured startSide ('left' default, 'center' for 50/50 Before/After, or 'right')
        phys[THETA] = resolveInitialTheta();
        phys[OMEGA] = 0;
        restingSide = phys[THETA] > 0 ? 1 : -1;
        physicsAccum = 0;
        isSettled = isReducedMotion || opts.autoSwing === false;
        renderFrame();
        el.setAttribute('data-fx-ready', 'true');

        let revealChromeRaf = 0;
        if (progressiveOverlay) {
            const showChrome = () => {
                revealChromeRaf = 0;
                svg.style.opacity = '1';
                if (managedBadge) managedBadge.style.opacity = '1';
            };
            if (typeof requestAnimationFrame === 'function') {
                revealChromeRaf = requestAnimationFrame(showChrome);
            } else {
                showChrome();
            }
        }

        return {
            update(_time, delta) {
                const hoverPaused = opts.autoSwing !== false && ((opts.pauseOnHover === true && isHoveredStage) || isHoveringCta);
                if (isPaused || isDragging || isReducedMotion || hoverPaused) return;

                const frameDt = Math.min(Math.max(delta, 0), 0.05);
                const autoSwing = opts.autoSwing ?? true;
                const omega0 = phys[OMEGA_0] || 2.1;
                const omega0Sq = omega0 * omega0;
                const targetAmp = phys[TARGET_AMP] || 0.78;
                const eTarget = 1 - Math.cos(targetAmp);

                // Fixed-timestep 120Hz Symplectic Euler loop (symplectic: energy-stable for Hamiltonian systems).
                physicsAccum = Math.min(physicsAccum + frameDt, FIXED_SUB_DT * MAX_SUBSTEPS);
                let substeps = 0;
                while (physicsAccum >= FIXED_SUB_DT && substeps < MAX_SUBSTEPS) {
                    let theta = phys[THETA];
                    let omega = phys[OMEGA];

                    const alphaGrav = -omega0Sq * Math.sin(theta);
                    let alpha: number;

                    if (autoSwing) {
                        // Energy-based drive: ZERO viscous damping. Inject/remove energy
                        // proportional to energy error and velocity to hold target amplitude.
                        const E = (omega * omega) / (2 * omega0Sq) + (1 - Math.cos(theta));
                        const eErr = clamp(eTarget - E, -0.6, 0.6);
                        const alphaDrive = 1.8 * omega0 * eErr * omega;
                        if (E < 0.01 * eTarget) {
                            // Kickstart if energy is too low to complete a sweep.
                            omega += (omega >= 0 ? 1 : -1) * 0.25 * omega0 * Math.sqrt(Math.max(0.05, eTarget));
                        }
                        alpha = alphaGrav + alphaDrive;
                    } else {
                        const manualDamp =
                            typeof opts.damping === 'number' && Number.isFinite(opts.damping)
                                ? clamp(opts.damping, 0.02, 3.0)
                                : 0.20;
                        alpha = alphaGrav - (manualDamp * omega0) * omega;
                    }

                    // Symplectic Euler step
                    omega += alpha * FIXED_SUB_DT;
                    theta += omega * FIXED_SUB_DT;

                    // Soft safety ceiling prevents violent manual throws from spinning past +/-pi
                    const hardLimit = Math.min(1.38, targetAmp * 1.45);
                    if (theta > hardLimit) {
                        theta = hardLimit;
                        if (omega > 0) omega = 0;
                    } else if (theta < -hardLimit) {
                        theta = -hardLimit;
                        if (omega < 0) omega = 0;
                    }

                    phys[OMEGA] = omega;
                    phys[THETA] = theta;
                    physicsAccum -= FIXED_SUB_DT;
                    substeps++;
                }

                handleHiddenEdgeSwap();
                renderFrame(frameDt);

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
                if (nextOptions.startSide !== undefined) {
                    phys[THETA] = resolveInitialTheta();
                    phys[OMEGA] = 0;
                    restingSide = phys[THETA] > 0 ? 1 : -1;
                } else if (nextOptions.autoSwing === false) {
                    phys[OMEGA] = 0;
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
                if (isPaused || isReducedMotion) return true;
                if (opts.autoSwing !== false) {
                    if ((opts.pauseOnHover === true && isHoveredStage) || isHoveringCta) return true;
                    return false;
                }
                return !isDragging && Math.abs(phys[THETA]) < 0.002 && Math.abs(phys[OMEGA]) < 0.002;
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
                isStageDrag = false;
                activePointerId = null;
                el.classList.remove('is-dragging');

                resizeObserver?.disconnect();
                resizeObserver = null;

                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }

                badgeEl.removeEventListener('pointerdown', onBadgePointerDown);
                el.removeEventListener('pointerdown', onStagePointerDown);
                el.removeEventListener('pointerenter', onHostPointerEnter);
                el.removeEventListener('pointerleave', onHostPointerLeave);
                el.removeEventListener('pointerover', onHostPointerOver);
                el.removeEventListener('click', onHostClick);
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', endDrag);
                window.removeEventListener('pointercancel', endDrag);
                badgeEl.removeEventListener('lostpointercapture', endDrag);
                badgeEl.removeEventListener('keydown', onBadgeKeyDown);

                svg.remove();
                managedBase?.remove();
                managedReveal?.remove();
                managedBadge?.remove();
                if (revealChromeRaf) {
                    cancelAnimationFrame(revealChromeRaf);
                    revealChromeRaf = 0;
                }
                el.removeAttribute('data-fx-ready');

                if (isCustomLayers && customBase && customReveal) {
                    customBase.className = origBaseClass;
                    customReveal.className = origRevealClass;
                    customBase.style.clipPath = origBaseClip;
                    customReveal.style.clipPath = origRevealClip;
                    customBase.removeAttribute('aria-hidden');
                    customReveal.removeAttribute('aria-hidden');
                } else if (isHybridSsrBase && customBase) {
                    customBase.className = origBaseClass;
                    customBase.style.clipPath = origBaseClip;
                    customBase.style.background = origBaseBg;
                    customBase.style.color = origBaseColor;
                    customBase.removeAttribute('aria-hidden');
                    if (origBaseHtml) {
                        customBase.textContent = '';
                        for (let i = 0; i < origBaseHtml.length; i++) {
                            customBase.appendChild(origBaseHtml[i].cloneNode(true));
                        }
                    }
                }
                if (customBadge) {
                    customBadge.className = origBadgeClass;
                    customBadge.style.transform = origBadgeTransform;
                    customBadge.style.filter = '';
                    customBadge.style.removeProperty('--flux-glint-x');
                    delete customBadge.dataset.glint;
                }

                el.style.removeProperty('--flux-rope-color');
                el.style.removeProperty('--flux-rope-width');
                el.style.removeProperty('--flux-badge-bg');
                el.style.removeProperty('--flux-badge-color');
                el.style.removeProperty('--flux-badge-radius');
                el.style.removeProperty('--flux-badge-size');

                if (!hadHostClass) {
                    el.classList.remove('flux-pendulum-host');
                }
                el.style.position = origPosition;
                el.style.overflow = origOverflow;
            },
        };
    },
};

function ensureBaseStyles(): void {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
        '.flux-pendulum-host{position:relative !important;overflow:hidden !important;isolation:isolate;touch-action:pan-y;display:block;width:100%;}',
        '.flux-pendulum-host.is-dragging{cursor:grabbing !important;}',
        '.flux-pendulum-host > .flux-pendulum-layer{position:absolute !important;inset:0 !important;width:100% !important;height:100% !important;display:flex;align-items:var(--flux-layer-valign,center);justify-content:var(--flux-layer-halign,center);pointer-events:auto;box-sizing:border-box !important;margin:0;padding:var(--flux-layer-pad,28px);}',
        '.flux-pendulum-base{clip-path:none;}',
        '.flux-pendulum-reveal{z-index:2 !important;will-change:clip-path;}',
        '.flux-pendulum-host > .flux-pendulum-svg{position:absolute !important;inset:0 !important;width:100% !important;height:100% !important;pointer-events:none !important;z-index:3 !important;overflow:visible !important;display:block !important;max-width:none !important;}',
        '.flux-pendulum-rope{stroke:var(--flux-rope-color,currentColor);stroke-width:var(--flux-rope-width,2px);stroke-linecap:round;vector-effect:non-scaling-stroke;}',
        '.flux-pendulum-host .flux-pendulum-badge{position:absolute !important;top:0 !important;left:0 !important;right:auto !important;bottom:auto !important;z-index:5 !important;width:var(--flux-badge-size,56px);height:var(--flux-badge-size,56px);min-width:var(--flux-badge-size,56px);min-height:var(--flux-badge-size,56px);max-width:none !important;max-height:none !important;border-radius:var(--flux-badge-radius,14px);background:var(--flux-badge-bg,#14110f);color:var(--flux-badge-color,#ffffff);box-shadow:var(--flux-badge-shadow,inset 0 1px 0 rgba(255,255,255,0.22),inset 0 -1px 0 rgba(0,0,0,0.28));display:inline-flex !important;align-items:center !important;justify-content:center !important;visibility:visible !important;opacity:1 !important;user-select:none;-webkit-user-select:none;touch-action:none;cursor:grab;will-change:transform,filter;border:var(--flux-badge-border,none);margin:0 !important;padding:0 !important;line-height:1 !important;font-family:inherit;font-size:var(--flux-badge-font-size,15px);font-weight:800;letter-spacing:0.02em;overflow:hidden !important;transform-origin:center center !important;box-sizing:border-box !important;appearance:none !important;-webkit-appearance:none !important;}',
        '.flux-pendulum-host .flux-pendulum-badge[data-glint="true"]::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at var(--flux-glint-x,50%) 14%,rgba(255,255,255,0.28),transparent 62%);}',
        '.flux-pendulum-host .flux-pendulum-badge:active{cursor:grabbing;}',
        '.flux-pendulum-host .flux-pendulum-badge:focus-visible{outline:2px solid currentColor;outline-offset:3px;}',
        '.flux-pendulum-host .flux-pendulum-badge img{width:100% !important;height:100% !important;object-fit:cover !important;display:block !important;pointer-events:none;-webkit-user-drag:none;}',
        '.flux-pendulum-badge-pin{position:absolute;top:5px;left:50%;width:5px;height:5px;border-radius:999px;background:currentColor;opacity:0.45;transform:translateX(-50%);pointer-events:none;}',
        '.flux-pendulum-host .flux-pendulum-text{margin:0;padding:0;text-align:var(--flux-text-align,center);max-width:var(--flux-text-max-w,86%);line-height:0.96;font-weight:800;letter-spacing:-0.03em;font-size:var(--flux-title-size,clamp(2rem,7vw,5.2rem));color:inherit;}',
    ].join('');
    document.head.appendChild(style);
}
