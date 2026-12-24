# FluxFX

FluxFX is a TypeScript animation library for interactive web interfaces. It provides **12 WebGL2 shader effects** and **13 zero-WebGL DOM motion effects** for plain HTML, JavaScript, React, Next.js, and Astro.

- **WebGL2:** Aurora, Liquid Metal, Fluid, Ink, Aetheria, Prism 3D, Brush Reveal, Spotlight, Starfield Warp, Smoke, Fire Embers, Warp Trails
- **DOM:** Tilt 3D, Pendulum, Magnetic, Depth Carousel, Motion Scrub, Gaze Avatar, Scroll Path, Card Stack, Card Reveal, Typewriter, Count Up, Cursor Trail, Flip Card
- **Integrations:** HTML data attributes, JavaScript API, typed React components, and `useFX`
- **Controls:** cleanup helpers, reduced-motion support, viewport pausing, and adaptive rendering options

## Install

```bash
npm install @votax572002/fluxfx
```

React is an optional peer dependency. Install it separately when using the React entry point:

```bash
npm install react
```

## Quick start: HTML

Load the CDN bundle and mark an element with `data-fx`. FluxFX initializes it automatically.

```html
<section data-fx="aurora" data-fx-speed="1" style="min-height: 60vh">
  <h1>Interactive hero</h1>
</section>

<script src="https://cdn.jsdelivr.net/npm/@votax572002/fluxfx/dist/fluxfx.min.js"></script>
```

For a self-hosted setup, use `dist/fluxfx.min.js` from the installed package.

## Quick start: React

```tsx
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

In Next.js, use FluxFX in a Client Component (`'use client'`). See the [React and Next.js guide](https://fluxfx.votax.website/docs/guides/react-nextjs/).

## Quick start: JavaScript API

```ts
import { FluxFX } from '@votax572002/fluxfx';

const element = document.querySelector<HTMLElement>('#hero');

if (element) {
  const cleanup = FluxFX.apply(element, 'aurora', {
    speed: 1.1,
    quality: 'medium',
    colors: ['#4f46e5', '#06b6d4', '#a855f7'],
  });

  // Call cleanup() when the element is removed.
}
```

`FluxFX.apply()` returns a cleanup function. The engine also provides `init()`, `update()`, `destroyAll()`, and `getStats()`.

For a small declarative scene schema covering selected effects, see [Declarative scenes (PoC)](docs/reference/declarative-scenes.md).

## Cursor-tracking avatar

Use a sprite grid for a multi-direction gaze, or pass individual pose images with `sources`. Gaze Avatar smooths pointer input on the shared engine ticker, ignores small movements around the center, and returns to the resting pose when the pointer leaves.

```tsx
import { GazeAvatar } from '@votax572002/fluxfx/react';

export function CharacterHero() {
  return (
    <GazeAvatar
      spriteSrc="/images/avatar-poses.jpg"
      cols={3}
      rows={3}
      frameCount={9}
      axis="xy"
      smoothing={12}
      deadzone={0.035}
      idlePosition={0.5}
      style={{ minHeight: 420, position: 'relative', overflow: 'hidden' }}
    />
  );
}
```

The HTML API uses `data-fx="gaze-avatar"`; see the [Gaze Avatar guide](https://fluxfx.votax.website/docs/effects/gaze-avatar/) for source lists, custom zones, and touch fallback options.

For a configurable, physics-based hanging swing, use the `pendulum` DOM effect through HTML attributes, the JavaScript API, or the `<Pendulum/>` React component. See [the Pendulum guide](https://fluxfx.votax.website/docs/effects/pendulum/).

## Documentation

- [Getting started](https://fluxfx.votax.website/docs/getting-started/)
- [Effect gallery](https://fluxfx.votax.website/docs/effects/)
- [HTML and CDN guide](https://fluxfx.votax.website/docs/guides/html/)
- [React and Next.js guide](https://fluxfx.votax.website/docs/guides/react-nextjs/)
- [Astro guide](https://fluxfx.votax.website/docs/guides/astro/)
- [Engine API](https://fluxfx.votax.website/docs/api/)
- [Architecture](https://fluxfx.votax.website/docs/architecture/)
- [Examples](https://fluxfx.votax.website/docs/examples/)

Machine-readable documentation and the coding-agent skill are in [`docs/`](https://github.com/jagguCoder/fluxfx/tree/main/docs), including [`llms.txt`](https://github.com/jagguCoder/fluxfx/blob/main/docs/llms.txt) and the [FluxFX skill](https://github.com/jagguCoder/fluxfx/blob/main/docs/skills/fluxfx/SKILL.md). The skill folder includes a master router plus focused guides for rendering, creative direction, API DX, performance QA, docs/devrel, legacy maintenance, and 2027 planning.

## Browser support and performance

WebGL effects require WebGL2. DOM effects do not create a WebGL context. Worker rendering uses browser capabilities when available and falls back when it cannot. Performance depends on the device, browser, effect, and page workload; test on your target devices and keep essential content usable when motion is reduced or unavailable.

## Project links

- [Documentation](https://fluxfx.votax.website/)
- [GitHub repository](https://github.com/jagguCoder/fluxfx)
- [npm package](https://www.npmjs.com/package/@votax572002/fluxfx)
