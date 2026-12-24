---
name: fluxfx-core-rendering
description: Use when working on FluxFX WebGL2 rendering, shaders, FBOs, OffscreenCanvas workers, context budgets, custom effects, or renderer debugging.
---

# FluxFX Core Rendering

Use this skill for renderer internals, shader/FBO work, custom WebGL effects, worker/fallback behavior, and rendering debugging. For user-facing effect options or framework integration, pair it with [library-api-dx.md](library-api-dx.md). For performance measurement, use [performance-qa.md](performance-qa.md).

## Mental model

FluxFX separates effects into two paths:

- **WebGL2 effects** create a rendering context and draw fullscreen/feedback passes through `WebGLQuad`.
- **DOM effects** update CSS transforms/properties through the shared ticker and never create a WebGL context.

The engine owns lifecycle and scheduling; an effect plugin owns mounting, updating, and cleanup. A plugin has the shape:

```ts
type FXPlugin = {
  name: string;
  mount: (el: HTMLElement, options: FXOptions) => FXInstance;
};
```

`FXInstance` can implement `update`, `setOptions`, `resize`, `pause`, `resume`, `isIdle`, `onWake`, and `destroy`. The engine isolates a faulty effect so one failure does not kill siblings.

## WebGL2 effect map

The 12 WebGL2 effects are:

`aurora`, `liquid-metal`, `spotlight`, `fluid`, `ink`, `aetheria`, `prism-3d`, `brush-reveal`, `starfield-warp`, `smoke`, `fire-embers`, `warp-trails`.

Most built-ins are created with `createWebGLEffect` in `src/effects/webgl/factory.ts`. `brush-reveal` uses a custom FBO plugin, and `starfield-warp`, `smoke`, `fire-embers`, and `warp-trails` are registered from `patterns.ts` / `feedback.ts`.

## Rendering pipeline

1. `FluxFX.apply(el, effect, options)` resolves the plugin and mounts an instance.
2. `WebGLQuad` prepares the canvas/context, viewport, shader programs, buffers, and common uniforms.
3. The shared ticker calls the instance `update(time, delta)` only while the effect is visible/active.
4. The effect renders either a direct display pass or a feedback pass followed by a display pass.
5. `pause`/`resume`, `destroy`, device checks, visibility observers, and the performance guard manage lifecycle.

Key files:

- `src/core/webGLQuad.ts` — context/program/buffer lifecycle and render loop.
- `src/core/ShaderCache.ts` — shader compilation/caching and uniform location lookup.
- `src/core/BufferPool.ts` — reusable buffer/scratch resources.
- `src/core/OffscreenWorker.ts` — worker renderer messaging.
- `src/effects/webgl/factory.ts` — `createWebGLEffect`, color/background/quality resolution.
- `src/effects/webgl/helpers.ts` — GLSL noise/helpers and option readers.

## Effect implementation config

`createWebGLEffect` accepts a `WebGLEffectConfig`:

- `name`: registry key used by `data-fx`, `apply`, and `update`.
- `fragmentShader` / optional `vertexShader`: GLSL ES 3.00 source.
- optional `feedbackShader` plus `feedbackFloat` / `feedbackMaxDim`: ping-pong simulation.
- `defaultColors`: fallback `[color1, color2, color3]`.
- optional `resolveUniforms(options)`: map `FXOptions` to shader uniforms.
- optional `resolveTextures(options)`: load/configure textures (for example images or frames).
- optional `trackScrollByDefault`: enable scroll tracking for effects that need it.

Use `resolveEffectColors` and `resolveBgUniforms` from the factory for consistent color/background handling. Support `colors`, `color1..3`, `bgColor`, transparent backgrounds, light/dark palettes, and surface adaptation where the effect needs them.

## Feedback / ping-pong rendering

Effects such as `fluid`, `ink`, `aetheria`, `smoke`, `fire-embers`, and `warp-trails` use a previous-frame texture plus a display pass. `brush-reveal` uses a custom dual-image FBO flow.

Checklist:

- Allocate read/write framebuffers and swap indices each frame.
- Sample the previous frame with correct filtering/wrapping and aspect handling.
- Use `RGBA16F`/half-float when `EXT_color_buffer_float` or `EXT_color_buffer_half_float` is available; fall back to `RGBA8`.
- Scale FBO resolution by quality (`low` ~0.35, `medium` ~0.5, `high` ~0.65) and cap the longest edge (defaults around 512 / 896 / 1152 px).
- Clamp delta time and handle resize/context loss explicitly.
- Avoid sampling a framebuffer while writing it; swap before the display pass.

## Worker and main-thread fallback

When `offscreen` is enabled and supported, control can be transferred to an `OffscreenCanvas` worker. Pointer, scroll, resize, and uniform updates are posted to the worker. Safari/iOS and unsupported configurations fall back to a main-thread renderer using `ShaderCache` and a recycled context pool.

Guidelines:

- Do not assume worker support; detect it and preserve the fallback path.
- Keep messages small and batched; transfer transferable buffers where appropriate.
- Handle worker init failure by falling back, not by leaving a blank canvas.
- Clean up workers, transferred controls, and listeners with the effect.

## Quality, resolution, and performance internals

- Quality scales render resolution: `low` ~0.35, `medium` ~0.5, `high` ~0.65.
- The engine caps FBO/render dimensions and enforces a WebGL context budget (defaults around 6 mobile/Safari and 8 desktop).
- `DynamicResolution` adapts DPR under sustained frame-time pressure; `PerformanceGuard` escalates through tiers that reduce resolution, FPS targets, and FBO size, then probes recovery.
- These are internal defaults. Do not publish them as universal guarantees. Measure on real devices.
- DOM effects share the same ticker but do not create WebGL contexts. They can sleep when idle.

## Color, theme, and textures

- `toHexColor` normalizes named colors, hex, `rgb()`, and `hsl()` into shader-friendly values.
- `bgColor` can be a color, transparent, or none; transparent backgrounds use alpha output where supported.
- `lightColors`, `darkColors`, and `scrollColors` support palette adaptation; `theme` forces auto/light/dark.
- `adaptToSurface` can rotate clashing hues for overlays; test contrast, not just hue.
- Image/texture effects need explicit fit/position, pixel-ratio handling, caching, and cleanup. Motion scrub uses frame atlases/`ImageBitmap`; brush reveal uses two images.

## Adding a custom WebGL effect: checklist

1. Define a stable effect name and options object; validate unknown/invalid values.
2. Write GLSL ES 3.00 shaders with explicit precision, attributes, varyings, and uniforms.
3. Use a fullscreen triangle/quad provided by `WebGLQuad`; do not add a second render loop.
4. Implement `resolveUniforms` and, if needed, `resolveTextures`.
5. Handle resize, pixel ratio, transparent backgrounds, themes, and device targeting.
6. Implement pause/resume, `isIdle`, `onWake`, and `destroy`; release GL resources.
7. Respect reduced motion with a static frame or no animation.
8. Register the plugin (`FluxFX.register`) and test with `apply`/`update`/`destroyAll`.
9. Test WebGL2 availability, worker fallback, context loss, low-end devices, and multiple concurrent effects.

Minimal shape:

```ts
import { FluxFX, createWebGLEffect } from '@votax572002/fluxfx';

const myEffect = createWebGLEffect({
  name: 'my-effect',
  fragmentShader: /* GLSL */ `
    #version 300 es
    precision highp float;
    in vec2 vUv;
    out vec4 fragColor;
    uniform float uTime;
    uniform vec3 uColor1;
    uniform vec3 uColor2;
    void main() {
      vec3 col = mix(uColor1, uColor2, 0.5 + 0.5 * sin(vUv.y * 6.283 + uTime));
      fragColor = vec4(col, 1.0);
    }
  `,
  defaultColors: ['#0f172a', '#6366f1', '#22d3ee'],
  resolveUniforms: (options) => ({
    uTime: Number(options.speed ?? 1),
  }),
});

FluxFX.register(myEffect);
const destroy = FluxFX.apply(document.querySelector('#stage')!, 'my-effect', { speed: 1 });
```

Verify the exact uniform names and fullscreen-triangle varyings against `src/core/webGLQuad.ts`; the snippet is a shape, not a guarantee for every build.

## Debugging checklist

- Blank canvas: container height, shader compile, program link, texture upload, context loss, or wrong effect name.
- Wrong colors: color format/alpha, transparent background, theme palette, or sRGB/color-space assumptions.
- Flicker/tearing: feedback read/write swap, delta clamp, or viewport/stencil issues.
- Jank: too many FBO effects, quality too high, worker overhead, or main-thread updates.
- Context loss: context budget, long sessions, GPU reset, or missing restore handling.
- Cleanup leaks: missing `destroy`, retained listeners/observers, or worker not terminated.
- SSR/hydration: guard `window`/`document` and client-only mounting.

## Boundaries

- Do not add a second `requestAnimationFrame` loop per effect.
- Do not assume `RGBA16F`/float color-buffer support is universal.
- Do not run heavy FBO simulations everywhere; use quality/device targeting and viewport pausing.
- Do not bypass `WebGLQuad` for simple effects; it owns context, shader caching, and lifecycle behavior.
- Do not treat internal performance thresholds as product guarantees.