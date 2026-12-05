---
id: effect-scroll-path
title: scroll-path — DOM Scroll-Drawn SVG Path & Storytelling Waypoints
type: effect
category: dom
tags: [scroll-path, svg, scroll, storytelling, dashed-line, waypoints, 2d-portfolio, zero-cpu]
related: [effects-catalog, effect-motion-scrub, effect-tilt-3d, usage-html, usage-react]
---

# scroll-path

## scroll-path Kya Karta Hai

`scroll-path` ek zero-dependency, zero-WebGL DOM storytelling plugin hai jo page scroll ke saath SVG guide paths (chahe **solid line** ho ya **dashed editorial path**) ko smoothly draw karta hai aur raste mein aane wale `[data-fx-waypoint]` elements (cards, illustrations, milestone badges) ko exact scroll progress par reveal karta hai.

## Dashed SVG Lines Kaise Draw Hoti Hain

Aam SVG mein agar kisi `<path>` par `stroke-dasharray="8 10"` laga ho, to `stroke-dashoffset` animate karne se line draw nahi hoti balki dashes slide hone lagte hain. `scroll-path` isko automatically detect karta hai aur `<defs><mask>` ke andar ek solid reveal path bana kar **crisp dashed line ko progressively draw** karta hai — bina developer ko extra SVG markup likhe!

## scroll-path Quick Facts

| | |
|---|---|
| **Effect name** | `scroll-path` |
| **Type** | DOM Scroll SVG Path & Waypoint Controller (`isIdle` auto-sleep) |
| **React component** | `<ScrollPath/>` |
| **Best for** | 2D illustrated portfolios, process timelines, product storytelling sections |
| **CSS variable** | Updates `--fx-scroll-progress` (`0.0000` to `1.0000`) on container |
| **Events** | Dispatches `fluxfx:waypoint` (`detail: { element, index, progress }`) |

## scroll-path Options

| HTML Attribute | JS / React Option | Type | Default | Description |
|---|---|---|---|---|
| `data-fx-path-selector` | `pathSelector` | `string` | `'[data-fx-path], path'` | Target SVG `<path>` ka CSS selector |
| `data-fx-damping` | `damping` | `number` | `10` | Exponential scroll smoothing speed |
| `data-fx-offset-top` | `offsetTop` | `number` | `0.72` | Viewport height ka fraction jahan se draw shuru ho (`0.05`–`0.98`) |
| `data-fx-offset-bottom` | `offsetBottom` | `number` | `0.35` | Viewport height ka fraction jahan draw complete ho (`0.02`–`0.95`) |
| `data-fx-once` | `once` | `boolean` | `false` | `true` karne par reached waypoints scroll up karne par bhi visible rehte hain |

## scroll-path HTML Usage

```html
<section data-fx="scroll-path" data-fx-damping="10" style="position: relative; padding: 80px 0;">
  <svg viewBox="0 0 800 1000" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;">
    <path
      data-fx-path
      d="M 400 20 C 650 220, 150 450, 400 680 C 620 840, 320 940, 400 980"
      fill="none"
      stroke="#f97316"
      stroke-width="3"
      stroke-dasharray="10 10"
      stroke-linecap="round"
    />
  </svg>

  <div data-fx-waypoint data-fx-at="0.2" class="story-card">Step 1: Model Image</div>
  <div data-fx-waypoint data-fx-at="0.55" class="story-card">Step 2: Universal Prompts</div>
  <div data-fx-waypoint data-fx-at="0.85" class="story-card">Step 3: Engine Scrub</div>
</section>
```

## scroll-path React Usage

```tsx
import { ScrollPath } from '@votax572002/fluxfx/react';

export function StoryJourney() {
  return (
    <ScrollPath once damping={11} className="relative py-24">
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 800 900">
        <path
          data-fx-path
          d="M 400 20 C 650 220, 150 480, 400 880"
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          strokeDasharray="8 10"
        />
      </svg>
      <div data-fx-waypoint data-fx-at="0.25">Chapter 1</div>
      <div data-fx-waypoint data-fx-at="0.7">Chapter 2</div>
    </ScrollPath>
  );
}
```
