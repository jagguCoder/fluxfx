---
name: fluxfx-maintenance-legacy
description: Use when maintaining legacy FluxFX code, deprecations, upgrades, compatibility, refactors, dependency/security issues, or triaging incidents.
---

# FluxFX Maintenance / Legacy

Use this skill for legacy code, deprecated/internal modules, upgrades, compatibility, refactors, dependency/security work, and incident triage. For current API usage, use [library-api-dx.md](library-api-dx.md); for docs accuracy, use [docs-devrel.md](docs-devrel.md).

## Legacy inventory and mental model

- `src/effects/webgl/brushRevealMulti.ts` and `src/effects/dom/pendulumWipe.ts` are internal implementation variants. The main `brush-reveal` and `pendulum` plugins delegate to them; they are not separate public effects. Do not expose duplicate names or accidentally register both.
- `FluxPendulum` is a richer React wrapper for the `pendulum` effect (slides/badge/rope options), while `Pendulum` is the simpler component. Keep behavior/backwards compatibility in mind.
- The CDN/IIFE entry is a build artifact; `src/cdn.ts` auto-boots and default-exports the engine. Do not edit `dist/` directly.
- Custom elements: `<flux-pendulum>` via `fluxfx/elements` / `defineFluxElements`.
- Declarative scenes (`compileScene`/`mountScene`) are a PoC; do not treat them as a stable public contract without confirmation.
- Older docs contain stale counts (7, 16, or 15 effects) and older API examples. Source/package/public docs (25 effects, 12 + 13) are authoritative.

## Compatibility

- WebGL2 is required for WebGL2 effects; DOM effects create no WebGL context.
- OffscreenCanvas/worker rendering is best-effort with a main-thread fallback (notably Safari/iOS paths).
- React peer dependency is `>=18`; the dev/test stack uses React 19. Test the consumer’s actual version.
- Build target is ES2020; TypeScript 5.6 and the current toolchain are used. Verify declarations and CJS/ESM/IIFE outputs after changes.
- Context budgets/defaults are around 6 mobile/Safari and 8 desktop; effects can suspend/evict contexts. Test long sessions and multiple effects.
- Respect reduced motion, visibility pausing, and device gating. Preserve these behaviors in refactors.
- Do not claim support for browsers/WebGL contexts that the implementation does not actually handle.

## Migration workflow

1. Identify the public entry point and API being used: core, React, elements, Astro, CDN, or a custom plugin.
2. Map old options/effect names to current types/docs. Watch for `apply` requiring an element (not a selector), `update` returning boolean, and renamed/added options.
3. Reproduce the behavior with a minimal page/test: mount, update, unmount/cleanup, reduced motion, dynamic content, and route transitions.
4. Implement the smallest compatible change. Preserve public effect names/options unless a major/breaking change is intentional.
5. Update React/Astro/HTML examples and any affected docs/catalog/manifest/llms content.
6. Run `npm run typecheck` and `npm run build`; verify all entry points and declarations.
7. Test production build/Consumption: ESM/CJS/IIFE, tree-shaking/sideEffects, strict mode, SSR/hydration, and cleanup.
8. Report migrations, breaking changes, and remaining legacy paths.

## Refactor guardrails

- Keep public names, option shapes, and cleanup semantics stable unless explicitly versioning a breaking change.
- Avoid duplicating the engine/renderer across entry points; shared code should remain tree-shakeable and respect `sideEffects: false`.
- Verify all bundles (`index`, `react`, `elements`, `astro`, CDN) and declarations, not just the default entry.
- Keep custom-effect/plugin contracts explicit; internal variants (`brushRevealMulti`, `pendulumWipe`) should remain internal unless intentionally promoted.
- Do not change effect names/registry keys casually; they are used in HTML attributes, app code, and docs.
- Add tests/smoke checks for mount/update/destroy, StrictMode, SSR/hydration, and allowed effect combinations.
- Be careful with build tooling/TS upgrades; run the full build and typecheck, then test the actual package consumers.

## Dependencies/security

- Run `npm audit --omit=dev` for production dependencies and `npm audit` for the full dev tree; distinguish runtime vs build-time risk.
- Keep `package-lock.json` in sync; avoid speculative major upgrades without a test plan.
- Current v0.1.8 tree: production audit reported 0 vulnerabilities; the full tree had 1 low dev dependency advisory at analysis time. Re-run on every dependency update.
- Review advisories affecting bundling/sharpening/image optimization/type validation, not just direct dependencies.
- Pin/verify toolchain behavior; install scripts may be blocked by strict npm policies, so test builds in the target environment.

## Incident triage

- Blank canvas: height/visibility, effect name/registration, shader/program, texture, context loss, device/worker fallback.
- Console errors: unknown effect, hot-update failure, cleanup/error isolation, worker init failure, SSR/hydration.
- Jank/leaks: `getStats()` contexts/loops/FPS, repeated mount/unmount, long sessions, missing cleanup/workers.
- Build/package failures: entry points, declarations, externals (React), minify/IIFE global, lockfile/toolchain.
- Wrong behavior: option names/effect-specific defaults, device gating, combo restrictions (`tilt-3d` + `magnetic`), media/CORS/chroma key.
- Old docs: reconcile stale counts/examples before using them as truth; update known issues.

## Docs triage

Before relying on legacy docs, check:

- `docs/reference/known-issues.md` currently says 7 effects (stale).
- `docs/overview.md`, `docs/effects/_catalog.md`, `docs/reference/faq-troubleshooting.md`, and `docs/manifest.json` say 16 (stale vs 25).
- `README.md`/`package.json`/public docs say 25 (12 + 13).
- Effect pages cover only 16 locally; the other 9 are public-only.

Update or explicitly flag stale docs as part of any maintenance release. See [docs-devrel.md](docs-devrel.md).

## Do / don’t

Do preserve compatibility, verify all entries/bundles, test cleanup/SSR/StrictMode, and document migration risks.

Don’t expose internal variants as public effects, edit `dist/`, assume old counts/options are current, or upgrade majors without a consumer/test plan.