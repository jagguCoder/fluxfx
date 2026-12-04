'use client';

import React, { useEffect, useRef } from 'react';
import { FluxFX, type FXOptions } from '../index';
import type {
    DeviceTarget,
    ImageFitMode,
    ImagePosition,
    LayerMode,
    PrismShape,
    QualityLevel,
    ThemeMode,
} from '../core/types';

export function useFX<T extends HTMLElement = HTMLDivElement>(
    effect: string | string[],
    options: FXOptions = {},
    disabled = false
) {
    const ref = useRef<T | null>(null);
    const effectKey = Array.isArray(effect) ? effect.join(' ') : effect;
    const optionsKey = JSON.stringify(options);

    const optionsKeyRef = useRef(optionsKey);
    optionsKeyRef.current = optionsKey;

    const mountedRef = useRef(false);
    const lastAppliedKeyRef = useRef<string | null>(null);

    // 1. Mount / Unmount only when effect names or disabled state change
    useEffect(() => {
        if (disabled || typeof window === 'undefined') return;
        const el = ref.current;
        if (!el || !effectKey.trim()) return;

        const initialKey = optionsKeyRef.current;
        const parsed: FXOptions = JSON.parse(initialKey);
        const names = effectKey.trim().split(/\s+/);

        const cleanups = names.map((name) => FluxFX.apply(el, name, parsed));
        mountedRef.current = true;
        lastAppliedKeyRef.current = initialKey;

        return () => {
            mountedRef.current = false;
            lastAppliedKeyRef.current = null;
            cleanups.forEach((destroy) => destroy());
        };
    }, [effectKey, disabled]);

    // 2. Hot-update props (speed, colors, theme, layer, etc.) without destroying the WebGL context
    useEffect(() => {
        if (!mountedRef.current || disabled || typeof window === 'undefined') return;
        if (lastAppliedKeyRef.current === optionsKey) return;

        const el = ref.current;
        if (!el || !effectKey.trim()) return;

        const parsed: FXOptions = JSON.parse(optionsKey);
        const names = effectKey.trim().split(/\s+/);
        names.forEach((name) => {
            FluxFX.update(el, name, parsed);
        });
        lastAppliedKeyRef.current = optionsKey;
    }, [optionsKey, effectKey, disabled]);

    return ref;
}

export interface DeviceTargetingProps {
    /** Target device class: 'all' | 'desktop' | 'mobile' | 'tablet' (default: 'all') */
    device?: DeviceTarget;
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
}

function splitDeviceProps<T extends DeviceTargetingProps>(props: T) {
    const {
        device,
        minWidth,
        maxWidth,
        disableOnMobile,
        disableOnDesktop,
        mobileBreakpoint,
        ...domRest
    } = props;
    return {
        deviceOpts: {
            device,
            minWidth,
            maxWidth,
            disableOnMobile,
            disableOnDesktop,
            mobileBreakpoint,
        },
        domRest,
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
    /** Default / front image URL (e.g. human portrait) */
    baseImage: string;
    /** Hidden / revealed image URL underneath (e.g. aligned robot portrait) */
    revealImage: string;
    /** Brush radius relative to container height (default: 0.13) */
    radius?: number;
    /** Edge feather softness of the dissolve transition (default: 0.22) */
    softness?: number;
    /** Organic noise dissolve amount along the brush boundary (default: 0.38) */
    edgeNoise?: number;
    /** Luminous accent intensity along the dissolving edge (default: 0.24) */
    edgeGlow?: number;
    /** Trail retention before closing back up: 0.90 (fast) to 0.999 (persistent) (default: 0.985) */
    dissipation?: number;
    /** Image aspect fitting mode: 'cover' | 'contain' (default: 'cover') */
    fit?: ImageFitMode;
    /** Image alignment inside container: 'center' | 'top' | 'bottom' (default: 'center') */
    position?: ImagePosition;
    /** Enable slow ambient idle brush sweep when pointer is inactive (default: false) */
    ambient?: boolean;
    /** Expand brush radius while holding click/touch (default: true) */
    clickReveal?: boolean;
}

export function BrushReveal({
    as = 'section',
    baseImage,
    revealImage,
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
    radius = 0.13,
    softness = 0.22,
    edgeNoise = 0.38,
    edgeGlow = 0.24,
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
            baseImage,
            revealImage,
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

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface SpotlightProps extends WebGLCommonProps {
    /** Spotlight halo radius in normalized height units (default: 0.62) */
    spotRadius?: number;
    /** Spotlight brightness intensity (default: 1.0) */
    spotIntensity?: number;
    /** Spotlight origin: 'center' | 'left' | 'right' | [x, y] (default: 'center') */
    spotPosition?: [number, number] | 'center' | 'left' | 'right';
}

export function Spotlight({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#14161a', '#4b5563', '#f8fafc'],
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
    spotRadius = 0.62,
    spotIntensity = 1.0,
    spotPosition = 'center',
    interactive = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: SpotlightProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'spotlight',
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
            spotRadius,
            spotIntensity,
            spotPosition,
            interactive,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    return React.createElement(as, { ref, ...domRest }, children);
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
