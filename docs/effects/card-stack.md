# Card Stack (`card-stack`)

Razorpay-inspired **sticky scroll card stack** with 0% idle CPU sleep, layered scale & upward peek depth, and optional clickable sticky tabs (`[data-fx-stack-nav]`). Zero WebGL contexts required.

## Quick HTML Usage

```html
<section
  data-fx="card-stack"
  data-fx-disable-on-mobile="true"
  data-fx-sticky-top="140"
  data-fx-offset-step="18"
  data-fx-scale-step="0.045"
>
  <nav data-fx-stack-nav style="position: sticky; top: 76px; z-index: 20;">
    <button type="button" data-fx-stack-tab="0">01 Package</button>
    <button type="button" data-fx-stack-tab="1">02 Source</button>
    <button type="button" data-fx-stack-tab="2">03 Architecture</button>
    <button type="button" data-fx-stack-tab="3">04 Quick Start</button>
  </nav>

  <div data-fx-stack-card>Card 01</div>
  <div data-fx-stack-card>Card 02</div>
  <div data-fx-stack-card>Card 03</div>
  <div data-fx-stack-card>Card 04</div>
</section>
```

## Quick React / Next.js Usage

```tsx
'use client';
import { CardStack } from '@votax572002/fluxfx/react';

export function FeatureDeck() {
  return (
    <CardStack disableOnMobile stickyTop={140} offsetStep={18} scaleStep={0.045}>
      <article data-fx-stack-card>Panel 1</article>
      <article data-fx-stack-card>Panel 2</article>
      <article data-fx-stack-card>Panel 3</article>
    </CardStack>
  );
}
```

## Options & Props

- `cardSelector` (`[data-fx-stack-card]`): Selector for cards inside the stack.
- `tabSelector` (`[data-fx-stack-tab]`): Selector for clickable sticky navigation buttons synced to active card index.
- `stickyTop` (`number`): Pin distance from top edge in px. Auto-computes below `[data-fx-stack-nav]` if omitted.
- `offsetStep` (`16`): Vertical upward peek offset (px) per depth layer behind the front card.
- `scaleStep` (`0.045`): Scale reduction per depth layer (`1 - depth * scaleStep`).
- `opacityStep` (`0.08`): Opacity reduction per depth layer behind front card.
- `damping` (`14`): Exponential smoothing speed during scroll.
- `disableOnMobile` (`false`): Disables sticky stacking cleanly on `< 768px` screens for desktop-only sticky stacks.
- `onChange` / `fluxfx:stackchange`: Emits `{ index, total, element }` when active front card changes.
