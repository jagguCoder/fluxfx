---
id: effect-ink
title: ink — WebGL2 Ink-in-Water Effect
type: effect
category: webgl
tags: [ink, webgl2, ping-pong, fbo, curl, vorticity, pigment, tendrils, editorial]
related: [effects-catalog, effect-fluid, effect-aetheria, usage-html]
---

# ink

## ink Kya Karta Hai

`ink` paani mein ink tendrils aur curl eddies banata hai; cursor se strokes aur hold se bloom aata hai. Technically: pigment dispersion, vorticity curl tendrils, aur subtle gradient refraction.

## ink Quick Facts

| | |
|---|---|
| **Effect name** | `ink` |
| **Type** | WebGL2 Shader (Ping-Pong FBO) |
| **React component** | `<Ink/>` |
| **Best for** | Artistic sections, editorial/creative banners, interactive canvases |
| **Auto-pause** | Off-screen hone par auto-pause |

## ink Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-speed` | `speed` | `number` | — | Animation speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | — | DPR aur FBO resolution scale |
| `data-fx-colors` | `colors` | comma-separated colors / array | — | Pigment colors (named, `#hex`, `rgb()`, `hsl()`) |
| `data-fx-curl` | `curl` | `number` | — | Curl / vorticity strength (docs example: `1.9`) |
| `data-fx-dissipation` | `dissipation` | `number` | — | Ink kitni jaldi fade hoti hai (docs example: `0.978`) |
| `data-fx-radius` | `radius` | `number` | — | Cursor influence radius (docs example: `0.004`) |

> Defaults abhi documented nahi hain (`—`).

## ink HTML Usage

```html
<!-- Ink in Water with single named color -->
<section
  data-fx="ink"
  data-fx-colors="yellow"
  data-fx-curl="1.9"
  style="min-height: 100vh;"
></section>
```

## ink React Usage

```tsx
<Ink colors={['#1e1b4b', '#0284c7', '#e11d48']} curl={1.9} style={{ minHeight: '80vh' }}>
  <h2>Ink Section</h2>
</Ink>
```
