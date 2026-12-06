---
id: usage-html
title: HTML Usage — data-fx-* Attributes
type: usage
tags: [html, data-fx, attributes, kebab-case, colors, bg-color, speed, quality, wordpress, vanilla]
related: [getting-started, effects-catalog, engine-api]
---

# HTML Usage (`data-fx-*` Attributes)

Bundle (`dist/fluxfx.min.js`) load karne ke baad kisi bhi HTML element par `data-fx` attribute lagao — auto-mount aur cleanup engine khud handle karega.

## data-fx Attribute

Effect ka naam (ya space-separated multiple effects ek hi element par).

- Single: `data-fx="ink"`
- Combo: `data-fx="liquid-metal tilt-3d"`

## data-fx-colors Attribute

Comma-separated colors. Named CSS colors (`red`, `green`, `white`), `#hex`, ya `rgb()`/`hsl()` — engine `toHexColor` se normalize karta hai.

- `data-fx-colors="black,blue,green"`
- `data-fx-colors="#1e3a5f,#2d3748,#0284c7"`

## data-fx-bg-color Attribute

`aetheria` ke water/backdrop ka base color (light/dark mode auto-detect hota hai).

- `data-fx-bg-color="white"`
- `data-fx-bg-color="#060913"`

## data-fx-speed Attribute

Animation speed multiplier (e.g. `0.8`, `1.0`, `2.0`).

## data-fx-quality Attribute

`'low' | 'medium' | 'high'` — DPR aur FBO resolution scale control karta hai.

## Effect-specific Options: camelCase se kebab-case

CamelCase JS options ko HTML mein kebab-case attribute banate hain:

| JS Option | HTML Attribute |
|---|---|
| `curl` | `data-fx-curl="1.9"` |
| `swirl` | `data-fx-swirl="1.8"` |
| `dissipation` | `data-fx-dissipation="0.978"` |
| `radius` | `data-fx-radius="0.004"` |
| `maxTilt` | `data-fx-max-tilt="12"` |
| `glare` | `data-fx-glare="true"` |
| `strength` | `data-fx-strength="0.45"` |
| Pendulum `anchor` | `data-fx-anchor="top-center"` |
| Pendulum `initialAngle` | `data-fx-initial-angle="14"` |
| Pendulum `length` | `data-fx-length="54"` |

## HTML Examples

```html
<!-- Ink in Water with single named color -->
<section
  data-fx="ink"
  data-fx-colors="yellow"
  data-fx-curl="1.9"
  style="min-height: 100vh;"
></section>

<!-- Aetheria light water with custom pigments -->
<section
  data-fx="aetheria"
  data-fx-bg-color="white"
  data-fx-colors="black,blue,green"
  data-fx-curl="1.85"
  style="min-height: 100vh;"
></section>

<!-- Combined WebGL + DOM effect on same card -->
<div
  data-fx="liquid-metal tilt-3d"
  data-fx-colors="#0f172a,#94a3b8,#38bdf8"
  data-fx-max-tilt="12"
  data-fx-glare="true"
>
  <h3>Combo Card</h3>
</div>

<!-- Generic hanging element with a damped swing -->
<span
  data-fx="pendulum"
  data-fx-anchor="top-center"
  data-fx-length="54"
  data-fx-initial-angle="14"
  data-fx-damping="1.2"
>FX</span>
```

## HTML Notes

- WebGL section ki height `0` na rakhein (`min-height` ya explicit height dein), warna canvas `0`/`1px` ka ban sakta hai.
- WebGL canvas `z-index: 0` par inject hota hai; andar ke content ko `position: relative; z-index: 1;` dein.
