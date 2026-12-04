---
id: effect-spotlight
title: spotlight — WebGL2 Studio Cyclorama Spotlight Backdrop
type: effect
category: webgl
tags: [spotlight, webgl2, studio, cyclorama, halo, lookbook, hero, cursor-reactive, palette-tween]
related: [effects-catalog, effect-depth-carousel, effect-aurora, usage-html, usage-react]
---

# spotlight

## spotlight Kya Karta Hai

`spotlight` ek lightweight WebGL2 studio cyclorama backdrop shader hai jo character showcases, product lookbooks, aur hero stages ke peeche volumetric radial spotlight halo, studio floor gradient, aur fine anti-banding film grain render karta hai. Character ya slide switch hone par `FluxFX.update()` ya `<Spotlight colors={...}/>` context recreate kiye bina smoothly naye color palette par tween hota hai.

## spotlight Quick Facts

| | |
|---|---|
| **Effect name** | `spotlight` |
| **Type** | WebGL2 Studio Backdrop Shader |
| **React component** | `<Spotlight/>` |
| **Best for** | Character lookbooks (`depth-carousel` ke saath), product launches, editorial hero stages |
| **Auto-pause** | Off-screen hone par auto-pause, OffscreenCanvas Web Worker supported |

## spotlight Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-colors` | `colors` | `string \| string[]` | `['#14161a', '#4b5563', '#f8fafc']` | `[baseTint, midWash, coreHalo]` studio spotlight colors |
| `data-fx-bg-color` | `bgColor` | `string` | auto theme | Explicit solid backdrop color ya `'transparent'` |
| `data-fx-spot-radius` | `spotRadius` | `number` | `0.62` | Spotlight glow radius (`0.18`–`1.45`) |
| `data-fx-spot-intensity` | `spotIntensity` | `number` | `1.0` | Spotlight brightness multiplier (`0.0`–`2.5`) |
| `data-fx-spot-position` | `spotPosition` | `'center' \| 'left' \| 'right' \| [number, number]` | `'center'` | Spotlight center origin (`'left'` detail drawer layout ke liye useful hai) |
| `data-fx-speed` | `speed` | `number` | `1.0` | Subtle breathing & grain motion speed |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | `'medium'` | DPR scale |

## spotlight HTML Usage

```html
<section
  data-fx="spotlight"
  data-fx-colors="#121316,#3f4652,#f8fafc"
  data-fx-spot-radius="0.65"
  data-fx-spot-intensity="1.1"
  style="min-height: 100vh;"
></section>
```

## spotlight React Usage

```tsx
import { Spotlight } from '@votax572002/fluxfx/react';

export function LookbookBackdrop({ colors, focused }: { colors: string[]; focused: boolean }) {
  return (
    <Spotlight
      colors={colors}
      spotPosition={focused ? 'left' : 'center'}
      spotRadius={0.68}
      style={{ minHeight: '100vh' }}
    >
      {/* DepthCarousel + UI */}
    </Spotlight>
  );
}
```
