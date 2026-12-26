import { createWebGLEffect, resolveBgUniforms } from './factory';

const AURORA_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform float uMouseDown;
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
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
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
  // Keep >= 3 octaves even on low quality so aurora curves stay silky smooth
  int octaves = uQuality < 0.25 ? 3 : (uQuality < 0.75 ? 4 : 5);
  for (int i = 0; i < 5; i++) {
    if (i >= octaves) break;
    value += amp * noise(p);
    norm += amp;
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return value / max(norm, 0.001);
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);
  vec2 diff = p - m;
  float mouseDist = length(diff);
  vec2 pushDir = mouseDist > 0.0005 ? diff / mouseDist : vec2(0.0);
  float mouseInfluence = exp(-mouseDist * 2.1) * uMouseActive;
  p += pushDir * mouseInfluence * (0.16 + 0.08 * uMouseDown);

  float t = uTime * 0.28;

  // Two-stage smooth domain warp for organic northern-lights waves
  vec2 q = vec2(
    fbm(p * 1.15 + vec2(t * 0.55, -t * 0.30)),
    fbm(p * 1.15 + vec2(-t * 0.40, t * 0.35) + vec2(4.2, 1.8))
  );
  float f = fbm(p * 1.45 + 1.15 * q + vec2(t * 0.22, -t * 0.14));

  // Sweeping gaussian aurora curtains (smooth flowing veils, zero repeating stripe grid)
  float d1 = abs(p.y + 0.10 - (f - 0.5) * 0.85 - 0.18 * sin(p.x * 1.55 + t * 0.85));
  float d2 = abs(p.y - 0.14 + (q.x - 0.5) * 0.78 - 0.20 * cos(p.x * 1.35 - t * 0.72));
  float d3 = abs((p.y * 0.85 - p.x * 0.26) - (q.y - 0.5) * 0.72 + 0.14 * sin(p.x * 2.0 + t * 1.05));

  float band1 = exp(-d1 * d1 * 6.2);
  float band2 = exp(-d2 * d2 * 7.2) * smoothstep(0.14, 0.86, f);
  float band3 = exp(-d3 * d3 * 8.8) * smoothstep(0.18, 0.88, q.x);

  // Subtle vertical curtain shimmer rays
  float ray = smoothstep(0.28, 0.84, fbm(vec2(p.x * 3.6 + q.x * 1.3, p.y * 0.85 - t * 0.55)));
  float w1 = clamp(band1 * (0.68 + 0.52 * ray) + mouseInfluence * 0.16, 0.0, 1.0);
  float w2 = clamp(band2 * (0.68 + 0.48 * ray), 0.0, 1.0);
  float w3 = clamp(band3 * (0.58 + 0.52 * ray), 0.0, 1.0);

  // Unified weighted palette blend prevents muddy color overlap
  float totalW = w1 + w2 + w3;
  vec3 ribbonCol = (uColor1 * w1 + uColor2 * w2 + uColor3 * w3) / max(totalW, 0.001);
  float coreGlow = clamp((band1 * band2 + band2 * band3) * 1.25, 0.0, 1.0);
  ribbonCol = mix(ribbonCol, mix(ribbonCol, vec3(1.0), 0.38), coreGlow * 0.5);

  float intensity = clamp(max(w1, max(w2, w3)) * 0.78 + totalW * 0.18, 0.0, 1.0);
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 0.25)) - 0.5) * 0.012;

  if (uTransparentBg > 0.5) {
    vec3 premult = clamp(ribbonCol + vec3(grain), 0.0, 1.0);
    fragColor = vec4(premult * intensity, intensity);
    return;
  }

  float bgLum = dot(uBgColor, vec3(0.2126, 0.7152, 0.0722));
  float darkAmt = uHasBgColor > 0.5 ? (1.0 - smoothstep(0.25, 0.55, bgLum)) : clamp(uTheme, 0.0, 1.0);
  vec3 baseDark = uHasBgColor > 0.5 ? uBgColor : vec3(0.028, 0.038, 0.085);
  vec3 baseLight = uHasBgColor > 0.5 ? uBgColor : vec3(0.968, 0.965, 0.955);

  vec3 darkCol = mix(baseDark, clamp(baseDark * 0.35 + ribbonCol * 1.1, 0.0, 1.0), intensity);
  float darkVig = 1.0 - dot(uv - 0.5, uv - 0.5) * 0.26;
  darkCol = clamp(darkCol * darkVig + grain, 0.0, 1.0);

  vec3 lightCol = mix(baseLight, ribbonCol, intensity * 0.65);
  float lightVig = 1.0 - dot(uv - 0.5, uv - 0.5) * 0.06;
  lightCol = clamp(lightCol * lightVig + grain * 0.45, 0.0, 1.0);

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
