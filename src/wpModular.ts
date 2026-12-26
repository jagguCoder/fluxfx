import { engine, FluxEngine } from './core/Engine';
import type { FXPlugin } from './core/types';

type EffectLoader = () => Promise<void>;

export interface WPSelectorRule {
    selector: string;
    effect: string;
    props?: Record<string, unknown>;
    colors?: string[];
    defer?: 'visible' | 'idle' | 'eager';
    disableOnMobile?: boolean;
}

export interface WPRuntimeConfig {
    usedEffects?: string[];
    modular?: boolean;
    chunkBaseUrl?: string;
    autoObserve?: boolean;
    debugAutoOpen?: boolean;
    maxWebGLContexts?: number;
    maxWebGLContextsMobile?: number;
    mobileBreakpoint?: number;
    disableWebGLOnMobile?: boolean;
    disableOnSaveData?: boolean;
    lowEndGuard?: boolean;
    lcpSafe?: boolean;
    lazyViewportMargin?: string;
    isBuilderPreview?: boolean;
    lightweightEditor?: boolean;
    selectorRules?: WPSelectorRule[];
}

const WEBGL_EFFECTS = new Set([
    'aurora',
    'liquid-metal',
    'fluid',
    'ink',
    'aetheria',
    'prism-3d',
    'brush-reveal',
    'fracture-surface-reveal',
    'face-react',
    'starfield-warp',
]);

const ALL_KNOWN_EFFECTS = new Set([
    ...WEBGL_EFFECTS,
    'tilt-3d',
    'pendulum',
    'magnetic',
    'depth-carousel',
    'motion-scrub',
    'card-stack',
    'card-reveal',
    'typewriter',
    'count-up',
    'flip-card',
]);

const loaders = new Map<string, EffectLoader>();
const inflight = new Map<string, Promise<void>>();

function registerLoader(name: string, loader: EffectLoader): void {
    loaders.set(name, loader);
}

function registerPlugin(plugin: FXPlugin): void {
    if (!engine.has(plugin.name)) {
        engine.register(plugin);
    }
}

// ── 10 WebGL2 Effects (each code-split; WebGLQuad chunk NEVER loads on DOM-only pages) ──
registerLoader('aurora', async () => {
    const { auroraEffect } = await import('./effects/webgl/aurora');
    registerPlugin(auroraEffect);
});
registerLoader('liquid-metal', async () => {
    const { liquidMetalEffect } = await import('./effects/webgl/liquidMetal');
    registerPlugin(liquidMetalEffect);
});
registerLoader('fluid', async () => {
    const { fluidEffect } = await import('./effects/webgl/fluid');
    registerPlugin(fluidEffect);
});
registerLoader('ink', async () => {
    const { inkEffect } = await import('./effects/webgl/ink');
    registerPlugin(inkEffect);
});
registerLoader('aetheria', async () => {
    const { aetheriaEffect } = await import('./effects/webgl/aetheria');
    registerPlugin(aetheriaEffect);
});
registerLoader('prism-3d', async () => {
    const { prism3dEffect } = await import('./effects/webgl/prism3d');
    registerPlugin(prism3dEffect);
});
registerLoader('brush-reveal', async () => {
    const { brushRevealEffect } = await import('./effects/webgl/brushReveal');
    registerPlugin(brushRevealEffect);
});
registerLoader('fracture-surface-reveal', async () => {
    const { fractureSurfaceRevealEffect } = await import('./effects/webgl/fractureSurfaceReveal');
    registerPlugin(fractureSurfaceRevealEffect);
});
registerLoader('face-react', async () => {
    const { faceReactEffect } = await import('./effects/webgl/faceReact');
    registerPlugin(faceReactEffect);
});
registerLoader('starfield-warp', async () => {
    const { starfieldWarpEffect } = await import('./effects/webgl/patterns');
    registerPlugin(starfieldWarpEffect);
});

// ── 10 DOM Effects (zero WebGL dependency) ──
registerLoader('tilt-3d', async () => {
    const { tilt3dEffect } = await import('./effects/dom/tilt3d');
    registerPlugin(tilt3dEffect);
});
registerLoader('pendulum', async () => {
    const { pendulumEffect } = await import('./effects/dom/pendulum');
    registerPlugin(pendulumEffect);
});
registerLoader('magnetic', async () => {
    const { magneticEffect } = await import('./effects/dom/magnetic');
    registerPlugin(magneticEffect);
});
registerLoader('depth-carousel', async () => {
    const { depthCarouselEffect } = await import('./effects/dom/depthCarousel');
    registerPlugin(depthCarouselEffect);
});
registerLoader('motion-scrub', async () => {
    const { motionScrubEffect } = await import('./effects/dom/motionScrub');
    registerPlugin(motionScrubEffect);
});
registerLoader('card-stack', async () => {
    const { cardStackEffect } = await import('./effects/dom/cardStack');
    registerPlugin(cardStackEffect);
});
registerLoader('card-reveal', async () => {
    const { cardRevealEffect } = await import('./effects/dom/cardReveal');
    registerPlugin(cardRevealEffect);
});
registerLoader('typewriter', async () => {
    const { typewriterEffect } = await import('./effects/dom/text');
    registerPlugin(typewriterEffect);
});
registerLoader('count-up', async () => {
    const { countUpEffect } = await import('./effects/dom/text');
    registerPlugin(countUpEffect);
});
registerLoader('flip-card', async () => {
    const { flipCardEffect } = await import('./effects/dom/ui');
    registerPlugin(flipCardEffect);
});

function getConfig(): WPRuntimeConfig {
    if (typeof window === 'undefined') return {};
    return ((window as unknown as { FLUXFX_WP_RUNTIME?: WPRuntimeConfig }).FLUXFX_WP_RUNTIME) || {};
}

function camelToKebab(key: string): string {
    return key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();
}

function shouldSkipWebGL(el?: HTMLElement): boolean {
    if (typeof window === 'undefined') return false;
    if (el && el.getAttribute('data-fx-force') === 'true') return false;
    const cfg = getConfig();

    const bp = typeof cfg.mobileBreakpoint === 'number' && cfg.mobileBreakpoint > 0 ? cfg.mobileBreakpoint : 768;
    const isMobile = (window.innerWidth || 1024) < bp;
    if (cfg.disableWebGLOnMobile && isMobile) return true;

    const nav = navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
        deviceMemory?: number;
    };
    if (cfg.disableOnSaveData !== false && nav.connection?.saveData) {
        return true;
    }
    if (cfg.lowEndGuard !== false) {
        const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
        const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
        if (cores <= 2 && mem <= 2) return true;
    }
    if (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        el?.getAttribute('data-fx-respect-reduced-motion') !== 'false'
    ) {
        // Still allow non-WebGL or reduced-motion-aware effects; heavy feedback WebGL stays static
        return false;
    }
    return false;
}

function scheduleIdle(cb: () => void, timeoutMs = 450): void {
    const win = window as Window & {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(cb, { timeout: timeoutMs });
    } else {
        window.setTimeout(cb, 32);
    }
}

export async function ensureEffect(name: string): Promise<boolean> {
    const clean = String(name || '').trim();
    if (!clean) return false;
    if (engine.has(clean)) return true;

    const existing = inflight.get(clean);
    if (existing) {
        await existing;
        return engine.has(clean);
    }

    const loader = loaders.get(clean);
    if (!loader) return false;

    const p = loader()
        .catch((err) => {
            console.warn(`[FluxFX WP] Failed to load chunk for "${clean}":`, err);
        })
        .finally(() => {
            inflight.delete(clean);
        });
    inflight.set(clean, p);
    await p;
    return engine.has(clean);
}

/**
 * Upgrades universal builder CSS utility classes like `fx--tilt-3d`, `fx--aurora`,
 * `fx-defer-visible`, `fx-no-mobile`, `fx-quality-low` into `data-fx*` attributes.
 * Works in EVERY WordPress builder (Divi, WPBakery, Elementor Free, Beaver, Oxygen, Gutenberg).
 */
export function upgradeUtilityClasses(root: ParentNode = document): void {
    if (typeof document === 'undefined') return;
    const candidates: HTMLElement[] = [];
    if (typeof HTMLElement !== 'undefined' && root instanceof HTMLElement && root.className && String(root.className).includes('fx--')) {
        candidates.push(root);
    }
    root.querySelectorAll<HTMLElement>('[class*="fx--"]').forEach((el) => candidates.push(el));

    for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        const found: string[] = [];
        el.classList.forEach((cls) => {
            if (cls.startsWith('fx--')) {
                const eff = cls.slice(4);
                if (ALL_KNOWN_EFFECTS.has(eff)) found.push(eff);
            }
        });
        if (found.length === 0) continue;

        const existing = (el.getAttribute('data-fx') || el.getAttribute('data-fx-lazy') || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        const merged = Array.from(new Set([...existing, ...found])).join(' ');

        if (el.classList.contains('fx-defer-visible') && !el.hasAttribute('data-fx')) {
            el.setAttribute('data-fx-lazy', merged);
            el.setAttribute('data-fx-defer', 'visible');
        } else if (el.classList.contains('fx-defer-idle') && !el.hasAttribute('data-fx')) {
            el.setAttribute('data-fx-lazy', merged);
            el.setAttribute('data-fx-defer', 'idle');
        } else if (!el.hasAttribute('data-fx-lazy')) {
            el.setAttribute('data-fx', merged);
        }

        if (el.classList.contains('fx-no-mobile') && !el.hasAttribute('data-fx-disable-on-mobile')) {
            el.setAttribute('data-fx-disable-on-mobile', 'true');
        }
        if (el.classList.contains('fx-quality-low') && !el.hasAttribute('data-fx-quality')) {
            el.setAttribute('data-fx-quality', 'low');
        }
    }
}

/**
 * Applies Global / Per-Page CSS Selector rules from WP Admin to any matching DOM nodes.
 * Zero builder lock-in: targets Divi, WPBakery, WooCommerce, Oxygen, Beaver, Classic, etc.
 */
export function applySelectorRules(root: ParentNode = document): void {
    const cfg = getConfig();
    const rules = Array.isArray(cfg.selectorRules) ? cfg.selectorRules : [];
    if (rules.length === 0 || typeof document === 'undefined') return;

    for (let r = 0; r < rules.length; r++) {
        const rule = rules[r];
        if (!rule || typeof rule.selector !== 'string' || !rule.selector.trim() || !rule.effect) continue;
        if (!ALL_KNOWN_EFFECTS.has(rule.effect)) continue;

        let nodes: NodeListOf<HTMLElement>;
        try {
            nodes = root.querySelectorAll<HTMLElement>(rule.selector);
        } catch {
            continue;
        }

        nodes.forEach((el) => {
            if (el.dataset.fxRuleApplied?.includes(rule.effect)) return;
            const prevApplied = el.dataset.fxRuleApplied ? el.dataset.fxRuleApplied.split(',') : [];
            prevApplied.push(rule.effect);
            el.dataset.fxRuleApplied = prevApplied.join(',');

            const existing = (el.getAttribute('data-fx') || el.getAttribute('data-fx-lazy') || '')
                .trim()
                .split(/\s+/)
                .filter(Boolean);
            const nextEffects = Array.from(new Set([...existing, rule.effect])).join(' ');

            if (rule.defer === 'visible' || rule.defer === 'idle') {
                el.setAttribute('data-fx-lazy', nextEffects);
                el.setAttribute('data-fx-defer', rule.defer);
            } else {
                el.setAttribute('data-fx', nextEffects);
            }

            if (rule.disableOnMobile) {
                el.setAttribute('data-fx-disable-on-mobile', 'true');
            }
            if (Array.isArray(rule.colors) && rule.colors.length > 0 && !el.hasAttribute('data-fx-colors')) {
                el.setAttribute('data-fx-colors', rule.colors.join(','));
            }
            if (rule.props && typeof rule.props === 'object') {
                for (const [k, v] of Object.entries(rule.props)) {
                    if (v === undefined || v === null || v === '') continue;
                    const attr = 'data-fx-' + camelToKebab(k);
                    if (!el.hasAttribute(attr)) {
                        el.setAttribute(attr, Array.isArray(v) ? JSON.stringify(v) : String(v));
                    }
                }
            }
        });
    }
}

let lazyObserver: IntersectionObserver | null = null;
const observedLazy = new WeakSet<Element>();
const mountingElements = new WeakSet<Element>();

function isNearViewport(el: HTMLElement, marginPx = 300): boolean {
    if (el.classList.contains('fxp-page-layer')) return true;
    const style = window.getComputedStyle(el);
    if (style.position === 'fixed') return true;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    return rect.top <= vh + marginPx && rect.bottom >= -marginPx;
}

async function mountElementLazy(el: HTMLElement): Promise<void> {
    if (!el || !el.isConnected || mountingElements.has(el)) return;
    const cfg = getConfig();

    const lazyName = el.getAttribute('data-fx-lazy');
    if (lazyName) {
        const cur = (el.getAttribute('data-fx') || '').trim();
        const combined = Array.from(new Set([...cur.split(/\s+/), ...lazyName.trim().split(/\s+/)].filter(Boolean))).join(' ');
        if (combined) el.setAttribute('data-fx', combined);
        el.removeAttribute('data-fx-lazy');
    }

    const raw = (el.getAttribute('data-fx') || '').trim();
    if (!raw) return;

    const names = raw.split(/\s+/).filter(Boolean);
    const activeNames: string[] = [];

    for (let i = 0; i < names.length; i++) {
        const name = names[i];
        if (WEBGL_EFFECTS.has(name) && shouldSkipWebGL(el)) {
            continue;
        }
        activeNames.push(name);
    }
    if (activeNames.length === 0) return;

    // Inside builder previews, keep WebGL lightweight unless explicitly overridden
    if (cfg.isBuilderPreview && !el.hasAttribute('data-fx-quality')) {
        el.setAttribute('data-fx-quality', 'low');
    }

    mountingElements.add(el);
    try {
        await Promise.all(activeNames.map((n) => ensureEffect(n)));
        if (!el.isConnected) return;
        engine.scan(el);
    } finally {
        mountingElements.delete(el);
    }
}

function ensureLazyObserver(): IntersectionObserver | null {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return null;
    if (!lazyObserver) {
        const cfg = getConfig();
        const margin = typeof cfg.lazyViewportMargin === 'string' && cfg.lazyViewportMargin ? cfg.lazyViewportMargin : '300px 0px';
        lazyObserver = new IntersectionObserver(
            (entries) => {
                for (let i = 0; i < entries.length; i++) {
                    const entry = entries[i];
                    if (!entry.isIntersecting) continue;
                    const el = entry.target as HTMLElement;
                    lazyObserver?.unobserve(el);
                    void mountElementLazy(el);
                }
            },
            { rootMargin: margin }
        );
    }
    return lazyObserver;
}

export async function scanLazy(root: ParentNode = document): Promise<void> {
    if (typeof document === 'undefined') return;
    const cfg = getConfig();

    upgradeUtilityClasses(root);
    applySelectorRules(root);

    // Lightweight editor placeholder mode: show clean badges without spinning WebGL in heavy editors
    if (cfg.isBuilderPreview && cfg.lightweightEditor) {
        return;
    }

    const nodes: HTMLElement[] = [];
    if (typeof HTMLElement !== 'undefined' && root instanceof HTMLElement && (root.hasAttribute('data-fx') || root.hasAttribute('data-fx-lazy'))) {
        nodes.push(root);
    }
    root.querySelectorAll<HTMLElement>('[data-fx], [data-fx-lazy]').forEach((n) => nodes.push(n));

    const observer = ensureLazyObserver();

    for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        const deferMode = (el.getAttribute('data-fx-defer') || '').toLowerCase();

        if (deferMode === 'idle') {
            scheduleIdle(() => {
                if (!el.isConnected) return;
                if (observer && !isNearViewport(el, 350)) {
                    if (!observedLazy.has(el)) {
                        observedLazy.add(el);
                        observer.observe(el);
                    }
                } else {
                    void mountElementLazy(el);
                }
            });
            continue;
        }

        // Viewport-first lazy loading: never download chunks or create WebGL contexts for far below-the-fold sections!
        if (observer && (deferMode === 'visible' || !isNearViewport(el, 300))) {
            if (!observedLazy.has(el)) {
                observedLazy.add(el);
                observer.observe(el);
            }
            continue;
        }

        // LCP shield for fullscreen page backgrounds so hero text/images paint first
        if (cfg.lcpSafe !== false && el.classList.contains('fxp-page-layer')) {
            scheduleIdle(() => {
                void mountElementLazy(el);
            }, 350);
        } else {
            void mountElementLazy(el);
        }
    }

    // Lazily define <flux-pendulum> custom element ONLY if present on page
    if (document.querySelector('flux-pendulum') && typeof customElements !== 'undefined' && !customElements.get('flux-pendulum')) {
        await ensureEffect('pendulum');
        const { defineFluxElements } = await import('./elements/pendulumElement');
        defineFluxElements();
    }
}

export function bootDeferred(root: ParentNode = document): void {
    void scanLazy(root);
}

let domObserver: MutationObserver | null = null;
let pendingRoots = new Set<HTMLElement>();
let mutationTimer = 0;

export function autoObserve(): void {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined' || !document.body) return;
    if (domObserver) return;

    const cfg = getConfig();
    const debounceMs = cfg.isBuilderPreview ? 180 : 90;
    const hasSelectorRules = Array.isArray(cfg.selectorRules) && cfg.selectorRules.length > 0;

    function flush(): void {
        mutationTimer = 0;
        const batch = Array.from(pendingRoots);
        pendingRoots.clear();
        for (let i = 0; i < batch.length; i++) {
            const node = batch[i];
            if (node.isConnected) {
                void scanLazy(node);
            }
        }
    }

    function schedule(el: HTMLElement): void {
        pendingRoots.add(el);
        if (mutationTimer) window.clearTimeout(mutationTimer);
        mutationTimer = window.setTimeout(flush, debounceMs);
    }

    domObserver = new MutationObserver((mutations) => {
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'childList' && m.addedNodes.length > 0) {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    const n = m.addedNodes[j];
                    if (n.nodeType !== 1) continue;
                    const el = n as HTMLElement;
                    if (
                        el.hasAttribute('data-fx') ||
                        el.hasAttribute('data-fx-lazy') ||
                        String(el.className || '').includes('fx--') ||
                        el.querySelector('[data-fx], [data-fx-lazy], [class*="fx--"]') ||
                        hasSelectorRules
                    ) {
                        schedule(el);
                    }
                }
            }
        }
    });

    domObserver.observe(document.body, { childList: true, subtree: true });
}

function applyBudgetFromConfig(): void {
    const cfg = getConfig();
    const bp = typeof cfg.mobileBreakpoint === 'number' && cfg.mobileBreakpoint > 0 ? cfg.mobileBreakpoint : 768;
    const isMobile = typeof window !== 'undefined' && (window.innerWidth || 1024) < bp;
    const limit = isMobile
        ? (typeof cfg.maxWebGLContextsMobile === 'number' ? cfg.maxWebGLContextsMobile : 2)
        : (typeof cfg.maxWebGLContexts === 'number' ? cfg.maxWebGLContexts : 3);
    engine.setMaxWebGLContexts(Math.max(1, limit));
}

export const FluxFXWP = Object.assign(engine, {
    FluxEngine,
    ensureEffect,
    scanLazy,
    bootDeferred,
    autoObserve,
    upgradeUtilityClasses,
    applySelectorRules,
    isModular: true,
});

if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).FluxFX = FluxFXWP;
}

function bootWP(): void {
    applyBudgetFromConfig();
    void scanLazy(document);
    const cfg = getConfig();
    if (cfg.autoObserve !== false) {
        autoObserve();
    }
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootWP, { once: true });
    } else {
        bootWP();
    }
}

export default FluxFXWP;
