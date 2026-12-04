---
id: effect-prism-3d
title: prism-3d — WebGL2 3D Raymarched Sculpture Effect
type: effect
category: webgl
tags: [prism-3d, 3d, raymarching, sdf, webgl2, shader, sculpture, glass, chrome, cursor-reactive]
related: [effects-catalog, effect-liquid-metal, usage-html, usage-react]
---

# prism-3d

## prism-3d Kya Karta Hai

`prism-3d` ek zero-dependency WebGL2 3D raymarched SDF effect hai jo orbiting satellites ke saath morphing 3D prism, torus, ya orb sculpture render karta hai. Cursor move karne par 3D camera orbit tilt hota hai aur click/hold par camera softly zoom in karta hai.

## prism-3d Kaise Kaam Karta Hai (Under the Hood)

1. **Signed Distance Field (SDF) Raymarching:** Fragment shader har pixel se 3D ray cast karta hai aur `mapScene()` ke zariye `sdOctahedron`, `sdTorus`, ya `sdSphere` ko orbiting satellite spheres ke saath polynomial smooth-min (`smin`) se blend karta hai.
2. **Quality-Adaptive Step Budget:** `uQuality` ke hisaab se raymarch iterations (`32` low, `48` medium, `72` high) aur ambient occlusion taps (`2` / `3` / `4`) scale hote hain.
3. **3-Point Studio Lighting & Iridescence:** Surface hit hone par analytical SDF normal (`calcNormal`) nikal kar key/fill/rim diffuse, `gloss`-controlled specular highlights, Fresnel rim glow, aur volumetric aura compute hota hai.
4. **Engine Integration:** `createWebGLEffect` ke through `WebGLQuad` par chalta hai, isliye OffscreenCanvas Web Worker, `DynamicResolution`, `PerformanceGuard`, `theme` auto-adaptation, aur `layer="overlay"` transparent blending automatically milti hai.

## prism-3d Quick Facts

| | |
|---|---|
| **Effect name** | `prism-3d` |
| **Type** | WebGL2 3D Raymarched Shader |
| **React component** | `<Prism3D/>` |
| **Best for** | Hero sections, 3D product showcases, interactive dark/light canvases |
| **Auto-pause** | Off-screen hone par auto-pause |

## prism-3d Options

| HTML Attribute | JS Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-shape` | `shape` | `'prism' \| 'torus' \| 'orb'` | `'prism'` | 3D SDF sculpture geometry preset |
| `data-fx-depth` | `depth` | `number` | `1.0` | Camera zoom / 3D scale (`0.45`–`2.2`) |
| `data-fx-gloss` | `gloss` | `number` | `1.0` | Specular & iridescent gloss intensity |
| `data-fx-distortion` | `distortion` | `number` | `0.35` | 3D surface twist & displacement strength |
| `data-fx-speed` | `speed` | `number` | `1.0` | 3D rotation & morph speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | `'medium'` | Raymarch step count & AO taps (`32` / `48` / `72`) |
| `data-fx-colors` | `colors` | `string \| string[]` | `['#6366f1', '#06b6d4', '#f472b6']` | 3-stop iridescent palette |
| `data-fx-bg-color` | `bgColor` | `string` | `'#070a16'` / auto theme | Backdrop color ya `'transparent'` |
| `data-fx-interactive` | `interactive` | `boolean` | `true` | Cursor 3D camera orbit & click zoom on/off |

## prism-3d HTML Usage

```html
<section
  class="hero"
  data-fx="prism-3d"
  data-fx-shape="prism"
  data-fx-depth="1.1"
  data-fx-gloss="1.2"
  data-fx-distortion="0.35"
>
  <div class="hero-content">...</div>
</section>
```

## prism-3d React Usage

```tsx
import { Prism3D } from '@votax572002/fluxfx/react';

export function Hero() {
  return (
    <Prism3D shape="torus" depth={1.1} gloss={1.2} quality="high">
      <h1>3D Hero</h1>
    </Prism3D>
  );
}
```
