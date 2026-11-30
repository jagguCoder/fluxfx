import { engine, FluxEngine } from './core/Engine';
import { auroraEffect } from './effects/webgl/aurora';
import { liquidMetalEffect } from './effects/webgl/liquidMetal';
import { fluidEffect } from './effects/webgl/fluid';
import { inkEffect } from './effects/webgl/ink';
import { aetheriaEffect } from './effects/webgl/aetheria';
import { tilt3dEffect } from './effects/dom/tilt3d';
import { magneticEffect } from './effects/dom/magnetic';

engine
    .register(auroraEffect)
    .register(liquidMetalEffect)
    .register(fluidEffect)
    .register(inkEffect)
    .register(aetheriaEffect)
    .register(tilt3dEffect)
    .register(magneticEffect);

export const FluxFX: FluxEngine = engine;
export { FluxEngine };
export type { FluxStats } from './core/Engine';
export { WebGLQuad } from './core/webGLQuad';
export { createWebGLEffect } from './effects/webgl/factory';
export type { WebGLEffectConfig } from './effects/webgl/factory';
export type {
    FXPlugin,
    FXInstance,
    FXOptions,
    LayerMode,
    QualityLevel,
    ThemeMode,
} from './core/types';

if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).FluxFX = engine;
}
