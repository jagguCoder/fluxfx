import { DEFAULT_VERTEX_SHADER } from '../../core/ShaderCache';
import { WebGLQuad, type WebGLQuadOptions } from '../../core/webGLQuad';
import { resolveEffectColors, resolveBgUniforms } from './factory';
import { GLSL_NOISE, optBool, optNum, optStr } from './helpers';
import type { FXOptions, FXPlugin, UniformValue } from '../../core/types';

const FEEDBACK_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevFrame;
uniform float uDelta;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform vec2 uMouseVel;
uniform float uMouseDown;
uniform float uMouseActive;
uniform float uReset;
uniform float uHeal;
uniform float uRadius;
`;

const DISPLAY_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform sampler2D uBaseTex;
uniform sampler2D uRevealTex;
uniform sampler2D uDepthTex;
uniform float uBaseTexReady;
uniform float uRevealTexReady;
uniform float uDepthTexReady;
uniform vec2 uBaseTexSize;
uniform vec2 uRevealTexSize;
uniform vec2 uDepthTexSize;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uFit;
uniform vec2 uPosition;
uniform float uFiberWidth;
uniform float uShadowStrength;
uniform float uDepthScale;
uniform float uEdgeRoughness;
uniform vec3 uColor1;
uniform vec3 uColor3;
uniform vec3 uPaperColor;
uniform float uHasPaperColor;
uniform vec3 uShadowColor;
uniform float uHasShadowColor;
`;

const FRACTURE_FEEDBACK = `${FEEDBACK_HEADER}

float samplePrev(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture(uPrevFrame, uv).r;
}

void main() {
  if (uReset > 0.5) {
    fragColor = vec4(0.0);
    return;
  }

  float prev = texture(uPrevFrame, vUv).r;
  float mask = prev;

  // Frame-rate independent isotropic Eikonal level-set erosion
  if (uHeal > 0.001) {
    float dtScale = clamp(uDelta * 60.0, 0.25, 2.5);
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    float c = samplePrev(vUv);
    float t = samplePrev(vUv + vec2(0.0, texel.y));
    float b = samplePrev(vUv - vec2(0.0, texel.y));
    float l = samplePrev(vUv - vec2(texel.x, 0.0));
    float r = samplePrev(vUv + vec2(texel.x, 0.0));
    float tl = samplePrev(vUv + vec2(-texel.x, texel.y));
    float tr = samplePrev(vUv + vec2(texel.x, texel.y));
    float bl = samplePrev(vUv + vec2(-texel.x, -texel.y));
    float br = samplePrev(vUv + vec2(texel.x, -texel.y));

    float avg9 = c * 0.25
      + (t + b + l + r) * 0.125
      + (tl + tr + bl + br) * 0.0625;

    float gx = (tr + 2.0 * r + br - tl - 2.0 * l - bl) * 0.125;
    float gy = (bl + 2.0 * b + br - tl - 2.0 * t - tr) * 0.125;
    float gradMag = length(vec2(gx, gy));

    float speedPx = clamp(uHeal, 0.0, 2.5) * 0.85 * dtScale;
    float smoothed = mix(prev, avg9, clamp(0.12 * dtScale, 0.04, 0.30));
    mask = max(0.0, smoothed - speedPx * gradMag);
    if (mask < 0.012) mask = 0.0;
  }

  // Smooth conical/bell capsule stamp (sharp fractal cut happens in display)
  bool pointerInside = uMouseActive > 0.05
    && uMouse.x >= 0.0 && uMouse.x <= 1.0
    && uMouse.y >= 0.0 && uMouse.y <= 1.0;

  float moveSpeed = length(uMouseVel);
  if (pointerInside && (moveSpeed > 0.0015 || uMouseDown > 0.5)) {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float stepDt = clamp(uDelta, 0.004, 0.05);
    vec2 prevMouse = uMouse - clamp(uMouseVel * stepDt * 1.4, vec2(-0.18), vec2(0.18));
    vec2 pa = (vUv - prevMouse) * aspect;
    vec2 ba = (uMouse - prevMouse) * aspect;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    float d = length(pa - ba * h);

    float rad = max(0.07, uRadius * (uMouseDown > 0.5 ? 1.35 : 1.0));
    float dome = clamp(1.0 - d / rad, 0.0, 1.0);
    float stamp = pow(dome, 1.15);
    mask = max(mask, stamp);
  }

  fragColor = vec4(mask, 0.0, 0.0, 1.0);
}`;

const FRACTURE_DISPLAY = `${DISPLAY_HEADER}
${GLSL_NOISE}

float fbm(vec2 p) {
  return fxFbm(p, 4);
}

float fbm2(vec2 p) {
  return fxFbm(p, 2);
}

float fbm3(vec2 p) {
  return fxFbm(p, 3);
}

float evalFractureThreshold(vec2 uv, vec2 aspect, out float outMicro, out vec2 outWp) {
  vec2 p = uv * aspect;
  vec2 warp = vec2(fbm(p * 3.1 + vec2(1.7, 9.2)), fbm(p * 3.1 + vec2(8.3, 2.8))) - 0.5;
  vec2 wp = p + warp * 0.18;
  outWp = wp;

  float macroRip = 1.0 - abs(fbm(wp * 4.4 * vec2(1.0, 1.35)) * 2.0 - 1.0);
  float mesoTeeth = 1.0 - abs(fbm(wp * 15.5) * 2.0 - 1.0);
  float microFiber = fbm(p * 86.0 + warp * 2.6);
  outMicro = microFiber;

  float tearAmp = clamp(uEdgeRoughness, 0.0, 1.0) * 0.50;
  float crack = (macroRip - 0.52) * 0.62 + (mesoTeeth - 0.50) * 0.28 + (microFiber - 0.5) * 0.14;
  return 0.46 + crack * tearAmp;
}

float evalFractureThresholdLite2(vec2 uv, vec2 aspect) {
  vec2 p = uv * aspect;
  vec2 warp = vec2(fbm2(p * 3.1 + vec2(1.7, 9.2)), fbm2(p * 3.1 + vec2(8.3, 2.8))) - 0.5;
  vec2 wp = p + warp * 0.18;
  float macroRip = 1.0 - abs(fbm2(wp * 4.4 * vec2(1.0, 1.35)) * 2.0 - 1.0);
  float mesoTeeth = 1.0 - abs(fbm2(wp * 15.5) * 2.0 - 1.0);
  float tearAmp = clamp(uEdgeRoughness, 0.0, 1.0) * 0.50;
  float crack = (macroRip - 0.52) * 0.62 + (mesoTeeth - 0.50) * 0.28;
  return 0.46 + crack * tearAmp;
}

float evalFractureThresholdLite3(vec2 uv, vec2 aspect) {
  vec2 p = uv * aspect;
  vec2 warp = vec2(fbm3(p * 3.1 + vec2(1.7, 9.2)), fbm3(p * 3.1 + vec2(8.3, 2.8))) - 0.5;
  vec2 wp = p + warp * 0.18;
  float macroRip = 1.0 - abs(fbm3(wp * 4.4 * vec2(1.0, 1.35)) * 2.0 - 1.0);
  float mesoTeeth = 1.0 - abs(fbm3(wp * 15.5) * 2.0 - 1.0);
  float tearAmp = clamp(uEdgeRoughness, 0.0, 1.0) * 0.50;
  float crack = (macroRip - 0.52) * 0.62 + (mesoTeeth - 0.50) * 0.28;
  return 0.46 + crack * tearAmp;
}

float evalHolePhi(vec2 uv, vec2 aspect) {
  float s = texture(uFeedback, clamp(uv, 0.0, 1.0)).r;
  return s - evalFractureThresholdLite3(uv, aspect);
}

float evalHolePhiFast(vec2 uv, vec2 aspect) {
  float s = texture(uFeedback, clamp(uv, 0.0, 1.0)).r;
  return s - evalFractureThresholdLite2(uv, aspect);
}

vec2 computeFitUv(vec2 uv, vec2 res, vec2 texSize, float fitMode, vec2 align) {
  float canvasAspect = res.x / max(res.y, 1.0);
  float texAspect = texSize.x / max(texSize.y, 1.0);
  float r = canvasAspect / max(texAspect, 0.0001);

  vec2 scale = vec2(1.0);
  if (fitMode < 0.5) {
    if (r > 1.0) scale = vec2(1.0, 1.0 / r);
    else scale = vec2(r, 1.0);
  } else {
    if (r > 1.0) scale = vec2(r, 1.0);
    else scale = vec2(1.0, 1.0 / r);
  }

  return (uv - align) * scale + align;
}

void main() {
  if (uBaseTexReady < 0.5) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) fragColor = vec4(uBgColor, 1.0);
    else fragColor = vec4(0.0);
    return;
  }

  vec2 baseUv = computeFitUv(vUv, uResolution, max(uBaseTexSize, vec2(1.0)), uFit, uPosition);
  bool inBase = baseUv.x >= 0.0 && baseUv.x <= 1.0 && baseUv.y >= 0.0 && baseUv.y <= 1.0;
  if (!inBase) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) fragColor = vec4(uBgColor, 1.0);
    else fragColor = vec4(0.0);
    return;
  }

  float depth = 0.5;
  if (uDepthTexReady > 0.5) {
    vec2 depthUv = computeFitUv(vUv, uResolution, max(uDepthTexSize, vec2(1.0)), uFit, uPosition);
    depth = texture(uDepthTex, vec2(depthUv.x, 1.0 - depthUv.y)).r;
  }

  vec2 pointer = uMouse - vec2(0.5);
  vec2 parallax = (vec2(depth - 0.5) * uDepthScale) * pointer;

  vec4 baseCol = texture(uBaseTex, clamp(vec2(baseUv.x, 1.0 - baseUv.y) + parallax, 0.0, 1.0));
  vec3 baseColor = baseCol.rgb;

  vec3 revealColor = baseColor;
  if (uRevealTexReady > 0.5) {
    vec2 revUv = computeFitUv(vUv, uResolution, max(uRevealTexSize, vec2(1.0)), uFit, uPosition);
    revealColor = texture(uRevealTex, clamp(vec2(revUv.x, 1.0 - revUv.y) + parallax, 0.0, 1.0)).rgb;
  }

  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  vec2 invAspect = vec2(1.0 / aspect.x, 1.0);
  float S = texture(uFeedback, vUv).r;

  float gStep = 0.004;
  float sR = texture(uFeedback, clamp(vUv + vec2( gStep * invAspect.x, 0.0), 0.0, 1.0)).r;
  float sL = texture(uFeedback, clamp(vUv + vec2(-gStep * invAspect.x, 0.0), 0.0, 1.0)).r;
  float sT = texture(uFeedback, clamp(vUv + vec2(0.0,  gStep), 0.0, 1.0)).r;
  float sB = texture(uFeedback, clamp(vUv + vec2(0.0, -gStep), 0.0, 1.0)).r;
  vec2 gradVec = vec2(sR - sL, sT - sB);
  float gradLen = length(gradVec);
  vec2 uphillIso = gradLen > 1e-4 ? (gradVec / gradLen) : vec2(0.0);
  vec2 uphillUv = uphillIso * invAspect;

  // Coarse early-out including max flange reach (0.036 UV)
  float maxProbe = max(S, texture(uFeedback, clamp(vUv + uphillUv * 0.036, 0.0, 1.0)).r);
  if (maxProbe < 0.16) {
    fragColor = vec4(baseColor, 1.0);
    return;
  }

  float microFiber;
  vec2 wp;
  float thresholdHole = evalFractureThreshold(vUv, aspect, microFiber, wp);
  float phiHole = S - thresholdHole;

  // High-contrast independent peel width: thin ~3px, wide ~18-22px ragged pulp
  float peelMacro = smoothstep(0.28, 0.72, fbm(wp * 5.0 + vec2(11.3, 4.7)));
  float peelMeso  = smoothstep(0.26, 0.74, fbm(wp * 16.5 + vec2(3.1, 8.9)));
  float peelMix   = clamp(peelMacro * 0.72 + peelMeso * 0.28, 0.0, 1.0);
  float rimScale  = mix(0.35, 1.45, clamp(uFiberWidth, 0.0, 1.0));
  float flangeUv  = mix(0.0045, 0.026, pow(peelMix, 1.1)) * rimScale + (microFiber - 0.5) * 0.0045;
  flangeUv = max(0.0025, flangeUv);

  // Uphill hole-anchored outer cut: no hollow worms when the hole closes
  float phiHalf = evalHolePhi(vUv + uphillUv * (flangeUv * 0.5), aspect);
  float phiFull = evalHolePhi(vUv + uphillUv * flangeUv, aspect);
  float phiTopCoat = max(phiHole, max(phiHalf, phiFull));

  float aaHole = max(fwidth(phiHole), 0.003);
  float aaTop  = max(fwidth(phiTopCoat), 0.003);
  float hole = smoothstep(-aaHole, aaHole, phiHole);
  float topRipped = smoothstep(-aaTop, aaTop, phiTopCoat);
  float paperFlange = clamp(topRipped - hole, 0.0, 1.0);

  // Fibrous white cellulose pulp + curled edge
  float flangePos = clamp(phiTopCoat / max(phiTopCoat - phiHole, 0.004), 0.0, 1.0);
  float fiberGrain = fbm(vUv * aspect * 135.0 + wp * 0.8);
  float finePulp = 0.84 + 0.16 * fiberGrain;
  float outerBevel = mix(0.76, 1.0, smoothstep(0.0, 0.18, flangePos));
  float innerCurl  = mix(1.03, 0.90, smoothstep(0.72, 1.0, flangePos));
  vec3 basePaperTint = uHasPaperColor > 0.5 ? uPaperColor : uColor1;
  vec3 paperColor  = basePaperTint * finePulp * outerBevel * innerCurl;

  // Matching jagged cast shadow onto revealed layer
  vec2 shOff1 = vec2(-0.011, 0.014) * invAspect;
  vec2 shOff2 = vec2(-0.024, 0.030) * invAspect;
  float phiSh1 = evalHolePhiFast(vUv + shOff1, aspect);
  float phiSh2 = evalHolePhiFast(vUv + shOff2, aspect);
  float shCore = hole * (1.0 - smoothstep(-0.035, 0.035, phiSh1));
  float shSoft = hole * (1.0 - smoothstep(-0.12, 0.08, phiSh2));
  float castShadow = clamp((shCore * 0.56 + shSoft * 0.28) * clamp(uShadowStrength, 0.0, 1.5), 0.0, 0.82);

  vec3 shadowTint = uHasShadowColor > 0.5 ? uShadowColor : min(uColor3, vec3(0.25));
  vec3 revealShaded = mix(revealColor, revealColor * shadowTint, castShadow);
  vec3 col = mix(baseColor, revealShaded, hole);
  col = mix(col, paperColor, paperFlange);
  fragColor = vec4(col, 1.0);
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

function firstString(options: FXOptions, ...keys: string[]): string {
  for (const key of keys) {
    const value = options[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return '';
}

function resolveTextures(options: FXOptions): Record<string, string> {
  return {
    uBaseTex: firstString(options, 'baseSrc', 'topSrc', 'baseImage', 'image'),
    uRevealTex: firstString(options, 'revealSrc', 'bottomSrc', 'revealImage'),
    uDepthTex: firstString(options, 'depthMap', 'depthSrc'),
  };
}

function resolveUniforms(options: FXOptions): Record<string, UniformValue> {
  const bg = resolveBgUniforms(options, '#0b0f14');
  const paper = resolveBgUniforms(
    { bgColor: options.paperColor as string | undefined ?? options.paperTint as string | undefined },
    '#f2efe7'
  );
  const shadow = resolveBgUniforms({ bgColor: options.shadowColor as string | undefined }, '#090b10');
  const persistent = optBool(options, 'persistent', false);
  return {
    uBgColor: bg.uBgColor,
    uHasBgColor: bg.uHasBgColor,
    uTransparentBg: bg.uTransparentBg,
    uPaperColor: paper.uBgColor,
    uHasPaperColor: paper.uHasBgColor,
    uShadowColor: shadow.uBgColor,
    uHasShadowColor: shadow.uHasBgColor,
    uFiberWidth: optNum(options, 'fiberWidth', 0.72),
    uHeal: persistent ? 0.0 : optNum(options, 'heal', 0.45),
    uRadius: optNum(options, 'radius', optNum(options, 'tearRadius', 0.18)),
    uEdgeRoughness: optNum(options, 'edgeRoughness', 0.78),
    uShadowStrength: optNum(options, 'shadowStrength', 1.15),
    uDepthScale: optNum(options, 'depthScale', 0.02),
    uFit: resolveFitValue(options.fit),
    uPosition: resolvePositionVec(options.position),
  };
}

function buildQuadOptions(options: FXOptions): WebGLQuadOptions {
  return {
    fragmentShader: FRACTURE_DISPLAY,
    feedbackShader: FRACTURE_FEEDBACK,
    feedbackFloat: true,
    feedbackScale: 0.5,
    speed: typeof options.speed === 'number' ? options.speed : 1.0,
    quality: (options.quality as 'low' | 'medium' | 'high') ?? 'medium',
    colors: resolveEffectColors(options, ['#f2efe7', '#d8d4cb', '#090b10']),
    uniforms: { ...resolveUniforms(options), uReset: 0 },
    textures: resolveTextures(options),
    theme: options.theme,
    lightColors: options.lightColors,
    darkColors: options.darkColors,
    scrollColors: options.scrollColors,
    trackScroll: options.trackScroll ?? false,
    layer: options.layer,
    preserveBg: options.preserveBg,
    adaptToSurface: options.adaptToSurface,
    overlayOpacity: options.overlayOpacity,
    interactive: options.interactive !== false,
    dynamicResolution: options.dynamicResolution ?? false,
    offscreen: options.offscreen ?? true,
    minDpr: options.minDpr,
    maxDpr: options.maxDpr,
    feedbackMaxDim:
      typeof options.feedbackMaxDim === 'number' ? options.feedbackMaxDim : undefined,
    respectReducedMotion: options.respectReducedMotion,
  };
}

export const fractureSurfaceRevealEffect: FXPlugin = {
  name: 'fracture-surface-reveal',
  mount(el, options) {
    const quad = new WebGLQuad(el, {
      ...buildQuadOptions(options),
      vertexShader: DEFAULT_VERTEX_SHADER,
    });

    let currentOptions: FXOptions = { ...options };
    let resetPending = false;
    const onDblClick = () => {
      if (optBool(currentOptions, 'resetOnDoubleClick', true)) resetPending = true;
    };
    el.addEventListener('dblclick', onDblClick);

    return {
      isWebGL: true,
      update(time, delta) {
        if (resetPending) {
          quad.setUniform('uReset', 1);
          quad.renderOnce(time, delta);
          quad.setUniform('uReset', 0);
          resetPending = false;
          return;
        }
        quad.render(time, delta);
      },
      setOptions(next) {
        currentOptions = { ...currentOptions, ...next };
        quad.updateOptions({
          ...buildQuadOptions(currentOptions),
          vertexShader: DEFAULT_VERTEX_SHADER,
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
        el.removeEventListener('dblclick', onDblClick);
        quad.destroy();
      },
    };
  },
};