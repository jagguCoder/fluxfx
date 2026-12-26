let colorCtx: CanvasRenderingContext2D | null = null;

export type RgbTuple = [number, number, number];

/**
 * Converts any CSS color format (named colors like "red", hex, rgb/rgba, hsl/hsla)
 * into a 6-digit "#rrggbb" hex string using the browser's built-in CSS engine.
 */
export function toHexColor(input: unknown, fallback = '#ffffff'): string {
    if (typeof input !== 'string') return fallback;
    const val = input.trim();
    if (!val) return fallback;

    // Fast pure-JS hex path (works in SSR/Node without DOM as well)
    const directHex = val.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (directHex) {
        const raw = directHex[1];
        const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
        return '#' + full.toLowerCase();
    }

    if (typeof document !== 'undefined') {
        if (!colorCtx) {
            const c = document.createElement('canvas');
            c.width = 1;
            c.height = 1;
            colorCtx = c.getContext('2d');
        }

        if (colorCtx) {
            // Two-sentinel verification ensures invalid strings (e.g. "var(--x)" or typos)
            // never falsely return '#010203' instead of fallback.
            colorCtx.fillStyle = '#010203';
            colorCtx.fillStyle = val;
            const first = colorCtx.fillStyle;
            if (first === '#010203') {
                colorCtx.fillStyle = '#030201';
                colorCtx.fillStyle = val;
                if (colorCtx.fillStyle === '#030201') {
                    return fallback;
                }
            }
            const computed = colorCtx.fillStyle;

            if (/^#[0-9a-f]{6}$/i.test(computed)) {
                return computed;
            }

            const match = computed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
            if (match) {
                return (
                    '#' +
                    [Number(match[1]), Number(match[2]), Number(match[3])]
                        .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'))
                        .join('')
                );
            }
        }
    }

    return fallback;
}

export function parseCssColorRgba(input: string): [number, number, number, number] | null {
    const val = input.trim().toLowerCase();
    if (!val || val === 'transparent' || val === 'none') return null;

    const rgbaMatch = val.match(
        /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
    );
    if (rgbaMatch) {
        const r = Math.max(0, Math.min(255, parseFloat(rgbaMatch[1]))) / 255;
        const g = Math.max(0, Math.min(255, parseFloat(rgbaMatch[2]))) / 255;
        const b = Math.max(0, Math.min(255, parseFloat(rgbaMatch[3]))) / 255;
        let a = 1;
        if (rgbaMatch[4] !== undefined) {
            a = rgbaMatch[4].endsWith('%')
                ? parseFloat(rgbaMatch[4]) / 100
                : parseFloat(rgbaMatch[4]);
        }
        return [r, g, b, Math.max(0, Math.min(1, a))];
    }

    const hexMatch = val.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hexMatch) {
        const raw = hexMatch[1];
        const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
        return [
            parseInt(full.slice(0, 2), 16) / 255,
            parseInt(full.slice(2, 4), 16) / 255,
            parseInt(full.slice(4, 6), 16) / 255,
            1,
        ];
    }

    // CSS Color 4 fallback (oklch / oklab / color(display-p3 ...)) via 1x1 canvas pixel readback
    if (typeof document !== 'undefined') {
        if (!colorCtx) {
            const c = document.createElement('canvas');
            c.width = 1;
            c.height = 1;
            colorCtx = c.getContext('2d', { willReadFrequently: true });
        }
        if (colorCtx) {
            colorCtx.fillStyle = '#010203';
            colorCtx.fillStyle = val;
            const first = colorCtx.fillStyle;
            if (first === '#010203') {
                colorCtx.fillStyle = '#030201';
                colorCtx.fillStyle = val;
                if (colorCtx.fillStyle === '#030201') return null;
            }
            colorCtx.clearRect(0, 0, 1, 1);
            colorCtx.fillRect(0, 0, 1, 1);
            const data = colorCtx.getImageData(0, 0, 1, 1).data;
            return [data[0] / 255, data[1] / 255, data[2] / 255, data[3] / 255];
        }
    }

    return null;
}

export function relativeLuminance(r: number, g: number, b: number): number {
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Framework-agnostic dark/light detection:
 * 1. Explicit theme attributes/classes on element or ancestors (data-theme, data-mode, data-bs-theme, .dark, .light)
 * 2. Computed non-transparent ancestor backgroundColor WCAG luminance
 * 3. OS prefers-color-scheme fallback
 */
export function detectElementIsDark(container: HTMLElement): boolean {
    if (typeof document === 'undefined' || typeof window === 'undefined') return true;

    let el: HTMLElement | null = container;
    while (el) {
        const attr = (
            el.getAttribute('data-theme') ||
            el.getAttribute('data-mode') ||
            el.getAttribute('data-bs-theme') ||
            ''
        )
            .trim()
            .toLowerCase();
        if (attr === 'dark') return true;
        if (attr === 'light') return false;
        if (el.classList.contains('dark') || el.classList.contains('dark-mode')) return true;
        if (el.classList.contains('light') || el.classList.contains('light-mode')) return false;
        el = el.parentElement;
    }

    const root = document.documentElement;
    const body = document.body;
    const rootAttr = (
        root?.getAttribute('data-theme') ||
        root?.getAttribute('data-mode') ||
        root?.getAttribute('data-bs-theme') ||
        ''
    )
        .trim()
        .toLowerCase();
    if (rootAttr === 'dark') return true;
    if (rootAttr === 'light') return false;
    if (root?.classList.contains('dark') || body?.classList.contains('dark')) return true;
    if (root?.classList.contains('light') || body?.classList.contains('light')) return false;

    // Inspect actual computed background luminance walking up ancestors
    let bgNode: HTMLElement | null = container;
    while (bgNode) {
        const bg = window.getComputedStyle(bgNode).backgroundColor;
        const rgba = parseCssColorRgba(bg);
        if (rgba && rgba[3] > 0.12) {
            return relativeLuminance(rgba[0], rgba[1], rgba[2]) < 0.42;
        }
        bgNode = bgNode.parentElement;
    }

    if (typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) * 0.5;
    if (max === min) return [0, 0, l];

    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): RgbTuple {
    if (s === 0) return [l, l, l];
    const hue2rgb = (p: number, q: number, t: number) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

/**
 * Perceptually adapts a single palette to look balanced on light vs dark surfaces
 * when developer doesn't supply separate lightColors / darkColors.
 */
export function adaptPaletteForTheme(palette: RgbTuple[], isDark: boolean): RgbTuple[] {
    return palette.map(([r, g, b]) => {
        const [h, s, l] = rgbToHsl(r, g, b);
        if (isDark) {
            return [r, g, b];
        }
        // Light mode: temper overly neon saturation and pull extreme lightness into rich, readable pigment range
        const nextS = Math.min(s, 0.72) * 0.92;
        const nextL = Math.max(0.36, Math.min(0.60, l * 0.78 + 0.14));
        return hslToRgb(h, nextS, nextL);
    });
}


/**
 * Walks up from a hovered/touched element (up to stopAt) to find the nearest
 * non-transparent computed backgroundColor.
 */
export function getElementSurfaceRgba(
    el: HTMLElement | null,
    stopAt?: HTMLElement | null
): [number, number, number, number] | null {
    if (typeof window === 'undefined' || !el) return null;
    let node: HTMLElement | null = el;
    while (node) {
        if (node.getAttribute('data-fluxfx-canvas') !== 'true') {
            const bg = window.getComputedStyle(node).backgroundColor;
            const rgba = parseCssColorRgba(bg);
            if (rgba && rgba[3] > 0.14) {
                return rgba;
            }
        }
        if (node === stopAt) break;
        node = node.parentElement;
    }
    return null;
}

/**
 * Adapts an effect palette to stay high-contrast and visually distinct over
 * any colored surface (e.g. a solid red, blue, green, light, or dark card)
 * without altering the underlying website colors.
 */
export function adaptPaletteForSurface(
    palette: RgbTuple[],
    surface: RgbTuple
): RgbTuple[] {
    const [sH, sS, sL] = rgbToHsl(surface[0], surface[1], surface[2]);
    const sLum = relativeLuminance(surface[0], surface[1], surface[2]);

    // Neutral surfaces (white, grey, black): use standard light/dark perceptual adaptation
    if (sS < 0.20) {
        return adaptPaletteForTheme(palette, sLum < 0.42);
    }

    const isDarkOrMidSurface = sLum < 0.38;

    return palette.map(([r, g, b], idx) => {
        const [h, s, l] = rgbToHsl(r, g, b);
        const rawDiff = Math.abs(h - sH);
        const hueDist = Math.min(rawDiff, 1 - rawDiff);

        // Rotate clashing hues away from the card's hue using split-complementary offsets
        let nextH = h;
        if (hueDist < 0.22) {
            const offsets = [0.46, 0.56, 0.34];
            nextH = (sH + offsets[idx % offsets.length]) % 1;
        }

        const nextS = Math.max(0.55, Math.min(0.92, s < 0.35 ? 0.72 : s));
        const nextL = isDarkOrMidSurface
            ? Math.max(0.68, Math.min(0.86, l * 0.45 + 0.48))
            : Math.max(0.24, Math.min(0.44, l * 0.50 + 0.12));

        // Avoid near-identical luminance on mid-tone saturated cards
        const finalL =
            Math.abs(nextL - sL) < 0.22
                ? isDarkOrMidSurface
                    ? Math.min(0.88, sL + 0.34)
                    : Math.max(0.20, sL - 0.34)
                : nextL;

        return hslToRgb(nextH, nextS, finalL);
    });
}
