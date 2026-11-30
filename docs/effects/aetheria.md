---
id: effect-aetheria
title: aetheria — WebGL2 Ink Absorption / Glow Effect
type: effect
category: webgl
tags: [aetheria, webgl2, ping-pong, fbo, beer-lambert, absorption, light-mode, dark-mode, bg-color, ink-ribbons]
related: [effects-catalog, effect-ink, effect-fluid, usage-html, usage-react, usage-nextjs]
---

# aetheria

## aetheria Kya Karta Hai

`aetheria` light backdrop par real ink absorption aur dark backdrop par glowing ink ribbons dikhata hai, saath mein smooth ambient motion. Technically: ambient curving ink ribbons + Beer-Lambert light absorption (light backdrop) ya luminous glow (dark backdrop). Light/dark mode backdrop color se auto-detect hota hai.

## aetheria Quick Facts

| | |
|---|---|
| **Effect name** | `aetheria` |
| **Type** | WebGL2 Shader (Ping-Pong FBO) |
| **React component** | `<Aetheria/>` |
| **Best for** | Light/cream ya dark hero sections jahan natural ink-in-water look chahiye |
| **Auto-pause** | Off-screen hone par auto-pause |

## aetheria Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-speed` | `speed` | `number` | — | Animation speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | — | DPR aur FBO resolution scale |
| `data-fx-colors` | `colors` | comma-separated colors / array | — | Ink pigment colors |
| `data-fx-bg-color` | `bgColor` | color string | — | Water/backdrop ka base color (light/dark mode auto-detect) |
| `data-fx-light-mode` | `lightMode` | — | — | Light/dark rendering mode (kebab-case rule se HTML attribute) |
| `data-fx-absorption-gain` | `absorptionGain` | `number` | — | Light absorption strength (kebab-case rule se HTML attribute) |
| `data-fx-curl` | `curl` | `number` | — | Curl strength (docs example: `1.85`) |
| `data-fx-dissipation` | `dissipation` | `number` | — | Fade speed |
| `data-fx-radius` | `radius` | `number` | — | Cursor influence radius |

> Defaults abhi documented nahi hain (`—`). `lightMode` aur `absorptionGain` ka exact type/range docs mein nahi diya gaya.

## aetheria HTML Usage

```html
<!-- Aetheria light water with custom pigments -->
<section
  data-fx="aetheria"
  data-fx-bg-color="white"
  data-fx-colors="black,blue,green"
  data-fx-curl="1.85"
  style="min-height: 100vh;"
></section>
```

## aetheria React Usage

```tsx
<Aetheria
  bgColor="#f5f3ee"
  colors={['#1e3a5f', '#2d3748', '#0284c7']}
  curl={1.85}
  dissipation={0.978}
  quality="medium"
  style={{ minHeight: '100vh', color: '#141821' }}
>
  <h1>Aetheria Hero</h1>
</Aetheria>
```

## aetheria Dark Backdrop Example

Dark backdrop par glowing ink ribbons aate hain:

```tsx
<Aetheria
  bgColor="#060913"
  colors={['#38bdf8', '#6366f1', '#22d3ee']}
  style={{ minHeight: '100vh', color: '#f8fafc' }}
>
  <h1>Dark Hero</h1>
</Aetheria>
```
