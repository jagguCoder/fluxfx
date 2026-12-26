import { BufferPool } from '../../core/BufferPool';
import { toHexColor } from '../../core/color';
import { discoverElementTextureHints } from '../../core/lcp';
import { WebGLQuad } from '../../core/webGLQuad';
import type { FXOptions, FXPlugin, QualityLevel, UniformValue } from '../../core/types';

export interface BgUniformResolution {
    uBgColor: [number, number, number];
    uHasBgColor: number;
    uTransparentBg: number;
    bgHex: string;
    hasBgColor: boolean;
    transparentBg: boolean;
}

export interface WebGLEffectConfig {
    name: string;
    fragmentShader: string;
    vertexShader?: string;
    feedbackShader?: string;
    feedbackFloat?: boolean;
    /** Opt-in scroll tracking for effects that animate with page scroll (default: false) */
    trackScrollByDefault?: boolean;
    defaultColors: [string, string, string];
    resolveUniforms?: (options: FXOptions) => Record<string, UniformValue>;
    resolveTextures?: (options: FXOptions, el?: HTMLElement) => Record<string, string>;
}

export function isTransparentBgValue(bg: unknown): boolean {
    if (bg === undefined || bg === null) return false;
    const raw = String(bg).trim().toLowerCase();
    if (!raw) return false;
    if (raw === 'transparent' || raw === 'none') return true;
    const rgbaMatch = raw.match(
        /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*([\d.]+))?\s*\)$/
    );
    if (rgbaMatch && rgbaMatch[1] !== undefined) {
        return parseFloat(rgbaMatch[1]) <= 0.001;
    }
    return false;
}

export function isHexLight(hex: string): boolean {
    const clean = hex.replace('#', '').trim();
    const full =
        clean.length === 3
            ? clean
                  .split('')
                  .map((c) => c + c)
                  .join('')
            : clean;
    if (full.length !== 6) return true;
    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

export function resolveEffectColors(
    options: FXOptions,
    fallback: [string, string, string]
): [string, string, string] {
    if (Array.isArray(options.colors) && options.colors.length > 0) {
        const list = options.colors.filter(Boolean);
        if (list.length === 1) {
            const c1 = toHexColor(list[0], fallback[0]);
            return [c1, c1, c1];
        }
        if (list.length === 2) {
            const c1 = toHexColor(list[0], fallback[0]);
            const c2 = toHexColor(list[1], fallback[1]);
            return [c1, c2, c2];
        }
        const c1 = toHexColor(list[0], fallback[0]);
        const c2 = toHexColor(list[1] ?? c1, fallback[1]);
        const c3 = toHexColor(list[2] ?? c2, fallback[2]);
        return [c1, c2, c3];
    }

    if (typeof options.colors === 'string') {
        const parts = options.colors
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        if (parts.length === 1) {
            const c1 = toHexColor(parts[0], fallback[0]);
            return [c1, c1, c1];
        }
        if (parts.length === 2) {
            const c1 = toHexColor(parts[0], fallback[0]);
            const c2 = toHexColor(parts[1], fallback[1]);
            return [c1, c2, c2];
        }
        if (parts.length > 2) {
            return [
                toHexColor(parts[0], fallback[0]),
                toHexColor(parts[1], fallback[1]),
                toHexColor(parts[2], fallback[2]),
            ];
        }
    }

    if (
        options.color1 === undefined &&
        options.color2 === undefined &&
        options.color3 === undefined
    ) {
        return fallback;
    }

    const c1 = toHexColor(options.color1, fallback[0]);
    const c2 = options.color2 !== undefined ? toHexColor(options.color2, c1) : c1;
    const c3 = options.color3 !== undefined ? toHexColor(options.color3, c2) : c2;
    return [c1, c2, c3];
}

export function resolveBgUniforms(
    options: FXOptions,
    defaultBgHex: string
): BgUniformResolution {
    const transparentBg = isTransparentBgValue(options.bgColor);
    const hasBgColor =
        !transparentBg && options.bgColor !== undefined && String(options.bgColor).trim() !== '';
    const bgHex = hasBgColor ? toHexColor(options.bgColor, defaultBgHex) : defaultBgHex;
    const bgRgb = BufferPool.hexToVec3Into(bgHex, BufferPool.scratchVec3);

    return {
        uBgColor: [bgRgb[0], bgRgb[1], bgRgb[2]],
        uHasBgColor: hasBgColor ? 1.0 : 0.0,
        uTransparentBg: transparentBg ? 1.0 : 0.0,
        bgHex,
        hasBgColor,
        transparentBg,
    };
}

function resolveFeedbackScale(quality?: QualityLevel): number {
    if (quality === 'high') return 0.65;
    if (quality === 'low') return 0.35;
    return 0.5;
}

export function createWebGLEffect(config: WebGLEffectConfig): FXPlugin {
    return {
        name: config.name,
        mount(el, options) {
            const quality = (options.quality as QualityLevel) ?? 'medium';
            const hints = config.resolveTextures ? discoverElementTextureHints(el) : null;
            const resolvedTextures = config.resolveTextures
                ? config.resolveTextures(options, el)
                : undefined;
            const quad = new WebGLQuad(el, {
                fragmentShader: config.fragmentShader,
                vertexShader: config.vertexShader,
                feedbackShader: config.feedbackShader,
                feedbackScale: config.feedbackShader ? resolveFeedbackScale(quality) : undefined,
                feedbackFloat: config.feedbackShader ? (config.feedbackFloat ?? true) : undefined,
                feedbackMaxDim:
                    typeof options.feedbackMaxDim === 'number' ? options.feedbackMaxDim : undefined,
                deferGpu: options.eager ? false : (options.defer !== false),
                progressive: options.progressive ?? true,
                fallbackElements: hints ? hints.fallbackImgs : undefined,
                speed: typeof options.speed === 'number' && Number.isFinite(options.speed) ? options.speed : 1.0,
                quality,
                colors: resolveEffectColors(options, config.defaultColors),
                uniforms: config.resolveUniforms ? config.resolveUniforms(options) : undefined,
                textures: resolvedTextures,
                theme: options.theme,
                lightColors: options.lightColors,
                darkColors: options.darkColors,
                scrollColors: options.scrollColors,
                trackScroll: options.trackScroll ?? config.trackScrollByDefault,
                layer: options.layer,
                preserveBg: options.preserveBg,
                adaptToSurface: options.adaptToSurface,
                overlayOpacity: options.overlayOpacity,
                interactive: options.interactive !== false,
                dynamicResolution: options.dynamicResolution,
                minDpr: options.minDpr,
                maxDpr: options.maxDpr,
                offscreen: options.offscreen,
                pauseWhenHidden: options.pauseWhenHidden,
                respectReducedMotion: options.respectReducedMotion,
            });

            return {
                isWebGL: true,
                update(time, delta) {
                    quad.render(time, delta);
                },
                setOptions(next) {
                    const nextQuality = next.quality as QualityLevel | undefined;
                    quad.updateOptions({
                        speed: typeof next.speed === 'number' && Number.isFinite(next.speed) ? next.speed : 1.0,
                        quality: nextQuality,
                        feedbackScale:
                            config.feedbackShader && nextQuality
                                ? resolveFeedbackScale(nextQuality)
                                : undefined,
                        colors: resolveEffectColors(next, config.defaultColors),
                        uniforms: config.resolveUniforms ? config.resolveUniforms(next) : undefined,
                        textures: config.resolveTextures ? config.resolveTextures(next, el) : undefined,
                        theme: next.theme,
                        lightColors: next.lightColors,
                        darkColors: next.darkColors,
                        scrollColors: next.scrollColors,
                        trackScroll: next.trackScroll ?? config.trackScrollByDefault,
                        layer: next.layer,
                        preserveBg: next.preserveBg,
                        adaptToSurface: next.adaptToSurface,
                        overlayOpacity: next.overlayOpacity,
                        interactive: next.interactive !== false,
                        dynamicResolution: next.dynamicResolution,
                        minDpr: next.minDpr,
                        maxDpr: next.maxDpr,
                        feedbackMaxDim:
                            typeof next.feedbackMaxDim === 'number'
                                ? next.feedbackMaxDim
                                : undefined,
                        respectReducedMotion: next.respectReducedMotion,
                    });
                },
                isIdle() {
                    return quad.isIdle;
                },
                onWake(cb) {
                    quad.onWake(cb);
                },
                pause() {
                    quad.pause();
                },
                resume() {
                    quad.resume();
                },
                destroy() {
                    quad.destroy();
                },
            };
        },
    };
}
