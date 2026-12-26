import type { FXOptions } from './types';

export type DeferMode = 'auto' | 'idle' | 'visible' | 'hydration' | false;

export interface FluxPreloadAsset {
    href: string;
    as: 'image';
    fetchpriority: 'high' | 'low';
    key: string;
}

export interface DiscoveredTextureHints {
    primarySrc: string;
    revealSrc: string;
    fallbackImgs: HTMLImageElement[];
    revealImgs: HTMLImageElement[];
}

const PRIMARY_TEXTURE_KEYS = [
    'baseSrc',
    'topSrc',
    'baseImage',
    'src',
    'image',
    'poster',
] as const;

const SECONDARY_TEXTURE_KEYS = [
    'revealSrc',
    'bottomSrc',
    'revealImage',
    'depthMap',
    'depthSrc',
    'spriteSrc',
    'hurtSrc',
    'angrySrc',
    'shySrc',
    'happySrc',
    'blinkSrc',
    'talkSrc',
] as const;

type IdleDeadlineLike = { didTimeout: boolean; timeRemaining: () => number };
type RequestIdleFn = (
    cb: (deadline: IdleDeadlineLike) => void,
    opts?: { timeout?: number }
) => number;
type CancelIdleFn = (id: number) => void;

const injectedPreloads = new Set<string>();

function isValidPreloadUrl(raw: unknown): raw is string {
    if (typeof raw !== 'string') return false;
    const s = raw.trim();
    if (!s || s.length < 2) return false;
    // Skip inline data/blob URLs (already in memory) and obvious non-image placeholders
    if (/^(data:|blob:|javascript:)/i.test(s)) return false;
    return true;
}

function normalizeUrlForDedup(url: string): string {
    const trimmed = url.trim();
    if (typeof window === 'undefined') return trimmed;
    try {
        return new URL(trimmed, window.location.href).href;
    } catch {
        return trimmed;
    }
}

/**
 * Extracts all texture/image URLs from FluxFX options so they can be exposed directly
 * to HTML `<link rel="preload" as="image">` tags during SSR or initial scan,
 * allowing the browser's preload scanner to fetch textures simultaneously with Critical CSS.
 */
export function extractTexturePreloads(
    options: Partial<FXOptions>,
    priority = true
): FluxPreloadAsset[] {
    const seen = new Set<string>();
    const assets: FluxPreloadAsset[] = [];

    const push = (raw: unknown, fetchpriority: 'high' | 'low', key: string) => {
        if (!isValidPreloadUrl(raw)) return;
        const href = raw.trim();
        const dedupKey = normalizeUrlForDedup(href);
        if (seen.has(dedupKey)) return;
        seen.add(dedupKey);
        assets.push({ href, as: 'image', fetchpriority, key });
    };

    for (let i = 0; i < PRIMARY_TEXTURE_KEYS.length; i++) {
        const key = PRIMARY_TEXTURE_KEYS[i];
        push(options[key], priority ? 'high' : 'low', key);
    }

    for (let i = 0; i < SECONDARY_TEXTURE_KEYS.length; i++) {
        const key = SECONDARY_TEXTURE_KEYS[i];
        push(options[key], 'low', key);
    }

    if (options.states && typeof options.states === 'object' && !Array.isArray(options.states)) {
        for (const [stateName, url] of Object.entries(options.states)) {
            push(url, 'low', `states.${stateName}`);
        }
    }

    if (Array.isArray(options.frames) && options.frames.length > 0) {
        push(options.frames[0], priority ? 'high' : 'low', 'frames[0]');
    } else if (Array.isArray(options.sources) && options.sources.length > 0) {
        push(options.sources[0], priority ? 'high' : 'low', 'sources[0]');
    }

    return assets;
}

/**
 * Renders HTML `<link rel="preload" as="image" ...>` markup for SSR `<head>` injection
 * (Astro, Express, PHP/WordPress, custom HTML pipelines).
 */
export function renderPreloadLinkTags(assets: FluxPreloadAsset[]): string {
    const esc = (s: string) =>
        s
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

    return assets
        .map(
            (a) =>
                `<link rel="preload" as="image" href="${esc(a.href)}" fetchpriority="${a.fetchpriority}" />`
        )
        .join('\n');
}

/**
 * Injects deduplicated `<link rel="preload" as="image">` hints into `<head>` at runtime
 * if the SSR template did not already declare them.
 */
export function injectPreloadLinks(
    assets: FluxPreloadAsset[],
    doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): void {
    if (!doc || !doc.head || assets.length === 0) return;

    for (let i = 0; i < assets.length; i++) {
        const asset = assets[i];
        const dedup = normalizeUrlForDedup(asset.href);
        if (injectedPreloads.has(dedup)) continue;

        // Check if SSR already emitted a matching <link rel="preload">
        const existing = doc.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]');
        let alreadyDeclared = false;
        for (let j = 0; j < existing.length; j++) {
            const existingHref = existing[j].getAttribute('href');
            if (existingHref && normalizeUrlForDedup(existingHref) === dedup) {
                alreadyDeclared = true;
                break;
            }
        }
        injectedPreloads.add(dedup);
        if (alreadyDeclared) continue;

        const link = doc.createElement('link');
        link.rel = 'preload';
        link.as = 'image';
        link.href = asset.href;
        link.setAttribute('fetchpriority', asset.fetchpriority);
        link.setAttribute('data-fluxfx-preload', asset.key);
        doc.head.appendChild(link);
    }
}

/**
 * Parses a single CSS `url("...")` token from an inline or computed `background-image`
 * or `--fx-base-src` / `--fx-reveal-src` custom property.
 */
export function extractCssUrlHint(raw: string | null | undefined): string {
    if (!raw) return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'none') return '';
    const match = trimmed.match(/url\(\s*(['"]?)(.*?)\1\s*\)/i);
    if (match && match[2]) {
        return match[2].trim();
    }
    if (/^(https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/i.test(trimmed.replace(/^['"]|['"]$/g, ''))) {
        return trimmed.replace(/^['"]|['"]$/g, '').trim();
    }
    return '';
}

/**
 * Discovers pre-rendered native fallback `<img>` elements and CSS background hints
 * inside a FluxFX container so plugins can adopt SSR markup without hiding LCP content
 * or triggering redundant downloads.
 */
export function discoverElementTextureHints(el: HTMLElement): DiscoveredTextureHints {
    const fallbackImgs: HTMLImageElement[] = [];
    const revealImgs: HTMLImageElement[] = [];

    const explicitPrimary = el.querySelector<HTMLImageElement>(
        ':scope > img[data-fx-lcp-fallback], :scope > img[data-fx-poster], :scope > img[data-fx-base], :scope > img[data-fx-top]'
    );
    const explicitReveal = el.querySelector<HTMLImageElement>(
        ':scope > img[data-fx-reveal], :scope > img[data-fx-bottom]'
    );

    const directImgs = Array.from(el.querySelectorAll<HTMLImageElement>(':scope > img')).filter(
        (img) =>
            !img.classList.contains('fxp-intrinsic-sizer') &&
            !img.classList.contains('fxp-br-fallback-reveal') &&
            !img.classList.contains('fxp-fr-fallback-reveal')
    );

    const primaryImg = explicitPrimary || directImgs[0] || null;
    const revealImg =
        explicitReveal ||
        (directImgs.length > 1 && directImgs[1] !== primaryImg ? directImgs[1] : null);

    if (primaryImg) fallbackImgs.push(primaryImg);
    if (revealImg) revealImgs.push(revealImg);

    let primarySrc = primaryImg?.getAttribute('src')?.trim() || primaryImg?.currentSrc || '';
    let revealSrc = revealImg?.getAttribute('src')?.trim() || revealImg?.currentSrc || '';

    // Also inspect CSS background-image / custom property hints (--fx-base-src, --fx-reveal-src)
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(el);
        if (!primarySrc) {
            primarySrc =
                extractCssUrlHint(cs.getPropertyValue('--fx-base-src')) ||
                extractCssUrlHint(cs.backgroundImage);
        }
        if (!revealSrc) {
            revealSrc = extractCssUrlHint(cs.getPropertyValue('--fx-reveal-src'));
        }
    }

    return { primarySrc, revealSrc, fallbackImgs, revealImgs };
}

/**
 * Schedules a non-blocking asynchronous callback on browser idle (with Safari fallback).
 * Returns a cancellation function.
 */
export function scheduleIdleTask(cb: () => void, timeoutMs = 200): () => void {
    if (typeof window === 'undefined') {
        cb();
        return () => {};
    }

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;

    const run = () => {
        if (cancelled) return;
        idleId = null;
        timerId = null;
        cb();
    };

    const ric = (window as unknown as { requestIdleCallback?: RequestIdleFn }).requestIdleCallback;
    const cic = (window as unknown as { cancelIdleCallback?: CancelIdleFn }).cancelIdleCallback;

    if (typeof ric === 'function') {
        idleId = ric(run, { timeout: Math.max(16, timeoutMs) });
    } else {
        timerId = window.setTimeout(run, 16);
    }

    return () => {
        cancelled = true;
        if (idleId !== null && typeof cic === 'function') {
            cic(idleId);
            idleId = null;
        }
        if (timerId !== null) {
            window.clearTimeout(timerId);
            timerId = null;
        }
    };
}

/**
 * Defers plugin initialization until browser hydration & the first native paint have settled,
 * then executes inside an idle task so FCP & LCP incur zero Element Render Delay.
 */
export function scheduleAfterHydration(
    cb: () => void,
    options?: { idleTimeout?: number }
): () => void {
    if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
        return scheduleIdleTask(cb, options?.idleTimeout ?? 180);
    }

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let cancelIdle: (() => void) | null = null;

    const timeout = options?.idleTimeout ?? 180;

    // Two animation frames guarantee the browser has committed initial SSR HTML / FCP / LCP
    // and framework hydration microtasks have flushed before GPU/physics work runs.
    raf1 = requestAnimationFrame(() => {
        if (cancelled) return;
        raf1 = 0;
        raf2 = requestAnimationFrame(() => {
            if (cancelled) return;
            raf2 = 0;
            cancelIdle = scheduleIdleTask(() => {
                if (!cancelled) cb();
            }, timeout);
        });
    });

    return () => {
        cancelled = true;
        if (raf1) {
            cancelAnimationFrame(raf1);
            raf1 = 0;
        }
        if (raf2) {
            cancelAnimationFrame(raf2);
            raf2 = 0;
        }
        cancelIdle?.();
        cancelIdle = null;
    };
}

/**
 * Fast viewport proximity check (avoids eagerly booting GPU pipelines for below-the-fold sections).
 */
export function isElementNearViewport(el: HTMLElement, marginPx = 120): boolean {
    if (typeof window === 'undefined') return true;
    if (typeof document !== 'undefined' && el === document.body) return true;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
    const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
    if (vh <= 0 || vw <= 0) return true;
    // Elements with zero box (display:none tab/accordion) shouldn't eagerly burn GPU either
    if (rect.width === 0 && rect.height === 0) return false;
    return (
        rect.bottom >= -marginPx &&
        rect.top <= vh + marginPx &&
        rect.right >= -marginPx &&
        rect.left <= vw + marginPx
    );
}
