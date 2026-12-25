import { createWebGLEffect, resolveBgUniforms } from './factory';

const PRISM_3D_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform float uMouseDown;
uniform float uScroll;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uTheme;
uniform float uQuality;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uShape;
uniform float uDepth;
uniform float uGloss;
uniform float uDistortion;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.0001), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdSphere(vec3 p, float r) {
  return length(p) - r;
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  float m = p.x + p.y + p.z - s;
  vec3 q;
  if (3.0 * p.x < m) q = p.xyz;
  else if (3.0 * p.y < m) q = p.yzx;
  else if (3.0 * p.z < m) q = p.zxy;
  else return m * 0.57735027;
  float k = clamp(0.5 * (q.z - q.y + s), 0.0, s);
  return length(vec3(q.x, q.y - s + k, q.z - k));
}

float mapScene(vec3 p, float t) {
  vec3 q = p;
  float twist = uDistortion * (0.65 + 0.35 * sin(t * 0.7));
  q.xz *= rot2(t * 0.42 + q.y * twist + uScroll * 1.5);
  q.yz *= rot2(t * 0.31);

  float dMain;
  if (uShape < 0.5) {
    // Prism: faceted crystal + smooth-blended core sphere
    float oct = sdOctahedron(q, 0.76) - 0.05;
    float core = sdSphere(q, 0.48);
    dMain = smin(oct, core, 0.18);
  } else if (uShape < 1.5) {
    // Torus: twisted orbital ring + inner core
    float tor = sdTorus(q, vec2(0.62, 0.23));
    float core = sdSphere(q * 1.15, 0.34) / 1.15;
    dMain = smin(tor, core, 0.24);
  } else {
    // Orb: breathing sculpted sphere
    float disp = sin(q.x * 4.2 + t * 1.4) * sin(q.y * 4.2 - t * 1.1) * sin(q.z * 4.2 + t * 0.9);
    dMain = sdSphere(q, 0.62) + disp * (0.04 + uDistortion * 0.12);
  }

  // Orbiting 3D satellites smoothly fusing into the main form
  vec3 orb1 = vec3(cos(t * 0.95) * 0.72, sin(t * 1.2) * 0.36, sin(t * 0.95) * 0.72);
  vec3 orb2 = vec3(sin(t * 0.75 + 2.1) * 0.68, cos(t * 1.05) * 0.42, cos(t * 0.75 + 2.1) * 0.68);
  float dOrbs = smin(sdSphere(p - orb1, 0.17), sdSphere(p - orb2, 0.14), 0.25);

  float d = smin(dMain, dOrbs, 0.28);

  if (uDistortion > 0.01 && uShape < 1.5) {
    float ripple = sin(q.x * 5.0 + t * 1.5) * sin(q.y * 5.0 - t * 1.2) * sin(q.z * 5.0 + t);
    d += ripple * uDistortion * 0.055;
  }

  return d;
}

vec3 calcNormal(vec3 p, float t) {
  vec2 e = vec2(0.0025, -0.0025);
  vec3 g =
    e.xyy * mapScene(p + e.xyy, t) +
    e.yyx * mapScene(p + e.yyx, t) +
    e.yxy * mapScene(p + e.yxy, t) +
    e.xxx * mapScene(p + e.xxx, t);
  float gLen = length(g);
  return gLen > 1e-5 ? (g / gLen) : vec3(0.0, 1.0, 0.0);
}

float calcAO(vec3 pos, vec3 nor, float t) {
  int taps = uQuality < 0.25 ? 2 : (uQuality < 0.75 ? 3 : 4);
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 4; i++) {
    if (i >= taps) break;
    float h = 0.025 + 0.11 * float(i) / 3.0;
    float d = mapScene(pos + h * nor, t);
    occ += (h - d) * sca;
    sca *= 0.88;
  }
  return clamp(1.0 - 2.2 * occ, 0.0, 1.0);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = (vUv - 0.5) * vec2(aspect, 1.0) * 2.0;

  float t = uTime * 0.85;
  float camDist = 2.75 / clamp(uDepth, 0.45, 2.2);
  camDist -= uMouseDown * 0.22;

  // Interactive 3D camera orbit from pointer position
  vec2 mOffset = (uMouse - 0.5) * 1.55 * uMouseActive;
  vec3 ro = vec3(0.0, 0.08 * sin(t * 0.4), camDist);
  ro.xz *= rot2(-mOffset.x + sin(t * 0.22) * 0.18);
  ro.yz *= rot2(mOffset.y * 0.65);

  vec3 ta = vec3(0.0, 0.0, 0.0);
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.55 * ww);

  int maxSteps = uQuality < 0.25 ? 32 : (uQuality < 0.75 ? 48 : 72);
  float maxDist = 7.0;
  float dTotal = 0.0;
  float minDist = 1e5;
  bool hit = false;

  // Analytic bounding-sphere distance check avoids 72 wasted SDF steps on outer background pixels
  float proj = dot(-ro, rd);
  float rayDistSq = dot(ro + rd * max(proj, 0.0), ro + rd * max(proj, 0.0));
  if (rayDistSq < 2.35) {
    for (int i = 0; i < 72; i++) {
      if (i >= maxSteps) break;
      vec3 p = ro + rd * dTotal;
      float d = mapScene(p, t);
      minDist = min(minDist, max(d, 0.0));
      if (d < 0.0018) {
        hit = true;
        break;
      }
      if (dTotal > maxDist) break;
      dTotal += d * 0.85;
    }
  } else {
    minDist = sqrt(rayDistSq) - 1.05;
  }

  float darkAmt = clamp(uTheme, 0.0, 1.0);
  vec3 baseDark = uHasBgColor > 0.5 ? uBgColor : vec3(0.03, 0.04, 0.085);
  vec3 baseLight = uHasBgColor > 0.5 ? uBgColor : vec3(0.955, 0.95, 0.935);
  vec3 bgCol = mix(baseLight, baseDark, darkAmt);

  // Volumetric aura around the 3D object
  float aura = exp(-minDist * 4.5);
  vec3 auraCol = mix(uColor1, uColor2, 0.5 + 0.5 * sin(uv.x + uv.y + t * 0.5));
  auraCol = mix(auraCol, uColor3, aura * 0.45);

  if (!hit) {
    if (uTransparentBg > 0.5) {
      float alpha = clamp(aura * 0.52, 0.0, 1.0);
      fragColor = vec4(auraCol * alpha, alpha);
      return;
    }
    vec3 sky = bgCol + auraCol * aura * mix(0.18, 0.36, darkAmt);
    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * mix(0.14, 0.65, darkAmt);
    fragColor = vec4(clamp(sky * vig, 0.0, 1.0), 1.0);
    return;
  }

  vec3 pos = ro + rd * dTotal;
  vec3 nor = calcNormal(pos, t);
  float ao = calcAO(pos, nor, t);
  vec3 viewDir = -rd;

  // 3-point 3D studio lighting
  vec3 keyDir = normalize(vec3(0.65, 0.8, 0.6));
  vec3 fillDir = normalize(vec3(-0.75, -0.35, 0.45));
  vec3 rimDir = normalize(vec3(-0.2, 0.5, -0.85));

  float keyDiff = max(dot(nor, keyDir), 0.0);
  float fillDiff = max(dot(nor, fillDir), 0.0);
  float rimDiff = max(dot(nor, rimDir), 0.0);

  vec3 hkRaw = keyDir + viewDir;
  vec3 halfKey = length(hkRaw) > 1e-4 ? normalize(hkRaw) : nor;
  vec3 hrRaw = rimDir + viewDir;
  vec3 halfRim = length(hrRaw) > 1e-4 ? normalize(hrRaw) : nor;
  float glossPow = mix(14.0, 64.0, clamp(uGloss * 0.6, 0.0, 1.0));
  float specKey = pow(max(dot(nor, halfKey), 0.0), glossPow) * uGloss;
  float specRim = pow(max(dot(nor, halfRim), 0.0), glossPow * 0.7) * uGloss;

  float fresnel = pow(1.0 - max(dot(nor, viewDir), 0.0), 3.0);
  float irid = 0.5 + 0.5 * sin(dot(nor, viewDir) * 5.5 + pos.y * 2.5 + t * 0.8);

  vec3 baseAlbedo = mix(uColor1, uColor2, 0.5 + 0.5 * nor.y);
  baseAlbedo = mix(baseAlbedo, uColor3, fresnel * 0.65 + irid * 0.25);

  vec3 litCol = baseAlbedo * (0.24 + keyDiff * 0.78 + fillDiff * 0.32) * ao;
  litCol += mix(vec3(1.0), uColor3, 0.35) * specKey * 0.95;
  litCol += uColor2 * rimDiff * 0.42 + uColor3 * specRim * 0.45;
  litCol += mix(uColor2, uColor3, irid) * fresnel * 0.55;

  // Depth fog blend for smooth silhouette edges
  float fog = smoothstep(1.2, 5.2, dTotal);
  if (uTransparentBg > 0.5) {
    vec3 col = clamp(mix(litCol, auraCol, fog * 0.35), 0.0, 1.0);
    float alpha = clamp(0.96 - fog * 0.25 + fresnel * 0.15, 0.0, 1.0);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  vec3 finalCol = mix(litCol, bgCol + auraCol * 0.25, fog * 0.45);
  float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * mix(0.12, 0.55, darkAmt);
  fragColor = vec4(clamp(finalCol * vig, 0.0, 1.0), 1.0);
}`;

function resolveShapeValue(shape: unknown): number {
    if (typeof shape === 'number') return shape;
    const raw = String(shape ?? 'prism').trim().toLowerCase();
    if (raw === 'torus') return 1.0;
    if (raw === 'orb' || raw === 'sphere') return 2.0;
    return 0.0;
}

export const prism3dEffect = createWebGLEffect({
    name: 'prism-3d',
    fragmentShader: PRISM_3D_FRAGMENT,
    defaultColors: ['#6366f1', '#06b6d4', '#f472b6'],
    trackScrollByDefault: true,
    resolveUniforms(options) {
        const bg = resolveBgUniforms(options, '#070a16');
        return {
            uBgColor: bg.uBgColor,
            uHasBgColor: bg.uHasBgColor,
            uTransparentBg: bg.uTransparentBg,
            uShape: resolveShapeValue(options.shape),
            uDepth: typeof options.depth === 'number' && Number.isFinite(options.depth) ? options.depth : 1.0,
            uGloss: typeof options.gloss === 'number' && Number.isFinite(options.gloss) ? options.gloss : 1.0,
            uDistortion:
                typeof options.distortion === 'number' && Number.isFinite(options.distortion)
                    ? options.distortion
                    : 0.35,
        };
    },
});
