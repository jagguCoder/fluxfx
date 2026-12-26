import { discoverElementTextureHints } from '../../core/lcp';
import { WebGLQuad, type WebGLQuadOptions } from '../../core/webGLQuad';
import { resolveBgUniforms, resolveEffectColors } from './factory';
import type { FXInstance, FXOptions, FXPlugin, UniformValue } from '../../core/types';

type RevealMode = 'dissolve' | 'blob' | 'split';

const INTERACTIVE_OVERLAY_SEL =
    'a, button, input, textarea, select, label, [role="button"], [data-fx-reset], [data-fx-reveal]';

const BRUSH_MULTI_FEEDBACK = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevFrame;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform vec2 uMouseVel;
uniform float uMouseDown;
uniform float uMouseActive;
uniform float uTime;
uniform float uDelta;
uniform float uMode;
uniform float uRadius;
uniform float uDecay;
uniform float uPersistent;
uniform float uRequirePress;
uniform float uSuppressStamp;
uniform float uReset;
uniform float uRevealAll;
uniform float uAutoPeek;
uniform float uPeekElapsed;

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  // Split wipe mode needs zero FBO simulation
  if (uMode >= 1.5) {
    fragColor = vec4(0.0);
    return;
  }

  // Deterministic 1-frame reset or full-reveal handoff
  if (uReset > 0.5) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  if (uRevealAll > 0.5) {
    fragColor = vec4(1.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float dt = clamp(uDelta, 0.004, 0.05);

  float c = texture(uPrevFrame, vUv).r;
  float trail = c;

  if (uPersistent < 0.5) {
    float l = texture(uPrevFrame, vUv - vec2(texel.x, 0.0)).r;
    float r = texture(uPrevFrame, vUv + vec2(texel.x, 0.0)).r;
    float d = texture(uPrevFrame, vUv - vec2(0.0, texel.y)).r;
    float u = texture(uPrevFrame, vUv + vec2(0.0, texel.y)).r;

    float blurStrength = uMode > 0.5 ? 0.24 : 0.14;
    float diffused = mix(c, (c * 2.0 + l + r + d + u) / 6.0, blurStrength * clamp(dt * 60.0, 0.2, 2.0));

    trail = diffused * exp(-dt * max(uDecay, 0.05));
    if (trail < 0.004) trail = 0.0;
  }

  vec2 p = vec2(vUv.x * aspect, vUv.y);
  float rad = max(uRadius, 0.015);

  bool allowPointer = uSuppressStamp < 0.5 && uMouseActive > 0.05;
  bool pressSatisfied = uRequirePress < 0.5 || uMouseDown > 0.5;
  float speed = length(uMouseVel);

  // Continuous velocity-extrapolated brush capsule stamp + gentle stationary hover hold
  if (allowPointer && pressSatisfied) {
    vec2 prevM = speed > 0.0012
      ? clamp(uMouse - clamp(uMouseVel * dt * 1.25, vec2(-0.22), vec2(0.22)), vec2(0.0), vec2(1.0))
      : uMouse;
    vec2 a = vec2(prevM.x * aspect, prevM.y);
    vec2 b = vec2(uMouse.x * aspect, uMouse.y);
    float dist = sdSegment(p, a, b);
    float clickBoost = (uRequirePress < 0.5 && uMouseDown > 0.5) ? 1.22 : 1.0;
    float stamp = 1.0 - smoothstep(rad * 0.22 * clickBoost, rad * clickBoost, dist);
    trail = max(trail, stamp * clamp(uMouseActive, 0.0, 1.0));
  } else if (uAutoPeek > 0.5 && uMouseActive < 0.05 && uPeekElapsed >= 0.35 && uPeekElapsed <= 2.25) {
    // Visible-frame-relative discoverability stroke (works even on below-the-fold lazy sections)
    float t = clamp((uPeekElapsed - 0.35) / 1.9, 0.0, 1.0);
    float ease = t < 0.5 ? 2.0 * t * t : 1.0 - pow(-2.0 * t + 2.0, 2.0) * 0.5;
    float sx = 0.32 + ease * 0.36;
    float sy = 0.58 - sin(ease * 3.14159265) * 0.14;
    float dist = length(p - vec2(sx * aspect, sy));
    float stamp = 1.0 - smoothstep(rad * 0.22, rad, dist);
    trail = max(trail, stamp);
  }

  fragColor = vec4(clamp(trail, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;

const BRUSH_MULTI_DISPLAY = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform sampler2D uTopTex;
uniform sampler2D uBottomTex;
uniform vec2 uTopTexSize;
uniform vec2 uBottomTexSize;
uniform float uTopTexReady;
uniform float uBottomTexReady;

uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform float uTime;

uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform vec3 uColor1;
uniform vec3 uColor2;

uniform float uParallax;
uniform float uFitMode;
uniform vec2 uPosition;
uniform float uMode;
uniform float uGrain;
uniform float uSoftness;
uniform float uEdgeGlow;
uniform float uAxis;
uniform float uInvert;
uniform float uDivider;
uniform vec3 uDividerColor;
uniform float uSplitPos;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.05;
    a *= 0.5;
  }
  return v;
}

vec2 fitUv(vec2 uv, vec2 container, vec2 media, float fitMode, vec2 posAnchor) {
  float ca = container.x / max(container.y, 1.0);
  float ma = media.x / max(media.y, 1.0);
  vec2 scale = vec2(1.0);
  if (fitMode < 0.5) {
    if (ca > ma) scale.y = ma / ca;
    else scale.x = ca / ma;
  } else {
    if (ca > ma) scale.x = ca / ma;
    else scale.y = ma / ca;
  }
  return (uv - posAnchor) * scale + posAnchor;
}

vec4 sampleSafe(sampler2D tex, vec2 uv, float ready) {
  if (ready < 0.5) return vec4(0.0);
  // WebGLQuad uploads textures with top-left origin, so flip Y for display UV
  vec2 flipped = vec2(uv.x, 1.0 - uv.y);
  if (flipped.x < 0.0 || flipped.x > 1.0 || flipped.y < 0.0 || flipped.y > 1.0) {
    return vec4(0.0);
  }
  return texture(tex, flipped);
}

void main() {
  vec2 pOffset = (uMouse - 0.5) * 2.0 * clamp(uMouseActive, 0.0, 1.0);
  vec2 uvTop = fitUv(vUv - pOffset * (uParallax * 0.4), uResolution, max(uTopTexSize, vec2(1.0)), uFitMode, uPosition);
  vec2 uvBot = fitUv(vUv + pOffset * uParallax, uResolution, max(uBottomTexSize, vec2(1.0)), uFitMode, uPosition);

  vec4 topCol = sampleSafe(uTopTex, uvTop, uTopTexReady);
  vec4 botCol = sampleSafe(uBottomTex, uvBot, uBottomTexReady);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2(vUv.x * aspect, vUv.y);

  float mask = 0.0;
  float dividerAlpha = 0.0;
  float edgeMacro = 0.5;

  if (uMode < 0.5) {
    float trail = texture(uFeedback, vUv).r;
    // Dual zero-noise early-out: skip 4-octave fbm on untouched AND fully painted interiors!
    if (trail <= 0.002) {
      mask = 0.0;
    } else if (trail >= 0.96) {
      mask = 1.0;
    } else {
      float coarse = fbm(p * 11.0 + vec2(uTime * 0.06, -uTime * 0.04));
      edgeMacro = coarse;
      float fine = noise(p * 42.0);
      float speckle = hash21(floor(vUv * uResolution * 0.65));
      float organic = mix(coarse, fine * 0.62 + speckle * 0.38, clamp(uGrain, 0.0, 1.0));

      float edgeSpread = mix(0.26, 0.72, clamp(uGrain, 0.0, 1.0));
      float soft = max(0.02, uSoftness * 0.34);
      float threshold = (1.0 - organic) * edgeSpread;
      mask = smoothstep(threshold - soft, threshold + soft, trail);
      mask *= smoothstep(0.001, 0.06, trail);
    }
  } else if (uMode < 1.5) {
    float trail = texture(uFeedback, vUv).r;
    if (trail <= 0.002) {
      mask = 0.0;
    } else if (trail >= 0.74) {
      mask = 1.0;
    } else {
      float w = fbm(p * 4.2 + vec2(uTime * 0.28, -uTime * 0.2));
      edgeMacro = w;
      float wobble = (w - 0.5) * 0.22;
      float field = trail + wobble * smoothstep(0.0, 0.25, trail);
      float soft = max(0.012, uSoftness * 0.14);
      mask = smoothstep(0.32 - soft, 0.32 + soft, field);
    }
  } else {
    float coord = uAxis < 0.5 ? vUv.x : (1.0 - vUv.y);
    float splitPos = clamp(uSplitPos, 0.0, 1.0);
    float edgeFade = smoothstep(0.0, 0.03, splitPos) * smoothstep(1.0, 0.97, splitPos);

    if (splitPos <= 0.001) {
      mask = 1.0;
    } else if (splitPos >= 0.999) {
      mask = 0.0;
    } else {
      float soft = max(0.001, uSoftness * 0.04 * edgeFade);
      mask = smoothstep(splitPos - soft, splitPos + soft, coord);
    }
    if (uInvert > 0.5) mask = 1.0 - mask;

    if (uDivider > 0.5 && edgeFade > 0.001) {
      float pxSize = uAxis < 0.5 ? (1.5 / max(uResolution.x, 1.0)) : (1.5 / max(uResolution.y, 1.0));
      dividerAlpha = (1.0 - smoothstep(pxSize * 0.5, pxSize * 1.6, abs(coord - splitPos))) * 0.82 * edgeFade;
    }
  }

  vec3 topPm = topCol.rgb * topCol.a;
  vec3 botPm = botCol.rgb * botCol.a;
  vec3 outPm = mix(topPm, botPm, mask);
  float outA = mix(topCol.a, botCol.a, mask);

  // Optional luminous boundary shimmer (default 0.0 so clean images remain 100% pure)
  if (uEdgeGlow > 0.005 && uMode < 1.5 && mask > 0.002 && mask < 0.998) {
    float edgeBand = 4.0 * mask * (1.0 - mask);
    vec3 shimmer = mix(uColor1, uColor2, clamp(edgeMacro, 0.0, 1.0));
    outPm = clamp(outPm + shimmer * edgeBand * clamp(uEdgeGlow, 0.0, 1.5) * 0.55 * outA, 0.0, 1.0);
  }

  if (dividerAlpha > 0.001) {
    outPm = mix(outPm, uDividerColor, dividerAlpha);
    outA = max(outA, dividerAlpha);
  }

  if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
    fragColor = vec4(uBgColor * (1.0 - outA) + outPm, 1.0);
    return;
  }

  // Output clean premultiplied alpha directly (zero divide-by-near-zero noise, zero double-premultiply halo)
  fragColor = vec4(outPm, outA);
}
`;

function toNum(v: unknown, fallback: number): number {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

function toBool(v: unknown, fallback: boolean): boolean {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (s === 'true' || s === '1' || s === '') return true;
        if (s === 'false' || s === '0') return false;
    }
    return fallback;
}

function toMode(v: unknown): RevealMode {
    if (v === 'blob' || v === 'split' || v === 'dissolve') return v;
    return 'dissolve';
}

function resolveTriggerPress(opts: FXOptions): number {
    const raw = String(opts.trigger ?? 'hover').trim().toLowerCase();
    return raw === 'drag' || raw === 'press' || raw === 'click' ? 1.0 : 0.0;
}

function parseHexRgb(hexStr: unknown): [number, number, number] {
    if (typeof hexStr !== 'string') return [1, 1, 1];
    const clean = hexStr.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
            parseInt(clean.slice(0, 2), 16) / 255,
            parseInt(clean.slice(2, 4), 16) / 255,
            parseInt(clean.slice(4, 6), 16) / 255,
        ];
    }
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return [
            parseInt(clean[0] + clean[0], 16) / 255,
            parseInt(clean[1] + clean[1], 16) / 255,
            parseInt(clean[2] + clean[2], 16) / 255,
        ];
    }
    return [1, 1, 1];
}

function resolvePosVec(val: unknown): [number, number] {
    const p = String(val ?? 'center').trim().toLowerCase();
    if (p === 'top') return [0.5, 1.0];
    if (p === 'bottom') return [0.5, 0.0];
    return [0.5, 0.5];
}

function resolveMediaSrc(options: FXOptions, keys: string[], fallbackImg: HTMLImageElement | null): string {
    for (let i = 0; i < keys.length; i++) {
        const raw = options[keys[i]];
        if (typeof raw === 'string' && raw.trim() !== '') {
            return raw.trim();
        }
    }
    return fallbackImg?.currentSrc || fallbackImg?.src || '';
}

function buildUniforms(options: FXOptions, splitPos: number): Record<string, UniformValue> {
    const mode = toMode(options.mode);
    const modeNum = mode === 'blob' ? 1.0 : mode === 'split' ? 2.0 : 0.0;
    const bg = resolveBgUniforms(options, '#000000');
    const persistent = toBool(options.persistent, false);

    return {
        uBgColor: bg.uBgColor,
        uHasBgColor: bg.uHasBgColor,
        uTransparentBg: bg.uTransparentBg,
        uMode: modeNum,
        uRadius: Math.max(0.03, Math.min(0.65, toNum(options.radius, mode === 'blob' ? 0.24 : 0.16))),
        uDecay: persistent ? 0.0 : Math.max(0.05, Math.min(8.0, toNum(options.heal, mode === 'blob' ? 1.8 : 1.2))),
        uPersistent: persistent ? 1.0 : 0.0,
        uRequirePress: resolveTriggerPress(options),
        uGrain: Math.max(0, Math.min(1, toNum(options.grain, 0.55))),
        uSoftness: Math.max(0.02, Math.min(1, toNum(options.softness, mode === 'blob' ? 0.18 : 0.35))),
        // Default edgeGlow = 0.0 so clean developer images remain 100% pure unless glow is opted in
        uEdgeGlow: Math.max(0, Math.min(1.5, toNum(options.edgeGlow, 0.0))),
        // Default parallax = 0.0 so Base & Reveal images stay 100% pixel-locked with zero wobble
        uParallax: Math.max(0, Math.min(0.12, toNum(options.parallax, 0.0))),
        uFitMode: options.fit === 'contain' ? 1.0 : 0.0,
        uPosition: resolvePosVec(options.position),
        uAxis: options.axis === 'y' ? 1.0 : 0.0,
        uInvert: toBool(options.invert, false) ? 1.0 : 0.0,
        uDivider: toBool(options.divider, true) ? 1.0 : 0.0,
        uDividerColor: parseHexRgb(options.dividerColor ?? '#ffffff'),
        uSplitPos: Math.max(0, Math.min(1, splitPos)),
        uAutoPeek: toBool(options.autoPeek, mode !== 'split' && !persistent) ? 1.0 : 0.0,
    };
}

/**
 * Unified Multi-Mode Brush Reveal (dissolve / blob / split) running 100% on the core WebGLQuad engine:
 * - Half-res RGBA16F ping-pong FBO (75% less fill-rate + zero-wipe blitFramebuffer resize preservation)
 * - Persistent scratch-card paint mode, hover OR click-and-drag trigger, visible-relative autoPeek
 * - Native [data-fx-reset], [data-fx-reveal], [data-fx-hint], and [data-fx-split-handle] support
 * - Interactive button stamp suppression (uSuppressStamp), mobile scroll safety, and 0% idle CPU sleep
 */
export const brushRevealMultiEffect: FXPlugin = {
    name: 'brush-reveal',
    mount(el: HTMLElement, rawOptions: FXOptions): FXInstance {
        const domHints = discoverElementTextureHints(el);
        const nonSizerImgs = Array.from(el.querySelectorAll<HTMLImageElement>('img')).filter(
            (img) =>
                !img.classList.contains('fxp-intrinsic-sizer') &&
                !img.classList.contains('fxp-br-fallback-reveal') &&
                !img.classList.contains('fxp-fr-fallback-reveal')
        );
        const topImgEl =
            el.querySelector<HTMLImageElement>('[data-fx-top], [data-fx-lcp-fallback], [data-fx-poster], [data-fx-base]') ||
            nonSizerImgs[0] ||
            null;
        const bottomImgEl =
            el.querySelector<HTMLImageElement>('[data-fx-bottom], [data-fx-reveal]') ||
            (nonSizerImgs.length > 1 && nonSizerImgs[1] !== topImgEl ? nonSizerImgs[1] : null);

        // Keep topImgEl 100% VISIBLE until WebGLQuad reports uTopTexReady + first GPU frame rendered;
        // only hide the underlying bottomImgEl so it doesn't visually stack over the initial LCP image.
        const savedChildOpacity = new Map<HTMLElement, string>();
        const hideBottomImg = (img: HTMLImageElement | null) => {
            if (!img) return;
            if (!savedChildOpacity.has(img)) {
                savedChildOpacity.set(img, img.style.opacity);
            }
            img.style.opacity = '0';
            img.style.pointerEvents = 'none';
        };

        const resolveTextures = (opts: FXOptions): Record<string, string> => {
            const topSrc =
                resolveMediaSrc(opts, ['topSrc', 'baseSrc', 'baseImage', 'image'], topImgEl) ||
                domHints.primarySrc;
            const bottomSrc =
                resolveMediaSrc(opts, ['bottomSrc', 'revealSrc', 'revealImage'], bottomImgEl) ||
                domHints.revealSrc;
            if (bottomSrc) hideBottomImg(bottomImgEl);
            return {
                uTopTex: topSrc,
                uBottomTex: bottomSrc,
            };
        };

        let currentOptions: FXOptions = { ...rawOptions };
        let splitPos = Math.max(0, Math.min(1, toNum(currentOptions.restProgress, 0.5)));
        let targetSplitPos = splitPos;
        let isSplitDragging = false;
        let cachedRect: DOMRect | null = null;
        let resetPending = false;
        let revealPending = false;
        let isRevealedAll = false;
        let suppressStamp = false;
        let peekElapsed = 0;
        let hasInteracted = false;
        let wakeFn: (() => void) | null = null;

        const prevTouchAction = el.style.touchAction;
        const syncTouchAction = () => {
            if (prevTouchAction) return;
            const isVerticalSplitDrag =
                toMode(currentOptions.mode) === 'split' &&
                currentOptions.axis === 'y' &&
                resolveTriggerPress(currentOptions) > 0.5;
            el.style.touchAction = isVerticalSplitDrag ? 'none' : 'pan-y';
        };
        syncTouchAction();

        const buildQuadOptions = (opts: FXOptions): WebGLQuadOptions => ({
            fragmentShader: BRUSH_MULTI_DISPLAY,
            feedbackShader: BRUSH_MULTI_FEEDBACK,
            feedbackScale: 0.5,
            feedbackMaxDim: 512,
            feedbackFloat: true,
            deferGpu: opts.eager ? false : (opts.defer !== false),
            progressive: opts.progressive ?? true,
            readyTexture: 'uTopTex',
            fallbackElements: topImgEl ? [topImgEl] : domHints.fallbackImgs,
            speed: toNum(opts.speed, 1.0),
            quality: opts.quality ?? 'medium',
            colors: resolveEffectColors(opts, ['#ff6b2b', '#ffd166', '#ffffff']),
            theme: opts.theme ?? 'auto',
            layer: opts.layer ?? 'background',
            preserveBg: opts.preserveBg ?? false,
            adaptToSurface: false,
            interactive: opts.interactive ?? true,
            trackScroll: false,
            // Main-thread by default so persistent blitFramebuffer resize + 1-shot reset/reveal are 100% deterministic
            offscreen: opts.offscreen ?? false,
            dynamicResolution: opts.dynamicResolution ?? false,
            maxDpr: typeof opts.maxDpr === 'number' ? opts.maxDpr : 1.75,
            pauseWhenHidden: opts.pauseWhenHidden ?? true,
            respectReducedMotion: opts.respectReducedMotion ?? true,
            uniforms: {
                ...buildUniforms(opts, splitPos),
                uSuppressStamp: 0,
                uReset: 0,
                uRevealAll: 0,
                uPeekElapsed: 0,
            },
            textures: resolveTextures(opts),
        });

        const quad = new WebGLQuad(el, buildQuadOptions(currentOptions));
        el.classList.add('fxp-gl-active');

        const syncSplitHandles = () => {
            const handles = el.querySelectorAll<HTMLElement>('[data-fx-split-handle]');
            if (!handles.length) return;
            const isSplit = toMode(currentOptions.mode) === 'split';
            const isY = currentOptions.axis === 'y';
            const pct = `${(splitPos * 100).toFixed(2)}%`;
            const rounded = String(Math.round(splitPos * 100));
            for (let i = 0; i < handles.length; i++) {
                const h = handles[i];
                h.style.display = isSplit ? '' : 'none';
                if (isSplit) {
                    if (isY) {
                        h.style.top = pct;
                        h.style.left = '50%';
                    } else {
                        h.style.left = pct;
                        h.style.top = '50%';
                    }
                    h.setAttribute('aria-valuenow', rounded);
                }
            }
        };

        const syncButtons = () => {
            const revealBtns = el.querySelectorAll<HTMLElement>('[data-fx-reveal]');
            for (let i = 0; i < revealBtns.length; i++) {
                revealBtns[i].setAttribute('aria-pressed', isRevealedAll ? 'true' : 'false');
                revealBtns[i].classList.toggle('is-active', isRevealedAll);
            }
            el.setAttribute('data-fx-revealed', isRevealedAll ? 'true' : 'false');
        };

        const markInteracted = () => {
            if (!hasInteracted) {
                hasInteracted = true;
                el.setAttribute('data-fx-brushed', 'true');
            }
        };

        const updateSplitFromClient = (clientX: number, clientY: number) => {
            const rect = cachedRect || el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const raw =
                currentOptions.axis === 'y'
                    ? (clientY - rect.top) / rect.height
                    : (clientX - rect.left) / rect.width;
            targetSplitPos = Math.max(0, Math.min(1, raw));
            markInteracted();
            wakeFn?.();
        };

        const triggerReset = () => {
            isRevealedAll = false;
            revealPending = false;
            resetPending = true;
            hasInteracted = false;
            peekElapsed = 0;
            targetSplitPos = Math.max(0, Math.min(1, toNum(currentOptions.restProgress, 0.5)));
            el.removeAttribute('data-fx-brushed');
            syncButtons();
            el.dispatchEvent(new CustomEvent('fluxfx:reset', { bubbles: true }));
            wakeFn?.();
        };

        const triggerRevealToggle = () => {
            if (isRevealedAll) {
                triggerReset();
                return;
            }
            isRevealedAll = true;
            resetPending = false;
            if (toMode(currentOptions.mode) === 'split') {
                const inv = toBool(currentOptions.invert, false);
                targetSplitPos = inv ? 1.0 : 0.0;
            } else {
                revealPending = true;
            }
            markInteracted();
            syncButtons();
            el.dispatchEvent(new CustomEvent('fluxfx:reveal', { bubbles: true }));
            wakeFn?.();
        };

        const updateSuppress = (target: EventTarget | null) => {
            const node = target instanceof HTMLElement ? target : null;
            const overUi = Boolean(node && node.closest(INTERACTIVE_OVERLAY_SEL));
            if (overUi !== suppressStamp) {
                suppressStamp = overUi;
                quad.setUniform('uSuppressStamp', suppressStamp ? 1 : 0);
            }
        };

        const onDblClick = (e: MouseEvent) => {
            const t = e.target as HTMLElement | null;
            if (t?.closest(INTERACTIVE_OVERLAY_SEL)) return;
            if (toBool(currentOptions.resetOnDoubleClick, true)) {
                triggerReset();
            }
        };

        const onClick = (e: MouseEvent) => {
            const t = e.target as HTMLElement | null;
            if (!t) return;
            if (t.closest('[data-fx-reset]')) {
                e.preventDefault();
                triggerReset();
                return;
            }
            if (t.closest('[data-fx-reveal]')) {
                e.preventDefault();
                triggerRevealToggle();
            }
        };

        const onPointerOver = (e: PointerEvent) => updateSuppress(e.target);

        const onPointerDown = (e: PointerEvent) => {
            updateSuppress(e.target);
            if (suppressStamp) return;
            if (toMode(currentOptions.mode) === 'split') {
                cachedRect = el.getBoundingClientRect();
                isSplitDragging = true;
                updateSplitFromClient(e.clientX, e.clientY);
                return;
            }
            markInteracted();
            wakeFn?.();
        };

        const onPointerMove = (e: PointerEvent) => {
            updateSuppress(e.target);
            if (suppressStamp && !isSplitDragging) return;
            if (toMode(currentOptions.mode) === 'split') {
                const reqPress = resolveTriggerPress(currentOptions) > 0.5;
                if (reqPress && !isSplitDragging) return;
                updateSplitFromClient(e.clientX, e.clientY);
                return;
            }
            if (resolveTriggerPress(currentOptions) < 0.5) {
                markInteracted();
            }
        };

        const onPointerUp = () => {
            isSplitDragging = false;
            cachedRect = null;
        };

        const onPointerLeave = () => {
            isSplitDragging = false;
            cachedRect = null;
            if (suppressStamp) {
                suppressStamp = false;
                quad.setUniform('uSuppressStamp', 0);
            }
        };

        const onKeyDown = (e: KeyboardEvent) => {
            if (toMode(currentOptions.mode) !== 'split') return;
            const isY = currentOptions.axis === 'y';
            let handled = false;
            if ((!isY && e.key === 'ArrowLeft') || (isY && e.key === 'ArrowUp')) {
                targetSplitPos = Math.max(0, targetSplitPos - 0.05);
                handled = true;
            } else if ((!isY && e.key === 'ArrowRight') || (isY && e.key === 'ArrowDown')) {
                targetSplitPos = Math.min(1, targetSplitPos + 0.05);
                handled = true;
            } else if (e.key === 'Home') {
                targetSplitPos = 0;
                handled = true;
            } else if (e.key === 'End') {
                targetSplitPos = 1;
                handled = true;
            }
            if (handled) {
                e.preventDefault();
                markInteracted();
                wakeFn?.();
            }
        };

        el.addEventListener('dblclick', onDblClick);
        el.addEventListener('click', onClick);
        el.addEventListener('pointerover', onPointerOver, { passive: true });
        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        el.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp, { passive: true });
        window.addEventListener('pointercancel', onPointerUp, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('keydown', onKeyDown);
        syncButtons();
        syncSplitHandles();

        return {
            isWebGL: true,
            update(timeSec: number, deltaSec: number) {
                const mode = toMode(currentOptions.mode);

                if (mode === 'split') {
                    const dt = Math.min(Math.max(deltaSec, 0.001), 0.05);
                    const lerpAlpha = 1 - Math.exp(-dt * 18);
                    splitPos += (targetSplitPos - splitPos) * lerpAlpha;
                    if (Math.abs(targetSplitPos - splitPos) < 0.0004) {
                        splitPos = targetSplitPos;
                    }
                    quad.setUniform('uSplitPos', splitPos);
                    syncSplitHandles();
                    resetPending = false;
                    revealPending = false;
                    quad.render(timeSec, deltaSec);
                    return;
                }

                if (revealPending) {
                    quad.setUniform('uRevealAll', 1);
                    quad.renderOnce(timeSec, deltaSec);
                    quad.setUniform('uRevealAll', 0);
                    revealPending = false;
                    return;
                }

                if (resetPending) {
                    quad.setUniform('uReset', 1);
                    quad.renderOnce(timeSec, deltaSec);
                    quad.setUniform('uReset', 0);
                    resetPending = false;
                    return;
                }

                // Track visible-frame-relative elapsed time so below-the-fold autoPeek plays cleanly on scroll-in
                const autoPeekOn = toBool(
                    currentOptions.autoPeek,
                    !toBool(currentOptions.persistent, false)
                );
                if (autoPeekOn && !hasInteracted && peekElapsed <= 2.6) {
                    peekElapsed += Math.min(Math.max(deltaSec, 0.004), 0.05);
                    quad.setUniform('uPeekElapsed', peekElapsed);
                }

                quad.render(timeSec, deltaSec);
            },
            setOptions(next: FXOptions) {
                const prevMode = toMode(currentOptions.mode);
                const prevRest = toNum(currentOptions.restProgress, 0.5);
                currentOptions = { ...currentOptions, ...next };
                const nextMode = toMode(currentOptions.mode);
                const nextRest = Math.max(0, Math.min(1, toNum(currentOptions.restProgress, 0.5)));

                if (nextMode === 'split' && (prevMode !== 'split' || nextRest !== prevRest)) {
                    targetSplitPos = nextRest;
                }

                syncTouchAction();
                syncSplitHandles();
                quad.updateOptions({
                    speed: toNum(currentOptions.speed, 1.0),
                    quality: currentOptions.quality ?? 'medium',
                    colors: resolveEffectColors(currentOptions, ['#ff6b2b', '#ffd166', '#ffffff']),
                    theme: currentOptions.theme ?? 'auto',
                    interactive: currentOptions.interactive ?? true,
                    maxDpr: typeof currentOptions.maxDpr === 'number' ? currentOptions.maxDpr : 1.75,
                    uniforms: buildUniforms(currentOptions, splitPos),
                    textures: resolveTextures(currentOptions),
                });
                wakeFn?.();
            },
            pause() {
                quad.pause();
            },
            resume() {
                quad.resume();
            },
            isIdle() {
                if (resetPending || revealPending || isSplitDragging) return false;
                if (toMode(currentOptions.mode) === 'split') {
                    return Math.abs(targetSplitPos - splitPos) < 0.0005 && quad.isIdle;
                }
                const autoPeekOn = toBool(
                    currentOptions.autoPeek,
                    !toBool(currentOptions.persistent, false)
                );
                if (autoPeekOn && !hasInteracted && peekElapsed < 2.4) return false;
                return quad.isIdle;
            },
            onWake(wake) {
                wakeFn = wake;
                quad.onWake(wake);
            },
            destroy() {
                el.removeEventListener('dblclick', onDblClick);
                el.removeEventListener('click', onClick);
                el.removeEventListener('pointerover', onPointerOver);
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('keydown', onKeyDown);
                el.style.touchAction = prevTouchAction;
                el.classList.remove('fxp-gl-active');
                el.removeAttribute('data-fx-brushed');
                el.removeAttribute('data-fx-revealed');
                quad.destroy();
                savedChildOpacity.forEach((orig, img) => {
                    img.style.opacity = orig;
                    img.style.pointerEvents = '';
                });
                savedChildOpacity.clear();
            },
        };
    },
};
