import { createWebGLEffect } from './factory';
import { bgUniforms, optNum } from './helpers';

/* ───────────────────────── starfield-warp ───────────────────────── */
const STARFIELD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform float uQuality;
uniform float uScroll;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform vec3 uBgColor;
uniform float uTransparentBg;
uniform float uDensity;
uniform float uStarSize;
uniform float uTwinkle;
uniform float uWarp;
uniform float uScrollShift;
uniform float uGlow;

float starHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float radius = length(p);

  vec3 starCol = vec3(0.0);
  float alpha = 0.0;
  int layers = uQuality < 0.25 ? 2 : (uQuality < 0.75 ? 3 : 4);
  float pLen = length(p);
  vec2 pDir = pLen > 1e-4 ? (p / pLen) : vec2(0.0, 1.0);

  for (int L = 0; L < 4; L++) {
    if (L >= layers) break;
    float fl = float(L);
    vec2 q = p * uDensity * (1.0 + fl * 0.55);
    q.y -= uScroll * uScrollShift * (1.0 + fl * 0.3);
    q += pDir * (uTime * uWarp * (0.6 + fl * 0.25) * 0.65);

    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float rnd = starHash(id + fl * 17.0);
    vec2 off = vec2(starHash(id + 3.1), starHash(id + 7.7)) - 0.5;
    float d = length(f - off * 0.55);

    float size = max(uStarSize, 0.004) * (0.7 + fl * 0.18);
    float star = 1.0 - smoothstep(size * 0.6, size * 1.4, d);
    float twinkle = mix(1.0, 0.55 + 0.45 * sin(uTime * (1.4 + rnd * 3.0) + rnd * 6.2831), uTwinkle);
    float mask = step(0.62, rnd);
    float amount = star * mask * twinkle * uGlow * (1.0 - fl * 0.12);

    vec3 tint = mix(mix(uColor1, uColor2, rnd), uColor3, fl / 3.0);
    starCol += tint * amount;
    alpha = max(alpha, clamp(amount, 0.0, 1.0));
  }

  if (uTransparentBg > 0.5) {
    fragColor = vec4(clamp(starCol, 0.0, 1.0) * alpha, alpha);
  } else {
    fragColor = vec4(clamp(uBgColor + starCol, 0.0, 1.0), 1.0);
  }
}`;

export const starfieldWarpEffect = createWebGLEffect({
    name: 'starfield-warp',
    fragmentShader: STARFIELD_FRAGMENT,
    defaultColors: ['#ffffff', '#93c5fd', '#c4b5fd'],
    trackScrollByDefault: true,
    resolveUniforms(options) {
        return {
            ...bgUniforms(options, '#03050c'),
            uDensity: optNum(options, 'density', 14),
            uStarSize: optNum(options, 'starSize', 0.055),
            uTwinkle: optNum(options, 'twinkle', 0.7),
            uWarp: optNum(options, 'warp', 0.22),
            uScrollShift: optNum(options, 'scrollShift', 6),
            uGlow: optNum(options, 'glow', 1.0),
        };
    },
});

export const patternEffects = [starfieldWarpEffect];