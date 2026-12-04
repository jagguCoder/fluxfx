import { createWebGLEffect, resolveBgUniforms } from './factory';

const SPOTLIGHT_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform float uScroll;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uTheme;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uSpotRadius;
uniform float uSpotIntensity;
uniform vec2 uSpotPosition;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float darkAmt = clamp(uTheme, 0.0, 1.0);

  // Base cyclorama studio tone: uses bgColor if set, otherwise uColor1 tinted studio backdrop
  vec3 defaultDark = mix(vec3(0.055, 0.06, 0.075), uColor1, 0.35);
  vec3 defaultLight = mix(vec3(0.945, 0.935, 0.92), uColor1, 0.65);
  vec3 baseCol = uHasBgColor > 0.5 ? uBgColor : mix(defaultLight, defaultDark, darkAmt);

  // Smooth cursor-reactive studio spotlight tracking (returns to uSpotPosition when pointer leaves)
  vec2 baseOrigin = clamp(uSpotPosition + vec2(0.0, -uScroll * 0.04), vec2(0.08), vec2(0.92));
  vec2 spotOrigin = mix(baseOrigin, clamp(uMouse, vec2(0.05), vec2(0.95)), clamp(uMouseActive, 0.0, 1.0));

  vec2 delta = (vUv - spotOrigin) * vec2(aspect, 1.0);
  float dist = length(delta);

  float rad = clamp(uSpotRadius, 0.18, 1.45);
  float coreGlow = exp(-(dist * dist) / (rad * rad * 0.42));
  float wideHalo = exp(-(dist * dist) / (rad * rad * 1.65));

  // Subtle vertical studio floor gradient & overhead rim wash
  float floorGrad = smoothstep(0.0, 0.36, vUv.y);
  float topWash = smoothstep(0.35, 1.0, vUv.y) * 0.12;
  float breathe = 0.96 + 0.04 * sin(uTime * 0.75);

  vec3 spotColor = mix(uColor2, uColor3, coreGlow * 0.65);
  float intensity = clamp(uSpotIntensity, 0.0, 2.5) * breathe;

  vec3 col = baseCol;
  col = mix(col, spotColor, wideHalo * 0.42 * intensity);
  col += spotColor * coreGlow * mix(0.28, 0.52, darkAmt) * intensity;
  col += uColor2 * topWash * intensity * 0.35;

  // Soft studio cyclorama floor shadow near bottom
  col *= mix(0.84, 1.0, floorGrad);

  // Subtle edge vignette for depth
  vec2 vigUv = vUv - 0.5;
  float vig = 1.0 - dot(vigUv, vigUv) * mix(0.16, 0.48, darkAmt);
  col *= vig;

  // Fine dithering grain to eliminate 8-bit gradient banding
  float grain = (hash21(gl_FragCoord.xy + fract(uTime * 0.17)) - 0.5) * 0.014;
  col = clamp(col + vec3(grain), 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    float alpha = clamp((wideHalo * 0.45 + coreGlow * 0.55) * intensity, 0.0, 1.0);
    fragColor = vec4(spotColor * alpha, alpha);
    return;
  }

  fragColor = vec4(col, 1.0);
}`;

function resolveSpotPosition(pos: unknown): [number, number] {
    if (Array.isArray(pos) && pos.length >= 2) {
        const x = Number(pos[0]);
        const y = Number(pos[1]);
        if (!Number.isNaN(x) && !Number.isNaN(y)) {
            return [x, y];
        }
    }
    const raw = String(pos ?? 'center').trim().toLowerCase();
    if (raw === 'left') return [0.34, 0.52];
    if (raw === 'right') return [0.66, 0.52];
    return [0.5, 0.52];
}

export const spotlightEffect = createWebGLEffect({
    name: 'spotlight',
    fragmentShader: SPOTLIGHT_FRAGMENT,
    defaultColors: ['#14161a', '#4b5563', '#f8fafc'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#121316');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
            uSpotRadius: typeof options.spotRadius === 'number' ? options.spotRadius : 0.62,
            uSpotIntensity: typeof options.spotIntensity === 'number' ? options.spotIntensity : 1.0,
            uSpotPosition: resolveSpotPosition(options.spotPosition),
        };
    },
});
