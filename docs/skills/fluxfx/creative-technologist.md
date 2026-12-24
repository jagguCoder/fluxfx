---
name: fluxfx-creative-technologist
description: Use when choosing FluxFX effects, shaping visual composition, defining motion/color direction, preparing media assets, or reviewing creative quality for a web experience.
---

# FluxFX Creative Technologist

Use this skill for effect selection, visual composition, motion/color direction, media preparation, and creative QA. For API mechanics, pair it with [library-api-dx.md](library-api-dx.md); for renderer constraints, use [core-rendering.md](core-rendering.md); for performance/accessibility QA, use [performance-qa.md](performance-qa.md).

## Creative brief first

Clarify:

- What should the user feel or notice? (premium, playful, calm, high-energy, editorial, technical)
- What is the primary content and conversion goal?
- Which sections need motion, and which must remain still?
- What are the device, performance, accessibility, and brand constraints?
- What media exists, and who owns/generates it?

A single strong hero effect usually beats many small effects scattered across the page.

## Effect selection map

### Atmospheric / backdrop

`aurora`, `liquid-metal`, `spotlight`, `starfield-warp`, `smoke`, `fire-embers`, `warp-trails`, `prism-3d`.

Use for hero backdrops, product stages, brand moments, and immersive sections. Keep text/UI above the canvas and ensure contrast.

### Simulation / ink

`fluid`, `ink`, `aetheria`.

Use for tactile, artistic, or interactive brand moments. These are heavier; prefer one or two per view and use quality/device controls.

### Image reveal

`brush-reveal`.

Use for before/after, X-ray, portrait, or dual-image stories. Supply intentional base/reveal images, not random decorations.

### Cursor / tactile UI

`tilt-3d`, `magnetic`, `cursor-trail`, `flip-card`.

Use for CTAs, cards, controls, and micro-feedback. Avoid combining `tilt-3d` and `magnetic` on one element; use parent/child.

### Scroll / storytelling

`scroll-path`, `card-stack`, `depth-carousel`.

Use for narrative journeys, lookbooks, and stacked-card sections. Respect reduced motion and provide readable static content.

### Media / character

`motion-scrub`, `gaze-avatar`.

Use for character/mascot heroes, product turntables, or cursor-tracked stories. Plan media production, file size, CORS, loop behavior, and fallback.

### Text / data

`typewriter`, `count-up`.

Use for emphasis, hero statements, KPIs, and transitions. Do not obscure critical text or force users to wait to read it.

## Design principles

- **One hero moment:** pick the signature effect; support it with quieter UI motion.
- **Content first:** canvas is a layer, not a replacement for copy, controls, or meaning.
- **Purposeful motion:** every animation should communicate state, feedback, or narrative.
- **Layered readability:** keep text/contrast stable; use gradients/scrims/semantics rather than relying on effect color alone.
- **Performance is part of the design:** heavy FBO effects can change rhythm and battery use; choose quality/device deliberately.
- **Consistency:** reuse a small set of colors, easing feels, and motion durations across the experience.
- **Reduced motion:** provide a static or reduced alternative; do not disable all functionality.
- **Responsive composition:** test 320px, mobile, tablet, and desktop; re-crop/re-layout media and controls.
- **Restraint:** avoid full-screen motion behind every section, auto-playing motion that cannot be paused, and decorative-only critical content.

## Color and theme

FluxFX supports color arrays/`color1..3`, background colors, light/dark palettes, scroll colors, transparency, and surface adaptation. Use the ACD/color-blending guide for additive blending concepts.

Practical rules:

- Define a small palette and reuse it across effects.
- Test light and dark themes, transparent backgrounds, and overlays.
- Check contrast for text/buttons over the effect; add a scrim/gradient if needed.
- Do not encode meaning only in color.
- Be careful with bright chrome/reflection effects behind small text.
- Use `adaptToSurface`/theme options where appropriate, but verify visually.

## Media and assets

### motion-scrub

- Use a consistent character/product sprite grid or video.
- Choose frame count/cols/rows for the desired smoothness and file size; test 48–96 frame ranges.
- Chroma keying needs a clean, consistent background; test tolerance/softness.
- Prefer looped, short, optimized media; provide a poster/fallback.
- Check CORS for cross-origin video/images and test the main-thread/seek fallback if needed.

### gaze-avatar

- Use a coherent sprite grid or pose images; define axes, zones, deadzone, smoothing, and idle position.
- Test touch/coarse pointers and idle return.
- Avoid mismatched lighting/art direction across frames.

### brush-reveal

- Use intentional base/reveal images with compatible dimensions/fit.
- Tune radius, softness, edge noise, dissipation, and fit/position.
- Test on mobile and with keyboard/accessible alternatives where the reveal conveys meaning.

### AI-generated media

FluxFX does not generate media. Developers can use tools such as Google Flow, Higgsfield, Runway, or image generators, then optimize/integrate the output. Keep a consistent character/lighting/style, avoid unwanted watermarks, and check license/usage terms.

## Composition patterns

- **Hero:** one immersive effect + clear headline/copy + primary action + supporting proof.
- **Product/showcase:** dark/light stage, product/character media, subtle camera/tilt, focused CTA.
- **Lookbook:** carousel/depth stage + spotlight/background + gallery controls.
- **Storytelling:** scroll path/waypoints + card stack or staged content; keep text scannable.
- **UI moment:** magnetic/tilt/flip on interactive elements, not behind everything.

Use the Examples Hub patterns as references, but adapt them to the content and performance budget.

## Creative QA

- 320px, mobile, tablet, desktop; large text/zoom; light/dark; reduced motion.
- WebGL2 available/unavailable; worker/fallback; slow CPU/GPU; hidden tab; resize; route changes.
- Text/control contrast and readability over the effect.
- Motion comfort: flash, rapid oscillation, parallax, and vestibular triggers.
- Media: load, loop, seek/scrub, chroma key, CORS, fallback, file size.
- Content remains available without animation and without WebGL.
- Check the effect does not capture pointer/scroll events needed by the page.

## Anti-patterns

- Motion behind every text block or form.
- Multiple heavy FBO simulations on low-end devices.
- Auto-playing motion that cannot be skipped/reduced.
- Chroma key/glow effects that obscure content.
- Inconsistent art direction across sprites/videos.
- Using an effect as the only carrier of meaning.
- Tuning visuals only on a fast desktop and assuming mobile parity.

## Handoff

Document the chosen effect, options, media assets/licensing, fallback behavior, performance/quality choices, and any known limitations. Hand those notes to implementation and QA so the creative intent survives the build.