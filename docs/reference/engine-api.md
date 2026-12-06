---
id: engine-api
title: Engine API — init, apply, destroyAll, getStats, Effects Combine
type: reference
tags: [engine, api, init, apply, destroyAll, getStats, combine, transform, cleanup, memory]
related: [getting-started, usage-html, effect-tilt-3d, effect-magnetic]
---

# Engine Utility Methods & Rules

## FluxFX.init(root?)

Poore `document` ya kisi specific container ke andar dynamically add hue `[data-fx]` elements ko initialize karta hai.

```ts
FluxFX.init();          // poora document
FluxFX.init(modalEl);   // sirf kisi container (jaise modal) ke andar
```

## FluxFX.apply(target, effect, options)

Manually kisi element/selector par effect lagata hai. Ek **cleanup function** return karta hai.

```ts
const destroy = FluxFX.apply('#my-hero', 'aurora', { speed: 1.2, quality: 'high' });
destroy(); // jab remove karna ho (React unmount, modal close)
```

## FluxFX.destroyAll()

Page ke saare active effects, WebGL contexts, aur event listeners ko ek saath memory se clean karta hai.

```ts
FluxFX.destroyAll();
```

## FluxFX.getStats()

Debugging ke liye object return karta hai: `{ registeredEffects, mountedElements, activeTickerLoops }`.

```ts
const stats = FluxFX.getStats();
```

## Effects Combine Karna

Ek hi element par **WebGL + DOM** effect saath laga sakte hain, jaise `data-fx="liquid-metal tilt-3d"` — ek liquid chrome 3D card ban jaata hai.

```html
<div class="card" data-fx="liquid-metal tilt-3d">...</div>
```

| Combination | Allowed? | Reason |
|---|---|---|
| WebGL + DOM (e.g. `liquid-metal tilt-3d`) | Haan | Alag layers par kaam karte hain |
| `tilt-3d` + `magnetic` (same element) | Nahi | Dono direct CSS `transform` overwrite karte hain |

## tilt-3d aur magnetic Ko Parent-Child Mein Lagana

`tilt-3d` aur `magnetic` ko ek hi element par mat lagayein. Parent-child par alag-alag lagayein:

```html
<div data-fx="magnetic">
  <div data-fx="tilt-3d">
    ...
  </div>
</div>
```

## GPU Context Limit

Browsers ek page par `~8–16` WebGL contexts tak allow karte hain. DOM effects (`tilt-3d`, `magnetic`, `pendulum`) WebGL context nahi banate, isliye unse ye limit nahi bharti.
