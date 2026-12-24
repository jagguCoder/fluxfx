'use client';

import React, { useEffect, useRef } from 'react';
import { FluxFX, type FXOptions } from '../index';
import type {
    DevicePreset,
    DeviceTarget,
    DeviceTargetList,
    ImageFitMode,
    ImagePosition,
    LayerMode,
    MotionScrubAxis,
    MotionScrubMode,
    MotionScrubProgressDetail,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
    GazeAvatarTouchFallback,
    PendulumAnchor,
    PendulumBadgeConfig,
    PendulumSlide,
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
        ...domRest
    } = props;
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
    /** Alias for baseImage in multi-mode */
    topSrc?: string;
    /** Alias for revealImage in multi-mode */
    bottomSrc?: string;
    /** Trail healing speed (multi-mode) */
    heal?: number;
    /** Organic speckle/flaking intensity (multi-mode) */
    grain?: number;
    /** Automatic initial brush sweep (multi-mode) */
    autoPeek?: boolean;
    /** Show hairline seam divider in 'split' mode */
    divider?: boolean;
    /** Hex color of the split divider hairline */
    dividerColor?: string;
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
    mode,
    baseImage,
    revealImage,
    topSrc,
    bottomSrc,
    heal,
    grain,
    autoPeek,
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
            mode,
            baseImage,
            revealImage,
            topSrc,
            bottomSrc,
            heal,
            grain,
            autoPeek,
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

    return React.createElement(as, { ref, ...domRest }, children);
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

export interface MotionScrubProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onProgress'>, DeviceTargetingProps {
    as?: React.ElementType;
    /** MP4 / WebM video source for scroll or cursor scrubbing */
    videoSrc?: string;
    /** Alias for videoSrc */
    src?: string;
    /** Sprite-sheet image grid URL (e.g. 3x3 or 4x4 grid) */
    spriteSrc?: string;
    /** Discrete list of frame image URLs */
    frames?: string | string[];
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
    idlePosition?: number;
    idleTimeout?: number;
    returnToIdle?: boolean;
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
    videoSrc,
    src,
    spriteSrc,
    frames,
    poster,
    cols = 4,
    rows = 4,
    frameCount,
    mode = 'auto',
    trigger = 'scroll',
    axis = 'y',
    trackTarget = 'window',
    sensitivity = 1.0,
    damping = 10,
    idlePosition = 0.5,
    idleTimeout = 0,
    returnToIdle = true,
    invert = false,
    clamp = true,
    fit = 'contain',
    position = 'center',
    startOffset = 0,
    endOffset = 1,
    chromaKey,
    chromaTolerance = 0.24,
    chromaSoftness = 0.11,
    crossfade = false,
    targetFps = 30,
    tileInset = 0.018,
    maxCacheWidth = 540,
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
            videoSrc,
            src,
            spriteSrc,
            frames,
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
            idlePosition,
            idleTimeout,
            returnToIdle,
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
            const custom = e as CustomEvent<{
                progress: number;
                frame: number;
                totalFrames: number;
                ready: boolean;
                mode: string;
            }>;
            onProgressRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:scrub', handler);
        return () => el.removeEventListener('fluxfx:scrub', handler);
    }, [ref]);

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface GazeAvatarProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onProgress'>, DeviceTargetingProps {
    as?: React.ElementType;
    /** Individual gaze poses, ordered left-to-right (or row-major for an xy grid). */
    sources?: string | string[];
    /** Alias for sources. */
    frames?: string | string[];
    /** Optional sprite sheet containing the gaze poses. */
    spriteSrc?: string;
    poster?: string;
    cols?: number;
    rows?: number;
    frameCount?: number;
    axis?: MotionScrubAxis;
    trackTarget?: MotionScrubTrackTarget;
    /** Exponential follow speed; larger values respond faster. */
    smoothing?: number;
    /** Normalized center deadzone from 0 to 0.45. */
    deadzone?: number;
    /** Normalized progress stops, with one stop per source frame. */
    zones?: number[];
    sensitivity?: number;
    idlePosition?: number;
    returnToIdle?: boolean;
    touchFallback?: GazeAvatarTouchFallback;
    fit?: ImageFitMode;
    position?: ImagePosition;
    chromaKey?: string;
    chromaTolerance?: number;
    chromaSoftness?: number;
    crossfade?: boolean;
    disabled?: boolean;
    respectReducedMotion?: boolean;
    onProgress?: (detail: { progress: number; frame: number; totalFrames: number; ready: boolean; mode: string }) => void;
}

/** Cursor-following avatar with cached frame rendering and no per-pointer React renders. */
export function GazeAvatar({
    as = 'div',
    sources,
    frames,
    spriteSrc,
    poster,
    cols = 1,
    rows = 1,
    frameCount,
    axis = 'x',
    trackTarget = 'window',
    smoothing = 12,
    deadzone = 0.035,
    zones,
    sensitivity = 1,
    idlePosition = 0.5,
    returnToIdle = true,
    touchFallback = 'idle',
    fit = 'contain',
    position = 'bottom',
    chromaKey,
    chromaTolerance,
    chromaSoftness,
    crossfade = false,
    disabled = false,
    respectReducedMotion = true,
    onProgress,
    children,
    ...rest
}: GazeAvatarProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onProgressRef = useRef(onProgress);
    onProgressRef.current = onProgress;

    const ref = useFX<HTMLElement>(
        'gaze-avatar',
        {
            sources,
            frames,
            spriteSrc,
            poster,
            cols,
            rows,
            frameCount,
            axis,
            trackTarget,
            smoothing,
            deadzone,
            zones,
            sensitivity,
            idlePosition,
            returnToIdle,
            touchFallback,
            fit,
            position,
            chromaKey,
            chromaTolerance,
            chromaSoftness,
            crossfade,
            respectReducedMotion,
            ...deviceOpts,
        },
        disabled
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const handler = (e: Event) => {
            const custom = e as CustomEvent<{ progress: number; frame: number; totalFrames: number; ready: boolean; mode: string }>;
            onProgressRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:scrub', handler);
        return () => el.removeEventListener('fluxfx:scrub', handler);
    }, [ref]);

    return React.createElement(as, { ref, ...domRest }, children);
}

export interface ScrollPathProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    /** CSS selector for target SVG path inside container (default: '[data-fx-path], path') */
    pathSelector?: string;
    /** Exponential smoothing speed (default: 10) */
    damping?: number;
    /** Viewport fraction where drawing begins (default: 0.72) */
    offsetTop?: number;
    /** Viewport fraction where drawing finishes (default: 0.35) */
    offsetBottom?: number;
    /** Keep waypoints marked as reached once scrolled past (default: false) */
    once?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
    onWaypoint?: (detail: { element: HTMLElement; index: number; progress: number }) => void;
}

export function ScrollPath({
    as = 'section',
    pathSelector = '[data-fx-path], path',
    damping = 10,
    offsetTop = 0.72,
    offsetBottom = 0.35,
    once = false,
    respectReducedMotion = true,
    disabled = false,
    onWaypoint,
    children,
    ...rest
}: ScrollPathProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const onWaypointRef = useRef(onWaypoint);
    onWaypointRef.current = onWaypoint;

    const ref = useFX<HTMLElement>(
        'scroll-path',
        {
            pathSelector,
            damping,
            offsetTop,
            offsetBottom,
            once,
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
                element: HTMLElement;
                index: number;
                progress: number;
            }>;
            onWaypointRef.current?.(custom.detail);
        };
        el.addEventListener('fluxfx:waypoint', handler);
        return () => el.removeEventListener('fluxfx:waypoint', handler);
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
    ropeColor?: string;
    ropeWidth?: number;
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
    ropeColor,
    ropeWidth,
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
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useRef<HTMLElement | null>(null);
    const onSlideChangeRef = useRef(onSlideChange);
    onSlideChangeRef.current = onSlideChange;

    const isReactBadge = React.isValidElement(badge);
    const engineBadge = isReactBadge
        ? undefined
        : (badge as string | PendulumBadgeConfig | undefined);

    useEffect(() => {
        if (disabled || typeof window === 'undefined') return;
        const el = ref.current;
        if (!el) return;

        const destroy = FluxFX.apply(el, 'pendulum', {
            slides,
            badge: engineBadge,
            badgeImage,
            badgeAlt,
            badgeSize,
            ropeColor,
            ropeWidth,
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
            onSlideChange: (slide, idx, side) => {
                onSlideChangeRef.current?.(slide, idx, side);
            },
        });

        return () => {
            destroy();
        };
    }, [
        disabled,
        slides,
        engineBadge,
        badgeImage,
        badgeAlt,
        badgeSize,
        ropeColor,
        ropeWidth,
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
        deviceOpts.device,
        deviceOpts.devices,
        deviceOpts.media,
        deviceOpts.minWidth,
        deviceOpts.maxWidth,
        deviceOpts.disableOnMobile,
        deviceOpts.disableOnDesktop,
        deviceOpts.mobileBreakpoint,
    ]);

    return React.createElement(
        as,
        { ref, ...domRest },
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

export interface CursorTrailProps extends React.HTMLAttributes<HTMLElement>, DeviceTargetingProps {
    as?: React.ElementType;
    mode?: 'dots' | 'blob';
    count?: number;
    size?: number;
    color?: string;
    opacity?: number;
    damping?: number;
    mixBlendMode?: string;
    zIndex?: number;
    hideOnLeave?: boolean;
    respectReducedMotion?: boolean;
    disabled?: boolean;
}

export function CursorTrail({
    as = 'div',
    mode = 'dots',
    count = 6,
    size = 14,
    color = 'currentColor',
    opacity = 0.6,
    damping = 14,
    mixBlendMode = 'screen',
    zIndex = 9995,
    hideOnLeave = true,
    respectReducedMotion = true,
    disabled = false,
    children,
    ...rest
}: CursorTrailProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'cursor-trail',
        { mode, count, size, color, opacity, damping, mixBlendMode, zIndex, hideOnLeave, respectReducedMotion, ...deviceOpts },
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

export function Smoke({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#64748b', '#94a3b8', '#e2e8f0'],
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
}: WebGLCommonProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'smoke',
        { speed, quality, colors, bgColor, theme, lightColors, darkColors, scrollColors, trackScroll, layer, preserveBg, adaptToSurface, overlayOpacity, interactive, respectReducedMotion, ...deviceOpts },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}

export function FireEmbers({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#7f1d1d', '#f59e0b', '#fef3c7'],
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
}: WebGLCommonProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'fire-embers',
        { speed, quality, colors, bgColor, theme, lightColors, darkColors, scrollColors, trackScroll, layer, preserveBg, adaptToSurface, overlayOpacity, interactive, respectReducedMotion, ...deviceOpts },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}

export function WarpTrails({
    as = 'section',
    speed = 1.0,
    quality = 'medium',
    colors = ['#6366f1', '#22d3ee', '#f0abfc'],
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
}: WebGLCommonProps) {
    const { deviceOpts, domRest } = splitDeviceProps(rest);
    const ref = useFX<HTMLElement>(
        'warp-trails',
        { speed, quality, colors, bgColor, theme, lightColors, darkColors, scrollColors, trackScroll, layer, preserveBg, adaptToSurface, overlayOpacity, interactive, respectReducedMotion, ...deviceOpts },
        disabled
    );
    return React.createElement(as, { ref, ...domRest }, children);
}
