---
name: fluxfx-docs-devrel
description: Use when updating FluxFX documentation, llms.txt, the RAG manifest, README, effect pages, SEO/devrel content, or release documentation.
---

# FluxFX Docs DevRel

Use this skill for documentation structure, `llms.txt`, manifest maintenance, README/effect pages, SEO/LLM discoverability, release docs, and docs QA. For API accuracy, pair it with [library-api-dx.md](library-api-dx.md); for creative claims, use [creative-technologist.md](creative-technologist.md).

## Source of truth and coverage warning

The source code, TypeScript types, and public docs are authoritative. The local `docs/` tree is a snapshot:

- 16 local effect pages exist.
- The library/public site covers 25 effects: 12 WebGL2 + 13 DOM.
- `README.md`, `docs/overview.md`, `docs/effects/_catalog.md`, `docs/reference/faq-troubleshooting.md`, and `docs/manifest.json` currently say 16 (8 + 8).
- `docs/reference/known-issues.md` says 7 effects.
- `package.json` says 25 (12 + 13).

Do not propagate stale counts. When adding the 9 missing local pages, update the catalog, manifest, `llms.txt`, and any summary pages together. The missing effects are `starfield-warp`, `smoke`, `fire-embers`, `warp-trails`, `card-reveal`, `typewriter`, `count-up`, `cursor-trail`, and `flip-card`.

## Documentation map

- `README.md`: package summary, install, quick starts, integrations, links.
- `docs/getting-started.md`: install/build and first effect.
- `docs/overview.md`: concept/architecture/use cases.
- `docs/effects/_catalog.md`: effect/options/use-case catalog.
- `docs/effects/*.md`: per-effect pages (currently 16).
- `docs/usage/*.md`: HTML, React, Next.js recipes.
- `docs/reference/engine-api.md`, `faq-troubleshooting.md`, `known-issues.md`, `declarative-scenes.md`.
- `docs/manifest.json`: RAG/manifest entries.
- `docs/llms.txt`: machine-readable overview for LLMs/search.
- `docs/skills/fluxfx/`: agent skills, starting with the master router.

## `llms.txt` guidelines

`docs/llms.txt` should be a stable, machine-readable overview, not a dump of every page. Include:

- Title, one-paragraph summary, version/package/repo/docs links.
- Start-here links and install command.
- Package exports/entries.
- Minimal HTML/React examples.
- All 25 effects grouped 12 WebGL2 / 13 DOM, with accurate descriptions.
- Local vs public documentation coverage; mark the 9 missing local pages clearly.
- Engine/performance summary and `getStats()` highlights.
- Agent-skill links (master router + focused guides).
- Compatibility/careful-claims section: WebGL2, worker/fallback, performance targets not guarantees, reduced motion, no AI API, version/license check.

Keep counts consistent: 12 + 13 = 25. Avoid 16, 15, 8 + 7, 8 + 8, or 7. Use relative links for local docs and absolute public URLs for the public site. Validate every link and effect name.

## Manifest guidelines

`docs/manifest.json` is a RAG/index manifest. Each document typically includes:

- `id`, `title`, `type`, `tags`, `path`, optional `related`.
- Paths are generally relative to `docs/`; the manifest's index entry uses `README.md` at the repo root.
- Ensure every path exists and every local effect page has a catalog/manifest entry.
- Use stable IDs and descriptive tags; keep `related` graphs useful but not circular.
- When adding the 9 missing effect pages, add catalog rows and manifest entries, then update `llms.txt` coverage.

Do not add broken paths or duplicate IDs. If a doc is intentionally excluded, explain why rather than leaving a stale entry.

## Effect/page template

A practical effect page includes:

- Frontmatter: `id`, `title`, `type`, `tags`, `related`.
- One-line summary and when to use it.
- HTML usage with a non-zero-height container and copyable code.
- React/Next usage (when relevant), including `'use client'`/client boundary notes.
- Options/props table with types/defaults/notes; point to source/types for edge cases.
- Combining/constraints (for example `tilt-3d` + `magnetic` restrictions).
- Use cases and anti-patterns.
- Performance/accessibility/reduced-motion notes.
- Related effects/pages and media/asset requirements.

Use clear H2/H3 structure because some manifests chunk by `##`. Keep code samples accurate to the current exports/options. Do not claim defaults that are not in the source/docs.

## SEO and LLM discoverability

- Descriptive titles and H1/H2 structure; one topic per page.
- Summary first, then actionable steps/options/examples.
- Tables for options/use cases; code blocks with language tags.
- Stable links and related docs; avoid orphan pages.
- Use plain language and precise effect names; avoid fluff and unsupported claims.
- For LLM/search files, include key facts early: package name, version, effect counts, install, entries, boundaries.
- Add alt text/asset descriptions for media; keep assets referenced by real paths.
- Do not publish benchmark numbers without environment/method context.

## DevRel and release docs

- Quick start should be copy-pasteable and framework-specific.
- Provide framework recipes (HTML, React/Next, Astro, custom elements) and common troubleshooting.
- Use Examples Hub/landing patterns as inspiration, not as the only documentation.
- Capture feedback/frequent issues; update known issues rather than hiding them.
- Release docs should cover version, changes, breaking changes, migration notes, deprecations, and verification steps.
- Keep README claims aligned with `package.json` and the public docs.
- If syncing to the docs site, update its navigation/effect catalog/sitemap/llms assets consistently; this repo's markdown docs and the docs site are separate artifacts.

## Docs QA checklist

- Counts: 12 WebGL + 13 DOM = 25; local coverage explicitly stated.
- Every local link, manifest path, code sample, and asset exists.
- Effect names/props match source/types; no invented options/defaults.
- Code samples compile conceptually and use correct APIs/elements (not selector strings where an element is required).
- Frontmatter/IDs/tags are valid; no duplicates; chunking/H2 structure is sensible.
- `llms.txt` links resolve; public links are correct.
- Build/typecheck passes for source/docs-driven changes; run the docs build if publishing the site.
- Known stale files (`known-issues.md` 7, FAQ/catalog/manifest/README/overview 16) are updated or explicitly flagged.
- Commit only when asked; report what changed and what remains stale.

## Do / don’t

Do keep one source of truth, state coverage gaps, and update dependent docs together.

Don’t invent effect pages/options, copy stale counts, publish unverified performance claims, or leave the manifest/catalog/llms out of sync.