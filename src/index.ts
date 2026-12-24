import { engine, FluxEngine } from './core/Engine';
import { auroraEffect } from './effects/webgl/aurora';
import { liquidMetalEffect } from './effects/webgl/liquidMetal';
import { fluidEffect } from './effects/webgl/fluid';
import { inkEffect } from './effects/webgl/ink';
import { aetheriaEffect } from './effects/webgl/aetheria';
import { prism3dEffect } from './effects/webgl/prism3d';
import { brushRevealEffect } from './effects/webgl/brushReveal';
import { spotlightEffect } from './effects/webgl/spotlight';
import { patternEffects } from './effects/webgl/patterns';
import { feedbackEffects } from './effects/webgl/feedback';
import { tilt3dEffect } from './effects/dom/tilt3d';
import { pendulumEffect } from './effects/dom/pendulum';
import { magneticEffect } from './effects/dom/magnetic';
import { depthCarouselEffect } from './effects/dom/depthCarousel';
import { motionScrubEffect } from './effects/dom/motionScrub';
import { gazeAvatarEffect } from './effects/dom/gazeAvatar';
import { scrollPathEffect } from './effects/dom/scrollPath';
import { cardStackEffect } from './effects/dom/cardStack';
import { cardRevealEffect } from './effects/dom/cardReveal';
import { typewriterEffect, countUpEffect } from './effects/dom/text';
import { cursorTrailEffect } from './effects/dom/pointer';
import { flipCardEffect } from './effects/dom/ui';
import { fractureSurfaceRevealEffect } from './effects/webgl/fractureSurfaceReveal';
import { compileScene, mountScene } from './core/scene';

engine
    .register(auroraEffect)
    .register(liquidMetalEffect)
    .register(fluidEffect)
    .register(inkEffect)
    .register(aetheriaEffect)
    .register(prism3dEffect)
    .register(brushRevealEffect)
    .register(spotlightEffect)
    .register(tilt3dEffect)
    .register(pendulumEffect)
    .register(magneticEffect)
    .register(depthCarouselEffect)
    .register(motionScrubEffect)
    .register(gazeAvatarEffect)
    .register(scrollPathEffect)
    .register(cardStackEffect)
    .register(cardRevealEffect)
    .register(typewriterEffect)
    .register(countUpEffect)
    .register(cursorTrailEffect)
    .register(flipCardEffect);

patternEffects.forEach((fx) => engine.register(fx));
feedbackEffects.forEach((fx) => engine.register(fx));
engine.register(fractureSurfaceRevealEffect);

export const FluxFX: FluxEngine = engine;
export { FluxEngine };
export { compileScene, mountScene };
export type { FluxScene, SceneEffect, SceneEffectName, SceneOperation } from './core/scene';
export type { FluxStats } from './core/Engine';
export { WebGLQuad } from './core/webGLQuad';
export { createWebGLEffect } from './effects/webgl/factory';
export type { WebGLEffectConfig } from './effects/webgl/factory';
export type {
    BrushRevealOptions,
    CardRevealOptions,
    CardStackOptions,
    DeviceOptions,
    DevicePreset,
    DeviceTarget,
    DeviceTargetList,
    FXPlugin,
    FXInstance,
    FXOptions,
    ImageFitMode,
    ImagePosition,
    LayerMode,
    PendulumAnchor,
    PendulumBadgeConfig,
    PendulumOptions,
    PendulumSlide,
    MotionScrubAxis,
    MotionScrubMode,
    MotionScrubProgressDetail,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
    GazeAvatarTouchFallback,
    PrismShape,
    QualityLevel,
    ThemeMode,
} from './core/types';

if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).FluxFX = engine;
}
