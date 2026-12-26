import { BufferPool } from './BufferPool';
import { performanceGuard, type ProtectionTier } from './PerformanceGuard';
import { DynamicResolution } from './DynamicResolution';
import { scheduleIdleTask } from './lcp';
import { registerWebGLBridge } from './webglRegistry';
import { adaptPaletteForSurface, adaptPaletteForTheme, detectElementIsDark, getElementSurfaceRgba, toHexColor, type RgbTuple } from './color';
import {
    createWebGLWorker,
    supportsOffscreenCanvas,
    WORKER_VERTEX_SHADER,
} from './OffscreenWorker';
import { DEFAULT_VERTEX_SHADER, ShaderCache } from './ShaderCache';
import type { LayerMode, PerformanceOptions, QualityLevel, ThemeMode, UniformValue } from './types';

export interface WebGLQuadOptions extends PerformanceOptions {
    fragmentShader: string;
    vertexShader?: string;
    /** Optional Ping-Pong feedback shader (samples previous frame via `uniform sampler2D uPrevFrame`) */
    feedbackShader?: string;
    /** Feedback FBO resolution scale relative to canvas (default: 0.5) */
    feedbackScale?: number;
    /** Max pixel dimension on longest FBO edge so 4K/5K Retina stays silky smooth */
    feedbackMaxDim?: number;
    /** Keep full feedback resolution and avoid tier-based FBO reductions for persistent feedback */
    persistentFeedback?: boolean;
    /** Prefer RGBA16F half-float FBO textures with automatic RGBA8 fallback (default: true) */
    feedbackFloat?: boolean;
    /** Asynchronously defer WebGL2 context, shader compile & FBO allocation off critical path (default: true) */
    deferGpu?: boolean;
    /** Dual-state progressive layering: canvas fades in only after first frame + uBaseTexReady (default: true) */
    progressive?: boolean;
    /** Primary texture uniform name that must be ready before revealing canvas (auto-detected from textures) */
    readyTexture?: string | null;
    /** Native SSR fallback elements (e.g. <img>) kept visible until canvas reveals after uBaseTexReady */
    fallbackElements?: HTMLElement[];
    speed?: number;
    quality?: QualityLevel;
    colors?: [string, string, string] | string[];
    theme?: ThemeMode;
    lightColors?: string | [string, string, string] | string[];
    darkColors?: string | [string, string, string] | string[];
    scrollColors?: string[] | Array<[string, string]>;
    layer?: LayerMode;
    preserveBg?: boolean;
    adaptToSurface?: boolean;
    overlayOpacity?: number;
    uniforms?: Record<string, UniformValue>;
    textures?: Record<string, string>;
    interactive?: boolean;
}

interface PingPongTarget {
    fbo: WebGLFramebuffer;
    tex: WebGLTexture;
}

/**
 * Retina-tuned DPR ranges:
 * - Caps at 2.0 (native Retina sharpness without 3x phone fill-rate waste)
 * - Keeps medium/high >= 1.0 on Retina displays so shaders never look blurry
 */
const QUALITY_DPR_CAPS: Record<
    QualityLevel,
    { max: number; min: number; retinaMin: number; fboMaxDim: number }
> = {
    low: { max: 1.0, min: 0.65, retinaMin: 0.85, fboMaxDim: 512 },
    medium: { max: 2.0, min: 0.75, retinaMin: 1.0, fboMaxDim: 896 },
    high: { max: 2.0, min: 1.0, retinaMin: 1.25, fboMaxDim: 1152 },
};

const FULLSCREEN_TRIANGLE = new Float32Array([-1, -1, 3, -1, -1, 3]);
const CONTEXT_WARN_LIMIT = 12;

function isSafariBrowser(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS|OPR/i.test(ua);
}

function resolveDefaultMaxContexts(): number {
    if (typeof navigator === 'undefined') return 8;
    const ua = navigator.userAgent || '';
    const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
    return isSafariBrowser() || isMobile ? 6 : 8;
}

function nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
const AMBIENT_FPS = 30;
const ACTIVE_FPS = 60;
const INTERACTION_BOOST_MS = 1800;

function damp(lambda: number, dt: number): number {
    return 1 - Math.exp(-lambda * dt);
}

export class WebGLQuad {
    private static _activeContexts = 0;
    private static _maxContexts = resolveDefaultMaxContexts();
    private static instances = new Set<WebGLQuad>();
    private static recycledMainContexts: Array<{
        canvas: HTMLCanvasElement;
        gl: WebGL2RenderingContext;
    }> = [];

    private static acquireRecycledMainContext(): {
        canvas: HTMLCanvasElement;
        gl: WebGL2RenderingContext;
    } | null {
        while (this.recycledMainContexts.length > 0) {
            const entry = this.recycledMainContexts.pop()!;
            if (!entry.gl.isContextLost()) {
                return entry;
            }
        }
        return null;
    }

    private static recycleMainContext(
        canvas: HTMLCanvasElement,
        gl: WebGL2RenderingContext
    ): boolean {
        const poolCap = Math.max(this._maxContexts, resolveDefaultMaxContexts());
        if (this.recycledMainContexts.length >= poolCap) return false;
        this.recycledMainContexts.push({ canvas, gl });
        return true;
    }

    public static purgeRecycledContexts(): void {
        while (this.recycledMainContexts.length > 0) {
            const entry = this.recycledMainContexts.pop()!;
            try {
                if (!entry.gl.isContextLost()) {
                    entry.gl.getExtension('WEBGL_lose_context')?.loseContext();
                }
            } catch {
                // Ignore teardown error
            }
        }
    }

    public static get activeContexts(): number {
        return this._activeContexts;
    }

    public static get maxActiveContexts(): number {
        return this._maxContexts;
    }

    public static get suspendedContexts(): number {
        let count = 0;
        this.instances.forEach((quad) => {
            if (!quad.isDestroyed && quad.isBudgetSuspended) count++;
        });
        return count;
    }

    public static setMaxActiveContexts(limit: number): void {
        const next = Math.max(1, Math.floor(limit));
        if (next === this._maxContexts) return;
        this._maxContexts = next;
        this.enforceContextBudget();
        this.reclaimBudgetForWaiting();
    }

    private static pickEvictionVictim(
        requester: WebGLQuad | null,
        allowVisible: boolean
    ): WebGLQuad | null {
        let hiddenVictim: WebGLQuad | null = null;
        let visibleVictim: WebGLQuad | null = null;

        this.instances.forEach((quad) => {
            if (
                quad === requester ||
                quad.isDestroyed ||
                quad.isBudgetSuspended ||
                !quad.countedContext
            ) {
                return;
            }
            if (quad.isHiddenByViewport || quad.isPaused) {
                if (!hiddenVictim || quad.lastActiveAt < hiddenVictim.lastActiveAt) {
                    hiddenVictim = quad;
                }
            } else if (allowVisible && !quad.isPointerInside && quad.mouseDown === 0) {
                if (!visibleVictim || quad.lastActiveAt < visibleVictim.lastActiveAt) {
                    visibleVictim = quad;
                }
            }
        });

        return hiddenVictim ?? visibleVictim;
    }

    private static ensureContextBudget(
        requester: WebGLQuad,
        requesterOffscreen: boolean
    ): boolean {
        if (this._activeContexts < this._maxContexts) return true;
        if (requesterOffscreen) return false;
        const victim = this.pickEvictionVictim(requester, true);
        if (!victim) return false;
        victim.suspendContextForBudget();
        return this._activeContexts < this._maxContexts;
    }

    private static enforceContextBudget(): void {
        while (this._activeContexts > this._maxContexts) {
            const victim = this.pickEvictionVictim(null, true);
            if (!victim) break;
            victim.suspendContextForBudget();
        }
    }

    private static reclaimBudgetForWaiting(): void {
        while (this._activeContexts < this._maxContexts) {
            let candidate: WebGLQuad | null = null;
            this.instances.forEach((quad) => {
                if (
                    quad.isDestroyed ||
                    !quad.isBudgetSuspended ||
                    quad.isPaused ||
                    quad.isHiddenByViewport
                ) {
                    return;
                }
                if (!candidate || quad.lastActiveAt > candidate.lastActiveAt) {
                    candidate = quad;
                }
            });
            if (!candidate) break;
            if (!(candidate as WebGLQuad).restoreContextFromBudget()) break;
        }
    }

    public static getRenderStats(): {
        activeRendering: number;
        fps: number;
        frameTimeMs: number;
    } {
        let activeRendering = 0;
        let maxFps = 0;
        let frameTimeAtMax = 0;

        this.instances.forEach((quad) => {
            if (
                quad.isDestroyed ||
                quad.isPaused ||
                quad.isHiddenByViewport ||
                quad.isReducedMotion ||
                quad.isContextLost ||
                quad.isSurvivalSuspended
            ) {
                return;
            }
            if (quad.reportedFps > 0) {
                activeRendering++;
                if (quad.reportedFps > maxFps) {
                    maxFps = quad.reportedFps;
                    frameTimeAtMax = quad.reportedFrameTimeMs;
                }
            }
        });

        return { activeRendering, fps: maxFps, frameTimeMs: frameTimeAtMax };
    }

    private container: HTMLElement;
    private canvas: HTMLCanvasElement;
    private options: WebGLQuadOptions;
    private resizeObserver: ResizeObserver | null = null;
    private visibilityObserver: IntersectionObserver | null = null;
    private reducedMotionQuery: MediaQueryList | null = null;
    private dprMediaQuery: MediaQueryList | null = null;

    // Offscreen Worker mode
    private worker: Worker | null = null;
    private isOffscreen = false;

    // Main-thread mode (Safari / fallback)
    private gl: WebGL2RenderingContext | null = null;
    private programEntry: ReturnType<typeof ShaderCache.getOrCreateProgram> | null = null;
    private feedbackProgramEntry: ReturnType<typeof ShaderCache.getOrCreateProgram> | null = null;
    private vao: WebGLVertexArrayObject | null = null;
    private vbo: WebGLBuffer | null = null;
    private dynamicRes: DynamicResolution | null = null;
    private lastRenderNow = 0;
    private lastDrawNow = 0;
    private lastTargetFps = 0;
    private prevFrameDrew = false;
    private avgDrawDeltaMs = 0;
    private boostUntil = 0;
    private reportedFps = 0;
    private reportedFrameTimeMs = 0;
    private elapsedSec = 0;
    private lastDeltaSec = 0.01667;
    private currentSpeed = 1.0;
    private targetSpeed = 1.0;
    private needsResize = false;

    // Optional Ping-Pong FBO (main thread)
    private pingPong: [PingPongTarget, PingPongTarget] | null = null;
    private fboW = 1;
    private fboH = 1;
    private fboFormat = 0;
    private fboType = 0;
    private readIdx = 0;
    private writeIdx = 1;
    private feedbackScale: number;
    private baseFeedbackMaxDim: number;
    private feedbackMaxDim: number;
    private feedbackFloat: boolean;

    private customUniforms = new Map<string, UniformValue>();
    private textureUrls = new Map<string, string>();
    private textureUnits = new Map<string, number>();
    private loadedImages = new Map<
        string,
        { url: string; img: HTMLImageElement; width: number; height: number }
    >();
    private mainTextures = new Map<string, { unit: number; tex: WebGLTexture }>();
    private textureLoadTokens = new Map<string, number>();
    private nextTextureUnit = 1;
    private mouse = BufferPool.acquireVec2(0.5, 0.5);
    private targetMouse = BufferPool.acquireVec2(0.5, 0.5);
    private mouseVel = BufferPool.acquireVec2(0, 0);
    private mouseDown = 0;
    private mouseActive = 0;
    private targetMouseActive = 0;
    private isPointerInside = false;

    private scroll = 0;
    private targetScroll = 0;
    private scrollVel = 0;
    private trackScroll: boolean;
    private hasScrollListener = false;

    private width = 1;
    private height = 1;
    private isPaused = false;
    private isHiddenByViewport = false;
    private isContextLost = false;
    private isReducedMotion = false;
    private respectReducedMotion: boolean;
    private isDestroyed = false;
    private wakeCallback: (() => void) | null = null;
    private ambientFps = AMBIENT_FPS;
    private activeFps = ACTIVE_FPS;
    private protectionTier: ProtectionTier = performanceGuard.tier;
    private isSurvivalSuspended = false;
    private unsubscribeGuard: (() => void) | null = null;
    private isBudgetSuspended = false;
    private lastActiveAt = nowMs();
    private hasDocVisibilityListener = false;
    private interactive: boolean;
    private hasPointerListener = false;
    private countedContext = false;
    private isBodyMount = false;
    private origBodyMinHeight = '';
    private themeMode: ThemeMode = 'auto';
    private resolvedDarkTheme = true;
    private currentTheme = 1.0;
    private themeTweenRaf = 0;
    private colorSchemeQuery: MediaQueryList | null = null;
    private themeMutationObserver: MutationObserver | null = null;
    private basePaletteRgb: RgbTuple[] = [];
    private activePaletteRgb: RgbTuple[] = [];
    private scrollStopsRgb: RgbTuple[] = [];
    private lastScrollColorT = -1;
    private hasScrollColorListener = false;
    private scrollColorRaf = 0;
    private hasTouchListener = false;
    private touchBurstTimer = 0;
    private touchLeaveTimer = 0;
    private layerMode: LayerMode = 'background';
    private adaptToSurface = false;
    private rawBasePaletteRgb: RgbTuple[] = [];
    private lastSurfaceEl: HTMLElement | null = null;
    private lastSurfaceKey = '';
    private lastSurfaceCheckAt = 0;
    private isSurfaceAdapted = false;
    private isFixedFullscreen = false;
    private cachedRect: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null = null;
    private rectDirty = true;
    private hasRectListeners = false;

    // LCP-zero-impact async GPU init & dual-state progressive layering
    private progressive = true;
    private deferGpu = true;
    private pendingGpuInit = false;
    private cancelGpuInit: (() => void) | null = null;
    private readyTextureName: string | null = null;
    private hasRevealedCanvas = false;
    private fallbackRevealRaf = 0;
    private managedFallbacks: Array<{ el: HTMLElement; origOpacity: string; origPointer: string; origTransition: string }> = [];

    private detectReadyTextureName(
        explicit: string | null | undefined,
        textures?: Record<string, string>
    ): string | null {
        if (explicit !== undefined) {
            if (!explicit) return null;
            if (!textures || (textures[explicit] && textures[explicit].trim() !== '')) {
                return explicit;
            }
            return null;
        }
        if (!textures) return null;
        if (textures.uBaseTex && textures.uBaseTex.trim() !== '') return 'uBaseTex';
        if (textures.uTopTex && textures.uTopTex.trim() !== '') return 'uTopTex';
        return null;
    }

    private registerFallbackElements(explicit?: HTMLElement[]): void {
        const found = new Set<HTMLElement>();
        if (Array.isArray(explicit)) {
            for (let i = 0; i < explicit.length; i++) {
                if (explicit[i]) found.add(explicit[i]);
            }
        }
        const autoNodes = this.container.querySelectorAll<HTMLElement>(
            ':scope > [data-fx-lcp-fallback], :scope > [data-fx-poster]'
        );
        for (let i = 0; i < autoNodes.length; i++) {
            found.add(autoNodes[i]);
        }
        found.forEach((node) => {
            this.managedFallbacks.push({
                el: node,
                origOpacity: node.style.opacity,
                origPointer: node.style.pointerEvents,
                origTransition: node.style.transition,
            });
        });
    }

    private hideFallbacksAfterReveal(): void {
        if (this.managedFallbacks.length === 0 || this.isDestroyed) return;
        const applyHide = () => {
            this.fallbackRevealRaf = 0;
            if (this.isDestroyed || !this.hasRevealedCanvas) return;
            for (let i = 0; i < this.managedFallbacks.length; i++) {
                const item = this.managedFallbacks[i];
                if (!this.isReducedMotion) {
                    item.el.style.transition = item.origTransition
                        ? `${item.origTransition}, opacity 200ms ease`
                        : 'opacity 200ms ease';
                }
                item.el.style.opacity = '0';
                item.el.style.pointerEvents = 'none';
            }
        };
        if (typeof requestAnimationFrame === 'function') {
            if (this.fallbackRevealRaf) cancelAnimationFrame(this.fallbackRevealRaf);
            this.fallbackRevealRaf = requestAnimationFrame(applyHide);
        } else {
            applyHide();
        }
    }

    private restoreFallbacks(restoreOriginal = false): void {
        if (this.fallbackRevealRaf) {
            cancelAnimationFrame(this.fallbackRevealRaf);
            this.fallbackRevealRaf = 0;
        }
        for (let i = 0; i < this.managedFallbacks.length; i++) {
            const item = this.managedFallbacks[i];
            if (restoreOriginal) {
                item.el.style.opacity = item.origOpacity;
                item.el.style.pointerEvents = item.origPointer;
                item.el.style.transition = item.origTransition;
            } else {
                item.el.style.opacity = item.origOpacity || '1';
                item.el.style.pointerEvents = item.origPointer;
            }
        }
    }

    public get uBaseTexReady(): boolean {
        if (!this.readyTextureName) return true;
        const val = this.customUniforms.get(`${this.readyTextureName}Ready`);
        return typeof val === 'number' && val >= 0.5;
    }

    public get isReady(): boolean {
        return this.hasRevealedCanvas && this.uBaseTexReady;
    }

    private markCanvasReady(): void {
        if (this.isDestroyed || this.hasRevealedCanvas) return;
        if (!this.uBaseTexReady) return;
        this.hasRevealedCanvas = true;
        this.applyCanvasLayerStyle();
        this.container.setAttribute('data-fx-ready', 'true');
        this.hideFallbacksAfterReveal();
        try {
            this.container.dispatchEvent(
                new CustomEvent('fluxfx:ready', {
                    bubbles: false,
                    detail: { uBaseTexReady: this.uBaseTexReady },
                })
            );
        } catch {
            // Ignore synthetic CustomEvent errors in non-DOM environments
        }
    }

    private scheduleGpuInit(): void {
        if (this.isDestroyed || this.countedContext || this.isBudgetSuspended) return;
        if (this.cancelGpuInit) return;
        this.pendingGpuInit = true;
        this.cancelGpuInit = scheduleIdleTask(() => {
            this.cancelGpuInit = null;
            if (this.isDestroyed || this.isHiddenByViewport || this.isPaused) return;
            this.initializeGpuPipeline();
        }, 90);
    }

    private initializeGpuPipeline(): void {
        if (this.isDestroyed || this.countedContext) return;
        this.pendingGpuInit = false;
        if (this.cancelGpuInit) {
            this.cancelGpuInit();
            this.cancelGpuInit = null;
        }

        // Refresh geometry right before allocating canvas/FBO so dimensions are exact post-layout
        this.rectDirty = true;
        const rect = this.getCachedRect();
        this.width = Math.max(1, Math.floor(rect.width));
        this.height = Math.max(1, Math.floor(rect.height));

        const { minDpr, maxDpr } = this.resolveDprBounds();
        const enableDynamicRes = this.options.dynamicResolution ?? true;
        const preferOffscreen = this.options.offscreen ?? true;

        if (WebGLQuad.ensureContextBudget(this, false)) {
            if (preferOffscreen && supportsOffscreenCanvas()) {
                this.initOffscreenMode(this.options, minDpr, maxDpr, enableDynamicRes);
            } else {
                this.initMainThreadMode(this.options, minDpr, maxDpr, enableDynamicRes);
            }
            this.reuploadLoadedTextures();
            this.syncDocVisibilityListener();
            this.wakeCallback?.();
        } else {
            this.isBudgetSuspended = true;
            this.applyBudgetFallbackStyle();
        }
    }

    constructor(container: HTMLElement, options: WebGLQuadOptions) {
        this.container = container;
        this.options = { ...options };
        this.interactive = options.interactive ?? true;
        this.respectReducedMotion = options.respectReducedMotion ?? true;
        this.trackScroll = options.trackScroll ?? false;
        this.feedbackScale = options.feedbackScale ?? 0.5;
        this.feedbackFloat = options.feedbackFloat ?? true;
        this.progressive = options.progressive ?? true;
        this.deferGpu = options.deferGpu ?? true;
        this.readyTextureName = this.detectReadyTextureName(options.readyTexture, options.textures);

        WebGLQuad.instances.add(this);

        const quality = options.quality ?? 'medium';
        const cap = QUALITY_DPR_CAPS[quality] ?? QUALITY_DPR_CAPS.medium;
        this.baseFeedbackMaxDim = options.feedbackMaxDim ?? cap.fboMaxDim;
        const initialTier = this.resolveTierConfig();
        this.ambientFps = initialTier.ambientFps;
        this.activeFps = initialTier.activeFps;
        this.feedbackMaxDim = initialTier.feedbackMaxDim;
        this.isSurvivalSuspended = initialTier.suspended;

        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
            this.isReducedMotion = this.respectReducedMotion && this.reducedMotionQuery.matches;
        }

        this.isBodyMount =
            typeof document !== 'undefined' && this.container === document.body;

        const computed = window.getComputedStyle(this.container);
        this.isFixedFullscreen =
            this.isBodyMount ||
            (computed.position === 'fixed' && this.container.classList.contains('fxp-page-layer'));
        if (computed.position === 'static') {
            this.container.style.position = 'relative';
        }
        this.container.style.isolation = 'isolate';

        if (this.isBodyMount) {
            this.origBodyMinHeight = this.container.style.minHeight;
            if (!this.container.style.minHeight) {
                this.container.style.minHeight = '100dvh';
            }
        }

        // Discover native SSR fallback images before inserting canvas so canvas overlays cleanly
        this.registerFallbackElements(options.fallbackElements);

        this.canvas = document.createElement('canvas');
        this.canvas.setAttribute('data-fluxfx-canvas', 'true');
        this.canvas.style.position = this.isBodyMount ? 'fixed' : 'absolute';
        this.canvas.style.inset = '0';
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
        this.canvas.style.pointerEvents = 'none';
        this.canvas.style.display = 'block';
        if (this.progressive && !this.isReducedMotion) {
            this.canvas.style.transition = 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)';
        }

        if (this.managedFallbacks.length > 0 && (options.layer ?? 'background') !== 'overlay') {
            // Place canvas immediately after native fallback <img> so it composites ABOVE fallback at z-index: 0
            // while remaining strictly BEHIND z-index: 1+ UI overlays/buttons/headings.
            const anchor = this.managedFallbacks[this.managedFallbacks.length - 1].el;
            anchor.after(this.canvas);
        } else {
            this.container.prepend(this.canvas);
        }

        this.layerMode = options.layer ?? 'background';
        this.adaptToSurface = options.adaptToSurface ?? false;
        this.hasRevealedCanvas = !this.progressive;
        this.applyCanvasLayerStyle();

        this.themeMode = options.theme ?? 'auto';
        this.resolvedDarkTheme = this.detectDarkTheme(this.themeMode);
        this.currentTheme = this.resolvedDarkTheme ? 1.0 : 0.0;

        const rect = this.isBodyMount
            ? {
                  width: typeof window !== 'undefined' ? window.innerWidth || 1 : 1,
                  height: typeof window !== 'undefined' ? window.innerHeight || 1 : 1,
                  top: 0,
                  left: 0,
                  right: typeof window !== 'undefined' ? window.innerWidth || 1 : 1,
                  bottom: typeof window !== 'undefined' ? window.innerHeight || 1 : 1,
              }
            : this.container.getBoundingClientRect();
        this.width = Math.max(1, Math.floor(rect.width));
        this.height = Math.max(1, Math.floor(rect.height));

        if (this.trackScroll) {
            const initial = this.computeScrollProgress();
            this.scroll = initial;
            this.targetScroll = initial;
        }

        this.seedUniformsFromOptions(options, true);

        const vh = typeof window !== 'undefined' ? window.innerHeight || 0 : 0;
        const vw = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
        const initiallyOffscreen =
            (options.pauseWhenHidden ?? true) &&
            vh > 0 &&
            (rect.bottom < -80 || rect.top > vh + 80 || rect.right < -80 || rect.left > vw + 80);

        if (initiallyOffscreen) {
            this.isHiddenByViewport = true;
            this.pendingGpuInit = true;
        }

        this.bindObservers(options.pauseWhenHidden ?? true);
        this.unsubscribeGuard = performanceGuard.onTierChange(this.handleProtectionTierChange);

        // Kick off texture discovery/reuse immediately (reuses pre-decoded SSR <img> without duplicate fetch)
        this.syncTexturesFromOptions(options.textures);

        // Non-blocking GPU/shader/FBO allocation: never allocate GPU memory while offscreen,
        // and execute asynchronously via idle scheduling when visible.
        if (!initiallyOffscreen) {
            if (this.deferGpu) {
                this.scheduleGpuInit();
            } else {
                this.initializeGpuPipeline();
            }
        }
    }

    private boostInteraction(durationMs = INTERACTION_BOOST_MS): void {
        const until = performance.now() + durationMs;
        if (until > this.boostUntil) {
            this.boostUntil = until;
        }
    }

    private resetFrameTracking(): void {
        this.lastRenderNow = 0;
        this.lastDrawNow = 0;
        this.lastTargetFps = 0;
        this.prevFrameDrew = false;
        this.avgDrawDeltaMs = 0;
        this.reportedFps = 0;
        this.reportedFrameTimeMs = 0;
    }

    private resolveTierConfig(): {
        ambientFps: number;
        activeFps: number;
        feedbackMaxDim: number;
        suspended: boolean;
    } {
        const base = this.baseFeedbackMaxDim;
        if (this.protectionTier === 1) {
            return {
                ambientFps: AMBIENT_FPS,
                activeFps: ACTIVE_FPS,
                feedbackMaxDim: Math.max(256, Math.round(base * 0.75)),
                suspended: false,
            };
        }
        if (this.protectionTier === 2) {
            return {
                ambientFps: 20,
                activeFps: 30,
                feedbackMaxDim: Math.max(256, Math.round(base * 0.55)),
                suspended: false,
            };
        }
        if (this.protectionTier >= 3) {
            return {
                ambientFps: 15,
                activeFps: 30,
                feedbackMaxDim: Math.max(256, Math.round(base * 0.5)),
                suspended: !this.isPointerInside && this.mouseDown === 0,
            };
        }
        return {
            ambientFps: AMBIENT_FPS,
            activeFps: ACTIVE_FPS,
            feedbackMaxDim: base,
            suspended: false,
        };
    }

    private resolveDprBounds(): { minDpr: number; maxDpr: number } {
        const quality = this.options.quality ?? 'medium';
        const cap = QUALITY_DPR_CAPS[quality] ?? QUALITY_DPR_CAPS.medium;
        const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const isRetina = deviceDpr >= 1.5;

        const baseMax = this.options.maxDpr ?? Math.min(deviceDpr, cap.max);
        const defaultMin = isRetina ? cap.retinaMin : cap.min;
        const baseMin = this.options.minDpr ?? Math.min(defaultMin, baseMax);

        if (this.protectionTier === 1) {
            const maxDpr = Math.max(0.65, Number((baseMax * 0.75).toFixed(2)));
            const minDpr = Math.min(baseMin, maxDpr);
            return { minDpr, maxDpr };
        }
        if (this.protectionTier >= 2) {
            const maxDpr = Math.max(0.55, Math.min(baseMin, Number((baseMax * 0.6).toFixed(2))));
            return { minDpr: maxDpr, maxDpr };
        }

        return { minDpr: baseMin, maxDpr: baseMax };
    }

    private computeScrollProgress(): number {
        if (typeof window === 'undefined') return 0;
        const rect = this.container.getBoundingClientRect();
        const vh = window.innerHeight || 1;
        const total = vh + rect.height;
        if (total <= 0) return 0;
        return Math.min(1, Math.max(0, (vh - rect.top) / total));
    }

    private markContextActive(): void {
        if (this.countedContext) return;
        this.countedContext = true;
        WebGLQuad._activeContexts++;
        if (WebGLQuad._activeContexts > CONTEXT_WARN_LIMIT) {
            console.warn(
                `[FluxFX] ${WebGLQuad._activeContexts} active WebGL contexts detected. Browsers typically cap contexts around 8–16; consider limiting simultaneous WebGL backgrounds.`
            );
        }
    }

    private markContextReleased(): void {
        if (!this.countedContext) return;
        this.countedContext = false;
        WebGLQuad._activeContexts = Math.max(0, WebGLQuad._activeContexts - 1);
    }

    private uniformVec3Css(name: string, fallback: [number, number, number], alpha = 1): string {
        const v = this.customUniforms.get(name);
        let r = fallback[0];
        let g = fallback[1];
        let b = fallback[2];
        if (v && typeof v !== 'number' && v.length >= 3) {
            r = Math.round(Math.min(1, Math.max(0, v[0])) * 255);
            g = Math.round(Math.min(1, Math.max(0, v[1])) * 255);
            b = Math.round(Math.min(1, Math.max(0, v[2] ?? 0)) * 255);
        }
        return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha})` : `rgb(${r}, ${g}, ${b})`;
    }

    private applyBudgetFallbackStyle(): void {
        if (this.isDestroyed) return;
        // If native SSR fallback <img> elements exist, keep them cleanly visible instead of painting a gradient over them
        if (this.managedFallbacks.length > 0) {
            this.hasRevealedCanvas = false;
            this.canvas.style.opacity = '0';
            this.container.removeAttribute('data-fx-ready');
            this.restoreFallbacks(false);
            return;
        }
        const transparentVal = this.customUniforms.get('uTransparentBg');
        const isTransparent = typeof transparentVal === 'number' && transparentVal > 0.5;
        const bgVal = this.customUniforms.get('uBgColor');
        const hasBg =
            bgVal &&
            typeof bgVal !== 'number' &&
            bgVal.length >= 3 &&
            bgVal[0] + bgVal[1] + (bgVal[2] ?? 0) > 0.003;

        const c1 = this.uniformVec3Css('uColor1', [99, 102, 241], isTransparent ? 0.38 : 0.45);
        const c2 = this.uniformVec3Css('uColor2', [6, 182, 212], isTransparent ? 0.32 : 0.38);
        const c3 = this.uniformVec3Css('uColor3', [244, 63, 94], isTransparent ? 0.22 : 0.28);
        const base = isTransparent
            ? 'transparent'
            : hasBg
              ? this.uniformVec3Css('uBgColor', [6, 8, 16], 1)
              : '#070a14';

        this.canvas.style.background =
            `radial-gradient(circle at 22% 28%, ${c1}, transparent 60%), ` +
            `radial-gradient(circle at 78% 72%, ${c2}, transparent 62%), ` +
            `radial-gradient(circle at 55% 45%, ${c3}, transparent 68%), ${base}`;
    }

    private syncDocVisibilityListener(): void {
        if (typeof document === 'undefined') return;
        if (this.isOffscreen && !this.hasDocVisibilityListener) {
            document.addEventListener('visibilitychange', this.handleDocVisibility);
            this.hasDocVisibilityListener = true;
        } else if (!this.isOffscreen && this.hasDocVisibilityListener) {
            document.removeEventListener('visibilitychange', this.handleDocVisibility);
            this.hasDocVisibilityListener = false;
        }
    }

    private releaseMainThreadContext(keepPlaceholder: boolean): void {
        if (!this.gl) {
            if (!keepPlaceholder) {
                this.canvas.remove();
            }
            return;
        }

        const gl = this.gl;
        const lost = gl.isContextLost();

        if (!lost) {
            this.destroyPingPongMain();
            this.destroyMainTextures();
            if (this.vbo) gl.deleteBuffer(this.vbo);
            if (this.vao) gl.deleteVertexArray(this.vao);
            ShaderCache.disposeContext(gl);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            gl.useProgram(null);
            gl.viewport(0, 0, 1, 1);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            this.canvas.width = 1;
            this.canvas.height = 1;

            const canvasToPool = this.canvas;
            if (keepPlaceholder) {
                const placeholder = this.canvas.cloneNode(false) as HTMLCanvasElement;
                this.canvas.replaceWith(placeholder);
                this.canvas = placeholder;
            } else {
                this.canvas.remove();
            }

            if (!WebGLQuad.recycleMainContext(canvasToPool, gl) && !isSafariBrowser()) {
                gl.getExtension('WEBGL_lose_context')?.loseContext();
            }
        } else {
            this.pingPong = null;
            this.mainTextures.clear();
            ShaderCache.disposeContext(gl);
            if (!keepPlaceholder) {
                this.canvas.remove();
            }
        }

        this.gl = null;
    }

    private suspendContextForBudget(): void {
        if (this.isDestroyed || this.isBudgetSuspended) return;
        this.isBudgetSuspended = true;
        this.resetFrameTracking();

        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
        this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'destroy' });
            this.worker = null;
        }
        this.isOffscreen = false;
        this.syncDocVisibilityListener();

        this.releaseMainThreadContext(true);

        this.programEntry = null;
        this.feedbackProgramEntry = null;
        this.vao = null;
        this.vbo = null;
        this.dynamicRes = null;
        this.isContextLost = false;

        this.markContextReleased();
        this.applyBudgetFallbackStyle();
        this.wakeCallback?.();
    }

    private restoreContextFromBudget(): boolean {
        if (this.isDestroyed || !this.isBudgetSuspended) return false;
        if (!WebGLQuad.ensureContextBudget(this, false)) return false;

        const freshCanvas = this.canvas.cloneNode(false) as HTMLCanvasElement;
        freshCanvas.style.background = '';
        this.canvas.replaceWith(freshCanvas);
        this.canvas = freshCanvas;

        const rect = this.isBodyMount
            ? {
                  width: typeof window !== 'undefined' ? window.innerWidth || 1 : 1,
                  height: typeof window !== 'undefined' ? window.innerHeight || 1 : 1,
                  top: 0,
                  left: 0,
                  right: typeof window !== 'undefined' ? window.innerWidth || 1 : 1,
                  bottom: typeof window !== 'undefined' ? window.innerHeight || 1 : 1,
              }
            : this.container.getBoundingClientRect();
        this.width = Math.max(1, Math.floor(rect.width));
        this.height = Math.max(1, Math.floor(rect.height));

        const { minDpr, maxDpr } = this.resolveDprBounds();
        const enableDynamicRes = this.options.dynamicResolution ?? true;
        const preferOffscreen = this.options.offscreen ?? true;

        this.isBudgetSuspended = false;
        this.isContextLost = false;
        this.lastActiveAt = nowMs();

        if (preferOffscreen && supportsOffscreenCanvas()) {
            this.initOffscreenMode(this.options, minDpr, maxDpr, enableDynamicRes);
        } else {
            this.initMainThreadMode(this.options, minDpr, maxDpr, enableDynamicRes);
        }
        this.reuploadLoadedTextures();

        this.syncDocVisibilityListener();
        this.wakeCallback?.();
        return this.countedContext;
    }

    private computeEffectiveQuality(): number {
        const q = this.options.quality ?? 'medium';
        let base = q === 'high' ? 1.0 : q === 'low' ? 0.0 : 0.5;
        if (this.protectionTier >= 2) {
            base = 0.0;
        } else if (this.protectionTier === 1) {
            base = Math.min(base, 0.5);
        }
        return base;
    }

    private shouldPreserveBg(): boolean {
        if (typeof this.options.preserveBg === 'boolean') {
            return this.options.preserveBg;
        }
        return this.layerMode === 'overlay';
    }

    private applyCanvasLayerStyle(): void {
        const targetOpacity =
            this.layerMode === 'overlay'
                ? typeof this.options.overlayOpacity === 'number'
                    ? Math.max(0.05, Math.min(1, this.options.overlayOpacity))
                    : 0.78
                : 1;

        if (this.layerMode === 'overlay') {
            this.canvas.style.zIndex = '10';
        } else if (this.managedFallbacks.length > 0) {
            this.canvas.style.zIndex = '0';
        } else {
            this.canvas.style.zIndex = '-1';
        }

        if (this.progressive && !this.hasRevealedCanvas) {
            this.canvas.style.opacity = '0';
        } else {
            this.canvas.style.opacity = String(targetOpacity);
        }
    }

    private startPaletteTween(targetPalette: RgbTuple[], durationMs = 220): void {
        if (targetPalette.length === 0) return;
        if (this.themeTweenRaf) {
            cancelAnimationFrame(this.themeTweenRaf);
            this.themeTweenRaf = 0;
        }

        const startTriplet = this.toTriplet(
            this.activePaletteRgb.length > 0 ? this.activePaletteRgb : this.basePaletteRgb
        );
        const endTriplet = this.toTriplet(targetPalette);

        if (this.isReducedMotion || typeof requestAnimationFrame !== 'function') {
            this.activePaletteRgb = endTriplet;
            this.pushUniformBatch({
                uColor1: endTriplet[0],
                uColor2: endTriplet[1],
                uColor3: endTriplet[2],
            });
            return;
        }

        const startTime = performance.now();
        this.boostInteraction(420);

        const step = (now: number) => {
            if (this.isDestroyed) {
                this.themeTweenRaf = 0;
                return;
            }
            const rawT = Math.min(1, (now - startTime) / durationMs);
            const ease = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
            const lerpCol = (a: RgbTuple, b: RgbTuple): RgbTuple => [
                a[0] + (b[0] - a[0]) * ease,
                a[1] + (b[1] - a[1]) * ease,
                a[2] + (b[2] - a[2]) * ease,
            ];

            const c1 = lerpCol(startTriplet[0], endTriplet[0]);
            const c2 = lerpCol(startTriplet[1], endTriplet[1]);
            const c3 = lerpCol(startTriplet[2], endTriplet[2]);
            this.activePaletteRgb = [c1, c2, c3];

            this.pushUniformBatch({
                uColor1: c1,
                uColor2: c2,
                uColor3: c3,
            });

            if (rawT < 1) {
                this.themeTweenRaf = requestAnimationFrame(step);
            } else {
                this.themeTweenRaf = 0;
            }
        };

        this.themeTweenRaf = requestAnimationFrame(step);
    }

    private inspectSurfaceFromTarget(target: EventTarget | null, force = false): void {
        if (!this.adaptToSurface || this.isDestroyed) return;
        const el = target instanceof HTMLElement ? target : null;
        const now = performance.now();
        if (!force && el === this.lastSurfaceEl && now - this.lastSurfaceCheckAt < 180) {
            return;
        }
        this.lastSurfaceEl = el;
        this.lastSurfaceCheckAt = now;

        const rgba = getElementSurfaceRgba(el, this.container);
        if (!rgba) {
            if (this.isSurfaceAdapted) {
                this.isSurfaceAdapted = false;
                this.lastSurfaceKey = '';
                this.startPaletteTween(this.basePaletteRgb, 220);
            }
            return;
        }

        const key = `${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)}`;
        if (!force && key === this.lastSurfaceKey) return;
        this.lastSurfaceKey = key;

        const sourcePalette =
            this.rawBasePaletteRgb.length > 0 ? this.rawBasePaletteRgb : this.basePaletteRgb;
        if (sourcePalette.length === 0) return;

        const adapted = adaptPaletteForSurface(sourcePalette, [rgba[0], rgba[1], rgba[2]]);
        this.isSurfaceAdapted = true;
        this.startPaletteTween(adapted, 220);
    }

    private parseColorList(input: unknown): RgbTuple[] {
        if (!input) return [];
        const rawList = Array.isArray(input)
            ? input
            : String(input)
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
        if (rawList.length === 0) return [];

        const fallbackHex = toHexColor(rawList[0], '#6366f1');
        const out: RgbTuple[] = [];
        for (let i = 0; i < rawList.length; i++) {
            const hex = toHexColor(rawList[i], fallbackHex);
            const rgb = BufferPool.hexToVec3Into(hex, BufferPool.scratchVec3);
            out.push([rgb[0], rgb[1], rgb[2]]);
        }
        return out;
    }

    private parseScrollStops(input: unknown): RgbTuple[] {
        if (!Array.isArray(input) || input.length === 0) return [];
        const stops: RgbTuple[] = [];
        for (let i = 0; i < input.length; i++) {
            const item = input[i];
            const raw = Array.isArray(item) ? item[0] : item;
            if (typeof raw === 'string' && raw.trim()) {
                const hex = toHexColor(raw, '#6366f1');
                const rgb = BufferPool.hexToVec3Into(hex, BufferPool.scratchVec3);
                stops.push([rgb[0], rgb[1], rgb[2]]);
            }
        }
        return stops;
    }

    private detectDarkTheme(mode: ThemeMode): boolean {
        if (mode === 'dark') return true;
        if (mode === 'light') return false;
        return detectElementIsDark(this.container);
    }

    private resolveTargetPalette(isDark: boolean): RgbTuple[] {
        const explicitThemed = isDark
            ? this.parseColorList(this.options.darkColors)
            : this.parseColorList(this.options.lightColors);

        if (explicitThemed.length > 0) {
            return explicitThemed;
        }

        const base = this.parseColorList(this.options.colors);
        if (base.length > 0) {
            return adaptPaletteForTheme(base, isDark);
        }

        return this.basePaletteRgb;
    }

    private toTriplet(palette: RgbTuple[]): [RgbTuple, RgbTuple, RgbTuple] {
        const c1: RgbTuple = palette[0] ?? [0.39, 0.4, 0.95];
        const c2: RgbTuple = palette[1] ?? c1;
        const c3: RgbTuple = palette[2] ?? c2;
        return [
            [c1[0], c1[1], c1[2]],
            [c2[0], c2[1], c2[2]],
            [c3[0], c3[1], c3[2]],
        ];
    }

    private pushUniformBatch(batch: Record<string, number | number[]>): void {
        if (this.isDestroyed) return;
        for (const [k, v] of Object.entries(batch)) {
            this.customUniforms.set(k, typeof v === 'number' ? v : (v as RgbTuple));
        }

        if (this.isBudgetSuspended) {
            this.applyBudgetFallbackStyle();
            return;
        }

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'uniformsBatch', uniforms: batch });
        } else if (this.isReducedMotion && !this.isPaused && !this.isHiddenByViewport) {
            this.drawMainThreadFrame();
        }
    }

    private startThemeTransition(nextDark: boolean): void {
        if (this.themeTweenRaf) {
            cancelAnimationFrame(this.themeTweenRaf);
            this.themeTweenRaf = 0;
        }

        const targetTheme = nextDark ? 1.0 : 0.0;
        const targetPalette = this.resolveTargetPalette(nextDark);
        if (targetPalette.length > 0) {
            this.basePaletteRgb = targetPalette;
        }

        const startTheme = this.currentTheme;
        const startTriplet = this.toTriplet(
            this.activePaletteRgb.length > 0 ? this.activePaletteRgb : this.basePaletteRgb
        );
        const endTriplet = this.toTriplet(this.basePaletteRgb);

        if (this.isReducedMotion || typeof requestAnimationFrame !== 'function') {
            this.currentTheme = targetTheme;
            this.activePaletteRgb = endTriplet;
            this.pushUniformBatch({
                uTheme: targetTheme,
                uColor1: endTriplet[0],
                uColor2: endTriplet[1],
                uColor3: endTriplet[2],
            });
            return;
        }

        const startTime = performance.now();
        const durationMs = 280;
        this.boostInteraction(500);

        const step = (now: number) => {
            if (this.isDestroyed) {
                this.themeTweenRaf = 0;
                return;
            }
            const rawT = Math.min(1, (now - startTime) / durationMs);
            const ease = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

            this.currentTheme = startTheme + (targetTheme - startTheme) * ease;
            const lerpCol = (a: RgbTuple, b: RgbTuple): RgbTuple => [
                a[0] + (b[0] - a[0]) * ease,
                a[1] + (b[1] - a[1]) * ease,
                a[2] + (b[2] - a[2]) * ease,
            ];

            const c1 = lerpCol(startTriplet[0], endTriplet[0]);
            const c2 = lerpCol(startTriplet[1], endTriplet[1]);
            const c3 = lerpCol(startTriplet[2], endTriplet[2]);
            this.activePaletteRgb = [c1, c2, c3];

            this.pushUniformBatch({
                uTheme: this.currentTheme,
                uColor1: c1,
                uColor2: c2,
                uColor3: c3,
            });

            if (rawT < 1) {
                this.themeTweenRaf = requestAnimationFrame(step);
            } else {
                this.themeTweenRaf = 0;
                if (this.scrollStopsRgb.length >= 2) {
                    this.lastScrollColorT = -1;
                    this.updateScrollColorShift(this.computeScrollProgress());
                }
            }
        };

        this.themeTweenRaf = requestAnimationFrame(step);
    }

    private handleThemeChange = (): void => {
        if (this.isDestroyed) return;
        const nextDark = this.detectDarkTheme(this.themeMode);
        if (nextDark === this.resolvedDarkTheme) return;
        this.resolvedDarkTheme = nextDark;
        this.startThemeTransition(nextDark);
    };

    private bindThemeWatchers(): void {
        this.unbindThemeWatchers();
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        // Skip DOM MutationObserver completely when theme is explicitly pinned ('dark'/'light')
        if (this.themeMode !== 'auto') return;

        if (typeof window.matchMedia === 'function') {
            this.colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
            if (typeof this.colorSchemeQuery.addEventListener === 'function') {
                this.colorSchemeQuery.addEventListener('change', this.handleThemeChange);
            }
        }

        if (typeof MutationObserver !== 'undefined') {
            this.themeMutationObserver = new MutationObserver(this.handleThemeChange);
            const attrFilter = ['class', 'data-theme', 'data-mode', 'data-bs-theme'];
            this.themeMutationObserver.observe(document.documentElement, {
                attributes: true,
                attributeFilter: attrFilter,
            });
            if (document.body) {
                this.themeMutationObserver.observe(document.body, {
                    attributes: true,
                    attributeFilter: attrFilter,
                });
            }
        }
    }

    private unbindThemeWatchers(): void {
        if (this.themeTweenRaf) {
            cancelAnimationFrame(this.themeTweenRaf);
            this.themeTweenRaf = 0;
        }
        if (this.colorSchemeQuery && typeof this.colorSchemeQuery.removeEventListener === 'function') {
            this.colorSchemeQuery.removeEventListener('change', this.handleThemeChange);
        }
        this.colorSchemeQuery = null;
        this.themeMutationObserver?.disconnect();
        this.themeMutationObserver = null;
    }

    private updateScrollColorShift(progress: number): void {
        if (this.scrollStopsRgb.length < 2) return;
        const t = Math.min(1, Math.max(0, progress));
        if (Math.abs(t - this.lastScrollColorT) < 0.002) return;
        this.lastScrollColorT = t;

        const adaptedStops = adaptPaletteForTheme(this.scrollStopsRgb, this.resolvedDarkTheme);
        const segments = adaptedStops.length - 1;
        const scaled = t * segments;
        const idx = Math.min(segments - 1, Math.floor(scaled));
        const localT = scaled - idx;

        const a = adaptedStops[idx];
        const b = adaptedStops[idx + 1];
        const c = adaptedStops[Math.min(adaptedStops.length - 1, idx + 2)] ?? a;

        const lead: RgbTuple = [
            a[0] + (b[0] - a[0]) * localT,
            a[1] + (b[1] - a[1]) * localT,
            a[2] + (b[2] - a[2]) * localT,
        ];
        const second: RgbTuple = [
            b[0] + (c[0] - b[0]) * localT,
            b[1] + (c[1] - b[1]) * localT,
            b[2] + (c[2] - b[2]) * localT,
        ];
        const third: RgbTuple = this.basePaletteRgb[2] ?? c;

        this.activePaletteRgb = [lead, second, third];
        this.pushUniformBatch({
            uColor1: lead,
            uColor2: second,
            uColor3: third,
        });
    }

    private handleScrollColorEvent = (): void => {
        if (this.isDestroyed || this.scrollStopsRgb.length < 2) return;
        if (this.scrollColorRaf) return;
        this.scrollColorRaf = requestAnimationFrame(() => {
            this.scrollColorRaf = 0;
            if (this.isDestroyed || this.scrollStopsRgb.length < 2) return;
            const progress = this.computeScrollProgress();
            this.updateScrollColorShift(progress);
        });
    };

    private syncScrollColorListener(): void {
        if (typeof window === 'undefined') return;
        const need = this.scrollStopsRgb.length >= 2;
        if (need && !this.hasScrollColorListener) {
            window.addEventListener('scroll', this.handleScrollColorEvent, { passive: true });
            this.hasScrollColorListener = true;
            this.lastScrollColorT = -1;
            this.updateScrollColorShift(this.computeScrollProgress());
        } else if (!need && this.hasScrollColorListener) {
            window.removeEventListener('scroll', this.handleScrollColorEvent);
            this.hasScrollColorListener = false;
            if (this.scrollColorRaf) {
                cancelAnimationFrame(this.scrollColorRaf);
                this.scrollColorRaf = 0;
            }
        }
    }

    private invalidateRect = (): void => {
        this.rectDirty = true;
    };

    private getCachedRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
        if ((this.isBodyMount || this.isFixedFullscreen) && typeof window !== 'undefined') {
            const vw = window.innerWidth || 1;
            const vh = window.innerHeight || 1;
            return { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
        }
        if (this.rectDirty || !this.cachedRect) {
            const r = this.container.getBoundingClientRect();
            this.cachedRect = {
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
                width: r.width,
                height: r.height,
            };
            this.rectDirty = false;
        }
        return this.cachedRect;
    }

    private getLocalTouchCoords(touch: Touch): [number, number] | null {
        const rect = this.getCachedRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const x = (touch.clientX - rect.left) / rect.width;
        const y = 1.0 - (touch.clientY - rect.top) / rect.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) return null;
        return [x, y];
    }

    private handleTouchStart = (e: TouchEvent): void => {
        if (!this.interactive || this.isPaused || this.isHiddenByViewport || this.isReducedMotion) return;
        const touch = e.touches[0];
        if (!touch) return;
        if (this.isShadowedByChildInteractive(touch.target)) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }
        const coords = this.getLocalTouchCoords(touch);
        if (!coords) return;

        if (this.touchLeaveTimer) {
            window.clearTimeout(this.touchLeaveTimer);
            this.touchLeaveTimer = 0;
        }
        if (this.touchBurstTimer) {
            window.clearTimeout(this.touchBurstTimer);
            this.touchBurstTimer = 0;
        }

        const [x, y] = coords;
        this.inspectSurfaceFromTarget(touch.target, true);
        this.isPointerInside = true;
        this.targetMouseActive = 1;
        this.mouseDown = 1;
        this.boostInteraction(INTERACTION_BOOST_MS);

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseEnter', x, y });
            this.worker.postMessage({ type: 'mouseDown', down: true });
        } else {
            this.mouse[0] = x;
            this.mouse[1] = y;
            this.targetMouse[0] = x;
            this.targetMouse[1] = y;
            this.mouseVel[0] = 0;
            this.mouseVel[1] = 0;
        }

        // Release tap burst automatically so quick taps feel crisp without sticking
        this.touchBurstTimer = window.setTimeout(() => {
            this.touchBurstTimer = 0;
            if (this.isDestroyed) return;
            this.mouseDown = 0;
            if (this.isOffscreen && this.worker) {
                this.worker.postMessage({ type: 'mouseDown', down: false });
            }
        }, 160);
    };

    private handleTouchMove = (e: TouchEvent): void => {
        if (!this.interactive || this.isPaused || this.isHiddenByViewport || this.isReducedMotion) return;
        const touch = e.touches[0];
        if (!touch) return;
        if (this.isShadowedByChildInteractive(touch.target)) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }
        const coords = this.getLocalTouchCoords(touch);
        if (!coords) return;

        const [x, y] = coords;
        this.inspectSurfaceFromTarget(touch.target);
        this.boostInteraction(INTERACTION_BOOST_MS);
        this.targetMouseActive = 1;

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouse', x, y });
        } else {
            this.targetMouse[0] = x;
            this.targetMouse[1] = y;
        }
    };

    private handleTouchEnd = (): void => {
        if (this.isDestroyed) return;
        this.mouseDown = 0;
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseDown', down: false });
        }
        if (this.touchLeaveTimer) {
            window.clearTimeout(this.touchLeaveTimer);
        }
        // Let touch trail linger gently for 550ms before fading out
        this.touchLeaveTimer = window.setTimeout(() => {
            this.touchLeaveTimer = 0;
            if (!this.isDestroyed) {
                this.handlePointerLeave();
            }
        }, 550);
    };

    private syncTouchListener(): void {
        if (typeof window === 'undefined') return;
        if (this.interactive && !this.hasTouchListener) {
            this.container.addEventListener('touchstart', this.handleTouchStart, { passive: true });
            this.container.addEventListener('touchmove', this.handleTouchMove, { passive: true });
            this.container.addEventListener('touchend', this.handleTouchEnd, { passive: true });
            this.container.addEventListener('touchcancel', this.handleTouchEnd, { passive: true });
            this.hasTouchListener = true;
        } else if (!this.interactive && this.hasTouchListener) {
            this.container.removeEventListener('touchstart', this.handleTouchStart);
            this.container.removeEventListener('touchmove', this.handleTouchMove);
            this.container.removeEventListener('touchend', this.handleTouchEnd);
            this.container.removeEventListener('touchcancel', this.handleTouchEnd);
            this.hasTouchListener = false;
        }
    }

    private seedUniformsFromOptions(
        options: Partial<WebGLQuadOptions>,
        isInitial = false
    ): Record<string, number | number[]> {
        const changed: Record<string, number | number[]> = {};

        if (typeof options.speed === 'number') {
            this.targetSpeed = options.speed;
            if (isInitial) this.currentSpeed = options.speed;
            this.customUniforms.set('uSpeed', options.speed);
            changed.uSpeed = options.speed;
        } else if (!this.customUniforms.has('uSpeed')) {
            this.targetSpeed = 1.0;
            this.currentSpeed = 1.0;
            this.customUniforms.set('uSpeed', 1.0);
            changed.uSpeed = 1.0;
        }

        if (isInitial || options.quality !== undefined) {
            const qVal = this.computeEffectiveQuality();
            this.customUniforms.set('uQuality', qVal);
            changed.uQuality = qVal;
        }

        if (options.scrollColors !== undefined) {
            this.scrollStopsRgb = this.parseScrollStops(options.scrollColors);
            this.lastScrollColorT = -1;
        }

        const prevDark = this.resolvedDarkTheme;
        if (options.theme !== undefined) {
            this.themeMode = options.theme;
        }
        const nextDark = this.detectDarkTheme(this.themeMode);
        this.resolvedDarkTheme = nextDark;

        if (isInitial) {
            this.currentTheme = nextDark ? 1.0 : 0.0;
            this.customUniforms.set('uTheme', this.currentTheme);
            changed.uTheme = this.currentTheme;
        }

        const paletteTouched =
            isInitial ||
            options.colors !== undefined ||
            options.lightColors !== undefined ||
            options.darkColors !== undefined ||
            options.theme !== undefined ||
            options.scrollColors !== undefined;

        if (paletteTouched) {
            const rawBase = this.parseColorList(this.options.colors);
            if (rawBase.length > 0) {
                this.rawBasePaletteRgb = rawBase;
            }
            const resolved = this.resolveTargetPalette(nextDark);
            if (resolved.length > 0) {
                this.basePaletteRgb = resolved;
                if (this.rawBasePaletteRgb.length === 0) {
                    this.rawBasePaletteRgb = resolved;
                }
                if (!isInitial && nextDark !== prevDark) {
                    this.startThemeTransition(nextDark);
                } else {
                    const [c1, c2, c3] = this.toTriplet(resolved);
                    this.activePaletteRgb = [c1, c2, c3];
                    this.customUniforms.set('uColor1', c1);
                    this.customUniforms.set('uColor2', c2);
                    this.customUniforms.set('uColor3', c3);
                    changed.uColor1 = c1;
                    changed.uColor2 = c2;
                    changed.uColor3 = c3;
                    if (!isInitial) {
                        this.currentTheme = nextDark ? 1.0 : 0.0;
                        this.customUniforms.set('uTheme', this.currentTheme);
                        changed.uTheme = this.currentTheme;
                    }
                }
            }
        }

        if (options.uniforms) {
            for (const [k, v] of Object.entries(options.uniforms)) {
                this.customUniforms.set(k, v);
                changed[k] = typeof v === 'number' ? v : Array.from(v);
            }
        }

        if (this.shouldPreserveBg()) {
            this.customUniforms.set('uTransparentBg', 1.0);
            changed.uTransparentBg = 1.0;
        }

        return changed;
    }

    private fallbackToMainThread(
        options: WebGLQuadOptions,
        minDpr: number,
        maxDpr: number,
        dynamicRes: boolean
    ): void {
        if (this.isDestroyed) return;
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
        this.isOffscreen = false;
        this.resetFrameTracking();
        this.markContextReleased();

        const freshCanvas = this.canvas.cloneNode(false) as HTMLCanvasElement;
        this.canvas.replaceWith(freshCanvas);
        this.canvas = freshCanvas;

        this.initMainThreadMode(options, minDpr, maxDpr, dynamicRes);
    }

    private initOffscreenMode(
        options: WebGLQuadOptions,
        minDpr: number,
        maxDpr: number,
        dynamicRes: boolean
    ): void {
        try {
            const worker = createWebGLWorker();
            const offscreen = this.canvas.transferControlToOffscreen();

            this.worker = worker;
            this.isOffscreen = true;
            this.markContextActive();

            worker.onmessage = (e: MessageEvent) => {
                if (e.data?.type === 'error') {
                    this.fallbackToMainThread(options, minDpr, maxDpr, dynamicRes);
                } else if (e.data?.type === 'stats') {
                    this.reportedFps = typeof e.data.fps === 'number' ? e.data.fps : 0;
                    this.reportedFrameTimeMs =
                        typeof e.data.frameTimeMs === 'number' ? e.data.frameTimeMs : 0;
                    const targetFps = typeof e.data.targetFps === 'number' ? e.data.targetFps : 0;
                    if (this.reportedFrameTimeMs > 0 && targetFps > 0) {
                        performanceGuard.recordGpuFrame(this.reportedFrameTimeMs, targetFps, performance.now());
                    }
                } else if (e.data?.type === 'needTextures') {
                    this.reuploadLoadedTextures();
                } else if (e.data?.type === 'ready') {
                    this.markCanvasReady();
                }
            };

            worker.onerror = () => {
                this.fallbackToMainThread(options, minDpr, maxDpr, dynamicRes);
            };

            const serializedUniforms: Record<string, number | number[]> = {};
            this.customUniforms.forEach((v, k) => {
                serializedUniforms[k] = typeof v === 'number' ? v : Array.from(v);
            });

            worker.postMessage(
                {
                    type: 'init',
                    canvas: offscreen,
                    width: this.width,
                    height: this.height,
                    minDpr,
                    maxDpr,
                    dynamicRes,
                    reducedMotion: this.isReducedMotion,
                    vertexShader: options.vertexShader ?? WORKER_VERTEX_SHADER,
                    fragmentShader: options.fragmentShader,
                    feedbackShader: options.feedbackShader ?? null,
                    feedbackScale: this.feedbackScale,
                    feedbackMaxDim: this.feedbackMaxDim,
                    feedbackFloat: this.feedbackFloat,
                    initialScroll: this.scroll,
                    ambientFps: this.ambientFps,
                    activeFps: this.activeFps,
                    survivalPaused: this.isSurvivalSuspended,
                    readyTextureName: this.readyTextureName,
                    uniforms: serializedUniforms,
                },
                [offscreen]
            );
        } catch {
            this.isOffscreen = false;
            this.markContextReleased();
            this.initMainThreadMode(options, minDpr, maxDpr, dynamicRes);
        }
    }

    private computeFboDimsMain(canvasW: number, canvasH: number): [number, number] {
        let w = Math.max(1, Math.floor(canvasW * this.feedbackScale));
        let h = Math.max(1, Math.floor(canvasH * this.feedbackScale));
        const longest = Math.max(w, h);
        if (longest > this.feedbackMaxDim) {
            const ratio = this.feedbackMaxDim / longest;
            w = Math.max(1, Math.floor(w * ratio));
            h = Math.max(1, Math.floor(h * ratio));
        }
        return [w, h];
    }

    private destroyPingPongMain(): void {
        if (!this.pingPong || !this.gl) {
            this.pingPong = null;
            return;
        }
        for (let i = 0; i < 2; i++) {
            this.gl.deleteFramebuffer(this.pingPong[i].fbo);
            this.gl.deleteTexture(this.pingPong[i].tex);
        }
        this.pingPong = null;
    }

    private createPingPongMain(gl: WebGL2RenderingContext): void {
        this.destroyPingPongMain();
        if (!this.options.feedbackShader || this.isContextLost) return;

        const [fw, fh] = this.computeFboDimsMain(this.canvas.width, this.canvas.height);
        this.fboW = fw;
        this.fboH = fh;

        let internalFormat: number = gl.RGBA8;
        let texType: number = gl.UNSIGNED_BYTE;
        const canFloat =
            this.feedbackFloat &&
            (gl.getExtension('EXT_color_buffer_float') ||
                gl.getExtension('EXT_color_buffer_half_float'));

        if (canFloat) {
            internalFormat = gl.RGBA16F;
            texType = gl.HALF_FLOAT;
        }

        const buildPair = (intFmt: number, type: number): [PingPongTarget, PingPongTarget] | null => {
            const targets: PingPongTarget[] = [];
            for (let i = 0; i < 2; i++) {
                const tex = gl.createTexture();
                const fbo = gl.createFramebuffer();
                if (!tex || !fbo) {
                    if (tex) gl.deleteTexture(tex);
                    if (fbo) gl.deleteFramebuffer(fbo);
                    targets.forEach((t) => {
                        gl.deleteFramebuffer(t.fbo);
                        gl.deleteTexture(t.tex);
                    });
                    return null;
                }

                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, this.fboW, this.fboH, 0, gl.RGBA, type, null);

                gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

                if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                    gl.deleteFramebuffer(fbo);
                    gl.deleteTexture(tex);
                    targets.forEach((t) => {
                        gl.deleteFramebuffer(t.fbo);
                        gl.deleteTexture(t.tex);
                    });
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                    gl.bindTexture(gl.TEXTURE_2D, null);
                    return null;
                }

                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                targets.push({ fbo, tex });
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.bindTexture(gl.TEXTURE_2D, null);
            return [targets[0], targets[1]];
        };

        let pair = buildPair(internalFormat, texType);
        if (!pair && internalFormat !== gl.RGBA8) {
            internalFormat = gl.RGBA8;
            texType = gl.UNSIGNED_BYTE;
            pair = buildPair(internalFormat, texType);
        }

        this.fboFormat = internalFormat;
        this.fboType = texType;
        this.pingPong = pair;
        this.readIdx = 0;
        this.writeIdx = 1;
    }

    private resizePingPongMain(): void {
        if (!this.pingPong || !this.gl || this.isContextLost) return;
        const [nw, nh] = this.computeFboDimsMain(this.canvas.width, this.canvas.height);
        if (nw === this.fboW && nh === this.fboH) return;

        const gl = this.gl;
        const oldW = this.fboW;
        const oldH = this.fboH;
        const prevRead = this.pingPong[this.readIdx];

        const newTargets: PingPongTarget[] = [];
        for (let i = 0; i < 2; i++) {
            const tex = gl.createTexture()!;
            const fbo = gl.createFramebuffer()!;
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, this.fboFormat, nw, nh, 0, gl.RGBA, this.fboType, null);

            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            newTargets.push({ fbo, tex });
        }

        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, newTargets[0].fbo);
        gl.blitFramebuffer(0, 0, oldW, oldH, 0, 0, nw, nh, gl.COLOR_BUFFER_BIT, gl.LINEAR);

        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);

        for (let i = 0; i < 2; i++) {
            gl.deleteFramebuffer(this.pingPong[i].fbo);
            gl.deleteTexture(this.pingPong[i].tex);
        }

        this.pingPong = [newTargets[0], newTargets[1]];
        this.fboW = nw;
        this.fboH = nh;
        this.readIdx = 0;
        this.writeIdx = 1;
    }

    private initMainThreadPipeline(gl: WebGL2RenderingContext): void {
        const vertSrc = this.options.vertexShader ?? DEFAULT_VERTEX_SHADER;
        this.programEntry = ShaderCache.getOrCreateProgram(gl, this.options.fragmentShader, vertSrc);

        if (this.options.feedbackShader) {
            this.feedbackProgramEntry = ShaderCache.getOrCreateProgram(
                gl,
                this.options.feedbackShader,
                vertSrc
            );
        } else {
            this.feedbackProgramEntry = null;
        }

        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        this.vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        gl.bufferData(gl.ARRAY_BUFFER, FULLSCREEN_TRIANGLE, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        this.needsResize = false;
        this.applyCanvasSize();
        if (this.options.feedbackShader) {
            this.createPingPongMain(gl);
        }
    }

    private initMainThreadMode(
        _options: WebGLQuadOptions,
        minDpr: number,
        maxDpr: number,
        enableDynamicRes: boolean
    ): void {
        let gl: WebGL2RenderingContext | null = null;
        const recycled = WebGLQuad.acquireRecycledMainContext();
        if (recycled) {
            recycled.canvas.style.cssText = '';
            recycled.canvas.style.position = this.isBodyMount ? 'fixed' : 'absolute';
            recycled.canvas.style.inset = '0';
            recycled.canvas.style.width = '100%';
            recycled.canvas.style.height = '100%';
            recycled.canvas.style.pointerEvents = 'none';
            recycled.canvas.style.display = 'block';
            this.canvas.replaceWith(recycled.canvas);
            this.canvas = recycled.canvas;
            this.applyCanvasLayerStyle();
            gl = recycled.gl;
        } else {
            gl = this.canvas.getContext('webgl2', {
                alpha: true,
                antialias: false,
                depth: false,
                stencil: false,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: false,
            });
        }

        if (!gl) {
            console.warn('[FluxFX] WebGL2 is not supported on this device.');
            this.isBudgetSuspended = true;
            this.applyBudgetFallbackStyle();
            return;
        }

        this.gl = gl;
        this.markContextActive();

        this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
        this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

        this.dynamicRes = new DynamicResolution({
            minScale: enableDynamicRes ? minDpr : maxDpr,
            maxScale: maxDpr,
        });

        this.initMainThreadPipeline(gl);
        this.reuploadLoadedTextures();
        this.drawMainThreadFrame();
    }

    private handleContextLost = (e: Event): void => {
        e.preventDefault();
        this.isContextLost = true;
        if (this.managedFallbacks.length > 0) {
            this.hasRevealedCanvas = false;
            this.canvas.style.opacity = '0';
            this.container.removeAttribute('data-fx-ready');
            this.restoreFallbacks(false);
        }
        this.resetFrameTracking();
        if (this.gl) {
            ShaderCache.disposeContext(this.gl);
        }
        this.programEntry = null;
        this.feedbackProgramEntry = null;
        this.pingPong = null;
        this.mainTextures.clear();
        this.vao = null;
        this.vbo = null;
        this.wakeCallback?.();
    };

    private handleContextRestored = (): void => {
        if (this.isDestroyed || !this.gl) return;
        try {
            this.isContextLost = false;
            this.initMainThreadPipeline(this.gl);
            this.reuploadLoadedTextures();
            this.drawMainThreadFrame();
            this.wakeCallback?.();
        } catch (err) {
            console.error('[FluxFX] Failed to restore WebGL2 context:', err);
        }
    };

    private applyCanvasSize(): void {
        if (!this.gl || !this.dynamicRes || this.isContextLost) return;
        const dpr = this.dynamicRes.scale;
        const w = Math.max(1, Math.round(this.width * dpr));
        const h = Math.max(1, Math.round(this.height * dpr));
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
            this.gl.viewport(0, 0, w, h);
        }
        if (this.pingPong) {
            this.resizePingPongMain();
        }
    }

    private bindCommonUniformsMain(
        gl: WebGL2RenderingContext,
        entry: ReturnType<typeof ShaderCache.getOrCreateProgram>,
        resW: number,
        resH: number
    ): void {
        const tLoc = ShaderCache.getUniformLocation(gl, entry, 'uTime');
        if (tLoc) gl.uniform1f(tLoc, this.elapsedSec);

        const dLoc = ShaderCache.getUniformLocation(gl, entry, 'uDelta');
        if (dLoc) gl.uniform1f(dLoc, this.lastDeltaSec);

        const rLoc = ShaderCache.getUniformLocation(gl, entry, 'uResolution');
        if (rLoc) gl.uniform2f(rLoc, resW, resH);

        const crLoc = ShaderCache.getUniformLocation(gl, entry, 'uCanvasResolution');
        if (crLoc) gl.uniform2f(crLoc, this.canvas.width, this.canvas.height);

        const dprLoc = ShaderCache.getUniformLocation(gl, entry, 'uDpr');
        if (dprLoc && this.dynamicRes) gl.uniform1f(dprLoc, this.dynamicRes.scale);

        const mLoc = ShaderCache.getUniformLocation(gl, entry, 'uMouse');
        if (mLoc) gl.uniform2f(mLoc, this.mouse[0], this.mouse[1]);

        const mvLoc = ShaderCache.getUniformLocation(gl, entry, 'uMouseVel');
        if (mvLoc) gl.uniform2f(mvLoc, this.mouseVel[0], this.mouseVel[1]);

        const mdLoc = ShaderCache.getUniformLocation(gl, entry, 'uMouseDown');
        if (mdLoc) gl.uniform1f(mdLoc, this.mouseDown);

        const maLoc = ShaderCache.getUniformLocation(gl, entry, 'uMouseActive');
        if (maLoc) gl.uniform1f(maLoc, this.mouseActive);

        const sLoc = ShaderCache.getUniformLocation(gl, entry, 'uScroll');
        if (sLoc) gl.uniform1f(sLoc, this.scroll);

        const svLoc = ShaderCache.getUniformLocation(gl, entry, 'uScrollVel');
        if (svLoc) gl.uniform1f(svLoc, this.scrollVel);

        this.customUniforms.forEach((val, name) => {
            const loc = ShaderCache.getUniformLocation(gl, entry, name);
            if (!loc) return;
            if (name === 'uSpeed') {
                gl.uniform1f(loc, this.currentSpeed);
            } else if (typeof val === 'number') {
                gl.uniform1f(loc, val);
            } else if (val.length === 2) {
                gl.uniform2f(loc, val[0], val[1]);
            } else if (val.length === 3) {
                gl.uniform3f(loc, val[0], val[1], val[2]);
            } else if (val.length === 4) {
                gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
            }
        });
    }

    private drawMainThreadFrame(): void {
        if (!this.gl || !this.programEntry || this.isContextLost) return;

        const gl = this.gl;
        gl.bindVertexArray(this.vao);

        if (this.feedbackProgramEntry && this.pingPong) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingPong[this.writeIdx].fbo);
            gl.viewport(0, 0, this.fboW, this.fboH);
            gl.useProgram(this.feedbackProgramEntry.program);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.pingPong[this.readIdx].tex);
            const prevLoc = ShaderCache.getUniformLocation(gl, this.feedbackProgramEntry, 'uPrevFrame');
            if (prevLoc) gl.uniform1i(prevLoc, 0);

            this.bindMainTextures(gl, this.feedbackProgramEntry);
            this.bindCommonUniformsMain(gl, this.feedbackProgramEntry, this.fboW, this.fboH);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            const tmp = this.readIdx;
            this.readIdx = this.writeIdx;
            this.writeIdx = tmp;

            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        }

        gl.useProgram(this.programEntry.program);
        if (this.pingPong) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.pingPong[this.readIdx].tex);
            const fbLoc = ShaderCache.getUniformLocation(gl, this.programEntry, 'uFeedback');
            if (fbLoc) gl.uniform1i(fbLoc, 0);
            const pfLoc = ShaderCache.getUniformLocation(gl, this.programEntry, 'uPrevFrame');
            if (pfLoc) gl.uniform1i(pfLoc, 0);
        }

        this.bindMainTextures(gl, this.programEntry);
        this.bindCommonUniformsMain(
            gl,
            this.programEntry,
            this.canvas.width,
            this.canvas.height
        );
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        if (!this.hasRevealedCanvas && this.uBaseTexReady) {
            this.markCanvasReady();
        }
    }

    public render(_timeSec?: number, _deltaSec?: number): void {
        if (
            this.isOffscreen ||
            this.isPaused ||
            this.isHiddenByViewport ||
            this.isReducedMotion ||
            this.isContextLost ||
            this.isSurvivalSuspended ||
            this.isBudgetSuspended ||
            this.isDestroyed
        ) {
            return;
        }
        if (!this.gl || !this.programEntry) return;

        const now = performance.now();
        const rafDeltaMs = this.lastRenderNow ? Math.min(now - this.lastRenderNow, 100) : 16.67;
        this.lastRenderNow = now;

        if (this.prevFrameDrew) {
            if (this.dynamicRes && this.dynamicRes.recordFrame(rafDeltaMs, now)) {
                this.needsResize = true;
            }
            this.prevFrameDrew = false;
        }

        const isBoosted = now < this.boostUntil || this.mouseDown > 0.5;
        const targetFps = isBoosted ? this.activeFps : this.ambientFps;
        const minIntervalMs = 1000 / targetFps - 2.0;

        if (this.lastDrawNow > 0 && now - this.lastDrawNow < minIntervalMs) {
            return;
        }

        const rawDrawDeltaMs = this.lastDrawNow ? now - this.lastDrawNow : 1000 / targetFps;
        const drawDeltaMs = Math.min(rawDrawDeltaMs, 100);
        this.lastDrawNow = now;

        if (targetFps !== this.lastTargetFps) {
            this.lastTargetFps = targetFps;
            this.avgDrawDeltaMs = 0;
        } else if (rawDrawDeltaMs > 0 && rawDrawDeltaMs < 500) {
            this.avgDrawDeltaMs =
                this.avgDrawDeltaMs === 0
                    ? rawDrawDeltaMs
                    : this.avgDrawDeltaMs * 0.85 + rawDrawDeltaMs * 0.15;
        }

        if (this.avgDrawDeltaMs > 0) {
            this.reportedFps = Math.round(1000 / this.avgDrawDeltaMs);
            this.reportedFrameTimeMs = Math.round(this.avgDrawDeltaMs * 100) / 100;
        }
        if (rawDrawDeltaMs > 0 && rawDrawDeltaMs < 500) {
            performanceGuard.recordGpuFrame(rawDrawDeltaMs, targetFps, now);
        }

        const dt = Math.max(0.001, Math.min(drawDeltaMs * 0.001, 0.05));
        this.lastDeltaSec = dt;

        // Smoothly ramp speed and integrate phase time (zero jump when speed changes)
        this.currentSpeed += (this.targetSpeed - this.currentSpeed) * damp(7.5, dt);
        this.elapsedSec += dt * this.currentSpeed;

        if (this.needsResize) {
            this.needsResize = false;
            this.applyCanvasSize();
        }

        this.mouseActive += (this.targetMouseActive - this.mouseActive) * damp(7.0, dt);
        if (this.mouseActive < 0.001 && this.targetMouseActive === 0) {
            this.mouseActive = 0;
        }

        if (this.targetMouseActive > 0.5) {
            const prevMx = this.mouse[0];
            const prevMy = this.mouse[1];
            const mAlpha = damp(13.0, dt);
            this.mouse[0] += (this.targetMouse[0] - this.mouse[0]) * mAlpha;
            this.mouse[1] += (this.targetMouse[1] - this.mouse[1]) * mAlpha;
            this.mouseVel[0] = Math.max(-8, Math.min(8, (this.mouse[0] - prevMx) / dt));
            this.mouseVel[1] = Math.max(-8, Math.min(8, (this.mouse[1] - prevMy) / dt));
        } else {
            this.mouseVel[0] = 0;
            this.mouseVel[1] = 0;
        }

        if (this.trackScroll) {
            const prevS = this.scroll;
            this.scroll += (this.targetScroll - this.scroll) * damp(9.5, dt);
            this.scrollVel = Math.max(-6, Math.min(6, (this.scroll - prevS) / dt));
        }

        this.drawMainThreadFrame();
        this.prevFrameDrew = true;
    }

    public renderOnce(_timeSec?: number, _deltaSec?: number): void {
        if (this.isDestroyed || this.isContextLost || this.isBudgetSuspended) return;
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'renderOnce' });
            return;
        }
        if (!this.gl || !this.programEntry) return;
        if (this.needsResize) {
            this.needsResize = false;
            this.applyCanvasSize();
        }
        this.drawMainThreadFrame();
        this.prevFrameDrew = true;
    }

    private applyProtectionState(): void {
        if (this.isDestroyed) return;
        if (this.isBudgetSuspended) return;
        const cfg = this.resolveTierConfig();
        const { minDpr, maxDpr } = this.resolveDprBounds();
        const enableDynamicRes = this.options.dynamicResolution ?? true;
        const effectiveMin = enableDynamicRes ? minDpr : maxDpr;

        const prevSuspended = this.isSurvivalSuspended;
        const prevFboMax = this.feedbackMaxDim;

        this.ambientFps = cfg.ambientFps;
        this.activeFps = cfg.activeFps;
        this.feedbackMaxDim = this.options.persistentFeedback ? this.baseFeedbackMaxDim : cfg.feedbackMaxDim;
        this.isSurvivalSuspended = cfg.suspended;

        if (this.isSurvivalSuspended && !prevSuspended) {
            this.resetFrameTracking();
        }

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({
                type: 'protection',
                minDpr: effectiveMin,
                maxDpr,
                feedbackMaxDim: this.feedbackMaxDim,
                ambientFps: this.ambientFps,
                activeFps: this.activeFps,
                suspended: this.isSurvivalSuspended,
            });
        } else {
            const dprChanged = this.dynamicRes?.setBounds(effectiveMin, maxDpr) ?? false;
            if (dprChanged || prevFboMax !== this.feedbackMaxDim) {
                if (this.isReducedMotion && !this.isPaused && !this.isHiddenByViewport) {
                    this.needsResize = false;
                    this.applyCanvasSize();
                    this.drawMainThreadFrame();
                } else {
                    this.needsResize = true;
                }
            }
        }

        if (prevSuspended !== this.isSurvivalSuspended) {
            this.wakeCallback?.();
        }
    }

    private handleProtectionTierChange = (tier: ProtectionTier): void => {
        if (this.isDestroyed || this.protectionTier === tier) return;
        this.protectionTier = tier;
        this.applyProtectionState();
    
        if (!this.isDestroyed) {
            this.pushUniformBatch({ uQuality: this.computeEffectiveQuality() });
        }
    };

    private syncDprBounds(): void {
        this.applyProtectionState();
    }

    private handleDprChange = (): void => {
        if (this.isDestroyed) return;
        this.syncDprBounds();
        // Re-bind listener for the new DPR value (standard Retina <-> external monitor switch)
        this.watchDevicePixelRatio();
    };

    private watchDevicePixelRatio(): void {
        if (this.dprMediaQuery) {
            this.dprMediaQuery.removeEventListener('change', this.handleDprChange);
            this.dprMediaQuery = null;
        }
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const dpr = window.devicePixelRatio || 1;
        this.dprMediaQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
        this.dprMediaQuery.addEventListener('change', this.handleDprChange);
    }

    public updateOptions(next: Partial<WebGLQuadOptions>): void {
        if (this.isDestroyed) return;
        const prevQuality = this.options.quality;
        this.options = { ...this.options, ...next };

        if (next.layer !== undefined) {
            this.layerMode = next.layer;
        }
        if (next.layer !== undefined || next.overlayOpacity !== undefined) {
            this.applyCanvasLayerStyle();
        }
        if (typeof next.adaptToSurface === 'boolean') {
            this.adaptToSurface = next.adaptToSurface;
            if (!this.adaptToSurface && this.isSurfaceAdapted) {
                this.isSurfaceAdapted = false;
                this.lastSurfaceEl = null;
                this.lastSurfaceKey = '';
                this.startPaletteTween(this.basePaletteRgb, 200);
            }
        }

        const changedUniforms = this.seedUniformsFromOptions(next, false);
        if (next.preserveBg !== undefined || next.layer !== undefined) {
            const preserve = this.shouldPreserveBg();
            const explicitTrans =
                next.uniforms && typeof next.uniforms.uTransparentBg === 'number'
                    ? next.uniforms.uTransparentBg
                    : 0.0;
            const val = preserve ? 1.0 : explicitTrans;
            this.customUniforms.set('uTransparentBg', val);
            changedUniforms.uTransparentBg = val;
        }
        this.boostInteraction(1200);

        if (next.quality !== undefined && next.quality !== prevQuality) {
            const cap = QUALITY_DPR_CAPS[next.quality] ?? QUALITY_DPR_CAPS.medium;
            this.baseFeedbackMaxDim = this.options.feedbackMaxDim ?? cap.fboMaxDim;
        }
        if (next.feedbackMaxDim !== undefined) {
            this.baseFeedbackMaxDim = next.feedbackMaxDim;
        }

        if (
            (next.quality !== undefined && next.quality !== prevQuality) ||
            next.feedbackMaxDim !== undefined ||
            next.minDpr !== undefined ||
            next.maxDpr !== undefined ||
            next.dynamicResolution !== undefined
        ) {
            this.syncDprBounds();
        }

        if (typeof next.interactive === 'boolean' && next.interactive !== this.interactive) {
            this.interactive = next.interactive;
            this.syncPointerListener();
            this.syncTouchListener();
        }

        if (typeof next.trackScroll === 'boolean' && next.trackScroll !== this.trackScroll) {
            this.trackScroll = next.trackScroll;
            this.syncScrollListener();
        }

        if (next.scrollColors !== undefined) {
            this.syncScrollColorListener();
        }

        if (typeof next.respectReducedMotion === 'boolean') {
            this.respectReducedMotion = next.respectReducedMotion;
            const matches = this.reducedMotionQuery?.matches ?? false;
            this.applyReducedMotionState(this.respectReducedMotion && matches);
        }

        if (this.isBudgetSuspended) {
            this.applyBudgetFallbackStyle();
            return;
        }

        if (this.isOffscreen && this.worker) {
            if (Object.keys(changedUniforms).length > 0) {
                this.worker.postMessage({ type: 'uniformsBatch', uniforms: changedUniforms });
            }
        } else if (this.isReducedMotion) {
            if (this.needsResize) {
                this.needsResize = false;
                this.applyCanvasSize();
            }
            this.drawMainThreadFrame();
        }

        if (next.textures !== undefined) {
            this.syncTexturesFromOptions(next.textures);
        }
    }

    private applyReducedMotionState(reduced: boolean): void {
        if (this.isReducedMotion === reduced) return;
        this.isReducedMotion = reduced;
        this.resetFrameTracking();

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'reducedMotion', value: reduced });
        } else if (reduced) {
            if (this.needsResize) {
                this.needsResize = false;
                this.applyCanvasSize();
            }
            this.drawMainThreadFrame();
        }
        this.wakeCallback?.();
    }

    private handleReducedMotionChange = (e: MediaQueryListEvent): void => {
        this.applyReducedMotionState(this.respectReducedMotion && e.matches);
    };

    private getLocalPointerCoords(e: PointerEvent): [number, number] | null {
        const rect = this.getCachedRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
        ) {
            return null;
        }

        const x = (e.clientX - rect.left) / rect.width;
        const y = 1 - (e.clientY - rect.top) / rect.height;
        return [x, y];
    }

    private syncInteractiveAttr(): void {
        if (this.interactive && !this.isDestroyed) {
            this.container.setAttribute('data-fluxfx-interactive', 'true');
            return;
        }
        let stillInteractive = false;
        WebGLQuad.instances.forEach((quad) => {
            if (
                quad !== this &&
                !quad.isDestroyed &&
                quad.interactive &&
                quad.container === this.container
            ) {
                stillInteractive = true;
            }
        });
        if (!stillInteractive) {
            this.container.removeAttribute('data-fluxfx-interactive');
        }
    }

    private isShadowedByChildInteractive(target: EventTarget | null): boolean {
        if (!(target instanceof Element)) return false;
        const nearest = target.closest('[data-fluxfx-interactive="true"]');
        return Boolean(
            nearest &&
            nearest !== this.container &&
            this.container.contains(nearest)
        );
    }

    private handlePointerEnter = (e: PointerEvent): void => {
        if (this.isPaused || this.isHiddenByViewport || this.isReducedMotion) return;
        this.rectDirty = true;
        if (this.isShadowedByChildInteractive(e.target)) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }
        const coords = this.getLocalPointerCoords(e);
        if (!coords) return;

        const [x, y] = coords;
        this.isPointerInside = true;
        this.targetMouseActive = 1;
        this.boostInteraction(INTERACTION_BOOST_MS);
        if (this.protectionTier >= 3) this.applyProtectionState();
        this.lastActiveAt = nowMs();
        if (this.isBudgetSuspended && !this.isPaused) {
            this.restoreContextFromBudget();
        }

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseEnter', x, y });
        } else {
            this.mouse[0] = x;
            this.mouse[1] = y;
            this.targetMouse[0] = x;
            this.targetMouse[1] = y;
            this.mouseVel[0] = 0;
            this.mouseVel[1] = 0;
        }
    };

    private handlePointerMove = (e: PointerEvent): void => {
        if (this.isPaused || this.isHiddenByViewport || this.isReducedMotion) return;
        if (this.isShadowedByChildInteractive(e.target)) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }
        const coords = this.getLocalPointerCoords(e);
        if (!coords) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }

        const [x, y] = coords;
        if (!this.isPointerInside) {
            this.handlePointerEnter(e);
            this.inspectSurfaceFromTarget(e.target, true);
            return;
        }

        this.inspectSurfaceFromTarget(e.target);
        this.boostInteraction(INTERACTION_BOOST_MS);

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouse', x, y });
        } else {
            this.targetMouse[0] = x;
            this.targetMouse[1] = y;
        }
    };

    private handlePointerLeave = (): void => {
        if (!this.isPointerInside && this.targetMouseActive === 0) return;
        this.isPointerInside = false;
        this.targetMouseActive = 0;
        this.lastSurfaceEl = null;
        this.lastSurfaceKey = '';
        if (this.isSurfaceAdapted) {
            this.isSurfaceAdapted = false;
            this.startPaletteTween(this.basePaletteRgb, 240);
        }
        this.mouseDown = 0;
        this.mouseVel[0] = 0;
        this.mouseVel[1] = 0;

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseLeave' });
        }
        if (this.protectionTier >= 3) this.applyProtectionState();
    };

    private handlePointerDown = (e: PointerEvent): void => {
        if (this.isPaused || this.isHiddenByViewport || this.isReducedMotion) return;
        if (this.isShadowedByChildInteractive(e.target)) {
            if (this.isPointerInside) this.handlePointerLeave();
            return;
        }
        if (!this.isPointerInside) {
            this.handlePointerEnter(e);
        }
        this.mouseDown = 1;
        this.boostInteraction(INTERACTION_BOOST_MS);
        if (this.protectionTier >= 3) this.applyProtectionState();
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseDown', down: true });
        }
    };

    private handlePointerUp = (): void => {
        if (this.mouseDown === 0) return;
        this.mouseDown = 0;
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'mouseDown', down: false });
        }
        if (this.protectionTier >= 3) this.applyProtectionState();
    };

    private handleScroll = (): void => {
        if (!this.trackScroll || this.isDestroyed) return;
        const progress = this.computeScrollProgress();
        this.boostInteraction(1200);
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'scroll', progress });
        } else {
            this.targetScroll = progress;
            if (this.isReducedMotion && !this.isPaused && !this.isHiddenByViewport) {
                this.scroll = progress;
                this.scrollVel = 0;
                this.drawMainThreadFrame();
            }
        }
    };

    private syncPointerListener(): void {
        this.syncInteractiveAttr();
        if (this.interactive && !this.hasPointerListener) {
            this.container.addEventListener('pointerenter', this.handlePointerEnter, { passive: true });
            this.container.addEventListener('pointermove', this.handlePointerMove, { passive: true });
            this.container.addEventListener('pointerleave', this.handlePointerLeave, { passive: true });
            this.container.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
            window.addEventListener('pointerup', this.handlePointerUp, { passive: true });
            window.addEventListener('pointercancel', this.handlePointerUp, { passive: true });
            if (!this.hasRectListeners && !this.isBodyMount && !this.isFixedFullscreen) {
                window.addEventListener('scroll', this.invalidateRect, { passive: true });
                window.addEventListener('resize', this.invalidateRect, { passive: true });
                this.hasRectListeners = true;
            }
            this.hasPointerListener = true;
        } else if (!this.interactive && this.hasPointerListener) {
            this.container.removeEventListener('pointerenter', this.handlePointerEnter);
            this.container.removeEventListener('pointermove', this.handlePointerMove);
            this.container.removeEventListener('pointerleave', this.handlePointerLeave);
            this.container.removeEventListener('pointerdown', this.handlePointerDown);
            window.removeEventListener('pointerup', this.handlePointerUp);
            window.removeEventListener('pointercancel', this.handlePointerUp);
            if (this.hasRectListeners) {
                window.removeEventListener('scroll', this.invalidateRect);
                window.removeEventListener('resize', this.invalidateRect);
                this.hasRectListeners = false;
            }
            this.handlePointerLeave();
            this.hasPointerListener = false;
        }
    }

    private syncScrollListener(): void {
        if (this.trackScroll && !this.hasScrollListener) {
            window.addEventListener('scroll', this.handleScroll, { passive: true });
            this.hasScrollListener = true;
            this.handleScroll();
        } else if (!this.trackScroll && this.hasScrollListener) {
            window.removeEventListener('scroll', this.handleScroll);
            this.hasScrollListener = false;
        }
    }

    private handleDocVisibility = (): void => {
        if (!this.isOffscreen || !this.worker) return;
        if (document.hidden) {
            this.resetFrameTracking();
            this.worker.postMessage({ type: 'pause' });
        } else if (!this.isPaused && !this.isHiddenByViewport) {
            this.worker.postMessage({ type: 'resume' });
        }
    };

    private bindObservers(pauseWhenHidden: boolean): void {
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.rectDirty = true;
                const r = this.getCachedRect();
                const nextW = Math.max(1, Math.floor(r.width));
                const nextH = Math.max(1, Math.floor(r.height));
                if (nextW === this.width && nextH === this.height) return;

                this.width = nextW;
                this.height = nextH;
                this.boostInteraction(600);

                if (this.trackScroll) {
                    this.handleScroll();
                }

                if (this.isOffscreen && this.worker) {
                    this.worker.postMessage({
                        type: 'resize',
                        width: this.width,
                        height: this.height,
                    });
                } else if (this.isReducedMotion && !this.isPaused && !this.isHiddenByViewport) {
                    this.needsResize = false;
                    this.applyCanvasSize();
                    this.drawMainThreadFrame();
                } else {
                    this.needsResize = true;
                }
            });
            this.resizeObserver.observe(this.container);
        }

        if (pauseWhenHidden && typeof IntersectionObserver !== 'undefined') {
            this.visibilityObserver = new IntersectionObserver(
                (entries) => {
                    const visible = entries[0]?.isIntersecting ?? true;
                    this.isHiddenByViewport = !visible;
                    if (visible) {
                        this.lastActiveAt = nowMs();
                        if (this.pendingGpuInit && !this.countedContext && !this.isPaused) {
                            this.scheduleGpuInit();
                            return;
                        }
                        if (this.isBudgetSuspended && !this.isPaused) {
                            this.restoreContextFromBudget();
                            return;
                        }
                    } else {
                        if (this.cancelGpuInit) {
                            this.cancelGpuInit();
                            this.cancelGpuInit = null;
                        }
                        this.handlePointerLeave();
                        this.resetFrameTracking();
                    }
                    if (this.isOffscreen && this.worker) {
                        this.worker.postMessage({ type: visible && !this.isPaused ? 'resume' : 'pause' });
                    }
                    this.wakeCallback?.();
                },
                { rootMargin: '80px' }
            );
            this.visibilityObserver.observe(this.container);
        }

        if (this.reducedMotionQuery) {
            this.reducedMotionQuery.addEventListener('change', this.handleReducedMotionChange);
        }

        if (this.isOffscreen && typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this.handleDocVisibility);
        }

        this.watchDevicePixelRatio();
        this.bindThemeWatchers();
        this.syncPointerListener();
        this.syncTouchListener();
        this.syncScrollListener();
        this.syncScrollColorListener();
    }

    public setUniform(name: string, value: UniformValue): void {
        if (this.isDestroyed) return;
        this.customUniforms.set(name, value);
        if (name === 'uSpeed' && typeof value === 'number') {
            this.targetSpeed = value;
        }
        this.boostInteraction(1200);
        if (this.isBudgetSuspended) {
            this.applyBudgetFallbackStyle();
            return;
        }
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({
                type: 'uniform',
                name,
                value: typeof value === 'number' ? value : Array.from(value),
            });
        } else if (this.isReducedMotion) {
            this.drawMainThreadFrame();
        }
    }

    public setColor(uniformName: string, color: string): void {
        const hex = toHexColor(color, '#ffffff');
        const rgb = BufferPool.hexToVec3Into(hex, BufferPool.scratchVec3);
        this.setUniform(uniformName, [rgb[0], rgb[1], rgb[2]]);
    }

    public get isIdle(): boolean {
        return (
            this.isDestroyed ||
            this.pendingGpuInit ||
            this.isOffscreen ||
            this.isPaused ||
            this.isHiddenByViewport ||
            this.isReducedMotion ||
            this.isContextLost ||
            this.isSurvivalSuspended ||
            this.isBudgetSuspended
        );
    }

    public onWake(cb: (() => void) | null): void {
        this.wakeCallback = cb;
    }

    public pause(): void {
        if (this.isPaused || this.isDestroyed) return;
        this.isPaused = true;
        this.resetFrameTracking();
        this.handlePointerLeave();
        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'pause' });
        }
    }

    public resume(): void {
        if (!this.isPaused || this.isDestroyed) return;
        this.isPaused = false;
        this.lastRenderNow = 0;
        this.lastDrawNow = 0;
        this.lastActiveAt = nowMs();
        if (this.pendingGpuInit && !this.countedContext && !this.isHiddenByViewport) {
            this.scheduleGpuInit();
            return;
        }
        if (this.isBudgetSuspended && !this.isHiddenByViewport) {
            this.restoreContextFromBudget();
            return;
        }
        if (this.isOffscreen && this.worker && !this.isHiddenByViewport) {
            this.worker.postMessage({ type: 'resume' });
        } else if (this.isReducedMotion && !this.isHiddenByViewport) {
            if (this.needsResize) {
                this.needsResize = false;
                this.applyCanvasSize();
            }
            this.drawMainThreadFrame();
        }
    }

    public destroy(): void {
        if (this.isDestroyed) return;
        this.isDestroyed = true;
        this.pendingGpuInit = false;
        if (this.cancelGpuInit) {
            this.cancelGpuInit();
            this.cancelGpuInit = null;
        }
        this.restoreFallbacks(true);
        this.managedFallbacks = [];
        this.container.removeAttribute('data-fx-ready');
        this.wakeCallback = null;
        this.unsubscribeGuard?.();
        this.unsubscribeGuard = null;
        this.unbindThemeWatchers();
        if (this.touchBurstTimer) {
            window.clearTimeout(this.touchBurstTimer);
            this.touchBurstTimer = 0;
        }
        if (this.touchLeaveTimer) {
            window.clearTimeout(this.touchLeaveTimer);
            this.touchLeaveTimer = 0;
        }
        if (this.hasTouchListener) {
            this.container.removeEventListener('touchstart', this.handleTouchStart);
            this.container.removeEventListener('touchmove', this.handleTouchMove);
            this.container.removeEventListener('touchend', this.handleTouchEnd);
            this.container.removeEventListener('touchcancel', this.handleTouchEnd);
            this.hasTouchListener = false;
        }
        if (this.hasScrollColorListener) {
            window.removeEventListener('scroll', this.handleScrollColorEvent);
            this.hasScrollColorListener = false;
        }
        if (this.scrollColorRaf) {
            cancelAnimationFrame(this.scrollColorRaf);
            this.scrollColorRaf = 0;
        }
        if (this.isBodyMount) {
            this.container.style.minHeight = this.origBodyMinHeight;
        }
        WebGLQuad.instances.delete(this);
        this.syncInteractiveAttr();
        this.resetFrameTracking();

        this.resizeObserver?.disconnect();
        this.resizeObserver = null;

        this.visibilityObserver?.disconnect();
        this.visibilityObserver = null;

        if (this.reducedMotionQuery) {
            this.reducedMotionQuery.removeEventListener('change', this.handleReducedMotionChange);
            this.reducedMotionQuery = null;
        }

        if (this.dprMediaQuery) {
            this.dprMediaQuery.removeEventListener('change', this.handleDprChange);
            this.dprMediaQuery = null;
        }

        if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this.handleDocVisibility);
        }

        if (this.hasPointerListener) {
            this.container.removeEventListener('pointerenter', this.handlePointerEnter);
            this.container.removeEventListener('pointermove', this.handlePointerMove);
            this.container.removeEventListener('pointerleave', this.handlePointerLeave);
            this.container.removeEventListener('pointerdown', this.handlePointerDown);
            window.removeEventListener('pointerup', this.handlePointerUp);
            window.removeEventListener('pointercancel', this.handlePointerUp);
            this.hasPointerListener = false;
        }

        if (this.hasRectListeners) {
            window.removeEventListener('scroll', this.invalidateRect);
            window.removeEventListener('resize', this.invalidateRect);
            this.hasRectListeners = false;
        }

        if (this.hasScrollListener) {
            window.removeEventListener('scroll', this.handleScroll);
            this.hasScrollListener = false;
        }

        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
        this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'destroy' });
            this.worker = null;
        }

        this.releaseMainThreadContext(false);

        this.markContextReleased();

        BufferPool.releaseVec2(this.mouse);
        BufferPool.releaseVec2(this.targetMouse);
        BufferPool.releaseVec2(this.mouseVel);
        this.customUniforms.clear();
        this.textureUrls.clear();
        this.textureUnits.clear();
        this.loadedImages.clear();
        this.textureLoadTokens.clear();
        WebGLQuad.reclaimBudgetForWaiting();
    }

    private resolveTextureUrl(raw: string): string {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        if (/^(data:|blob:)/i.test(trimmed)) return trimmed;
        if (typeof window === 'undefined') return trimmed;
        try {
            return new URL(trimmed, window.location.href).href;
        } catch {
            return trimmed;
        }
    }

    private destroyMainTextures(): void {
        if (!this.gl || this.mainTextures.size === 0) {
            this.mainTextures.clear();
            return;
        }
        const gl = this.gl;
        this.mainTextures.forEach((entry) => {
            gl.deleteTexture(entry.tex);
        });
        this.mainTextures.clear();
    }

    private bindMainTextures(
        gl: WebGL2RenderingContext,
        entry: ReturnType<typeof ShaderCache.getOrCreateProgram>
    ): void {
        if (this.mainTextures.size === 0) return;
        this.mainTextures.forEach((texEntry, name) => {
            const loc = ShaderCache.getUniformLocation(gl, entry, name);
            if (!loc) return;
            gl.activeTexture(gl.TEXTURE0 + texEntry.unit);
            gl.bindTexture(gl.TEXTURE_2D, texEntry.tex);
            gl.uniform1i(loc, texEntry.unit);
        });
    }

    private uploadImageTexture(
        name: string,
        img: HTMLImageElement,
        width: number,
        height: number
    ): void {
        if (this.isDestroyed) return;
        let unit = this.textureUnits.get(name);
        if (unit === undefined) {
            unit = this.nextTextureUnit++;
            this.textureUnits.set(name, unit);
        }

        const sizeUniform = `${name}Size`;
        const readyUniform = `${name}Ready`;
        this.customUniforms.set(sizeUniform, [width, height]);

        if (this.isOffscreen && this.worker && typeof createImageBitmap === 'function') {
            const expectedToken = this.textureLoadTokens.get(name);
            const targetWorker = this.worker;
            // premultiplyAlpha: 'none' keeps Worker textures 100% identical to main-thread straight-alpha textures (zero dark halo fringing!)
            createImageBitmap(img, { premultiplyAlpha: 'none' })
                .then((bitmap) => {
                    if (
                        this.isDestroyed ||
                        !this.isOffscreen ||
                        this.worker !== targetWorker ||
                        this.textureLoadTokens.get(name) !== expectedToken
                    ) {
                        bitmap.close();
                        return;
                    }
                    this.customUniforms.set(readyUniform, 1.0);
                    this.worker.postMessage(
                        {
                            type: 'texture',
                            name,
                            unit,
                            bitmap,
                            width,
                            height,
                        },
                        [bitmap]
                    );
                    this.boostInteraction(600);
                    this.wakeCallback?.();
                })
                .catch(() => {
                    // Fallback: ignore if bitmap transfer failed during teardown
                });
            return;
        }

        if (this.gl && !this.isContextLost) {
            const gl = this.gl;
            let texEntry = this.mainTextures.get(name);
            let tex = texEntry?.tex ?? null;
            if (!tex) {
                tex = gl.createTexture();
            }
            if (tex) {
                this.customUniforms.set(readyUniform, 1.0);
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                // WebGL2 supports NPOT mipmaps natively: trilinear + anisotropic filtering prevents jagged/blurry downscaled photos!
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                const aniso =
                    gl.getExtension('EXT_texture_filter_anisotropic') ||
                    gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
                    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
                if (aniso) {
                    const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
                    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
                }
                gl.bindTexture(gl.TEXTURE_2D, null);
                this.mainTextures.set(name, { unit, tex });
                this.pushUniformBatch({
                    [sizeUniform]: [width, height],
                    [readyUniform]: 1.0,
                });
                this.boostInteraction(600);
                this.wakeCallback?.();
                if (!this.isPaused && !this.isHiddenByViewport) {
                    this.drawMainThreadFrame();
                }
            }
        }
    }

    private reuploadLoadedTextures(): void {
        this.loadedImages.forEach((entry, name) => {
            this.uploadImageTexture(name, entry.img, entry.width, entry.height);
        });
    }

    private clearTextureSlot(name: string): void {
        this.textureUrls.delete(name);
        this.loadedImages.delete(name);
        this.textureLoadTokens.set(name, (this.textureLoadTokens.get(name) ?? 0) + 1);
        this.customUniforms.set(`${name}Ready`, 0.0);

        if (this.isOffscreen && this.worker) {
            this.worker.postMessage({ type: 'clearTexture', name });
        } else if (this.gl && !this.isContextLost) {
            const existing = this.mainTextures.get(name);
            if (existing) {
                this.gl.deleteTexture(existing.tex);
                this.mainTextures.delete(name);
            }
            this.pushUniformBatch({ [`${name}Ready`]: 0.0 });
        }
    }

    private findReusableDomImage(resolvedUrl: string): HTMLImageElement | null {
        if (typeof window === 'undefined') return null;
        let isSameOriginOrLocal = /^(data:|blob:)/i.test(resolvedUrl);
        if (!isSameOriginOrLocal) {
            try {
                isSameOriginOrLocal =
                    new URL(resolvedUrl, window.location.href).origin === window.location.origin;
            } catch {
                isSameOriginOrLocal = false;
            }
        }
        const imgs = this.container.querySelectorAll<HTMLImageElement>('img');
        for (let i = 0; i < imgs.length; i++) {
            const candidate = imgs[i];
            const rawAttr = candidate.getAttribute('src') || '';
            const candidateResolved = candidate.currentSrc || (rawAttr ? this.resolveTextureUrl(rawAttr) : '');
            if (candidateResolved !== resolvedUrl) continue;
            // Only reuse cross-origin DOM <img> directly if CORS anonymous was declared (prevents WebGL taint)
            if (isSameOriginOrLocal || candidate.crossOrigin === 'anonymous') {
                return candidate;
            }
        }
        return null;
    }

    private syncTexturesFromOptions(textures?: Record<string, string>): void {
        if (!textures || typeof window === 'undefined' || typeof Image === 'undefined') return;

        // Refresh readyTextureName if textures were dynamically updated
        if (!this.readyTextureName) {
            this.readyTextureName = this.detectReadyTextureName(this.options.readyTexture, textures);
        }

        for (const [name, rawUrl] of Object.entries(textures)) {
            const resolved = rawUrl ? this.resolveTextureUrl(rawUrl) : '';
            const prevUrl = this.textureUrls.get(name) ?? '';

            if (!resolved) {
                if (prevUrl) {
                    this.clearTextureSlot(name);
                } else {
                    this.customUniforms.set(`${name}Ready`, 0.0);
                }
                continue;
            }

            if (resolved === prevUrl) {
                continue;
            }

            this.textureUrls.set(name, resolved);
            if (!this.customUniforms.has(`${name}Ready`)) {
                this.customUniforms.set(`${name}Ready`, 0.0);
            }

            const token = (this.textureLoadTokens.get(name) ?? 0) + 1;
            this.textureLoadTokens.set(name, token);

            // Zero-duplicate-fetch: adopt an already-preloaded/SSR native <img> inside the container
            const existingImg = this.findReusableDomImage(resolved);
            if (existingImg) {
                const commitExisting = () => {
                    if (this.isDestroyed || this.textureLoadTokens.get(name) !== token) return;
                    const w = existingImg.naturalWidth || existingImg.width || 1;
                    const h = existingImg.naturalHeight || existingImg.height || 1;
                    this.loadedImages.set(name, { url: resolved, img: existingImg, width: w, height: h });
                    this.uploadImageTexture(name, existingImg, w, h);
                };
                if (existingImg.complete && existingImg.naturalWidth > 0) {
                    commitExisting();
                    continue;
                }
                existingImg.addEventListener('load', commitExisting, { once: true });
                continue;
            }

            const img = new Image();
            if (!/^(data:|blob:)/i.test(resolved)) {
                try {
                    const parsed = new URL(resolved, window.location.href);
                    if (parsed.origin !== window.location.origin) {
                        img.crossOrigin = 'anonymous';
                    }
                } catch {
                    // ignore invalid URL parse
                }
            }
            img.decoding = 'async';

            img.onload = () => {
                if (this.isDestroyed || this.textureLoadTokens.get(name) !== token) return;
                const w = img.naturalWidth || img.width || 1;
                const h = img.naturalHeight || img.height || 1;
                this.loadedImages.set(name, { url: resolved, img, width: w, height: h });
                this.uploadImageTexture(name, img, w, h);
            };

            img.onerror = () => {
                if (this.isDestroyed || this.textureLoadTokens.get(name) !== token) return;
                console.warn(`[FluxFX] Failed to load texture "${name}" from: ${resolved}`);
            };

            img.src = resolved;
        }
    }
}

registerWebGLBridge({
    getActiveContexts: () => WebGLQuad.activeContexts,
    getMaxActiveContexts: () => WebGLQuad.maxActiveContexts,
    getSuspendedContexts: () => WebGLQuad.suspendedContexts,
    setMaxActiveContexts: (limit: number) => WebGLQuad.setMaxActiveContexts(limit),
    getRenderStats: () => WebGLQuad.getRenderStats(),
    purgeRecycledContexts: () => WebGLQuad.purgeRecycledContexts(),
});