import type { BrushRevealOptions, FXInstance, FXOptions, FXPlugin } from '../../core/types';

type RevealMode = 'dissolve' | 'blob' | 'split';

const VERTEX_SHADER = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const TRAIL_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevTrail;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform vec2 uPrevPointer;
uniform float uPointerActive;
uniform float uRadius;
uniform float uDecay;
uniform float uDelta;
uniform float uMode;

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  float c = texture(uPrevTrail, vUv).r;
  float l = texture(uPrevTrail, vUv - vec2(texel.x, 0.0)).r;
  float r = texture(uPrevTrail, vUv + vec2(texel.x, 0.0)).r;
  float d = texture(uPrevTrail, vUv - vec2(0.0, texel.y)).r;
  float u = texture(uPrevTrail, vUv + vec2(0.0, texel.y)).r;

  float blurStrength = uMode > 0.5 ? 0.24 : 0.14;
  float diffused = mix(c, (c * 2.0 + l + r + d + u) / 6.0, blurStrength * clamp(uDelta * 60.0, 0.2, 2.0));

  float trail = diffused * exp(-uDelta * uDecay);
  if (trail < 0.004) trail = 0.0;

  if (uPointerActive > 0.5) {
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    vec2 a = vec2(uPrevPointer.x * aspect, uPrevPointer.y);
    vec2 b = vec2(uPointer.x * aspect, uPointer.y);
    float dist = sdSegment(p, a, b);
    float rad = max(uRadius, 0.01);
    float stamp = 1.0 - smoothstep(rad * 0.22, rad, dist);
    trail = max(trail, stamp);
  }

  fragColor = vec4(trail, 0.0, 0.0, 1.0);
}
`;

const DISPLAY_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTopTex;
uniform sampler2D uBottomTex;
uniform sampler2D uTrailTex;
uniform vec2 uResolution;
uniform vec2 uTopSize;
uniform vec2 uBottomSize;
uniform vec2 uParallaxOffset;
uniform float uParallax;
uniform float uFitMode;
uniform float uMode;
uniform float uGrain;
uniform float uSoftness;
uniform float uSplitPos;
uniform float uAxis;
uniform float uInvert;
uniform float uDivider;
uniform vec3 uDividerColor;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.05;
    a *= 0.5;
  }
  return v;
}

vec2 fitUv(vec2 uv, vec2 container, vec2 media, float fitMode) {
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
  return (uv - 0.5) * scale + 0.5;
}

vec4 sampleSafe(sampler2D tex, vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(tex, uv);
}

void main() {
  vec2 uvTop = fitUv(vUv - uParallaxOffset * (uParallax * 0.4), uResolution, uTopSize, uFitMode);
  vec2 uvBot = fitUv(vUv + uParallaxOffset * uParallax, uResolution, uBottomSize, uFitMode);

  vec4 topCol = sampleSafe(uTopTex, uvTop);
  vec4 botCol = sampleSafe(uBottomTex, uvBot);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2(vUv.x * aspect, vUv.y);

  float mask = 0.0;
  float dividerAlpha = 0.0;

  if (uMode < 0.5) {
    float trail = texture(uTrailTex, vUv).r;
    if (trail > 0.001) {
      float coarse = fbm(p * 11.0 + vec2(uTime * 0.06, -uTime * 0.04));
      float fine = noise(p * 42.0);
      float speckle = hash21(floor(vUv * uResolution * 0.65));
      float organic = mix(coarse, fine * 0.62 + speckle * 0.38, clamp(uGrain, 0.0, 1.0));

      float edgeSpread = mix(0.26, 0.72, clamp(uGrain, 0.0, 1.0));
      float soft = max(0.02, uSoftness * 0.34);
      float threshold = (1.0 - organic) * edgeSpread;
      mask = smoothstep(threshold - soft, threshold + soft, trail);
      mask *= smoothstep(0.001, 0.06, trail);
    }
  } else if (uMode < 1.5) {
    float trail = texture(uTrailTex, vUv).r;
    if (trail > 0.001) {
      float wobble = (fbm(p * 4.2 + vec2(uTime * 0.28, -uTime * 0.2)) - 0.5) * 0.22;
      float field = trail + wobble * smoothstep(0.0, 0.25, trail);
      float soft = max(0.012, uSoftness * 0.14);
      mask = smoothstep(0.32 - soft, 0.32 + soft, field);
    }
  } else {
    float coord = uAxis < 0.5 ? vUv.x : (1.0 - vUv.y);
    float soft = max(0.001, uSoftness * 0.04);
    mask = smoothstep(uSplitPos - soft, uSplitPos + soft, coord);
    if (uInvert > 0.5) mask = 1.0 - mask;

    if (uDivider > 0.5) {
      float pxSize = uAxis < 0.5 ? (1.5 / max(uResolution.x, 1.0)) : (1.5 / max(uResolution.y, 1.0));
      dividerAlpha = (1.0 - smoothstep(pxSize * 0.5, pxSize * 1.5, abs(coord - uSplitPos))) * 0.7;
    }
  }

  vec3 topPm = topCol.rgb * topCol.a;
  vec3 botPm = botCol.rgb * botCol.a;
  vec3 outPm = mix(topPm, botPm, mask);
  float outA = mix(topCol.a, botCol.a, mask);
  vec3 outRgb = outA > 0.0001 ? outPm / outA : vec3(0.0);

  if (dividerAlpha > 0.001) {
    outRgb = mix(outRgb, uDividerColor, dividerAlpha);
    outA = max(outA, dividerAlpha);
  }

  fragColor = vec4(outRgb, outA);
}
`;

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
        if (s === 'true' || s === '1' || s === '') return true;
        if (s === 'false' || s === '0') return false;
    }
    return fallback;
}

function toMode(v: unknown): RevealMode {
    if (v === 'blob' || v === 'split' || v === 'dissolve') return v;
    return 'dissolve';
}

function parseHexRgb(hexStr: unknown): [number, number, number] {
    if (typeof hexStr !== 'string') return [1, 1, 1];
    const clean = hexStr.trim().replace(/^#/, '');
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
    return [1, 1, 1];
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('[FluxFX:brush-reveal] Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
    }
    const prog = gl.createProgram();
    if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error('[FluxFX:brush-reveal] Program link error:', gl.getProgramInfoLog(prog));
        gl.deleteProgram(prog);
        return null;
    }
    return prog;
}

interface TrailFBO {
    fbo: WebGLFramebuffer;
    tex: WebGLTexture;
}

function createTrailFBO(gl: WebGL2RenderingContext, width: number, height: number): TrailFBO | null {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) {
        if (tex) gl.deleteTexture(tex);
        if (fbo) gl.deleteFramebuffer(fbo);
        return null;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { fbo, tex };
}

function createImageTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
}

export const brushRevealMultiEffect: FXPlugin = {
    name: 'brush-reveal',
    mount(el: HTMLElement, rawOptions: FXOptions): FXInstance {
        let mode: RevealMode = toMode(rawOptions.mode);
        let radius = Math.max(0.03, Math.min(0.65, toNum(rawOptions.radius, mode === 'blob' ? 0.24 : 0.16)));
        let heal = Math.max(0.05, Math.min(8, toNum(rawOptions.heal, mode === 'blob' ? 1.8 : 1.15)));
        let grain = Math.max(0, Math.min(1, toNum(rawOptions.grain, 0.72)));
        let softness = Math.max(0.02, Math.min(1, toNum(rawOptions.softness, mode === 'blob' ? 0.18 : 0.35)));
        let damping = Math.max(1, Math.min(30, toNum(rawOptions.damping, 10)));
        let parallax = Math.max(0, Math.min(0.12, toNum(rawOptions.parallax, 0.014)));
        let fit: 'cover' | 'contain' = rawOptions.fit === 'contain' ? 'contain' : 'cover';
        let axis: 'x' | 'y' = rawOptions.axis === 'y' ? 'y' : 'x';
        let invert = toBool(rawOptions.invert, false);
        let divider = toBool(rawOptions.divider, true);
        let dividerColor = parseHexRgb(rawOptions.dividerColor ?? '#ffffff');
        let restProgress = Math.max(0, Math.min(1, toNum(rawOptions.restProgress, 0.5)));
        let autoPeek = toBool(rawOptions.autoPeek, mode !== 'split');
        let scope: 'self' | 'window' = rawOptions.scope === 'window' ? 'window' : 'self';
        const respectReducedMotion = toBool(rawOptions.respectReducedMotion, true);

        const reducedMotion =
            respectReducedMotion &&
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Discover child fallback images if topSrc/bottomSrc not explicitly passed
        const topImgEl =
            el.querySelector<HTMLImageElement>('[data-fx-top]') ||
            el.querySelectorAll<HTMLImageElement>('img')[0] ||
            null;
        const bottomImgEl =
            el.querySelector<HTMLImageElement>('[data-fx-bottom]') ||
            el.querySelectorAll<HTMLImageElement>('img')[1] ||
            null;

        const savedChildOpacity = new Map<HTMLElement, string>();
        const hideChildImg = (img: HTMLImageElement | null) => {
            if (!img) return;
            if (!savedChildOpacity.has(img)) {
                savedChildOpacity.set(img, img.style.opacity);
            }
            img.style.opacity = '0';
        };

        let topSrc =
            (typeof rawOptions.topSrc === 'string' && rawOptions.topSrc) ||
            topImgEl?.currentSrc ||
            topImgEl?.src ||
            '';
        let bottomSrc =
            (typeof rawOptions.bottomSrc === 'string' && rawOptions.bottomSrc) ||
            bottomImgEl?.currentSrc ||
            bottomImgEl?.src ||
            '';

        const prevPosition = el.style.position;
        const computedPos = typeof window !== 'undefined' ? window.getComputedStyle(el).position : '';
        if (computedPos === 'static') {
            el.style.position = 'relative';
        }

        const canvas = document.createElement('canvas');
        canvas.setAttribute('data-fx-canvas', 'brush-reveal');
        canvas.style.position = 'absolute';
        canvas.style.inset = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.style.pointerEvents = 'none';
        el.appendChild(canvas);

        const gl = canvas.getContext('webgl2', {
            alpha: true,
            premultipliedAlpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: false,
        });

        if (!gl) {
            console.warn('[FluxFX:brush-reveal] WebGL2 unavailable on this device.');
            return {
                isWebGL: false,
                destroy() {
                    canvas.remove();
                    if (computedPos === 'static') el.style.position = prevPosition;
                },
            };
        }

        const trailProg = linkProgram(gl, VERTEX_SHADER, TRAIL_FRAGMENT);
        const displayProg = linkProgram(gl, VERTEX_SHADER, DISPLAY_FRAGMENT);
        const vao = gl.createVertexArray();
        const topTex = createImageTexture(gl);
        const bottomTex = createImageTexture(gl);

        if (!trailProg || !displayProg || !vao || !topTex || !bottomTex) {
            if (trailProg) gl.deleteProgram(trailProg);
            if (displayProg) gl.deleteProgram(displayProg);
            if (vao) gl.deleteVertexArray(vao);
            if (topTex) gl.deleteTexture(topTex);
            if (bottomTex) gl.deleteTexture(bottomTex);
            canvas.remove();
            if (computedPos === 'static') el.style.position = prevPosition;
            return { isWebGL: true, destroy() {} };
        }

        // Cache uniform locations
        const uTrail = {
            prevTrail: gl.getUniformLocation(trailProg, 'uPrevTrail'),
            resolution: gl.getUniformLocation(trailProg, 'uResolution'),
            pointer: gl.getUniformLocation(trailProg, 'uPointer'),
            prevPointer: gl.getUniformLocation(trailProg, 'uPrevPointer'),
            pointerActive: gl.getUniformLocation(trailProg, 'uPointerActive'),
            radius: gl.getUniformLocation(trailProg, 'uRadius'),
            decay: gl.getUniformLocation(trailProg, 'uDecay'),
            delta: gl.getUniformLocation(trailProg, 'uDelta'),
            mode: gl.getUniformLocation(trailProg, 'uMode'),
        };

        const uDisp = {
            topTex: gl.getUniformLocation(displayProg, 'uTopTex'),
            bottomTex: gl.getUniformLocation(displayProg, 'uBottomTex'),
            trailTex: gl.getUniformLocation(displayProg, 'uTrailTex'),
            resolution: gl.getUniformLocation(displayProg, 'uResolution'),
            topSize: gl.getUniformLocation(displayProg, 'uTopSize'),
            bottomSize: gl.getUniformLocation(displayProg, 'uBottomSize'),
            parallaxOffset: gl.getUniformLocation(displayProg, 'uParallaxOffset'),
            parallax: gl.getUniformLocation(displayProg, 'uParallax'),
            fitMode: gl.getUniformLocation(displayProg, 'uFitMode'),
            mode: gl.getUniformLocation(displayProg, 'uMode'),
            grain: gl.getUniformLocation(displayProg, 'uGrain'),
            softness: gl.getUniformLocation(displayProg, 'uSoftness'),
            splitPos: gl.getUniformLocation(displayProg, 'uSplitPos'),
            axis: gl.getUniformLocation(displayProg, 'uAxis'),
            invert: gl.getUniformLocation(displayProg, 'uInvert'),
            divider: gl.getUniformLocation(displayProg, 'uDivider'),
            dividerColor: gl.getUniformLocation(displayProg, 'uDividerColor'),
            time: gl.getUniformLocation(displayProg, 'uTime'),
        };

        let fboA: TrailFBO | null = null;
        let fboB: TrailFBO | null = null;
        let trailWidth = 256;
        let trailHeight = 256;
        let canvasW = 1;
        let canvasH = 1;
        let topW = 1;
        let topH = 1;
        let botW = 1;
        let botH = 1;
        let topLoaded = false;
        let botLoaded = false;

        let wakeFn: (() => void) | null = null;
        let destroyed = false;
        let paused = false;
        let needsRedraw = true;

        // Interaction & animation state
        let pointerX = 0.5;
        let pointerY = 0.5;
        let prevPointerX = 0.5;
        let prevPointerY = 0.5;
        let hasPrevPointer = false;
        let pointerDown = false;
        let lastMoveMs = 0;
        let userInteracted = false;

        let trailEnergy = 0;
        let splitPos = restProgress;
        let targetSplitPos = restProgress;
        let px = 0;
        let py = 0;
        let targetPx = 0;
        let targetPy = 0;

        // Auto-peek sweep state
        let peekElapsed = -0.6;
        let peekDone = reducedMotion || !autoPeek || mode === 'split';
        const PEEK_DURATION = 1.9;

        const triggerWake = () => {
            needsRedraw = true;
            wakeFn?.();
        };

        const destroyFBOs = () => {
            if (fboA) {
                gl.deleteFramebuffer(fboA.fbo);
                gl.deleteTexture(fboA.tex);
                fboA = null;
            }
            if (fboB) {
                gl.deleteFramebuffer(fboB.fbo);
                gl.deleteTexture(fboB.tex);
                fboB = null;
            }
        };

        const clearFBOs = () => {
            for (const f of [fboA, fboB]) {
                if (!f) continue;
                gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
                gl.viewport(0, 0, trailWidth, trailHeight);
                gl.clearColor(0, 0, 0, 1);
                gl.clear(gl.COLOR_BUFFER_BIT);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        };

        const syncSize = () => {
            if (destroyed) return;
            const rect = el.getBoundingClientRect();
            const dprCap = rawOptions.quality === 'low' ? 1 : rawOptions.quality === 'high' ? 2 : 1.5;
            const dpr = Math.min(window.devicePixelRatio || 1, toNum(rawOptions.maxDpr, dprCap));
            const nextW = Math.max(1, Math.round(rect.width * dpr));
            const nextH = Math.max(1, Math.round(rect.height * dpr));
            if (nextW === canvasW && nextH === canvasH && fboA && fboB) return;

            canvasW = nextW;
            canvasH = nextH;
            canvas.width = canvasW;
            canvas.height = canvasH;

            const scale = Math.min(1, 512 / Math.max(canvasW, canvasH));
            trailWidth = Math.max(64, Math.round(canvasW * scale));
            trailHeight = Math.max(64, Math.round(canvasH * scale));
            destroyFBOs();
            fboA = createTrailFBO(gl, trailWidth, trailHeight);
            fboB = createTrailFBO(gl, trailWidth, trailHeight);
            trailEnergy = 0;
            triggerWake();
        };

        const uploadImage = (src: string, targetTex: WebGLTexture, isTop: boolean) => {
            if (!src) return;
            const img = new Image();
            if (!src.startsWith('data:') && !src.startsWith('blob:')) {
                img.crossOrigin = 'anonymous';
            }
            img.decoding = 'async';
            img.onload = () => {
                if (destroyed) return;
                gl.bindTexture(gl.TEXTURE_2D, targetTex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                gl.bindTexture(gl.TEXTURE_2D, null);
                if (isTop) {
                    topW = img.naturalWidth || 1;
                    topH = img.naturalHeight || 1;
                    topLoaded = true;
                    hideChildImg(topImgEl);
                } else {
                    botW = img.naturalWidth || 1;
                    botH = img.naturalHeight || 1;
                    botLoaded = true;
                    hideChildImg(bottomImgEl);
                }
                if (topLoaded && botLoaded) {
                    (rawOptions as BrushRevealOptions).onReady?.();
                }
                triggerWake();
            };
            img.onerror = () => {
                console.warn(`[FluxFX:brush-reveal] Failed to load ${isTop ? 'topSrc' : 'bottomSrc'}: ${src}`);
            };
            img.src = src;
        };

        const onPointerMove = (e: PointerEvent) => {
            if (destroyed || paused) return;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;

            const nx = (e.clientX - rect.left) / rect.width;
            const ny = 1.0 - (e.clientY - rect.top) / rect.height;

            if (scope === 'self' && (nx < 0 || nx > 1 || ny < 0 || ny > 1)) {
                return;
            }

            const cx = Math.max(0, Math.min(1, nx));
            const cy = Math.max(0, Math.min(1, ny));

            if (!hasPrevPointer) {
                prevPointerX = cx;
                prevPointerY = cy;
                hasPrevPointer = true;
            } else {
                prevPointerX = pointerX;
                prevPointerY = pointerY;
            }

            pointerX = cx;
            pointerY = cy;
            lastMoveMs = performance.now();
            userInteracted = true;
            peekDone = true;

            targetPx = (cx - 0.5) * 2.0;
            targetPy = (cy - 0.5) * 2.0;

            if (mode === 'split') {
                targetSplitPos = axis === 'x' ? cx : 1.0 - cy;
            } else {
                trailEnergy = 1.0;
            }

            triggerWake();
        };

        const onPointerDown = (e: PointerEvent) => {
            pointerDown = true;
            hasPrevPointer = false;
            onPointerMove(e);
        };

        const onPointerUp = () => {
            pointerDown = false;
        };

        const onPointerLeave = () => {
            hasPrevPointer = false;
            pointerDown = false;
            targetPx = 0;
            targetPy = 0;
            if (mode === 'split' && toBool(rawOptions.returnOnLeave, false)) {
                targetSplitPos = restProgress;
            }
            triggerWake();
        };

        const pointerTarget: EventTarget = scope === 'window' ? window : el;
        pointerTarget.addEventListener('pointermove', onPointerMove as EventListener, { passive: true });
        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        window.addEventListener('pointerup', onPointerUp, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });

        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(() => syncSize());
            ro.observe(el);
        } else {
            window.addEventListener('resize', syncSize, { passive: true });
        }

        syncSize();
        uploadImage(topSrc, topTex, true);
        uploadImage(bottomSrc, bottomTex, false);

        const isPeekingNow = () => !peekDone && !userInteracted && autoPeek && mode !== 'split' && !reducedMotion;

        const isStampingNow = (nowMs: number) =>
            mode !== 'split' && (pointerDown || (lastMoveMs > 0 && nowMs - lastMoveMs < 110));

        const renderFrame = (timeSec: number, dt: number) => {
            if (destroyed || paused || !fboA || !fboB) return;
            const safeDt = Math.max(0.001, Math.min(0.05, dt));
            const nowMs = performance.now();

            // 1. Auto-peek sweep on initial load
            let activeStamp = false;
            if (isPeekingNow() && topLoaded && botLoaded) {
                peekElapsed += safeDt;
                if (peekElapsed >= 0 && peekElapsed <= PEEK_DURATION) {
                    const t = peekElapsed / PEEK_DURATION;
                    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                    const sx = 0.34 + ease * 0.32;
                    const sy = 0.58 - Math.sin(ease * Math.PI) * 0.14;
                    if (!hasPrevPointer) {
                        prevPointerX = sx;
                        prevPointerY = sy;
                        hasPrevPointer = true;
                    } else {
                        prevPointerX = pointerX;
                        prevPointerY = pointerY;
                    }
                    pointerX = sx;
                    pointerY = sy;
                    activeStamp = true;
                    trailEnergy = 1.0;
                } else if (peekElapsed > PEEK_DURATION) {
                    peekDone = true;
                    hasPrevPointer = false;
                }
            } else if (isStampingNow(nowMs)) {
                activeStamp = true;
                trailEnergy = 1.0;
            }

            // 2. Smooth damping for parallax & split
            const dampAlpha = 1.0 - Math.exp(-damping * safeDt);
            px += (targetPx - px) * dampAlpha;
            py += (targetPy - py) * dampAlpha;
            if (Math.abs(targetPx - px) < 0.0005) px = targetPx;
            if (Math.abs(targetPy - py) < 0.0005) py = targetPy;

            if (mode === 'split') {
                splitPos += (targetSplitPos - splitPos) * dampAlpha;
                if (Math.abs(targetSplitPos - splitPos) < 0.0005) splitPos = targetSplitPos;
            }

            // 3. Ping-pong trail pass (dissolve & blob modes)
            const modeNum = mode === 'blob' ? 1.0 : mode === 'split' ? 2.0 : 0.0;

            if (mode !== 'split' && (activeStamp || trailEnergy > 0)) {
                gl.bindVertexArray(vao);
                gl.useProgram(trailProg);
                gl.bindFramebuffer(gl.FRAMEBUFFER, fboB.fbo);
                gl.viewport(0, 0, trailWidth, trailHeight);

                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, fboA.tex);
                gl.uniform1i(uTrail.prevTrail, 0);
                gl.uniform2f(uTrail.resolution, trailWidth, trailHeight);
                gl.uniform2f(uTrail.pointer, pointerX, pointerY);
                gl.uniform2f(uTrail.prevPointer, prevPointerX, prevPointerY);
                gl.uniform1f(uTrail.pointerActive, activeStamp ? 1.0 : 0.0);
                gl.uniform1f(uTrail.radius, radius);
                gl.uniform1f(uTrail.decay, heal);
                gl.uniform1f(uTrail.delta, safeDt);
                gl.uniform1f(uTrail.mode, modeNum);

                gl.drawArrays(gl.TRIANGLES, 0, 3);

                // Advance segment start so resting pointer doesn't re-streak
                prevPointerX = pointerX;
                prevPointerY = pointerY;

                // Swap ping-pong FBOs
                const tmp = fboA;
                fboA = fboB;
                fboB = tmp;

                if (!activeStamp) {
                    trailEnergy *= Math.exp(-safeDt * heal);
                    if (trailEnergy < 0.004) {
                        trailEnergy = 0;
                        clearFBOs();
                    }
                }
            }

            // 4. Final composite pass to canvas
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, canvasW, canvasH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);

            gl.bindVertexArray(vao);
            gl.useProgram(displayProg);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, topTex);
            gl.uniform1i(uDisp.topTex, 0);

            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, bottomTex);
            gl.uniform1i(uDisp.bottomTex, 1);

            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, fboA.tex);
            gl.uniform1i(uDisp.trailTex, 2);

            gl.uniform2f(uDisp.resolution, canvasW, canvasH);
            gl.uniform2f(uDisp.topSize, topW, topH);
            gl.uniform2f(uDisp.bottomSize, botW, botH);
            gl.uniform2f(uDisp.parallaxOffset, px, py);
            gl.uniform1f(uDisp.parallax, reducedMotion ? 0 : parallax);
            gl.uniform1f(uDisp.fitMode, fit === 'contain' ? 1.0 : 0.0);
            gl.uniform1f(uDisp.mode, modeNum);
            gl.uniform1f(uDisp.grain, grain);
            gl.uniform1f(uDisp.softness, softness);
            gl.uniform1f(uDisp.splitPos, splitPos);
            gl.uniform1f(uDisp.axis, axis === 'y' ? 1.0 : 0.0);
            gl.uniform1f(uDisp.invert, invert ? 1.0 : 0.0);
            gl.uniform1f(uDisp.divider, divider ? 1.0 : 0.0);
            gl.uniform3f(uDisp.dividerColor, dividerColor[0], dividerColor[1], dividerColor[2]);
            gl.uniform1f(uDisp.time, timeSec);

            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindVertexArray(null);

            needsRedraw = false;
        };

        return {
            isWebGL: true,
            update(timeSec, deltaSec) {
                renderFrame(timeSec, deltaSec);
            },
            setOptions(next: FXOptions) {
                const nextMode = toMode(next.mode ?? mode);
                if (nextMode !== mode) {
                    mode = nextMode;
                    clearFBOs();
                    trailEnergy = 0;
                    if (mode === 'split') {
                        targetSplitPos = restProgress;
                    }
                }
                if (next.radius !== undefined) radius = Math.max(0.03, Math.min(0.65, toNum(next.radius, radius)));
                if (next.heal !== undefined) heal = Math.max(0.05, Math.min(8, toNum(next.heal, heal)));
                if (next.grain !== undefined) grain = Math.max(0, Math.min(1, toNum(next.grain, grain)));
                if (next.softness !== undefined) softness = Math.max(0.02, Math.min(1, toNum(next.softness, softness)));
                if (next.damping !== undefined) damping = Math.max(1, Math.min(30, toNum(next.damping, damping)));
                if (next.parallax !== undefined) parallax = Math.max(0, Math.min(0.12, toNum(next.parallax, parallax)));
                if (next.fit !== undefined) fit = next.fit === 'contain' ? 'contain' : 'cover';
                if (next.axis !== undefined) axis = next.axis === 'y' ? 'y' : 'x';
                if (next.invert !== undefined) invert = toBool(next.invert, invert);
                if (next.divider !== undefined) divider = toBool(next.divider, divider);
                if (next.dividerColor !== undefined) dividerColor = parseHexRgb(next.dividerColor);
                if (next.restProgress !== undefined) {
                    restProgress = Math.max(0, Math.min(1, toNum(next.restProgress, restProgress)));
                    if (!userInteracted) targetSplitPos = restProgress;
                }
                if (next.autoPeek !== undefined) autoPeek = toBool(next.autoPeek, autoPeek);
                if (typeof next.topSrc === 'string' && next.topSrc && next.topSrc !== topSrc) {
                    topSrc = next.topSrc;
                    uploadImage(topSrc, topTex, true);
                }
                if (typeof next.bottomSrc === 'string' && next.bottomSrc && next.bottomSrc !== bottomSrc) {
                    bottomSrc = next.bottomSrc;
                    uploadImage(bottomSrc, bottomTex, false);
                }
                triggerWake();
            },
            resize() {
                syncSize();
            },
            pause() {
                paused = true;
            },
            resume() {
                paused = false;
                triggerWake();
            },
            isIdle() {
                if (paused) return true;
                const nowMs = performance.now();
                const parallaxSettled = Math.abs(targetPx - px) < 0.0005 && Math.abs(targetPy - py) < 0.0005;
                const splitSettled = mode !== 'split' || Math.abs(targetSplitPos - splitPos) < 0.0005;
                return (
                    !needsRedraw &&
                    !isPeekingNow() &&
                    !isStampingNow(nowMs) &&
                    trailEnergy === 0 &&
                    parallaxSettled &&
                    splitSettled
                );
            },
            onWake(wake) {
                wakeFn = wake;
            },
            destroy() {
                destroyed = true;
                pointerTarget.removeEventListener('pointermove', onPointerMove as EventListener);
                el.removeEventListener('pointerdown', onPointerDown);
                window.removeEventListener('pointerup', onPointerUp);
                el.removeEventListener('pointerleave', onPointerLeave);
                ro?.disconnect();
                window.removeEventListener('resize', syncSize);
                destroyFBOs();
                gl.deleteTexture(topTex);
                gl.deleteTexture(bottomTex);
                gl.deleteProgram(trailProg);
                gl.deleteProgram(displayProg);
                gl.deleteVertexArray(vao);
                canvas.remove();
                savedChildOpacity.forEach((orig, img) => {
                    img.style.opacity = orig;
                });
                savedChildOpacity.clear();
                if (computedPos === 'static') {
                    el.style.position = prevPosition;
                }
            },
        };
    },
};
