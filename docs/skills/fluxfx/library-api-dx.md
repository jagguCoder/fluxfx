---
name: fluxfx-library-api-dx
description: Use when implementing or reviewing FluxFX imports, props, React/Next/Astro/HTML integrations, plugins, declarative scenes, debugging, or API migrations.
---

# FluxFX Library API DX

Use this skill for package imports, props/options, framework integration, custom plugins, declarative scenes, debugging, and migration. For renderer internals, pair it with [core-rendering.md](core-rendering.md); for creative choices, use [creative-technologist.md](creative-technologist.md).

## Package and entries

- Package: `@votax572002/fluxfx`, version `0.1.8`.
- Core: `@votax572002/fluxfx`.
- React: `@votax572002/fluxfx/react`.
- Custom elements: `@votax572002/fluxfx/elements`.
- Astro: `@votax572002/fluxfx/astro`.
- CDN: `@votax572002/fluxfx/cdn` or `dist/fluxfx.min.js`.
- React is an optional peer dependency (`>=18`).
- Build output includes ESM/CJS and an IIFE bundle, plus declarations.

## Core API

```ts
import { FluxFX } from '@votax572002/fluxfx';

FluxFX.init(root?: ParentNode);          // scan [data-fx] now / on DOMContentLoaded
FluxFX.scan(root?: ParentNode);          // scan a container dynamically
FluxFX.apply(el: HTMLElement, name: string, options?: FXOptions): () => void;
FluxFX.update(el: HTMLElement, name: string, options?: FXOptions): boolean;
FluxFX.destroyAll(): void;
FluxFX.getStats(): FluxStats;
FluxFX.register(plugin: FXPlugin): FluxFX;
```

- `apply` expects an element. Resolve it first (`document.querySelector(...)` or a ref); some examples show selector strings, but the TypeScript contract is an `HTMLElement`.
- `apply` returns a cleanup function. Call it on unmount/close/route change. Applying the same effect again replaces the previous instance.
- `update` hot-updates options when possible and returns whether the update/mount succeeded. It is not a replacement for `apply` on a new element.
- `getStats()` includes mounted/visible/paused effects, active loops, registered plugins, WebGL contexts, FPS/frame time, reduced-motion state, and protection tier/label.
- Unknown effect names log a warning and return a no-op cleanup. Typo/registration issues show up there.

## HTML usage

```html
<section
  data-fx="aurora"
  data-fx-speed="1.2"
  data-fx-quality="high"
  style="min-height: 60vh;"
>
  <h1>Hello FluxFX</h1>
</section>

<script src="https://cdn.jsdelivr.net/npm/@votax572002/fluxfx/dist/fluxfx.min.js"></script>
```

- Multiple effects are space-separated: `data-fx="liquid-metal tilt-3d"`.
- Options use `data-fx-*` attributes. Boolean/flag options are parsed from the dataset.
- The FAQ notes `data-fx-color1` (no hyphen) for the first color; other multi-word options commonly use kebab-case such as `data-fx-max-tilt`. Verify each effect’s documented attributes.
- WebGL containers need a non-zero height. Keep content above the canvas with `position: relative` and a positive `z-index` if needed.
- `tilt-3d` + `magnetic` cannot share one element; use parent/child.

## React / Next.js

The React entry exports components for the 25 effects. Common mappings:

| Effect | Component |
| --- | --- |
| `aurora` | `Aurora` |
| `liquid-metal` | `LiquidMetal` |
| `spotlight` | `Spotlight` |
| `fluid` | `Fluid` |
| `ink` | `Ink` |
| `aetheria` | `Aetheria` |
| `prism-3d` | `Prism3D` |
| `brush-reveal` | `BrushReveal` |
| `starfield-warp` | `StarfieldWarp` |
| `smoke` | `Smoke` |
| `fire-embers` | `FireEmbers` |
| `warp-trails` | `WarpTrails` |
| `tilt-3d` | `TiltCard` |
| `pendulum` | `Pendulum` / `FluxPendulum` (richer wrapper) |
| `magnetic` | `Magnetic` |
| `depth-carousel` | `DepthCarousel` |
| `motion-scrub` | `MotionScrub` |
| `gaze-avatar` | `GazeAvatar` |
| `scroll-path` | `ScrollPath` |
| `card-stack` | `CardStack` |
| `card-reveal` | `CardReveal` |
| `typewriter` | `Typewriter` |
| `count-up` | `CountUp` |
| `cursor-trail` | `CursorTrail` |
| `flip-card` | `FlipCard` |

Components accept common props such as `speed`, `quality`, `colors`/`color1..3`, `bgColor`, theme/device options, and effect-specific props. The React bundle includes `'use client'`; in Next.js App Router, keep FluxFX usage in a Client Component and follow the project’s directive rules.

`useFX` returns a ref and mounts one or many effects on an element:

```tsx
'use client';

import { useFX } from '@votax572002/fluxfx/react';

export function ComboCard() {
  const ref = useFX<HTMLDivElement>(['liquid-metal', 'tilt-3d'], {
    colors: ['#0f172a', '#94a3b8', '#38bdf8'],
    maxTilt: 12,
  });

  return (
    <div ref={ref} style={{ padding: 32, borderRadius: 20 }}>
      Liquid metal + tilt
    </div>
  );
}
```

- `useFX(effect, options, disabled?)` accepts a name or array. It cleans up on unmount and hot-updates options when they change.
- Do not use `useFX` for `tilt-3d` + `magnetic` on the same element.
- React components/hook are designed to be StrictMode-safe; still return cleanup for imperative effects and test double-mount behavior.
- For dynamic content/modals, scan the container or mount imperatively and clean up.

## Astro and custom elements

Astro integration:

```ts
import { initFluxAstro } from '@votax572002/fluxfx/astro';

initFluxAstro();
```

It is SSR-safe, registers `<flux-pendulum>`, scans `[data-fx]` on load/page load, and cleans up on `astro:before-swap`. If using Astro view transitions/ClientRouter, ensure the integration or your script re-scans after navigation.

Custom elements entry:

```ts
import '@votax572002/fluxfx/elements';
```

This registers `<flux-pendulum>`. Use `defineFluxElements` / `FluxPendulumElement` when building custom integrations.

CDN/IIFE: load `dist/fluxfx.min.js` and use `data-fx`; the bundle auto-initializes on DOM ready. Check the built global/export for your build if you need imperative access.

## Plugins and declarative scenes

Plugin shape:

```ts
type FXPlugin = {
  name: string;
  mount: (el: HTMLElement, options: FXOptions) => FXInstance;
};
```

`FXInstance` may implement `update`, `setOptions`, `resize`, `pause`, `resume`, `isIdle`, `onWake`, and `destroy`. Register custom plugins with `FluxFX.register(plugin)`. Keep names stable; duplicates override existing registry entries.

Declarative scenes are a PoC:

```ts
import { compileScene, mountScene } from '@votax572002/fluxfx';
```

Use `compileScene` to turn a scene description into operations and `mountScene` to mount it. Treat it as experimental unless the public docs confirm maturity.

## Options and types

`FXOptions` extends device/performance, pendulum, card-stack, card-reveal, and brush-reveal option shapes, plus common fields such as:

- `speed`, `quality`, `bgColor`, `colors`, `color1..3`, `theme`, `lightColors`, `darkColors`, `scrollColors`.
- `layer`, `preserveBg`, `adaptToSurface`, `overlayOpacity`, `interactive`.
- `dynamicResolution`, `minDpr`, `maxDpr`, `offscreen`, `pauseWhenHidden`, `respectReducedMotion`.
- `device`, `devices`, `media`, `minWidth`, `maxWidth`, `disableOnMobile`, `disableOnDesktop`, `mobileBreakpoint`.
- Effect-specific fields such as `shape`, `maxTilt`, `strength`, `activeIndex`, `videoSrc`, `spriteSrc`, `baseImage`, `revealImage`, `pathSelector`, and `cardSelector`.

The interface has an index signature, so unknown keys may compile but can be ignored. Prefer documented effect options. Check `src/core/types.ts` and the effect source for exact types/defaults.

## Debugging and integration checklist

- `getStats()` after mount: confirm registered/mounted counts, contexts, FPS/frame time, and protection tier.
- Blank canvas: container height, effect name/registration, shader/program, texture, context loss, or device/visibility state.
- Options not applied: check effect-specific names, `update` vs `apply`, hot-update support, and device gating.
- Cleanup: unmount/route change should remove canvases, listeners, observers, and workers; test repeated mount/unmount.
- SSR/hydration: guard browser APIs; use Client Components/`'use client'` where required; avoid rendering DOM-only effects during SSR.
- Multiple effects: verify allowed combinations; avoid `tilt-3d` + `magnetic` on one element.
- Bundle/entries: verify the consumer uses the correct entry (`core`, `react`, `elements`, `astro`, `cdn`) and that declarations/runtime match.
- Build: run `npm run typecheck` and `npm run build` for source changes; check the generated `dist` entry points and `.d.ts` files.

## Migration/compatibility notes

- Verify the installed version before copying examples. The current library is `0.1.8`; older docs may use different counts/option names.
- React peer is `>=18`; the dev/test stack uses React 19. Test your actual React version.
- Build target is ES2020; WebGL2 effects require WebGL2. DOM effects do not create a WebGL context.
- OffscreenCanvas/worker rendering is best-effort with a main-thread fallback. Safari/iOS may take the fallback.
- Legacy internal variants exist (`brushRevealMulti`, `pendulumWipe`) and are delegated by the main plugins; do not expose them as separate public effects unless intentionally changing the API.
- See [maintenance-legacy.md](maintenance-legacy.md) for upgrades, deprecations, and triage.

## Do / don’t

Do use refs/elements, clean up, respect reduced motion, test allowed combinations, and verify options against types/docs.

Don’t pass selector strings where an element is required, assume all effects share the same options, combine `tilt-3d` + `magnetic` on one element, or treat internal/legacy modules as public API.