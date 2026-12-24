export type QualityLevel = 'low' | 'medium' | 'high';

export type ThemeMode = 'auto' | 'light' | 'dark';

export type LayerMode = 'background' | 'overlay';

export type PrismShape = 'prism' | 'torus' | 'orb';

export type PendulumAnchor =
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'center-left'
    | 'center'
    | 'center-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right';

export type DeviceTarget = 'all' | 'desktop' | 'mobile' | 'tablet';

export type DevicePreset = DeviceTarget;

export type DeviceTargetList = DevicePreset | Array<Exclude<DevicePreset, 'all'>>;

export type ImageFitMode = 'cover' | 'contain';

export type ImagePosition = 'center' | 'top' | 'bottom';

export type MotionScrubTrigger = 'cursor' | 'scroll' | 'both';

export type MotionScrubAxis = 'x' | 'y' | 'xy';

export type MotionScrubMode = 'auto' | 'atlas' | 'video' | 'sprite';

export type MotionScrubTrackTarget = 'window' | 'element';

export type GazeAvatarTouchFallback = 'idle' | 'track';

export type UniformValue =
    | number
    | [number, number]
    | [number, number, number]
    | [number, number, number, number]
    | Float32Array;

export interface DeviceOptions {
    /** Target device classes: 'all' | 'desktop' | 'tablet' | 'mobile' or comma/array combo (default: 'all') */
    devices?: DeviceTargetList | string;
    /** Optional custom CSS media query string (e.g. '(min-width: 900px) and (pointer: fine)') */
    media?: string;
}

export interface PerformanceOptions {
    /** Enable adaptive DPR scaling when FPS drops (default: true) */
    dynamicResolution?: boolean;
    /** Minimum DPR floor (default based on quality) */
    minDpr?: number;
    /** Maximum DPR cap (default based on quality) */
    maxDpr?: number;
    /** Run WebGL2 on a background thread via OffscreenCanvas (default: true) */
    offscreen?: boolean;
    /** Automatically pause rendering when scrolled out of view (default: true) */
    pauseWhenHidden?: boolean;
    /** Render a static frame & stop loop when OS Reduce Motion is enabled (default: true) */
    respectReducedMotion?: boolean;
    /** Track container scroll progress (uScroll) and velocity (uScrollVel) (default: false) */
    trackScroll?: boolean;
    /** Target specific device class: 'all' | 'desktop' | 'mobile' | 'tablet' (default: 'all') */
    device?: DeviceTarget;
    /** Minimum viewport width in px required to mount/run the effect */
    minWidth?: number;
    /** Maximum viewport width in px allowed to mount/run the effect */
    maxWidth?: number;
    /** Shortcut: disable effect cleanly on mobile viewports (< mobileBreakpoint) */
    disableOnMobile?: boolean;
    /** Shortcut: disable effect cleanly on desktop viewports (>= mobileBreakpoint) */
    disableOnDesktop?: boolean;
    /** Viewport breakpoint in px separating mobile vs desktop (default: 768) */
    mobileBreakpoint?: number;
}


export interface FXInstance {
    readonly isWebGL?: boolean;
    update?: (time: number, delta: number) => void;
    /** Hot-update options/uniforms without destroying & remounting WebGL context */
    setOptions?: (options: FXOptions) => void;
    resize?: () => void;
    pause?: () => void;
    resume?: () => void;
    /** Optional: returns true when the effect is settled/idle and needs no ticks */
    isIdle?: () => boolean;
    /** Optional: Engine registers a wake callback so an idle effect can restart the ticker */
    onWake?: (wake: () => void) => void;
    destroy: () => void;
}
export interface FXPlugin {
    name: string;
    mount: (el: HTMLElement, options: FXOptions) => FXInstance;
}

export type TickCallback = (timeSec: number, deltaSec: number, now: number) => void;



export interface PendulumSlide {
    q?: string;
    a?: string;
    qNode?: Node;
    aNode?: Node;
    qClass?: string;
    aClass?: string;
    qBg?: string;
    aBg?: string;
    qColor?: string;
    aColor?: string;
}

export interface PendulumBadgeConfig {
    text?: string;
    src?: string;
    alt?: string;
    className?: string;
}

export interface PendulumOptions {
    slides?: Iterable<PendulumSlide>;
    badge?: string | PendulumBadgeConfig;
    badgeImage?: string;
    badgeAlt?: string;
    badgeSize?: number;
    ropeWidth?: number;
    ropeColor?: string;
    pivotX?: number;
    pivotY?: number;
    ropeLength?: number;
    gravity?: number;
    damping?: number;
    autoSwing?: boolean;
    draggable?: boolean;
    cycleOnSwing?: boolean;
    clipBoth?: boolean;
    allowHtml?: boolean;
    onSlideChange?: (slide: PendulumSlide, index: number, side: 'base' | 'reveal') => void;
}

export interface CardStackOptions {
    /** Sticky top offset in px (default: 72 / stickyTop alias) */
    topOffset?: number;
    /** Stepped vertical peek per covered card in px (default: 14 / offsetStep alias) */
    peekOffset?: number;
    /** Scale reduction per depth level */
    scaleStep?: number;
    /** Minimum scale floor for deeply covered cards (default: 0.86) */
    minScale?: number;
    /** Subtle brightness dimming step per depth level */
    dimStep?: number;
    /** Smoothly damp depth transitions on scroll */
    smooth?: boolean;
    /** Optional CSS selector for an external nav bar */
    nav?: string;
    /** Hide nav before entering and after exiting the card stack section */
    autoHideNav?: boolean;
    /** Callback fired when the topmost locked card changes */
    onActiveChange?: (index: number, card: HTMLElement) => void;
}

export interface CardRevealOptions {
    /** Reveal spring speed multiplier (default: 1.0) */
    speed?: number;
    /** Subtle zoom scale for optional [data-fx-reveal-media] on reveal (default: 1.05) */
    mediaScale?: number;
    /** Fade hidden CTA block opacity during slide (default: true) */
    fadeHidden?: boolean;
    /** Interaction mode: 'auto' (hover desktop, tap touch) | 'hover' | 'click' (default: 'auto') */
    trigger?: 'auto' | 'hover' | 'click';
}

export interface BrushRevealOptions {
    /** Reveal interaction mode: 'dissolve' | 'blob' | 'split' */
    mode?: 'dissolve' | 'blob' | 'split';
    /** Foreground image URL (or use child <img data-fx-top>) */
    topSrc?: string;
    /** Underlying revealed image URL (or use child <img data-fx-bottom>) */
    bottomSrc?: string;
    /** Normalized brush radius */
    radius?: number;
    /** Trail healing speed */
    heal?: number;
    /** Organic speckle/flaking intensity */
    grain?: number;
    /** Edge feather softness */
    softness?: number;
    /** Subtle pointer parallax shift on layers */
    parallax?: number;
    /** Automatic initial brush sweep */
    autoPeek?: boolean;
    /** Show hairline seam divider in 'split' mode */
    divider?: boolean;
    /** Hex color of the split divider hairline */
    dividerColor?: string;
    onReady?: () => void;
}

export interface MotionScrubProgressDetail {
    progress: number;
    progressY?: number;
    frame: number;
    totalFrames: number;
    ready: boolean;
    mode: string;
}

export interface FXOptions
    extends DeviceOptions,
        PerformanceOptions,
        PendulumOptions,
        CardStackOptions,
        Omit<CardRevealOptions, 'trigger'>,
        Omit<BrushRevealOptions, 'onReady' | 'parallax' | 'mode'> {
    speed?: number;
    quality?: QualityLevel;
    bgColor?: string;
    colors?: string | [string, string, string] | string[];
    theme?: ThemeMode;
    lightColors?: string | [string, string, string] | string[];
    darkColors?: string | [string, string, string] | string[];
    scrollColors?: string[] | Array<[string, string]>;
    layer?: LayerMode;
    preserveBg?: boolean;
    adaptToSurface?: boolean;
    overlayOpacity?: number;
    color1?: string;
    color2?: string;
    color3?: string;
    color?: string;
    strokeColor?: string;
    glareColor?: string;
    badgeBg?: string;
    badgeColor?: string;
    badgeRadius?: number | string;
    interactive?: boolean;
    maxTilt?: number;
    /** Pendulum pivot position on the target element. */
    anchor?: PendulumAnchor;
    /** Pendulum pivot-to-center distance in CSS pixels; defaults to half the target height. */
    length?: number;
    /** Gravitational acceleration in CSS pixels per second squared. */
    gravity?: number;
    /** Maximum pendulum deflection in degrees. */
    maxAngle?: number;
    /** Initial deflection in degrees. */
    initialAngle?: number;
    scale?: number;
    perspective?: number;
    glare?: boolean;
    strength?: number;
    shape?: PrismShape;
    depth?: number;
    gloss?: number;
    distortion?: number;
    baseImage?: string;
    revealImage?: string;
    image?: string;
    fit?: ImageFitMode;
    position?: ImagePosition;
    softness?: number;
    edgeNoise?: number;
    edgeGlow?: number;
    ambient?: boolean;
    clickReveal?: boolean;
    activeIndex?: number;
    focused?: boolean;
    wrap?: boolean;
    spread?: number;
    depthScale?: number;
    curve?: number;
    parallax?: boolean | number;
    focusOffsetX?: number;
    focusScale?: number;
    spotRadius?: number;
    spotIntensity?: number;
    spotPosition?: [number, number] | 'center' | 'left' | 'right';
    onChange?: (detail: { index: number; focused: boolean; total?: number; element: HTMLElement | null }) => void;
    videoSrc?: string;
    src?: string;
    spriteSrc?: string;
    frames?: string | string[];
    /** Alias for `frames` used by GazeAvatar. */
    sources?: string | string[];
    poster?: string;
    cols?: number;
    rows?: number;
    frameCount?: number;
    mode?: MotionScrubMode | 'dissolve' | 'blob' | 'split' | 'dots';
    trigger?: MotionScrubTrigger | 'auto' | 'hover' | 'click' | 'load' | 'visible';
    axis?: MotionScrubAxis;
    trackTarget?: MotionScrubTrackTarget;
    sensitivity?: number;
    damping?: number;
    /** Optional center deadzone for cursor input, normalized from 0 to 0.45. */
    deadzone?: number;
    /** Normalized progress stops (0-1), one stop per source/frame. */
    zones?: number[];
    /** GazeAvatar alias for damping. */
    smoothing?: number;
    /** On coarse-pointer devices, keep the avatar at idle or allow pointer tracking. */
    touchFallback?: GazeAvatarTouchFallback;
    idlePosition?: number;
    idleTimeout?: number;
    returnToIdle?: boolean;
    invert?: boolean;
    clamp?: boolean;
    startOffset?: number;
    endOffset?: number;
    chromaKey?: string;
    chromaTolerance?: number;
    chromaSoftness?: number;
    crossfade?: boolean;
    targetFps?: number;
    tileInset?: number;
    maxCacheWidth?: number;
    blendMode?: string;
    onProgress?: (detail: {
        progress: number;
        frame: number;
        totalFrames: number;
        ready: boolean;
        mode: string;
    }) => void;
    pathSelector?: string;
    startOffsetPx?: number;
    endOffsetPx?: number;
    offsetTop?: number;
    offsetBottom?: number;
    once?: boolean;
    onWaypoint?: (detail: { element: HTMLElement; index: number; progress: number }) => void;
    cardSelector?: string;
    tabSelector?: string;
    stickyTop?: number;
    offsetStep?: number;
    scaleStep?: number;
    opacityStep?: number;
    baseSrc?: string;
    revealSrc?: string;
    depthMap?: string;
    topSrc?: string;
    bottomSrc?: string;
    depthSrc?: string;
    /** Optional permanent paper tint */
    paperColor?: string;
    /** Optional permanent shadow tint */
    shadowColor?: string;
    fiberWidth?: number;
    edgeRoughness?: number;
    shadowStrength?: number;
    /** Mask healing speed (auto-refill). Persistent: true keeps tears forever. */
    heal?: number;
    persistent?: boolean;
    dissipation?: number;
    /** Alias for tearRadius */
    radius?: number;
    tearRadius?: number;
    resetOnDoubleClick?: boolean;
    [key: string]: unknown;
}
