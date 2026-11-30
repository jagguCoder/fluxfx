---
id: effect-magnetic
title: magnetic — DOM Magnetic Pull Effect
type: effect
category: dom
tags: [magnetic, dom, transform, cta, button, hover, cursor-pull]
related: [effects-catalog, effect-tilt-3d, engine-api]
---

# magnetic

## magnetic Kya Karta Hai

`magnetic` hover karne par element ko smoothly cursor ki taraf kheenchta hai aur mouse hatate hi wapas apni original jagah par settle kar deta hai.

## magnetic Quick Facts

| | |
|---|---|
| **Effect name** | `magnetic` |
| **Type** | DOM Transform (WebGL context nahi banta) |
| **React component** | `<Magnetic/>` |
| **Best for** | CTA buttons, nav links, floating icons |
| **Auto-sleep** | Mouse hatate hi 0% CPU sleep |

## magnetic Options

| HTML Attribute | JS Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-strength` | `strength` | `number` | `0.35` | Pull intensity (0.2 subtle, 0.4 medium, 0.6+ strong) |

React `<Magnetic/>` ke props: `strength`, `speed`.

## magnetic HTML Usage

```html
<button class="btn" data-fx="magnetic" data-fx-strength="0.4">
  Get Started
</button>
```

## magnetic JavaScript Usage

```ts
FluxFX.apply('.btn', 'magnetic', { strength: 0.4 });
```

## magnetic React Usage

```tsx
<Magnetic strength={0.4}>
  <button type="button">Explore</button>
</Magnetic>
```

## magnetic Combine Karna

`magnetic` ko `tilt-3d` ke saath ek hi element par mat lagayein (dono CSS `transform` overwrite karte hain). Parent mein `magnetic`, child mein `tilt-3d` lagayein — dekho `reference/engine-api.md`.
