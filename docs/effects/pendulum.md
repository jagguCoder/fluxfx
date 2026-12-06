---
id: effect-pendulum
title: pendulum — Damped Physical DOM Swing
type: effect
category: dom
tags: [pendulum, swing, physics, spring-damper, dom, badge, hanging-element, reduced-motion]
related: [effects-catalog, effect-tilt-3d, effect-scroll-path, usage-html, usage-react]
---

# Pendulum

`pendulum` rotates a DOM element around a configurable pivot and simulates a damped physical swing. It can start with an initial deflection, then accept pointer movement as an impulse. It works with the existing engine ticker, pauses when hidden, respects reduced-motion preferences, and sleeps after the motion settles.

Try the [interactive Pendulum demo](../../demo-pendulum.html) to change its physics and profile multiple simultaneous instances on your device.

This is a general effect for badges, hanging labels, charms, and other elements. The target artwork and layout remain yours to build with HTML/CSS.

## Options

| HTML attribute | JavaScript / React option | Type | Default | Description |
|---|---|---|---:|---|
| `data-fx-anchor` | `anchor` | `PendulumAnchor` | `top-center` | Pivot on the target: `top-left`, `top-center`, `top-right`, `center-left`, `center`, `center-right`, `bottom-left`, `bottom-center`, or `bottom-right`. |
| `data-fx-length` | `length` | `number` | half target height | Pivot-to-center distance in CSS pixels. Controls the natural swing period. |
| `data-fx-gravity` | `gravity` | `number` | `980` | Acceleration in CSS pixels per second squared. Set to `0` for a damped free rotation. |
| `data-fx-damping` | `damping` | `number` | `1.1` | Velocity damping; higher values settle faster. |
| `data-fx-max-angle` | `maxAngle` | `number` | `35` | Maximum swing angle in either direction, in degrees. |
| `data-fx-initial-angle` | `initialAngle` | `number` | `12` | Initial angle in degrees. Set to `0` to start at rest. |
| `data-fx-sensitivity` | `sensitivity` | `number` | `4` | Pointer impulse strength. Set to `0` to disable pointer response. |
| `data-fx-speed` | `speed` | `number` | `1` | Physics time multiplier, clamped from `0.1` to `4`. |
| `data-fx-interactive` | `interactive` | `boolean` | `true` | Let pointer movement impart angular velocity. |
| `data-fx-respect-reduced-motion` | `respectReducedMotion` | `boolean` | `true` | Keep the element at rest when the OS requests reduced motion. |

`length` is measured in CSS pixels. If omitted, the effect uses half the target's current height and refreshes that value when the target resizes. Numeric inputs are clamped to safe ranges. The renderer uses CSS's individual `rotate` property when available so it can coexist with the target's regular `transform` (for example, a CSS 3D tilt). Older browsers use a transform fallback.

## HTML / CDN

```html
<script src="https://cdn.jsdelivr.net/npm/@votax572002/fluxfx/dist/fluxfx.min.js"></script>

<div class="pendulum-wrap">
  <span
    class="brand-badge"
    data-fx="pendulum"
    data-fx-anchor="top-center"
    data-fx-length="54"
    data-fx-gravity="980"
    data-fx-damping="1.2"
    data-fx-initial-angle="14"
    data-fx-max-angle="32"
  >FX</span>
</div>
```

```css
.pendulum-wrap { position: relative; min-height: 180px; }
.brand-badge { display: inline-grid; place-items: center; width: 48px; height: 48px; border-radius: 12px; }
```

FluxFX handles mounting and cleanup for the `data-fx` version. Keep any string/chain decoration in your own markup so it follows the rotating element.

## JavaScript / CDN API

```ts
const badge = document.querySelector<HTMLElement>('.brand-badge');
const cleanup = badge && FluxFX.apply(badge, 'pendulum', {
  anchor: 'top-center',
  length: 54,
  gravity: 980,
  damping: 1.2,
  initialAngle: 14,
  maxAngle: 32,
});

// When removing the element:
cleanup?.();
```

## React, Next.js, and Astro

```tsx
import { Pendulum } from '@votax572002/fluxfx/react';

export function HangingBadge() {
  return (
    <Pendulum
      as="span"
      anchor="top-center"
      length={54}
      damping={1.2}
      initialAngle={14}
      maxAngle={32}
      style={{ display: 'inline-grid', placeItems: 'center', width: 48, height: 48 }}
    >
      FX
    </Pendulum>
  );
}
```

The React component accepts the same physics options and the normal HTML element props. For custom wrappers, `useFX('pendulum', options)` is also available. In Next.js, render it from a Client Component. Astro pages can use either the CDN `data-fx` form or a hydrated React component.

## Declarative scene / editor use

The scene schema can describe a pendulum target without embedding any card or badge markup:

```ts
{
  id: 'brand-badge-swing',
  effect: 'pendulum',
  target: '.brand-badge',
  when: 'visible',
  options: { anchor: 'top-center', length: 54, damping: 1.2, initialAngle: 14 }
}
```

The editor owns the target and its visual design; the engine owns the motion and lifecycle.

## Runtime and Rust/WASM decision

The current implementation uses bounded fixed-step TypeScript math and the shared ticker. It makes no WebGL context and performs no work while settled. That is the production path for this single-element effect: each frame integrates one pendulum, while DOM style writes and browser compositing remain in JavaScript either way. Rust/WASM stays a benchmark candidate only if a real concurrent-scene profile shows physics math is a material bottleneck; a JS/WASM crossing for one pendulum would add overhead without a measured win.
