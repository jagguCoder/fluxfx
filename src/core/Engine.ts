import { performanceGuard, type ProtectionLabel, type ProtectionTier } from './PerformanceGuard';
import { Ticker } from './Ticker';
import { WebGLQuad } from './webGLQuad';
import type { FXInstance, FXOptions, FXPlugin } from './types';

interface ActiveEntry {
    el: HTMLElement;
    name: string;
    plugin: FXPlugin;
    instance: FXInstance;
    options: FXOptions;
    visible: boolean;
    faulted: boolean;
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
                if (entry.faulted) return;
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
            if (!entry.visible || entry.faulted || !entry.instance.update) return;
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
                if (!entry.visible || entry.faulted || !entry.instance.update) return;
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
        if (this.activeSet.size === 0 && this.removeVisibilitySub) {
            this.removeVisibilitySub();
            this.removeVisibilitySub = null;
        }
    }

    private bindWake(entry: ActiveEntry): void {
        entry.instance.onWake?.(() => {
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

        let instance: FXInstance;
        try {
            instance = plugin.mount(el, options);
        } catch (err) {
            console.error(`[FluxFX] Failed to mount "${name}":`, err);
            return () => { };
        }

        const pauseWhenHidden = options.pauseWhenHidden ?? true;
        let unobserve: (() => void) | null = null;
        let isCleanedUp = false;

        const entry: ActiveEntry = {
            el,
            name,
            plugin,
            instance,
            options: { ...options },
            visible: true,
            faulted: false,
            destroy: () => {
                if (isCleanedUp) return;
                isCleanedUp = true;
                unobserve?.();
                this.activeSet.delete(entry);
                map?.delete(name);
                try {
                    entry.instance.destroy();
                } catch (err) {
                    console.error(`[FluxFX] Cleanup error in "${name}":`, err);
                }
                this.cleanupEmptyEngine();
            },
        };

        if (pauseWhenHidden) {
            const observer = this.ensureObserver();
            if (observer) {
                let cbs = this.visibilityCallbacks.get(el);
                if (!cbs) {
                    cbs = new Set();
                    this.visibilityCallbacks.set(el, cbs);
                    observer.observe(el);
                }

                const onVis = (visible: boolean) => {
                    entry.visible = visible;
                    if (visible && !Ticker.isHidden) {
                        entry.instance.resume?.();
                    } else {
                        entry.instance.pause?.();
                    }
                    this.syncTickerState();
                };
                cbs.add(onVis);

                unobserve = () => {
                    cbs?.delete(onVis);
                    if (cbs && cbs.size === 0) {
                        observer.unobserve(el);
                        this.visibilityCallbacks.delete(el);
                    }
                };
            }
        }

        map.set(name, entry);
        this.activeSet.add(entry);
        this.bindWake(entry);
        this.ensureVisibilitySub();

        if (Ticker.isHidden) {
            entry.instance.pause?.();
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
        ]);
        const listProps = new Set(['colors', 'lightColors', 'darkColors', 'scrollColors']);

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
            } else if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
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