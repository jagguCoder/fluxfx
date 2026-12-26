'use client';

import React, { useEffect, useRef } from 'react';
import {
    FluxFX,
    extractTexturePreloads,
    type DeferMode,
    type FXOptions,
    type FluxPreloadAsset,
} from '../index';
import type {
    DevicePreset,
    DeviceTarget,
    DeviceTargetList,
    FaceReactCustomZone,
    FaceReactDeformMode,
    FaceReactEmotionDetail,
    FaceReactEmotionState,
    FaceReactGestureDetail,
    FaceReactZoneInput,
    ImageFitMode,
    ImagePosition,
    LayerMode,
    MotionScrubAxis,
    MotionScrubMode,
    MotionScrubPreset,
    MotionScrubProgressDetail,
    MotionScrubTouchFallback,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
    PendulumAnchor,
    PendulumBadgeConfig,
    PendulumSlide,
    PrismShape,
    QualityLevel,
    ThemeMode,
} from '../core/types';

function shallowValuesEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!shallowValuesEqual(a[i], b[i])) return false;
        }
        return true;
    }
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
        const va = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        const vb = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
        if (va.length !== vb.length) return false;
        for (let i = 0; i < va.length; i++) {
            if (va[i] !== vb[i]) return false;
        }
        return true;
    }
    if (typeof a === 'object' && typeof b === 'object') {
        // Avoid walking DOM nodes / React elements (prevents circular traversal)
        if (
            (typeof Node !== 'undefined' && (a instanceof Node || b instanceof Node)) ||
            React.isValidElement(a) ||
            React.isValidElement(b)
        ) {
            return a === b;
        }
        const ka = Object.keys(a as Record<string, unknown>);
        const kb = Object.keys(b as Record<string, unknown>);
        if (ka.length !== kb.length) return false;
        for (let i = 0; i < ka.length; i++) {
            const k = ka[i];
            if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
            if (
                !shallowValuesEqual(
                    (a as Record<string, unknown>)[k],
                    (b as Record<string, unknown>)[k]
                )
            ) {
                return false;
            }
        }
        return true;
    }
    return false;
}

export { FluxFX, extractTexturePreloads };
export type { FluxPreloadAsset };

/**
 * Pre-discoverable SSR texture preload component.
 * Renders `<link rel="preload" as="image" ... />` tags (automatically hoisted to `<head>`
 * in React 19 / Next.js App Router) so the browser preload scanner fetches primary baseSrc
 * textures simultaneously with Critical CSS.
 */
export function FluxPreload({
    priority = true,
    ...options
}: Partial<FXOptions> & { priority?: boolean }) {
    const assets = extractTexturePreloads(options, priority);
    if (assets.length === 0) return null;
    return React.createElement(
        React.Fragment,
        null,
        ...assets.map((asset) =>
            React.createElement('link', {
                key: asset.href,
                rel: 'preload',
                as: 'image',
                href: asset.href,
                fetchPriority: asset.fetchpriority,
            })
        )
    );
}

function resolveObjectPosition(pos?: ImagePosition): string {
    if (pos === 'top') return 'center top';
    if (pos === 'bottom') return 'center bottom';
    return 'center center';
}

function renderSsrFallbackImg(
    src: string | undefined,
    fit: ImageFitMode,
    position: ImagePosition,
    priority?: boolean
): React.ReactElement | null {
    if (!src || !src.trim()) return null;
    return React.createElement('img', {
        'data-fx-lcp-fallback': 'true',
        src: src.trim(),
        alt: '',
        'aria-hidden': true,
        decoding: 'async',
        fetchPriority: priority ? 'high' : undefined,
        draggable: false,
        style: {
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: fit,
            objectPosition: resolveObjectPosition(position),
            pointerEvents: 'none',
            zIndex: 0,
            display: 'block',
        },
    });
}

function withRelativePosition(style?: React.CSSProperties): React.CSSProperties {
    if (style && style.position) return style;
    return { position: 'relative', ...style };
}

export function useFX<T extends HTMLElement = HTMLDivElement>(
    effect: string | string[],
    options: FXOptions = {},
    disabled = false
) {
    const ref = useRef<T | null>(null);
    const effectKey = Array.isArray(effect) ? effect.join(' ') : effect;

    const optionsRef = useRef<FXOptions>(options);
    optionsRef.current = options;

    const mountedRef = useRef(false);
    const lastAppliedRef = useRef<FXOptions | null>(null);

    // 1. Mount / Unmount only when effect names or disabled state change
    useEffect(() => {
        if (disabled || typeof window === 'undefined') return;
        const el = ref.current;
        if (!el || !effectKey.trim()) return;

        const initialOpts: FXOptions = { ...optionsRef.current };
        const names = effectKey.trim().split(/\s+/);

        const cleanups = names.map((name) => FluxFX.apply(el, name, initialOpts));
        mountedRef.current = true;
        lastAppliedRef.current = initialOpts;

        return () => {
            mountedRef.current = false;
            lastAppliedRef.current = null;
            cleanups.forEach((destroy) => destroy());
        };
    }, [effectKey, disabled]);

    // 2. Hot-update props (preserving callbacks, Float32Arrays, Iterables, and cleared keys)
    useEffect(() => {
        if (!mountedRef.current || disabled || typeof window === 'undefined') return;
        const prev = lastAppliedRef.current;
        if (prev && shallowValuesEqual(prev, options)) return;

        const el = ref.current;
        if (!el || !effectKey.trim()) return;

        const nextOpts: FXOptions = { ...options };
        // Explicitly carry undefined for keys removed since last render so Engine.update clears them
        if (prev) {
            for (const k of Object.keys(prev)) {
                if (!(k in nextOpts)) {
                    nextOpts[k] = undefined;
                }
            }
        }

        const names = effectKey.trim().split(/\s+/);
        names.forEach((name) => {
            FluxFX.update(el, name, nextOpts);
        });
        lastAppliedRef.current = { ...options };
    });

    return ref;
}

export interface DeviceTargetingProps {
    /** Target device class: 'all' | 'desktop' | 'mobile' | 'tablet' (default: 'all') */
    device?: DeviceTarget;
    /** Target device classes (comma/array): 'all' | 'desktop' | 'tablet' | 'mobile' */
    devices?: DeviceTargetList | string;
    /** Optional custom CSS media query string */
    media?: string;
    /** Minimum viewport width in px required to run effect */
    minWidth?: number;
    /** Maximum viewport width in px allowed to run effect */
    maxWidth?: number;
    /** Disable effect cleanly on mobile viewports (< mobileBreakpoint) */
    disableOnMobile?: boolean;
    /** Disable effect cleanly on desktop viewports (>= mobileBreakpoint) */
    disableOnDesktop?: boolean;
    /** Viewport breakpoint in px (default: 768) */
    mobileBreakpoint?: number;
    /** LCP-zero-impact deferred mount strategy (default: 'auto') */
    defer?: DeferMode;
    /** Opt-out of deferred mounting (mount synchronously inside useEffect) */
    eager?: boolean;
    /** Dual-state progressive overlay reveal after hydration & uBaseTexReady (default: true) */
    progressive?: boolean;
    /** Expose configured texture URLs to <link rel="preload" as="image"> (default: true) */
    preload?: boolean;
    /** Mark primary texture as high-priority LCP candidate (fetchpriority="high") */
    priority?: boolean;
    /** Render an instant native SSR fallback <img> or unclipped slotA at clock 0 (default: true) */
    nativeFallback?: boolean;
}

function splitDeviceProps<T extends DeviceTargetingProps>(props: T) {
    const {
        device,
        devices,
        media,
        minWidth,
        maxWidth,
        disableOnMobile,
        disableOnDesktop,
        mobileBreakpoint,
        defer,
        eager,
        progressive,
        preload,
        priority,
        nativeFallback,
        // Strip React 19 `ref` from domRest so external refs never overwrite useFX's internal ref
        ref: externalRef,
        ...domRest
    } = props as T & { ref?: React.Ref<HTMLElement> };
    return {
        deviceOpts: {
            device,
            devices,
            media,
            minWidth,
            maxWidth,
            disableOnMobile,
            disableOnDesktop,
            mobileBreakpoint,
            defer,
            eager,
            progressive,
            preload,
            priority,
            nativeFallback,
        },
        externalRef,
        domRest,
    };
}

function mergeRefs<T extends HTMLElement>(
    internalRef: React.MutableRefObject<T | null>,
    externalRef?: React.Ref<T>
): React.RefCallback<T> {
    return (node: T | null) => {
        internalRef.current = node;
        if (typeof externalRef === 'function') {
            externalRef(node);
        } else if (externalRef && typeof externalRef === 'object' && 'current' in externalRef) {
            (externalRef as React.MutableRefObject<T | null>).current = node;
        }
    };
}

export interface WebGLCommonProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    speed?: number;
    quality?: QualityLevel;
    colors?: string | string[];
    /** Backdrop color (hex/rgb), 'transparent', or omit for automatic light/dark theme surface */
    bgColor?: string;
    /** Theme adaptation mode: 'auto' | 'light' | 'dark' */
    theme?: ThemeMode;
    /** Optional explicit palette for light surfaces */
    lightColors?: string | string[];
    /** Optional explicit palette for dark surfaces */
    darkColors?: string | string[];
    /** Optional scroll-reactive color stops */
    scrollColors?: string[] | Array<[string, string]>;
    /** Track page scroll progress */
    trackScroll?: boolean;
    /** Render behind content ('background') or above cards with pointer-events: none ('overlay') */
    layer?: LayerMode;
    /** Keep underlying website/card background colors untouched */
    preserveBg?: boolean;
    /** Dynamically shift effect palette to contrast with hovered/touched card surfaces */
    adaptToSurface?: boolean;
    /** Opacity when layer='overlay' (default: 0.78) */
    overlayOpacity?: number;
    interactive?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export interface AuroraProps extends WebGLCommonProps {}

export function Aurora({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#4f46e5', '#06b6d4', '#ec4899'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: AuroraProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'aurora',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface LiquidMetalProps extends WebGLCommonProps {}

export function LiquidMetal({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#0f172a', '#94a3b8', '#38bdf8'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: LiquidMetalProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'liquid-metal',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface FluidProps extends WebGLCommonProps {
    /** How long trails stay visible: 0.90 (fast fade) to 0.995 (long ink trails) */
    dissipation?: number;
    /** Brush size of cursor splash (default: 0.0045) */
    radius?: number;
    /** Vorticity / swirl strength (default: 1.4) */
    swirl?: number;
}

export function Fluid({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#6366f1', '#06b6d4', '#f43f5e'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    dissipation = 0.975,
    radius = 0.0045,
    swirl = 1.4,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: FluidProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'fluid',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            dissipation,
            radius,
            swirl,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface TiltCardProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    maxTilt?: number;
    scale?: number;
    perspective?: number;
    glare?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function TiltCard({
    as = 'div',
    maxTilt = 12,
    scale = 1.03,
    perspective = 900,
    glare = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: TiltCardProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'tilt-3d',
        { maxTilt, scale, perspective, glare, respectReducedMotion, ...deviceOpts },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface PendulumProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    anchor?: PendulumAnchor;
    length?: number;
    gravity?: number;
    damping?: number;
    maxAngle?: number;
    initialAngle?: number;
    sensitivity?: number;
    speed?: number;
    interactive?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function Pendulum({
    as = 'div',
    anchor = 'top-center',
    length,
    gravity = 980,
    damping = 1.1,
    maxAngle = 35,
    initialAngle = 12,
    sensitivity = 4,
    speed = 1,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: PendulumProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'pendulum',
        {
            anchor,
            length,
            gravity,
            damping,
            maxAngle,
            initialAngle,
            sensitivity,
            speed,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface MagneticProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    strength?: number;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function Magnetic({
    as = 'div',
    strength = 0.35,
    respectReducedMotion = true,
    disabled = false,
    style,
    children,
    ...rest
}: MagneticProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'magnetic',
        { strength, respectReducedMotion, ...deviceOpts },
        disabled
    );

    return React.createElement(
        as,
        { ref, style: { display: 'inline-block', ...style }, ...domRest },
        children
    );
}

export interface InkProps extends WebGLCommonProps {
    /** Ink dispersion / fade retention: 0.92 to 0.996 (default: 0.982) */
    dissipation?: number;
    /** Brush radius for cursor ink strokes (default: 0.004) */
    radius?: number;
    /** Curl / tendril swirl intensity (default: 1.75) */
    curl?: number;
}

export function Ink({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#1e1b4b', '#0284c7', '#e11d48'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    dissipation = 0.982,
    radius = 0.004,
    curl = 1.75,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: InkProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'ink',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            dissipation,
            radius,
            curl,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface AetheriaProps extends WebGLCommonProps {
    /** Auto-detected from theme/bgColor luminance, or pass explicitly (0 = dark abyss, 1 = light water) */
    lightMode?: boolean | number;
    /** Pigment absorption/luminance strength (default: 1.45) */
    absorptionGain?: number;
    /** Ink trail retention (default: 0.978) */
    dissipation?: number;
    /** Brush radius (default: 0.0032) */
    radius?: number;
    /** Curl swirl intensity (default: 1.85) */
    curl?: number;
}

export function Aetheria({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#1e3a5f', '#2d3748', '#0284c7'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    lightMode,
    absorptionGain = 1.45,
    dissipation = 0.978,
    radius = 0.0032,
    curl = 1.85,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: AetheriaProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'aetheria',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            lightMode,
            absorptionGain,
            dissipation,
            radius,
            curl,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface Prism3DProps extends WebGLCommonProps {
    /** 3D SDF sculpture geometry: 'prism' | 'torus' | 'orb' (default: 'prism') */
    shape?: PrismShape;
    /** Camera zoom/depth scale (default: 1.0) */
    depth?: number;
    /** Specular & iridescent gloss intensity (default: 1.0) */
    gloss?: number;
    /** 3D surface twist/displacement strength (default: 0.35) */
    distortion?: number;
}

export function Prism3D({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#6366f1', '#06b6d4', '#f472b6'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    shape = 'prism',
    depth = 1.0,
    gloss = 1.0,
    distortion = 0.35,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: Prism3DProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'prism-3d',
        {
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            shape,
            depth,
            gloss,
            distortion,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface BrushRevealProps extends WebGLCommonProps {
    /** Reveal interaction mode: 'dissolve' | 'blob' | 'split' (multi-mode) */
    mode?: 'dissolve' | 'blob' | 'split';
    /** Default / front image URL (e.g. human portrait) */
    baseImage?: string;
    /** Hidden / revealed image URL underneath (e.g. aligned robot portrait) */
    revealImage?: string;
    /** Alias for baseImage */
    baseSrc?: string;
    /** Alias for revealImage */
    revealSrc?: string;
    /** Alias for baseImage in multi-mode */
    topSrc?: string;
    /** Alias for revealImage in multi-mode */
    bottomSrc?: string;
    /** Keep painted strokes permanently until reset (scratch-card mode) */
    persistent?: boolean;
    /** Interaction trigger: 'hover' (instant) or 'drag' (click/press & drag) */
    trigger?: 'hover' | 'drag';
    /** Allow double-click anywhere on canvas to reset mask (default: true) */
    resetOnDoubleClick?: boolean;
    /** Trail healing speed (multi-mode) */
    heal?: number;
    /** Organic speckle/flaking intensity (multi-mode) */
    grain?: number;
    /** Automatic initial brush sweep when scrolled into view (multi-mode) */
    autoPeek?: boolean;
    /** Split direction in 'split' mode: 'x' (horizontal) | 'y' (vertical) */
    axis?: 'x' | 'y';
    /** Swap left/right (or top/bottom) sides in 'split' mode */
    invert?: boolean;
    /** Resting split position from 0 to 1 (default: 0.5) */
    restProgress?: number;
    /** Subtle depth parallax offset on pointer move (default: 0) */
    parallax?: number;
    /** Show hairline seam divider in 'split' mode */
    divider?: boolean;
    /** Hex color of the split divider hairline */
    dividerColor?: string;
    /** Brush radius relative to container height (default: 0.16) */
    radius?: number;
    /** Edge feather softness of the dissolve transition (default: 0.35) */
    softness?: number;
    /** Organic noise dissolve amount along the brush boundary (legacy mode) */
    edgeNoise?: number;
    /** Luminous accent intensity along the dissolving edge (default: 0 in multi-mode) */
    edgeGlow?: number;
    /** Trail retention before closing back up: 0.90 (fast) to 0.999 (persistent) (legacy mode) */
    dissipation?: number;
    /** Image aspect fitting mode: 'cover' | 'contain' (default: 'cover') */
    fit?: ImageFitMode;
    /** Image alignment inside container: 'center' | 'top' | 'bottom' (default: 'center') */
    position?: ImagePosition;
    /** Enable slow ambient idle brush sweep when pointer is inactive (legacy mode) */
    ambient?: boolean;
    /** Expand brush radius while holding click/touch (default: true) */
    clickReveal?: boolean;
}

export function BrushReveal({
    as = 'section',
    mode,
    baseImage,
    revealImage,
    baseSrc,
    revealSrc,
    topSrc,
    bottomSrc,
    persistent,
    trigger,
    resetOnDoubleClick,
    heal,
    grain,
    autoPeek,
    axis,
    invert,
    restProgress,
    parallax,
    divider,
    dividerColor,
    speed = 1.0,
    quality = 'medium',
    colors = ['#ff6b2b', '#ffd166', '#ffffff'],
    bgColor = 'transparent',
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    radius = 0.16,
    softness = 0.35,
    edgeNoise = 0.38,
    edgeGlow,
    dissipation = 0.985,
    fit = 'cover',
    position = 'center',
    ambient = false,
    clickReveal = true,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: BrushRevealProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'brush-reveal',
        {
            mode,
            baseImage,
            revealImage,
            baseSrc,
            revealSrc,
            topSrc,
            bottomSrc,
            persistent,
            trigger,
            resetOnDoubleClick,
            heal,
            grain,
            autoPeek,
            axis,
            invert,
            restProgress,
            parallax,
            divider,
            dividerColor,
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            radius,
            softness,
            edgeNoise,
            edgeGlow,
            dissipation,
            fit,
            position,
            ambient,
            clickReveal,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    const primarySrc = topSrc ?? baseSrc ?? baseImage;
    const fallbackEl =
        deviceOpts.nativeFallback !== false
            ? renderSsrFallbackImg(primarySrc, fit, position, deviceOpts.priority)
            : null;
    const containerStyle = fallbackEl ? withRelativePosition(domRest.style) : domRest.style;

    return React.createElement(
        as,
        { ref, ...domRest, style: containerStyle },
        fallbackEl,
        children
    );
}

export interface FractureSurfaceRevealProps extends WebGLCommonProps {
    /** Base / intact top-coat image URL */
    baseSrc?: string;
    /** Hidden substrate image revealed under the tear */
    revealSrc?: string;
    /** Optional grayscale depth map for 2.5D parallax and rim lighting */
    depthMap?: string;
    /** Aliases for baseSrc */
    baseImage?: string;
    /** Alias for revealSrc */
    revealImage?: string;
    /** Aliases for baseSrc/revealSrc/depthMap */
    topSrc?: string;
    bottomSrc?: string;
    depthSrc?: string;
    /** Optional permanent paper tint (defaults to the base-coat color) */
    paperColor?: string;
    /** Optional permanent shadow tint (defaults to a darkened reveal color) */
    shadowColor?: string;
    /** Width of the fibrous paper rim (0..1, default: 0.72) */
    fiberWidth?: number;
    /** Edge roughness for the torn paper fringe (default: 0.78) */
    edgeRoughness?: number;
    /** Auto-refill strength: 0.45 heals tears, 0 keeps them persistent (default: 0.45) */
    heal?: number;
    /** Keep tears permanently instead of auto-refilling (default: false) */
    persistent?: boolean;
    /** Tear trigger interaction: 'hover' (move cursor) or 'drag' (press & drag) (default: 'hover') */
    trigger?: 'hover' | 'drag';
    /** Optional pre-torn teaser peek strength (0 = intact, 0.2-0.7 = organic corner peek; default: 0) */
    initialTear?: number;
    /** Depth-based parallax scale (default: 0.02) */
    depthScale?: number;
    /** Directional cast-shadow strength from the mask (default: 1.15) */
    shadowStrength?: number;
    /** Cursor tear radius in normalized UV units (default: 0.18) */
    tearRadius?: number;
    /** Alias for tearRadius (takes precedence when both are set) */
    radius?: number;
    /** Clear the persistent mask on double click (default: true) */
    resetOnDoubleClick?: boolean;
    /** Image aspect fitting mode: 'cover' | 'contain' (default: 'cover') */
    fit?: ImageFitMode;
    /** Image alignment inside container: 'center' | 'top' | 'bottom' (default: 'center') */
    position?: ImagePosition;
}

export function FractureSurfaceReveal({
    as = 'section',
    baseSrc,
    revealSrc,
    depthMap,
    baseImage,
    revealImage,
    topSrc,
    bottomSrc,
    depthSrc,
    paperColor,
    shadowColor,
    fiberWidth = 0.72,
    edgeRoughness = 0.78,
    heal = 0.45,
    persistent = false,
    trigger = 'hover',
    initialTear = 0,
    depthScale = 0.02,
    shadowStrength = 1.15,
    tearRadius,
    radius,
    resetOnDoubleClick = true,
    fit = 'cover',
    position = 'center',
    speed = 1.0,
    quality = 'medium',
    colors = ['#f2efe7', '#d8d4cb', '#090b10'],
    bgColor = 'transparent',
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: FractureSurfaceRevealProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'fracture-surface-reveal',
        {
            baseSrc: baseSrc ?? baseImage ?? topSrc,
            revealSrc: revealSrc ?? revealImage ?? bottomSrc,
            depthMap: depthMap ?? depthSrc,
            paperColor,
            shadowColor,
            fiberWidth,
            edgeRoughness,
            heal,
            persistent,
            trigger,
            initialTear,
            depthScale,
            shadowStrength,
            radius: radius ?? tearRadius,
            resetOnDoubleClick,
            fit,
            position,
            speed,
            quality,
            colors,
            bgColor,
            theme,
            lightColors,
            darkColors,
            scrollColors,
            trackScroll,
            layer,
            preserveBg,
            adaptToSurface,
            overlayOpacity,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    const primarySrc = baseSrc ?? baseImage ?? topSrc;
    const fallbackEl =
        deviceOpts.nativeFallback !== false
            ? renderSsrFallbackImg(primarySrc, fit, position, deviceOpts.priority)
            : null;
    const containerStyle = fallbackEl ? withRelativePosition(domRest.style) : domRest.style;

    return React.createElement(
        as,
        { ref, ...domRest, style: containerStyle },
        fallbackEl,
        children
    );
}

export interface FaceReactProps extends WebGLCommonProps {
    /** Base neutral character/portrait image URL */
    src?: string;
    baseSrc?: string;
    /** Optional Level 2 matching expression images */
    hurtSrc?: string;
    angrySrc?: string;
    shySrc?: string;
    happySrc?: string;
    blinkSrc?: string;
    /** Optional open-mouth speaking frame for AI Voice / Audio lip-sync */
    talkSrc?: string;
    /** Unlimited custom named expression states (e.g. { coverEyes: '/cover.png', thinking: '/think.png' }) */
    states?: Record<string, string>;
    /** Soft-body physics mode: 'pinch' | 'squish' | 'auto' (default: 'pinch') */
    deformMode?: FaceReactDeformMode;
    /** Custom interactive hit zones (e.g. nose boop, ear hover, belly squish) */
    customZones?: FaceReactCustomZone[];
    /** Automatically switch emotion while matching form inputs are focused */
    watchFocus?: Record<string, FaceReactEmotionState>;
    /** Automatically switch emotion while matching UI elements are hovered */
    watchHover?: Record<string, FaceReactEmotionState>;
    /** Follow typing caret left-to-right across form inputs without enabling mouse hover wobble */
    watchTyping?: boolean | string;
    /** Persistent mood memory & affinity meter (-1 to +1; default: false) */
    memory?: boolean;
    /** CSS selector for an <audio>/<video> element to drive Web Audio lip-sync */
    audioSelector?: string;
    fit?: ImageFitMode;
    position?: ImagePosition;
    leftCheek?: FaceReactZoneInput;
    rightCheek?: FaceReactZoneInput;
    lips?: FaceReactZoneInput;
    headTop?: FaceReactZoneInput;
    pinchAnywhere?: boolean;
    elasticity?: number;
    pullLimit?: number;
    pinchRadius?: number;
    painThreshold?: number;
    angerDuration?: number;
    blushColor?: string;
    blushStrength?: number;
    gazeStrength?: number;
    idleLife?: boolean;
    expressionMask?: 'face' | 'full';
    debugZones?: boolean;
    onEmotion?: (detail: FaceReactEmotionDetail) => void;
    onGesture?: (detail: FaceReactGestureDetail) => void;
}

export function FaceReact({
    as = 'div',
    src,
    baseSrc,
    hurtSrc,
    angrySrc,
    shySrc,
    happySrc,
    blinkSrc,
    talkSrc,
    states,
    deformMode = 'pinch',
    customZones,
    watchFocus,
    watchHover,
    watchTyping = false,
    memory = false,
    audioSelector,
    fit = 'contain',
    position = 'center',
    bgColor = 'transparent',
    leftCheek,
    rightCheek,
    lips,
    headTop,
    pinchAnywhere = true,
    elasticity = 24,
    pullLimit = 0.085,
    pinchRadius = 0.145,
    painThreshold = 0.35,
    angerDuration = 2.6,
    blushColor = '#f56b84',
    blushStrength = 0.95,
    gazeStrength = 0,
    idleLife = false,
    expressionMask = 'face',
    debugZones = false,
    respectReducedMotion = true,
    disabled = false,
    onEmotion,
    onGesture,
    children,
    ...rest
}: FaceReactProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onEmotionRef = useRef(onEmotion);
    onEmotionRef.current = onEmotion;
    const onGestureRef = useRef(onGesture);
    onGestureRef.current = onGesture;

    const ref = useFX<HTMLElement>(
        'face-react',
        {
            src: src ?? baseSrc,
            hurtSrc,
            angrySrc,
            shySrc,
            happySrc,
            blinkSrc,
            talkSrc,
            states,
            deformMode,
            customZones,
            watchFocus,
            watchHover,
            watchTyping,
            memory,
            audioSelector,
            fit,
            position,
            bgColor,
            leftCheek,
            rightCheek,
            lips,
            headTop,
            pinchAnywhere,
            elasticity,
            pullLimit,
            pinchRadius,
            painThreshold,
            angerDuration,
            blushColor,
            blushStrength,
            gazeStrength,
            idleLife,
            expressionMask,
            debugZones,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const emotionHandler = (e: Event) => {
            const custom = e as CustomEvent<FaceReactEmotionDetail>;
            onEmotionRef.current?.(custom.detail);
        };
        const gestureHandler = (e: Event) => {
            const custom = e as CustomEvent<FaceReactGestureDetail>;
            onGestureRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:emotion', emotionHandler);
        el.addEventListener('fluxfx:gesture', gestureHandler);
        return () => {
            el.removeEventListener('fluxfx:emotion', emotionHandler);
            el.removeEventListener('fluxfx:gesture', gestureHandler);
        };
    }, [ref]);

    const primarySrc = src ?? baseSrc;
    const fallbackEl =
        deviceOpts.nativeFallback !== false
            ? renderSsrFallbackImg(primarySrc, fit, position, deviceOpts.priority)
            : null;
    const containerStyle = fallbackEl ? withRelativePosition(domRest.style) : domRest.style;

    return React.createElement(
        as,
        { ref, ...domRest, style: containerStyle },
        fallbackEl,
        children
    );
}

export interface DepthCarouselProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    /** Index of the centered foreground item (default: 0) */
    activeIndex?: number;
    /** Focus mode: zooms active item to left-center & fades others for detail panels */
    focused?: boolean;
    /** Wrap around seamlessly from last slide to first (default: true) */
    wrap?: boolean;
    /** Toggle focus mode when clicking the centered active slide (default: true) */
    clickToFocus?: boolean;
    /** Horizontal spread percentage per step from center (default: 25) */
    spread?: number;
    /** Scale reduction per depth step (default: 0.22) */
    depthScale?: number;
    /** Y-axis rotation curve angle in degrees per step (default: 10) */
    curve?: number;
    /** Pointer parallax shift in px, or false to disable (default: 18) */
    parallax?: boolean | number;
    /** Horizontal shift % of active slide in focused mode (default: -15) */
    focusOffsetX?: number;
    /** Scale multiplier of active slide in focused mode (default: 1.07) */
    focusScale?: number;
    /** CSS 3D perspective in px (default: 1100) */
    perspective?: number;
    respectReducedMotion?: boolean;
    disabled?: boolean;
    /** Fired when active slide index or focus state changes */
    onSlideChange?: (detail: { index: number; focused: boolean; element: HTMLElement | null }) => void;
}

export function DepthCarousel({
    as = 'div',
    activeIndex = 0,
    focused = false,
    wrap = true,
    clickToFocus = true,
    spread = 25,
    depthScale = 0.22,
    curve = 10,
    parallax = 18,
    focusOffsetX = -15,
    focusScale = 1.07,
    perspective = 1100,
    respectReducedMotion = true,
    disabled = false,
    onSlideChange,
    children,
    ...rest
}: DepthCarouselProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onChangeRef = useRef(onSlideChange);
    onChangeRef.current = onSlideChange;

    const ref = useFX<HTMLElement>(
        'depth-carousel',
        {
            activeIndex,
            focused,
            wrap,
            clickToFocus,
            spread,
            depthScale,
            curve,
            parallax,
            focusOffsetX,
            focusScale,
            perspective,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const handler = (e: Event) => {
            const custom = e as CustomEvent<{
                index: number;
                focused: boolean;
                element: HTMLElement | null;
            }>;
            onChangeRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:change', handler);
        return () => el.removeEventListener('fluxfx:change', handler);
    }, [ref]);

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface MotionScrubProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onProgress'>, DeviceTargetingProps {
    as?: React.ElementType;
    /** Universal behavior preset: 'auto' | 'gaze' | 'product' | 'scroll' */
    preset?: MotionScrubPreset;
    /** MP4 / WebM video source for scroll, drag, or cursor scrubbing */
    videoSrc?: string;
    /** Alias for videoSrc */
    src?: string;
    /** Sprite-sheet image grid URL (e.g. 3x3, 5x5, 7x7 grid) */
    spriteSrc?: string;
    /** Discrete list of frame image URLs */
    frames?: string | string[];
    /** Alias for frames */
    sources?: string | string[];
    /** Optional closed-eyes frame URL for Poisson asymmetric blink (70ms close / 140ms open) */
    blinkSrc?: string;
    poster?: string;
    cols?: number;
    rows?: number;
    frameCount?: number;
    mode?: MotionScrubMode;
    trigger?: MotionScrubTrigger;
    axis?: MotionScrubAxis;
    trackTarget?: MotionScrubTrackTarget;
    sensitivity?: number;
    damping?: number;
    smoothing?: number;
    deadzone?: number;
    zones?: number[];
    touchFallback?: MotionScrubTouchFallback;
    /** Enable 120Hz coupled dual-spring eye/head/torso biomechanics */
    biomech?: boolean;
    eyeStiffness?: number;
    headStiffness?: number;
    headDamping?: number;
    torsoLag?: number;
    maxYaw?: number;
    maxPitch?: number;
    softLimit?: number;
    /** Enable 0.25Hz breathing + OU microsaccades + Poisson blink */
    idleLife?: boolean;
    breathingAmp?: number;
    microSaccade?: number;
    perspectiveWarp?: number;
    /** Optional normalized eye coordinates [[x1,y1],[x2,y2]] for Fresnel corneal catchlight */
    eyeAnchors?: Array<[number, number]> | string;
    cornealGlint?: number;
    idlePosition?: number;
    idleTimeout?: number;
    returnDelay?: number;
    returnToIdle?: boolean;
    wrap?: boolean;
    invert?: boolean;
    clamp?: boolean;
    fit?: ImageFitMode;
    position?: ImagePosition;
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
    respectReducedMotion?: boolean;
    disabled?: boolean;
    onProgress?: (detail: MotionScrubProgressDetail) => void;
}

export function MotionScrub({
    as = 'div',
    preset = 'auto',
    videoSrc,
    src,
    spriteSrc,
    frames,
    sources,
    blinkSrc,
    poster,
    cols = 1,
    rows = 1,
    frameCount,
    mode = 'auto',
    trigger,
    axis,
    trackTarget = 'window',
    sensitivity = 1.0,
    damping,
    smoothing,
    deadzone,
    zones,
    touchFallback,
    biomech,
    eyeStiffness,
    headStiffness,
    headDamping,
    torsoLag,
    maxYaw,
    maxPitch,
    softLimit,
    idleLife,
    breathingAmp,
    microSaccade,
    perspectiveWarp,
    eyeAnchors,
    cornealGlint,
    idlePosition = 0.5,
    idleTimeout,
    returnDelay,
    returnToIdle = true,
    wrap = false,
    invert = false,
    clamp = true,
    fit = 'contain',
    position = 'center',
    startOffset = 0,
    endOffset = 0,
    chromaKey,
    chromaTolerance = 0.24,
    chromaSoftness = 0.11,
    crossfade = false,
    targetFps = 0,
    tileInset = 0.016,
    maxCacheWidth = 720,
    blendMode = 'normal',
    respectReducedMotion = true,
    disabled = false,
    onProgress,
    children,
    ...rest
}: MotionScrubProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onProgressRef = useRef(onProgress);
    onProgressRef.current = onProgress;

    const ref = useFX<HTMLElement>(
        'motion-scrub',
        {
            preset,
            videoSrc,
            src,
            spriteSrc,
            frames,
            sources,
            blinkSrc,
            poster,
            cols,
            rows,
            frameCount,
            mode,
            trigger,
            axis,
            trackTarget,
            sensitivity,
            damping,
            smoothing,
            deadzone,
            zones,
            touchFallback,
            biomech,
            eyeStiffness,
            headStiffness,
            headDamping,
            torsoLag,
            maxYaw,
            maxPitch,
            softLimit,
            idleLife,
            breathingAmp,
            microSaccade,
            perspectiveWarp,
            eyeAnchors,
            cornealGlint,
            idlePosition,
            idleTimeout,
            returnDelay,
            returnToIdle,
            wrap,
            invert,
            clamp,
            fit,
            position,
            startOffset,
            endOffset,
            chromaKey,
            chromaTolerance,
            chromaSoftness,
            crossfade,
            targetFps,
            tileInset,
            maxCacheWidth,
            blendMode,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const handler = (e: Event) => {
            const custom = e as CustomEvent<MotionScrubProgressDetail>;
            onProgressRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:scrub', handler);
        return () => el.removeEventListener('fluxfx:scrub', handler);
    }, [ref]);

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface CardStackProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onChange'>, DeviceTargetingProps {
    as?: React.ElementType;
    /** CSS selector for stacked card panels inside container (default: '[data-fx-stack-card]') */
    cardSelector?: string;
    /** CSS selector for optional sticky navigation tabs inside container (default: '[data-fx-stack-tab]') */
    tabSelector?: string;
    /** CSS selector for sticky nav container inside section */
    navSelector?: string;
    /** Sticky top offset in px where active cards pin (auto-calculates below nav if omitted) */
    stickyTop?: number;
    /** Alias for stickyTop */
    topOffset?: number;
    /** Vertical upward peek offset per stacked layer behind active card in px (default: 12) */
    offsetStep?: number;
    /** Alias for offsetStep */
    peekOffset?: number;
    maxVisiblePeek?: number;
    /** Scale reduction per stacked depth layer (default: 0.032) */
    scaleStep?: number;
    /** Subtle opacity drop per stacked depth layer (default: 0) */
    opacityStep?: number;
    dimStep?: number;
    shadow?: boolean;
    hideNavOnEnd?: boolean;
    /** Exponential smoothing speed during scroll (default: 18) */
    damping?: number;
    respectReducedMotion?: boolean;
    disabled?: boolean;
    onChange?: (detail: { index: number; total: number; element: HTMLElement | null }) => void;
    onActiveChange?: (index: number, card: HTMLElement) => void;
}

export function CardStack({
    as = 'section',
    cardSelector = '[data-fx-stack-card]',
    tabSelector = '[data-fx-stack-tab]',
    navSelector = '[data-fx-stack-nav]',
    stickyTop,
    topOffset,
    offsetStep = 12,
    peekOffset,
    maxVisiblePeek = 4,
    scaleStep = 0.032,
    opacityStep = 0,
    dimStep = 0.055,
    shadow = true,
    hideNavOnEnd = true,
    damping = 18,
    respectReducedMotion = true,
    disabled = false,
    onChange,
    onActiveChange,
    children,
    ...rest
}: CardStackProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onActiveRef = useRef(onActiveChange);
    onActiveRef.current = onActiveChange;

    const ref = useFX<HTMLElement>(
        'card-stack',
        {
            cardSelector,
            tabSelector,
            navSelector,
            stickyTop: stickyTop ?? topOffset,
            offsetStep: peekOffset ?? offsetStep,
            maxVisiblePeek,
            scaleStep,
            opacityStep,
            dimStep,
            shadow,
            hideNavOnEnd,
            damping,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const handler = (e: Event) => {
            const custom = e as CustomEvent<{
                index: number;
                total: number;
                element: HTMLElement | null;
            }>;
            onChangeRef.current?.(custom.detail);
            if (custom.detail.element) {
                onActiveRef.current?.(custom.detail.index, custom.detail.element);
            }
        };
        el.addEventListener('fluxfx:stackchange', handler);
        return () => el.removeEventListener('fluxfx:stackchange', handler);
    }, [ref]);

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface FluxPendulumProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    slides?: Iterable<PendulumSlide>;
    badge?: string | PendulumBadgeConfig | React.ReactNode;
    badgeImage?: string;
    badgeAlt?: string;
    badgeSize?: number;
    badgeBg?: string;
    badgeColor?: string;
    badgeRadius?: number | string;
    ropeColor?: string;
    ropeWidth?: number;
    ropeFlex?: number;
    ropeHalo?: boolean;
    badgeInertia?: number;
    dynamicShadow?: boolean;
    badgeGlint?: boolean;
    maxAngle?: number;
    pivotX?: number;
    pivotY?: number;
    ropeLength?: number;
    gravity?: number;
    damping?: number;
    speed?: number;
    autoSwing?: boolean;
    draggable?: boolean;
    cycleOnSwing?: boolean;
    clipBoth?: boolean;
    allowHtml?: boolean;
    interactive?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
    onSlideChange?: (slide: PendulumSlide, index: number, side: 'base' | 'reveal') => void;
}

export function FluxPendulum({
    as = 'section',
    slides,
    badge,
    badgeImage,
    badgeAlt,
    badgeSize,
    badgeBg,
    badgeColor,
    badgeRadius,
    ropeColor,
    ropeWidth,
    ropeFlex,
    ropeHalo,
    badgeInertia,
    dynamicShadow,
    badgeGlint,
    maxAngle,
    pivotX,
    pivotY,
    ropeLength,
    gravity,
    damping,
    speed,
    autoSwing = true,
    draggable = true,
    cycleOnSwing = true,
    clipBoth = false,
    allowHtml = false,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    onSlideChange,
    children,
    ...rest
}: FluxPendulumProps) {
    const { deviceOpts, externalRef, domRest } = splitDeviceProps(rest);
    const onSlideChangeRef = useRef(onSlideChange);
    onSlideChangeRef.current = onSlideChange;

    const isReactBadge = React.isValidElement(badge);
    const engineBadge = isReactBadge
        ? undefined
        : (badge as string | PendulumBadgeConfig | undefined);

    const stableOnSlideChange = useRef(
        (slide: PendulumSlide, idx: number, side: 'base' | 'reveal') => {
            onSlideChangeRef.current?.(slide, idx, side);
        }
    ).current;

    const ref = useFX<HTMLElement>(
        'pendulum',
        {
            slides,
            badge: engineBadge,
            badgeImage,
            badgeAlt,
            badgeSize,
            badgeBg,
            badgeColor,
            badgeRadius,
            ropeColor,
            ropeWidth,
            ropeFlex,
            ropeHalo,
            badgeInertia,
            dynamicShadow,
            badgeGlint,
            maxAngle,
            pivotX,
            pivotY,
            ropeLength,
            gravity,
            damping,
            speed,
            autoSwing,
            draggable,
            cycleOnSwing,
            clipBoth,
            allowHtml,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
            onSlideChange: stableOnSlideChange,
        },
        disabled
    );

    // Instant Native Markup Render: render Slide 0 unclipped in SSR HTML as slotA when no custom children exist
    let ssrSlotA: React.ReactElement | null = null;
    if (deviceOpts.nativeFallback !== false && !children && slides) {
        const firstSlide = Array.isArray(slides) ? slides[0] : undefined;
        if (firstSlide && firstSlide.q) {
            ssrSlotA = React.createElement(
                'div',
                {
                    'data-flux-base': '',
                    'data-flux-ssr-slot': 'base',
                    className: firstSlide.qClass
                        ? `flux-pendulum-layer flux-pendulum-base ${firstSlide.qClass}`
                        : 'flux-pendulum-layer flux-pendulum-base',
                    style: {
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '28px',
                        boxSizing: 'border-box',
                        clipPath: 'none',
                        background: firstSlide.qBg,
                        color: firstSlide.qColor,
                    },
                },
                React.createElement(
                    'div',
                    {
                        className: 'flux-pendulum-text',
                        style: {
                            margin: 0,
                            textAlign: 'center',
                            maxWidth: '86%',
                            lineHeight: 0.96,
                            fontWeight: 800,
                            letterSpacing: '-0.03em',
                            fontSize: 'var(--flux-title-size, clamp(2rem, 7vw, 5.2rem))',
                        },
                    },
                    firstSlide.q
                )
            );
        }
    }

    const containerStyle = ssrSlotA ? withRelativePosition(domRest.style) : domRest.style;

    return React.createElement(
        as,
        { ref: mergeRefs(ref, externalRef), ...domRest, style: containerStyle },
        ssrSlotA,
        children,
        isReactBadge
            ? React.createElement('div', { 'data-flux-badge': '' }, badge as React.ReactNode)
            : null
    );
}

export interface CardRevealProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    speed?: number;
    mediaScale?: number;
    fadeHidden?: boolean;
    trigger?: 'auto' | 'hover' | 'click';
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function CardReveal({
    as = 'article',
    speed = 1.0,
    mediaScale = 1.05,
    fadeHidden = true,
    trigger = 'auto',
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: CardRevealProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'card-reveal',
        { speed, mediaScale, fadeHidden, trigger, respectReducedMotion, ...deviceOpts },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface TypewriterProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    text?: string;
    speed?: number;
    startDelay?: number;
    hold?: number;
    loop?: boolean;
    scramble?: boolean;
    scrambleChars?: string;
    cursor?: boolean;
    cursorChar?: string;
    trigger?: 'load' | 'visible';
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function Typewriter({
    as = 'span',
    text,
    speed = 45,
    startDelay = 200,
    hold = 1600,
    loop = false,
    scramble = false,
    scrambleChars = '!<>-_\\/[]{}—=+*^?#',
    cursor = true,
    cursorChar = '▌',
    trigger = 'load',
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: TypewriterProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'typewriter',
        {
            text,
            speed,
            startDelay,
            hold,
            loop,
            scramble,
            scrambleChars,
            cursor,
            cursorChar,
            trigger,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}

export interface CountUpProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    selector?: string;
    from?: number;
    to?: number;
    duration?: number;
    decimals?: number;
    prefix?: string;
    suffix?: string;
    separator?: string;
    locale?: string;
    trigger?: 'load' | 'visible';
    once?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function CountUp({
    as = 'span',
    selector,
    from = 0,
    to,
    duration = 1400,
    decimals = 0,
    prefix = '',
    suffix = '',
    separator = ',',
    locale = '',
    trigger = 'visible',
    once = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: CountUpProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'count-up',
        {
            selector,
            from,
            to,
            duration,
            decimals,
            prefix,
            suffix,
            separator,
            locale,
            trigger,
            once,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}

export interface FlipCardProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    axis?: 'x' | 'y';
    duration?: number;
    trigger?: 'hover' | 'click' | 'both';
    perspective?: number;
    scaleOnHover?: number;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function FlipCard({
    as = 'div',
    axis = 'y',
    duration = 600,
    trigger = 'hover',
    perspective = 900,
    scaleOnHover = 1,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: FlipCardProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'flip-card',
        { axis, duration, trigger, perspective, scaleOnHover, respectReducedMotion, ...deviceOpts },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}

export function StarfieldWarp({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#ffffff', '#93c5fd', '#c4b5fd'],
    bgColor,
    theme,
    lightColors,
    darkColors,
    scrollColors,
    trackScroll = true,
    layer,
    preserveBg,
    adaptToSurface,
    overlayOpacity,
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: WebGLCommonProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'starfield-warp',
        { speed, quality, colors, bgColor, theme, lightColors, darkColors, scrollColors, trackScroll, layer, preserveBg, adaptToSurface, overlayOpacity, interactive, respectReducedMotion, ...deviceOpts },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}
