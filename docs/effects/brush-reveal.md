---
id: effect-brush-reveal
title: brush-reveal — WebGL2 Dual-Image Cursor Brush Dissolve Effect
type: effect
category: webgl
tags: [brush-reveal, webgl2, ping-pong, fbo, dual-image, cursor-brush, reveal, dissolve, portrait, cutout, ai-prompts, hero]
related: [effects-catalog, effect-ink, effect-fluid, usage-html, usage-react]
---

# brush-reveal

## brush-reveal Kya Karta Hai

`brush-reveal` ek WebGL2 Ping-Pong FBO dual-image cursor reveal effect hai. Isme do pixel-aligned images hoti hain — ek default `baseImage` (jaise human portrait) aur ek hidden `revealImage` (jaise robotic/cybernetic version). User jab element par cursor ya finger brush karta hai, to organic FBM noise edge ke saath `baseImage` locally dissolve hoti hai aur neeche ki `revealImage` dikhti hai — aur thodi der baad brushed area smoothly wapas close (heal) ho jaata hai.

## brush-reveal Kaise Kaam Karta Hai (Under the Hood)

1. **Continuous Capsule Brush Mask (Ping-Pong FBO):** Feedback shader pointer ke previous aur current coordinates ke beech segment distance (`sdSegment`) draw karta hai taaki fast cursor swipe par bhi stroke mein gaps na aayein.
2. **Self-Healing Temporal Decay:** `dissipation` control karta hai ki reveal kitni der khula rahega before smoothly wapas `baseImage` mein close ho jaaye (default `0.985` ≈ 1.8–2.5 seconds).
3. **Organic Dissolve Frontier:** Display shader mask ke transition edge (`sin(m * PI)`) par 4-octave FBM noise + micro-grain lagata hai, jisse untouched skin aur solid center 100% crisp rehte hain aur sirf boundary par natural dissolve particles bante hain.
4. **Transparent Cutout & Aspect Fitting:** PNG/WebP alpha transparency preserve hoti hai aur `fit` (`'cover'` / `'contain'`) + `position` (`'center'` / `'top'` / `'bottom'`) automatic aspect-ratio scaling karte hain — isliye cutout portraits giant hero typography ke upar bina background box ke float kar sakte hain.

## brush-reveal Quick Facts

| | |
|---|---|
| **Effect name** | `brush-reveal` |
| **Type** | WebGL2 Dual-Texture Shader (Ping-Pong FBO) |
| **React component** | `<BrushReveal/>` |
| **Best for** | Hero portraits (Human ↔ Robot), product X-ray reveals, interactive agency banners |
| **Auto-pause** | Off-screen hone par auto-pause, OffscreenCanvas Web Worker supported |

## brush-reveal Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-base-image` | `baseImage` | `string` | `''` | Default dikhne wali image ka URL/path (`image` alias bhi supported hai) |
| `data-fx-reveal-image` | `revealImage` | `string` | `''` | Brush karne par dikhne wali hidden aligned image ka URL/path |
| `data-fx-radius` | `radius` | `number` | `0.13` | Brush radius (container height ke relative, e.g. `0.06`–`0.35`) |
| `data-fx-softness` | `softness` | `number` | `0.22` | Dissolve edge ki feather softness (`0.02`–`0.48`) |
| `data-fx-edge-noise` | `edgeNoise` | `number` | `0.38` | Brush boundary par organic dissolve/speckle noise strength (`0.0`–`0.85`) |
| `data-fx-edge-glow` | `edgeGlow` | `number` | `0.24` | Dissolve frontier par subtle luminous accent (`0` se disable) |
| `data-fx-dissipation` | `dissipation` | `number` | `0.985` | Reveal kitni der tikega (`0.90` = fast close, `0.985` = ~2s, `0.999` = almost permanent) |
| `data-fx-fit` | `fit` | `'cover' \| 'contain'` | `'cover'` | Aspect-ratio image fitting (`'contain'` hero cutouts ke liye best hai) |
| `data-fx-position` | `position` | `'center' \| 'top' \| 'bottom'` | `'center'` | Container ke andar image alignment (`'bottom'` hero portrait cutouts ke liye) |
| `data-fx-ambient` | `ambient` | `boolean` | `false` | `true` karne par idle state mein slow gentle ambient brush drift chalta hai |
| `data-fx-click-reveal` | `clickReveal` | `boolean` | `true` | Click/touch hold karne par brush radius `1.5x` expand hota hai |
| `data-fx-colors` | `colors` | `string \| string[]` | `['#ff6b2b', '#ffd166', '#ffffff']` | `edgeGlow` shimmer ke accent colors |
| `data-fx-bg-color` | `bgColor` | `string` | `'transparent'` | Solid backdrop color ya `'transparent'` (alpha cutouts ke liye) |
| `data-fx-speed` | `speed` | `number` | `1.0` | Decay & noise animation speed multiplier |
| `data-fx-quality` | `quality` | `'low' \| 'medium' \| 'high'` | `'medium'` | DPR aur Ping-Pong FBO resolution scale |

## brush-reveal HTML Usage

```html
<!-- Hero Cutout Portrait (Giant Text ke upar float karta hua) -->
<section style="position: relative; min-height: 100vh; background: #ff5500; overflow: hidden;">
  <h1 style="position: absolute; inset: 0; display: grid; place-items: center; font-size: 22vw; color: #fff; margin: 0;">
    ALLOY
  </h1>

  <div
    data-fx="brush-reveal"
    data-fx-base-image="/images/human-cutout.png"
    data-fx-reveal-image="/images/robot-cutout.png"
    data-fx-fit="contain"
    data-fx-position="bottom"
    data-fx-radius="0.14"
    data-fx-edge-noise="0.42"
    data-fx-dissipation="0.985"
    data-fx-quality="high"
    style="position: relative; z-index: 2; height: 100vh; width: 100%;"
  >
    <p style="position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); color: #fff;">
      Brush her face to reveal
    </p>
  </div>
</section>
```

## brush-reveal React Usage

```tsx
import { BrushReveal } from '@votax572002/fluxfx/react';

export function AlloyHero() {
  return (
    <div style={{ position: 'relative', minHeight: '100vh', background: '#ff5500' }}>
      <BrushReveal
        baseImage="/images/human-cutout.png"
        revealImage="/images/robot-cutout.png"
        fit="contain"
        position="bottom"
        radius={0.14}
        softness={0.22}
        edgeNoise={0.42}
        dissipation={0.985}
        edgeGlow={0.22}
        quality="high"
        style={{ height: '100vh', width: '100%', position: 'relative', zIndex: 2 }}
      >
        <span className="brush-hint">Brush her face to reveal</span>
      </BrushReveal>
    </div>
  );
}
```

## brush-reveal Ke Liye AI Image Prompts (Developers Guide)

`brush-reveal` tabhi realistic lagta hai jab `baseImage` aur `revealImage` **100% pixel-aligned** hon (eyes, nose, lips, head tilt, shoulders aur crop bilkul same coordinates par hone chahiye). Agar dono images alag-alag text prompts se generate ki gayi to face shift hoga aur effect toot jaayega.

**Golden Workflow:** Hamesha pehle **Step 1** se `baseImage` banayein, phir **us generated image ko Image-to-Image / Edit reference ke roop mein pass karke Step 2** se `revealImage` banayein.

### Step 1 Prompt: Base Image (Human Portrait)

Is prompt ko Flux / Midjourney / Gemini Imagen / GPT Image mein chalayein:

```text
Studio editorial portrait of a young woman from chest up, centered symmetrical front-facing pose, direct eye contact, neutral calm expression, wearing a sleek matte black fitted turtleneck, short slicked-back dark hair, clean soft frontal studio beauty lighting with subtle rim light, crisp sharp focus on eyes and skin texture, shot on 85mm lens f/4, isolated against a completely flat solid pure chroma green (#00FF00) background with zero shadows on backdrop, no props, no text, centered framing with generous headroom.
```

> **Tip:** Agar aapka AI tool direct transparent PNG export karta hai (e.g. GPT Image `background: transparent`), to chroma green ki jagah `"transparent background, isolated cutout"` likhein. Warna chroma `#00FF00` ya `#FF5500` background ko remove.bg / Photoshop se 1 click mein transparent PNG/WebP bana lein.

### Step 2 Prompt: Reveal Image (Image-to-Image / Edit Mode — Robot Twin)

Step 1 ki **same image ko input/reference image** ke roop mein upload karein aur ye exact edit prompt dein:

```text
Using the exact reference image, preserve the exact head position, camera angle, framing, eye coordinates, nose, lips, hair silhouette, and black turtleneck identically pixel-for-pixel. Transform only the visible skin on her face, forehead, neck, and ears into precision-machined matte light-grey ceramic and brushed silver titanium android plates with ultra-fine dark panel seams and micro-mechanical joints along the jawline and cheekbones. Replace the pupils and irises with soft warm white-gold glowing LED optical eyes, keeping the exact eye shape and gaze direction. Match the exact same frontal studio lighting and solid background color without shifting any proportions.
```

### Bonus Prompts: Dusre Creative Use Cases

1. **Product / Hardware X-Ray (Headphones, Watch, Sneaker, Camera):**
   - **Base Prompt:** `"Clean studio product photo of matte black wireless headphones, exact front-facing centered orthographic view, 85mm lens, flat solid white/transparent background, crisp studio lighting."`
   - **Edit / Reveal Prompt:** `"Using the exact reference image, keep the exact silhouette, proportions, and angle pixel-for-pixel. Make the outer shell cutaway/translucent to reveal precision copper coils, gold PCB circuitry, acoustic drivers, and silver internal screws in technical X-ray engineering style, matching the exact lighting and background."`

2. **Cyberpunk / Thermal / Wireframe Reveal:**
   - **Edit / Reveal Prompt:** `"Using the exact reference portrait, preserve the exact pose, facial alignment, and framing pixel-for-pixel. Convert the face and clothing into a glowing cyan-and-orange 3D topographic wireframe mesh over dark carbon surface, matching the exact eye and mouth positions."`

### Developer Alignment Checklist

- **Same Dimensions & Aspect Ratio:** Dono images (`baseImage` aur `revealImage`) exact same pixel resolution ki rakhein (e.g. `1024x1280` ya `1200x1500` WebP/PNG).
- **Alpha Cutout Check:** Hero text (`ALLOY` style) ke upar float karane ke liye dono files mein alpha channel transparent PNG/WebP export karein — background removal dono par same edge mask se karein taaki hair/shoulders par fringe na dikhe.
- **CORS Header:** Agar images alag CDN domain par host hain, to CDN par `Access-Control-Allow-Origin: *` enable rakhein kyunki WebGL2 `texImage2D` cross-origin images ke liye CORS maangta hai.
