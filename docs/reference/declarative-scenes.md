# Declarative scenes (PoC)

Scene version 1 describes a small set of effects, their CSS targets, when to mount them, and the options passed to the existing FluxFX plugins. It compiles to an execution plan; effects still use their current DOM or WebGL renderers.

The browser [scene PoC](../../demo-scene.html) includes a pendulum target and lets you edit the JSON before mounting the scene.

```ts
import { FluxFX, compileScene, mountScene } from '@votax572002/fluxfx';
import type { FluxScene } from '@votax572002/fluxfx';

const scene: FluxScene = {
  version: 1,
  effects: [
    {
      id: 'hero-glow',
      effect: 'aurora',
      target: '[data-hero]',
      when: 'visible',
      options: { quality: 'medium', speed: 0.8 },
    },
    {
      id: 'hanging-badge',
      effect: 'pendulum',
      target: '.brand-badge',
      options: { anchor: 'top-center', length: 48, damping: 1.1, initialAngle: 14 },
    },
    {
      id: 'story-path',
      effect: 'scroll-path',
      target: '#story',
      options: { damping: 12 },
    },
    {
      id: 'gallery-light',
      effect: 'spotlight',
      target: '.gallery-card',
      when: 'visible',
      options: { interactive: true },
    },
  ],
};

const plan = compileScene(scene); // validates version, IDs, effects and selectors
const dispose = mountScene(document, plan, FluxFX);

// Call when the page/editor preview is removed.
dispose();
```

`when` currently supports `load` (the default) and `visible` (mount on first intersection, with a 50px root margin). `mountScene` returns one cleanup function for all instances and pending observers. Version 1 supports `aurora`, `spotlight`, `scroll-path`, and `pendulum` while the schema is being evaluated.

This is a declarative scene runner, not a general JavaScript compiler or a universal GPU compiler. `aurora` and `spotlight` use their existing WebGL implementations; `scroll-path` and `pendulum` continue to use their DOM implementations. The next design step is validating whether these operations cover a real LayrPress authoring workflow before expanding the schema.
