---
id: effect-motion-scrub
title: motion-scrub — Cursor & Scroll Optimized Video / Sprite Frame Scrubbing Effect
type: effect
category: dom
tags: [motion-scrub, video-scrub, sprite-sheet, cursor-tracking, scroll-scrub, character-hero, atlas-cache, imagebitmap, ai-prompts, google-flow, higgsfield]
related: [effects-catalog, effect-scroll-path, effect-brush-reveal, effect-depth-carousel, usage-html, usage-react]
---

# motion-scrub

## motion-scrub Kya Karta Hai

`motion-scrub` ek ultra-optimized cursor-tracking aur scroll-scrubbing effect hai jo aapke AI-generated character videos (e.g. [Google Flow](https://labs.google/fx) ya [Higgsfield](https://higgsfield.ai) se bane `.mp4`/`.webm`), sprite sheets, ya image frame sequences ko pointer movement ya page scroll ke saath **bilkul buttery-smooth 60–120 FPS** par scrub karta hai.

Jaise hi user screen par cursor left-to-right ghumata hai (ya page scroll karta hai), character ki eyes, head, ya object smoothly us direction mein track karta hai — aur jab cursor rukta hai ya viewport se bahar jaata hai, character smoothly apni center (`idlePosition`) pose par wapas aa jaata hai.

## Engine Optimization (MP4 Seek Lag Kyun Nahi Aata)

Normal `<video>.currentTime = ...` scrubbing har mouse move par browser video decoder ko heavy keyframe seeks force karti hai, jisse lag aur frame-freeze hota hai. `FluxEngine` isko automatically solve karta hai:

1. **Auto Frame Atlas Cache (`mode="auto"` / `"atlas"`):** Background mein `videoSrc` ke evenly-spaced frames (`frameCount`, default `48`) ko hardware-accelerated `ImageBitmap` cache mein extract karta hai (memory-safe `maxCacheWidth` cap ke saath). Ek baar cache ready hone par `<video>` decoder release ho jaata hai aur har cursor movement `< 0.2ms` mein `<canvas>` par exact frame draw karta hai.
2. **Instant Preview + CORS Fallback:** Jab tak atlas background mein decode hota hai, resting `idlePosition` frame turant dikhta hai. Agar kisi external CDN par CORS headers nahi hain, to engine bina crash hue automatically seek-queued `<video>` scrub mode par switch ho jaata hai.
3. **One-Time Chroma Keying (`chromaKey`):** Agar aapke AI video ke peeche solid `#00FF00` green screen ya `#FFFFFF` white studio backdrop hai, to `chromaKey` atlas build karte waqt **sirf ek baar** background strip kar deta hai — runtime par `0%` extra GPU/CPU cost!
4. **Zero-CPU Idle Sleep (`isIdle`):** Jab pointer ruk jaata hai aur exponential damping target frame par settle ho jaati hai, `FluxEngine` ticker loop ko sleep mode (`0%` CPU) par daal deta hai.

## motion-scrub Quick Facts

| | |
|---|---|
| **Effect name** | `motion-scrub` |
| **Type** | DOM / Canvas Frame-Atlas & Video Scrubber (`isIdle` auto-sleep) |
| **React component** | `<MotionScrub/>` |
| **Best for** | Cursor-tracking 3D avatars, mascot heroes, product 360° turntables, scroll-driven character scenes |
| **Events** | Dispatches `fluxfx:scrub` (`detail: { progress, frame, totalFrames, ready, mode }`) |

## motion-scrub Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-video-src` | `videoSrc` | `string` | `''` | Developer ka `.mp4` / `.webm` video URL (`src` alias bhi supported) |
| `data-fx-sprite-src` | `spriteSrc` | `string` | `''` | Horizontal ya grid sprite sheet image ka URL |
| `data-fx-frames` | `frames` | `string \| string[]` | `[]` | Comma-separated ya array of individual frame image URLs |
| `data-fx-poster` | `poster` | `string` | `''` | Instant placeholder image jab tak media load ho |
| `data-fx-cols` | `cols` | `number` | `1` | Sprite sheet mein columns ki ginti |
| `data-fx-rows` | `rows` | `number` | `1` | Sprite sheet mein rows ki ginti |
| `data-fx-frame-count` | `frameCount` | `number` | `48` | Video se extract hone wale frames (ya sprite ke total frames) |
| `data-fx-mode` | `mode` | `'auto' \| 'atlas' \| 'video' \| 'sprite'` | `'auto'` | Engine optimization mode (`'auto'` best performance deta hai) |
| `data-fx-trigger` | `trigger` | `'cursor' \| 'scroll' \| 'both'` | `'cursor'` | Scrubbing driver: mouse cursor, page scroll, ya dono |
| `data-fx-axis` | `axis` | `'x' \| 'y' \| 'xy'` | `'x'` | Pointer tracking axis (`'x'` left-right look ke liye) |
| `data-fx-track-target` | `trackTarget` | `'window' \| 'element'` | `'window'` | Poore viewport mein cursor track karein (`'window'`) ya sirf box ke andar (`'element'`) |
| `data-fx-sensitivity` | `sensitivity` | `number` | `1.0` | Cursor/scroll sensitivity (`> 1` jaldi edge tak pahunchta hai) |
| `data-fx-damping` | `damping` | `number` | `10` | Exponential smoothing speed (`4` = dreamy slow, `14` = snappy) |
| `data-fx-idle-position` | `idlePosition` | `number` | `0.5` | Resting frame position (`0` = start, `0.5` = center looking straight, `1` = end) |
| `data-fx-idle-timeout` | `idleTimeout` | `number` | `1800` | Cursor rukne ke kitne `ms` baad wapas `idlePosition` par aaye (`0` = disable) |
| `data-fx-return-to-idle` | `returnToIdle` | `boolean` | `true` | Pointer leave / timeout par smoothly center pose par return ho |
| `data-fx-invert` | `invert` | `boolean` | `false` | Scrub direction reverse karein (agar video right-to-left shoot hua ho) |
| `data-fx-fit` | `fit` | `'contain' \| 'cover'` | `'contain'` | Aspect-ratio fitting mode |
| `data-fx-position` | `position` | `'center' \| 'top' \| 'bottom'` | `'center'` | Container ke andar vertical alignment (`'bottom'` portrait heroes ke liye) |
| `data-fx-start-offset` | `startOffset` | `number` | `0` | Video ke shuru ke dead seconds trim karne ke liye |
| `data-fx-end-offset` | `endOffset` | `number` | `0` | Video ke aakhir ke dead seconds trim karne ke liye |
| `data-fx-chroma-key` | `chromaKey` | `string` | `''` | Solid backdrop strip karne ke liye hex (`'#00ff00'`, `'#ffffff'`, ya `'auto'`) |
| `data-fx-chroma-tolerance` | `chromaTolerance` | `number` | `0.14` | Chroma key color match tolerance (`0.01`–`0.6`) |
| `data-fx-chroma-softness` | `chromaSoftness` | `number` | `0.08` | Chroma key edge feather softness (`0.0`–`0.4`) |
| `data-fx-max-cache-width` | `maxCacheWidth` | `number` | `720` | Atlas frames ki maximum cached width (`px`) RAM bachane ke liye |
| `data-fx-blend-mode` | `blendMode` | `string` | `'normal'` | CSS `mix-blend-mode` (e.g. `'multiply'` white backdrop ke liye) |

## motion-scrub HTML Usage

```html
<!-- Cursor-Tracking Character Hero -->
<section style="position: relative; min-height: 100vh; background: #ff7a00; overflow: hidden;">
  <div
    data-fx="motion-scrub"
    data-fx-video-src="/videos/character-look-sweep.mp4"
    data-fx-poster="/images/character-center.png"
    data-fx-frame-count="48"
    data-fx-axis="x"
    data-fx-idle-position="0.5"
    data-fx-damping="11"
    data-fx-fit="contain"
    data-fx-position="bottom"
    data-fx-chroma-key="#00ff00"
    style="position: absolute; inset: 0; pointer-events: none;"
  ></div>

  <div style="position: relative; z-index: 2;">
    <h1>I've Got My Eye On You</h1>
  </div>
</section>
```

## motion-scrub React Usage

```tsx
'use client';

import { MotionScrub } from '@votax572002/fluxfx/react';

export function AvatarHero() {
  return (
    <section className="relative min-h-screen overflow-hidden bg-[#f4f1ea]">
      <MotionScrub
        videoSrc="/videos/avatar-looking.mp4"
        poster="/images/avatar-center.webp"
        frameCount={60}
        trigger="cursor"
        axis="x"
        trackTarget="window"
        idlePosition={0.5}
        damping={10}
        fit="contain"
        position="bottom"
        style={{ position: 'absolute', inset: 0 }}
      />
      <div className="relative z-10 p-12">
        <h1>Hi, I build interactive products.</h1>
      </div>
    </section>
  );
}
```

---

## Universal AI Prompts Guide (Developers Ke Liye)

Developer apna **model, character, mascot, ya product image** khud dega — neeche diye **2-Step Universal Prompts** follow karke koi bhi developer pehle har movement ki aligned images banwayega aur phir [Google Flow](https://labs.google/fx) / [Higgsfield](https://higgsfield.ai) se ek smooth continuous video generate karwayega jise FluxFX engine optimal speed par scrub karega.

### Step 1: Universal Image Prompts (Har Movement Ke Keyframes Banane Ke Liye)

Apne AI Image tool (**ChatGPT Image / Gemini Imagen / Midjourney / Flux**) mein apni **model/character reference photo upload karein** aur pehle consistent center base image, phir har movement ke keyframes generate karein:

#### 1A. Center Base Image Prompt (Anchor Pose)

```text
Using the uploaded reference subject, create a clean studio medium-portrait of the exact same character/subject facing dead-center directly toward the camera. Maintain 100% consistent identity, outfit, proportions, and colors. Pose: relaxed symmetrical front-facing posture, hands/arms resting calmly at the lower edge (or behind a clean desk/laptop if applicable), looking straight at the lens. Camera: locked tripod eye-level 85mm lens, generous margin around head and shoulders. Lighting: even, soft, shadowless frontal studio lighting with constant brightness across the entire frame. Background: completely flat, uniform solid [CHOOSE: #FFFFFF pure white OR #00FF00 chroma green OR exact #HEX brand color] with zero gradients, zero shadows, zero props, and zero text.
```

#### 1B. Har Movement Ke Keyframe Prompts (Image-to-Image from Step 1A)

Step 1A ki generated image ko **input/reference** dein aur ye prompts alag-alag movement frames generate karne ke liye chalayein:

- **Frame 1 — Far Left Look:**
```text
Using the exact reference image pixel-for-pixel, keep the camera, zoom, lighting brightness, solid background color, torso, shoulders, and hands 100% locked and identical. Only rotate the character's head ~35 degrees smoothly toward the LEFT side of the image frame and shift the eyes to look attentively toward the far left edge. Zero camera movement, zero background shift, zero lighting change.
```

- **Frame 2 — Slight Left Look:**
```text
Using the exact reference image pixel-for-pixel, keep the camera, zoom, lighting brightness, solid background color, torso, shoulders, and hands 100% locked and identical. Only turn the character's head ~15 degrees gently toward the LEFT and shift eyes toward the mid-left. Exact same proportions and lighting.
```

- **Frame 3 — Dead Center (Anchor):** Step 1A image hi aapka exact `0.5` center frame hai.

- **Frame 4 — Slight Right Look:**
```text
Using the exact reference image pixel-for-pixel, keep the camera, zoom, lighting brightness, solid background color, torso, shoulders, and hands 100% locked and identical. Only turn the character's head ~15 degrees gently toward the RIGHT and shift eyes toward the mid-right. Exact same proportions and lighting.
```

- **Frame 5 — Far Right Look:**
```text
Using the exact reference image pixel-for-pixel, keep the camera, zoom, lighting brightness, solid background color, torso, shoulders, and hands 100% locked and identical. Only rotate the character's head ~35 degrees smoothly toward the RIGHT side of the image frame and shift the eyes to look attentively toward the far right edge. Zero camera movement, zero background shift, zero lighting change.
```

---

### Step 2: Universal [Google Flow](https://labs.google/fx) (Veo) / [Higgsfield](https://higgsfield.ai) Video Prompt

Ab **[Google Flow](https://labs.google/fx)** (Frames-to-Video / Ingredients mode) ya **[Higgsfield](https://higgsfield.ai)** mein **Frame 1 (Far Left)** ko start frame aur **Frame 5 (Far Right)** ko end frame (ya Frame 1 → Frame 3 → Frame 5 multi-keyframe sequence) daalein aur ye **Universal Video Prompt** paste karein:

```text
Smooth continuous 5-second studio animation with a 100% locked tripod camera, zero zoom, zero camera pan, and zero scene cuts. Starting from the character looking to the far left, the character smoothly and continuously rotates their head and eyes at a steady, constant linear pace across the center (briefly making calm eye contact with the camera at the exact midpoint) and finishes looking smoothly toward the far right. Include one natural micro-blink near the center. Torso, shoulders, hands, outfit, and framing stay completely stationary. Studio lighting intensity and background color remain 100% constant across the entire clip with zero flicker, zero brightness shift on the cheeks, and zero morphing artifacts. Flat uniform solid background stays completely static.
```

#### Bonus Universal Presets (Copy-Paste Ready)

1. **Product 360° Turntable (Sneaker / Watch / Headphones):**
   - **Image Prompt:** `"Studio product photo on flat #FFFFFF background, orthographic centered framing, even shadowless lighting. Generate 5 frames: 0deg front, 45deg left, 90deg profile, 45deg right, 180deg back."`
   - **Flow Video Prompt:** `"Locked tripod studio camera, zero zoom, zero cuts. Smooth constant-velocity 180-degree turntable rotation of the product from left angle through dead-center to right angle. Constant studio softbox lighting, pure static flat background, zero flicker."`

2. **2D Illustrated Scroll Character (`trigger="scroll"`):**
   - **Image Prompt:** `"Clean 2D flat vector editorial illustration on pure #FFFFFF background, full character silhouette centered, consistent line weight."`
   - **Flow Video Prompt:** `"Locked 2D orthographic frame, zero camera motion. Character smoothly transitions from idle standing sketch pose to raising a pencil and pointing forward at a steady linear pace. Flat white background remains 100% static."`

### Developer Quality Checklist (Best Results Ke Liye)

- **Linear Motion = Accurate Cursor Tracking:** Video mein head turn constant speed par hona chahiye taaki `progress = 0.5` par character bilkul seedha camera ki taraf dekhe.
- **No Lighting Flicker:** Agar video ke beech mein ek side zyada bright lagti hai, prompt mein `"even frontal lighting, zero directional brightness shift"` add karein.
- **Transparent Cutout vs Matching Bg:** Ya to page background ko video ke solid background se exact match karein, ya `chromaKey="#00ff00"` pass karein taaki `FluxEngine` background automatically remove kar de.
- **CORS Header:** Agar `.mp4` external CDN par host hai, to `Access-Control-Allow-Origin: *` enable rakhein taaki `FluxEngine` instant `ImageBitmap` atlas cache bana sake (warna automatically `<video>` scrub fallback chalega).
