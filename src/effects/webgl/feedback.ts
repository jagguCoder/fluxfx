import { createWebGLEffect } from './factory';
import { bgUniforms, GLSL_NOISE, optNum } from './helpers';

const FEEDBACK_HEADER = `#version 300 es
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
`;

const DISPLAY_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform vec3 uBgColor;
uniform float uTransparentBg;
`;

/* ───────────────────────── smoke ───────────────────────── */
const SMOKE_FEEDBACK = `${FEEDBACK_HEADER}
uniform float uDissipation;
uniform float uRise;
uniform float uTurbulence;
uniform float uRadius;
uniform float uAmount;
uniform float uSourceWidth;

${GLSL_NOISE}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  float n = fxNoise(vUv * 3.2 + vec2(uTime * 0.09, -uTime * 0.3));
  float n2 = fxNoise(vUv * 6.0 + vec2(-uTime * 0.05, -uTime * 0.18));
  vec2 flow = vec2((n - 0.5) * uTurbulence * 0.012, -uRise * 0.0045);
  flow += vec2((n2 - 0.5) * uTurbulence * 0.006, 0.0);

  vec4 prev = texture(uPrevFrame, clamp(vUv - flow * dt * 30.0, texel, 1.0 - texel));
  float density = max(0.0, prev.r * uDissipation);

  float band = smoothstep(uSourceWidth, 0.0, abs(vUv.x - 0.5))
             * smoothstep(0.16, 0.0, vUv.y);
  density += band * uAmount * dt;

  if (uMouseActive > 0.01) {
    vec2 diff = (vUv - uMouse) * vec2(aspect, 1.0);
    float d2 = dot(diff, diff);
    density += exp(-d2 / max(uRadius, 0.0002)) * uAmount * dt * 1.6;
  }

  fragColor = vec4(clamp(density, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

const SMOKE_DISPLAY = `${DISPLAY_HEADER}
uniform float uIntensity;
uniform float uGlow;
uniform float uSoftness;

void main() {
  float d = texture(uFeedback, vUv).r;
  float mask = smoothstep(uSoftness * 0.15, uSoftness, d);

  vec3 smoke = mix(uColor1, uColor2, smoothstep(0.2, 0.8, d));
  smoke = mix(smoke, uColor3, smoothstep(0.75, 1.0, d) * uGlow);

  vec3 col = mix(uBgColor, smoke, clamp(mask * uIntensity, 0.0, 1.0));
  float alpha = clamp(mask * uIntensity + d * 0.1, 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    fragColor = vec4(col * alpha, alpha);
  } else {
    fragColor = vec4(col, 1.0);
  }
}`;

export const smokeEffect = createWebGLEffect({
    name: 'smoke',
    fragmentShader: SMOKE_DISPLAY,
    feedbackShader: SMOKE_FEEDBACK,
    feedbackFloat: true,
    defaultColors: ['#64748b', '#94a3b8', '#e2e8f0'],
    resolveUniforms(options) {
        return {
            ...bgUniforms(options, '#080a10'),
            uDissipation: optNum(options, 'dissipation', 0.985),
            uRise: optNum(options, 'rise', 1.0),
            uTurbulence: optNum(options, 'turbulence', 1.2),
            uRadius: optNum(options, 'radius', 0.012),
            uAmount: optNum(options, 'amount', 0.55),
            uSourceWidth: optNum(options, 'sourceWidth', 0.22),
            uIntensity: optNum(options, 'intensity', 0.9),
            uGlow: optNum(options, 'glow', 0.35),
            uSoftness: optNum(options, 'softness', 0.32),
        };
    },
});

/* ───────────────────────── fire-embers ───────────────────────── */
const FIRE_FEEDBACK = `${FEEDBACK_HEADER}
uniform float uDissipation;
uniform float uHeatDecay;
uniform float uRise;
uniform float uTurbulence;
uniform float uAmount;
uniform float uRadius;
uniform float uSourceWidth;

${GLSL_NOISE}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  float n = fxNoise(vUv * 4.0 + vec2(uTime * 0.3, -uTime * 0.9));
  vec2 flow = vec2((n - 0.5) * uTurbulence * 0.02, -uRise * 0.006);

  vec4 prev = texture(uPrevFrame, clamp(vUv - flow * dt * 30.0, texel, 1.0 - texel));
  float density = max(0.0, prev.r * uDissipation);
  float heat = max(0.0, prev.g * uHeatDecay);

  float flicker = 0.75 + 0.25 * sin(uTime * 3.5 + vUv.x * 8.0);
  float base = smoothstep(uSourceWidth, 0.0, abs(vUv.x - 0.5))
             * smoothstep(0.14, 0.0, vUv.y) * flicker;
  density += base * uAmount * dt;
  heat += base * uAmount * dt * 1.4;

  if (uMouseActive > 0.01) {
    vec2 diff = (vUv - uMouse) * vec2(aspect, 1.0);
    float d2 = dot(diff, diff);
    float spark = exp(-d2 / max(uRadius, 0.0002));
    density += spark * uAmount * dt * 1.8;
    heat += spark * uAmount * dt * 2.2;
  }

  fragColor = vec4(clamp(density, 0.0, 1.0), clamp(heat, 0.0, 1.0), 0.0, 1.0);
}`;

const FIRE_DISPLAY = `${DISPLAY_HEADER}
uniform float uIntensity;
uniform float uGlow;

void main() {
  vec4 tex = texture(uFeedback, vUv);
  float density = tex.r;
  float heat = tex.g;

  float mask = smoothstep(0.02, 0.42, density);
  vec3 flame = mix(uColor1, uColor2, smoothstep(0.15, 0.7, heat));
  flame = mix(flame, uColor3, smoothstep(0.65, 1.0, heat) * uGlow);
  flame += uColor3 * heat * heat * 0.35;

  vec3 col = mix(uBgColor, flame, clamp(mask * uIntensity, 0.0, 1.0));
  float alpha = clamp(mask * uIntensity + heat * 0.12, 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    fragColor = vec4(col * alpha, alpha);
  } else {
    fragColor = vec4(col, 1.0);
  }
}`;

export const fireEmbersEffect = createWebGLEffect({
    name: 'fire-embers',
    fragmentShader: FIRE_DISPLAY,
    feedbackShader: FIRE_FEEDBACK,
    feedbackFloat: true,
    defaultColors: ['#7f1d1d', '#f59e0b', '#fef3c7'],
    resolveUniforms(options) {
        return {
            ...bgUniforms(options, '#0a0504'),
            uDissipation: optNum(options, 'dissipation', 0.97),
            uHeatDecay: optNum(options, 'heatDecay', 0.955),
            uRise: optNum(options, 'rise', 1.4),
            uTurbulence: optNum(options, 'turbulence', 1.6),
            uAmount: optNum(options, 'amount', 0.75),
            uRadius: optNum(options, 'radius', 0.01),
            uSourceWidth: optNum(options, 'sourceWidth', 0.2),
            uIntensity: optNum(options, 'intensity', 1.0),
            uGlow: optNum(options, 'glow', 0.85),
        };
    },
});

/* ───────────────────────── warp-trails ───────────────────────── */
const WARP_TRAILS_FEEDBACK = `${FEEDBACK_HEADER}
uniform float uDecay;
uniform float uSpread;
uniform float uRadius;
uniform float uAmount;

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);

  vec2 offset = clamp(uMouseVel, vec2(-4.0), vec2(4.0)) * vec2(uSpread * 0.01, uSpread * 0.01);
  vec4 prev = texture(uPrevFrame, clamp(vUv - offset, texel, 1.0 - texel));
  float trail = prev.r * uDecay;

  if (uMouseActive > 0.01) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 diff = (vUv - uMouse) * vec2(aspect, 1.0);
    float spark = exp(-dot(diff, diff) / max(uRadius, 0.0002));
    float speed = min(length(uMouseVel) * 0.4, 1.0);
    trail = max(trail, spark * uAmount * (0.35 + 0.65 * speed));
  }

  fragColor = vec4(clamp(trail, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

const WARP_TRAILS_DISPLAY = `${DISPLAY_HEADER}
uniform float uIntensity;
uniform float uGlow;

void main() {
  float trail = texture(uFeedback, vUv).r;
  float mask = smoothstep(0.02, 0.55, trail);

  vec3 glowCol = mix(uColor1, uColor2, smoothstep(0.2, 0.8, trail));
  glowCol = mix(glowCol, uColor3, smoothstep(0.7, 1.0, trail) * uGlow);

  vec3 col = mix(uBgColor, glowCol, clamp(mask * uIntensity, 0.0, 1.0));
  col += glowCol * trail * trail * 0.25;
  float alpha = clamp(mask * uIntensity + trail * 0.2, 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    fragColor = vec4(col * alpha, alpha);
  } else {
    fragColor = vec4(col, 1.0);
  }
}`;

export const warpTrailsEffect = createWebGLEffect({
    name: 'warp-trails',
    fragmentShader: WARP_TRAILS_DISPLAY,
    feedbackShader: WARP_TRAILS_FEEDBACK,
    feedbackFloat: false,
    defaultColors: ['#6366f1', '#22d3ee', '#f0abfc'],
    resolveUniforms(options) {
        return {
            ...bgUniforms(options, '#05060d'),
            uDecay: optNum(options, 'decay', 0.93),
            uSpread: optNum(options, 'spread', 1.0),
            uRadius: optNum(options, 'radius', 0.006),
            uAmount: optNum(options, 'amount', 0.9),
            uIntensity: optNum(options, 'intensity', 0.95),
            uGlow: optNum(options, 'glow', 0.7),
        };
    },
});


export const feedbackEffects = [smokeEffect, fireEmbersEffect, warpTrailsEffect];