import { resolveBgUniforms, type BgUniformResolution } from './factory';
import type { FXOptions } from '../../core/types';

/** Read a finite number from options (all effect tuning is option-driven). */
export function optNum(options: FXOptions, key: string, fallback: number): number {
    const raw = options[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '') {
        const n = Number(raw);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

/** Read a boolean from options accepting booleans and "true"/"false" strings. */
export function optBool(options: FXOptions, key: string, fallback: boolean): boolean {
    const raw = options[key];
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
        const v = raw.trim().toLowerCase();
        if (v === 'true' || v === '1') return true;
        if (v === 'false' || v === '0') return false;
    }
    return fallback;
}

/** Read a string from options. */
export function optStr(options: FXOptions, key: string, fallback: string): string {
    const raw = options[key];
    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : fallback;
}

/** Background uniforms (never hardcode a bg color in shaders — always use uBgColor). */
export function bgUniforms(
    options: FXOptions,
    fallbackHex: string
): Pick<BgUniformResolution, 'uBgColor' | 'uHasBgColor' | 'uTransparentBg'> {
    const bg = resolveBgUniforms(options, fallbackHex);
    return {
        uBgColor: bg.uBgColor,
        uHasBgColor: bg.uHasBgColor,
        uTransparentBg: bg.uTransparentBg,
    };
}

/** Shared GLSL header for value-noise/fbm used by several procedural effects. */
export const GLSL_NOISE = `
float fxHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float fxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), u.x),
    mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fxFbm(vec2 p, int octaves) {
  float value = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    value += amp * fxNoise(p);
    norm += amp;
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return value / max(norm, 0.0001);
}
`;

/** Resolve octave count from quality uniform semantics (0..1). */
export const GLSL_OCTAVES = `
int fxOctaves(float quality) {
  return quality < 0.25 ? 3 : (quality < 0.75 ? 4 : 5);
}
`;
