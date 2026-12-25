---
id: effects-catalog
title: Effects Catalog — Saare 20 FluxFX Effects
type: catalog
tags: [catalog, effects, list, webgl, dom, react-component, props]
related: [effect-aurora, effect-liquid-metal, effect-fluid, effect-ink, effect-aetheria, effect-prism-3d, effect-brush-reveal, effect-tilt-3d, effect-pendulum, effect-magnetic, effect-depth-carousel, effect-motion-scrub, effect-card-stack]
---

# Effects Catalog

FluxFX mein total 20 effects hain: 10 WebGL2 aur 10 DOM.

## WebGL Effects

| Effect (`data-fx`) | React Component | Key Options / Props | Description |
|---|---|---|---|
| `aurora` | `<Aurora/>` | `speed`, `quality`, `colors` / `color1..3` | FBM noise aur mouse-reactive ribbons ke saath smooth aurora gradient shader. |
| `liquid-metal` | `<LiquidMetal/>` | `speed`, `quality`, `colors` / `color1..3` | Procedural surface field ke saath specular + Fresnel liquid metal reflections. |
| `fluid` | `<Fluid/>` | `speed`, `quality`, `colors`, `swirl`, `dissipation`, `radius` | Ping-Pong FBO fluid simulation with cursor velocity trails aur click-hold splash. |
| `ink` | `<Ink/>` | `speed`, `quality`, `colors`, `curl`, `dissipation`, `radius` | Pigment dispersion, vorticity curl tendrils, aur subtle gradient refraction. |
| `aetheria` | `<Aetheria/>` | `speed`, `quality`, `colors`, `bgColor`, `lightMode`, `absorptionGain`, `curl`, `dissipation`, `radius` | Ambient curving ink ribbons + Beer-Lambert light absorption (light backdrop) ya luminous glow (dark backdrop). |
| `prism-3d` | `<Prism3D/>` | `shape`, `depth`, `gloss`, `distortion`, `speed`, `quality`, `colors` | 3D raymarched SDF sculpture (prism/torus/orb) with studio lighting, AO, aur cursor 3D orbit. |
| `brush-reveal` | `<BrushReveal/>` | `baseImage`, `revealImage`, `mode`, `radius`, `softness`, `edgeNoise`, `dissipation`, `fit`, `position` | Ping-Pong FBO dual-image cursor brush dissolve/blob/split reveal (e.g. Human ↔ Robot) with optional persistent scratch mode. |
| `fracture-surface-reveal` | `<FractureSurfaceReveal/>` | `baseSrc`, `revealSrc`, `persistent`, `heal`, `edgeRoughness`, `fiberWidth` | Two-pass float FBO ripped-paper tear reveal with fibrous cellulose pulp and Sobel Eikonal healing. |
| `face-react` | `<FaceReact/>` | `src`, `hurtSrc`, `angrySrc`, `shySrc`, `happySrc`, `expressionMask`, `elasticity` | WebGL2 soft-body cheek pinch, jelly recoil, subsurface blush, and 5-expression Face-Core morphing. |
| `starfield-warp` | `<StarfieldWarp/>` | `speed`, `quality`, `colors`, `trackScroll` | Multi-layer parallax cosmic starfield with radial warp and twinkle modulation. |

## DOM Effects

| Effect (`data-fx`) | React Component | Key Options / Props | Description |
|---|---|---|---|
| `tilt-3d` | `<TiltCard/>` | `maxTilt`, `scale`, `glare`, `speed` | Pointer-based 3D perspective tilt aur optional glare highlight. |
| `pendulum` | `<Pendulum/>` | `anchor`, `length`, `gravity`, `damping`, `initialAngle`, `maxAngle`, `sensitivity` | Adjustable pivot aur damped physics ke saath hanging element swing; pointer impulse optional. |
| `magnetic` | `<Magnetic/>` | `strength`, `speed` | Buttons aur interactive elements ko cursor ke paas subtle magnetic pull deta hai. |
| `depth-carousel` | `<DepthCarousel/>` | `activeIndex`, `focused`, `spread`, `depthScale`, `curve`, `parallax` | 3D curved character/card depth carousel with pointer parallax aur focus detail transition (`0%` idle CPU). |
| `motion-scrub` | `<MotionScrub/>` | `preset`, `videoSrc`, `spriteSrc`, `frames`, `trigger`, `axis`, `damping`, `idlePosition`, `chromaKey` | Universal 120Hz biomechanical gaze & 360° product video/sprite frame-atlas scrubber with `ImageBitmap` pre-decode cache (`0%` idle CPU). |
| `card-stack` | `<CardStack/>` | `cardSelector`, `tabSelector`, `stickyTop`, `offsetStep`, `scaleStep`, `opacityStep` | Scroll-driven sticky card stack with optional tab navigation. |
| `card-reveal` | `<CardReveal/>` | `trigger`, `duration`, `scale` | Hover/tap slide-up CTA panel and subtle media zoom. |
| `typewriter` | `<Typewriter/>` | `text`, `speed`, `scramble`, `cursor` | Accessible character typing and cipher scramble headline reveal. |
| `count-up` | `<CountUp/>` | `to`, `duration`, `decimals`, `prefix`, `suffix` | Eased numeric KPI counter with locale formatting and scroll trigger. |
| `flip-card` | `<FlipCard/>` | `axis`, `trigger`, `duration`, `perspective` | 3D `preserve-3d` dual-face card flip on hover or click. |

## Kab Kaunsa Effect Use Karein

| Effect | Kab Use Karein |
|---|---|
| `aurora` | Modern hero banners, dark landing sections, tech/AI showcases. |
| `liquid-metal` | Premium product sections, feature boxes, dark/futuristic UI. |
| `fluid` | Interactive hero sections, creative playgrounds, motion-heavy landing pages. |
| `ink` | Artistic sections, editorial/creative banners, interactive canvases. |
| `aetheria` | Light/cream ya dark hero sections jahan natural ink-in-water look chahiye. |
| `prism-3d` | Hero sections, 3D product showcases, interactive dark/light canvases. |
| `brush-reveal` | Interactive dual-image hero portraits (Human ↔ Robot), product X-ray reveals, before/after showcases. |
| `fracture-surface-reveal` | Tactile ripped-paper reveal heroes, before/after scratch cards, editorial posters. |
| `face-react` | Interactive mascot/character heroes with cheek pinch, blush near lips, and 5-expression morphing. |
| `depth-carousel` | 3D anime/fashion lookbooks, multi-character showcases, interactive product carousels. |
| `motion-scrub` | Cursor-tracking 3D/2D avatar heroes, AI-generated character videos, product 360° turntables, scroll-scrubbed scenes. |
| `tilt-3d` | Feature cards, pricing cards, portfolio previews, combo cards. |
| `magnetic` | Primary CTAs, hero buttons, navbar/action buttons. |
| `pendulum` | Hanging badges, charms, labels, and small decorative elements that should swing and settle. |

## Type Summary

- **WebGL effects** GPU context banate hain; off-screen hone par auto-pause hote hain.
- **DOM effects** WebGL context nahi banate; idle/sleep behavior har effect ke interaction model par depend karta hai.
- WebGL + DOM ek element par combine ho sakte hain (`liquid-metal tilt-3d`). `tilt-3d` + `magnetic` same element par nahi (dekho `reference/engine-api.md`).
