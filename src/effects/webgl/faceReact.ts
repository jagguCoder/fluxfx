import { discoverElementTextureHints } from '../../core/lcp';
import { WebGLQuad, type WebGLQuadOptions } from '../../core/webGLQuad';
import { resolveBgUniforms } from './factory';
import type {
    FaceReactCustomZone,
    FaceReactDeformMode,
    FaceReactEmotionDetail,
    FaceReactEmotionState,
    FaceReactGestureDetail,
    FXInstance,
    FXOptions,
    FXPlugin,
    ImageFitMode,
    ImagePosition,
    UniformValue,
} from '../../core/types';

const SUB_DT = 1 / 120;
const MAX_SUBSTEPS = 8;

const BUILTIN_STATES = new Set(['neutral', 'hurt', 'angry', 'shy', 'happy']);

// Cache MediaElementSource per HTMLMediaElement across mounts to prevent AudioContext InvalidStateError
const audioSourceCache = new WeakMap<
    HTMLMediaElement,
    { ctx: AudioContext; analyser: AnalyserNode; bins: Uint8Array<ArrayBuffer> }
>();

interface ZoneCircle {
    x: number;
    y: number;
    r: number;
}

interface ResolvedCustomZone {
    name: string;
    x: number;
    y: number;
    r: number;
    gesture: 'poke' | 'hover' | 'rub' | 'pinch';
    state: FaceReactEmotionState;
    deform: 'squish' | 'pinch' | 'none';
    duration: number;
    color: string;
}

interface ResolvedFaceConfig {
    src: string;
    hurtSrc: string;
    angrySrc: string;
    shySrc: string;
    happySrc: string;
    blinkSrc: string;
    talkSrc: string;
    states: Record<string, string>;
    deformMode: FaceReactDeformMode;
    customZones: ResolvedCustomZone[];
    watchFocus: Record<string, FaceReactEmotionState>;
    watchHover: Record<string, FaceReactEmotionState>;
    watchTyping: boolean | string;
    memory: boolean;
    audioSelector: string;
    fit: ImageFitMode;
    position: ImagePosition;
    bgColor: string;
    leftCheek: ZoneCircle;
    rightCheek: ZoneCircle;
    lips: ZoneCircle;
    headTop: ZoneCircle;
    pinchAnywhere: boolean;
    elasticity: number;
    pullLimit: number;
    pinchRadius: number;
    painThreshold: number;
    angerDuration: number;
    blushColor: [number, number, number];
    blushStrength: number;
    gazeStrength: number;
    idleLife: boolean;
    expressionMask: 'face' | 'full';
    debugZones: boolean;
    respectReducedMotion: boolean;
    onEmotion?: (detail: FaceReactEmotionDetail) => void;
    onGesture?: (detail: FaceReactGestureDetail) => void;
}

const FACE_REACT_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBaseTex;
uniform vec2 uBaseTexSize;
uniform float uBaseTexReady;

uniform sampler2D uHurtTex;
uniform float uHurtTexReady;
uniform float uUseHurt;
uniform sampler2D uAngryTex;
uniform float uAngryTexReady;
uniform float uUseAngry;
uniform sampler2D uShyTex;
uniform float uShyTexReady;
uniform float uUseShy;
uniform sampler2D uHappyTex;
uniform float uHappyTexReady;
uniform float uUseHappy;
uniform sampler2D uBlinkTex;
uniform float uBlinkTexReady;
uniform float uUseBlink;
uniform sampler2D uTalkTex;
uniform float uTalkTexReady;
uniform float uUseTalk;
uniform sampler2D uCustomTex;
uniform float uCustomTexReady;
uniform float uUseCustom;

uniform vec2 uResolution;
uniform vec3 uBgColor;
uniform float uHasBgColor;
uniform float uTransparentBg;
uniform float uFit;
uniform vec2 uPosition;

// Soft-body cheek pinch & plushie squish uniforms (normalized top-down image UV 0..1)
uniform vec2 uPinchOrigin;
uniform vec2 uPinchDisp;
uniform float uPinchRadius;
uniform vec2 uSquishOrigin;
uniform float uSquishAmt;
uniform float uSquishRadius;

// Emotion, Audio Lip-Sync & Biomechanics uniforms
uniform vec2 uLeftCheek;
uniform vec2 uRightCheek;
uniform vec2 uLips;
uniform float uPain;
uniform float uAnger;
uniform float uShy;
uniform float uHappy;
uniform float uBlink;
uniform float uTalk;
uniform float uCustomWeight;
uniform float uBreath;
uniform vec2 uHeadLean;
uniform vec2 uShake;
uniform vec3 uBlushColor;
uniform float uBlushStrength;
uniform float uExpressionMask;
uniform float uTime;

vec2 screenToImageUv(vec2 uv, vec2 container, vec2 media, float fitMode, vec2 posAnchor) {
  float ca = container.x / max(container.y, 1.0);
  float ma = media.x / max(media.y, 1.0);
  vec2 scale = vec2(1.0);
  if (fitMode < 0.5) {
    if (ca > ma) scale.y = ma / ca;
    else scale.x = ca / ma;
  } else {
    if (ca > ma) scale.x = ca / ma;
    else scale.y = ma / ca;
  }
  vec2 fitted = (uv - posAnchor) * scale + posAnchor;
  return vec2(fitted.x, 1.0 - fitted.y);
}

vec4 sampleImg(sampler2D tex, vec2 imgUv) {
  if (imgUv.x < 0.0 || imgUv.x > 1.0 || imgUv.y < 0.0 || imgUv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(tex, imgUv);
}

void main() {
  if (uBaseTexReady < 0.5) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
      fragColor = vec4(uBgColor, 1.0);
    } else {
      fragColor = vec4(0.0);
    }
    return;
  }

  vec2 mediaSize = max(uBaseTexSize, vec2(1.0));
  vec2 imgUv = screenToImageUv(vUv, uResolution, mediaSize, uFit, uPosition);

  // Subtle breathing chest lift (anchored at bottom) + cursor lean + pain micro-shake + happy head-pat squish
  vec2 pivot = vec2(0.5, 0.88);
  vec2 p = imgUv - pivot;
  float breathScaleY = 1.0 + uBreath * 0.0085 - uHappy * 0.012 * abs(sin(uTime * 7.5)) + uTalk * 0.005;
  float breathScaleX = 1.0 + uBreath * 0.003 + uHappy * 0.008 * abs(sin(uTime * 7.5));
  p.x /= breathScaleX;
  p.y /= breathScaleY;

  // Bashful shy tilt + cursor/typing gaze lean (gentle 2D rotation around lower neck pivot)
  float tiltAngle = uHeadLean.x * 0.045 - uShy * 0.045;
  float cA = cos(tiltAngle);
  float sA = sin(tiltAngle);
  p = mat2(cA, -sA, sA, cA) * p;

  vec2 uv = p + pivot;
  uv -= vec2(uHeadLean.x * 0.020, uHeadLean.y * 0.015);
  uv -= uShake;

  // Subtle angry cheek puff micro-motion
  if (uAnger > 0.02) {
    float puff = sin(uTime * 5.2) * 0.004 * uAnger;
    vec2 lcRel = uv - uLeftCheek;
    vec2 rcRel = uv - uRightCheek;
    float lMask = exp(-dot(lcRel, lcRel) / 0.0085);
    float rMask = exp(-dot(rcRel, rcRel) / 0.0085);
    uv -= lcRel * (0.045 * uAnger + puff) * lMask;
    uv -= rcRel * (0.045 * uAnger + puff) * rMask;
  }

  // Soft-body Mode A: Gaussian cheek pinch + Poisson volume-conserving lateral tuck (nu ~ 0.42)
  float dispLen = length(uPinchDisp);
  if (dispLen > 0.00015) {
    vec2 rel = uv - uPinchOrigin;
    float r2 = dot(rel, rel);
    float sig2 = max(uPinchRadius * uPinchRadius, 0.0005);
    float gauss = exp(-r2 / (2.0 * sig2));

    vec2 pullDir = uPinchDisp / dispLen;
    vec2 perp = vec2(-pullDir.y, pullDir.x);
    float sideProj = dot(rel, perp);
    vec2 lateralTuck = perp * sideProj * (dispLen * 1.4) * gauss;
    uv = uv - uPinchDisp * gauss + lateralTuck;
  }

  // Soft-body Mode B: Plushie / Nose-Boop radial inward squish + elastic recoil overshoot
  if (abs(uSquishAmt) > 0.00025) {
    vec2 sRel = uv - uSquishOrigin;
    float sr2 = dot(sRel, sRel);
    float sSig2 = max(uSquishRadius * uSquishRadius, 0.0006);
    float sGauss = exp(-sr2 / (2.0 * sSig2));
    // Positive uSquishAmt compresses radially inward (dimple press); negative rebounds outward!
    uv += sRel * (uSquishAmt * 0.36 * sGauss);
  }

  // Procedural AI Voice / Audio Lip-Sync jaw bounce (works even on a single photo without talkSrc!)
  bool hasTalk = uTalkTexReady > 0.5 && uUseTalk > 0.5;
  if (uTalk > 0.01) {
    vec2 jawCenter = uLips + vec2(0.0, 0.016);
    vec2 mRel = (uv - jawCenter) / vec2(0.075, 0.052);
    float mMask = exp(-dot(mRel, mRel) * 1.45);
    float lowerGate = smoothstep(-0.025, 0.02, uv.y - uLips.y);
    float jawDrop = (hasTalk ? 0.009 : 0.022) * uTalk * mMask * lowerGate;
    uv.y -= jawDrop;
    // Slight mouth-corner vertical opening when speaking without dedicated talkSrc
    if (!hasTalk) {
      float lipOpen = exp(-dot((uv - uLips) / vec2(0.052, 0.022), (uv - uLips) / vec2(0.052, 0.022)));
      uv.y -= (uv.y - uLips.y) * 0.34 * uTalk * lipOpen;
    }
  }

  bool inFrame = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0;
  if (!inFrame) {
    if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
      fragColor = vec4(uBgColor, 1.0);
    } else {
      fragColor = vec4(0.0);
    }
    return;
  }

  vec4 baseCol = sampleImg(uBaseTex, uv);
  vec4 col = baseCol;

  // Regional Face-Core Blending Mask (evaluated in deformed UV so expressions stretch WITH the face!)
  vec2 cheekMid = mix(uLeftCheek, uRightCheek, 0.5);
  float cheekSpan = max(length(uRightCheek - uLeftCheek), 0.14);
  float cheekToLips = max(uLips.y - cheekMid.y, 0.055);
  vec2 faceCenter = vec2(cheekMid.x, cheekMid.y + cheekToLips * 0.05);
  vec2 faceRadii = vec2(cheekSpan * 1.04, cheekToLips * 2.85);
  vec2 fNorm = (uv - faceCenter) / faceRadii;
  float faceCore = 1.0 - smoothstep(0.68, 1.04, length(fNorm));
  float exprMask = uExpressionMask > 0.5 ? faceCore : 1.0;

  bool hasHappy  = uHappyTexReady > 0.5 && uUseHappy > 0.5;
  bool hasShy    = uShyTexReady > 0.5 && uUseShy > 0.5;
  bool hasAngry  = uAngryTexReady > 0.5 && uUseAngry > 0.5;
  bool hasHurt   = uHurtTexReady > 0.5 && uUseHurt > 0.5;
  bool hasBlink  = uBlinkTexReady > 0.5 && uUseBlink > 0.5;
  bool hasCustom = uCustomTexReady > 0.5 && uUseCustom > 0.5;

  // Built-in Level 2 expressions with crisp perceptual S-curve blending
  if (hasHappy && uHappy > 0.01) {
    vec4 hCol = sampleImg(uHappyTex, uv);
    float w = smoothstep(0.06, 0.68, uHappy) * exprMask;
    col.rgb = mix(col.rgb, hCol.rgb, w);
    if (uExpressionMask < 0.5) col.a = mix(col.a, hCol.a, w);
  }
  if (hasShy && uShy > 0.01) {
    vec4 sCol = sampleImg(uShyTex, uv);
    float w = smoothstep(0.06, 0.68, uShy) * exprMask;
    col.rgb = mix(col.rgb, sCol.rgb, w);
    if (uExpressionMask < 0.5) col.a = mix(col.a, sCol.a, w);
  }
  if (hasAngry && uAnger > 0.01) {
    vec4 aCol = sampleImg(uAngryTex, uv);
    float w = smoothstep(0.06, 0.68, uAnger) * exprMask;
    col.rgb = mix(col.rgb, aCol.rgb, w);
    if (uExpressionMask < 0.5) col.a = mix(col.a, aCol.a, w);
  }
  if (hasHurt && uPain > 0.01) {
    vec4 pCol = sampleImg(uHurtTex, uv);
    float w = smoothstep(0.05, 0.58, uPain) * exprMask;
    col.rgb = mix(col.rgb, pCol.rgb, w);
    if (uExpressionMask < 0.5) col.a = mix(col.a, pCol.a, w);
  }
  // Open-World Custom Named State texture slot (e.g. coverEyes, thinking, surprised, sleepy)
  if (hasCustom && uCustomWeight > 0.01) {
    vec4 cCol = sampleImg(uCustomTex, uv);
    float w = smoothstep(0.06, 0.68, uCustomWeight) * exprMask;
    col.rgb = mix(col.rgb, cCol.rgb, w);
    if (uExpressionMask < 0.5) col.a = mix(col.a, cCol.a, w);
  }
  // Optional open-mouth speaking frame (blended tightly around lower face/lips so eyes keep current emotion!)
  if (hasTalk && uTalk > 0.02) {
    vec4 tCol = sampleImg(uTalkTex, uv);
    vec2 mNorm = (uv - (uLips + vec2(0.0, 0.01))) / vec2(cheekSpan * 0.52, cheekToLips * 0.85);
    float mouthCore = 1.0 - smoothstep(0.55, 1.05, length(mNorm));
    float w = smoothstep(0.08, 0.72, uTalk) * (uExpressionMask > 0.5 ? mouthCore : 1.0);
    col.rgb = mix(col.rgb, tCol.rgb, w);
  }
  if (hasBlink && uBlink > 0.01 && uPain < 0.45 && uHappy < 0.45 && uCustomWeight < 0.45) {
    vec4 bCol = sampleImg(uBlinkTex, uv);
    float w = clamp(uBlink * (1.0 - max(max(uPain, uHappy), uCustomWeight)), 0.0, 1.0) * exprMask;
    col.rgb = mix(col.rgb, bCol.rgb, w);
  }

  // Procedural Subsurface Rosy Blush Bloom (auto-balances when dedicated expression artwork is loaded)
  float shyArtScale = hasShy ? 0.34 : 0.92;
  float shyFlush = uShy * shyArtScale;
  float happyFlush = uHappy * (hasHappy ? 0.16 : 0.42);
  float angryFlush = uAnger * (hasAngry ? 0.14 : 0.32);
  float totalCheekBlush = clamp(shyFlush + happyFlush + angryFlush, 0.0, 1.0) * clamp(uBlushStrength, 0.0, 1.5);

  if (totalCheekBlush > 0.005 || uPain > 0.02) {
    vec2 dL = (uv - uLeftCheek) / vec2(0.088, 0.056);
    vec2 dR = (uv - uRightCheek) / vec2(0.088, 0.056);
    float blushL = exp(-dot(dL, dL) * 1.15);
    float blushR = exp(-dot(dR, dR) * 1.15);

    vec2 midBridge = mix(uLeftCheek, uRightCheek, 0.5) - vec2(0.0, 0.018);
    vec2 dM = (uv - midBridge) / vec2(0.11, 0.032);
    float bridgeMask = exp(-dot(dM, dM) * 1.4) * 0.28 * uShy;

    float cheekMask = clamp((blushL + blushR) * 0.72 + bridgeMask, 0.0, 1.0) * totalCheekBlush;

    float pinchFlush = 0.0;
    if (uPain > 0.02 && dispLen > 0.001) {
      vec2 dP = (uv - uPinchOrigin) / vec2(0.095, 0.075);
      pinchFlush = exp(-dot(dP, dP) * 1.2) * uPain * 0.52 * clamp(uBlushStrength, 0.2, 1.5);
    }

    float flushAmt = clamp(cheekMask + pinchFlush, 0.0, 0.72) * col.a;
    float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
    float skinGate = smoothstep(0.14, 0.36, lum);
    vec3 tinted = mix(col.rgb * mix(vec3(1.0), uBlushColor * 1.22, 0.65), uBlushColor, 0.35);
    col.rgb = mix(col.rgb, tinted, flushAmt * skinGate);
  }

  vec3 outPm = col.rgb * col.a;
  if (uHasBgColor > 0.5 && uTransparentBg < 0.5) {
    fragColor = vec4(uBgColor * (1.0 - col.a) + outPm, 1.0);
    return;
  }

  fragColor = vec4(outPm, col.a);
}
`;

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

function clamp01(v: number): number {
    return Math.min(1, Math.max(0, v));
}

function toNum(v: unknown, fallback: number): number {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

function toBool(v: unknown, fallback: boolean): boolean {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (s === 'true' || s === '1' || s === 'yes' || s === '') return true;
        if (s === 'false' || s === '0' || s === 'no') return false;
    }
    return fallback;
}

function toStr(v: unknown): string {
    return typeof v === 'string' ? v.trim() : '';
}

function parseHexRgb(hex: unknown, fallback: [number, number, number]): [number, number, number] {
    if (typeof hex !== 'string') return fallback;
    const clean = hex.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
            parseInt(clean.slice(0, 2), 16) / 255,
            parseInt(clean.slice(2, 4), 16) / 255,
            parseInt(clean.slice(4, 6), 16) / 255,
        ];
    }
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return [
            parseInt(clean[0] + clean[0], 16) / 255,
            parseInt(clean[1] + clean[1], 16) / 255,
            parseInt(clean[2] + clean[2], 16) / 255,
        ];
    }
    return fallback;
}

function parseZone(raw: unknown, fallback: ZoneCircle): ZoneCircle {
    if (Array.isArray(raw) && raw.length >= 2) {
        const x = Number(raw[0]);
        const y = Number(raw[1]);
        const r = raw.length >= 3 ? Number(raw[2]) : fallback.r;
        if (Number.isFinite(x) && Number.isFinite(y)) {
            return { x: clamp01(x), y: clamp01(y), r: clamp(Number.isFinite(r) ? r : fallback.r, 0.03, 0.35) };
        }
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const o = raw as Record<string, unknown>;
        return {
            x: clamp01(toNum(o.x, fallback.x)),
            y: clamp01(toNum(o.y, fallback.y)),
            r: clamp(toNum(o.r, fallback.r), 0.03, 0.35),
        };
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
        const parts = raw.split(',').map((s) => Number(s.trim()));
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
            return {
                x: clamp01(parts[0]),
                y: clamp01(parts[1]),
                r: clamp(parts.length >= 3 && Number.isFinite(parts[2]) ? parts[2] : fallback.r, 0.03, 0.35),
            };
        }
    }
    return fallback;
}

function parseStringRecord(raw: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    let obj = raw;
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
        try {
            obj = JSON.parse(raw);
        } catch {
            return out;
        }
    }
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
            const key = k.trim();
            const val = toStr(v);
            if (key && val) out[key] = val;
        }
    }
    return out;
}

function parseCustomZones(raw: unknown): ResolvedCustomZone[] {
    let arr = raw;
    if (typeof raw === 'string' && raw.trim().startsWith('[')) {
        try {
            arr = JSON.parse(raw);
        } catch {
            return [];
        }
    }
    if (!Array.isArray(arr)) return [];
    const out: ResolvedCustomZone[] = [];
    for (let i = 0; i < arr.length; i++) {
        const item = arr[i] as FaceReactCustomZone | undefined;
        if (!item || typeof item !== 'object') continue;
        const name = toStr(item.name) || `zone-${i + 1}`;
        const x = clamp01(toNum(item.x, 0.5));
        const y = clamp01(toNum(item.y, 0.5));
        const r = clamp(toNum(item.r, 0.07), 0.025, 0.35);
        const gRaw = toStr(item.gesture).toLowerCase();
        const gesture: ResolvedCustomZone['gesture'] =
            gRaw === 'hover' || gRaw === 'rub' || gRaw === 'pinch' ? gRaw : 'poke';
        const dRaw = toStr(item.deform).toLowerCase();
        const deform: ResolvedCustomZone['deform'] =
            dRaw === 'pinch' || dRaw === 'none' ? dRaw : 'squish';
        const state = (toStr(item.state) || 'happy') as FaceReactEmotionState;
        const duration = clamp(toNum(item.duration, 1.8), 0.3, 8.0);
        const color = toStr(item.color) || '#38bdf8';
        out.push({ name, x, y, r, gesture, state, deform, duration, color });
    }
    return out;
}

function resolvePosVec(pos: ImagePosition): [number, number] {
    if (pos === 'top') return [0.5, 1.0];
    if (pos === 'bottom') return [0.5, 0.0];
    return [0.5, 0.5];
}

function parseWatchTyping(v: unknown): boolean | string {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.trim();
        const low = s.toLowerCase();
        if (low === '' || low === 'true' || low === '1' || low === 'yes') return true;
        if (low === 'false' || low === '0' || low === 'no') return false;
        return s;
    }
    return false;
}

function parseConfig(options: FXOptions): ResolvedFaceConfig {
    const rawFit = toStr(options.fit).toLowerCase();
    const fit: ImageFitMode = rawFit === 'contain' ? 'contain' : 'cover';
    const rawPos = toStr(options.position).toLowerCase();
    const position: ImagePosition = rawPos === 'top' || rawPos === 'bottom' ? rawPos : 'center';
    const rawDeform = toStr(options.deformMode).toLowerCase();
    const deformMode: FaceReactDeformMode =
        rawDeform === 'squish' || rawDeform === 'auto' ? rawDeform : 'pinch';

    return {
        src: toStr(options.src) || toStr(options.baseSrc) || toStr(options.baseImage) || toStr(options.image),
        hurtSrc: toStr(options.hurtSrc),
        angrySrc: toStr(options.angrySrc),
        shySrc: toStr(options.shySrc),
        happySrc: toStr(options.happySrc),
        blinkSrc: toStr(options.blinkSrc),
        talkSrc: toStr(options.talkSrc),
        states: parseStringRecord(options.states),
        deformMode,
        customZones: parseCustomZones(options.customZones),
        watchFocus: parseStringRecord(options.watchFocus) as Record<string, FaceReactEmotionState>,
        watchHover: parseStringRecord(options.watchHover) as Record<string, FaceReactEmotionState>,
        watchTyping: parseWatchTyping(options.watchTyping),
        memory: toBool(options.memory, false),
        audioSelector: toStr(options.audioSelector),
        fit,
        position,
        bgColor: toStr(options.bgColor),
        leftCheek: parseZone(options.leftCheek, { x: 0.41, y: 0.54, r: 0.095 }),
        rightCheek: parseZone(options.rightCheek, { x: 0.59, y: 0.54, r: 0.095 }),
        lips: parseZone(options.lips, { x: 0.50, y: 0.61, r: 0.07 }),
        headTop: parseZone(options.headTop, { x: 0.50, y: 0.25, r: 0.14 }),
        pinchAnywhere: toBool(options.pinchAnywhere, true),
        elasticity: clamp(toNum(options.elasticity, 24), 10, 42),
        pullLimit: clamp(toNum(options.pullLimit, 0.085), 0.025, 0.18),
        pinchRadius: clamp(toNum(options.pinchRadius, 0.145), 0.06, 0.30),
        painThreshold: clamp(toNum(options.painThreshold, 0.35), 0.1, 0.85),
        angerDuration: clamp(toNum(options.angerDuration, 2.6), 0.5, 8.0),
        blushColor: parseHexRgb(options.blushColor, [0.96, 0.42, 0.52]),
        blushStrength: clamp(toNum(options.blushStrength, 0.95), 0, 1.5),
        gazeStrength: clamp(toNum(options.gazeStrength, 0), 0, 2.0),
        idleLife: toBool(options.idleLife, false),
        expressionMask: toStr(options.expressionMask).toLowerCase() === 'full' ? 'full' : 'face',
        debugZones: toBool(options.debugZones, false),
        respectReducedMotion: options.respectReducedMotion ?? true,
        onEmotion: typeof options.onEmotion === 'function' ? options.onEmotion : undefined,
        onGesture: typeof options.onGesture === 'function' ? options.onGesture : undefined,
    };
}

/**
 * Open-World Interactive WebGL2 Soft-Body Character & Reaction Engine (`face-react`):
 * - Multi-physics single-pass WebGL2 shader: Gaussian cheek pinch (Poisson tuck) + Plushie/Poke radial squish
 * - 120Hz underdamped elastic snap-back springs for authentic fleshy / foam recoil
 * - Built-in Emotion State Machine + Unlimited Open Custom States (`states` + `fluxfx:set-state` lockable API)
 * - Built-in SaaS Form & UI Binding (`watchFocus`, `watchHover`) + Custom Hit Zones (`customZones`)
 * - Real-time Audio & AI Streaming Voice Lip-Sync (`talkSrc` + `fluxfx:speak` / `audioSelector`)
 * - Zero-JS Declarative Reaction Stickers (`[data-fx-react="angry"]`) + Optional Mood Memory (`memory: true`)
 */
export const faceReactEffect: FXPlugin = {
    name: 'face-react',
    mount(el: HTMLElement, rawOptions: FXOptions): FXInstance {
        let mergedOptions: FXOptions = { ...rawOptions };
        const domHints = discoverElementTextureHints(el);
        if (!mergedOptions.src && !mergedOptions.baseSrc && !mergedOptions.baseImage && !mergedOptions.image && domHints.primarySrc) {
            mergedOptions.src = domHints.primarySrc;
        }
        let cfg = parseConfig(mergedOptions);

        const prevTouchAction = el.style.touchAction;
        if (!prevTouchAction) {
            el.style.touchAction = 'pan-y';
        }
        const prevCursor = el.style.cursor;
        el.style.cursor = 'grab';

        // Track natural media dimensions so screenToImageUv matches the GLSL shader 1:1
        let mediaW = 1024;
        let mediaH = 1024;
        let probeImg: HTMLImageElement | null = null;
        const preloadedStateUrls = new Set<string>();

        const preloadCustomStates = (statesMap: Record<string, string>) => {
            if (typeof Image === 'undefined') return;
            for (const url of Object.values(statesMap)) {
                if (!url || preloadedStateUrls.has(url)) continue;
                preloadedStateUrls.add(url);
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.decoding = 'async';
                img.src = url;
            }
        };

        const probeMediaSize = (url: string) => {
            if (!url || typeof Image === 'undefined') return;
            // Reuse already-rendered native SSR <img> dimensions when available (zero redundant download)
            const nativeImg = domHints.fallbackImgs[0];
            if (nativeImg && nativeImg.complete && nativeImg.naturalWidth > 0) {
                const nativeSrc = nativeImg.getAttribute('src')?.trim() || nativeImg.currentSrc || '';
                if (nativeSrc && (nativeSrc === url || nativeImg.currentSrc.endsWith(url))) {
                    mediaW = nativeImg.naturalWidth;
                    mediaH = nativeImg.naturalHeight;
                    return;
                }
            }
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.decoding = 'async';
            img.onload = () => {
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    mediaW = img.naturalWidth;
                    mediaH = img.naturalHeight;
                    syncDebugOverlay();
                }
            };
            img.src = url;
            probeImg = img;
        };
        probeMediaSize(cfg.src);
        preloadCustomStates(cfg.states);

        let activeCustomSrc = '';

        const buildTextures = (c: ResolvedFaceConfig, customUrl = activeCustomSrc): Record<string, string> => {
            const t: Record<string, string> = {};
            if (c.src) t.uBaseTex = c.src;
            if (c.hurtSrc) t.uHurtTex = c.hurtSrc;
            if (c.angrySrc) t.uAngryTex = c.angrySrc;
            if (c.shySrc) t.uShyTex = c.shySrc;
            if (c.happySrc) t.uHappyTex = c.happySrc;
            if (c.blinkSrc) t.uBlinkTex = c.blinkSrc;
            if (c.talkSrc) t.uTalkTex = c.talkSrc;
            if (customUrl) t.uCustomTex = customUrl;
            return t;
        };

        const buildStaticUniforms = (c: ResolvedFaceConfig): Record<string, UniformValue> => {
            const bg = resolveBgUniforms({ bgColor: c.bgColor || 'transparent' }, '#000000');
            return {
                uBgColor: bg.uBgColor,
                uHasBgColor: bg.uHasBgColor,
                uTransparentBg: bg.uTransparentBg,
                uFit: c.fit === 'contain' ? 1.0 : 0.0,
                uPosition: resolvePosVec(c.position),
                uPinchRadius: c.pinchRadius,
                uSquishRadius: Math.max(0.08, c.pinchRadius * 0.92),
                uLeftCheek: [c.leftCheek.x, c.leftCheek.y],
                uRightCheek: [c.rightCheek.x, c.rightCheek.y],
                uLips: [c.lips.x, c.lips.y],
                uBlushColor: c.blushColor,
                uBlushStrength: c.blushStrength,
                uExpressionMask: c.expressionMask === 'face' ? 1.0 : 0.0,
                uUseHurt: c.hurtSrc ? 1.0 : 0.0,
                uUseAngry: c.angrySrc ? 1.0 : 0.0,
                uUseShy: c.shySrc ? 1.0 : 0.0,
                uUseHappy: c.happySrc ? 1.0 : 0.0,
                uUseBlink: c.blinkSrc ? 1.0 : 0.0,
                uUseTalk: c.talkSrc ? 1.0 : 0.0,
                uUseCustom: activeCustomSrc ? 1.0 : 0.0,
            };
        };

        const buildQuadOptions = (c: ResolvedFaceConfig): WebGLQuadOptions => ({
            fragmentShader: FACE_REACT_FRAGMENT,
            speed: 1.0,
            quality: 'high',
            interactive: true,
            trackScroll: false,
            offscreen: false,
            dynamicResolution: false,
            deferGpu: rawOptions.eager ? false : (rawOptions.defer !== false),
            progressive: rawOptions.progressive ?? true,
            readyTexture: 'uBaseTex',
            fallbackElements: domHints.fallbackImgs,
            maxDpr: typeof rawOptions.maxDpr === 'number' ? rawOptions.maxDpr : 2.0,
            pauseWhenHidden: rawOptions.pauseWhenHidden ?? true,
            respectReducedMotion: c.respectReducedMotion,
            uniforms: {
                ...buildStaticUniforms(c),
                uPinchOrigin: [c.leftCheek.x, c.leftCheek.y],
                uPinchDisp: [0, 0],
                uSquishOrigin: [0.5, 0.5],
                uSquishAmt: 0,
                uPain: 0,
                uAnger: 0,
                uShy: 0,
                uHappy: 0,
                uBlink: 0,
                uTalk: 0,
                uCustomWeight: 0,
                uBreath: 0,
                uHeadLean: [0, 0],
                uShake: [0, 0],
            },
            textures: buildTextures(c),
        });

        const quad = new WebGLQuad(el, buildQuadOptions(cfg));
        el.classList.add('fxp-gl-active');

        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = cfg.respectReducedMotion && (reducedMotionQuery?.matches ?? false);

        // Physics & Soft-Body State
        let pinchOriginX = cfg.leftCheek.x;
        let pinchOriginY = cfg.leftCheek.y;
        let targetDispX = 0;
        let targetDispY = 0;
        let dispX = 0;
        let dispY = 0;
        let dispVx = 0;
        let dispVy = 0;

        // Plushie / Poke Squish 120Hz Spring
        let squishOriginX = 0.5;
        let squishOriginY = 0.5;
        let targetSquish = 0;
        let squishAmt = 0;
        let squishVel = 0;

        let isPinching = false;
        let isSquishing = false;
        let pointerDownImgX = 0.5;
        let pointerDownImgY = 0.5;
        let pulledSide: 'left' | 'right' | 'none' = 'none';
        let activePointerId: number | null = null;
        let cachedRect: DOMRect | null = null;

        let targetLeanX = 0;
        let targetLeanY = 0;
        let typingLeanX = 0;
        let typingLeanY = 0;
        let typingNod = 0;
        let leanX = 0;
        let leanY = 0;
        let leanVx = 0;
        let leanVy = 0;

        // Emotion & Open-World Custom State Machine
        let pain = 0;
        let anger = 0;
        let angerHoldTimer = 0;
        let shy = 0;
        let shyHoldTimer = 0;
        let happy = 0;
        let happyHoldTimer = 0;
        let painHoldTimer = 0;
        let lipsDwellSec = 0;
        let overLips = false;
        let overHead = false;
        let lastImgX = 0.5;
        let lastImgY = 0.5;
        let pointerSpeed = 0;
        let headRubEnergy = 0;
        let pinchPeakPull = 0;
        let patGestureSent = false;
        let lipsGestureSent = false;

        // Unlimited Custom States + Lock + Mood Memory
        let activeCustomState = '';
        let customWeight = 0;
        let customHoldTimer = 0;
        let lockedState: FaceReactEmotionState | null = null;
        let focusLockedState: FaceReactEmotionState | null = null;
        let hoverLockedState: FaceReactEmotionState | null = null;
        let affinity = 0;

        // Audio & AI Voice Lip-Sync State
        let talkLevel = 0;
        let externalTalkLevel = 0;
        let autoSpeakActive = false;
        let autoSpeakTimer = 0;
        let activeAudioEntry: { ctx: AudioContext; analyser: AnalyserNode; bins: Uint8Array<ArrayBuffer> } | null = null;
        let activeAudioEl: HTMLMediaElement | null = null;

        let lifeTime = 0;
        let physicsAccum = 0;
        let breathVal = 0;
        let blinkAmount = 0;
        let blinkPhase = -1;
        let nextBlinkWait = 3.1;
        let lastEmittedState: FaceReactEmotionState = 'neutral';
        let lastStickerKey = '';
        let lastEmitTime = 0;
        let wakeFn: (() => void) | null = null;
        let isPaused = false;
        let isDestroyed = false;

        let debugLayer: HTMLDivElement | null = null;

        const screenClientToImgUv = (clientX: number, clientY: number): [number, number] => {
            const rect = cachedRect || el.getBoundingClientRect();
            const rw = Math.max(1, rect.width);
            const rh = Math.max(1, rect.height);
            const u = (clientX - rect.left) / rw;
            const vBottomUp = 1 - (clientY - rect.top) / rh;

            const ca = rw / rh;
            const ma = mediaW / Math.max(1, mediaH);
            let sx = 1;
            let sy = 1;
            if (cfg.fit === 'cover') {
                if (ca > ma) sy = ma / ca;
                else sx = ca / ma;
            } else {
                if (ca > ma) sx = ca / ma;
                else sy = ma / ca;
            }
            const [ax, ay] = resolvePosVec(cfg.position);
            const fx = (u - ax) * sx + ax;
            const fy = (vBottomUp - ay) * sy + ay;
            return [fx, 1 - fy];
        };

        const imgUvToScreenPct = (ix: number, iy: number, ir: number): { left: number; top: number; rx: number; ry: number } => {
            const rect = el.getBoundingClientRect();
            const rw = Math.max(1, rect.width);
            const rh = Math.max(1, rect.height);
            const ca = rw / rh;
            const ma = mediaW / Math.max(1, mediaH);
            let sx = 1;
            let sy = 1;
            if (cfg.fit === 'cover') {
                if (ca > ma) sy = ma / ca;
                else sx = ca / ma;
            } else {
                if (ca > ma) sx = ca / ma;
                else sy = ma / ca;
            }
            const [ax, ay] = resolvePosVec(cfg.position);
            const u = (ix - ax) / sx + ax;
            const vBottomUp = ((1 - iy) - ay) / sy + ay;
            return {
                left: u * 100,
                top: (1 - vBottomUp) * 100,
                rx: (ir / sx) * 100,
                ry: (ir / sy) * 100,
            };
        };

        const syncDebugOverlay = () => {
            if (!cfg.debugZones || isDestroyed) {
                if (debugLayer) {
                    debugLayer.remove();
                    debugLayer = null;
                }
                return;
            }
            if (!debugLayer) {
                debugLayer = document.createElement('div');
                debugLayer.setAttribute('data-fx-debug-zones', 'true');
                Object.assign(debugLayer.style, {
                    position: 'absolute',
                    inset: '0',
                    pointerEvents: 'none',
                    zIndex: '9',
                    overflow: 'hidden',
                });
                el.appendChild(debugLayer);
            }
            const zones: Array<{ label: string; z: ZoneCircle; color: string }> = [
                { label: 'L Cheek', z: cfg.leftCheek, color: '#fb7185' },
                { label: 'R Cheek', z: cfg.rightCheek, color: '#fb7185' },
                { label: 'Lips (Shy)', z: cfg.lips, color: '#f472b6' },
                { label: 'Head Pat', z: cfg.headTop, color: '#34d399' },
            ];
            for (const cz of cfg.customZones) {
                zones.push({ label: `${cz.name} (${cz.gesture})`, z: { x: cz.x, y: cz.y, r: cz.r }, color: cz.color });
            }
            debugLayer.innerHTML = zones
                .map(({ label, z, color }) => {
                    const p = imgUvToScreenPct(z.x, z.y, z.r);
                    return `<div style="position:absolute;left:${p.left.toFixed(1)}%;top:${p.top.toFixed(1)}%;width:${(p.rx * 2).toFixed(1)}%;height:${(p.ry * 2).toFixed(1)}%;transform:translate(-50%,-50%);border:2px dashed ${color};border-radius:999px;background:${color}18;display:flex;align-items:center;justify-content:center;color:#fff;font:700 10px/1 system-ui,sans-serif;text-shadow:0 1px 3px #000;">${label}</div>`;
                })
                .join('');
        };
        syncDebugOverlay();

        // Declarative Reaction Stickers ([data-fx-react="angry"] / [data-fx-react="happy,talking"])
        const initReactionStickers = () => {
            const stickers = el.querySelectorAll<HTMLElement>('[data-fx-react]');
            stickers.forEach((node) => {
                if (node.dataset.fxReactInit === '1') return;
                node.dataset.fxReactInit = '1';
                node.style.pointerEvents = 'none';
                if (!isReducedMotion) {
                    node.style.transition =
                        'opacity 180ms ease, transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)';
                }
                node.style.opacity = '0';
                node.style.transform = 'scale(0.62) translateY(8px)';
                node.setAttribute('data-fx-react-active', 'false');
            });
        };
        initReactionStickers();

        const syncReactionStickers = (state: FaceReactEmotionState, isTalking: boolean) => {
            const key = `${state}|${isTalking ? 1 : 0}`;
            if (key === lastStickerKey) return;
            lastStickerKey = key;
            const stickers = el.querySelectorAll<HTMLElement>('[data-fx-react]');
            if (stickers.length === 0) return;
            initReactionStickers();
            stickers.forEach((node) => {
                const raw = (node.getAttribute('data-fx-react') || '').trim().toLowerCase();
                const targets = raw.split(/[\s,|]+/).filter(Boolean);
                const match =
                    targets.includes(String(state).toLowerCase()) ||
                    (isTalking && targets.includes('talking'));
                node.setAttribute('data-fx-react-active', match ? 'true' : 'false');
                node.style.opacity = match ? '1' : '0';
                node.style.transform = match ? 'scale(1) translateY(0)' : 'scale(0.62) translateY(8px)';
            });
        };

        const swapCustomTexture = (url: string) => {
            if (url === activeCustomSrc) return;
            activeCustomSrc = url;
            quad.setUniform('uUseCustom', activeCustomSrc ? 1.0 : 0.0);
            if (activeCustomSrc) {
                quad.updateOptions({ textures: buildTextures(cfg, activeCustomSrc) });
            }
        };

        const emitGesture = (
            gesture: FaceReactGestureDetail['gesture'],
            state: FaceReactEmotionState,
            intensity: number,
            zone?: string
        ) => {
            const detail: FaceReactGestureDetail = {
                gesture,
                zone,
                state,
                intensity: Number(clamp01(intensity).toFixed(3)),
            };
            cfg.onGesture?.(detail);
            el.dispatchEvent(new CustomEvent('fluxfx:gesture', { bubbles: true, detail }));
        };

        const computeDominantState = (): FaceReactEmotionState => {
            if (activeCustomState && customWeight >= 0.25) return activeCustomState;
            if (pain >= 0.30) return 'hurt';
            if (anger >= 0.28) return 'angry';
            if (shy >= 0.22) return 'shy';
            if (happy >= 0.25) return 'happy';
            return 'neutral';
        };

        const emitEmotion = (force = false) => {
            const state = computeDominantState();
            const isTalking = talkLevel > 0.14;
            syncReactionStickers(state, isTalking);

            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (!force && state === lastEmittedState && now - lastEmitTime < 65) return;
            lastEmittedState = state;
            lastEmitTime = now;

            const pull = clamp01(Math.hypot(dispX, dispY) / Math.max(0.001, cfg.pullLimit));
            const detail: FaceReactEmotionDetail = {
                state,
                pain: Number(pain.toFixed(3)),
                anger: Number(anger.toFixed(3)),
                shy: Number(shy.toFixed(3)),
                happy: Number(happy.toFixed(3)),
                pull: Number(pull.toFixed(3)),
                pulledSide,
                talking: Number(talkLevel.toFixed(3)),
                affinity: Number(affinity.toFixed(3)),
                locked: Boolean(lockedState || focusLockedState || hoverLockedState),
                customState: activeCustomState,
            };
            el.setAttribute('data-fx-emotion', String(state));
            el.setAttribute('data-fx-talking', isTalking ? 'true' : 'false');
            cfg.onEmotion?.(detail);
            el.dispatchEvent(new CustomEvent('fluxfx:emotion', { bubbles: true, detail }));
        };

        const applyNamedState = (
            st: FaceReactEmotionState,
            duration = 2.2,
            lock = false,
            kickPinch = false
        ) => {
            if (st === 'neutral') {
                lockedState = null;
                pain = 0; painHoldTimer = 0;
                anger = 0; angerHoldTimer = 0;
                shy = 0; shyHoldTimer = 0;
                happy = 0; happyHoldTimer = 0;
                activeCustomState = '';
                customHoldTimer = 0;
                emitEmotion(true);
                wakeFn?.();
                return;
            }

            if (lock) {
                lockedState = st;
            } else {
                lockedState = null;
            }

            pain = 0; painHoldTimer = 0;
            anger = 0; angerHoldTimer = 0;
            shy = 0; shyHoldTimer = 0;
            happy = 0; happyHoldTimer = 0;

            const dur = clamp(duration, 0.35, 12.0);

            if (BUILTIN_STATES.has(String(st))) {
                activeCustomState = '';
                customHoldTimer = 0;
                if (st === 'hurt') {
                    pain = 1;
                    painHoldTimer = lock ? 999 : Math.min(dur, 1.4);
                    if (kickPinch) {
                        pinchOriginX = cfg.rightCheek.x;
                        pinchOriginY = cfg.rightCheek.y;
                        quad.setUniform('uPinchOrigin', [pinchOriginX, pinchOriginY]);
                        dispX = cfg.pullLimit * 0.65;
                        dispY = cfg.pullLimit * 0.14;
                        dispVx = 0;
                        dispVy = 0;
                        targetDispX = 0;
                        targetDispY = 0;
                        anger = 0.85;
                        angerHoldTimer = cfg.angerDuration;
                    }
                } else if (st === 'angry') {
                    anger = 1;
                    angerHoldTimer = lock ? 999 : dur;
                } else if (st === 'shy') {
                    shy = 1;
                    shyHoldTimer = lock ? 999 : dur;
                } else if (st === 'happy') {
                    happy = 1;
                    happyHoldTimer = lock ? 999 : dur;
                }
            } else {
                // Unlimited custom named state via cfg.states[st]
                activeCustomState = String(st);
                customHoldTimer = lock ? 999 : dur;
                const customUrl = cfg.states[activeCustomState] || '';
                if (customUrl) swapCustomTexture(customUrl);
                else swapCustomTexture('');
            }
            emitEmotion(true);
            wakeFn?.();
        };

        const resolveEffectiveLock = () => {
            const eff = focusLockedState || hoverLockedState || lockedState;
            if (eff) {
                const prevManualLock = lockedState;
                applyNamedState(eff, 2.2, true, false);
                if (focusLockedState || hoverLockedState) {
                    lockedState = prevManualLock;
                }
            } else {
                // Smoothly release timers so 120Hz physics glides back to neutral instead of snapping
                painHoldTimer = 0;
                angerHoldTimer = 0;
                shyHoldTimer = 0;
                happyHoldTimer = 0;
                customHoldTimer = 0;
                emitEmotion(true);
                wakeFn?.();
            }
        };

        // Bind Audio Element for real-time Web Audio RMS lip-sync
        const attachAudioElement = (mediaEl: HTMLMediaElement | null) => {
            activeAudioEl = mediaEl;
            if (!mediaEl || typeof window === 'undefined') {
                activeAudioEntry = null;
                return;
            }
            const cached = audioSourceCache.get(mediaEl);
            if (cached) {
                activeAudioEntry = cached;
                return;
            }
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return;
            try {
                const ctx = new AudioCtx();
                const srcNode = ctx.createMediaElementSource(mediaEl);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                analyser.smoothingTimeConstant = 0.72;
                srcNode.connect(analyser);
                analyser.connect(ctx.destination);
                const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
                const entry = { ctx, analyser, bins };
                audioSourceCache.set(mediaEl, entry);
                activeAudioEntry = entry;
            } catch {
                activeAudioEntry = null;
            }
        };

        if (cfg.audioSelector && typeof document !== 'undefined') {
            try {
                const found = document.querySelector<HTMLMediaElement>(cfg.audioSelector);
                if (found) attachAudioElement(found);
            } catch {
                // ignore invalid audio selector
            }
        }

        const dist2D = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

        const triggerSquishImpulse = (ix: number, iy: number, strength = 0.72, hold = false) => {
            squishOriginX = ix;
            squishOriginY = iy;
            quad.setUniform('uSquishOrigin', [squishOriginX, squishOriginY]);
            if (hold) {
                isSquishing = true;
                targetSquish = strength;
            } else {
                squishAmt = Math.max(squishAmt, strength * 0.85);
                squishVel = strength * 2.2;
                targetSquish = 0;
            }
            wakeFn?.();
        };

        const onPointerDown = (e: PointerEvent) => {
            if (isPaused || isReducedMotion) return;
            const t = e.target as HTMLElement | null;
            if (t?.closest('a, button, input, select, textarea, label')) return;

            cachedRect = el.getBoundingClientRect();
            const [ix, iy] = screenClientToImgUv(e.clientX, e.clientY);
            if (ix < 0 || ix > 1 || iy < 0 || iy > 1) return;

            pointerDownImgX = ix;
            pointerDownImgY = iy;

            // 1. Check Open Custom Zones first (e.g. nose boop, ear poke, belly squish)
            for (const cz of cfg.customZones) {
                if ((cz.gesture === 'poke' || cz.gesture === 'pinch') && dist2D(ix, iy, cz.x, cz.y) <= cz.r) {
                    if (cz.deform === 'squish') {
                        triggerSquishImpulse(cz.x, cz.y, 0.78, true);
                        activePointerId = e.pointerId;
                    }
                    applyNamedState(cz.state, cz.duration, false, false);
                    emitGesture('customZone', cz.state, 1, cz.name);
                    if (cz.gesture === 'poke') {
                        el.style.cursor = 'grabbing';
                        if (typeof el.setPointerCapture === 'function') {
                            try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                        }
                        return;
                    }
                }
            }

            // 2. Pure Squish / Plushie Mode
            if (cfg.deformMode === 'squish') {
                activePointerId = e.pointerId;
                triggerSquishImpulse(ix, iy, 0.82, true);
                el.style.cursor = 'grabbing';
                el.style.touchAction = 'none';
                if (typeof el.setPointerCapture === 'function') {
                    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                }
                emitGesture('poke', computeDominantState(), 0.8);
                return;
            }

            // 3. Cheek Pinch / Stretch (or 'auto' mode: tap = squish, drag = pinch!)
            const dL = dist2D(ix, iy, cfg.leftCheek.x, cfg.leftCheek.y);
            const dR = dist2D(ix, iy, cfg.rightCheek.x, cfg.rightCheek.y);
            const inL = dL <= cfg.leftCheek.r * 1.35;
            const inR = dR <= cfg.rightCheek.r * 1.35;

            if (!inL && !inR && !cfg.pinchAnywhere) return;

            isPinching = true;
            activePointerId = e.pointerId;
            pinchPeakPull = 0;
            pinchOriginX = inL ? cfg.leftCheek.x * 0.4 + ix * 0.6 : inR ? cfg.rightCheek.x * 0.4 + ix * 0.6 : ix;
            pinchOriginY = inL ? cfg.leftCheek.y * 0.4 + iy * 0.6 : inR ? cfg.rightCheek.y * 0.4 + iy * 0.6 : iy;
            pulledSide = inL || (!inR && ix < 0.5) ? 'left' : 'right';
            targetDispX = 0;
            targetDispY = 0;

            if (cfg.deformMode === 'auto') {
                triggerSquishImpulse(ix, iy, 0.58, true);
            }

            quad.setUniform('uPinchOrigin', [pinchOriginX, pinchOriginY]);
            el.style.cursor = 'grabbing';
            el.style.touchAction = 'none';
            if (typeof el.setPointerCapture === 'function') {
                try {
                    el.setPointerCapture(e.pointerId);
                } catch {
                    // ignore synthetic pointer events
                }
            }
            emitGesture('pinch', computeDominantState(), 0.25, pulledSide === 'left' ? 'leftCheek' : 'rightCheek');
            wakeFn?.();
        };

        const onPointerMove = (e: PointerEvent) => {
            if (isPaused || isReducedMotion) return;
            const rect = cachedRect || el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;

            const [ix, iy] = screenClientToImgUv(e.clientX, e.clientY);
            const stepDist = Math.hypot(ix - lastImgX, iy - lastImgY);
            pointerSpeed = pointerSpeed * 0.72 + stepDist * 18;
            lastImgX = ix;
            lastImgY = iy;

            // Opt-in head gaze lean (default gazeStrength = 0 keeps portrait rock-steady)
            targetLeanX = clamp((ix - 0.5) * 2, -1, 1) * cfg.gazeStrength;
            targetLeanY = clamp((iy - 0.5) * 2, -1, 1) * cfg.gazeStrength;

            if (isSquishing && !isPinching && (activePointerId === null || e.pointerId === activePointerId)) {
                squishOriginX = ix;
                squishOriginY = iy;
                quad.setUniform('uSquishOrigin', [squishOriginX, squishOriginY]);
                wakeFn?.();
                return;
            }

            if (isPinching && (activePointerId === null || e.pointerId === activePointerId)) {
                const rawDx = ix - pinchOriginX;
                const rawDy = iy - pinchOriginY;
                const rawLen = Math.hypot(rawDx, rawDy);
                // In 'auto' mode, transition smoothly from squish dimple into cheek stretch once dragged > 0.025 UV
                if (isSquishing && Math.hypot(ix - pointerDownImgX, iy - pointerDownImgY) > 0.025) {
                    isSquishing = false;
                    targetSquish = 0;
                }
                const effLen = cfg.pullLimit * Math.tanh(rawLen / Math.max(0.01, cfg.pullLimit * 1.25));
                const scale = rawLen > 1e-5 ? effLen / rawLen : 0;
                targetDispX = rawDx * scale;
                targetDispY = rawDy * scale;
                const pullRatio = clamp01(effLen / Math.max(0.001, cfg.pullLimit));
                if (pullRatio > pinchPeakPull) pinchPeakPull = pullRatio;
                overLips = false;
                overHead = false;
                wakeFn?.();
                return;
            }

            // Custom hover / rub zones
            for (const cz of cfg.customZones) {
                if (dist2D(ix, iy, cz.x, cz.y) <= cz.r) {
                    if (cz.gesture === 'hover' && pointerSpeed < 1.35) {
                        applyNamedState(cz.state, cz.duration, false, false);
                        wakeFn?.();
                        return;
                    }
                    if (cz.gesture === 'rub' && stepDist > 0.004 && stepDist < 0.09) {
                        applyNamedState(cz.state, cz.duration, false, false);
                        if (cz.deform === 'squish') triggerSquishImpulse(ix, iy, 0.32, false);
                        wakeFn?.();
                        return;
                    }
                }
            }

            // Built-in Lips (shy blush) & Head Top (head-pat happy)
            const inLips = dist2D(ix, iy, cfg.lips.x, cfg.lips.y) <= cfg.lips.r;
            const inHead = dist2D(ix, iy, cfg.headTop.x, cfg.headTop.y) <= cfg.headTop.r;
            overLips = inLips;
            overHead = inHead;
            if (!inLips) lipsGestureSent = false;
            if (!inHead) patGestureSent = false;

            if (inHead && stepDist > 0.004 && stepDist < 0.08) {
                headRubEnergy = Math.min(1, headRubEnergy + stepDist * 6.5);
                if (!patGestureSent && headRubEnergy > 0.25) {
                    patGestureSent = true;
                    emitGesture('pat', 'happy', headRubEnergy, 'headTop');
                }
            }

            wakeFn?.();
        };

        const finishInteraction = () => {
            if (!isPinching && !isSquishing) return;
            const wasPinching = isPinching;
            const wasSquishing = isSquishing;
            isPinching = false;
            isSquishing = false;
            targetSquish = 0;

            if (activePointerId !== null && typeof el.releasePointerCapture === 'function') {
                try {
                    el.releasePointerCapture(activePointerId);
                } catch {
                    // ignore
                }
            }
            activePointerId = null;
            targetDispX = 0;
            targetDispY = 0;
            el.style.cursor = 'grab';
            el.style.touchAction = prevTouchAction || 'pan-y';

            if (wasPinching) {
                // Mood memory scales anger persistence when affinity is negative!
                const memMult = cfg.memory ? 1 + Math.max(0, -affinity) * 0.85 : 1;
                if (pinchPeakPull >= cfg.painThreshold) {
                    if (cfg.memory) affinity = clamp(affinity - 0.28, -1, 1);
                    anger = clamp01(anger + 0.42 + pinchPeakPull * 0.45);
                    angerHoldTimer = cfg.angerDuration * memMult;
                } else if (pinchPeakPull >= 0.16) {
                    if (cfg.memory) affinity = clamp(affinity - 0.1, -1, 1);
                    anger = clamp01(anger + 0.18);
                    angerHoldTimer = Math.max(angerHoldTimer, cfg.angerDuration * 0.55 * memMult);
                }
                emitGesture('release', computeDominantState(), pinchPeakPull);
            } else if (wasSquishing) {
                emitGesture('release', computeDominantState(), 0.4);
            }
            emitEmotion(true);
            wakeFn?.();
        };

        const onPointerLeave = () => {
            overLips = false;
            overHead = false;
            lipsDwellSec = 0;
            lipsGestureSent = false;
            patGestureSent = false;
            if (!isPinching && !isSquishing) {
                targetLeanX = 0;
                targetLeanY = 0;
                cachedRect = null;
            }
        };

        // Delegated Form Focus & Hover Watchers (`watchFocus`, `watchHover`)
        const matchSelectorMap = (
            target: EventTarget | null,
            map: Record<string, FaceReactEmotionState>
        ): FaceReactEmotionState | null => {
            if (!(target instanceof Element)) return null;
            for (const [sel, state] of Object.entries(map)) {
                if (!sel || !state) continue;
                try {
                    if (target.matches(sel) || target.closest(sel)) return state;
                } catch {
                    // ignore invalid selector
                }
            }
            return null;
        };

        const isTypingTarget = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement => {
            if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return false;
            if (!cfg.watchTyping) return false;
            if (typeof cfg.watchTyping === 'string') {
                try {
                    return target.matches(cfg.watchTyping) || Boolean(target.closest(cfg.watchTyping));
                } catch {
                    return false;
                }
            }
            // watchTyping: true -> automatically track any input matched by watchFocus
            return matchSelectorMap(target, cfg.watchFocus) !== null;
        };

        const updateTypingGaze = (inputEl: HTMLInputElement | HTMLTextAreaElement, pulseNod: boolean) => {
            const inputType = inputEl instanceof HTMLInputElement ? (inputEl.type || 'text').toLowerCase() : 'textarea';
            if (inputType === 'password') {
                // Bashful look-away while typing password
                typingLeanX = -0.62;
                typingLeanY = -0.18;
            } else {
                const pos = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : inputEl.value.length;
                const progress = clamp01(pos / 26);
                // Smoothly reads left-to-right while glancing slightly down at the field
                typingLeanX = (progress * 2 - 1) * 0.92;
                typingLeanY = 0.34;
                if (pulseNod) typingNod = 0.18;
            }
            wakeFn?.();
        };

        const onDocInput = (e: Event) => {
            if (isPaused || isDestroyed || !cfg.watchTyping) return;
            if (isTypingTarget(e.target)) {
                updateTypingGaze(e.target, true);
            }
        };

        const onDocFocusIn = (e: FocusEvent) => {
            if (isPaused || isDestroyed) return;
            if (Object.keys(cfg.watchFocus).length > 0) {
                const matched = matchSelectorMap(e.target, cfg.watchFocus);
                if (matched) {
                    focusLockedState = matched;
                    resolveEffectiveLock();
                }
            }
            if (isTypingTarget(e.target)) {
                updateTypingGaze(e.target, false);
            }
        };

        const onDocFocusOut = (e: FocusEvent) => {
            if (isDestroyed) return;
            if (focusLockedState) {
                const nextMatched = matchSelectorMap(e.relatedTarget, cfg.watchFocus);
                if (nextMatched) {
                    focusLockedState = nextMatched;
                    resolveEffectiveLock();
                } else {
                    focusLockedState = null;
                    resolveEffectiveLock();
                }
            }
            if (isTypingTarget(e.relatedTarget)) {
                updateTypingGaze(e.relatedTarget, false);
            } else if (typingLeanX !== 0 || typingLeanY !== 0) {
                typingLeanX = 0;
                typingLeanY = 0;
                typingNod = 0;
                wakeFn?.();
            }
        };

        const onDocPointerOver = (e: PointerEvent) => {
            if (isPaused || isDestroyed || Object.keys(cfg.watchHover).length === 0) return;
            const matched = matchSelectorMap(e.target, cfg.watchHover);
            if (matched && matched !== hoverLockedState) {
                hoverLockedState = matched;
                if (!focusLockedState) resolveEffectiveLock();
            }
        };

        const onDocPointerOut = (e: PointerEvent) => {
            if (isDestroyed || !hoverLockedState) return;
            const nextMatched = matchSelectorMap(e.relatedTarget, cfg.watchHover);
            if (nextMatched) {
                hoverLockedState = nextMatched;
                if (!focusLockedState) resolveEffectiveLock();
            } else {
                hoverLockedState = null;
                if (!focusLockedState) resolveEffectiveLock();
            }
        };

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
                cachedRect = el.getBoundingClientRect();
                syncDebugOverlay();
            });
            resizeObserver.observe(el);
        }

        const onTriggerOrSetState = (e: Event) => {
            const detail = (
                e as CustomEvent<{ state?: FaceReactEmotionState; duration?: number; lock?: boolean }>
            ).detail;
            if (!detail?.state) return;
            applyNamedState(
                detail.state,
                toNum(detail.duration, 2.4),
                Boolean(detail.lock),
                detail.state === 'hurt' && !detail.lock
            );
        };

        const onSpeakEvent = (e: Event) => {
            const detail = (
                e as CustomEvent<{
                    speaking?: boolean;
                    level?: number;
                    duration?: number;
                    audio?: HTMLMediaElement | null;
                }>
            ).detail;
            if (!detail) return;
            if ('audio' in detail) {
                attachAudioElement(detail.audio ?? null);
            }
            if (typeof detail.level === 'number' && Number.isFinite(detail.level)) {
                externalTalkLevel = clamp01(detail.level);
                autoSpeakActive = false;
                autoSpeakTimer = 0;
            }
            if (typeof detail.speaking === 'boolean') {
                autoSpeakActive = detail.speaking;
                autoSpeakTimer = detail.speaking ? clamp(toNum(detail.duration, 3.2), 0.3, 60) : 0;
                if (!detail.speaking) externalTalkLevel = 0;
            }
            wakeFn?.();
        };

        el.addEventListener('pointerdown', onPointerDown);
        el.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', finishInteraction, { passive: true });
        window.addEventListener('pointercancel', finishInteraction, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('fluxfx:trigger-emotion', onTriggerOrSetState);
        el.addEventListener('fluxfx:set-state', onTriggerOrSetState);
        el.addEventListener('fluxfx:speak', onSpeakEvent);

        if (typeof document !== 'undefined') {
            document.addEventListener('focusin', onDocFocusIn, true);
            document.addEventListener('focusout', onDocFocusOut, true);
            document.addEventListener('input', onDocInput, true);
            document.addEventListener('pointerover', onDocPointerOver, { passive: true });
            document.addEventListener('pointerout', onDocPointerOut, { passive: true });
        }

        const sampleAudioLevel = (): number => {
            if (!activeAudioEntry || !activeAudioEl || activeAudioEl.paused || activeAudioEl.ended) {
                return 0;
            }
            if (activeAudioEntry.ctx.state === 'suspended') {
                void activeAudioEntry.ctx.resume().catch(() => {});
            }
            activeAudioEntry.analyser.getByteTimeDomainData(activeAudioEntry.bins);
            let sumSq = 0;
            const len = activeAudioEntry.bins.length;
            for (let i = 0; i < len; i++) {
                const v = (activeAudioEntry.bins[i] - 128) / 128;
                sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / Math.max(1, len));
            return clamp01((rms - 0.015) * 4.5);
        };

        const stepPhysics120Hz = (frameDt: number) => {
            const clampedDt = clamp(frameDt, 0.001, 0.05);
            physicsAccum = Math.min(physicsAccum + clampedDt, SUB_DT * MAX_SUBSTEPS);
            let steps = 0;
            const liveAudio = sampleAudioLevel();
            const isAnyLock = Boolean(lockedState || focusLockedState || hoverLockedState);

            while (physicsAccum >= SUB_DT && steps < MAX_SUBSTEPS) {
                physicsAccum -= SUB_DT;
                steps++;
                lifeTime += SUB_DT;
                pointerSpeed *= 0.96;

                // 1. Soft-body cheek pinch spring
                const wPinch = isPinching ? 34 : cfg.elasticity;
                const zPinch = isPinching ? 0.90 : 0.36;
                const aDx = wPinch * wPinch * (targetDispX - dispX) - 2 * zPinch * wPinch * dispVx;
                const aDy = wPinch * wPinch * (targetDispY - dispY) - 2 * zPinch * wPinch * dispVy;
                dispVx += aDx * SUB_DT;
                dispVy += aDy * SUB_DT;
                dispX += dispVx * SUB_DT;
                dispY += dispVy * SUB_DT;

                // 2. Plushie / Nose-Boop Squish spring (stiff press, bouncy jelly rebound!)
                const wSq = isSquishing ? 32 : cfg.elasticity * 0.92;
                const zSq = isSquishing ? 0.86 : 0.32;
                const aSq = wSq * wSq * (targetSquish - squishAmt) - 2 * zSq * wSq * squishVel;
                squishVel += aSq * SUB_DT;
                squishAmt += squishVel * SUB_DT;

                // 3. Smooth 120Hz head lean spring (combines opt-in hover lean + form watchTyping caret gaze)
                typingNod *= 0.90;
                const desiredLeanX = clamp(targetLeanX + typingLeanX, -1.2, 1.2);
                const desiredLeanY = clamp(targetLeanY + typingLeanY + typingNod, -1.2, 1.2);
                const wLean = 8.4;
                const zLean = 0.95;
                const aLx = wLean * wLean * (desiredLeanX - leanX) - 2 * zLean * wLean * leanVx;
                const aLy = wLean * wLean * (desiredLeanY - leanY) - 2 * zLean * wLean * leanVy;
                leanVx += aLx * SUB_DT;
                leanVy += aLy * SUB_DT;
                leanX += leanVx * SUB_DT;
                leanY += leanVy * SUB_DT;

                // 4. Pain dynamics
                const curPull = clamp01(Math.hypot(dispX, dispY) / Math.max(0.001, cfg.pullLimit));
                if (isPinching && curPull > cfg.painThreshold * 0.48) {
                    const targetPain = clamp01((curPull - cfg.painThreshold * 0.35) / (1 - cfg.painThreshold * 0.35));
                    pain += (targetPain - pain) * Math.min(1, SUB_DT * 16);
                    if (curPull > cfg.painThreshold) {
                        anger = clamp01(anger + SUB_DT * 0.42);
                        angerHoldTimer = cfg.angerDuration;
                    }
                    shy = Math.max(0, shy - SUB_DT * 4.0);
                    shyHoldTimer = 0;
                    happy = Math.max(0, happy - SUB_DT * 4.0);
                    happyHoldTimer = 0;
                    customHoldTimer = 0;
                } else if (painHoldTimer > 0) {
                    if (!isAnyLock) painHoldTimer = Math.max(0, painHoldTimer - SUB_DT);
                } else {
                    pain = Math.max(0, pain - SUB_DT * 3.4);
                }

                // 5. Anger hold & cooldown
                if (angerHoldTimer > 0) {
                    if (!isAnyLock) angerHoldTimer = Math.max(0, angerHoldTimer - SUB_DT);
                } else if (anger > 0) {
                    anger = Math.max(0, anger - SUB_DT * 0.65);
                }

                // 6. Shy / Blush dynamics
                if (overLips && !isPinching && pointerSpeed < 1.15 && pain < 0.15) {
                    lipsDwellSec += SUB_DT;
                    if (lipsDwellSec >= 0.16) {
                        shy = Math.min(1, shy + SUB_DT * 2.6);
                        anger = Math.max(0, anger - SUB_DT * 0.6);
                        if (!lipsGestureSent && shy > 0.35) {
                            lipsGestureSent = true;
                            emitGesture('lipsHover', 'shy', shy, 'lips');
                        }
                    }
                } else if (shyHoldTimer > 0) {
                    if (!isAnyLock) shyHoldTimer = Math.max(0, shyHoldTimer - SUB_DT);
                } else {
                    lipsDwellSec = Math.max(0, lipsDwellSec - SUB_DT * 2.0);
                    shy = Math.max(0, shy - SUB_DT * 0.95);
                }

                // 7. Head-pat Happy dynamics (rebuilds affinity & calms anger fast!)
                if (overHead && headRubEnergy > 0.06 && !isPinching) {
                    happy = Math.min(1, happy + SUB_DT * 3.0);
                    anger = Math.max(0, anger - SUB_DT * 1.8);
                    angerHoldTimer = Math.max(0, angerHoldTimer - SUB_DT * 3.0);
                    if (cfg.memory) affinity = clamp(affinity + SUB_DT * 0.35, -1, 1);
                } else if (happyHoldTimer > 0) {
                    if (!isAnyLock) happyHoldTimer = Math.max(0, happyHoldTimer - SUB_DT);
                } else {
                    happy = Math.max(0, happy - SUB_DT * 0.85);
                }
                headRubEnergy = Math.max(0, headRubEnergy - SUB_DT * 1.4);

                // 8. Unlimited Custom State weight envelope
                if (activeCustomState && customHoldTimer > 0) {
                    customWeight = Math.min(1, customWeight + SUB_DT * 6.5);
                    if (!isAnyLock) customHoldTimer = Math.max(0, customHoldTimer - SUB_DT);
                } else if (customWeight > 0) {
                    customWeight = Math.max(0, customWeight - SUB_DT * 3.2);
                    if (customWeight <= 0.005) activeCustomState = '';
                }

                // 9. Audio & Simulated AI Streaming Speech Cadence
                let targetTalk = Math.max(liveAudio, externalTalkLevel);
                if (autoSpeakActive) {
                    if (autoSpeakTimer > 0) {
                        autoSpeakTimer = Math.max(0, autoSpeakTimer - SUB_DT);
                        if (autoSpeakTimer <= 0) autoSpeakActive = false;
                    }
                    // Natural syllable envelope with micro-pauses between words
                    const syll = Math.max(0, Math.sin(lifeTime * 14.5) * 0.65 + Math.sin(lifeTime * 23.1) * 0.35);
                    const wordGate = Math.sin(lifeTime * 3.8) > -0.45 ? 1 : 0.12;
                    targetTalk = Math.max(targetTalk, clamp01(syll * wordGate * 1.15));
                }
                talkLevel += (targetTalk - talkLevel) * Math.min(1, SUB_DT * 24);
                if (talkLevel < 0.004 && targetTalk === 0) talkLevel = 0;

                // 10. Opt-in Idle Life: 0.25Hz natural breathing + Poisson blink
                if (cfg.idleLife) {
                    const bPhase = lifeTime * Math.PI * 2 * 0.25;
                    breathVal = (Math.sin(bPhase) + 0.24 * Math.sin(bPhase * 2 - 0.85)) / 1.24;

                    if (cfg.blinkSrc) {
                        if (blinkPhase < 0) {
                            nextBlinkWait -= SUB_DT;
                            if (nextBlinkWait <= 0) blinkPhase = 0;
                        } else {
                            blinkPhase += SUB_DT;
                            if (blinkPhase < 0.07) {
                                const u = blinkPhase / 0.07;
                                blinkAmount = u * u;
                            } else if (blinkPhase < 0.21) {
                                const u = (blinkPhase - 0.07) / 0.14;
                                blinkAmount = Math.pow(1 - u, 2.4);
                            } else {
                                blinkAmount = 0;
                                blinkPhase = -1;
                                nextBlinkWait = clamp(-Math.log(Math.max(0.02, Math.random())) * 3.6, 2.2, 6.2);
                            }
                        }
                    } else {
                        blinkAmount = 0;
                    }
                } else {
                    breathVal = 0;
                    blinkAmount = 0;
                }
            }
        };

        return {
            isWebGL: true,
            update(timeSec: number, deltaSec: number) {
                if (isPaused || isReducedMotion) return;

                stepPhysics120Hz(deltaSec);

                const shakeAmp = pain > 0.25 ? (pain - 0.25) * 0.0055 : 0;
                const sx = shakeAmp > 0 ? Math.sin(lifeTime * 135) * shakeAmp : 0;
                const sy = shakeAmp > 0 ? Math.cos(lifeTime * 118) * shakeAmp * 0.7 : 0;

                quad.setUniform('uPinchDisp', [dispX, dispY]);
                quad.setUniform('uSquishAmt', squishAmt);
                quad.setUniform('uHeadLean', [leanX, leanY]);
                quad.setUniform('uPain', pain);
                quad.setUniform('uAnger', anger);
                quad.setUniform('uShy', shy);
                quad.setUniform('uHappy', happy);
                quad.setUniform('uBlink', blinkAmount);
                quad.setUniform('uTalk', talkLevel);
                quad.setUniform('uCustomWeight', customWeight);
                quad.setUniform('uBreath', breathVal);
                quad.setUniform('uShake', [sx, sy]);

                quad.render(timeSec, deltaSec);
                emitEmotion(false);
            },
            setOptions(next: FXOptions) {
                const prevSrc = cfg.src;
                const prevAudioSel = cfg.audioSelector;
                mergedOptions = { ...mergedOptions, ...next };
                cfg = parseConfig(mergedOptions);
                if (cfg.src !== prevSrc) probeMediaSize(cfg.src);
                preloadCustomStates(cfg.states);
                if (cfg.audioSelector !== prevAudioSel && typeof document !== 'undefined') {
                    try {
                        attachAudioElement(cfg.audioSelector ? document.querySelector<HTMLMediaElement>(cfg.audioSelector) : null);
                    } catch {
                        attachAudioElement(null);
                    }
                }
                syncDebugOverlay();
                quad.updateOptions({
                    uniforms: buildStaticUniforms(cfg),
                    textures: buildTextures(cfg, activeCustomSrc),
                });
                wakeFn?.();
            },
            pause() {
                isPaused = true;
                quad.pause();
            },
            resume() {
                isPaused = false;
                quad.resume();
                wakeFn?.();
            },
            isIdle() {
                if (isPaused || isReducedMotion) return true;
                if (cfg.idleLife || autoSpeakActive || externalTalkLevel > 0.01) return false;
                if (activeAudioEl && !activeAudioEl.paused && !activeAudioEl.ended) return false;
                if (
                    isPinching ||
                    isSquishing ||
                    pain > 0.005 ||
                    anger > 0.005 ||
                    shy > 0.005 ||
                    happy > 0.005 ||
                    customWeight > 0.005 ||
                    talkLevel > 0.005
                ) {
                    return false;
                }
                if (Math.abs(squishAmt) > 0.0005 || Math.abs(squishVel) > 0.002) return false;
                if (Math.hypot(dispX, dispY) > 0.0004 || Math.hypot(dispVx, dispVy) > 0.002) return false;
                const desiredLeanX = clamp(targetLeanX + typingLeanX, -1.2, 1.2);
                const desiredLeanY = clamp(targetLeanY + typingLeanY + typingNod, -1.2, 1.2);
                if (Math.hypot(desiredLeanX - leanX, desiredLeanY - leanY) > 0.002 || typingNod > 0.003) return false;
                return quad.isIdle;
            },
            onWake(wake) {
                wakeFn = wake;
                quad.onWake(wake);
            },
            destroy() {
                isDestroyed = true;
                if (debugLayer) {
                    debugLayer.remove();
                    debugLayer = null;
                }
                if (probeImg) {
                    probeImg.onload = null;
                    probeImg = null;
                }
                resizeObserver?.disconnect();
                resizeObserver = null;
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', finishInteraction);
                window.removeEventListener('pointercancel', finishInteraction);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('fluxfx:trigger-emotion', onTriggerOrSetState);
                el.removeEventListener('fluxfx:set-state', onTriggerOrSetState);
                el.removeEventListener('fluxfx:speak', onSpeakEvent);
                if (typeof document !== 'undefined') {
                    document.removeEventListener('focusin', onDocFocusIn, true);
                    document.removeEventListener('focusout', onDocFocusOut, true);
                    document.removeEventListener('input', onDocInput, true);
                    document.removeEventListener('pointerover', onDocPointerOver);
                    document.removeEventListener('pointerout', onDocPointerOut);
                }
                el.style.touchAction = prevTouchAction;
                el.style.cursor = prevCursor;
                el.classList.remove('fxp-gl-active');
                el.removeAttribute('data-fx-emotion');
                el.removeAttribute('data-fx-talking');
                quad.destroy();
            },
        };
    },
};
