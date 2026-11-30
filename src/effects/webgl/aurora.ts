import { createWebGLEffect, resolveBgUniforms } from './factory';

const AURORA_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uTheme;
uniform float uQuality;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  int octaves = uQuality < 0.25 ? 2 : (uQuality < 0.75 ? 3 : 4);
  for (int i = 0; i < 4; i++) {
    if (i >= octaves) break;
    value += amp * noise(p);
    norm += amp;
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return (value / max(norm, 0.001)) * 0.9375;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);
  float mouseDist = length(p - m);
  p += normalize(p - m + 0.0001) * exp(-mouseDist * 2.5) * 0.08 * uMouseActive;

  float t = uTime * 0.25;

  vec2 q = vec2(fbm(p * 1.4 + vec2(t, -t * 0.5)), fbm(p * 1.4 + vec2(-t * 0.6, t * 0.4)));
  float f = fbm(p * 1.8 + 1.6 * q + vec2(t * 0.3, 0.0));

  float ribbon1 = smoothstep(0.15, 0.85, sin(p.y * 3.0 + f * 4.5 + t) * 0.5 + 0.5);
  float ribbon2 = smoothstep(0.2, 0.9, cos(p.x * 2.2 - f * 3.8 - t * 1.2) * 0.5 + 0.5);

  float m1 = smoothstep(0.1, 0.9, ribbon1) * 0.85;
  float m2 = smoothstep(0.2, 0.85, ribbon2 * f) * 0.9;
  float m3 = smoothstep(0.25, 0.9, f * ribbon1) * 0.65;
  float grain = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.02;

  if (uTransparentBg > 0.5) {
    float w1 = smoothstep(0.18, 0.9, ribbon1) * 0.85;
    float w2 = smoothstep(0.22, 0.88, ribbon2 * f) * 0.9;
    float w3 = smoothstep(0.28, 0.92, f * ribbon1) * 0.65;
    float wSum = w1 + w2 + w3 + 0.0001;
    vec3 ribbonCol = (uColor1 * w1 + uColor2 * w2 + uColor3 * w3) / wSum;
    ribbonCol = clamp(ribbonCol + uColor3 * w3 * 0.35 + vec3(grain), 0.0, 1.0);
    float alpha = clamp(max(max(w1, w2), w3), 0.0, 1.0);
    fragColor = vec4(ribbonCol * alpha, alpha);
    return;
  }

  float darkAmt = clamp(uTheme, 0.0, 1.0);
  vec3 baseDark = uHasBgColor > 0.5 ? uBgColor : vec3(0.03, 0.04, 0.09);
  vec3 baseLight = uHasBgColor > 0.5 ? uBgColor : vec3(0.96, 0.95, 0.925);

  vec3 darkCol = mix(baseDark, uColor1, m1);
  darkCol = mix(darkCol, uColor2, m2);
  darkCol += uColor3 * m3;
  float darkVig = 1.0 - dot(uv - 0.5, uv - 0.5) * 0.75;
  darkCol = max(darkCol * darkVig + grain, vec3(0.0));

  vec3 lightCol = mix(baseLight, uColor1, m1 * 0.44);
  lightCol = mix(lightCol, uColor2, m2 * 0.40);
  lightCol = mix(lightCol, uColor3, m3 * 0.34);
  float lightVig = 1.0 - dot(uv - 0.5, uv - 0.5) * 0.14;
  lightCol = clamp(lightCol * lightVig + grain * 0.5, 0.0, 1.0);

  fragColor = vec4(mix(lightCol, darkCol, darkAmt), 1.0);
}`;

export const auroraEffect = createWebGLEffect({
    name: 'aurora',
    fragmentShader: AURORA_FRAGMENT,
    defaultColors: ['#4f46e5', '#06b6d4', '#ec4899'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#080a17');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
        };
    },
});
