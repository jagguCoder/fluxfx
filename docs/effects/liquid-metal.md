---
id: effect-liquid-metal
title: liquid-metal — WebGL2 Liquid Chrome Effect
type: effect
category: webgl
tags: [liquid-metal, webgl2, shader, chrome, metallic, specular, fresnel, ripple, dark-ui]
related: [effects-catalog, effect-aurora, effect-tilt-3d, usage-html]
---

# liquid-metal

## liquid-metal Kya Karta Hai

`liquid-metal` molten liquid chrome surface banata hai jisme real-time specular lighting aur cursor ke neeche metallic ripples bante hain. Technically ye procedural surface field ke saath specular + Fresnel liquid metal reflections wala shader hai.

## liquid-metal Quick Facts

| | |
|---|---|
| **Effect name** | `liquid-metal` |
| **Type** | WebGL2 Shader (Background) |
| **React component** | `<LiquidMetal/>` |
| **Best for** | Dark sections, interactive chrome surfaces, cards |
| **Auto-pause** | Off-screen hone par auto-pause |

## liquid-metal Options

| HTML Attribute | JS Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-speed` | `speed` | `number` | `1.0` | Liquid flow ki speed |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | `'medium'` | Render resolution cap (`low` mobile ke liye best hai) |
| `data-fx-color1` | `color1` | `string` (Hex) | `'#18181b'` | Deep shadow / base metal tone |
| `data-fx-color2` | `color2` | `string` (Hex) | `'#94a3b8'` | Mid-tone chrome surface |
| `data-fx-color3` | `color3` | `string` (Hex) | `'#38bdf8'` | Specular shine aur edge Fresnel tint |
| `data-fx-interactive` | `interactive` | `boolean` | `true` | Mouse hover ripple effect on/off |

React mein `colors` (array) bhi accept hota hai.

## liquid-metal HTML Usage

```html
<section
  class="chrome-banner"
  data-fx="liquid-metal"
  data-fx-speed="0.9"
  data-fx-quality="medium"
  data-fx-color1="#0f172a"
  data-fx-color2="#94a3b8"
  data-fx-color3="#38bdf8"
>
  <div class="content">...</div>
</section>
```

## liquid-metal JavaScript Usage

```ts
FluxFX.apply('.chrome-banner', 'liquid-metal', {
  speed: 0.9,
  color1: '#0f172a',
  color2: '#94a3b8',
  color3: '#38bdf8',
});
```

## liquid-metal Combine Karna

`liquid-metal` ko DOM effect `tilt-3d` ke saath ek hi element par laga sakte hain: `data-fx="liquid-metal tilt-3d"` — ek liquid chrome 3D card ban jaata hai.
