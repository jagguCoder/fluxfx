---
id: getting-started
title: Getting Started — Install, Setup, Pehla Effect
type: guide
tags: [install, setup, npm, build, dist, init, apply, cdn, script-tag]
related: [usage-html, usage-react, usage-nextjs, engine-api]
---

# Getting Started

Developer point of view se: library install kaise karni hai, aur pehla effect kaise chalana hai — bina internal engine gyaan ke.

## FluxFX Install / Build Kaise Karein

Local repo / monorepo ke andar kaam kar rahe hain ya built bundle (`dist/`) use kar rahe hain:

```bash
npm install
npm run build
```

- **React / Next.js project mein:** local path ya built package import karke components (`<Aurora/>`, `<Fluid/>`, `<Ink/>`, `<Aetheria/>`, `<LiquidMetal/>`, `<TiltCard/>`, `<Magnetic/>`) aur `useFX` hook use karein.
- **Vanilla HTML / WordPress / static site mein:** built script `dist/fluxfx.min.js` ko `<script>` tag se load karein — phir sirf `data-fx` attributes se kaam chalega.

## Setup: Ek HTML File Mein FluxFX Initialize Karna

Page ke saare `[data-fx]` elements ko auto-detect karke chalata hai:

```html
<script type="module">
  import { FluxFX } from '/src/index.ts';

  FluxFX.init();
</script>
```

## Setup: JS / TS Files Mein Manually (`FluxFX.apply`)

`apply` ek cleanup function return karta hai:

```ts
import { FluxFX } from './src/index';

const destroyEffect = FluxFX.apply('#my-hero', 'aurora', {
  speed: 1.2,
  quality: 'high',
  color1: '#4f46e5',
});

// Jab remove karna ho (e.g. React unmount ya modal close)
destroyEffect();
```

## Pehla Effect: Minimal HTML Example

```html
<section
  data-fx="aurora"
  data-fx-speed="1.1"
  style="min-height: 100vh;"
>
  <h1>Hello FluxFX</h1>
</section>
```

WebGL section ko `min-height` ya explicit height zaroor dein, warna canvas `0`/`1px` ka ban sakta hai.

## Aage Kahan Jaayein

- Saare effects ki list: `effects/_catalog.md`
- HTML attributes: `usage/html.md`
- React: `usage/react.md`
- Next.js: `usage/nextjs.md`
- Engine methods (`init`, `destroyAll`, `getStats`): `reference/engine-api.md`
