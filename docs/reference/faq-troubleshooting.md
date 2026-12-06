---
id: faq
title: FAQ & Troubleshooting — Aam Sawaal aur Problems
type: faq
tags: [faq, troubleshooting, canvas, height, z-index, hyphen, color1, combine, performance, nextjs-error, cleanup]
related: [usage-html, usage-nextjs, engine-api, overview]
---

# FAQ & Troubleshooting

## Canvas dikh nahi raha ya 0px / 1px ka hai. Kya karein?

WebGL section ki height `0` na rakhein. Container ko `min-height` (jaise `min-height: 100vh`) ya explicit height dein, warna canvas `0`/`1px` ka ban sakta hai.

## Mera text / button effect ke peeche chhup gaya.

WebGL canvas `z-index: 0` par inject hota hai. Andar ke text/buttons ko `position: relative; z-index: 1;` dein.

## `data-fx-color-1` kaam nahi kar raha.

`data-fx-color1` likhein (hyphen ke bina), `color-1` nahi — jab tak `Engine.ts` mein hyphen fix na lagaya ho. Dusre options (jaise `maxTilt`) kebab-case mein hi likhte hain: `data-fx-max-tilt`.

## `tilt-3d` aur `magnetic` ek element par laga diya, ajeeb behave kar raha hai.

Dono direct CSS `transform` overwrite karte hain, isliye ek hi element par nahi lagte. Parent mein `magnetic`, child mein `tilt-3d` lagayein. Dekho `reference/engine-api.md`.

## Kya WebGL aur DOM effect ek element par combine ho sakte hain?

Haan. Jaise `data-fx="liquid-metal tilt-3d"`. Sirf `tilt-3d` + `magnetic` ek element par combine nahi hote.

## Next.js mein error aa raha hai (window / document is not defined).

FluxFX browser APIs use karta hai, isliye jis component mein FX component ya `useFX` hai uske top par `'use client';` likhein. Dekho `usage/nextjs.md`.

## Effect remove / cleanup kaise karein?

HTML `data-fx` mein cleanup engine khud handle karta hai. Manually `FluxFX.apply()` use kiya ho toh uska return kiya hua cleanup function call karein. Saare effects ek saath hatane ke liye `FluxFX.destroyAll()`.

## React StrictMode mein duplicate canvas banega?

Nahi. Components aur `useFX` hook StrictMode safe hain; double mount par duplicate canvas nahi banta aur unmount par cleanup apne aap hota hai.

## Page slow / mobile par battery drain ho rahi hai.

- `quality="low"` ya `"medium"` rakhein (`low` mobile ke liye best hai).
- Ek hi view mein bohot saare heavy shaders (`fluid` + `ink` + `aetheria`) saath na chalayein.
- Off-screen effects apne aap pause hote hain.
- Text-heavy / reading-heavy sections ke peeche WebGL effect na lagayein.

## Dynamic content (modal, route change) mein naye `[data-fx]` elements ko kaise initialize karein?

`FluxFX.init(containerEl)` call karein.

## Kitne effects available hain?

16: 8 WebGL effects aur 8 DOM effects. DOM list mein `pendulum` bhi hai. Saare naam aur props ke liye `effects/_catalog.md` dekho.

## Colors kaun se formats mein de sakte hain?

Named CSS colors (`red`, `white`), `#hex`, `rgb()`, `hsl()` — engine `toHexColor` se normalize karta hai.
