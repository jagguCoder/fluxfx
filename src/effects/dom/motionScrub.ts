import type {
    FXOptions,
    FXPlugin,
    ImageFitMode,
    ImagePosition,
    MotionScrubAxis,
    MotionScrubMode,
    MotionScrubPreset,
    MotionScrubProgressDetail,
    MotionScrubTouchFallback,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
} from '../../core/types';

type CachedFrame = ImageBitmap | HTMLCanvasElement;

interface PropMeta {
    el: HTMLElement;
    depth: number;
    floatAmp: number;
    wakeAmp: number;
    phase: number;
    freq: number;
    origTransform: string;
    origWillChange: string;
}

interface ResolvedConfig {
    preset: MotionScrubPreset;
    videoSrc: string;
    spriteSrc: string;
    frames: string[];
    blinkSrc: string;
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
    touchFallback: MotionScrubTouchFallback;
    // 120Hz Biomechanics & Universal Physics
    biomech: boolean;
    eyeStiffness: number;
    eyeDamping: number;
    headStiffness: number;
    headDamping: number;
    torsoLag: number;
    maxYaw: number;
    maxPitch: number;
    softLimit: number;
    idleLife: boolean;
    breathingAmp: number;
    microSaccade: number;
    perspectiveWarp: number;
    eyeAnchors: Array<[number, number]>;
    cornealGlint: number;
    // Resting, scrub & media options
    idlePosition: number;
    idleTimeout: number;
    returnToIdle: boolean;
    wrap: boolean;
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
    onProgress?: (detail: MotionScrubProgressDetail) => void;
}

const SUB_DT = 1 / 120;
const MAX_SUBSTEPS = 8;
const CORNEAL_F0 = 0.02504; // Schlick F0 for human cornea/tear film (n = 1.376): ((n-1)/(n+1))^2

function clamp01(v: number): number {
    return Math.min(1, Math.max(0, v));
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

function wrap01(v: number): number {
    const r = v % 1;
    return r < 0 ? r + 1 : r;
}

function smoothstep01(t: number): number {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}

/**
 * Donders' & Listing's Law hyperbolic soft anatomical joint limit:
 * Slope = 1 at center (exact 1:1 eye contact), smooth asymptotic tendon resistance at extremes.
 */
function softSaturate(u: number, steepness: number): number {
    if (steepness <= 0.05) return clamp(u, -1, 1);
    const denom = Math.tanh(steepness);
    return clamp(Math.tanh(u * steepness) / (denom || 1), -1, 1);
}

function stepCriticallyDampedSpring(
    cur: number,
    vel: number,
    target: number,
    damping: number,
    dt: number
): [number, number] {
    const omega = Math.max(1, damping * 1.15);
    const diff = cur - target;
    const exp = Math.exp(-omega * dt);
    const temp = (vel + omega * diff) * dt;
    const nextVel = (vel - omega * temp) * exp;
    const nextPos = target + (diff + temp) * exp;
    return [nextPos, nextVel];
}

function resolveNumber(val: unknown, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
        const n = Number(val);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

function resolveOptionalNumber(val: unknown): number | undefined {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
        const n = Number(val);
        if (Number.isFinite(n)) return n;
    }
    return undefined;
}

function resolveBoolean(val: unknown, fallback: boolean): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true' || lower === '1' || lower === 'yes') return true;
        if (lower === 'false' || lower === '0' || lower === 'no') return false;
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
    let raw: unknown[] = [];
    if (Array.isArray(val)) {
        raw = val;
    } else if (typeof val === 'string' && val.trim() !== '') {
        raw = val.split(',').map((s) => s.trim());
    }
    if (raw.length < 2) return [];
    const zones = raw.map(Number);
    if (zones.some((zone) => !Number.isFinite(zone))) return [];
    const normalized = zones.map((zone) => clamp01(zone));
    for (let i = 1; i < normalized.length; i++) {
        if (normalized[i] <= normalized[i - 1]) return [];
    }
    return normalized;
}

function resolveEyeAnchors(val: unknown): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
            const pair = val[i];
            if (Array.isArray(pair) && pair.length >= 2) {
                const x = Number(pair[0]);
                const y = Number(pair[1]);
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    out.push([clamp01(x), clamp01(y)]);
                }
            }
        }
        return out;
    }
    if (typeof val === 'string' && val.trim() !== '') {
        // Supports JSON "[[0.44,0.38],[0.56,0.38]]" or shorthand "0.44,0.38;0.56,0.38"
        const trimmed = val.trim();
        if (trimmed.startsWith('[')) {
            try {
                return resolveEyeAnchors(JSON.parse(trimmed));
            } catch {
                // fall through to semicolon parser
            }
        }
        const pairs = trimmed.split(';');
        for (let i = 0; i < pairs.length; i++) {
            const parts = pairs[i].split(',');
            if (parts.length >= 2) {
                const x = Number(parts[0].trim());
                const y = Number(parts[1].trim());
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    out.push([clamp01(x), clamp01(y)]);
                }
            }
        }
    }
    return out;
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
    return clamp01(0.5 + Math.sign(offset) * ((Math.abs(offset) - deadzone) / (1 - 2 * deadzone)));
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
    const rawPreset = resolveString(options.preset, 'auto').toLowerCase();
    const preset: MotionScrubPreset =
        rawPreset === 'gaze' || rawPreset === 'product' || rawPreset === 'scroll' ? rawPreset : 'auto';

    const isGaze = preset === 'gaze';
    const isProduct = preset === 'product';
    const isScrollPreset = preset === 'scroll';

    const defaultTrigger: MotionScrubTrigger = isScrollPreset ? 'scroll' : 'cursor';
    const rawTrigger = resolveString(options.trigger, defaultTrigger).toLowerCase();
    const trigger: MotionScrubTrigger =
        rawTrigger === 'scroll' || rawTrigger === 'both' || rawTrigger === 'drag' ? rawTrigger : 'cursor';

    const cols = Math.max(1, Math.round(resolveNumber(options.cols, 1)));
    const rows = Math.max(1, Math.round(resolveNumber(options.rows, 1)));
    const defaultAxis: MotionScrubAxis = cols > 1 && rows > 1 ? 'xy' : 'x';
    const rawAxis = resolveString(options.axis, defaultAxis).toLowerCase();
    const axis: MotionScrubAxis = rawAxis === 'y' || rawAxis === 'xy' ? rawAxis : 'x';

    const rawMode = resolveString(options.mode, 'auto').toLowerCase();
    const mode: MotionScrubMode =
        rawMode === 'atlas' || rawMode === 'video' || rawMode === 'sprite' ? rawMode : 'auto';

    const rawTrack = resolveString(options.trackTarget, isProduct && trigger === 'drag' ? 'element' : 'window').toLowerCase();
    const trackTarget: MotionScrubTrackTarget = rawTrack === 'element' ? 'element' : 'window';

    const rawFit = resolveString(options.fit, 'contain').toLowerCase();
    const fit: ImageFitMode = rawFit === 'cover' ? 'cover' : 'contain';

    const rawPos = resolveString(options.position, isGaze ? 'bottom' : 'center').toLowerCase();
    const position: ImagePosition =
        rawPos === 'top' || rawPos === 'bottom' ? rawPos : 'center';

    const spriteDefaultCount = cols * rows > 1 ? cols * rows : 48;
    const dampingVal = clamp(
        resolveOptionalNumber(options.damping) ?? resolveOptionalNumber(options.smoothing) ?? (isGaze ? 12 : 10),
        1,
        40
    );

    const biomechDefault = trigger !== 'scroll' && !isScrollPreset;
    const biomech = resolveBoolean(options.biomech, biomechDefault);
    const defaultEyeStiff = isGaze ? 21 : isProduct ? 14 : clamp(dampingVal * 1.45, 10, 26);
    const defaultHeadStiff = isGaze ? 7.5 : isProduct ? 8.5 : clamp(dampingVal * 0.72, 5, 16);
    const defaultHeadDamp = isGaze ? 0.98 : 0.96;
    const defaultTorsoLag = isGaze ? 0.14 : 0.0;
    const defaultIdleLife = isGaze;
    const defaultWarp = isGaze ? 0.55 : isProduct ? 0.22 : (axis === 'xy' ? 0.36 : 0.0);
    const defaultDeadzone = isGaze ? 0.03 : 0;
    const defaultTouch: MotionScrubTouchFallback = isGaze ? 'idle' : 'track';

    const rawReturnDelay = resolveOptionalNumber(options.returnDelay) ?? resolveOptionalNumber(options.idleTimeout) ?? 0;

    return {
        preset,
        videoSrc: resolveString(options.videoSrc) || resolveString(options.src),
        spriteSrc: resolveString(options.spriteSrc),
        frames: resolveFrames(options.frames ?? options.sources),
        blinkSrc: resolveString(options.blinkSrc),
        poster: resolveString(options.poster),
        cols,
        rows,
        frameCount: clamp(Math.round(resolveNumber(options.frameCount, spriteDefaultCount)), 2, 180),
        mode,
        trigger,
        axis,
        trackTarget,
        sensitivity: clamp(resolveNumber(options.sensitivity, 1.0), 0.1, 4.0),
        damping: dampingVal,
        deadzone: clamp(resolveNumber(options.deadzone, defaultDeadzone), 0, 0.45),
        zones: resolveZones(options.zones),
        touchFallback: resolveString(options.touchFallback, defaultTouch).toLowerCase() === 'idle' ? 'idle' : 'track',
        biomech,
        eyeStiffness: clamp(resolveNumber(options.eyeStiffness, defaultEyeStiff), 4, 42),
        eyeDamping: 0.85,
        headStiffness: clamp(resolveNumber(options.headStiffness, defaultHeadStiff), 2, 28),
        headDamping: clamp(resolveNumber(options.headDamping, defaultHeadDamp), 0.45, 1.35),
        torsoLag: clamp(resolveNumber(options.torsoLag, defaultTorsoLag), 0, 0.4),
        maxYaw: clamp(resolveNumber(options.maxYaw, 1.0), 0.2, 1.5),
        maxPitch: clamp(resolveNumber(options.maxPitch, isGaze ? 0.85 : 1.0), 0.2, 1.5),
        softLimit: clamp(resolveNumber(options.softLimit, 1.35), 0, 3.0),
        idleLife: resolveBoolean(options.idleLife, defaultIdleLife),
        breathingAmp: clamp(resolveNumber(options.breathingAmp, 0.008), 0, 0.03),
        microSaccade: clamp(resolveNumber(options.microSaccade, 0.014), 0, 0.05),
        perspectiveWarp: clamp(resolveNumber(options.perspectiveWarp, defaultWarp), 0, 1.2),
        eyeAnchors: resolveEyeAnchors(options.eyeAnchors),
        cornealGlint: clamp(resolveNumber(options.cornealGlint, 0.65), 0, 1.0),
        idlePosition: clamp01(resolveNumber(options.idlePosition, 0.5)),
        idleTimeout: Math.max(0, rawReturnDelay),
        returnToIdle: resolveBoolean(options.returnToIdle, trigger !== 'drag'),
        wrap: resolveBoolean(options.wrap, false),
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

function computeFittedRect(
    srcW: number,
    srcH: number,
    dstW: number,
    dstH: number,
    fit: ImageFitMode,
    position: ImagePosition
): { dx: number; dy: number; drawW: number; drawH: number } {
    const scale = fit === 'cover' ? Math.max(dstW / srcW, dstH / srcH) : Math.min(dstW / srcW, dstH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (dstW - drawW) * 0.5;
    let dy = (dstH - drawH) * 0.5;
    if (position === 'top') dy = 0;
    else if (position === 'bottom') dy = dstH - drawH;
    return { dx, dy, drawW, drawH };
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
): { dx: number; dy: number; drawW: number; drawH: number } {
    if (sw <= 0 || sh <= 0 || dstW <= 0 || dstH <= 0) {
        return { dx: 0, dy: 0, drawW: 0, drawH: 0 };
    }
    const r = computeFittedRect(sw, sh, dstW, dstH, fit, position);
    ctx.drawImage(source, sx, sy, sw, sh, r.dx, r.dy, r.drawW, r.drawH);
    return r;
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
    const maxDist = 441.67295593;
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
            if (greenExcess > 0) {
                const spillMask = clamp01(greenExcess / Math.max(18, kg * 0.25));
                g = Math.round(g - greenExcess * (0.68 + 0.32 * spillMask));
                data[i + 1] = g;
            }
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

/**
 * Universal Motion Scrub & 120Hz Biomechanical Gaze Engine:
 * - Works universally for Humans / 3D Characters (Luna-grade eye+head+torso dual-spring gaze),
 *   360° Products (turntable drag/hover/scroll), and Scroll Storytelling.
 * - Fixed-timestep 120Hz symplectic Euler coupled oscillators + Donders'/Listing's tanh soft limits
 * - Idle 0.25Hz respiration, Ornstein-Uhlenbeck microsaccades, Poisson asymmetric blink (optional blinkSrc),
 *   Fresnel corneal catchlight (optional eyeAnchors), and [data-fx-prop] floating depth buoyancy.
 * - Zero getBoundingClientRect() during pointermove + smart idle throttling / 0% off-screen CPU sleep.
 */
export const motionScrubEffect: FXPlugin = {
    name: 'motion-scrub',
    mount(el, initialOptions) {
        const origPosition = el.style.position;
        const origOverflow = el.style.overflow;
        const origTouchAction = el.style.touchAction;

        if (typeof window !== 'undefined' && getComputedStyle(el).position === 'static') {
            el.style.position = 'relative';
        }
        el.style.overflow = el.style.overflow || 'hidden';

        let cfg = parseConfig(initialOptions);

        const syncTouchAction = () => {
            if (origTouchAction) return;
            el.style.touchAction = cfg.trigger === 'drag' ? 'pan-y' : '';
        };
        syncTouchAction();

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

        // Coupled 120Hz Biomechanical State (normalized [-1, 1] for X/Y, [0, 1] for 1D scrub)
        const initX = (cfg.idlePosition - 0.5) * 2;
        const initY = 0;

        let curProgress = cfg.idlePosition;
        let velProgress = 0;
        let targetProgress = cfg.idlePosition;

        let targetX = initX;
        let targetY = initY;
        let eyeX = initX;
        let eyeY = initY;
        let eyeVx = 0;
        let eyeVy = 0;
        let headX = initX;
        let headY = initY;
        let headVx = 0;
        let headVy = 0;
        let torsoX = initX;
        let torsoVx = 0;

        // Ornstein-Uhlenbeck microsaccades + Respiration + Asymmetric Poisson Blink
        let lifeTime = 0;
        let physicsAccum = 0;
        let ouX = 0;
        let ouY = 0;
        let nextMicroFlickAt = 1.6;
        let breathVal = 0;
        let blinkAmount = 0;
        let blinkPhase = -1; // -1 = waiting, >=0 = elapsed seconds in blink
        let nextBlinkWait = 3.2;
        let prngState = 0x9e3779b9 ^ ((el.clientWidth || 317) * 2654435761);

        const rand01 = (): number => {
            prngState = (prngState + 0x6d2b79f5) | 0;
            let t = Math.imul(prngState ^ (prngState >>> 15), 1 | prngState);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const randGaussApprox = (): number => (rand01() + rand01() + rand01() - 1.5) * 1.15;

        let cursorX = 0.5;
        let cursorY = 0.5;
        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragStartProgress = cfg.idlePosition;
        let dragStartTargetX = initX;
        let dragStartTargetY = initY;
        let dragLockedAxis: 'none' | 'h' | 'v' = 'none';

        let isMotionActive = false;
        let isPaused = false;
        let isDestroyed = false;
        let wake: (() => void) | null = null;
        let idleTimer: number | null = null;
        let loadGeneration = 0;

        // Cached layout geometry (zero getBoundingClientRect() during pointermove!)
        let cachedRect: DOMRect | null = null;
        const refreshRect = () => {
            cachedRect = el.getBoundingClientRect();
        };
        refreshRect();

        // Layered Floating Depth Props ([data-fx-prop])
        let props: PropMeta[] = [];
        const scanProps = () => {
            // Restore any removed props first
            for (let i = 0; i < props.length; i++) {
                props[i].el.style.transform = props[i].origTransform;
                props[i].el.style.willChange = props[i].origWillChange;
            }
            const nodes = Array.from(el.querySelectorAll<HTMLElement>('[data-fx-prop]'));
            props = nodes.map((node, i) => {
                const depth = clamp(resolveNumber(node.getAttribute('data-depth'), 0.6), -1.5, 1.5);
                const floatAmp = clamp(resolveNumber(node.getAttribute('data-float'), 8), 0, 40);
                const wakeAmp = clamp(resolveNumber(node.getAttribute('data-wake'), 14), 0, 60);
                const origTransform = node.style.transform;
                const origWillChange = node.style.willChange;
                node.style.willChange = 'transform';
                return {
                    el: node,
                    depth,
                    floatAmp,
                    wakeAmp,
                    phase: i * 2.3999632297, // golden angle so props never bob in unison
                    freq: 0.72 + (i % 4) * 0.14,
                    origTransform,
                    origWillChange,
                };
            });
        };
        scanProps();

        // Media state
        let activeMode: 'atlas' | 'sprite' | 'frames' | 'video' = 'atlas';
        let cachedFrames: Array<CachedFrame | null> = [];
        let blinkFrame: CachedFrame | null = null;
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
        let canvasSizeDirty = true;
        let rowBufA: HTMLCanvasElement | null = null;
        let rowCtxA: CanvasRenderingContext2D | null = null;
        let rowBufB: HTMLCanvasElement | null = null;
        let rowCtxB: CanvasRenderingContext2D | null = null;
        let compBuf: HTMLCanvasElement | null = null;
        let compCtx: CanvasRenderingContext2D | null = null;

        const syncScratchSize = (w: number, h: number) => {
            const ensure = (
                buf: HTMLCanvasElement | null,
                c: CanvasRenderingContext2D | null
            ): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
                const nb = buf || document.createElement('canvas');
                if (nb.width !== w || nb.height !== h) {
                    nb.width = w;
                    nb.height = h;
                }
                const nc = c || nb.getContext('2d', { alpha: true }) || nb.getContext('2d');
                return [nb, nc];
            };
            [rowBufA, rowCtxA] = ensure(rowBufA, rowCtxA);
            [rowBufB, rowCtxB] = ensure(rowBufB, rowCtxB);
            [compBuf, compCtx] = ensure(compBuf, compCtx);
        };

        /**
         * Corneal tear-film Fresnel specular catchlight (n = 1.376).
         * Rendered ONLY when explicit eyeAnchors are supplied by the developer.
         */
        const drawCornealGlint = (
            targetCtx: CanvasRenderingContext2D,
            rect: { dx: number; dy: number; drawW: number; drawH: number },
            viewX: number,
            viewY: number
        ) => {
            if (!cfg.eyeAnchors.length || cfg.cornealGlint <= 0.01 || blinkAmount > 0.72) return;
            if (rect.drawW <= 4 || rect.drawH <= 4) return;

            const blinkFade = 1 - clamp01(blinkAmount / 0.72);
            const viewMag = Math.min(1, Math.hypot(viewX, viewY) * 0.75);
            const cosTheta = Math.sqrt(Math.max(0.05, 1 - viewMag * viewMag * 0.65));
            const fresnel = CORNEAL_F0 + (1 - CORNEAL_F0) * Math.pow(1 - cosTheta, 5);
            const alpha = clamp(cfg.cornealGlint * (0.45 + 0.9 * fresnel) * blinkFade, 0, 0.85);
            const glintR = clamp(Math.min(rect.drawW, rect.drawH) * 0.011, 2.0, 9.0);

            targetCtx.save();
            targetCtx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < cfg.eyeAnchors.length; i++) {
                const [ax, ay] = cfg.eyeAnchors[i];
                const gx = rect.dx + (ax + viewX * 0.0085) * rect.drawW;
                const gy = rect.dy + (ay + viewY * 0.0065) * rect.drawH;
                const grad = targetCtx.createRadialGradient(gx, gy, 0, gx, gy, glintR);
                grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
                grad.addColorStop(0.42, `rgba(232, 245, 255, ${(alpha * 0.45).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                targetCtx.fillStyle = grad;
                targetCtx.beginPath();
                targetCtx.arc(gx, gy, glintR, 0, Math.PI * 2);
                targetCtx.fill();
            }
            targetCtx.restore();
        };

        /**
         * Continuous 2.5D Perspective + Breathing + Torso Counter-Lag Bridge.
         * Smoothly bridges discrete frames at 60-120fps so even 3x3 grids feel organic and fluid.
         */
        const drawPerspective25D = (
            targetCtx: CanvasRenderingContext2D,
            src: CanvasImageSource,
            sw: number,
            sh: number,
            headYaw: number,
            headPitch: number,
            torsoYaw: number,
            breath: number,
            warpStrength: number,
            clearFirst = true,
            alpha = 1
        ): { dx: number; dy: number; drawW: number; drawH: number } => {
            if (sw <= 0 || sh <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
                return { dx: 0, dy: 0, drawW: 0, drawH: 0 };
            }

            const p = headPitch * clamp(warpStrength, 0, 1.2);
            const yw = headYaw * clamp(warpStrength, 0, 1.2);
            const bAmp = cfg.idleLife ? breath * cfg.breathingAmp : 0;
            const torsoShift = torsoYaw * cfg.torsoLag * 0.022 * canvasWidth;

            const needsWarp = Math.abs(p) >= 0.002 || Math.abs(yw) >= 0.002 || Math.abs(bAmp) >= 0.0002 || Math.abs(torsoShift) >= 0.25;

            if (clearFirst) {
                targetCtx.clearRect(0, 0, canvasWidth, canvasHeight);
            }
            targetCtx.globalAlpha = alpha;

            if (!needsWarp) {
                const r = drawFitted(targetCtx, src, sw, sh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                targetCtx.globalAlpha = 1;
                return r;
            }

            const baseScale =
                cfg.fit === 'cover'
                    ? Math.max(canvasWidth / sw, canvasHeight / sh)
                    : Math.min(canvasWidth / sw, canvasHeight / sh);
            const pivotY = 0.42;
            const maxSpan = Math.max(pivotY, 1 - pivotY);
            const minZ = Math.max(0.82, 1 - Math.abs(p) * 0.16 * maxSpan);
            const overscan = cfg.fit === 'cover' ? (1 / minZ) * (1 + (Math.abs(p) + Math.abs(yw)) * 0.055) : 1;

            const dw = sw * baseScale * overscan * (1 + bAmp * 0.35);
            const dh = sh * baseScale * overscan * (1 + bAmp * 0.85);

            const panY = -p * 0.022 * canvasHeight - bAmp * 0.38 * dh;
            const panX = -yw * 0.016 * canvasWidth - torsoShift;

            let baseDy = (canvasHeight - dh) * 0.5 + panY;
            if (cfg.position === 'top') baseDy = cfg.fit === 'cover' ? Math.min(0, panY) : panY;
            else if (cfg.position === 'bottom') {
                baseDy = cfg.fit === 'cover' ? Math.max(canvasHeight - dh, canvasHeight - dh + panY) : canvasHeight - dh + panY;
            }
            const baseDx = (canvasWidth - dw) * 0.5 + panX;

            if (Math.abs(p) < 0.002 && Math.abs(yw) < 0.015) {
                targetCtx.drawImage(src, 0, 0, sw, sh, baseDx, baseDy, dw, dh);
                targetCtx.globalAlpha = 1;
                return { dx: baseDx, dy: baseDy, drawW: dw, drawH: dh };
            }

            const STRIPS = 24;
            const warpY = (t: number) => {
                const u = t - pivotY;
                return t + p * 0.042 * (u * u - 0.14);
            };

            for (let i = 0; i < STRIPS; i++) {
                const t0 = i / STRIPS;
                const t1 = (i + 1) / STRIPS;
                const tm = (t0 + t1) * 0.5;
                const u = tm - pivotY;
                const z = clamp(1 + p * u * 0.16, 0.82, 1.2);
                const stripW = dw * z;
                // Subtle neck/head shear: upper head leans slightly into gaze while shoulders stay anchored
                const headLean = Math.max(0, 1 - tm * 1.15) * yw * 0.018 * dw;
                const stripX = (canvasWidth - stripW) * 0.5 + panX + headLean;
                const y0 = baseDy + warpY(t0) * dh;
                const y1 = baseDy + warpY(t1) * dh;
                const stripH = Math.max(1, y1 - y0 + 0.75);
                targetCtx.drawImage(src, 0, t0 * sh, sw, sh / STRIPS, stripX, y0, stripW, stripH);
            }
            targetCtx.globalAlpha = 1;
            return { dx: baseDx, dy: baseDy, drawW: dw, drawH: dh };
        };

        const updateFloatingProps = () => {
            if (!props.length) return;
            if (isReducedMotion) {
                for (let i = 0; i < props.length; i++) {
                    props[i].el.style.transform = props[i].origTransform;
                }
                return;
            }
            const wakeX = eyeX - headX;
            const wakeY = eyeY - headY;
            for (let i = 0; i < props.length; i++) {
                const pr = props[i];
                const ph = lifeTime * pr.freq + pr.phase;
                const buoyY = Math.sin(ph) * pr.floatAmp;
                const buoyX = Math.cos(ph * 0.73) * pr.floatAmp * 0.45;
                const px = -headX * pr.depth * 26 + wakeX * pr.depth * pr.wakeAmp + buoyX;
                const py = -headY * pr.depth * 20 + wakeY * pr.depth * pr.wakeAmp + buoyY;
                const rot = Math.sin(ph * 0.85) * 3.2 * Math.sign(pr.depth || 1) + headX * pr.depth * 3.5;
                pr.el.style.transform = `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
            }
        };

        const clearIdleTimer = () => {
            if (idleTimer !== null) {
                window.clearTimeout(idleTimer);
                idleTimer = null;
            }
        };

        const scheduleIdleReturn = () => {
            clearIdleTimer();
            if (!cfg.returnToIdle || cfg.idleTimeout <= 0 || cfg.trigger === 'scroll' || cfg.trigger === 'drag') return;
            idleTimer = window.setTimeout(() => {
                idleTimer = null;
                if (isDestroyed || isReducedMotion) return;
                targetProgress = cfg.idlePosition;
                targetX = (cfg.idlePosition - 0.5) * 2;
                targetY = 0;
                isMotionActive = true;
                if (!isPaused) wake?.();
            }, cfg.idleTimeout);
        };

        const closeBitmap = (f: CachedFrame | null) => {
            if (f && 'close' in f && typeof f.close === 'function') {
                try {
                    f.close();
                } catch {
                    // ignore already closed ImageBitmap
                }
            }
        };

        const releaseFrames = () => {
            for (let i = 0; i < cachedFrames.length; i++) {
                closeBitmap(cachedFrames[i]);
            }
            cachedFrames = [];
            closeBitmap(blinkFrame);
            blinkFrame = null;
            spriteImage = null;
            mediaReady = false;
            lastDrawnFrame = -1;
        };

        const syncCanvasSize = (force = false) => {
            if (!force && !canvasSizeDirty) return;
            canvasSizeDirty = false;
            refreshRect();
            const rect = cachedRect || el.getBoundingClientRect();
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
            const detail: MotionScrubProgressDetail = {
                progress,
                progressY: clamp01(eyeY * 0.5 + 0.5),
                frame,
                totalFrames,
                ready: mediaReady,
                mode: activeMode,
                eyeX,
                eyeY,
                headX,
                headY,
                blink: blinkAmount,
            };
            cfg.onProgress?.(detail);
            el.dispatchEvent(
                new CustomEvent('fluxfx:scrub', {
                    bubbles: true,
                    detail,
                })
            );
        };

        const drawFrameWithOptics = (
            src: CanvasImageSource,
            sw: number,
            sh: number,
            warpStrength: number
        ) => {
            if (!ctx) return;
            const effEyeX = clamp(eyeX + (cfg.idleLife ? ouX : 0), -1, 1);
            const effEyeY = clamp(eyeY + (cfg.idleLife ? ouY : 0), -1, 1);
            const rect = drawPerspective25D(ctx, src, sw, sh, headX, headY, torsoX, breathVal, warpStrength, true, 1);

            if (blinkFrame && blinkAmount > 0.015) {
                const bw = 'width' in blinkFrame ? blinkFrame.width : 0;
                const bh = 'height' in blinkFrame ? blinkFrame.height : 0;
                if (bw > 0 && bh > 0) {
                    drawPerspective25D(
                        ctx,
                        blinkFrame,
                        bw,
                        bh,
                        headX,
                        headY,
                        torsoX,
                        breathVal,
                        warpStrength,
                        false,
                        clamp01(blinkAmount)
                    );
                }
            }

            drawCornealGlint(ctx, rect, effEyeX, effEyeY);
        };

        const renderProgress = (progress: number, force = false) => {
            const p = cfg.wrap ? wrap01(progress) : clamp01(progress);
            updateFloatingProps();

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

            const normEyeX = clamp01((eyeX + (cfg.idleLife ? ouX : 0)) * 0.5 + 0.5);
            const normEyeY = clamp01((eyeY + (cfg.idleLife ? ouY : 0)) * 0.5 + 0.5);

            if (activeMode === 'sprite' && cachedFrames.length > 0) {
                const isGrid2D = cfg.axis === 'xy' && cfg.cols > 1 && cfg.rows > 1;

                if (isGrid2D) {
                    const fx = normEyeX * (cfg.cols - 1);
                    const fy = normEyeY * (cfg.rows - 1);
                    const c0 = Math.floor(fx);
                    const r0 = Math.floor(fy);
                    const c1 = Math.min(cfg.cols - 1, c0 + 1);
                    const r1 = Math.min(cfg.rows - 1, r0 + 1);
                    const tx = smoothstep01(fx - c0);
                    const ty = smoothstep01(fy - r0);

                    const nearestIdx = Math.round(fy) * cfg.cols + Math.round(fx);
                    const baseFrame = cachedFrames[nearestIdx] ?? findNearestFrame(nearestIdx);
                    if (!baseFrame) return;

                    const fw = 'width' in baseFrame ? baseFrame.width : 0;
                    const fh = 'height' in baseFrame ? baseFrame.height : 0;

                    if (!cfg.crossfade || (tx <= 0.015 && ty <= 0.015)) {
                        drawFrameWithOptics(baseFrame, fw, fh, cfg.perspectiveWarp);
                    } else {
                        syncScratchSize(canvasWidth, canvasHeight);
                        if (!rowBufA || !rowCtxA || !rowBufB || !rowCtxB || !compBuf || !compCtx) return;

                        const f00 = cachedFrames[r0 * cfg.cols + c0] ?? baseFrame;
                        const f10 = cachedFrames[r0 * cfg.cols + c1] ?? baseFrame;
                        const f01 = cachedFrames[r1 * cfg.cols + c0] ?? baseFrame;
                        const f11 = cachedFrames[r1 * cfg.cols + c1] ?? baseFrame;

                        const drawPair = (tc: CanvasRenderingContext2D, a: CachedFrame, b: CachedFrame, f: number) => {
                            tc.clearRect(0, 0, canvasWidth, canvasHeight);
                            tc.globalAlpha = 1;
                            drawFitted(tc, a, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                            if (b !== a && f > 0.015) {
                                tc.globalAlpha = f;
                                drawFitted(tc, b, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                                tc.globalAlpha = 1;
                            }
                        };

                        drawPair(rowCtxA, f00, f10, tx);
                        if (r1 !== r0 && ty > 0.015) {
                            drawPair(rowCtxB, f01, f11, tx);
                            compCtx.clearRect(0, 0, canvasWidth, canvasHeight);
                            compCtx.globalAlpha = 1;
                            compCtx.drawImage(rowBufA, 0, 0);
                            compCtx.globalAlpha = ty;
                            compCtx.drawImage(rowBufB, 0, 0);
                            compCtx.globalAlpha = 1;
                        } else {
                            compCtx.clearRect(0, 0, canvasWidth, canvasHeight);
                            compCtx.globalAlpha = 1;
                            compCtx.drawImage(rowBufA, 0, 0);
                        }
                        drawFrameWithOptics(compBuf, canvasWidth, canvasHeight, cfg.perspectiveWarp);
                    }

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
                const needsContinuousRedraw = cfg.perspectiveWarp > 0.01 || cfg.idleLife || cfg.eyeAnchors.length > 0;
                if (!cfg.crossfade && !needsContinuousRedraw && !force && nearestIdx === lastDrawnFrame) return;

                const f0 = cachedFrames[nearestIdx] ?? findNearestFrame(nearestIdx);
                if (!f0) return;
                const fw = 'width' in f0 ? f0.width : 0;
                const fh = 'height' in f0 ? f0.height : 0;

                if (!cfg.crossfade) {
                    drawFrameWithOptics(f0, fw, fh, cfg.perspectiveWarp);
                } else {
                    syncScratchSize(canvasWidth, canvasHeight);
                    if (compBuf && compCtx) {
                        const frameA = cachedFrames[i0] ?? f0;
                        const frameB = cachedFrames[i1] ?? f0;
                        compCtx.clearRect(0, 0, canvasWidth, canvasHeight);
                        compCtx.globalAlpha = 1;
                        drawFitted(compCtx, frameA, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                        if (i1 !== i0 && frac > 0.01) {
                            compCtx.globalAlpha = frac;
                            drawFitted(compCtx, frameB, fw, fh, canvasWidth, canvasHeight, cfg.fit, cfg.position);
                            compCtx.globalAlpha = 1;
                        }
                        drawFrameWithOptics(compBuf, canvasWidth, canvasHeight, cfg.perspectiveWarp);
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
                const useContinuous = cfg.perspectiveWarp > 0.01 || cfg.axis === 'xy' || cfg.idleLife || cfg.eyeAnchors.length > 0;
                if (!useContinuous && !force && frameIdx === lastDrawnFrame) return;
                const frame = findNearestFrame(frameIdx);
                if (frame) {
                    const fw = 'width' in frame ? frame.width : 0;
                    const fh = 'height' in frame ? frame.height : 0;
                    const warp = cfg.perspectiveWarp > 0 ? cfg.perspectiveWarp : (cfg.axis === 'xy' ? 0.72 : 0);
                    drawFrameWithOptics(frame, fw, fh, warp);
                    if (force || frameIdx !== lastDrawnFrame) {
                        lastDrawnFrame = frameIdx;
                        emitProgress(p, frameIdx, total);
                    }
                    return;
                }
            }

            if (posterImage && posterImage.complete && posterImage.naturalWidth > 0) {
                drawFrameWithOptics(posterImage, posterImage.naturalWidth, posterImage.naturalHeight, cfg.perspectiveWarp);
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

        const loadOptionalBlink = (gen: number) => {
            if (!cfg.blinkSrc) return;
            const bImg = new Image();
            bImg.crossOrigin = 'anonymous';
            bImg.onload = async () => {
                if (gen !== loadGeneration || isDestroyed) return;
                const f = await captureFrameToCache(bImg, bImg.naturalWidth, bImg.naturalHeight);
                if (gen !== loadGeneration || isDestroyed) {
                    closeBitmap(f);
                    return;
                }
                blinkFrame = f;
            };
            bImg.src = cfg.blinkSrc;
        };

        const loadMedia = async () => {
            const gen = ++loadGeneration;
            releaseFrames();
            canvas.style.display = 'block';
            canvas.style.mixBlendMode = cfg.blendMode;
            videoEl.style.display = 'none';
            videoEl.style.mixBlendMode = cfg.blendMode;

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

            loadOptionalBlink(gen);

            // 1. Sprite sheet mode (3x3, 5x5, 7x7, or 1D strip) -> pre-sliced keyed GPU ImageBitmaps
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
                                    closeBitmap(tile);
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
                                        closeBitmap(frame);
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

            // 3. Video source mode (auto -> ImageBitmap frame atlas with instant live video fallback)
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

            if (cfg.mode === 'video' || !corsAllowed) {
                activeMode = 'video';
                canvas.style.display = 'none';
                videoEl.style.display = 'block';
                mediaReady = true;
                renderProgress(curProgress, true);
                return;
            }

            activeMode = 'atlas';
            const total = cfg.frameCount;
            cachedFrames = new Array(total).fill(null);

            const { start, span } = getEffectiveWindow(videoDuration);
            const idleIdx = clamp(Math.round(curProgress * (total - 1)), 0, total - 1);
            const indices: number[] = [idleIdx];
            for (let i = 0; i < total; i++) {
                if (i !== idleIdx) indices.push(i);
            }

            for (const i of indices) {
                if (gen !== loadGeneration || isDestroyed) return;
                const t = clamp(start + (i / Math.max(1, total - 1)) * span, 0, Math.max(0, videoDuration - 0.002));
                const seekOk =
                    Math.abs(videoEl.currentTime - t) < 0.002
                        ? true
                        : await new Promise<boolean>((resolve) => {
                              let settled = false;
                              const finish = (ok: boolean) => {
                                  if (settled) return;
                                  settled = true;
                                  window.clearTimeout(timer);
                                  videoEl.removeEventListener('seeked', onSeeked);
                                  videoEl.removeEventListener('error', onFail);
                                  videoEl.removeEventListener('abort', onFail);
                                  resolve(ok);
                              };
                              const onSeeked = () => finish(true);
                              const onFail = () => finish(false);
                              const timer = window.setTimeout(() => finish(false), 3000);
                              videoEl.addEventListener('seeked', onSeeked, { once: true });
                              videoEl.addEventListener('error', onFail, { once: true });
                              videoEl.addEventListener('abort', onFail, { once: true });
                              videoEl.currentTime = t;
                          });
                if (!seekOk || gen !== loadGeneration || isDestroyed) return;

                try {
                    const frame = await captureFrameToCache(videoEl, videoEl.videoWidth, videoEl.videoHeight);
                    if (gen !== loadGeneration || isDestroyed) {
                        closeBitmap(frame);
                        return;
                    }
                    cachedFrames[i] = frame;
                    mediaReady = true;
                    if (i === idleIdx || i === Math.round(curProgress * (total - 1))) {
                        renderProgress(curProgress, true);
                    }
                } catch {
                    for (let k = 0; k < cachedFrames.length; k++) closeBitmap(cachedFrames[k]);
                    cachedFrames = [];
                    activeMode = 'video';
                    canvas.style.display = 'none';
                    videoEl.style.display = 'block';
                    mediaReady = true;
                    renderProgress(curProgress, true);
                    return;
                }

                await new Promise((r) => setTimeout(r, 0));
            }

            if (gen === loadGeneration && !isDestroyed) {
                videoEl.removeAttribute('src');
                videoEl.load();
                renderProgress(curProgress, true);
            }
        };

        const applyAxisMapping = (raw01: number, maxAmp: number): number => {
            const centered = (raw01 - 0.5) * 2 * cfg.sensitivity;
            const directed = cfg.invert ? -centered : centered;
            const saturated = softSaturate(directed, cfg.softLimit) * maxAmp;
            return cfg.clamp ? clamp(saturated, -1, 1) : saturated;
        };

        const computeElementScrollProgress = (): number => {
            if (typeof window === 'undefined') return 0.5;
            const rect = el.getBoundingClientRect();
            cachedRect = rect;
            const vh = window.innerHeight || document.documentElement.clientHeight || 800;
            const totalTravel = vh + rect.height;
            if (totalTravel <= 0) return 0.5;
            return clamp01((vh - rect.top) / totalTravel);
        };

        const computeTargetFromInputs = (scrollFrac?: number): number => {
            if (cfg.trigger !== 'scroll') {
                targetX = applyAxisMapping(cursorX, cfg.maxYaw);
                targetY = applyAxisMapping(cursorY, cfg.maxPitch);
            }

            let signedVal = 0;
            if (cfg.axis === 'x') signedVal = targetX;
            else if (cfg.axis === 'y') signedVal = targetY;
            else signedVal = targetX * 0.65 + targetY * 0.35;

            const cursorNorm = clamp01(signedVal * 0.5 + 0.5);

            if (cfg.trigger === 'cursor' || cfg.trigger === 'drag') {
                return cursorNorm;
            }
            const rawScroll = scrollFrac ?? computeElementScrollProgress();
            const scrollCentered = (rawScroll - 0.5) * cfg.sensitivity + 0.5;
            const scrollDir = cfg.invert ? 1 - scrollCentered : scrollCentered;
            const scrollNorm = cfg.clamp ? clamp01(scrollDir) : scrollDir;
            if (cfg.trigger === 'scroll') return scrollNorm;
            return clamp01(cursorNorm * 0.5 + scrollNorm * 0.5);
        };

        const onPointerDown = (e: PointerEvent) => {
            if (isPaused || isReducedMotion || cfg.trigger !== 'drag') return;
            refreshRect();
            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            dragStartProgress = targetProgress;
            dragStartTargetX = targetX;
            dragStartTargetY = targetY;
            dragLockedAxis = 'none';
            el.style.cursor = 'grabbing';
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion || cfg.trigger === 'scroll') return;

            if (cfg.trigger === 'drag') {
                if (!isDragging) return;
                const dx = e.clientX - dragStartX;
                const dy = e.clientY - dragStartY;
                if (dragLockedAxis === 'none') {
                    if (Math.hypot(dx, dy) < 6) return;
                    dragLockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
                }
                // Respect native mobile vertical scroll unless dragging in vertical/xy axis
                if (dragLockedAxis === 'v' && cfg.axis === 'x') {
                    isDragging = false;
                    el.style.cursor = 'grab';
                    return;
                }
                const rect = cachedRect || el.getBoundingClientRect();
                const spanW = Math.max(160, rect.width || 400);
                const spanH = Math.max(160, rect.height || 400);
                const sign = cfg.invert ? -1 : 1;
                const deltaX = (dx / spanW) * cfg.sensitivity * sign;
                const deltaY = (dy / spanH) * cfg.sensitivity * sign;

                const nextP = dragStartProgress + (cfg.axis === 'y' ? deltaY : deltaX);
                targetProgress = cfg.wrap ? nextP : clamp01(nextP);
                targetX = clamp(dragStartTargetX + deltaX * 2, -1, 1);
                targetY = clamp(dragStartTargetY + deltaY * 2, -1, 1);
                isMotionActive = true;
                wake?.();
                return;
            }

            if (cfg.touchFallback === 'idle' && (e.pointerType === 'touch' || coarsePointerQuery?.matches)) return;

            const rect = cachedRect || el.getBoundingClientRect();
            if (cfg.trackTarget === 'element') {
                if (rect.width <= 0 || rect.height <= 0) return;
                cursorX = (e.clientX - rect.left) / rect.width;
                cursorY = (e.clientY - rect.top) / rect.height;
            } else {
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
            isMotionActive = true;
            scheduleIdleReturn();
            wake?.();
        };

        const onPointerUp = () => {
            if (!isDragging) return;
            isDragging = false;
            dragLockedAxis = 'none';
            el.style.cursor = cfg.trigger === 'drag' ? 'grab' : '';
        };

        const onPointerLeave = () => {
            if (isReducedMotion || !cfg.returnToIdle || cfg.trigger === 'scroll' || cfg.trigger === 'drag') return;
            clearIdleTimer();
            targetProgress = cfg.idlePosition;
            targetX = (cfg.idlePosition - 0.5) * 2;
            targetY = 0;
            isMotionActive = true;
            if (!isPaused) wake?.();
        };

        const onScroll = () => {
            refreshRect();
            if (isPaused || isReducedMotion || cfg.trigger === 'cursor' || cfg.trigger === 'drag') return;
            targetProgress = computeTargetFromInputs(computeElementScrollProgress());
            isMotionActive = true;
            wake?.();
        };

        const onResize = () => {
            canvasSizeDirty = true;
            syncCanvasSize(true);
            renderProgress(curProgress, true);
        };

        const handleReducedMotionChange = (e: MediaQueryListEvent) => {
            const next = cfg.respectReducedMotion && e.matches;
            if (isReducedMotion === next) return;
            isReducedMotion = next;
            if (isReducedMotion) {
                clearIdleTimer();
                curProgress = cfg.idlePosition;
                velProgress = 0;
                targetProgress = cfg.idlePosition;
                const restX = (cfg.idlePosition - 0.5) * 2;
                targetX = restX;
                targetY = 0;
                eyeX = restX;
                eyeY = 0;
                eyeVx = 0;
                eyeVy = 0;
                headX = restX;
                headY = 0;
                headVx = 0;
                headVy = 0;
                torsoX = restX;
                torsoVx = 0;
                breathVal = 0;
                blinkAmount = 0;
                isMotionActive = false;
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

        let currentPointerScope: HTMLElement | Window = cfg.trackTarget === 'element' || cfg.trigger === 'drag' ? el : window;
        const bindPointers = () => {
            el.style.cursor = cfg.trigger === 'drag' ? 'grab' : '';
            el.addEventListener('pointerdown', onPointerDown, { passive: true });
            currentPointerScope = cfg.trackTarget === 'element' && cfg.trigger !== 'drag' ? el : window;
            currentPointerScope.addEventListener('pointermove', onPointerMove as EventListener, { passive: true });
            window.addEventListener('pointerup', onPointerUp, { passive: true });
            window.addEventListener('pointercancel', onPointerUp, { passive: true });
            if (cfg.trackTarget === 'element') {
                el.addEventListener('pointerleave', onPointerLeave, { passive: true });
            } else {
                document.addEventListener('pointerleave', onPointerLeave, { passive: true });
            }
        };
        const unbindPointers = () => {
            el.style.cursor = '';
            el.removeEventListener('pointerdown', onPointerDown);
            currentPointerScope.removeEventListener('pointermove', onPointerMove as EventListener);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerUp);
            el.removeEventListener('pointerleave', onPointerLeave);
            document.removeEventListener('pointerleave', onPointerLeave);
        };
        bindPointers();
        window.addEventListener('scroll', onScroll, { passive: true });

        if (cfg.trigger === 'scroll' || cfg.trigger === 'both') {
            curProgress = computeTargetFromInputs(computeElementScrollProgress());
            targetProgress = curProgress;
        }

        void loadMedia();

        /**
         * Fixed-timestep 120Hz symplectic Euler coupled biomechanical step:
         * Fast Eye Saccade Spring -> Critically Damped Head/Neck Spring -> Torso Counter-Lag
         */
        const stepPhysics = (frameDt: number) => {
            const clampedDt = clamp(frameDt, 0.001, 0.05);

            if (!cfg.biomech) {
                [curProgress, velProgress] = stepCriticallyDampedSpring(curProgress, velProgress, targetProgress, cfg.damping, clampedDt);
                [eyeX, eyeVx] = stepCriticallyDampedSpring(eyeX, eyeVx, targetX, cfg.damping, clampedDt);
                [eyeY, eyeVy] = stepCriticallyDampedSpring(eyeY, eyeVy, targetY, cfg.damping * 0.85, clampedDt);
                headX = eyeX;
                headY = eyeY;
                headVx = eyeVx;
                headVy = eyeVy;
                torsoX = headX;
                torsoVx = 0;
                lifeTime += clampedDt;
                return;
            }

            physicsAccum = Math.min(physicsAccum + clampedDt, SUB_DT * MAX_SUBSTEPS);
            const wEye = cfg.eyeStiffness;
            const zEye = cfg.eyeDamping;
            const wHead = cfg.headStiffness;
            const zHead = cfg.headDamping;
            const wTorso = 3.8;
            const zTorso = 1.0;

            let steps = 0;
            while (physicsAccum >= SUB_DT && steps < MAX_SUBSTEPS) {
                physicsAccum -= SUB_DT;
                steps++;
                lifeTime += SUB_DT;

                // 1. Fast low-inertia Eye / Frame Saccade Oscillator
                const aEyeX = wEye * wEye * (targetX - eyeX) - 2 * zEye * wEye * eyeVx;
                const aEyeY = wEye * wEye * (targetY - eyeY) - 2 * zEye * wEye * eyeVy;
                eyeVx += aEyeX * SUB_DT;
                eyeVy += aEyeY * SUB_DT;
                eyeX += eyeVx * SUB_DT;
                eyeY += eyeVy * SUB_DT;

                // 1D Scrub Progress coupled to eye stiffness (supports infinite wrap for 360 products)
                const aProg = wEye * wEye * (targetProgress - curProgress) - 2 * zEye * wEye * velProgress;
                velProgress += aProg * SUB_DT;
                curProgress += velProgress * SUB_DT;

                // 2. Heavy Head / Neck Spring coupled to Eye State
                const aHeadX = wHead * wHead * (eyeX - headX) - 2 * zHead * wHead * headVx;
                const aHeadY = wHead * wHead * (eyeY - headY) - 2 * zHead * wHead * headVy;
                headVx += aHeadX * SUB_DT;
                headVy += aHeadY * SUB_DT;
                headX += headVx * SUB_DT;
                headY += headVy * SUB_DT;

                // 3. Subtle Torso / Shoulder Counter-Lag coupled to Head
                const aTorsoX = wTorso * wTorso * (headX - torsoX) - 2 * zTorso * wTorso * torsoVx;
                torsoVx += aTorsoX * SUB_DT;
                torsoX += torsoVx * SUB_DT;

                // 4. Idle Living Kinematics (0.25Hz respiration + OU microsaccades + Poisson asymmetric blink)
                if (cfg.idleLife) {
                    const bPhase = lifeTime * Math.PI * 2 * 0.25;
                    breathVal = (Math.sin(bPhase) + 0.24 * Math.sin(bPhase * 2 - 0.85)) / 1.24;

                    // Mean-reverting Ornstein-Uhlenbeck microsaccade drift (never wanders off target)
                    const sigma = cfg.microSaccade * 2.2;
                    const sqrtDt = 0.091287; // sqrt(1/120)
                    ouX += (-2.8 * ouX) * SUB_DT + sigma * sqrtDt * randGaussApprox();
                    ouY += (-2.8 * ouY) * SUB_DT + sigma * 0.7 * sqrtDt * randGaussApprox();
                    if (lifeTime >= nextMicroFlickAt && !isMotionActive) {
                        ouX = clamp(ouX + randGaussApprox() * cfg.microSaccade, -0.05, 0.05);
                        ouY = clamp(ouY + randGaussApprox() * cfg.microSaccade * 0.65, -0.035, 0.035);
                        nextMicroFlickAt = lifeTime + 1.1 + rand01() * 1.9;
                    }

                    // Poisson-timed asymmetric blink (70ms fast close, 140ms elastic open)
                    if (blinkFrame) {
                        if (blinkPhase < 0) {
                            nextBlinkWait -= SUB_DT;
                            if (nextBlinkWait <= 0) {
                                blinkPhase = 0;
                            }
                        } else {
                            blinkPhase += SUB_DT;
                            if (blinkPhase < 0.07) {
                                const u = blinkPhase / 0.07;
                                blinkAmount = u * u;
                            } else if (blinkPhase < 0.21) {
                                const u = (blinkPhase - 0.07) / 0.14;
                                blinkAmount = Math.pow(1 - u, 2.4);
                            } else {
                                blinkAmount = 0;
                                blinkPhase = -1;
                                const u = Math.max(0.01, rand01());
                                nextBlinkWait = clamp(-Math.log(u) * 3.8, 2.2, 6.5);
                            }
                        }
                    } else {
                        blinkAmount = 0;
                    }
                } else {
                    breathVal = 0;
                    ouX = 0;
                    ouY = 0;
                    blinkAmount = 0;
                }
            }
        };

        const hasAmbientLife = () => (cfg.idleLife || props.length > 0) && !isReducedMotion;

        return {
            update(time, delta) {
                if (isPaused || isReducedMotion) return;
                if (!isMotionActive && !hasAmbientLife()) return;

                stepPhysics(delta);

                const settled =
                    !isDragging &&
                    Math.abs(targetProgress - curProgress) < 0.0005 &&
                    Math.abs(targetX - eyeX) < 0.0008 &&
                    Math.abs(targetY - eyeY) < 0.0008 &&
                    Math.abs(eyeX - headX) < 0.0008 &&
                    Math.abs(eyeY - headY) < 0.0008 &&
                    Math.abs(headX - torsoX) < 0.001 &&
                    Math.abs(velProgress) < 0.002 &&
                    Math.abs(eyeVx) < 0.003 &&
                    Math.abs(headVx) < 0.003;

                if (settled) {
                    curProgress = targetProgress;
                    eyeX = targetX;
                    eyeY = targetY;
                    headX = targetX;
                    headY = targetY;
                    torsoX = targetX;
                    velProgress = 0;
                    eyeVx = 0;
                    eyeVy = 0;
                    headVx = 0;
                    headVy = 0;
                    torsoVx = 0;
                    isMotionActive = false;
                }

                // Smart battery discipline: active motion runs at targetFps (or native 60-120fps);
                // pure idle breathing/props throttle cleanly to ~28fps to save >55% GPU!
                const effectiveFps = isMotionActive ? cfg.targetFps : (cfg.targetFps > 0 ? Math.min(cfg.targetFps, 28) : 28);
                if (effectiveFps > 0) {
                    const minStepSec = 1 / effectiveFps;
                    if (time - lastRenderTime < minStepSec * 0.92) return;
                }
                lastRenderTime = time;
                renderProgress(curProgress);
            },
            setOptions(nextOptions) {
                const prev = cfg;
                cfg = parseConfig(nextOptions);
                syncTouchAction();
                canvas.style.mixBlendMode = cfg.blendMode;
                videoEl.style.mixBlendMode = cfg.blendMode;

                const scopeChanged = prev.trackTarget !== cfg.trackTarget || prev.trigger !== cfg.trigger;
                if (scopeChanged) {
                    unbindPointers();
                    bindPointers();
                }

                scanProps();

                const mediaChanged =
                    prev.videoSrc !== cfg.videoSrc ||
                    prev.spriteSrc !== cfg.spriteSrc ||
                    prev.blinkSrc !== cfg.blinkSrc ||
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
                    isMotionActive = true;
                }
                wake?.();
            },
            resize: onResize,
            isIdle() {
                if (isPaused || isReducedMotion) return true;
                return !isMotionActive && !hasAmbientLife();
            },
            onWake(cb) {
                wake = cb;
            },
            pause() {
                isPaused = true;
            },
            resume() {
                isPaused = false;
                if ((isMotionActive || hasAmbientLife()) && !isReducedMotion) wake?.();
            },
            destroy() {
                isDestroyed = true;
                loadGeneration++;
                wake = null;
                isMotionActive = false;
                clearIdleTimer();
                releaseFrames();
                for (let i = 0; i < props.length; i++) {
                    props[i].el.style.transform = props[i].origTransform;
                    props[i].el.style.willChange = props[i].origWillChange;
                }
                props = [];
                resizeObserver?.disconnect();
                resizeObserver = null;
                if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
                }
                unbindPointers();
                window.removeEventListener('scroll', onScroll);
                videoEl.removeEventListener('seeked', onVideoSeekedForLiveMode);
                videoEl.removeAttribute('src');
                videoEl.load();
                videoEl.remove();
                canvas.remove();
                rowBufA = null;
                rowCtxA = null;
                rowBufB = null;
                rowCtxB = null;
                compBuf = null;
                compCtx = null;
                el.style.position = origPosition;
                el.style.overflow = origOverflow;
                el.style.touchAction = origTouchAction;
            },
        };
    },
};
