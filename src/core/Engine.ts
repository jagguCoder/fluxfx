import { performanceGuard, type ProtectionLabel, type ProtectionTier } from './PerformanceGuard';
import { Ticker } from './Ticker';
import {
    extractTexturePreloads,
    injectPreloadLinks,
    isElementNearViewport,
    scheduleAfterHydration,
    scheduleIdleTask,
} from './lcp';
import {
    getDefaultPendingMaxWebGL,
    getWebGLBridge,
    setMaxWebGLContextsBridge,
} from './webglRegistry';
import type { DeferMode, DevicePreset, FXInstance, FXOptions, FXPlugin } from './types';

const DEVICE_QUERIES: Record<Exclude<DevicePreset, 'all'>, string> = {
    mobile: '(max-width: 767px)',
    tablet: '(min-width: 768px) and (max-width: 1023px)',
    desktop: '(min-width: 1024px)',
};

function parseDevicesList(raw: unknown): Set<Exclude<DevicePreset, 'all'>> | 'all' {
    if (!raw || raw === 'all') return 'all';
    const parts = Array.isArray(raw)
        ? raw.map((v) => String(v).trim().toLowerCase())
        : String(raw)
              .split(',')
              .map((s) => s.trim().toLowerCase());
    if (parts.includes('all')) return 'all';
    const set = new Set<Exclude<DevicePreset, 'all'>>();
    for (const p of parts) {
        if (p === 'mobile' || p === 'tablet' || p === 'desktop') {
            set.add(p);
        }
    }
    return set.size > 0 ? set : 'all';
}

interface ActiveEntry {
    el: HTMLElement;
    name: string;
    plugin: FXPlugin;
    instance: FXInstance | null;
    options: FXOptions;
    visible: boolean;
    faulted: boolean;
    pendingMount: boolean;
    cancelDeferred: (() => void) | null;
    unobserve: (() => void) | null;
    destroy: () => void;
}

export interface FluxStats {
    mounted: number;
    deferred: number;
    visible: number;
    pausedEffects: number;
    activeLoops: number;
    registered: number;
    webglContexts: number;
    activeContexts: number;
    maxWebGLContexts: number;
    suspendedContexts: number;
    fps: number;
    frameTimeMs: number;
    reducedMotion: boolean;
    protectionTier: ProtectionTier;
    protectionLabel: ProtectionLabel;
}

export class FluxEngine {
    private plugins = new Map<string, FXPlugin>();
    private activeByElement = new WeakMap<HTMLElement, Map<string, ActiveEntry>>();
    private activeSet = new Set<ActiveEntry>();
    private visibilityObserver: IntersectionObserver | null = null;
    private visibilityCallbacks = new WeakMap<Element, Set<(visible: boolean) => void>>();
    private removeTicker: (() => void) | null = null;
    private removeVisibilitySub: (() => void) | null = null;
    private hasResizeListener = false;
    private resizeRaf = 0;

    private isDeviceAllowed(options: FXOptions): boolean {
        if (typeof window === 'undefined') return true;
        const width = window.innerWidth || document.documentElement?.clientWidth || 1024;
        const bp =
            typeof options.mobileBreakpoint === 'number' && options.mobileBreakpoint > 0
                ? options.mobileBreakpoint
                : 768;

        if (options.disableOnMobile && width < bp) return false;
        if (options.disableOnDesktop && width >= bp) return false;

        const device = typeof options.device === 'string' ? options.device.trim().toLowerCase() : 'all';
        if (device === 'desktop' && width < bp) return false;
        if (device === 'mobile' && width >= bp) return false;
        if (device === 'tablet' && (width < bp || width >= 1024)) return false;

        if (typeof options.minWidth === 'number' && width < options.minWidth) return false;
        if (typeof options.maxWidth === 'number' && width > options.maxWidth) return false;

        if (typeof window.matchMedia === 'function') {
            const customMedia = typeof options.media === 'string' ? options.media.trim() : '';
            if (customMedia) {
                try {
                    if (!window.matchMedia(customMedia).matches) return false;
                } catch {
                    console.warn(`[FluxFX] Invalid media query "${customMedia}", ignoring.`);
                }
            }

            const presetSet = parseDevicesList(options.devices);
            if (presetSet !== 'all') {
                let anyMatch = false;
                presetSet.forEach((preset) => {
                    if (window.matchMedia(DEVICE_QUERIES[preset]).matches) {
                        anyMatch = true;
                    }
                });
                if (!anyMatch) return false;
            }
        }
        return true;
    }

    private hasDeviceConstraints(options: FXOptions): boolean {
        return Boolean(
            (options.device && options.device !== 'all') ||
                (options.devices && options.devices !== 'all') ||
                (typeof options.media === 'string' && options.media.trim()) ||
                options.disableOnMobile ||
                options.disableOnDesktop ||
                typeof options.minWidth === 'number' ||
                typeof options.maxWidth === 'number'
        );
    }

    private resolveDeferMode(options: FXOptions): DeferMode {
        if (options.eager === true || options.defer === false) return false;
        const raw = options.defer;
        if (raw === 'idle' || raw === 'visible' || raw === 'hydration' || raw === 'auto') {
            return raw;
        }
        return 'auto';
    }

    private cancelEntryDeferred(entry: ActiveEntry): void {
        if (entry.cancelDeferred) {
            entry.cancelDeferred();
            entry.cancelDeferred = null;
        }
        entry.pendingMount = false;
    }

    private scheduleEntryMount(entry: ActiveEntry): void {
        if (entry.instance || entry.pendingMount) return;
        const mode = this.resolveDeferMode(entry.options);

        // Expose above-the-fold / priority texture URLs immediately to <link rel="preload"> so browser
        // fetches them in parallel with Critical CSS without wasting bandwidth on below-the-fold images.
        if (entry.options.preload !== false && typeof document !== 'undefined') {
            const near = isElementNearViewport(entry.el, 120);
            if (near || entry.options.priority === true) {
                const preloads = extractTexturePreloads(entry.options, true);
                if (preloads.length > 0) {
                    injectPreloadLinks(preloads);
                }
            }
        }

        if (mode === false || typeof window === 'undefined') {
            this.mountEntryInstance(entry);
            this.syncTickerState();
            return;
        }

        entry.pendingMount = true;
        const idleTimeout =
            typeof entry.options.deferTimeout === 'number' && entry.options.deferTimeout > 0
                ? entry.options.deferTimeout
                : 180;

        const commitMount = () => {
            entry.cancelDeferred = null;
            entry.pendingMount = false;
            if (!this.activeSet.has(entry) || !entry.el.isConnected) return;
            if (!this.isDeviceAllowed(entry.options)) return;
            if (this.mountEntryInstance(entry)) {
                this.syncTickerState();
            }
        };

        const pauseWhenHidden = entry.options.pauseWhenHidden ?? true;
        const needsVisibleFirst =
            mode === 'visible' || (mode === 'auto' && pauseWhenHidden && !isElementNearViewport(entry.el, 120));

        if (needsVisibleFirst && typeof IntersectionObserver !== 'undefined') {
            entry.visible = false;
            let cancelIdle: (() => void) | null = null;
            const io = new IntersectionObserver(
                (records) => {
                    const hit = records.some((r) => r.isIntersecting);
                    if (!hit) return;
                    io.disconnect();
                    entry.visible = true;
                    // Still yield to idle so scroll frames never hitch on shader compile
                    cancelIdle = scheduleIdleTask(commitMount, idleTimeout);
                },
                { rootMargin: '120px 0px', threshold: 0.01 }
            );
            io.observe(entry.el);
            entry.cancelDeferred = () => {
                io.disconnect();
                cancelIdle?.();
                cancelIdle = null;
            };
            return;
        }

        if (mode === 'idle') {
            entry.cancelDeferred = scheduleIdleTask(commitMount, idleTimeout);
            return;
        }

        // 'auto' (above-the-fold) or 'hydration': wait for hydration + first paint settle, then idle
        entry.cancelDeferred = scheduleAfterHydration(commitMount, { idleTimeout });
    }

    private mountEntryInstance(entry: ActiveEntry): boolean {
        if (entry.instance) return true;
        this.cancelEntryDeferred(entry);
        try {
            const instance = entry.plugin.mount(entry.el, entry.options);
            entry.instance = instance;
            entry.faulted = false;
            this.bindWake(entry);
            this.attachEntryObserver(entry);
            if (!entry.visible || Ticker.isHidden) {
                instance.pause?.();
            }
            return true;
        } catch (err) {
            entry.faulted = true;
            console.error(`[FluxFX] Failed to mount "${entry.name}":`, err);
            return false;
        }
    }

    private unmountEntryInstance(entry: ActiveEntry): void {
        this.cancelEntryDeferred(entry);
        entry.unobserve?.();
        entry.unobserve = null;
        if (!entry.instance) return;
        try {
            entry.instance.destroy();
        } catch (err) {
            console.error(`[FluxFX] Device toggle cleanup error in "${entry.name}":`, err);
        }
        entry.instance = null;
        entry.visible = true;
    }

    private attachEntryObserver(entry: ActiveEntry): void {
        const pauseWhenHidden = entry.options.pauseWhenHidden ?? true;
        if (!pauseWhenHidden || entry.unobserve) return;
        const observer = this.ensureObserver();
        if (!observer) return;

        let cbs = this.visibilityCallbacks.get(entry.el);
        if (!cbs) {
            cbs = new Set();
            this.visibilityCallbacks.set(entry.el, cbs);
            observer.observe(entry.el);
        }

        const onVis = (visible: boolean) => {
            entry.visible = visible;
            if (!entry.instance) return;
            if (visible && !Ticker.isHidden) {
                entry.instance.resume?.();
            } else {
                entry.instance.pause?.();
            }
            this.syncTickerState();
        };
        cbs.add(onVis);

        entry.unobserve = () => {
            cbs?.delete(onVis);
            if (cbs && cbs.size === 0) {
                observer.unobserve(entry.el);
                this.visibilityCallbacks.delete(entry.el);
            }
        };
    }

    private handleViewportResize = (): void => {
        if (this.resizeRaf) return;
        this.resizeRaf = requestAnimationFrame(() => {
            this.resizeRaf = 0;
            let changed = false;
            this.activeSet.forEach((entry) => {
                if (!this.hasDeviceConstraints(entry.options)) return;
                const allowed = this.isDeviceAllowed(entry.options);
                if (allowed && !entry.instance && !entry.pendingMount) {
                    this.scheduleEntryMount(entry);
                    changed = true;
                } else if (!allowed && (entry.instance || entry.pendingMount)) {
                    this.unmountEntryInstance(entry);
                    changed = true;
                }
            });
            if (changed) this.syncTickerState();
        });
    };

    private syncResizeWatcher(): void {
        if (typeof window === 'undefined') return;
        let needed = false;
        this.activeSet.forEach((entry) => {
            if (!needed && this.hasDeviceConstraints(entry.options)) needed = true;
        });

        if (needed && !this.hasResizeListener) {
            window.addEventListener('resize', this.handleViewportResize, { passive: true });
            this.hasResizeListener = true;
        } else if (!needed && this.hasResizeListener) {
            window.removeEventListener('resize', this.handleViewportResize);
            this.hasResizeListener = false;
            if (this.resizeRaf) {
                cancelAnimationFrame(this.resizeRaf);
                this.resizeRaf = 0;
            }
        }
    }

    private ensureObserver(): IntersectionObserver | null {
        if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
            return null;
        }
        if (!this.visibilityObserver) {
            this.visibilityObserver = new IntersectionObserver(
                (entries) => {
                    for (let i = 0; i < entries.length; i++) {
                        const entry = entries[i];
                        const cbs = this.visibilityCallbacks.get(entry.target);
                        if (!cbs) continue;
                        cbs.forEach((cb) => cb(entry.isIntersecting));
                    }
                },
                { rootMargin: '50px' }
            );
        }
        return this.visibilityObserver;
    }

    private ensureVisibilitySub(): void {
        if (this.removeVisibilitySub) return;
        this.removeVisibilitySub = Ticker.onVisibilityChange((hidden) => {
            this.activeSet.forEach((entry) => {
                if (entry.faulted || !entry.instance) return;
                if (hidden) {
                    entry.instance.pause?.();
                } else if (entry.visible) {
                    entry.instance.resume?.();
                }
            });
            this.syncTickerState();
        });
    }

    private hasActiveTickWork(): boolean {
        let needsTick = false;
        this.activeSet.forEach((entry) => {
            if (needsTick) return;
            if (!entry.visible || entry.faulted || !entry.instance?.update) return;
            if (entry.instance.isIdle?.()) return;
            needsTick = true;
        });
        return needsTick;
    }

    private syncTickerState(): void {
        if (this.hasActiveTickWork()) {
            this.ensureTicker();
        } else if (this.removeTicker) {
            this.removeTicker();
            this.removeTicker = null;
        }
    }

    private ensureTicker(): void {
        if (this.removeTicker) return;
        this.removeTicker = Ticker.add((timeSec, deltaSec) => {
            let anyStillActive = false;

            this.activeSet.forEach((entry) => {
                if (!entry.visible || entry.faulted || !entry.instance?.update) return;
                if (entry.instance.isIdle?.()) return;
                try {
                    entry.instance.update(timeSec, deltaSec);
                } catch (err) {
                    // Isolate faulty effect so it never kills other effects on the page
                    entry.faulted = true;
                    console.error(`[FluxFX] Runtime error in "${entry.name}" (auto-paused):`, err);
                    return;
                }
                if (!entry.instance.isIdle?.()) {
                    anyStillActive = true;
                }
            });

            if (!anyStillActive) {
                this.syncTickerState();
            }
        });
    }

    private cleanupEmptyEngine(): void {
        this.syncTickerState();
        this.syncResizeWatcher();
        if (this.activeSet.size === 0 && this.removeVisibilitySub) {
            this.removeVisibilitySub();
            this.removeVisibilitySub = null;
        }
    }

    private bindWake(entry: ActiveEntry): void {
        entry.instance?.onWake?.(() => {
            if (this.activeSet.has(entry)) {
                this.syncTickerState();
            }
        });
    }

    public register(plugin: FXPlugin): this {
        this.plugins.set(plugin.name, plugin);
        return this;
    }

    public has(name: string): boolean {
        return this.plugins.has(name);
    }




    public setMaxWebGLContexts(limit: number): void {
        setMaxWebGLContextsBridge(limit);
    }

    public getStats(): FluxStats {
        let visible = 0;
        let deferred = 0;
        let pausedEffects = 0;
        let hasActiveDomEffect = false;
        const isDocHidden = Ticker.isHidden;

        this.activeSet.forEach((entry) => {
            if (!entry.instance) {
                if (entry.pendingMount) deferred++;
                pausedEffects++;
                return;
            }
            if (entry.visible) visible++;
            const isIdle = entry.instance.isIdle?.() ?? false;
            if (isDocHidden || !entry.visible || entry.faulted || isIdle) {
                pausedEffects++;
            } else if (!entry.instance.isWebGL && entry.instance.isIdle) {
                hasActiveDomEffect = true;
            }
        });

        const reducedMotion =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const glBridge = getWebGLBridge();
        const glStats = glBridge
            ? glBridge.getRenderStats()
            : { activeRendering: 0, fps: 0, frameTimeMs: 0 };
        let fps = Ticker.fps;
        let frameTimeMs = Ticker.frameTimeMs;

        if (!isDocHidden && glStats.activeRendering > 0 && !hasActiveDomEffect) {
            fps = glStats.fps;
            frameTimeMs = glStats.frameTimeMs;
        } else if (isDocHidden) {
            fps = 0;
            frameTimeMs = 0;
        }

        const guard = performanceGuard.getSnapshot();

        return {
            mounted: this.activeSet.size,
            deferred,
            visible,
            pausedEffects,
            activeLoops: Ticker.isRunning ? 1 : 0,
            registered: this.plugins.size,
            webglContexts: glBridge ? glBridge.getActiveContexts() : 0,
            activeContexts: glBridge ? glBridge.getActiveContexts() : 0,
            maxWebGLContexts: glBridge
                ? glBridge.getMaxActiveContexts()
                : getDefaultPendingMaxWebGL(),
            suspendedContexts: glBridge ? glBridge.getSuspendedContexts() : 0,
            fps,
            frameTimeMs,
            reducedMotion,
            protectionTier: guard.tier,
            protectionLabel: guard.label,
        };
    }

    /**
     * Mounts an effect on a DOM element and returns a cleanup function.
     * React StrictMode safe and error-isolated.
     */
    public apply(el: HTMLElement, name: string, options: FXOptions = {}): () => void {
        const plugin = this.plugins.get(name);
        if (!plugin) {
            console.warn(`[FluxFX] Effect "${name}" is not registered.`);
            return () => { };
        }

        let map = this.activeByElement.get(el);
        if (!map) {
            map = new Map();
            this.activeByElement.set(el, map);
        }

        const prev = map.get(name);
        if (prev) {
            prev.destroy();
        }

        let isCleanedUp = false;

        const entry: ActiveEntry = {
            el,
            name,
            plugin,
            instance: null,
            options: { ...options },
            visible: true,
            faulted: false,
            pendingMount: false,
            cancelDeferred: null,
            unobserve: null,
            destroy: () => {
                if (isCleanedUp) return;
                isCleanedUp = true;
                this.unmountEntryInstance(entry);
                this.activeSet.delete(entry);
                map?.delete(name);
                this.cleanupEmptyEngine();
            },
        };

        map.set(name, entry);
        this.activeSet.add(entry);
        this.ensureVisibilitySub();
        this.syncResizeWatcher();

        if (this.isDeviceAllowed(entry.options)) {
            this.scheduleEntryMount(entry);
        }

        this.syncTickerState();

        return entry.destroy;
    }

    /**
     * Hot-updates options on an already-mounted effect without destroying its WebGL context.
     * Falls back to seamless in-place remount if the plugin does not implement setOptions().
     */
    public update(el: HTMLElement, name: string, options: FXOptions = {}): boolean {
        const map = this.activeByElement.get(el);
        const entry = map?.get(name);
        if (!entry) return false;

        entry.options = { ...entry.options, ...options };
        const merged = entry.options;
        this.syncResizeWatcher();

        // Keep preload hints synchronized if image sources changed before or after mount
        if (merged.preload !== false && typeof document !== 'undefined') {
            const preloads = extractTexturePreloads(merged, merged.priority ?? false);
            if (preloads.length > 0) injectPreloadLinks(preloads);
        }

        const allowed = this.isDeviceAllowed(merged);
        if (!allowed) {
            this.unmountEntryInstance(entry);
            this.syncTickerState();
            return true;
        }
        if (!entry.instance) {
            if (entry.pendingMount) {
                // Still awaiting deferred hydration/visibility — updated options will apply on mount
                return true;
            }
            this.scheduleEntryMount(entry);
            this.syncTickerState();
            return true;
        }

        if (entry.instance.setOptions) {
            try {
                entry.instance.setOptions(merged);
                this.syncTickerState();
                return true;
            } catch (err) {
                console.error(`[FluxFX] Hot-update error in "${name}":`, err);
                return false;
            }
        }

        // Fallback: swap instance in-place while preserving existing cleanup handle
        try {
            const prev = entry.instance;
            entry.instance = null;
            prev.destroy();
            entry.instance = entry.plugin.mount(el, merged);
            entry.faulted = false;
            this.bindWake(entry);
            if (!entry.visible || Ticker.isHidden) {
                entry.instance.pause?.();
            }
            this.syncTickerState();
            return true;
        } catch (err) {
            entry.instance = null;
            entry.faulted = true;
            console.error(`[FluxFX] Fallback remount error in "${name}":`, err);
            this.syncTickerState();
            return false;
        }
    }

    public scan(root: ParentNode = document): void {
        if (typeof document === 'undefined') return;
        const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-fx]'));
        if (
            typeof HTMLElement !== 'undefined' &&
            root instanceof HTMLElement &&
            root.hasAttribute('data-fx')
        ) {
            nodes.unshift(root);
        }

        nodes.forEach((el) => {
            const raw = el.getAttribute('data-fx');
            if (!raw) return;

            const names = raw.trim().split(/\s+/).filter(Boolean);
            const options = this.parseDatasetOptions(el);
            const existing = this.activeByElement.get(el);

            names.forEach((name) => {
                if (!existing?.has(name)) {
                    this.apply(el, name, options);
                }
            });
        });
    }

    private pendingInitRoots = new Set<ParentNode>();
    private domContentLoadedBound = false;

    public init(root?: ParentNode): void {
        if (typeof document === 'undefined') return;
        const target = root ?? document;
        if (document.readyState === 'loading') {
            this.pendingInitRoots.add(target);
            if (!this.domContentLoadedBound) {
                this.domContentLoadedBound = true;
                document.addEventListener(
                    'DOMContentLoaded',
                    () => {
                        this.domContentLoadedBound = false;
                        const roots = Array.from(this.pendingInitRoots);
                        this.pendingInitRoots.clear();
                        roots.forEach((r) => this.scan(r));
                    },
                    { once: true }
                );
            }
        } else {
            this.scan(target);
        }
    }

    /**
     * Re-reads dataset attributes on an element and hot-updates or remounts its effects.
     * Essential for live page builders (Elementor, Bricks, Gutenberg, Divi).
     */
    public refresh(el: HTMLElement): void {
        if (!el || !el.isConnected) return;
        const raw = el.getAttribute('data-fx') || '';
        const wanted = new Set(raw.trim().split(/\s+/).filter(Boolean));
        const existing = this.activeByElement.get(el);

        if (existing) {
            for (const [name, entry] of Array.from(existing.entries())) {
                if (!wanted.has(name)) {
                    entry.destroy();
                }
            }
        }

        if (wanted.size === 0) return;
        const options = this.parseDatasetOptions(el);
        wanted.forEach((name) => {
            if (existing?.has(name)) {
                this.update(el, name, options);
            } else {
                this.apply(el, name, options);
            }
        });
    }

    public destroyAll(): void {
        const entries = Array.from(this.activeSet);
        for (let i = 0; i < entries.length; i++) {
            entries[i].destroy();
        }
        this.visibilityObserver?.disconnect();
        this.visibilityObserver = null;
        getWebGLBridge()?.purgeRecycledContexts();
        performanceGuard.resetAll(true);
    }

    /** Destroys mounted effects except those inside Astro transition:persist subtrees. */
    public destroyTransient(): void {
        const entries = Array.from(this.activeSet);
        for (let i = 0; i < entries.length; i++) {
            const el = entries[i].el;
            if (el.closest('[data-astro-transition-persist]')) continue;
            entries[i].destroy();
        }
        if (this.activeSet.size === 0) {
            getWebGLBridge()?.purgeRecycledContexts();
            performanceGuard.resetAll(true);
        }
    }

    private splitSafeList(raw: string): string[] {
        const out: string[] = [];
        let cur = '';
        let depth = 0;
        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            if (ch === '(') depth++;
            else if (ch === ')' && depth > 0) depth--;
            if (ch === ',' && depth === 0) {
                // Keep data:image/...;base64,... intact
                if (/^data:[^,]*$/i.test(cur.trim())) {
                    cur += ch;
                    continue;
                }
                const item = cur.trim();
                if (item) out.push(item);
                cur = '';
            } else {
                cur += ch;
            }
        }
        const last = cur.trim();
        if (last) out.push(last);
        return out;
    }

    private parseDatasetOptions(el: HTMLElement): FXOptions {
        const opts: FXOptions = {};
        const booleanProps = new Set([
            'preserveBg',
            'adaptToSurface',
            'interactive',
            'trackScroll',
            'glare',
            'offscreen',
            'dynamicResolution',
            'pauseWhenHidden',
            'respectReducedMotion',
            'eager',
            'progressive',
            'preload',
            'priority',
            'nativeFallback',
            'ambient',
            'clickReveal',
            'focused',
            'wrap',
            'clickToFocus',
            'disableOnMobile',
            'disableOnDesktop',
            'clamp',
            'invert',
            'returnToIdle',
            'autoSwing',
            'draggable',
            'cycleOnSwing',
            'clipBoth',
            'allowHtml',
            'ropeHalo',
            'dynamicShadow',
            'badgeGlint',
            'shadow',
            'hideNavOnEnd',
            'lightMode',
            'parallax',
            'persistentFeedback',
            'feedbackFloat',
            'smooth',
            'autoHideNav',
            'fadeHidden',
            'autoPeek',
            'divider',
            'once',
            'crossfade',
            'loop',
            'scramble',
            'cursor',
            'resetOnDoubleClick',
            'persistent',
            'debugZones',
            'idleLife',
            'pinchAnywhere',
            'memory',
            'watchTyping',
        ]);
        const stringProps = new Set([
            'text',
            'prefix',
            'suffix',
            'scrambleChars',
            'cursorChar',
            'badge',
            'badgeImage',
            'badgeAlt',
            'selector',
            'tabSelector',
            'cardSelector',
            'navSelector',
            'nav',
            'src',
            'media',
            'baseSrc',
            'revealSrc',
            'topSrc',
            'bottomSrc',
            'baseImage',
            'revealImage',
            'depthMap',
            'depthSrc',
            'hurtSrc',
            'angrySrc',
            'shySrc',
            'happySrc',
            'blinkSrc',
            'talkSrc',
            'blushColor',
            'expressionMask',
            'deformMode',
            'audioSelector',
            'paperColor',
            'paperTint',
            'shadowColor',
            'color',
            'bgColor',
            'strokeColor',
            'glareColor',
            'dividerColor',
            'ropeColor',
            'badgeBg',
            'badgeColor',
            'locale',
            'separator',
            'defer',
        ]);
        const listProps = new Set(['colors', 'lightColors', 'darkColors', 'scrollColors', 'frames', 'sources', 'devices']);

        for (const [key, rawVal] of Object.entries(el.dataset)) {
            if (!key.startsWith('fx') || key === 'fx' || rawVal === undefined) continue;
            const rawProp = key.slice(2);
            const prop = rawProp.charAt(0).toLowerCase() + rawProp.slice(1);
            const trimmed = rawVal.trim();
            const lower = trimmed.toLowerCase();

            if (trimmed === '' && booleanProps.has(prop)) {
                opts[prop] = true;
            } else if (lower === 'true') {
                opts[prop] = true;
            } else if (lower === 'false') {
                opts[prop] = false;
            } else if (
                (prop === 'slides' || prop === 'customZones') &&
                trimmed.startsWith('[')
            ) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) opts[prop] = parsed;
                } catch {
                    // ignore malformed JSON array attribute
                }
            } else if (
                (prop === 'states' || prop === 'watchFocus' || prop === 'watchHover') &&
                trimmed.startsWith('{')
            ) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) opts[prop] = parsed;
                } catch {
                    // ignore malformed JSON object attribute
                }
            } else if (listProps.has(prop)) {
                opts[prop] = this.splitSafeList(trimmed);
            } else if (prop === 'zones') {
                opts.zones = trimmed
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isFinite(n));
            } else if (
                !stringProps.has(prop) &&
                trimmed !== '' &&
                Number.isFinite(Number(trimmed)) &&
                !/^0x/i.test(trimmed)
            ) {
                opts[prop] = Number(trimmed);
            } else {
                opts[prop] = trimmed;
            }
        }
        return opts;
    }
}

const globalEngineHost = globalThis as unknown as { __FLUXFX_ENGINE__?: FluxEngine };
export const engine: FluxEngine =
    globalEngineHost.__FLUXFX_ENGINE__ ??
    (globalEngineHost.__FLUXFX_ENGINE__ = new FluxEngine());
export const Engine = engine;
