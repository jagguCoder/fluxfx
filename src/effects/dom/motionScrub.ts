import type {
    FXOptions,
    FXPlugin,
    ImageFitMode,
    ImagePosition,
    MotionScrubAxis,
    MotionScrubMode,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
    GazeAvatarTouchFallback,
} from '../../core/types';

type CachedFrame = ImageBitmap | HTMLCanvasElement;

interface ResolvedConfig {
    videoSrc: string;
    spriteSrc: string;
    frames: string[];
    poster: string;
    cols: number;
    rows: number;
    frameCount: number;
    mode: MotionScrubMode;
    trigger: MotionScrubTrigger;
    axis: MotionScrubAxis;
    trackTarget: MotionScrubTrackTarget;
    sensitivity: number;
    damping: number;
    deadzone: number;
    zones: number[];
    touchFallback: GazeAvatarTouchFallback;
    idlePosition: number;
    idleTimeout: number;
    returnToIdle: boolean;
    invert: boolean;
    clamp: boolean;
    fit: ImageFitMode;
    position: ImagePosition;
    startOffset: number;
    endOffset: number;
    chromaKey: string;
    chromaTolerance: number;
    chromaSoftness: number;
    crossfade: boolean;
    targetFps: number;
    tileInset: number;
    maxCacheWidth: number;
    blendMode: string;
    respectReducedMotion: boolean;
    onProgress?: FXOptions['onProgress'];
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

function resolveString(val: unknown, fallback = ''): string {
    return typeof val === 'string' ? val.trim() : fallback;
}

function resolveFrames(val: unknown): string[] {
    if (Array.isArray(val)) {
        return val.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());
    }
    if (typeof val === 'string' && val.trim().length > 0) {
        return val
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    return [];
}

function resolveZones(val: unknown): number[] {
    if (!Array.isArray(val)) return [];
    const zones = val.map(Number);
    if (zones.length < 2 || zones.some((zone) => !Number.isFinite(zone))) return [];
    const normalized = zones.map((zone) => clamp01(zone));
    for (let i = 1; i < normalized.length; i++) {
        if (normalized[i] <= normalized[i - 1]) return [];
    }
    return normalized;
}

function mapProgressToFramePosition(progress: number, totalFrames: number, zones: number[]): number {
    const last = Math.max(0, totalFrames - 1);
    if (zones.length !== totalFrames || totalFrames < 2) return clamp01(progress) * last;
    const p = clamp01(progress);
    if (p <= zones[0]) return 0;
    if (p >= zones[zones.length - 1]) return last;
    for (let i = 0; i < zones.length - 1; i++) {
        if (p <= zones[i + 1]) {
            const span = zones[i + 1] - zones[i];
            return i + (p - zones[i]) / span;
        }
    }
    return last;
}

function applyDeadzone(progress: number, deadzone: number): number {
    const offset = progress - 0.5;
    if (Math.abs(offset) <= deadzone) return 0.5;
    return clamp01(0.5 + Math.sign(offset) * (Math.abs(offset) - deadzone) / (1 - 2 * deadzone));
}

function parseHexRgb(hex: string): [number, number, number] | null {
    const clean = hex.trim().replace(/^#/, '');
    if (clean.length === 3) {
        const r = parseInt(clean[0] + clean[0], 16);
        const g = parseInt(clean[1] + clean[1], 16);
        const b = parseInt(clean[2] + clean[2], 16);
        if ([r, g, b].some(Number.isNaN)) return null;
        return [r, g, b];
    }
    if (clean.length === 6) {
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        if ([r, g, b].some(Number.isNaN)) return null;
        return [r, g, b];
    }
    return null;
}

function parseConfig(options: FXOptions): ResolvedConfig {
    const rawTrigger = resolveString(options.trigger, 'cursor').toLowerCase();
    const trigger: MotionScrubTrigger =
        rawTrigger === 'scroll' || rawTrigger === 'both' ? rawTrigger : 'cursor';

    const rawAxis = resolveString(options.axis, 'x').toLowerCase();
    const axis: MotionScrubAxis = rawAxis === 'y' || rawAxis === 'xy' ? rawAxis : 'x';

    const rawMode = resolveString(options.mode, 'auto').toLowerCase();
    const mode: MotionScrubMode =
        rawMode === 'atlas' || rawMode === 'video' || rawMode === 'sprite' ? rawMode : 'auto';

    const rawTrack = resolveString(options.trackTarget, 'window').toLowerCase();
    const trackTarget: MotionScrubTrackTarget = rawTrack === 'element' ? 'element' : 'window';

    const rawFit = resolveString(options.fit, 'contain').toLowerCase();
    const fit: ImageFitMode = rawFit === 'cover' ? 'cover' : 'contain';

    const rawPos = resolveString(options.position, 'center').toLowerCase();
    const position: ImagePosition =
        rawPos === 'top' || rawPos === 'bottom' ? rawPos : 'center';

    const cols = Math.max(1, Math.round(resolveNumber(options.cols, 1)));
    const rows = Math.max(1, Math.round(resolveNumber(options.rows, 1)));
    const spriteDefaultCount = cols * rows > 1 ? cols * rows : 48;

    return {
        videoSrc: resolveString(options.videoSrc) || resolveString(options.src),
        spriteSrc: resolveString(options.spriteSrc),
        frames: resolveFrames(options.frames),
        poster: resolveString(options.poster),
        cols,
        rows,
        frameCount: clamp(Math.round(resolveNumber(options.frameCount, spriteDefaultCount)), 2, 180),
        mode,
        trigger,
        axis,
        trackTarget,
        sensitivity: clamp(resolveNumber(options.sensitivity, 1.0), 0.1, 4.0),
        damping: clamp(resolveNumber(options.damping, 10), 1, 40),
        deadzone: clamp(resolveNumber(options.deadzone, 0), 0, 0.45),
        zones: resolveZones(options.zones),
        touchFallback: resolveString(options.touchFallback, 'track') === 'idle' ? 'idle' : 'track',
        idlePosition: clamp01(resolveNumber(options.idlePosition, 0.5)),
        idleTimeout: Math.max(0, resolveNumber(options.idleTimeout, 0)),
        returnToIdle: resolveBoolean(options.returnToIdle, true),
        invert: resolveBoolean(options.invert, false),
        clamp: resolveBoolean(options.clamp, true),
        fit,
        position,
        startOffset: Math.max(0, resolveNumber(options.startOffset, 0)),
        endOffset: Math.max(0, resolveNumber(options.endOffset, 0)),
        chromaKey: resolveString(options.chromaKey),
        chromaTolerance: clamp(resolveNumber(options.chromaTolerance, 0.22), 0.01, 0.65),
        chromaSoftness: clamp(resolveNumber(options.chromaSoftness, 0.12), 0.0, 0.45),
        crossfade: resolveBoolean(options.crossfade, false),
        targetFps: clamp(Math.round(resolveNumber(options.targetFps, 0)), 0, 120),
        tileInset: clamp(resolveNumber(options.tileInset, 0.016), 0, 0.08),
        maxCacheWidth: clamp(Math.round(resolveNumber(options.maxCacheWidth, 720)), 160, 1920),
        blendMode: resolveString(options.blendMode, 'normal') || 'normal',
        respectReducedMotion: options.respectReducedMotion ?? true,
        onProgress: typeof options.onProgress === 'function' ? options.onProgress : undefined,
    };
}

function drawFitted(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    srcW: number,
    srcH: number,
    dstW: number,
    dstH: number,
    fit: ImageFitMode,
    position: ImagePosition,
    sx = 0,
    sy = 0,
    sw = srcW,
    sh = srcH
): void {
    if (sw <= 0 || sh <= 0 || dstW <= 0 || dstH <= 0) return;
    const scale = fit === 'cover' ? Math.max(dstW / sw, dstH / sh) : Math.min(dstW / sw, dstH / sh);
    const drawW = sw * scale;
    const drawH = sh * scale;
    const dx = (dstW - drawW) * 0.5;
    let dy = (dstH - drawH) * 0.5;
    if (position === 'top') dy = 0;
    else if (position === 'bottom') dy = dstH - drawH;
    ctx.drawImage(source, sx, sy, sw, sh, dx, dy, drawW, drawH);
}

function applyChromaKey(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    chromaKey: string,
    tolerance: number,
    softness: number
): void {
    if (!chromaKey) return;
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    let targetRgb: [number, number, number] | null = null;
    if (chromaKey.toLowerCase() === 'auto') {
        targetRgb = [data[0], data[1], data[2]];
    } else {
        targetRgb = parseHexRgb(chromaKey);
    }
    if (!targetRgb) return;

    const [kr, kg, kb] = targetRgb;
    const isGreenScreen = kg > kr + 28 && kg > kb + 28;
    const isBlueScreen = kb > kr + 28 && kb > kg + 28;
    const maxDist = 441.67295593; // sqrt(255^2 * 3)
    const tol = tolerance * maxDist;
    const soft = Math.max(4, softness * maxDist);

    for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a === 0) continue;
        const r = data[i];
        let g = data[i + 1];
        const b = data[i + 2];

        const dr = r - kr;
        const dg = g - kg;
        const db = b - kb;
        const euclidDist = Math.sqrt(dr * dr + dg * dg + db * db);

        if (isGreenScreen) {
            const maxRB = Math.max(r, b);
            const greenExcess = g - maxRB;

            // Despill residual green tint on hair, ears, shoulders, and JPEG compression fringes
            if (greenExcess > 0) {
                const spillMask = clamp01(greenExcess / Math.max(18, kg * 0.25));
                g = Math.round(g - greenExcess * (0.68 + 0.32 * spillMask));
                data[i + 1] = g;
            }

            // Combine chroma distance with green dominance so bright skin tones stay solid while green edges vanish
            const domMetric = maxDist * (1 - clamp01(greenExcess / Math.max(40, kg * 0.68)));
            const metric = greenExcess > 12 ? Math.min(euclidDist, domMetric * 0.92 + euclidDist * 0.25) : euclidDist + 65;

            if (metric <= tol) {
                data[i + 3] = 0;
            } else if (metric < tol + soft) {
                const t = (metric - tol) / soft;
                const smooth = t * t * (3 - 2 * t);
                data[i + 3] = Math.round(a * smooth);
            }
        } else if (isBlueScreen) {
            const maxRG = Math.max(r, g);
            const blueExcess = b - maxRG;
            if (blueExcess > 0) {
                data[i + 2] = Math.round(b - blueExcess * 0.72);
            }
            const domMetric = maxDist * (1 - clamp01(blueExcess / Math.max(40, kb * 0.68)));
            const metric = blueExcess > 12 ? Math.min(euclidDist, domMetric * 0.92 + euclidDist * 0.25) : euclidDist + 65;

            if (metric <= tol) {
                data[i + 3] = 0;
            } else if (metric < tol + soft) {
                const t = (metric - tol) / soft;
                const smooth = t * t * (3 - 2 * t);
                data[i + 3] = Math.round(a * smooth);
            }
        } else {
            if (euclidDist <= tol) {
                data[i + 3] = 0;
            } else if (euclidDist < tol + soft) {
                const t = (euclidDist - tol) / soft;
                const smooth = t * t * (3 - 2 * t);
                data[i + 3] = Math.round(a * smooth);
            }
        }
    }
    ctx.putImageData(img, 0, 0);
}

export const motionScrubEffect: FXPlugin = {
    name: 'motion-scrub',
    mount(el, initialOptions) {
        const origPosition = el.style.position;
        const origOverflow = el.style.overflow;

        if (typeof window !== 'undefined' && getComputedStyle(el).position === 'static') {
            el.style.position = 'relative';
        }
        el.style.overflow = el.style.overflow || 'hidden';

        let cfg = parseConfig(initialOptions);

        const canvas = document.createElement('canvas');
        canvas.setAttribute('data-fluxfx-scrub-canvas', 'true');
        Object.assign(canvas.style, {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            display: 'block',
            pointerEvents: 'none',
            zIndex: '0',
            mixBlendMode: cfg.blendMode,
        });

        const videoEl = document.createElement('video');
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.preload = 'auto';
        videoEl.setAttribute('aria-hidden', 'true');
        Object.assign(videoEl.style, {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: '0',
            display: 'none',
            mixBlendMode: cfg.blendMode,
        });

        el.prepend(videoEl);
        el.prepend(canvas);

        const ctx = canvas.getContext('2d', { alpha: true });

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        const coarsePointerQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(pointer: coarse)')
                : null;
        let isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        let curProgress = cfg.idlePosition;
        let targetProgress = cfg.idlePosition;
        let curX = cfg.idlePosition;
        let targetX = cfg.idlePosition;
        let curY = cfg.idlePosition;
        let targetY = cfg.idlePosition;
        let cursorX = 0.5;
        let cursorY = 0.5;
        let isDirty = false;
        let isPaused = false;
        let isDestroyed = false;
        let wake: (() => void) | null = null;
        let idleTimer: number | null = null;
        let loadGeneration = 0;

        // Media state
        let activeMode: 'atlas' | 'sprite' | 'frames' | 'video' = 'atlas';
        let cachedFrames: Array<CachedFrame | null> = [];
        let spriteImage: HTMLImageElement | null = null;
        let posterImage: HTMLImageElement | null = null;
        let mediaReady = false;
        let lastDrawnFrame = -1;
        let lastRenderTime = 0;
        let videoSeekBusy = false;
        let pendingVideoSeekTime: number | null = null;
        let videoDuration = 0;

        let canvasWidth = 0;
        let canvasHeight = 0;

        const clearIdleTimer = () => {
            if (idleTimer !== null) {
                window.clearTimeout(idleTimer);
                idleTimer = null;
            }
        };

        const scheduleIdleReturn = () => {
            clearIdleTimer();
            if (!cfg.returnToIdle || cfg.idleTimeout <= 0 || cfg.trigger === 'scroll') return;
            idleTimer = window.setTimeout(() => {
                idleTimer = null;
                if (isDestroyed || isReducedMotion) return;
                targetProgress = cfg.idlePosition;
                targetX = cfg.idlePosition;
                targetY = cfg.idlePosition;
                isDirty = true;
                if (!isPaused) wake?.();
            }, cfg.idleTimeout);
        };

        const releaseFrames = () => {
            for (let i = 0; i < cachedFrames.length; i++) {
                const frame = cachedFrames[i];
                if (frame && 'close' in frame && typeof frame.close === 'function') {
                    try {
                        frame.close();
                    } catch {
                        // ignore already closed ImageBitmap
                    }
                }
            }
            cachedFrames = [];
            spriteImage = null;
            mediaReady = false;
            lastDrawnFrame = -1;
        };

        const syncCanvasSize = () => {
            const rect = el.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = Math.max(1, Math.round(rect.width * dpr));
            const h = Math.max(1, Math.round(rect.height * dpr));
            if (w !== canvasWidth || h !== canvasHeight) {
                canvasWidth = w;
                canvasHeight = h;
                canvas.width = w;
                canvas.height = h;
                lastDrawnFrame = -1;
            }
        };

        const findNearestFrame = (idx: number): CachedFrame | null => {
            if (cachedFrames[idx]) return cachedFrames[idx];
            for (let offset = 1; offset < cachedFrames.length; offset++) {
                if (idx - offset >= 0 && cachedFrames[idx - offset]) return cachedFrames[idx - offset];
                if (idx + offset < cachedFrames.length && cachedFrames[idx + offset]) return cachedFrames[idx + offset];
            }
            return null;
        };

        const getEffectiveWindow = (dur: number): { start: number; span: number } => {
            const safeDur = Math.max(0.05, dur);
            const start = Math.min(cfg.startOffset, safeDur - 0.05);
            const end = Math.max(start + 0.05, safeDur - cfg.endOffset);
            return { start, span: Math.max(0.05, end - start) };
        };

        const requestVideoSeek = (progress: number) => {
            if (!videoDuration || videoEl.readyState < 1) return;
            const { start, span } = getEffectiveWindow(videoDuration);
            const targetTime = clamp(start + progress * span, 0, Math.max(0, videoDuration - 0.001));
            if (videoSeekBusy) {
                pendingVideoSeekTime = targetTime;
                return;
            }
            if (Math.abs(videoEl.currentTime - targetTime) < 0.008) return;
            videoSeekBusy = true;
            if (typeof (videoEl as HTMLVideoElement & { fastSeek?: (t: number) => void }).fastSeek === 'function') {
                try {
                    (videoEl as HTMLVideoElement & { fastSeek: (t: number) => void }).fastSeek(targetTime);
                } catch {
                    videoEl.currentTime = targetTime;
                }
            } else {
                videoEl.currentTime = targetTime;
            }
        };

        const onVideoSeekedForLiveMode = () => {
            videoSeekBusy = false;
            if (activeMode === 'video' && ctx && canvas.style.display !== 'none' && videoEl.videoWidth > 0) {
                syncCanvasSize();
                ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                drawFitted(
                    ctx,
                    videoEl,
                    videoEl.videoWidth,
                    videoEl.videoHeight,
                    canvasWidth,
                    canvasHeight,
                    cfg.fit,
                    cfg.position
                );
            }
            if (pendingVideoSeekTime !== null && activeMode === 'video') {
                const nextT = pendingVideoSeekTime;
                pendingVideoSeekTime = null;
                if (Math.abs(videoEl.currentTime - nextT) >= 0.008) {
                    videoSeekBusy = true;
                    videoEl.currentTime = nextT;
                }
            }
        };
        videoEl.addEventListener('seeked', onVideoSeekedForLiveMode);

        const emitProgress = (progress: number, frame: number, totalFrames: number) => {
            const detail = {
                progress,
                frame,
                totalFrames,
                ready: mediaReady,
                mode: activeMode,
            };
            cfg.onProgress?.(detail);
            el.dispatchEvent(
                new CustomEvent('fluxfx:scrub', {
                    bubbles: true,
                    detail,
                })
            );
        };

        const renderProgress = (progress: number, force = false) => {
            const p = clamp01(progress);
            if (activeMode === 'video') {
                if (videoEl.style.display !== 'none') {
                    videoEl.style.objectFit = cfg.fit;
                    videoEl.style.objectPosition =
                        cfg.position === 'top' ? 'center top' : cfg.position === 'bottom' ? 'center bottom' : 'center center';
                }
                requestVideoSeek(p);
                const total = cfg.frameCount;
                const frameIdx = Math.round(mapProgressToFramePosition(p, total, cfg.zones));
                if (force || frameIdx !== lastDrawnFrame) {
                    lastDrawnFrame = frameIdx;
                    emitProgress(p, frameIdx, total);
                }
                return;
            }

            if (!ctx) return;
            syncCanvasSize();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            if (activeMode === 'sprite' && cachedFrames.length > 0) {
                const isGrid2D = cfg.axis === 'xy' && cfg.cols > 1 && cfg.rows > 1;

                if (isGrid2D) {
                    const fx = clamp01(curX) * (cfg.cols - 1);
                    const fy = clamp01(curY) * (cfg.rows - 1);
                    const c0 = Math.floor(fx);
                    const r0 = Math.floor(fy);
                    const c1 = Math.min(cfg.cols - 1, c0 + 1);
                    const r1 = Math.min(cfg.rows - 1, r0 + 1);
                    const tx = fx - c0;
                    const ty = fy - r0;

                    const nearestIdx = Math.round(fy) * cfg.cols + Math.round(fx);
                    const baseFrame = cachedFrames[nearestIdx] ?? findNearestFrame(nearestIdx);
                    if (!baseFrame) return;

                    const fw = 'width' in baseFrame ? baseFrame.width : 0;
                    const fh = 'height' in baseFrame ? baseFrame.height : 0;

                    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                    ctx.save();
                    // Continuous 60fps micro-follow anchored cleanly to bottom edge (prevents bottom gap or ghosting)
                    const shiftX = (curX - 0.5) * canvasWidth * 0.018;
                    const scaleFollow = 1.032 + Math.abs(curX - 0.5) * 0.012;
                    ctx.translate(canvasWidth * 0.5 + shiftX, canvasHeight);
                    ctx.rotate((curX - 0.5) * 0.022);
                    ctx.scale(scaleFollow, scaleFollow);
                    ctx.translate(-canvasWidth * 0.5, -canvasHeight);

                    if (!cfg.crossfade) {
                        ctx.globalAlpha = 1;
                        drawFitted(ctx, baseFrame, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                    } else {
                        const f00 = cachedFrames[r0 * cfg.cols + c0] ?? baseFrame;
                        const f10 = cachedFrames[r0 * cfg.cols + c1] ?? baseFrame;
                        const f01 = cachedFrames[r1 * cfg.cols + c0] ?? baseFrame;
                        const f11 = cachedFrames[r1 * cfg.cols + c1] ?? baseFrame;
                        ctx.globalAlpha = 1;
                        drawFitted(ctx, f00, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                        if (c1 !== c0 && tx > 0.01) {
                            ctx.globalAlpha = tx;
                            drawFitted(ctx, f10, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                        }
                        if (r1 !== r0 && ty > 0.01) {
                            ctx.globalAlpha = ty;
                            drawFitted(ctx, f01, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                        }
                        if (c1 !== c0 && r1 !== r0 && tx > 0.01 && ty > 0.01) {
                            ctx.globalAlpha = tx * ty;
                            drawFitted(ctx, f11, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                        }
                    }
                    ctx.restore();

                    const total = cfg.cols * cfg.rows;
                    if (force || nearestIdx !== lastDrawnFrame) {
                        lastDrawnFrame = nearestIdx;
                        emitProgress(p, nearestIdx, total);
                    }
                    return;
                }

                const total = Math.max(1, Math.min(cfg.frameCount, cachedFrames.length));
                const fPos = mapProgressToFramePosition(p, total, cfg.zones);
                const i0 = Math.floor(fPos);
                const i1 = Math.min(total - 1, i0 + 1);
                const frac = fPos - i0;
                const nearestIdx = Math.round(fPos);
                if (!cfg.crossfade && !force && nearestIdx === lastDrawnFrame) return;

                const f0 = cachedFrames[nearestIdx] ?? findNearestFrame(nearestIdx);
                if (!f0) return;
                const fw = 'width' in f0 ? f0.width : 0;
                const fh = 'height' in f0 ? f0.height : 0;

                ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                if (!cfg.crossfade) {
                    ctx.globalAlpha = 1;
                    drawFitted(ctx, f0, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                } else {
                    const frameA = cachedFrames[i0] ?? f0;
                    const frameB = cachedFrames[i1] ?? f0;
                    ctx.globalAlpha = 1;
                    drawFitted(ctx, frameA, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                    if (i1 !== i0 && frac > 0.01) {
                        ctx.globalAlpha = frac;
                        drawFitted(ctx, frameB, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                    }
                }

                if (force || nearestIdx !== lastDrawnFrame) {
                    lastDrawnFrame = nearestIdx;
                    emitProgress(p, nearestIdx, total);
                }
                return;
            }

            if (activeMode === 'sprite' && spriteImage) {
                const sw = 'naturalWidth' in spriteImage && spriteImage.naturalWidth > 0 ? spriteImage.naturalWidth : spriteImage.width;
                const sh = 'naturalHeight' in spriteImage && spriteImage.naturalHeight > 0 ? spriteImage.naturalHeight : spriteImage.height;
                if (sw <= 0 || sh <= 0) return;
                const cellW = sw / cfg.cols;
                const cellH = sh / cfg.rows;
                const total = Math.max(1, Math.min(cfg.frameCount, cfg.cols * cfg.rows));
                const nearestIdx = Math.round(mapProgressToFramePosition(p, total, cfg.zones));
                if (!force && nearestIdx === lastDrawnFrame) return;
                const col = nearestIdx % cfg.cols;
                const row = Math.floor(nearestIdx / cfg.cols);
                const padX = cellW * cfg.tileInset;
                const padY = cellH * cfg.tileInset;
                ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                drawFitted(ctx, spriteImage, sw, sh, canvasWidth, canvasHeight, cfg.fit, cfg.position, col * cellW + padX, row * cellH + padY, cellW - padX * 2, cellH - padY * 2);
                lastDrawnFrame = nearestIdx;
                emitProgress(p, nearestIdx, total);
                return;
            }

            const total = cachedFrames.length;
            if (total > 0) {
                const frameIdx = Math.round(mapProgressToFramePosition(p, total, cfg.zones));
                if (!force && frameIdx === lastDrawnFrame) return;
                const frame = findNearestFrame(frameIdx);
                if (frame) {
                    lastDrawnFrame = frameIdx;
                    const fw = 'width' in frame ? frame.width : 0;
                    const fh = 'height' in frame ? frame.height : 0;
                    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                    drawFitted(ctx, frame, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                    emitProgress(p, frameIdx, total);
                    return;
                }
            }

            if (posterImage && posterImage.complete && posterImage.naturalWidth > 0) {
                ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                drawFitted(
                    ctx,
                    posterImage,
                    posterImage.naturalWidth,
                    posterImage.naturalHeight,
                    canvasWidth,
                    canvasHeight,
                    cfg.fit,
                    cfg.position
                );
            }
        };

        const captureFrameToCache = async (
            source: HTMLVideoElement | HTMLImageElement,
            srcW: number,
            srcH: number,
            sx = 0,
            sy = 0,
            sw = srcW,
            sh = srcH
        ): Promise<CachedFrame | null> => {
            if (sw <= 0 || sh <= 0) return null;
            const scale = Math.min(1, cfg.maxCacheWidth / sw);
            const w = Math.max(1, Math.round(sw * scale));
            const h = Math.max(1, Math.round(sh * scale));

            const offscreen = document.createElement('canvas');
            offscreen.width = w;
            offscreen.height = h;
            const octx = offscreen.getContext('2d', { willReadFrequently: Boolean(cfg.chromaKey) });
            if (!octx) return null;

            octx.imageSmoothingEnabled = true;
            octx.imageSmoothingQuality = 'high';
            octx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
            if (cfg.chromaKey) {
                applyChromaKey(octx, w, h, cfg.chromaKey, cfg.chromaTolerance, cfg.chromaSoftness);
            }

            if (typeof createImageBitmap === 'function') {
                try {
                    return await createImageBitmap(offscreen);
                } catch {
                    return offscreen;
                }
            }
            return offscreen;
        };

        const loadMedia = async () => {
            const gen = ++loadGeneration;
            releaseFrames();
            canvas.style.mixBlendMode = cfg.blendMode;
            videoEl.style.mixBlendMode = cfg.blendMode;
            canvas.style.display = 'block';
            videoEl.style.display = 'none';

            if (cfg.poster) {
                const pImg = new Image();
                pImg.crossOrigin = 'anonymous';
                pImg.onload = () => {
                    if (gen !== loadGeneration || isDestroyed) return;
                    posterImage = pImg;
                    if (!mediaReady) renderProgress(curProgress, true);
                };
                pImg.src = cfg.poster;
            }

            // 1. Sprite sheet mode -> pre-slice tiles once into keyed GPU ImageBitmaps (zero border bleed, fast 60-120 FPS draw)
            if ((cfg.mode === 'sprite' || (cfg.mode === 'auto' && cfg.spriteSrc)) && cfg.spriteSrc) {
                activeMode = 'sprite';
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = async () => {
                    if (gen !== loadGeneration || isDestroyed) return;
                    const sw = img.naturalWidth;
                    const sh = img.naturalHeight;
                    const total = Math.max(1, Math.min(cfg.frameCount, cfg.cols * cfg.rows));
                    if (sw > 0 && sh > 0) {
                        const cellW = sw / cfg.cols;
                        const cellH = sh / cfg.rows;
                        const padX = cellW * cfg.tileInset;
                        const padY = cellH * cfg.tileInset;
                        const sliceW = Math.max(1, cellW - padX * 2);
                        const sliceH = Math.max(1, cellH - padY * 2);

                        cachedFrames = new Array(total).fill(null);
                        const idleIdx = clamp(Math.round(curProgress * (total - 1)), 0, total - 1);
                        const order: number[] = [idleIdx];
                        for (let i = 0; i < total; i++) {
                            if (i !== idleIdx) order.push(i);
                        }

                        try {
                            for (const i of order) {
                                if (gen !== loadGeneration || isDestroyed) return;
                                const col = i % cfg.cols;
                                const row = Math.floor(i / cfg.cols);
                                const tile = await captureFrameToCache(
                                    img,
                                    sw,
                                    sh,
                                    col * cellW + padX,
                                    row * cellH + padY,
                                    sliceW,
                                    sliceH
                                );
                                if (gen !== loadGeneration || isDestroyed) {
                                    if (tile && 'close' in tile && typeof tile.close === 'function') tile.close();
                                    return;
                                }
                                cachedFrames[i] = tile;
                                mediaReady = true;
                                if (i === idleIdx) {
                                    renderProgress(curProgress, true);
                                }
                            }
                        } catch {
                            spriteImage = img;
                            mediaReady = true;
                        }
                    } else {
                        spriteImage = img;
                        mediaReady = true;
                    }
                    if (gen === loadGeneration && !isDestroyed) {
                        renderProgress(curProgress, true);
                    }
                };
                img.src = cfg.spriteSrc;
                return;
            }

            // 2. Explicit frames list mode
            if (cfg.frames.length > 0 && !cfg.videoSrc) {
                activeMode = 'frames';
                cachedFrames = new Array(cfg.frames.length).fill(null);
                await Promise.all(
                    cfg.frames.map(
                        (url, idx) =>
                            new Promise<void>((resolve) => {
                                const img = new Image();
                                img.crossOrigin = 'anonymous';
                                img.onload = async () => {
                                    if (gen !== loadGeneration || isDestroyed) {
                                        resolve();
                                        return;
                                    }
                                    const frame = await captureFrameToCache(img, img.naturalWidth, img.naturalHeight);
                                    if (gen !== loadGeneration || isDestroyed) {
                                        if (frame && 'close' in frame && typeof frame.close === 'function') frame.close();
                                        resolve();
                                        return;
                                    }
                                    cachedFrames[idx] = frame;
                                    mediaReady = true;
                                    if (idx === Math.round(curProgress * (cfg.frames.length - 1))) {
                                        renderProgress(curProgress, true);
                                    }
                                    resolve();
                                };
                                img.onerror = () => resolve();
                                img.src = url;
                            })
                    )
                );
                if (gen === loadGeneration && !isDestroyed) {
                    renderProgress(curProgress, true);
                }
                return;
            }

            // 3. Video source mode (auto -> frame atlas extraction with instant live video fallback)
            if (!cfg.videoSrc) return;

            const tryLoadVideo = (withCors: boolean): Promise<boolean> =>
                new Promise((resolve) => {
                    const onLoaded = () => {
                        cleanupListeners();
                        resolve(true);
                    };
                    const onError = () => {
                        cleanupListeners();
                        resolve(false);
                    };
                    const cleanupListeners = () => {
                        videoEl.removeEventListener('loadeddata', onLoaded);
                        videoEl.removeEventListener('error', onError);
                    };
                    videoEl.crossOrigin = withCors ? 'anonymous' : '';
                    if (!withCors) videoEl.removeAttribute('crossorigin');
                    videoEl.addEventListener('loadeddata', onLoaded, { once: true });
                    videoEl.addEventListener('error', onError, { once: true });
                    videoEl.src = cfg.videoSrc;
                    videoEl.load();
                });

            let loaded = await tryLoadVideo(true);
            let corsAllowed = loaded;
            if (!loaded) {
                loaded = await tryLoadVideo(false);
                corsAllowed = false;
            }
            if (!loaded || gen !== loadGeneration || isDestroyed) return;

            videoDuration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
            if (!videoDuration || videoEl.videoWidth <= 0) return;

            // If explicit 'video' mode or CORS blocks canvas pixel extraction, use smooth DOM <video> scrub
            if (cfg.mode === 'video' || !corsAllowed) {
                activeMode = 'video';
                canvas.style.display = 'none';
                videoEl.style.display = 'block';
                mediaReady = true;
                renderProgress(curProgress, true);
                return;
            }

            // Show immediate first frame on canvas while atlas extracts in background
            activeMode = 'atlas';
            const total = cfg.frameCount;
            cachedFrames = new Array(total).fill(null);

            const { start, span } = getEffectiveWindow(videoDuration);

            // Sample idle frame first so the user immediately sees the resting pose
            const idleIdx = clamp(Math.round(curProgress * (total - 1)), 0, total - 1);
            const indices: number[] = [idleIdx];
            for (let i = 0; i < total; i++) {
                if (i !== idleIdx) indices.push(i);
            }

            for (const i of indices) {
                if (gen !== loadGeneration || isDestroyed) return;
                const t = clamp(start + (i / Math.max(1, total - 1)) * span, 0, Math.max(0, videoDuration - 0.002));
                const seekOk = await new Promise<boolean>((resolve) => {
                    const onSeeked = () => {
                        videoEl.removeEventListener('seeked', onSeeked);
                        resolve(true);
                    };
                    videoEl.addEventListener('seeked', onSeeked, { once: true });
                    videoEl.currentTime = t;
                });
                if (!seekOk || gen !== loadGeneration || isDestroyed) return;

                try {
                    const frame = await captureFrameToCache(videoEl, videoEl.videoWidth, videoEl.videoHeight);
                    if (gen !== loadGeneration || isDestroyed) {
                        if (frame && 'close' in frame && typeof frame.close === 'function') frame.close();
                        return;
                    }
                    cachedFrames[i] = frame;
                    mediaReady = true;
                    if (i === idleIdx || i === Math.round(curProgress * (total - 1))) {
                        renderProgress(curProgress, true);
                    }
                } catch {
                    // Tainted canvas fallback -> switch cleanly to DOM video scrub
                    activeMode = 'video';
                    canvas.style.display = 'none';
                    videoEl.style.display = 'block';
                    mediaReady = true;
                    renderProgress(curProgress, true);
                    return;
                }

                // Yield between frame captures so UI stays 100% responsive
                await new Promise((r) => setTimeout(r, 0));
            }

            if (gen === loadGeneration && !isDestroyed) {
                // Release video decoder memory once full frame atlas is cached
                videoEl.removeAttribute('src');
                videoEl.load();
                renderProgress(curProgress, true);
            }
        };

        const applySens = (raw: number): number => {
            const centered = (raw - 0.5) * cfg.sensitivity + 0.5;
            const directed = cfg.invert ? 1 - centered : centered;
            return cfg.clamp ? clamp01(directed) : directed;
        };

        const computeTargetFromInputs = (scrollFrac?: number): number => {
            let p = cfg.idlePosition;

            if (cfg.trigger !== 'scroll') {
                targetX = clamp01(applySens(cursorX));
                targetY = clamp01(applySens(cursorY));
            }

            let cursorVal = 0.5;
            if (cfg.axis === 'x') cursorVal = cursorX;
            else if (cfg.axis === 'y') cursorVal = cursorY;
            else cursorVal = cursorX * 0.65 + cursorY * 0.35;

            if (cfg.trigger === 'cursor') {
                p = applySens(cursorVal);
            } else if (cfg.trigger === 'scroll') {
                const s = scrollFrac ?? computeElementScrollProgress();
                p = applySens(s);
            } else {
                const s = scrollFrac ?? computeElementScrollProgress();
                p = applySens(cursorVal * 0.5 + s * 0.5);
            }
            return clamp01(p);
        };

        const computeElementScrollProgress = (): number => {
            if (typeof window === 'undefined') return 0.5;
            const rect = el.getBoundingClientRect();
            const vh = window.innerHeight || document.documentElement.clientHeight || 800;
            const totalTravel = vh + rect.height;
            if (totalTravel <= 0) return 0.5;
            return clamp01((vh - rect.top) / totalTravel);
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion || cfg.trigger === 'scroll') return;
            if (cfg.touchFallback === 'idle' && (e.pointerType === 'touch' || coarsePointerQuery?.matches)) return;

            const rect = el.getBoundingClientRect();
            if (cfg.trackTarget === 'element') {
                if (rect.width <= 0 || rect.height <= 0) return;
                cursorX = (e.clientX - rect.left) / rect.width;
                cursorY = (e.clientY - rect.top) / rect.height;
            } else {
                // Measure relative to the character stage center so left/right/up/down always align with the character's gaze!
                const vw = window.innerWidth || document.documentElement.clientWidth || 1;
                const vh = window.innerHeight || document.documentElement.clientHeight || 1;
                const cx = rect.width > 0 ? rect.left + rect.width * 0.5 : vw * 0.5;
                const cy = rect.height > 0 ? rect.top + rect.height * 0.44 : vh * 0.5;
                const halfSpanX = Math.max(220, vw * 0.38);
                const halfSpanY = Math.max(180, vh * 0.36);
                cursorX = clamp01(0.5 + (e.clientX - cx) / (halfSpanX * 2));
                cursorY = clamp01(0.5 + (e.clientY - cy) / (halfSpanY * 2));
            }

            if (cfg.deadzone > 0) {
                cursorX = applyDeadzone(cursorX, cfg.deadzone);
                cursorY = applyDeadzone(cursorY, cfg.deadzone);
            }

            targetProgress = computeTargetFromInputs();
            isDirty = true;
            scheduleIdleReturn();
            wake?.();
        };

        const onPointerLeave = () => {
            if (isReducedMotion || !cfg.returnToIdle || cfg.trigger === 'scroll') return;
            clearIdleTimer();
            targetProgress = cfg.idlePosition;
            targetX = cfg.idlePosition;
            targetY = cfg.idlePosition;
            isDirty = true;
            if (!isPaused) wake?.();
        };

        const onScroll = () => {
            if (isPaused || isReducedMotion || cfg.trigger === 'cursor') return;
            targetProgress = computeTargetFromInputs(computeElementScrollProgress());
            isDirty = true;
            wake?.();
        };

        const onResize = () => {
            syncCanvasSize();
            renderProgress(curProgress, true);
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            const next = cfg.respectReducedMotion && e.matches;
            if (isReducedMotion === next) return;
            isReducedMotion = next;
            if (isReducedMotion) {
                clearIdleTimer();
                curProgress = cfg.idlePosition;
                targetProgress = cfg.idlePosition;
                curX = cfg.idlePosition;
                targetX = cfg.idlePosition;
                curY = cfg.idlePosition;
                targetY = cfg.idlePosition;
                isDirty = false;
                renderProgress(curProgress, true);
            }
            wake?.();
        };

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(onResize);
            resizeObserver.observe(el);
        }

        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
        }

        const pointerScope: HTMLElement | Window = cfg.trackTarget === 'element' ? el : window;
        let currentPointerScope = pointerScope;
        currentPointerScope.addEventListener('pointermove', onPointerMove as EventListener, { passive: true });
        if (cfg.trackTarget === 'element') {
            el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        } else {
            document.addEventListener('pointerleave', onPointerLeave, { passive: true });
        }
        window.addEventListener('scroll', onScroll, { passive: true });

        if (cfg.trigger === 'scroll' || cfg.trigger === 'both') {
            curProgress = computeTargetFromInputs(computeElementScrollProgress());
            targetProgress = curProgress;
        }

        void loadMedia();

        return {
            update(time, delta) {
                if (!isDirty || isPaused || isReducedMotion) return;

                const ease = 1 - Math.exp(-cfg.damping * delta);
                curProgress += (targetProgress - curProgress) * ease;
                curX += (targetX - curX) * ease;
                curY += (targetY - curY) * ease;

                if (
                    Math.abs(targetProgress - curProgress) < 0.0008 &&
                    Math.abs(targetX - curX) < 0.0008 &&
                    Math.abs(targetY - curY) < 0.0008
                ) {
                    curProgress = targetProgress;
                    curX = targetX;
                    curY = targetY;
                    isDirty = false;
                }

                if (cfg.targetFps > 0 && isDirty) {
                    const minStepSec = 1 / cfg.targetFps;
                    if (time - lastRenderTime < minStepSec * 0.92) return;
                }
                lastRenderTime = time;
                renderProgress(curProgress);
            },
            setOptions(nextOptions) {
                const prev = cfg;
                cfg = parseConfig(nextOptions);
                canvas.style.mixBlendMode = cfg.blendMode;
                videoEl.style.mixBlendMode = cfg.blendMode;

                const scopeChanged = prev.trackTarget !== cfg.trackTarget;
                if (scopeChanged) {
                    currentPointerScope.removeEventListener('pointermove', onPointerMove as EventListener);
                    el.removeEventListener('pointerleave', onPointerLeave);
                    document.removeEventListener('pointerleave', onPointerLeave);
                    currentPointerScope = cfg.trackTarget === 'element' ? el : window;
                    currentPointerScope.addEventListener('pointermove', onPointerMove as EventListener, { passive: true });
                    if (cfg.trackTarget === 'element') {
                        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
                    } else {
                        document.addEventListener('pointerleave', onPointerLeave, { passive: true });
                    }
                }

                const mediaChanged =
                    prev.videoSrc !== cfg.videoSrc ||
                    prev.spriteSrc !== cfg.spriteSrc ||
                    prev.mode !== cfg.mode ||
                    prev.frameCount !== cfg.frameCount ||
                    prev.cols !== cfg.cols ||
                    prev.rows !== cfg.rows ||
                    prev.chromaKey !== cfg.chromaKey ||
                    prev.chromaTolerance !== cfg.chromaTolerance ||
                    prev.chromaSoftness !== cfg.chromaSoftness ||
                    prev.tileInset !== cfg.tileInset ||
                    prev.startOffset !== cfg.startOffset ||
                    prev.endOffset !== cfg.endOffset ||
                    prev.maxCacheWidth !== cfg.maxCacheWidth ||
                    prev.frames.join('|') !== cfg.frames.join('|');

                if (mediaChanged) {
                    void loadMedia();
                } else {
                    renderProgress(curProgress, true);
                }

                if (cfg.trigger === 'scroll' || cfg.trigger === 'both') {
                    targetProgress = computeTargetFromInputs(computeElementScrollProgress());
                    isDirty = true;
                }
                wake?.();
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
                clearIdleTimer();
            },
            resume() {
                isPaused = false;
                if (isDirty && !isReducedMotion) wake?.();
            },
            destroy() {
                isDestroyed = true;
                loadGeneration++;
                wake = null;
                isDirty = false;
                clearIdleTimer();
                releaseFrames();
                resizeObserver?.disconnect();
                resizeObserver = null;
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }
                currentPointerScope.removeEventListener('pointermove', onPointerMove as EventListener);
                el.removeEventListener('pointerleave', onPointerLeave);
                document.removeEventListener('pointerleave', onPointerLeave);
                window.removeEventListener('scroll', onScroll);
                videoEl.removeEventListener('seeked', onVideoSeekedForLiveMode);
                videoEl.removeAttribute('src');
                videoEl.load();
                videoEl.remove();
                canvas.remove();
                el.style.position = origPosition;
                el.style.overflow = origOverflow;
            },
        };
    },
};
