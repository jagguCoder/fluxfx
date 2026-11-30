import { createWebGLEffect, resolveBgUniforms } from './factory';

const LIQUID_METAL_FRAGMENT = `#version 300 es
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

float field(vec2 p, float t) {
  int iters = uQuality < 0.25 ? 3 : (uQuality < 0.75 ? 4 : 5);
  for (int i = 1; i <= 5; i++) {
    if (i > iters) break;
    float fi = float(i);
    p.x += 0.35 / fi * sin(fi * 2.2 * p.y + t + 0.4 * fi);
    p.y += 0.35 / fi * cos(fi * 2.2 * p.x + t * 0.9 + 0.3 * fi);
  }
  return sin(p.x + p.y) * 0.5 + 0.5;
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) * 1.8;
  vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0) * 1.8;

  float d = length(p - m);
  p += (p - m) * sin(d * 8.0 - uTime * 3.0) * exp(-d * 1.8) * 0.14 * uMouseActive;

  float t = uTime * 0.55;

  float eps = 0.012;
  float h = field(p, t);
  float hx = field(p + vec2(eps, 0.0), t);
  float hy = field(p + vec2(0.0, eps), t);

  vec3 normal = normalize(vec3((h - hx) * 10.0, (h - hy) * 10.0, 1.0));
  vec3 lightDir = normalize(vec3(0.4, 0.6, 0.85));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);

  float diff = max(dot(normal, lightDir), 0.0);
  float spec = pow(max(dot(normal, halfVec), 0.0), 28.0);
  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);

  if (uTransparentBg > 0.5) {
    vec3 ridgeBase = mix(uColor1, uColor2, smoothstep(0.15, 0.9, h));
    vec3 metalCol = ridgeBase * (0.55 + 0.65 * diff);
    metalCol += mix(vec3(0.95), uColor3, 0.35) * spec * 1.15;
    metalCol += uColor3 * fresnel * 0.5;
    metalCol = clamp(metalCol, 0.0, 1.0);
    float alpha = clamp(smoothstep(0.2, 0.88, h) * 0.78 + spec * 0.9 + fresnel * 0.45, 0.0, 1.0);
    fragColor = vec4(metalCol * alpha, alpha);
    return;
  }

  float darkAmt = clamp(uTheme, 0.0, 1.0);

  vec3 darkBase = uHasBgColor > 0.5 ? uBgColor : uColor1 * 0.25;
  vec3 baseD = mix(darkBase, uColor2 * 0.75, h);
  vec3 darkCol = baseD * (0.45 + 0.75 * diff);
  darkCol += mix(vec3(0.95), uColor3, 0.35) * spec * 1.1;
  darkCol += uColor3 * fresnel * 0.45;

  vec3 lightBase = uHasBgColor > 0.5 ? uBgColor : mix(vec3(0.92, 0.935, 0.96), uColor1, 0.16);
  vec3 baseL = mix(lightBase, mix(vec3(0.76, 0.80, 0.88), uColor2, 0.42), h);
  vec3 lightCol = baseL * (0.78 + 0.30 * diff);
  lightCol += mix(vec3(1.0), uColor3, 0.28) * spec * 0.85;
  lightCol = mix(lightCol, uColor3, fresnel * 0.24);
  lightCol = clamp(lightCol, 0.0, 1.0);

  fragColor = vec4(mix(lightCol, darkCol, darkAmt), 1.0);
}`;

export const liquidMetalEffect = createWebGLEffect({
    name: 'liquid-metal',
    fragmentShader: LIQUID_METAL_FRAGMENT,
    defaultColors: ['#18181b', '#94a3b8', '#38bdf8'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#0f172a');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
        };
    },
});
