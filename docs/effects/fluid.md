---
id: effect-fluid
title: fluid — WebGL2 Interactive Fluid Simulation
type: effect
category: webgl
tags: [fluid, webgl2, ping-pong, fbo, dye, swirl, splash, cursor-trails, simulation]
related: [effects-catalog, effect-ink, effect-aetheria, usage-html]
---

# fluid

## fluid Kya Karta Hai

`fluid` interactive liquid/dye flow banata hai: cursor move karne par swirls bante hain aur click/hold par splash aata hai. Technically ye Ping-Pong FBO fluid simulation hai jisme cursor velocity trails bante hain.

## fluid Quick Facts

| | |
|---|---|
| **Effect name** | `fluid` |
| **Type** | WebGL2 Shader (Ping-Pong FBO) |
| **React component** | `<Fluid/>` |
| **Best for** | Interactive hero sections, creative playgrounds, motion-heavy landing pages |
| **Auto-pause** | Off-screen hone par auto-pause |

## fluid Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-speed` | `speed` | `number` | — | Animation speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | — | DPR aur FBO resolution scale |
| `data-fx-colors` | `colors` | comma-separated colors / array | — | Dye colors (named, `#hex`, `rgb()`, `hsl()`) |
| `data-fx-swirl` | `swirl` | `number` | — | Swirl intensity (docs example: `1.8`) |
| `data-fx-dissipation` | `dissipation` | `number` | — | Dye/velocity kitni jaldi fade hoti hai (docs example: `0.978`) |
| `data-fx-radius` | `radius` | `number` | — | Splash / cursor influence radius (docs example: `0.004`) |

> Defaults abhi documented nahi hain (`—`). Upar ki example values sirf usage examples hain, defaults nahi.

## fluid HTML Usage

```html
<section
  data-fx="fluid"
  data-fx-colors="#1e3a5f,#2d3748,#0284c7"
  data-fx-swirl="1.8"
  data-fx-dissipation="0.978"
  data-fx-radius="0.004"
  style="min-height: 100vh;"
></section>
```

## fluid Performance Note

`fluid`, `ink`, aur `aetheria` heavy Ping-Pong FBO effects hain. Ek hi view mein inhe saath chalane se bachein; `quality="medium"` ya `"low"` rakhein.
