---
name: fluxfx-performance-qa
description: Use when measuring, optimizing, or QA-ing FluxFX performance, rendering quality, browser support, reduced motion, memory/context leaks, and animation acceptance.
---

# FluxFX Performance QA

Use this skill for measuring FluxFX, choosing quality/device settings, building a QA matrix, and deciding whether an animation is ready. For renderer internals, pair it with [core-rendering.md](core-rendering.md); for integration/cleanup, use [library-api-dx.md](library-api-dx.md).

## What to measure

Use `FluxFX.getStats()` for engine telemetry:

- `mounted`, `visible`, `pausedEffects`, `activeLoops`, `registered`
- `webglContexts`, `activeContexts`, `maxWebGLContexts`, `suspendedContexts`
- `fps`, `frameTimeMs`, `reducedMotion`, `protectionTier`, `protectionLabel`

Also measure what the engine cannot see directly:

- CPU/GPU usage, frame time percentiles, jank/dropped frames, input latency.
- Memory growth over long sessions, context count, worker count, canvas/texture memory.
- Layout/CLS changes caused by canvas sizing or content layering.
- Interaction responsiveness: pointer, scroll, tap, keyboard, and route transitions.
- Idle behavior: CPU/GPU should fall when effects are hidden/settled.

Treat 30/60 FPS and interaction-boost windows as design targets, not guarantees. Actual results depend on device, browser, GPU, effect, scene complexity, number of effects, quality, and media.

## Performance controls

- `quality`: `low` / `medium` / `high` controls render/FBO resolution. Start lower on mobile/low-end devices.
- `dynamicResolution`, `minDpr`, `maxDpr`: adapt resolution/frame pacing.
- `offscreen`: use the worker path when supported; verify the fallback.
- `pauseWhenHidden`: pause off-screen/hidden effects; verify tab-hide/show and scroll-in/out.
- `respectReducedMotion`: render static/reduced behavior when the user prefers reduced motion.
- Device options (`device`, `devices`, `disableOnMobile`, `disableOnDesktop`, breakpoints) can avoid expensive effects where they add little.
- Prefer one or two heavy FBO effects per view; `fluid` + `ink` + `aetheria` together can be expensive.
- Use viewport pausing, context budgets, and cleanup rather than relying on the user to close the tab.

The engine includes `DynamicResolution`, `PerformanceGuard`, context budgeting, and a shared ticker. These are safety/adaptation mechanisms, not promises of a specific frame rate.

## Measurement workflow

1. Establish a baseline on the target device/browser with the real scene and media.
2. Record environment: device, browser/version, GPU, screen/DPR, network, quality, active effects, and scene state.
3. Test idle, pointer hover/scroll, tap/click, keyboard, resize, route/dynamic content, and long sessions.
4. Use DevTools Performance/GPU panels, the Performance panel, and `getStats()` snapshots; compare before/after changes.
5. Throttle CPU/network and use device emulation where useful, but validate on physical devices when possible.
6. Check memory/contexts after repeated mount/unmount and navigation.
7. Re-test after dependency/build changes and with the production bundle, not only dev mode.
8. Document results with the environment and conditions; avoid universal claims.

## QA matrix

- Desktop/mobile/tablet; small/large viewports; 200% zoom/large text.
- WebGL2 available/unavailable; worker supported/fallback; Safari/iOS behavior.
- Reduced motion on/off; high-contrast/forced colors if relevant.
- Tab hidden/shown; element off-screen/scroll-in; resize/orientation.
- One effect, multiple effects, WebGL+DOM combinations, `tilt-3d` + `magnetic` parent/child.
- Dynamic content: modals, route changes, lists, repeated mounts/unmounts, StrictMode double-invoke.
- React/Next/Astro: hydration, client boundaries, view transitions/astro:before-swap, cleanup.
- Long session: memory/contexts, drift, leaks, idle CPU, recovery after pressure.
- Media: motion-scrub video/sprite, gaze avatar, brush-reveal images; CORS/loading/fallback.
- Accessibility: content readable without animation, controls usable, no motion-only meaning.

## Acceptance criteria

- No uncaught console/GL errors; expected warnings understood.
- Canvas visible with correct size; content above/legible; no unintended stacking/overlap.
- Smooth interaction within the project budget; acceptable idle behavior; no persistent jank.
- No context/memory growth over repeated mounts/unmounts or long sessions.
- Cleanup works: unmount/close/navigation leaves no canvases, listeners, observers, or workers.
- Reduced motion and non-WebGL/no-worker paths are usable.
- Performance/quality choices are documented with the environment, not presented as universal.

## Common failures and checks

- Blank/0px canvas: missing height, hidden/zero-size container, shader/program error, texture failure, context loss, or effect not mounted.
- Jank on scroll/interaction: too many FBO effects, high quality, worker/main-thread bottleneck, main-thread work per frame, or media decode.
- High idle CPU: effect not reporting idle, visibility/observer issue, ticker not sleeping, or animation loop still running.
- Memory/context growth: missing cleanup, retained listeners/observers, workers not terminated, or contexts not released.
- Options ignored: wrong effect-specific name, `update` before mount, device gating, or hot-update fallback/remount.
- Safari/iOS differences: worker fallback, canvas/texture limits, pointer/touch behavior, and reduced motion.
- SSR/hydration errors: browser APIs during render or missing client boundary.
- Multiple effects: disallowed combination (`tilt-3d` + `magnetic` on one element) or context pressure.

## Tooling and documentation

Use browser DevTools, `getStats()`, and platform performance tools. Add automated smoke tests for mount/update/cleanup and critical routes when the project has a test harness; Playwright/browser automation can cover real rendering/visibility where appropriate. Lighthouse/load metrics are useful for overall page impact but do not replace GPU/frame-time analysis.

When publishing benchmarks, include device, browser, GPU, effect, quality, scene/media, active effect count, and measurement method. Do not compare numbers collected under different conditions.

## Boundaries

- Do not tune by guesswork or disable cleanup to fix leaks.
- Do not assume a device/browser will hit a target FPS.
- Do not treat internal performance thresholds as product guarantees.
- Do not sacrifice accessibility, content readability, or correct cleanup for a benchmark number.
- For renderer-specific fixes, also read [core-rendering.md](core-rendering.md); for API/integration causes, read [library-api-dx.md](library-api-dx.md).