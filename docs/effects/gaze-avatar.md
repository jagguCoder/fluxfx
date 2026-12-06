---
id: effect-gaze-avatar
title: gaze-avatar — Cursor-Tracking Avatar Gaze Effect
type: effect
tags: [gaze-avatar, cursor-tracking, avatar, character-gaze, sprite-sheet, image-frames, deadzone, touch-fallback]
related: [effects-catalog, effect-motion-scrub, usage-html, usage-react]
---

# Gaze Avatar

`gaze-avatar` is a DOM canvas effect for cursor-following character poses. It uses FluxFX's cached Motion Scrub renderer, so pointer movement is smoothed by the shared ticker without React renders on every event or a WebGL context.

Use an ordered `sources` / `frames` list for left-center-right poses, or a `spriteSrc` grid for a 2D gaze map. The engine returns to `idlePosition` when the pointer leaves and defaults to a centered pose on coarse-pointer devices.

## HTML

```html
<div
  data-fx="gaze-avatar"
  data-fx-sources="/poses/left.png,/poses/center.png,/poses/right.png"
  data-fx-zones="0.1,0.5,0.9"
  data-fx-smoothing="12"
  data-fx-deadzone="0.035"
  data-fx-idle-position="0.5"
  style="position:relative;min-height:420px;overflow:hidden"
></div>

<script src="https://cdn.jsdelivr.net/npm/@votax572002/fluxfx/dist/fluxfx.min.js"></script>
```

For a 3 × 3 gaze sheet, use `data-fx-sprite-src`, `data-fx-cols="3"`, `data-fx-rows="3"`, `data-fx-frame-count="9"`, and `data-fx-axis="xy"`.

## React

```tsx
import { GazeAvatar } from '@votax572002/fluxfx/react';

export function CharacterHero() {
  return (
    <GazeAvatar
      sources={['/poses/left.png', '/poses/center.png', '/poses/right.png']}
      zones={[0.1, 0.5, 0.9]}
      smoothing={12}
      deadzone={0.035}
      idlePosition={0.5}
      style={{ minHeight: 420, position: 'relative', overflow: 'hidden' }}
    />
  );
}
```

## JavaScript API

```ts
const cleanup = FluxFX.apply(element, 'gaze-avatar', {
  sources: ['/poses/left.png', '/poses/center.png', '/poses/right.png'],
  zones: [0.1, 0.5, 0.9],
  smoothing: 12,
  deadzone: 0.035,
  idlePosition: 0.5,
  returnToIdle: true,
  touchFallback: 'idle',
});
```

## Options

| Option | Type | Default | Description |
|---|---|---:|---|
| `sources` / `frames` | `string \| string[]` | `[]` | Ordered individual pose images. |
| `spriteSrc` | `string` | `''` | Sprite sheet URL; set `cols` / `rows` for a grid. |
| `axis` | `'x' \| 'y' \| 'xy'` | `'x'` | Pointer mapping direction. Use `xy` with a multi-row sprite grid. |
| `smoothing` | `number` | `12` | Exponential follow speed; larger values respond faster. Alias for `damping`. |
| `deadzone` | `number` | `0.035` | Center deadzone in normalized progress (`0`–`0.45`) to reduce gaze jitter. |
| `zones` | `number[]` | `[]` | Normalized, strictly increasing progress stops; provide one stop per source frame. |
| `idlePosition` | `number` | `0.5` | Resting progress. With three ordered poses, `0.5` selects the center pose. |
| `returnToIdle` | `boolean` | `true` | Ease back to the resting pose when pointer leaves. |
| `touchFallback` | `'idle' \| 'track'` | `'idle'` | Keep the center pose on coarse-pointer devices, or enable pointer tracking. |
| `sensitivity` | `number` | `1` | Expand or reduce how much pointer travel affects gaze. |

For a full interactive demo and React example, see the [Gaze Avatar docs](https://fluxfx.votax.website/docs/effects/gaze-avatar/).
