import { createWebGLEffect, isHexLight, resolveBgUniforms } from './factory';

const AETHERIA_FEEDBACK_FRAGMENT = `#version 300 es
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
uniform float uCurl;

vec2 decodeVel(vec4 s) {
  if (s.r < 0.01 && s.g < 0.01) return vec2(0.0);
  return (s.rg - 0.5) * 2.0;
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  vec4 c = texture(uPrevFrame, vUv);
  vec4 l = texture(uPrevFrame, vUv - vec2(texel.x, 0.0));
  vec4 r = texture(uPrevFrame, vUv + vec2(texel.x, 0.0));
  vec4 d = texture(uPrevFrame, vUv - vec2(0.0, texel.y));
  vec4 u = texture(uPrevFrame, vUv + vec2(0.0, texel.y));

  vec2 vel = decodeVel(c);
  vec2 vL = decodeVel(l);
  vec2 vR = decodeVel(r);
  vec2 vD = decodeVel(d);
  vec2 vU = decodeVel(u);

  float curl = (vR.y - vL.y) - (vU.x - vD.x);
  vec2 grad = vec2(abs(vU.y) - abs(vD.y), abs(vR.x) - abs(vL.x));
  float gradLen = length(grad);
  vec2 swirlDir = gradLen > 1e-5 ? (grad / gradLen) : vec2(0.0);
  vel += vec2(swirlDir.y, -swirlDir.x) * curl * uCurl * dt * 1.5;

  vec2 backUv = clamp(vUv - vel * dt * 0.52 * clamp(uSpeed, 0.25, 3.0), texel, 1.0 - texel);
  vec4 adv = texture(uPrevFrame, backUv);
  vec2 advVel = decodeVel(adv);

  vec2 avgVel = (vL + vR + vD + vU) * 0.25;
  vec2 avgInk = (l.ba + r.ba + d.ba + u.ba) * 0.25;

  float velDecay = pow(clamp(uDissipation * 0.982, 0.88, 0.992), dt * 60.0);
  float inkDecay = pow(clamp(uDissipation + 0.005, 0.92, 0.998), dt * 60.0);

  vel = mix(advVel, avgVel, 0.09) * velDecay;
  vec2 ink = mix(adv.ba, avgInk, 0.032) * inkDecay;

  float t = uTime * 0.45;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float phase = t * (0.48 + fi * 0.13) + fi * 2.1;
    vec2 plumePos = vec2(
      0.55 + 0.24 * cos(phase * 0.9 + fi),
      0.50 + 0.24 * sin(phase * 1.15 - fi * 0.7)
    );
    float ang = phase * 1.4 + fi * 1.7;
    vec2 plumeDir = vec2(cos(ang), sin(ang)) * 0.28;
    float pulse = 0.5 + 0.5 * sin(t * 1.6 + fi * 2.3);

    vec2 dp = (vUv - plumePos) * vec2(aspect, 1.0);
    float splat = exp(-dot(dp, dp) / max(uRadius * 1.35, 0.002));
    vel += plumeDir * splat * dt * 3.6;
    ink.x += splat * pulse * dt * 0.95;
    ink.y += splat * (1.0 - pulse * 0.65) * dt * 0.75;
  }

  if (uMouseActive > 0.01) {
    vec2 diff = (vUv - uMouse) * vec2(aspect, 1.0);
    float distSq = dot(diff, diff);
    float brush = exp(-distSq / max(uRadius, 0.001));

    float mSpeed = length(uMouseVel);
    if (mSpeed > 0.002) {
      float dtNorm = clamp(dt * 60.0, 0.25, 2.5);
      vec2 push = clamp(uMouseVel, vec2(-3.4), vec2(3.4));
      vel += push * brush * 0.46 * dtNorm;
      float deposit = min(mSpeed * 0.46, 1.0) * brush * dtNorm;
      float tintPhase = 0.5 + 0.5 * sin(uTime * 1.15);
      ink.x += deposit * (0.55 + 0.45 * tintPhase);
      ink.y += deposit * (0.45 + 0.55 * (1.0 - tintPhase));
    }

    if (uMouseDown > 0.5) {
      float dLen = length(diff);
      vec2 radial = dLen > 1e-5 ? (diff / dLen) : vec2(0.0, 1.0);
      float bloom = exp(-distSq / max(uRadius * 2.3, 0.003));
      vel += radial * bloom * 0.75 * dt * 12.0;
      ink += vec2(0.85, 0.9) * bloom * dt * 5.6;
    }
  }

  vel = clamp(vel, vec2(-0.96), vec2(0.96));
  ink = clamp(ink, vec2(0.0), vec2(1.0));
  vec2 encVel = clamp(vel * 0.5 + 0.5, vec2(0.02), vec2(0.98));

  fragColor = vec4(encVel, ink);
}`;

const AETHERIA_DISPLAY_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uHasExplicitLightMode;
uniform float uTransparentBg;
uniform float uLightMode;
uniform float uTheme;
uniform float uAbsorptionGain;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 fboTexel = 1.0 / max(vec2(textureSize(uFeedback, 0)), vec2(1.0));
  vec4 fbo = texture(uFeedback, vUv);

  float pA = fbo.b;
  float pB = fbo.a;

  float hC = pA * 0.72 + pB * 0.58;
  float hL = dot(texture(uFeedback, vUv - vec2(fboTexel.x * 2.0, 0.0)).ba, vec2(0.72, 0.58));
  float hR = dot(texture(uFeedback, vUv + vec2(fboTexel.x * 2.0, 0.0)).ba, vec2(0.72, 0.58));
  float hT = dot(texture(uFeedback, vUv + vec2(0.0, fboTexel.y * 2.0)).ba, vec2(0.72, 0.58));
  float hB = dot(texture(uFeedback, vUv - vec2(0.0, fboTexel.y * 2.0)).ba, vec2(0.72, 0.58));

  vec3 normal = normalize(vec3((hL - hR) * 2.3, (hB - hT) * 2.3, 0.42));
  vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.75));
  float diffuse = clamp(dot(normal, lightDir), 0.0, 1.0);
  float rimSheen = pow(clamp(dot(normal, normalize(vec3(0.4, 0.6, 0.7))), 0.0, 1.0), 8.0);

  vec3 tintMix = normalize(uColor1 * pA + uColor2 * pB + uColor3 * (pA * pB * 1.8) + vec3(0.0001));
  float totalInk = (pA + pB * 0.85) * uAbsorptionGain;

  float darkAmt = clamp(uTheme, 0.0, 1.0);
  float effectiveLightMode = uHasExplicitLightMode > 0.5
    ? clamp(uLightMode, 0.0, 1.0)
    : (1.0 - darkAmt);
  vec3 effectiveBg = uHasBgColor > 0.5
    ? uBgColor
    : mix(vec3(0.96, 0.953, 0.933), vec3(0.032, 0.04, 0.075), darkAmt);

  vec3 transmittance = exp(-tintMix * totalInk * 1.35);
  float inkMask = clamp(1.0 - exp(-hC * 1.5), 0.0, 1.0);
  vec3 lightCol = effectiveBg * transmittance;
  lightCol *= mix(1.0, 0.90 + 0.16 * diffuse, inkMask * 0.72);
  lightCol += vec3(0.025) * rimSheen * inkMask * (1.0 - inkMask * 0.45);

  vec3 luminous = (vec3(1.0) - exp(-tintMix * totalInk * 1.25)) * (0.86 + 0.24 * diffuse);
  vec3 darkCol = effectiveBg + luminous + luminous * rimSheen * 0.12;

  vec3 opaqueCol = mix(darkCol, lightCol, effectiveLightMode);

  vec2 centered = vUv - 0.5;
  float vignetteStrength = mix(0.36, 0.085, effectiveLightMode);
  opaqueCol *= (1.0 - dot(centered, centered) * vignetteStrength);
  float grain = (hash12(vUv * 900.0 + fract(uTime * 0.05)) - 0.5) * 0.011;
  opaqueCol = clamp(opaqueCol + grain, 0.0, 1.0);

  float inkAlpha = clamp(1.0 - exp(-totalInk * 1.35), 0.0, 1.0);
  vec3 inkRgb = clamp(tintMix * (0.82 + 0.28 * diffuse) + vec3(0.04) * rimSheen, 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    fragColor = vec4(inkRgb * inkAlpha, inkAlpha);
  } else {
    fragColor = vec4(opaqueCol, 1.0);
  }
}`;

export const aetheriaEffect = createWebGLEffect({
    name: 'aetheria',
    fragmentShader: AETHERIA_DISPLAY_FRAGMENT,
    feedbackShader: AETHERIA_FEEDBACK_FRAGMENT,
    feedbackFloat: true,
    defaultColors: ['#1e3a5f', '#2d3748', '#0284c7'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#f5f3ee');
        const hasExplicitLightMode =
            typeof options.lightMode === 'number' ||
            typeof options.lightMode === 'boolean' ||
            bg.hasBgColor;
        const autoLight = isHexLight(bg.bgHex) ? 1.0 : 0.0;
        const lightMode =
            typeof options.lightMode === 'number'
                ? options.lightMode
                : typeof options.lightMode === 'boolean'
                    ? options.lightMode
                        ? 1.0
                        : 0.0
                    : autoLight;

        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uHasExplicitLightMode: hasExplicitLightMode ? 1.0 : 0.0,
            uTransparentBg: bg.uTransparentBg,
            uLightMode: lightMode,
            uAbsorptionGain:
                typeof options.absorptionGain === 'number' ? options.absorptionGain : 1.45,
            uDissipation: typeof options.dissipation === 'number' ? options.dissipation : 0.978,
            uRadius: typeof options.radius === 'number' ? options.radius : 0.0032,
            uCurl: typeof options.curl === 'number' ? options.curl : 1.85,
        };
    },
});
