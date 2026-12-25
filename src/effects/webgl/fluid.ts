import { createWebGLEffect, resolveBgUniforms } from './factory';

const FLUID_FEEDBACK_FRAGMENT = `#version 300 es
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
uniform float uSwirl;

vec2 decodeVel(vec4 s) {
  if (s.r < 0.01 && s.g < 0.01) return vec2(0.0);
  return (s.rg - 0.5) * 2.0;
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float dt = clamp(uDelta, 0.004, 0.033);
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  vec4 center = texture(uPrevFrame, vUv);
  vec4 left   = texture(uPrevFrame, vUv - vec2(texel.x, 0.0));
  vec4 right  = texture(uPrevFrame, vUv + vec2(texel.x, 0.0));
  vec4 down   = texture(uPrevFrame, vUv - vec2(0.0, texel.y));
  vec4 up     = texture(uPrevFrame, vUv + vec2(0.0, texel.y));

  vec2 vel = decodeVel(center);
  vec2 vL = decodeVel(left);
  vec2 vR = decodeVel(right);
  vec2 vD = decodeVel(down);
  vec2 vU = decodeVel(up);

  float curl = (vR.y - vL.y) - (vU.x - vD.x);
  vec2 curlGrad = vec2(abs(vU.y) - abs(vD.y), abs(vR.x) - abs(vL.x));
  float cgLen = length(curlGrad);
  vec2 swirlDir = cgLen > 1e-5 ? (curlGrad / cgLen) : vec2(0.0);
  vel += vec2(swirlDir.y, -swirlDir.x) * curl * uSwirl * dt * 1.4;

  vec2 advUv = clamp(vUv - vel * dt * 0.55 * clamp(uSpeed, 0.25, 3.0), texel, 1.0 - texel);
  vec4 adv = texture(uPrevFrame, advUv);
  vec2 advVel = decodeVel(adv);

  vec2 avgVel = (vL + vR + vD + vU) * 0.25;
  vec2 avgDye = (left.ba + right.ba + down.ba + up.ba) * 0.25;

  vel = mix(advVel, avgVel, 0.08);
  vec2 dye = mix(adv.ba, avgDye, 0.045);

  float velDecay = pow(clamp(uDissipation, 0.90, 0.996), dt * 60.0);
  float dyeDecay = pow(clamp(uDissipation + 0.008, 0.92, 0.998), dt * 60.0);
  vel *= velDecay;
  dye *= dyeDecay;

  float t = uTime * 0.55;
  vec2 autoPos = vec2(
    0.5 + 0.28 * cos(t * 0.9) * sin(t * 0.4),
    0.5 + 0.24 * sin(t * 1.1)
  );
  vec2 autoDir = vec2(-sin(t * 0.9), cos(t * 1.1)) * 0.32;
  vec2 diffAuto = (vUv - autoPos) * vec2(aspect, 1.0);
  float autoMask = exp(-dot(diffAuto, diffAuto) / max(uRadius * 1.35, 0.002));
  vel += autoDir * autoMask * dt * 4.5;
  dye.x += autoMask * (0.5 + 0.5 * sin(t)) * dt * 1.1;
  dye.y += autoMask * (0.5 + 0.5 * cos(t * 1.3)) * dt * 1.1;

  if (uMouseActive > 0.01) {
    vec2 diff = (vUv - uMouse) * vec2(aspect, 1.0);
    float distSq = dot(diff, diff);
    float splat = exp(-distSq / max(uRadius, 0.001));

    float mSpeed = length(uMouseVel);
    if (mSpeed > 0.002) {
      float dtNorm = clamp(dt * 60.0, 0.25, 2.5);
      vec2 impulse = clamp(uMouseVel, vec2(-3.5), vec2(3.5));
      vel += impulse * splat * 0.48 * dtNorm;
      float inject = min(mSpeed * 0.42, 1.0) * splat * dtNorm;
      float phase = 0.5 + 0.5 * sin(uTime * 1.4);
      dye.x += inject * (0.45 + 0.55 * phase);
      dye.y += inject * (0.45 + 0.55 * (1.0 - phase));
    }

    if (uMouseDown > 0.5) {
      float dLen = length(diff);
      vec2 radial = dLen > 1e-5 ? (diff / dLen) : vec2(0.0, 1.0);
      float burst = exp(-distSq / max(uRadius * 2.2, 0.003));
      vel += radial * burst * 0.85 * dt * 14.0;
      dye += vec2(0.75, 0.95) * burst * dt * 6.5;
    }
  }

  vel = clamp(vel, vec2(-0.96), vec2(0.96));
  vec2 encodedVel = clamp(vel * 0.5 + 0.5, vec2(0.02), vec2(0.98));
  dye = clamp(dye, vec2(0.0), vec2(1.0));

  fragColor = vec4(encodedVel, dye);
}`;

const FLUID_DISPLAY_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFeedback;
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uTheme;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  vec2 fboTexel = 1.0 / max(vec2(textureSize(uFeedback, 0)), vec2(1.0));
  vec4 state = texture(uFeedback, vUv);

  vec2 vel = (state.r < 0.01 && state.g < 0.01) ? vec2(0.0) : (state.rg - 0.5) * 2.0;
  float dyeA = state.b;
  float dyeB = state.a;
  float density = clamp(dyeA + dyeB * 0.85, 0.0, 1.35);

  float hL = dot(texture(uFeedback, vUv - vec2(fboTexel.x, 0.0)).ba, vec2(1.0));
  float hR = dot(texture(uFeedback, vUv + vec2(fboTexel.x, 0.0)).ba, vec2(1.0));
  float hD = dot(texture(uFeedback, vUv - vec2(0.0, fboTexel.y)).ba, vec2(1.0));
  float hU = dot(texture(uFeedback, vUv + vec2(0.0, fboTexel.y)).ba, vec2(1.0));

  vec3 normal = normalize(vec3((hL - hR) * 2.4, (hD - hU) * 2.4, 1.0));
  vec3 lightDir = normalize(vec3(0.35, 0.65, 0.8));
  float spec = pow(max(dot(normal, lightDir), 0.0), 20.0) * smoothstep(0.08, 0.6, density);

  float flowEnergy = clamp(length(vel) * 1.4, 0.0, 1.0);
  float m1 = smoothstep(0.03, 0.78, dyeA) * 0.92;
  float m2 = smoothstep(0.06, 0.85, dyeB) * 0.88;
  float m3 = smoothstep(0.18, 0.95, dyeA * dyeB * 1.6 + flowEnergy * density * 0.65) * 0.75;

  float darkAmt = clamp(uTheme, 0.0, 1.0);
  float grain = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.015;

  vec3 baseDark = uHasBgColor > 0.5
    ? uBgColor
    : (vec3(0.025, 0.03, 0.065) + uColor1 * 0.04);
  vec3 darkCol = baseDark;
  darkCol = mix(darkCol, uColor1, m1);
  darkCol = mix(darkCol, uColor2, m2);
  darkCol += uColor3 * m3;
  darkCol += mix(vec3(1.0), uColor3, 0.4) * spec * 0.55;
  float darkVig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.65;
  darkCol = max(darkCol * darkVig + grain, vec3(0.0));

  vec3 baseLight = uHasBgColor > 0.5 ? uBgColor : vec3(0.96, 0.953, 0.935);
  vec3 lightCol = baseLight;
  lightCol = mix(lightCol, uColor1, m1 * 0.58);
  lightCol = mix(lightCol, uColor2, m2 * 0.54);
  lightCol = mix(lightCol, uColor3, m3 * 0.50);
  lightCol += vec3(0.28) * spec * 0.42;
  float lightVig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.12;
  lightCol = clamp(lightCol * lightVig + grain * 0.5, 0.0, 1.0);

  vec3 opaqueCol = mix(lightCol, darkCol, darkAmt);

  float wSum = m1 + m2 + m3 + 0.0001;
  vec3 dyeCol = (uColor1 * m1 + uColor2 * m2 + uColor3 * m3) / wSum;
  dyeCol += mix(vec3(1.0), uColor3, 0.4) * spec * 0.48;
  dyeCol = clamp(dyeCol + vec3(grain), 0.0, 1.0);

  float alpha = clamp(max(max(m1, m2), max(m3, spec * 0.55)), 0.0, 1.0);

  if (uTransparentBg > 0.5) {
    fragColor = vec4(dyeCol * alpha, alpha);
  } else {
    fragColor = vec4(opaqueCol, 1.0);
  }
}`;

export const fluidEffect = createWebGLEffect({
    name: 'fluid',
    fragmentShader: FLUID_DISPLAY_FRAGMENT,
    feedbackShader: FLUID_FEEDBACK_FRAGMENT,
    feedbackFloat: true,
    defaultColors: ['#6366f1', '#06b6d4', '#f43f5e'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#060810');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
            uDissipation: typeof options.dissipation === 'number' ? options.dissipation : 0.975,
            uRadius: typeof options.radius === 'number' ? options.radius : 0.0045,
            uSwirl: typeof options.swirl === 'number' ? options.swirl : 1.4,
        };
    },
});
