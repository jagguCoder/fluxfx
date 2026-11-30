---
id: effects-catalog
title: Effects Catalog — Saare 7 FluxFX Effects
type: catalog
tags: [catalog, effects, list, webgl, dom, react-component, props]
related: [effect-aurora, effect-liquid-metal, effect-fluid, effect-ink, effect-aetheria, effect-tilt-3d, effect-magnetic]
---

# Effects Catalog

FluxFX mein total 7 effects hain: 5 WebGL aur 2 DOM.

## WebGL Effects

| Effect (`data-fx`) | React Component | Key Options / Props | Description |
|---|---|---|---|
| `aurora` | `<Aurora/>` | `speed`, `quality`, `colors` / `color1..3` | FBM noise aur mouse-reactive ribbons ke saath smooth aurora gradient shader. |
| `liquid-metal` | `<LiquidMetal/>` | `speed`, `quality`, `colors` / `color1..3` | Procedural surface field ke saath specular + Fresnel liquid metal reflections. |
| `fluid` | `<Fluid/>` | `speed`, `quality`, `colors`, `swirl`, `dissipation`, `radius` | Ping-Pong FBO fluid simulation with cursor velocity trails aur click-hold splash. |
| `ink` | `<Ink/>` | `speed`, `quality`, `colors`, `curl`, `dissipation`, `radius` | Pigment dispersion, vorticity curl tendrils, aur subtle gradient refraction. |
| `aetheria` | `<Aetheria/>` | `speed`, `quality`, `colors`, `bgColor`, `lightMode`, `absorptionGain`, `curl`, `dissipation`, `radius` | Ambient curving ink ribbons + Beer-Lambert light absorption (light backdrop) ya luminous glow (dark backdrop). |

## DOM Effects

| Effect (`data-fx`) | React Component | Key Options / Props | Description |
|---|---|---|---|
| `tilt-3d` | `<TiltCard/>` | `maxTilt`, `scale`, `glare`, `speed` | Pointer-based 3D perspective tilt aur optional glare highlight. |
| `magnetic` | `<Magnetic/>` | `strength`, `speed` | Buttons aur interactive elements ko cursor ke paas subtle magnetic pull deta hai. |

## Kab Kaunsa Effect Use Karein

| Effect | Kab Use Karein |
|---|---|
| `aurora` | Modern hero banners, dark landing sections, tech/AI showcases. |
| `liquid-metal` | Premium product sections, feature boxes, dark/futuristic UI. |
| `fluid` | Interactive hero sections, creative playgrounds, motion-heavy landing pages. |
| `ink` | Artistic sections, editorial/creative banners, interactive canvases. |
| `aetheria` | Light/cream ya dark hero sections jahan natural ink-in-water look chahiye. |
| `tilt-3d` | Feature cards, pricing cards, portfolio previews, combo cards. |
| `magnetic` | Primary CTAs, hero buttons, navbar/action buttons. |

## Type Summary

- **WebGL effects** GPU context banate hain; off-screen hone par auto-pause hote hain.
- **DOM effects** (`tilt-3d`, `magnetic`) WebGL context nahi banate; mouse hatate hi 0% CPU sleep.
- WebGL + DOM ek element par combine ho sakte hain (`liquid-metal tilt-3d`). `tilt-3d` + `magnetic` same element par nahi (dekho `reference/engine-api.md`).
