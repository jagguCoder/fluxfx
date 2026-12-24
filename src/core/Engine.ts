import { performanceGuard, type ProtectionLabel, type ProtectionTier } from './PerformanceGuard';
import { Ticker } from './Ticker';
import { WebGLQuad } from './webGLQuad';
import type { DevicePreset, FXInstance, FXOptions, FXPlugin } from './types';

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
    unobserve: (() => void) | null;
    destroy: () => void;
}

export interface FluxStats {
    mounted: number;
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

    private mountEntryInstance(entry: ActiveEntry): boolean {
        if (entry.instance) return true;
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
                if (allowed && !entry.instance) {
                    if (this.mountEntryInstance(entry)) changed = true;
                } else if (!allowed && entry.instance) {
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
        WebGLQuad.setMaxActiveContexts(limit);
    }

    public getStats(): FluxStats {
        let visible = 0;
        let pausedEffects = 0;
        let hasActiveDomEffect = false;
        const isDocHidden = Ticker.isHidden;

        this.activeSet.forEach((entry) => {
            if (!entry.instance) {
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

        const glStats = WebGLQuad.getRenderStats();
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
            visible,
            pausedEffects,
            activeLoops: Ticker.isRunning ? 1 : 0,
            registered: this.plugins.size,
            webglContexts: WebGLQuad.activeContexts,
            activeContexts: WebGLQuad.activeContexts,
            maxWebGLContexts: WebGLQuad.maxActiveContexts,
            suspendedContexts: WebGLQuad.suspendedContexts,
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

        if (this.isDeviceAllowed(entry.options)) {
            if (!this.mountEntryInstance(entry)) {
                map?.delete(name);
                return () => { };
            }
        }

        map.set(name, entry);
        this.activeSet.add(entry);
        this.ensureVisibilitySub();
        this.syncResizeWatcher();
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

        const allowed = this.isDeviceAllowed(merged);
        if (!allowed) {
            this.unmountEntryInstance(entry);
            this.syncTickerState();
            return true;
        }
        if (!entry.instance) {
            const ok = this.mountEntryInstance(entry);
            this.syncTickerState();
            return ok;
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
            entry.instance.destroy();
            entry.instance = entry.plugin.mount(el, merged);
            entry.faulted = false;
            this.bindWake(entry);
            if (!entry.visible || Ticker.isHidden) {
                entry.instance.pause?.();
            }
            this.syncTickerState();
            return true;
        } catch (err) {
            entry.faulted = true;
            console.error(`[FluxFX] Fallback remount error in "${name}":`, err);
            this.syncTickerState();
            return false;
        }
    }

    public scan(root: ParentNode = document): void {
        if (typeof document === 'undefined') return;
        const nodes = root.querySelectorAll<HTMLElement>('[data-fx]');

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

    public init(root?: ParentNode): void {
        if (typeof document === 'undefined') return;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.scan(root ?? document), {
                once: true,
            });
        } else {
            this.scan(root ?? document);
        }
    }

    public destroyAll(): void {
        const entries = Array.from(this.activeSet);
        for (let i = 0; i < entries.length; i++) {
            entries[i].destroy();
        }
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
            'hideOnLeave',
            'resetOnDoubleClick',
            'persistent',
        ]);
        const stringProps = new Set([
            'text',
            'prefix',
            'suffix',
            'scrambleChars',
            'cursorChar',
            'badge',
            'selector',
            'tabSelector',
            'cardSelector',
            'navSelector',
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
            } else if (listProps.has(prop)) {
                opts[prop] = trimmed
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
            } else if (prop === 'zones') {
                opts.zones = trimmed
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isFinite(n));
            } else if (!stringProps.has(prop) && trimmed !== '' && !Number.isNaN(Number(trimmed))) {
                opts[prop] = Number(trimmed);
            } else {
                opts[prop] = trimmed;
            }
        }
        return opts;
    }
}

export const engine = new FluxEngine();
export const Engine = engine;
