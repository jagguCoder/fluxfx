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

export type MotionScrubTrigger = 'cursor' | 'scroll' | 'both' | 'drag';

export type MotionScrubAxis = 'x' | 'y' | 'xy';

export type MotionScrubMode = 'auto' | 'atlas' | 'video' | 'sprite';

export type MotionScrubPreset = 'auto' | 'gaze' | 'product' | 'scroll';

export type MotionScrubTrackTarget = 'window' | 'element';

export type MotionScrubTouchFallback = 'idle' | 'track';

export type FaceReactEmotionState = 'neutral' | 'hurt' | 'angry' | 'shy' | 'happy' | (string & {});

export type FaceReactDeformMode = 'pinch' | 'squish' | 'auto';

export interface FaceReactCustomZone {
    name: string;
    x: number;
    y: number;
    r?: number;
    gesture?: 'poke' | 'hover' | 'rub' | 'pinch';
    state: FaceReactEmotionState;
    deform?: 'squish' | 'pinch' | 'none';
    duration?: number;
    color?: string;
}

export interface FaceReactEmotionDetail {
    state: FaceReactEmotionState;
    pain: number;
    anger: number;
    shy: number;
    happy: number;
    pull: number;
    pulledSide: 'left' | 'right' | 'none';
    talking: number;
    affinity: number;
    locked: boolean;
    customState: string;
}

export interface FaceReactGestureDetail {
    gesture: 'pinch' | 'release' | 'poke' | 'pat' | 'lipsHover' | 'customZone';
    zone?: string;
    state: FaceReactEmotionState;
    intensity: number;
}

export type FaceReactZoneInput = [number, number, number?] | { x: number; y: number; r?: number } | string;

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

export type DeferMode = 'auto' | 'idle' | 'visible' | 'hydration' | false;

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
    /**
     * LCP-zero-impact deferred mount strategy (default: 'auto').
     * - 'auto': defers above-the-fold mounts until hydration + first paint settle, and defers below-the-fold mounts until visible in viewport.
     * - 'hydration': waits for hydration & first paint settle + idle before mounting.
     * - 'idle': waits for requestIdleCallback (or setTimeout fallback).
     * - 'visible': waits strictly until element intersects viewport.
     * - false: mounts synchronously (opt-out).
     */
    defer?: DeferMode;
    /** Shorthand opt-out for deferred mounting (equivalent to defer: false) */
    eager?: boolean;
    /** Max idle timeout in ms before a deferred mount executes (default: 180) */
    deferTimeout?: number;
    /** Enable dual-state progressive layering (canvas overlays smoothly after uBaseTexReady; default: true) */
    progressive?: boolean;
    /** Automatically expose configured texture URLs to <link rel="preload" as="image"> hints (default: true) */
    preload?: boolean;
    /** Mark primary texture as high-priority LCP candidate (fetchpriority="high"; default: false) */
    priority?: boolean;
    /** Render a native SSR fallback <img> / unclipped slotA in React wrappers (default: true) */
    nativeFallback?: boolean;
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
    badgeBg?: string;
    badgeColor?: string;
    badgeRadius?: number | string;
    ropeWidth?: number;
    ropeColor?: string;
    /** Cord visual stroke pattern: 'solid' | 'dashed' | 'dotted' (default: 'solid') */
    ropeStyle?: 'solid' | 'dashed' | 'dotted';
    /** Subtle braided-cord bowing factor during fast swings (0 = rigid rod, default: 0.6) */
    ropeFlex?: number;
    /** Subtle dark contrast halo behind the SVG cord for visibility on light backgrounds (default: true) */
    ropeHalo?: boolean;
    /** Double-pendulum eyelet lag/follow-through on the hanging badge (0 = rigid, default: 0.45) */
    badgeInertia?: number;
    /** World-space moving studio drop-shadow that shifts with swing angle without spinning (default: true) */
    dynamicShadow?: boolean;
    /** Subtle overhead studio specular light glint gliding across the badge face (default: true) */
    badgeGlint?: boolean;
    /** Custom swing half-angle in degrees (overrides auto width calculation when set) */
    maxAngle?: number;
    pivotX?: number;
    pivotY?: number;
    ropeLength?: number;
    gravity?: number;
    damping?: number;
    autoSwing?: boolean;
    /** Pause auto-swing while pointer hovers the stage so visitors can read or click CTAs comfortably */
    pauseOnHover?: boolean;
    draggable?: boolean;
    /** Allow horizontal drag anywhere on the stage (axis-locked so vertical mobile scroll stays native; default: true) */
    stageDrag?: boolean;
    /** Initial resting side: 'left' (Side A), 'center' (50/50 split — ideal for Before/After), or 'right' (Side B) */
    startSide?: 'left' | 'center' | 'right';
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
    eyeX?: number;
    eyeY?: number;
    headX?: number;
    headY?: number;
    blink?: number;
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
    onChange?: (detail: { index: number; focused: boolean; total?: number; element: HTMLElement | null }) => void;
    videoSrc?: string;
    src?: string;
    spriteSrc?: string;
    frames?: string | string[];
    /** Alias for `frames`. */
    sources?: string | string[];
    /** Optional closed-eyes frame URL for authentic Poisson asymmetric blink (70ms close / 140ms open). */
    blinkSrc?: string;
    poster?: string;
    cols?: number;
    rows?: number;
    frameCount?: number;
    mode?: MotionScrubMode | 'dissolve' | 'blob' | 'split' | 'dots';
    /** Universal Motion Scrub preset: 'auto' | 'gaze' | 'product' | 'scroll' */
    preset?: MotionScrubPreset;
    trigger?: MotionScrubTrigger | 'auto' | 'hover' | 'click' | 'drag' | 'press' | 'load' | 'visible';
    /** Optional pre-torn corner teaser amount (0-1) for fracture-surface-reveal. */
    initialTear?: number;
    axis?: MotionScrubAxis;
    trackTarget?: MotionScrubTrackTarget;
    sensitivity?: number;
    damping?: number;
    /** Optional center deadzone for cursor input, normalized from 0 to 0.45. */
    deadzone?: number;
    /** Normalized progress stops (0-1), one stop per source/frame. */
    zones?: number[];
    /** Alias for damping. */
    smoothing?: number;
    /** On coarse-pointer devices, keep the subject at idle or allow touch tracking. */
    touchFallback?: MotionScrubTouchFallback;
    /** Enable coupled 120Hz dual-spring eye/head/torso biomechanics. */
    biomech?: boolean;
    /** Eye/frame saccade natural frequency in rad/s (default: 21 in gaze preset). */
    eyeStiffness?: number;
    /** Head/neck lag natural frequency in rad/s (default: 7.5 in gaze preset). */
    headStiffness?: number;
    /** Head/neck damping ratio zeta (default: 0.98 critically damped). */
    headDamping?: number;
    /** Torso counter-lag weight transfer ratio 0-0.4 (default: 0.14 in gaze preset). */
    torsoLag?: number;
    /** Horizontal angle limit multiplier 0.2-1.5 (default: 1.0). */
    maxYaw?: number;
    /** Vertical angle limit multiplier 0.2-1.5 (default: 0.85). */
    maxPitch?: number;
    /** Hyperbolic soft joint limit steepness k for tanh(k*u)/tanh(k) (default: 1.35). */
    softLimit?: number;
    /** Enable 0.25Hz breathing + Ornstein-Uhlenbeck microsaccades + Poisson blink. */
    idleLife?: boolean;
    /** Breathing amplitude 0-0.03 (default: 0.008 when idleLife is on). */
    breathingAmp?: number;
    /** Stochastic microsaccade drift strength 0-0.05 (default: 0.014 when idleLife is on). */
    microSaccade?: number;
    /** Continuous 2.5D head perspective yaw/pitch bridge intensity 0-1.2. */
    perspectiveWarp?: number;
    /** Optional normalized eye coordinates [[x1,y1],[x2,y2]] for Fresnel corneal catchlight (n=1.376). */
    eyeAnchors?: Array<[number, number]> | string;
    /** Corneal catchlight intensity 0-1 (default: 0.65 when eyeAnchors are provided). */
    cornealGlint?: number;
    /** Alias for idleTimeout (ms before returning to idlePosition). */
    returnDelay?: number;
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
        eyeX?: number;
        eyeY?: number;
        headX?: number;
        headY?: number;
        blink?: number;
    }) => void;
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
    /** Mask healing speed (auto-refill). Persistent: true keeps tears/brush strokes forever. */
    heal?: number;
    persistent?: boolean;
    dissipation?: number;
    /** Alias for tearRadius */
    radius?: number;
    tearRadius?: number;
    resetOnDoubleClick?: boolean;
    /** Initial divider progress (0-1) in brush-reveal split mode */
    restProgress?: number;
    /** Show divider line in brush-reveal split mode */
    divider?: boolean;
    /** Hex color of divider line in brush-reveal split mode */
    dividerColor?: string;
    /** Auto-play initial discoverability brush stroke when entering viewport */
    autoPeek?: boolean;
    /** Face React expression image URLs (Level 2 optional multi-expression pack) */
    hurtSrc?: string;
    angrySrc?: string;
    shySrc?: string;
    happySrc?: string;
    /** Optional open-mouth speaking frame for AI Voice / Audio lip-sync */
    talkSrc?: string;
    /** Open map of unlimited custom named expression textures (e.g. { coverEyes: '/cover.png', thinking: '/think.png' }) */
    states?: Record<string, string>;
    /** Soft-body physics interaction mode: 'pinch' (stretch cheeks) | 'squish' (inward poke/plushie) | 'auto' (tap=squish, drag=pinch) */
    deformMode?: FaceReactDeformMode;
    /** Optional custom interactive hit zones (e.g. nose boop, ear hover, belly rub) */
    customZones?: FaceReactCustomZone[];
    /** Automatically switch state while any matching form input/element is focused (e.g. { 'input[type="password"]': 'shy' }) */
    watchFocus?: Record<string, FaceReactEmotionState>;
    /** Automatically switch state while pointer hovers any matching element (e.g. { '.cancel-btn': 'hurt', '.upgrade-btn': 'happy' }) */
    watchHover?: Record<string, FaceReactEmotionState>;
    /** Follow typing caret left-to-right across form inputs without enabling mouse hover wobble (true = tracks watchFocus inputs, or pass a CSS selector) */
    watchTyping?: boolean | string;
    /** Enable persistent mood memory & affinity meter (-1 angry to +1 adoring; default: false) */
    memory?: boolean;
    /** Optional CSS selector for an <audio> or <video> element to drive Web Audio lip-sync */
    audioSelector?: string;
    /** Normalized top-down face hit zones [x, y, radius?] */
    leftCheek?: FaceReactZoneInput;
    rightCheek?: FaceReactZoneInput;
    lips?: FaceReactZoneInput;
    headTop?: FaceReactZoneInput;
    /** Allow pinching/stretching anywhere on the portrait (default: true) */
    pinchAnywhere?: boolean;
    /** Cheek bounce spring stiffness rad/s (default: 24) */
    elasticity?: number;
    /** Max anatomical stretch distance in UV (default: 0.085) */
    pullLimit?: number;
    /** Soft-tissue Gaussian stretch radius (default: 0.145) */
    pinchRadius?: number;
    /** Pull ratio threshold that triggers pain & anger (default: 0.35) */
    painThreshold?: number;
    /** Seconds anger lingers after releasing a hard cheek pull (default: 2.6) */
    angerDuration?: number;
    /** Hex tint for procedural subsurface cheek blush (default: '#f56b84') */
    blushColor?: string;
    /** Procedural cheek blush intensity 0-1.5 (default: 0.95) */
    blushStrength?: number;
    /** Subtle head lean parallax toward cursor (default: 0 — rock-steady on hover; opt-in 0-2.0) */
    gazeStrength?: number;
    /** Blend expressions only across inner face core ('face' = zero hair ghosting) or entire frame ('full') */
    expressionMask?: 'face' | 'full';
    /** Show calibration hit-zone circles over the portrait (default: false) */
    debugZones?: boolean;
    /** Emotion state callback for face-react */
    onEmotion?: (detail: FaceReactEmotionDetail) => void;
    /** Tactile gesture callback for SFX / haptics hooks (pinch, poke, pat, release, customZone) */
    onGesture?: (detail: FaceReactGestureDetail) => void;
    [key: string]: unknown;
}
