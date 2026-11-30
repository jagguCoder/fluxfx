---
id: usage-nextjs
title: Next.js Usage — App Router aur 'use client'
type: usage
tags: [nextjs, app-router, use-client, server-components, client-boundary, hydration, ssr]
related: [usage-react, getting-started, known-issues]
---

# Next.js Usage (App Router)

Next.js App Router mein Server Components default hote hain, jabki FluxFX browser APIs (`window`, `document`, `WebGL2`, `ResizeObserver`, `IntersectionObserver`) use karta hai. Isliye neeche ke rules follow karein.

## Next.js Rule 1: Client Boundary (`'use client'`)

Jo component `<Aurora/>`, `<Fluid/>`, `<Ink/>`, `<Aetheria/>`, `<LiquidMetal/>`, `<TiltCard/>`, `<Magnetic/>`, ya `useFX` use kare, uske sabse upar `'use client';` likhein.

## Next.js Rule 2: Server Component Mein Compose Karna

Page/layout server component reh sakta hai. Interactive FX section ko ek alag client component ke andar rakhein, aur page mein usse import karein.

## Next.js Rule 3: Heavy Shaders Avoid Karein Above the Fold

Ek hi view mein bohot saare Ping-Pong FBO shaders (`fluid` + `ink` + `aetheria`) saath chalane ke bajay `quality="medium"` ya `"low"` rakhein. Viewport se bahar jaane par `pauseWhenHidden` automatically pause kar deta hai.

## Next.js Example: Client Component

```tsx
// app/components/HeroFX.tsx
'use client';

import { Aetheria, Magnetic } from 'fluxfx/react'; // ya aapka import path

export function HeroFX() {
  return (
    <Aetheria
      bgColor="#f5f3ee"
      colors={['#1e3a5f', '#2d3748', '#0284c7']}
      quality="medium"
      style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}
    >
      <div>
        <h1>Next.js + FluxFX</h1>
        <Magnetic strength={0.35}>
          <a href="#work">See Work</a>
        </Magnetic>
      </div>
    </Aetheria>
  );
}
```

## Next.js Example: Server Component Page

```tsx
// app/page.tsx
import { HeroFX } from './components/HeroFX';

export default function HomePage() {
  return (
    <main>
      <HeroFX />
    </main>
  );
}
```

## Next.js Dark Hero Example

```tsx
// components/HeroSection.tsx
'use client';

import { Aetheria, Magnetic } from '../src/react';

export function HeroSection() {
  return (
    <Aetheria
      bgColor="#060913"
      colors={['#38bdf8', '#6366f1', '#22d3ee']}
      style={{ minHeight: '100vh', color: '#f8fafc' }}
    >
      <h1>Next.js Hero</h1>
      <Magnetic strength={0.35}>
        <button type="button">Get Started</button>
      </Magnetic>
    </Aetheria>
  );
}
```
