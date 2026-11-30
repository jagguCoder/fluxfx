---
id: effect-aurora
title: aurora — WebGL2 Aurora Ribbons Effect
type: effect
category: webgl
tags: [aurora, webgl2, shader, background, hero, ribbons, fbm-noise, cursor-reactive]
related: [effects-catalog, effect-liquid-metal, usage-html, usage-react]
---

# aurora

## aurora Kya Karta Hai

`aurora` container ke background mein smooth, organic aurora light ribbons render karta hai jo cursor movement par softly warp hoti hain. Technically ye FBM noise aur mouse-reactive ribbons wala aurora gradient shader hai.

## aurora Quick Facts

| | |
|---|---|
| **Effect name** | `aurora` |
| **Type** | WebGL2 Shader |
| **React component** | `<Aurora/>` |
| **Best for** | Hero sections, full-page backgrounds, banners |
| **Auto-pause** | Off-screen hone par auto-pause |

## aurora Options

| HTML Attribute | JS Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-speed` | `speed` | `number` | `1.0` | Animation ki speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | `'medium'` | Resolution scale (low: 0.75x, medium: 1x, high: 1.5x DPR) |
| `data-fx-color1` | `color1` | `string` (Hex) | `'#4f46e5'` | Primary ribbon color |
| `data-fx-color2` | `color2` | `string` (Hex) | `'#06b6d4'` | Secondary blend color |
| `data-fx-color3` | `color3` | `string` (Hex) | `'#ec4899'` | Highlight glow color |
| `data-fx-interactive` | `interactive` | `boolean` | `true` | Cursor warp effect on/off |

React mein `colors` (array) bhi accept hota hai (`color1..3` ke alternative ke taur par).

## aurora HTML Usage

```html
<section
  class="hero"
  data-fx="aurora"
  data-fx-speed="1.1"
  data-fx-quality="medium"
  data-fx-color1="#4f46e5"
  data-fx-color2="#06b6d4"
  data-fx-color3="#ec4899"
>
  <div class="hero-content">...</div>
</section>
```

## aurora JavaScript Usage

```ts
FluxFX.apply('.hero', 'aurora', {
  speed: 1.1,
  quality: 'medium',
  color1: '#4f46e5',
  color2: '#06b6d4',
  color3: '#ec4899',
  interactive: true,
});
```

## aurora Notes

- WebGL canvas `z-index: 0` par inject hota hai. Andar ke text/buttons ko `position: relative; z-index: 1;` zaroor dein.
- `data-fx-color1` likhein (`color-1` nahi), jab tak `Engine.ts` mein hyphen fix na lagaya ho.
- Container ko height dein (`min-height`), warna canvas `0`/`1px` ka ban sakta hai.
