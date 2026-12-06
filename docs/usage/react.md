---
id: usage-react
title: React Usage — Components aur useFX Hook
type: usage
tags: [react, components, useFX, hook, strictmode, cleanup, jsx, typescript]
related: [getting-started, usage-nextjs, effects-catalog]
---

# React Usage

Components aur `useFX` hook React `StrictMode` safe hain — double mount par duplicate canvas nahi banta aur unmount par GPU/observer cleanup apne aap hota hai.

## React Components Ki List

`<Aurora/>`, `<LiquidMetal/>`, `<Fluid/>`, `<Ink/>`, `<Aetheria/>`, `<TiltCard/>`, `<Pendulum/>`, `<Magnetic/>` — inke andar seedha JSX children daal sakte hain.

## React Component API Example

```tsx
import {
  Aurora,
  LiquidMetal,
  Fluid,
  Ink,
  Aetheria,
  TiltCard,
  Pendulum,
  Magnetic,
  useFX,
} from './src/react'; // ya package name se

export function HeroSection() {
  return (
    <Aetheria
      bgColor="#f5f3ee"
      colors={['#1e3a5f', '#2d3748', '#0284c7']}
      curl={1.85}
      dissipation={0.978}
      quality="medium"
      style={{ minHeight: '100vh', color: '#141821' }}
    >
      <h1>Aetheria Hero</h1>
      <Magnetic strength={0.4}>
        <button type="button">Explore</button>
      </Magnetic>
    </Aetheria>
  );
}
```

## useFX Hook (Custom Wrapper ya Multi-Effect)

`useFX` kisi bhi apne element par ek ya multiple effects lagata hai. Ye ek `ref` return karta hai:

```tsx
import { useFX } from './src/react';

export function ComboCard() {
  const ref = useFX<HTMLDivElement>(['liquid-metal', 'tilt-3d'], {
    speed: 1.0,
    colors: ['#0f172a', '#94a3b8', '#38bdf8'],
    maxTilt: 12,
    glare: true,
  });

  return (
    <div ref={ref} style={{ padding: 32, borderRadius: 20 }}>
      <h3>Liquid Metal + Tilt</h3>
    </div>
  );
}
```

> Colors ke liye `colors: [...]` array ya `color1`, `color2`, `color3` — dono forms ka mention docs mein hai. Dekho `reference/known-issues.md`.

## React Multi-Component Demo

```tsx
import { Aetheria, Ink, TiltCard, Magnetic, useFX } from '../src/react';

export function DemoPage() {
  const cardRef = useFX<HTMLDivElement>(['liquid-metal', 'tilt-3d'], {
    colors: ['#0f172a', '#94a3b8', '#38bdf8'],
    maxTilt: 12,
    glare: true,
  });

  return (
    <div>
      <Aetheria
        bgColor="#f5f3ee"
        colors={['#1e3a5f', '#2d3748', '#0284c7']}
        curl={1.85}
        style={{ minHeight: '80vh', color: '#141821' }}
      >
        <h1>Aetheria Section</h1>
        <Magnetic strength={0.4}>
          <button type="button">Click Me</button>
        </Magnetic>
      </Aetheria>

      <Ink colors={['#1e1b4b', '#0284c7', '#e11d48']} curl={1.9} style={{ minHeight: '80vh' }}>
        <h2>Ink Section</h2>
      </Ink>

      <TiltCard maxTilt={14} glare style={{ padding: 24, borderRadius: 16 }}>
        <h3>Tilt Card</h3>
      </TiltCard>

      <Pendulum as="span" length={54} initialAngle={14} damping={1.2}>
        Hanging badge
      </Pendulum>

      <div ref={cardRef} style={{ padding: 24, borderRadius: 16 }}>
        <h3>useFX Custom Div</h3>
      </div>
    </div>
  );
}
```
