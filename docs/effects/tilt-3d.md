---
id: effect-tilt-3d
title: tilt-3d — DOM 3D Tilt Effect
type: effect
category: dom
tags: [tilt-3d, dom, css-3d, perspective, glare, card, pricing-card, hover]
related: [effects-catalog, effect-magnetic, effect-liquid-metal, engine-api]
---

# tilt-3d

## tilt-3d Kya Karta Hai

`tilt-3d` element ko cursor position ke hisaab se smooth 3D perspective mein tilt karta hai aur optional glass glare sheen add karta hai.

## tilt-3d Quick Facts

| | |
|---|---|
| **Effect name** | `tilt-3d` |
| **Type** | DOM + CSS 3D (WebGL context nahi banta) |
| **React component** | `<TiltCard/>` |
| **Best for** | Feature cards, pricing cards, product previews |
| **Auto-sleep** | Mouse hatate hi 0% CPU sleep |

## tilt-3d Options

| HTML Attribute | JS Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-max-tilt` | `maxTilt` | `number` | `12` | Maximum rotation angle (degrees mein) |
| `data-fx-scale` | `scale` | `number` | `1.03` | Hover par zoom-in scale factor |
| `data-fx-perspective` | `perspective` | `number` | `900` | CSS 3D depth (px mein; kam value = zyada dramatic 3D) |
| `data-fx-glare` | `glare` | `boolean` | `true` | Cursor-following glossy light reflection on/off |

React `<TiltCard/>` ke props: `maxTilt`, `scale`, `glare`, `speed`.

## tilt-3d HTML Usage

```html
<div
  class="card"
  data-fx="tilt-3d"
  data-fx-max-tilt="14"
  data-fx-scale="1.04"
  data-fx-perspective="850"
  data-fx-glare="true"
>
  <h3>Pro Plan</h3>
  <p>3D card with smooth lerp and dynamic glare.</p>
</div>
```

## tilt-3d JavaScript Usage

```ts
FluxFX.apply('.card', 'tilt-3d', {
  maxTilt: 14,
  scale: 1.04,
  perspective: 850,
  glare: true,
});
```

## tilt-3d React Usage

```tsx
<TiltCard maxTilt={14} glare style={{ padding: 24, borderRadius: 16 }}>
  <h3>Tilt Card</h3>
</TiltCard>
```

## tilt-3d Combine Karna

- `tilt-3d` + WebGL effect (jaise `liquid-metal`) ek element par chalega.
- `tilt-3d` + `magnetic` ek hi element par **nahi** lagana, kyunki dono direct CSS `transform` overwrite karte hain. Parent-child par alag-alag lagayein (dekho `reference/engine-api.md`).
