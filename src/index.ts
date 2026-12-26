import { engine, FluxEngine } from './core/Engine';
import { auroraEffect } from './effects/webgl/aurora';
import { liquidMetalEffect } from './effects/webgl/liquidMetal';
import { fluidEffect } from './effects/webgl/fluid';
import { inkEffect } from './effects/webgl/ink';
import { aetheriaEffect } from './effects/webgl/aetheria';
import { prism3dEffect } from './effects/webgl/prism3d';
import { brushRevealEffect } from './effects/webgl/brushReveal';
import { patternEffects } from './effects/webgl/patterns';
import { tilt3dEffect } from './effects/dom/tilt3d';
import { pendulumEffect } from './effects/dom/pendulum';
import { magneticEffect } from './effects/dom/magnetic';
import { depthCarouselEffect } from './effects/dom/depthCarousel';
import { motionScrubEffect } from './effects/dom/motionScrub';
import { cardStackEffect } from './effects/dom/cardStack';
import { cardRevealEffect } from './effects/dom/cardReveal';
import { typewriterEffect, countUpEffect } from './effects/dom/text';
import { flipCardEffect } from './effects/dom/ui';
import { fractureSurfaceRevealEffect } from './effects/webgl/fractureSurfaceReveal';
import { faceReactEffect } from './effects/webgl/faceReact';
import { compileScene, mountScene } from './core/scene';
import {
    extractTexturePreloads,
    injectPreloadLinks,
    renderPreloadLinkTags,
    scheduleAfterHydration,
} from './core/lcp';

engine
    .register(auroraEffect)
    .register(liquidMetalEffect)
    .register(fluidEffect)
    .register(inkEffect)
    .register(aetheriaEffect)
    .register(prism3dEffect)
    .register(brushRevealEffect)
    .register(tilt3dEffect)
    .register(pendulumEffect)
    .register(magneticEffect)
    .register(depthCarouselEffect)
    .register(motionScrubEffect)
    .register(cardStackEffect)
    .register(cardRevealEffect)
    .register(typewriterEffect)
    .register(countUpEffect)
    .register(flipCardEffect);

patternEffects.forEach((fx) => engine.register(fx));
engine.register(fractureSurfaceRevealEffect);
engine.register(faceReactEffect);

export const FluxFX: FluxEngine = engine;
export { FluxEngine };
export { compileScene, mountScene };
export {
    extractTexturePreloads,
    injectPreloadLinks,
    renderPreloadLinkTags,
    scheduleAfterHydration,
};
export type { FluxPreloadAsset } from './core/lcp';
export type { FluxScene, SceneEffect, SceneEffectName, SceneOperation } from './core/scene';
export type { FluxStats } from './core/Engine';
export { WebGLQuad } from './core/webGLQuad';
export { createWebGLEffect } from './effects/webgl/factory';
export type { WebGLEffectConfig } from './effects/webgl/factory';
export type {
    BrushRevealOptions,
    CardRevealOptions,
    CardStackOptions,
    DeferMode,
    DeviceOptions,
    DevicePreset,
    DeviceTarget,
    DeviceTargetList,
    FaceReactCustomZone,
    FaceReactDeformMode,
    FaceReactEmotionDetail,
    FaceReactEmotionState,
    FaceReactGestureDetail,
    FaceReactZoneInput,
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
    MotionScrubPreset,
    MotionScrubProgressDetail,
    MotionScrubTouchFallback,
    MotionScrubTrackTarget,
    MotionScrubTrigger,
    PrismShape,
    QualityLevel,
    ThemeMode,
} from './core/types';

if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).FluxFX = engine;
}
