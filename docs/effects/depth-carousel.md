---
id: effect-depth-carousel
title: depth-carousel — DOM 3D Perspective Character & Card Carousel
type: effect
category: dom
tags: [depth-carousel, dom, 3d, carousel, parallax, lookbook, showcase, zero-cpu, focus-mode]
related: [effects-catalog, effect-spotlight, effect-tilt-3d, usage-html, usage-react]
---

# depth-carousel

## depth-carousel Kya Karta Hai

`depth-carousel` ek zero-WebGL-context DOM 3D depth showcase plugin hai jo multiple character cutouts ya product cards ko perspective depth (`translate3d`, `scale`, `rotateY`, depth blur aur pointer parallax) ke saath curved stage par arrange karta hai. Center item par click karne (ya `focused: true` set karne) par active item smoothly left-center zoom hota hai aur baaki slides fade ho jaati hain — taaki right side mein `"Shop the Look"` ya detail panel khul sake.

## depth-carousel Kaise Optimized Rehta Hai

- **Zero-CPU Idle Sleep:** `Ticker` ke `isIdle()` hook ki wajah se jab carousel apni target position par settle ho jaata hai, CPU usage `0%` ho jaata hai.
- **No WebGL Context:** Yeh pure CSS 3D GPU transforms use karta hai, isliye peeche chal rahe `<Spotlight/>` ya `<Aurora/>` ke saath sirf 1 WebGL context mein poora experience chalta hai.

## depth-carousel Quick Facts

| | |
|---|---|
| **Effect name** | `depth-carousel` |
| **Type** | DOM 3D Transform + Pointer Parallax (`isIdle` auto-sleep) |
| **React component** | `<DepthCarousel/>` |
| **Best for** | Anime/fashion lookbooks, 3D character selectors, product showcases |
| **Events** | Dispatches `fluxfx:change` (`detail: { index, focused, element }`) |

## depth-carousel Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-active-index` | `activeIndex` | `number` | `0` | Centered foreground slide ka index |
| `data-fx-focused` | `focused` | `boolean` | `false` | `true` karne par active slide left-center zoom hoti hai aur baaki fade |
| `data-fx-wrap` | `wrap` | `boolean` | `true` | Last slide ke baad seamlessly first slide par wrap karein |
| `data-fx-click-to-focus` | `clickToFocus` | `boolean` | `true` | Active centered slide par click karne se focus mode toggle ho |
| `data-fx-spread` | `spread` | `number` | `25` | Har step par horizontal spacing (`%`) |
| `data-fx-depth-scale` | `depthScale` | `number` | `0.22` | Center se door jaane par har step ka scale drop |
| `data-fx-curve` | `curve` | `number` | `10` | Side slides par Y-axis 3D curve angle (degrees) |
| `data-fx-parallax` | `parallax` | `boolean \| number` | `18` | Depth-aware mouse parallax shift (`px`, ya `false` se off) |
| `data-fx-focus-offset-x` | `focusOffsetX` | `number` | `-15` | Focus mode mein active slide ka horizontal shift (`%`) |
| `data-fx-focus-scale` | `focusScale` | `number` | `1.07` | Focus mode mein active slide ka scale multiplier |
| `data-fx-perspective` | `perspective` | `number` | `1100` | Container CSS 3D perspective (`px`) |

## depth-carousel HTML Usage

```html
<div
  id="stage"
  data-fx="depth-carousel"
  data-fx-active-index="1"
  data-fx-spread="26"
  data-fx-parallax="20"
  style="display: grid; place-items: center; height: 80vh;"
>
  <div data-fx-slide style="grid-area: 1 / 1;"><img src="/char-1.webp" alt="Shadow" /></div>
  <div data-fx-slide style="grid-area: 1 / 1;"><img src="/char-2.webp" alt="Sakura" /></div>
  <div data-fx-slide style="grid-area: 1 / 1;"><img src="/char-3.webp" alt="Ace" /></div>
</div>

<script>
  document.getElementById('stage').addEventListener('fluxfx:change', (e) => {
    console.log('Active slide:', e.detail.index, 'Focused:', e.detail.focused);
  });
</script>
```

## depth-carousel React Usage

```tsx
import { useState } from 'react';
import { Spotlight, DepthCarousel } from '@votax572002/fluxfx/react';

export function Lookbook({ characters }: { characters: Array<{ name: string; img: string; colors: string[] }> }) {
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(false);

  return (
    <Spotlight colors={characters[index].colors} spotPosition={focused ? 'left' : 'center'}>
      <DepthCarousel
        activeIndex={index}
        focused={focused}
        onSlideChange={(d) => {
          setIndex(d.index);
          setFocused(d.focused);
        }}
        style={{ display: 'grid', placeItems: 'center', height: '100vh' }}
      >
        {characters.map((c) => (
          <div key={c.name} data-fx-slide style={{ gridArea: '1 / 1' }}>
            <img src={c.img} alt={c.name} />
          </div>
        ))}
      </DepthCarousel>
    </Spotlight>
  );
}
```
