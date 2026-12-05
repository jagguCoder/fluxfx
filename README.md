# FluxFX

FluxFX is a browser animation engine with **8 WebGL2 effects** and **5 DOM effects**. Use it from plain HTML, React, Next.js, or Astro to add interactive shader visuals and interface motion.

- **WebGL2 effects:** Aurora, Liquid Metal, Fluid, Ink, Aetheria, Prism 3D, Brush Reveal, Spotlight
- **DOM effects:** Tilt 3D, Magnetic, Depth Carousel, Motion Scrub, Scroll Path
- **Integrations:** HTML attributes, JavaScript API, React components and `useFX`
- **Lifecycle features:** cleanup helpers, viewport pausing, reduced-motion support, adaptive rendering controls

FluxFX is an animation engine. It does not provide AI models or AI APIs.

## Documentation

**Full guides, effect references, and examples:** [fluxfx.dev](https://fluxfx.dev/)

- [Getting started](https://fluxfx.dev/docs/getting-started/)
- [All effects](https://fluxfx.dev/docs/effects/)
- [HTML and CDN](https://fluxfx.dev/docs/guides/html/)
- [React and Next.js](https://fluxfx.dev/docs/guides/react-nextjs/)
- [Astro](https://fluxfx.dev/docs/guides/astro/)
- [Engine API](https://fluxfx.dev/docs/api/)
- [Architecture](https://fluxfx.dev/docs/architecture/)

Machine-readable docs and the coding-agent skill are maintained in the [GitHub `docs/` folder](https://github.com/jagguCoder/fluxfx/tree/main/docs): [llms.txt](https://github.com/jagguCoder/fluxfx/blob/main/docs/llms.txt), [llms-full.txt](https://github.com/jagguCoder/fluxfx/blob/main/docs/llms-full.txt), [FluxFX skill](https://github.com/jagguCoder/fluxfx/blob/main/docs/skills/fluxfx/SKILL.md).

## Install

```bash
npm install @votax572002/fluxfx
```

React is an optional peer dependency. Install it separately if you use the React entry point.

## Quick start: HTML

The CDN bundle automatically initializes elements marked with `data-fx`.

```html
<section
  data-fx="aurora"
  data-fx-speed="1"
  data-fx-quality="medium"
  style="min-height: 60vh;"
>
  <h1>Interactive hero</h1>
</section>

<script src="https://unpkg.com/@votax572002/fluxfx/dist/fluxfx.min.js"></script>
```

For a self-hosted bundle, use `dist/fluxfx.min.js` after building or installing the package.

## Quick start: React

```tsx
'use client';

import { Aurora, Magnetic } from '@votax572002/fluxfx/react';

export function Hero() {
  return (
    <Aurora style={{ minHeight: '60vh', padding: '3rem' }}>
      <h1>Interactive hero</h1>
      <Magnetic strength={0.35}>
        <button type="button">Explore</button>
      </Magnetic>
    </Aurora>
  );
}
```

In Next.js, keep browser effects inside a Client Component. See the [React and Next.js guide](https://fluxfx.dev/docs/guides/react-nextjs/).

## Quick start: JavaScript API

```ts
import { FluxFX } from '@votax572002/fluxfx';

const element = document.querySelector('#hero');
if (element) {
  const destroy = FluxFX.apply(element, 'aurora', {
    speed: 1.1,
    quality: 'medium',
    colors: ['#4f46e5', '#06b6d4', '#a855f7'],
  });

  // Call destroy() when the element is removed.
}
```

`FluxFX.apply()` returns a cleanup function. The engine also provides `init()`, `update()`, `destroyAll()`, and `getStats()`. See the [Engine API reference](https://fluxfx.dev/docs/api/).

## Browser and performance notes

WebGL effects require browser WebGL2 support. Worker rendering depends on browser support and falls back when unavailable. Actual performance varies by device, browser, effect, and page workload; FPS values are not guaranteed. Give WebGL containers a non-zero height, test on target devices, and keep essential content usable with reduced motion or without animation.

## Package details

- npm: [`@votax572002/fluxfx`](https://www.npmjs.com/package/@votax572002/fluxfx)
- GitHub: [jagguCoder/fluxfx](https://github.com/jagguCoder/fluxfx)
- Documentation: [fluxfx.dev](https://fluxfx.dev/)
