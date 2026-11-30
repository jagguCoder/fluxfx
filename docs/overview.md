---
id: overview
title: FluxFX Overview — Architecture, Fayda, Kab Use Karein
type: concept
tags: [overview, architecture, webgl2, ping-pong, fbo, performance, use-cases]
related: [getting-started, effects-catalog, engine-api]
---

# FluxFX — Overview

FluxFX ek reusable, zero-dependency, HTML-first front-end animation library hai jiska main purpose websites aur web apps ko alive, interactive, aur high-FPS banana hai — bina har baar heavy animation code, manual cleanup, ya performance tension likhe.

## FluxFX Kya Hai

FluxFX mein 7 built-in effects hain: 5 WebGL (`aurora`, `liquid-metal`, `fluid`, `ink`, `aetheria`) aur 2 DOM (`tilt-3d`, `magnetic`). Inhe teen tareeqon se use kar sakte hain: plain HTML (`data-fx` attributes), React (components / `useFX` hook), aur Next.js (App Router, `'use client'` ke saath).

## Architecture: Plugin / Engine

- Har effect ek self-contained plugin hai.
- `Engine` auto-discovery (`data-fx` HTML attributes) ya React components/hook (`<Aetheria/>`, `<Ink/>`, `useFX`) ke zariye effects ko element par mount aur unmount karta hai.
- Ek shared ticker (single animation loop) saare active effects ko drive karta hai, isliye multiple animation loops ka waste nahi hota.

## Architecture: WebGL2, Ping-Pong FBO, Offscreen Worker

- WebGL shaders (`#version 300 es`) GPU par chalte hain; rendering ek lightweight raw WebGL2 quad (`WebGLQuad`) se hoti hai.
- `fluid`, `ink`, aur `aetheria` Ping-Pong Framebuffers (FBO) use karte hain: pichhle frame ka velocity + ink/dye state texture mein save hota hai, aur agla frame usko read karke curl, advection, aur absorption calculate karta hai.
- Jahan support ho wahan OffscreenCanvas Worker main thread ko free rakhta hai.
- Device pixel ratio (DPR) / resolution scale device ke hisaab se cap hoti hai (mobile par 60 FPS banaye rakhne ke liye), aur `IntersectionObserver` se off-screen effects pause ho jaate hain.
- Container par CSS isolation lagta hai (naya stacking context), taaki canvas content ke peeche render ho.

## Architecture: Color Normalization (`toHexColor`)

Developer `"red"`, `"green"`, `"white"`, `#hex`, ya `rgb()`/`hsl()` de sakta hai. Engine `toHexColor` se normalize karke shader uniforms (`uColor1..3`, `uBgColor`) mein bhejta hai, taaki har effect consistently kaam kare.

## Architecture: DOM Effects

`tilt-3d` aur `magnetic` mein WebGL context nahi banta — ye cursor/pointer movement ke hisaab se directly element ke CSS transform (aur glare) par kaam karte hain. Isliye browser ki GPU context limit (`~8–16` contexts) bachti hai, aur ye WebGL effects ke saath stack bhi ho sakte hain.

## Website Banane Mein Fayda

- **Hero sections & visual identity:** Landing pages, SaaS hero banners, brand showcases (`aetheria`, `aurora`, `liquid-metal`, `ink`) ko static background ke bajay interactive experience banata hai — user cursor ghumaye ya click kare toh scene react karta hai.
- **Micro-interactions:** Buttons (`magnetic`) aur feature/pricing/portfolio cards (`tilt-3d`) ko bina custom CSS/JS boilerplate ke tactile feel milta hai.
- **Multi-surface:** Static/WordPress/vanilla HTML par `data-fx="..."` se zero-JS setup; React aur Next.js mein components ya `useFX()`.
- **Production safety:** Viewport se bahar pause, `prefers-reduced-motion` respect, context loss handling, aur clean unmount.

## Kab Use Karein vs Kab Bachein

| Use karein | Bachein |
|---|---|
| Hero sections | Har chhote text block ke peeche |
| Interactive story / brand pages | Dense forms |
| Agency / portfolio sites | Reading-heavy articles |
| Key feature cards jahan motion brand identity ko elevate kare | Jahan zyada shaders text readability aur low-end device battery par asar daalein |

Ek hi view mein bohot saare heavy FBO shaders (`fluid` + `ink` + `aetheria`) saath chalane se bachein; `quality="medium"` ya `"low"` rakhein.
