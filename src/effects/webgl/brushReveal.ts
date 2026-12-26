import { discoverElementTextureHints } from '../../core/lcp';
import { createWebGLEffect, resolveBgUniforms } from './factory';
import type { FXOptions, FXPlugin } from '../../core/types';
import { brushRevealMultiEffect } from './brushRevealMulti';

const BRUSH_REVEAL_FEEDBACK_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevFrame;
uniform float uTime;
uniform float uDelta;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform vec2 uMouseVel;
uniform float uMouseDown;
uniform float uMouseActive;
uniform float uSpeed;
uniform float uDissipation;
uniform float uRadius;
uniform float uAmbient;
uniform float uClickReveal;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float speed = clamp(uSpeed, 0.25, 3.0);

  vec4 c = texture(uPrevFrame, vUv);
  vec4 l = texture(uPrevFrame, vUv - vec2(texel.x, 0.0));
  vec4 r = texture(uPrevFrame, vUv + vec2(texel.x, 0.0));
  vec4 d = texture(uPrevFrame, vUv - vec2(0.0, texel.y));
  vec4 u = texture(uPrevFrame, vUv + vec2(0.0, texel.y));

  float blurMask = (l.r + r.r + d.r + u.r) * 0.25;
  float hold = pow(clamp(uDissipation, 0.85, 0.9995), dt * 60.0 * speed);

  float n = valueNoise(vUv * 14.0 + vec2(uTime * 0.25, -uTime * 0.18));
  float prevMask = mix(c.r, blurMask, 0.14) * hold;
  if (uDissipation < 0.9985) {
    prevMask = max(0.0, prevMask - dt * 0.015 * (1.0 + (1.0 - n) * 0.6));
  }

  float brushVal = 0.0;
  vec2 p = vUv * vec2(aspect, 1.0);
  float baseRad = clamp(uRadius, 0.02, 0.65);

  if (uMouseActive > 0.01) {
    vec2 curM = uMouse * vec2(aspect, 1.0);
    vec2 prevM = clamp(uMouse - uMouseVel * dt, vec2(0.0), vec2(1.0)) * vec2(aspect, 1.0);
    float dist = sdSegment(p, prevM, curM);

    float velBoost = 1.0 + min(length(uMouseVel) * 0.12, 0.45);
    float clickBoost = (uClickReveal > 0.5 && uMouseDown > 0.5) ? 1.5 : 1.0;
    float rad = baseRad * velBoost * clickBoost;

    float organicDist = dist + (n - 0.5) * rad * 0.28;
    float stroke = 1.0 - smoothstep(rad * 0.24, rad, organicDist);
    brushVal = max(brushVal, stroke * clamp(uMouseActive, 0.0, 1.0));
  }

  if (uAmbient > 0.5 && uMouseActive < 0.25) {
    float t = uTime * 0.55 * speed;
    vec2 ambCenter = vec2(
      0.5 + 0.13 * sin(t) + 0.04 * cos(t * 2.1),
      0.54 + 0.11 * cos(t * 0.82)
    ) * vec2(aspect, 1.0);
    float ambDist = length(p - ambCenter);
    float ambRad = baseRad * 0.88;
    float ambStroke = 1.0 - smoothstep(ambRad * 0.25, ambRad, ambDist + (n - 0.5) * ambRad * 0.28);
    brushVal = max(brushVal, ambStroke * 0.82 * (1.0 - smoothstep(0.0, 0.25, uMouseActive)));
  }

  float nextMask = clamp(max(prevMask, brushVal), 0.0, 1.0);
  float freshEdge = clamp(mix(c.g * 0.88, brushVal, 0.45), 0.0, 1.0);

  fragColor = vec4(nextMask, freshEdge, 0.0, 1.0);
}`;

const BRUSH_REVEAL_DISPLAY_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform sampler2D uBaseTex;
uniform sampler2D uRevealTex;
uniform vec2 uBaseTexSize;
uniform vec2 uRevealTexSize;
uniform float uBaseTexReady;
uniform float uRevealTexReady;

uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform vec3 uColor1;
uniform vec3 uColor2;

uniform float uFit;
uniform vec2 uPosition;
uniform float uSoftness;
uniform float uEdgeNoise;
uniform float uEdgeGlow;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise(p);
    p = rot * p * 2.07 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

vec2 computeFitUv(vec2 uv, vec2 res, vec2 texSize, float fitMode, vec2 align) {
  float canvasAspect = res.x / max(res.y, 1.0);
  float texAspect = texSize.x / max(texSize.y, 1.0);
  float r = canvasAspect / max(texAspect, 0.0001);

  vec2 scale = vec2(1.0);
  if (fitMode < 0.5) {
    // cover
    if (r > 1.0) {
      scale = vec2(1.0, 1.0 / r);
    } else {
      scale = vec2(r, 1.0);
    }
  } else {
    // contain
    if (r > 1.0) {
      scale = vec2(r, 1.0);
    } else {
      scale = vec2(1.0, 1.0 / r);
    }
  }

  return (uv - align) * scale + align;
}

void main() {
  if (uBaseTexReady < 0.5) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
      fragColor = vec4(uBgColor, 1.0);
    } else {
      fragColor = vec4(0.0);
    }
    return;
  }

  vec2 baseUv = computeFitUv(vUv, uResolution, max(uBaseTexSize, vec2(1.0)), uFit, uPosition);
  bool inBase = baseUv.x >= 0.0 && baseUv.x <= 1.0 && baseUv.y >= 0.0 && baseUv.y <= 1.0;

  if (!inBase) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
      fragColor = vec4(uBgColor, 1.0);
    } else {
      fragColor = vec4(0.0);
    }
    return;
  }

  vec2 baseSampleUv = vec2(baseUv.x, 1.0 - baseUv.y);
  vec4 baseCol = texture(uBaseTex, baseSampleUv);

  if (uRevealTexReady < 0.5) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
      fragColor = vec4(mix(uBgColor, baseCol.rgb, baseCol.a), 1.0);
    } else {
      fragColor = vec4(baseCol.rgb * baseCol.a, baseCol.a);
    }
    return;
  }

  vec2 fboTexel = 1.0 / max(vec2(textureSize(uFeedback, 0)), vec2(1.0));
  float m = texture(uFeedback, vUv).r;
  float mL = texture(uFeedback, vUv - vec2(fboTexel.x * 2.0, 0.0)).r;
  float mR = texture(uFeedback, vUv + vec2(fboTexel.x * 2.0, 0.0)).r;
  float mD = texture(uFeedback, vUv - vec2(0.0, fboTexel.y * 2.0)).r;
  float mU = texture(uFeedback, vUv + vec2(0.0, fboTexel.y * 2.0)).r;
  vec2 grad = vec2(mR - mL, mU - mD);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 noiseCoord = vUv * vec2(aspect, 1.0) * 16.0;
  float nMacro = fbm(noiseCoord + vec2(uTime * 0.08, -uTime * 0.06));
  float nGrain = hash21(floor(vUv * uResolution * 0.55) + fract(uTime * 0.25));
  float dissolveNoise = mix(nMacro, nGrain, 0.24);

  // Zero noise outside touched mask (m=0) or inside solid core (m=1)
  float edgeEnvelope = sin(clamp(m, 0.0, 1.0) * 3.14159265);
  float perturbed = m + (dissolveNoise - 0.5) * clamp(uEdgeNoise, 0.0, 0.9) * edgeEnvelope;
  float soft = clamp(uSoftness, 0.015, 0.49);
  float revealMask = smoothstep(0.5 - soft, 0.5 + soft, perturbed) * smoothstep(0.0, 0.02, m);

  vec2 revUv = computeFitUv(vUv, uResolution, max(uRevealTexSize, vec2(1.0)), uFit, uPosition);
  vec2 revSampleUv = clamp(vec2(revUv.x, 1.0 - revUv.y) + grad * 0.0045 * edgeEnvelope, 0.0, 1.0);
  vec4 revCol = texture(uRevealTex, revSampleUv);

  vec3 col = mix(baseCol.rgb, revCol.rgb, revealMask);
  float outAlpha = mix(baseCol.a, revCol.a, revealMask);

  float edgeBand = 4.0 * revealMask * (1.0 - revealMask);
  vec3 shimmer = mix(uColor1, uColor2, 0.5 + 0.5 * nMacro);
  col = clamp(col + shimmer * edgeBand * clamp(uEdgeGlow, 0.0, 1.5) * 0.5, 0.0, 1.0);

  if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
    fragColor = vec4(mix(uBgColor, col, outAlpha), 1.0);
    return;
  }

  fragColor = vec4(col * outAlpha, outAlpha);
}`;

function resolveFitValue(fit: unknown): number {
    return String(fit ?? 'cover').trim().toLowerCase() === 'contain' ? 1.0 : 0.0;
}

function resolvePositionVec(position: unknown): [number, number] {
    const raw = String(position ?? 'center').trim().toLowerCase();
    if (raw === 'bottom') return [0.5, 0.0];
    if (raw === 'top') return [0.5, 1.0];
    return [0.5, 0.5];
}

function resolveImageUrl(val: unknown): string {
    return typeof val === 'string' ? val.trim() : '';
}

function resolveBooleanFlag(val: unknown, fallback: boolean): number {
    if (typeof val === 'boolean') return val ? 1.0 : 0.0;
    if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true') return 1.0;
        if (lower === 'false') return 0.0;
    }
    if (typeof val === 'number') return val > 0.5 ? 1.0 : 0.0;
    return fallback ? 1.0 : 0.0;
}

const brushRevealImageEffect = createWebGLEffect({
    name: 'brush-reveal',
    fragmentShader: BRUSH_REVEAL_DISPLAY_FRAGMENT,
    feedbackShader: BRUSH_REVEAL_FEEDBACK_FRAGMENT,
    feedbackFloat: true,
    defaultColors: ['#ff6b2b', '#ffd166', '#ffffff'],
    resolveTextures(options: FXOptions, el?: HTMLElement) {
        const hints = el ? discoverElementTextureHints(el) : null;
        return {
            uBaseTex: resolveImageUrl(options.baseImage ?? options.image) || (hints?.primarySrc ?? ''),
            uRevealTex: resolveImageUrl(options.revealImage) || (hints?.revealSrc ?? ''),
        };
    },
    resolveUniforms(options: FXOptions) {
        const bg = resolveBgUniforms(options, '#000000');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
            uRadius: typeof options.radius === 'number' ? options.radius : 0.13,
            uSoftness: typeof options.softness === 'number' ? options.softness : 0.22,
            uEdgeNoise: typeof options.edgeNoise === 'number' ? options.edgeNoise : 0.38,
            uEdgeGlow: typeof options.edgeGlow === 'number' ? options.edgeGlow : 0.24,
            uDissipation: typeof options.dissipation === 'number' ? options.dissipation : 0.985,
            uFit: resolveFitValue(options.fit),
            uPosition: resolvePositionVec(options.position),
            uAmbient: resolveBooleanFlag(options.ambient, false),
            uClickReveal: resolveBooleanFlag(options.clickReveal, true),
        };
    },
});

function shouldUseMultiBrush(el: HTMLElement, options: FXOptions): boolean {
    if (
        options.topSrc !== undefined ||
        options.bottomSrc !== undefined ||
        options.baseSrc !== undefined ||
        options.revealSrc !== undefined ||
        options.mode !== undefined ||
        options.persistent !== undefined ||
        options.trigger !== undefined ||
        options.resetOnDoubleClick !== undefined ||
        options.autoPeek !== undefined ||
        options.divider !== undefined ||
        options.dividerColor !== undefined ||
        options.restProgress !== undefined ||
        options.axis !== undefined ||
        options.invert !== undefined ||
        options.heal !== undefined ||
        options.grain !== undefined
    ) {
        return true;
    }
    return Boolean(el.querySelector('[data-fx-top], [data-fx-bottom], [data-fx-reset], [data-fx-reveal]'));
}

export const brushRevealEffect: FXPlugin = {
    name: 'brush-reveal',
    mount(el, options) {
        if (shouldUseMultiBrush(el, options)) {
            return brushRevealMultiEffect.mount(el, options);
        }
        return brushRevealImageEffect.mount(el, options);
    },
};
