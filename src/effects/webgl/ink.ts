import { createWebGLEffect, resolveBgUniforms } from './factory';

const INK_FEEDBACK_FRAGMENT = `#version 300 es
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

  float vorticity = (vR.y - vL.y) - (vU.x - vD.x);
  vec2 grad = vec2(abs(vU.y) - abs(vD.y), abs(vR.x) - abs(vL.x));
  float gLen = length(grad);
  vec2 perp = gLen > 1e-5 ? (grad / gLen) : vec2(0.0);
  vel += vec2(perp.y, -perp.x) * vorticity * uCurl * dt * 1.65;

  vec2 backUv = clamp(vUv - vel * dt * 0.48 * clamp(uSpeed, 0.25, 3.0), texel, 1.0 - texel);
  vec4 adv = texture(uPrevFrame, backUv);
  vec2 advVel = decodeVel(adv);

  float visc = pow(clamp(uDissipation * 0.985, 0.88, 0.992), dt * 60.0);
  float inkHold = pow(clamp(uDissipation + 0.006, 0.92, 0.998), dt * 60.0);

  vel = mix(advVel, (vL + vR + vD + vU) * 0.25, 0.07) * visc;
  vec2 ink = mix(adv.ba, (l.ba + r.ba + d.ba + u.ba) * 0.25, 0.035) * inkHold;

  float t = uTime * 0.42;
  vec2 driftPos = vec2(
    0.5 + 0.25 * sin(t * 0.85),
    0.5 + 0.22 * cos(t * 0.65 + 0.7)
  );
  vec2 driftVel = vec2(cos(t * 0.85), -sin(t * 0.65 + 0.7)) * 0.24;
  vec2 pDrift = (vUv - driftPos) * vec2(aspect, 1.0);
  float driftSplat = exp(-dot(pDrift, pDrift) / max(uRadius * 1.4, 0.002));
  vel += driftVel * driftSplat * dt * 3.5;
  ink.x += driftSplat * (0.45 + 0.45 * sin(t * 1.2)) * dt * 0.85;
  ink.y += driftSplat * (0.45 + 0.45 * cos(t * 0.9)) * dt * 0.75;

  if (uMouseActive > 0.01) {
    vec2 deltaP = (vUv - uMouse) * vec2(aspect, 1.0);
    float dist2 = dot(deltaP, deltaP);
    float brush = exp(-dist2 / max(uRadius, 0.001));

    float speedMag = length(uMouseVel);
    if (speedMag > 0.002) {
      float dtNorm = clamp(dt * 60.0, 0.25, 2.5);
      vec2 push = clamp(uMouseVel, vec2(-3.2), vec2(3.2));
      vel += push * brush * 0.44 * dtNorm;
      float deposit = min(speedMag * 0.48, 1.0) * brush * dtNorm;
      float wave = 0.5 + 0.5 * sin(uTime * 1.1);
      ink.x += deposit * (0.55 + 0.45 * wave);
      ink.y += deposit * (0.35 + 0.65 * (1.0 - wave));
    }

    if (uMouseDown > 0.5) {
      float dpLen = length(deltaP);
      vec2 outward = dpLen > 1e-5 ? (deltaP / dpLen) : vec2(0.0, 1.0);
      float bloom = exp(-dist2 / max(uRadius * 2.4, 0.003));
      vel += outward * bloom * 0.7 * dt * 11.0;
      ink += vec2(0.8, 0.9) * bloom * dt * 5.2;
    }
  }

  vel = clamp(vel, vec2(-0.96), vec2(0.96));
  ink = clamp(ink, vec2(0.0), vec2(1.0));
  vec2 encVel = clamp(vel * 0.5 + 0.5, vec2(0.02), vec2(0.98));

  fragColor = vec4(encVel, ink);
}`;

const INK_DISPLAY_FRAGMENT = `#version 300 es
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
  vec4 fbo = texture(uFeedback, vUv);

  float ink1 = fbo.b;
  float ink2 = fbo.a;

  float hC = ink1 * 0.7 + ink2 * 0.55;
  float hL = dot(texture(uFeedback, vUv - vec2(fboTexel.x * 2.0, 0.0)).ba, vec2(0.7, 0.55));
  float hR = dot(texture(uFeedback, vUv + vec2(fboTexel.x * 2.0, 0.0)).ba, vec2(0.7, 0.55));
  float hD = dot(texture(uFeedback, vUv - vec2(0.0, fboTexel.y * 2.0)).ba, vec2(0.7, 0.55));
  float hU = dot(texture(uFeedback, vUv + vec2(0.0, fboTexel.y * 2.0)).ba, vec2(0.7, 0.55));

  vec2 grad = vec2(hR - hL, hU - hD);
  vec2 refractedUv = clamp(vUv + grad * 0.018, vec2(0.0), vec2(1.0));
  vec4 refFbo = texture(uFeedback, refractedUv);

  float p1 = mix(ink1, refFbo.b, 0.45);
  float p2 = mix(ink2, refFbo.a, 0.45);

  float absorb1 = smoothstep(0.02, 0.82, p1);
  float absorb2 = smoothstep(0.04, 0.86, p2);
  float filament = smoothstep(0.22, 0.92, p1 * p2 * 1.7 + length(grad) * 2.2);

  vec3 n = normalize(vec3((hL - hR) * 2.8, (hD - hU) * 2.8, 1.0));
  float rim = pow(1.0 - max(n.z, 0.0), 2.2) * smoothstep(0.05, 0.65, hC);
  float grain = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.015;

  if (uTransparentBg > 0.5) {
    float a1 = absorb1 * 0.92;
    float a2 = absorb2 * 0.86;
    float a3 = filament * 0.68;
    float wSum = a1 + a2 + a3 + 0.0001;
    vec3 inkCol = (uColor1 * a1 + uColor2 * a2 + uColor3 * a3) / wSum;
    inkCol += mix(vec3(0.9), uColor3, 0.45) * rim * 0.35;
    inkCol = clamp(inkCol + vec3(grain), 0.0, 1.0);
    float alpha = clamp(max(max(a1, a2), max(a3, rim * 0.35)), 0.0, 1.0);
    fragColor = vec4(inkCol * alpha, alpha);
    return;
  }

  float darkAmt = clamp(uTheme, 0.0, 1.0);

  vec3 waterDark = uHasBgColor > 0.5
    ? uBgColor
    : (vec3(0.025, 0.03, 0.06) + uColor1 * 0.035);
  vec3 darkCol = waterDark;
  darkCol = mix(darkCol, uColor1, absorb1 * 0.92);
  darkCol = mix(darkCol, uColor2, absorb2 * 0.86);
  darkCol = mix(darkCol, uColor3, filament * 0.68);
  darkCol += mix(vec3(0.9), uColor3, 0.45) * rim * 0.35;
  float darkVig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.62;
  darkCol = max(darkCol * darkVig + grain, vec3(0.0));

  vec3 waterLight = uHasBgColor > 0.5 ? uBgColor : vec3(0.965, 0.955, 0.935);
  vec3 lightCol = waterLight;
  lightCol = mix(lightCol, uColor1 * 0.82, absorb1 * 0.68);
  lightCol = mix(lightCol, uColor2 * 0.86, absorb2 * 0.62);
  lightCol = mix(lightCol, uColor3 * 0.90, filament * 0.55);
  lightCol += vec3(0.14) * rim * 0.25;
  float lightVig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.12;
  lightCol = clamp(lightCol * lightVig + grain * 0.5, 0.0, 1.0);

  fragColor = vec4(mix(lightCol, darkCol, darkAmt), 1.0);
}`;

export const inkEffect = createWebGLEffect({
    name: 'ink',
    fragmentShader: INK_DISPLAY_FRAGMENT,
    feedbackShader: INK_FEEDBACK_FRAGMENT,
    feedbackFloat: true,
    defaultColors: ['#1e1b4b', '#0284c7', '#e11d48'],
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#060810');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
            uDissipation: typeof options.dissipation === 'number' ? options.dissipation : 0.982,
            uRadius: typeof options.radius === 'number' ? options.radius : 0.004,
            uCurl: typeof options.curl === 'number' ? options.curl : 1.75,
        };
    },
});
