---
name: fluxfx-future-2027
description: Use for forward-looking FluxFX planning, 2027 themes, experiments, roadmap tradeoffs, and new capability hypotheses. This is speculative planning, not a commitment or current feature list.
---

# FluxFX Future 2027

Use this skill for roadmap/planning conversations, speculative capabilities, 2027 positioning, experiment design, and tradeoff analysis. Do not present any item here as a shipped feature or committed roadmap. Verify current capabilities in the source and public docs before making claims.

## Purpose

Help answer: what should FluxFX explore toward 2027, what evidence would justify it, and what should it deliberately not do? The library’s current identity is a zero-dependency, HTML-first WebGL2/DOM animation engine with 25 effects, framework integrations, and a strong focus on performance/cleanup. Future work should extend that identity rather than scatter into unrelated tooling.

## 2027 themes

These are lenses, not predictions:

- **Agent-friendly documentation:** `llms.txt`, focused skills, machine-readable manifests, and copy-paste examples that stay synchronized with code.
- **AI-assisted workflows, not an AI API:** FluxFX remains a renderer/animation library. AI can help generate media, code, or docs, but the library should not become a model/agent service.
- **Performance and energy:** frame rate is only one metric; consider battery, memory, context usage, long sessions, and low-end devices.
- **Modern graphics:** WebGL2 is the current foundation. WebGPU/other APIs may be worth exploration, but only with real support, fallback, and maintenance analysis.
- **Media pipelines:** sprite/video/atlas workflows, chroma key, avatar poses, and media optimization/fallbacks could become more first-class.
- **Composition/declarative scenes:** the existing scene PoC could evolve toward a validated schema/editor/tooling story, with clear stability boundaries.
- **Framework/interop:** more precise React/Next/Astro guidance, custom elements, and bundle/entry optimization as consumer stacks evolve.
- **Accessibility/reduced motion:** stronger defaults and verification for motion-sensitive users, not just an option.
- **Package economics:** bundle size, duplicate entry-point code, tree-shaking, and declaration quality matter as the library grows.
- **Long-term support:** legacy modules, browser/toolchain upgrades, and compatibility promises need explicit maintenance policies.

## Candidate experiments

Validate each with evidence before committing. Example table (hypotheses, not plans):

| Idea | Why it might matter | How to validate | Main risks |
| --- | --- | --- | --- |
| WebGPU renderer backend | Modern GPUs/features; potential performance/quality gains | Spike on supported browsers; compare FPS/battery/memory; define WebGL2 fallback | Support/complexity; maintenance; fallback parity; overclaiming |
| Media pipeline helpers | Motion scrub/avatar/brush workflows need optimized assets | Prototype atlas/chroma/optimization; measure load/memory/fps | Scope creep; licensing; format/device coverage |
| Scene schema/editor | Declarative composition could reduce boilerplate | Pilot with real pages; validate compile/mount/cleanup; gather feedback | PoC stability; schema lock-in; tool/maintenance cost |
| Package/entry optimization | Multiple full bundles may duplicate runtime code | Measure package/entry sizes and runtime duplication; test shared chunks/tree-shaking | Build complexity; export/SSR constraints |
| Accessibility defaults/QA | Stronger reduced-motion/fallback behavior | Audit real pages; test motion-sensitive users/AT; add smoke tests | Over-constraining creative use; false assurance |
| New effect families | Address unmet creative/UX needs | Demand/usage evidence; prototype; performance/QA; docs coverage | Scope; maintenance; differentiation from existing effects |
| Framework adapter improvements | Reduce integration friction/errors | Test Next/Astro/React edge cases; measure DX/bundle | Version churn; maintenance surface |

For each experiment, define a thesis, evidence, success metric, rollback, and maintenance cost. Prefer small spikes over roadmap announcements.

## Decision framework

Score candidates on:

- **User/business impact:** does it solve a repeated need or differentiate the product?
- **Evidence:** usage/feedback/benchmarks, not just internal enthusiasm.
- **Effort/complexity:** implementation, testing, docs, media, tooling.
- **Bundle/runtime cost:** size, runtime work, memory/context, device coverage.
- **Compatibility:** existing effects, consumers, browsers, frameworks, SSR/cleanup.
- **Maintenance:** long-term ownership, security/dependency surface, legacy debt.
- **Reversibility:** can it be piloted/shipped incrementally/rolled back?

Use a simple impact/effort/risk view and document why a candidate was deferred. Avoid treating “new tech” as automatically valuable.

## Guardrails

- Do not ship/announce unverified APIs, effect names, or performance claims.
- Do not add an AI backend or imply FluxFX generates media/answers; it remains a visual-effects library.
- Do not break the 25-effect public contract, cleanup semantics, reduced-motion behavior, or framework integrations without a deliberate major-version plan.
- Do not neglect WebGL2 fallback, non-WebGL DOM effects, mobile/low-end devices, or long-session leaks.
- Do not let a roadmap priority override accessibility, content readability, or correct resource cleanup.
- Keep docs/llms.txt/skills in sync with any shipped change; stale docs are a product cost.

## Output template

For a planning request, produce:

1. **Thesis:** the problem/opportunity and why now.
2. **Evidence:** user feedback, usage, benchmarks, support constraints, or precedent.
3. **Options:** smallest experiment, larger investment, and “do nothing/defer.”
4. **Validation:** metric, environment, sample, and success/failure criteria.
5. **Risks/mitigations:** compatibility, performance, maintenance, security, docs.
6. **Recommendation:** pilot/pause/reject, with a clear next step and review point.

Keep the output decision-oriented. If evidence is thin, recommend a spike or defer rather than a commitment.