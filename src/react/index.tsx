'use client';

import React, { useEffect, useRef } from 'react';
import { FluxFX, type FXOptions } from '../index';
import type { LayerMode, QualityLevel, ThemeMode } from '../core/types';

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

export interface WebGLCommonProps extends React.HTMLAttributes<HTMLElement> {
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
        },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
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
        },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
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
        },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
}

export interface TiltCardProps extends React.HTMLAttributes<HTMLElement> {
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
    const ref = useFX<HTMLElement>(
        'tilt-3d',
        { maxTilt, scale, perspective, glare, respectReducedMotion },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
}

export interface MagneticProps extends React.HTMLAttributes<HTMLElement> {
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
    const ref = useFX<HTMLElement>('magnetic', { strength, respectReducedMotion }, disabled);

    return React.createElement(
        as,
        { ref, style: { display: 'inline-block', ...style }, ...rest },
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
        },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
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
        },
        disabled
    );

    return React.createElement(as, { ref, ...rest }, children);
}
