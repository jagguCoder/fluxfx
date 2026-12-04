---
id: docs-index
title: FluxFX Docs — Index
type: index
tags: [fluxfx, docs, index, rag]
---

# FluxFX Docs

FluxFX ek reusable front-end animation library hai (WebGL2 + DOM effects). Ye folder RAG (retrieval) ke liye design kiya gaya hai — har file self-contained hai aur apna context khud batati hai.

## Folder Structure

```
docs/
├── README.md                  ← ye file (index)
├── overview.md                ← FluxFX kya hai, architecture, kab use / kab nahi
├── getting-started.md         ← install, setup, pehla effect
├── effects/
│   ├── _catalog.md            ← saare 11 effects ek table mein
│   ├── aurora.md
│   ├── liquid-metal.md
│   ├── fluid.md
│   ├── ink.md
│   ├── aetheria.md
│   ├── prism-3d.md
│   ├── brush-reveal.md
│   ├── spotlight.md
│   ├── tilt-3d.md
│   ├── magnetic.md
│   └── depth-carousel.md
├── usage/
│   ├── html.md                ← data-fx-* attributes
│   ├── react.md               ← components + useFX
│   └── nextjs.md              ← App Router + 'use client'
├── reference/
│   ├── engine-api.md          ← init, apply, destroyAll, getStats, effects combine
│   ├── faq-troubleshooting.md ← Q&A format
│   └── known-issues.md        ← docs mein jo inconsistencies hain (review ke liye)
└── manifest.json              ← machine-readable list (RAG ingestion ke liye)
```

## Kaunsa Sawaal Kahan Milega

| Sawaal | File |
|---|---|
| FluxFX kya hai, kaise kaam karta hai? | `overview.md` |
| Install / setup kaise karein? | `getting-started.md` |
| Koi specific effect ke options / defaults? | `effects/<effect-name>.md` |
| Saare effects ek nazar mein? | `effects/_catalog.md` |
| HTML mein `data-fx-*` kaise likhein? | `usage/html.md` |
| React / Next.js mein kaise use karein? | `usage/react.md`, `usage/nextjs.md` |
| `init`, `apply`, `destroyAll`, effects combine? | `reference/engine-api.md` |
| Kuch kaam nahi kar raha | `reference/faq-troubleshooting.md` |

## RAG Ke Liye Conventions

1. **Har file ke top par frontmatter** hai (`id`, `title`, `type`, `tags`, `related`) — isse metadata filtering aur citation easy hoti hai.
2. **Chunking:** `## H2` heading par split karein. Har H2 section apne aap mein poora hai (effect ka naam section ke andar repeat kiya gaya hai, "ye effect" jaise vague references nahi).
3. **Ek effect = ek file.** "aurora ke options kya hain?" jaisa query seedha `effects/aurora.md` par land karega.
4. **Consistent terms:** effect ke naam hamesha backticks mein (`aurora`, `liquid-metal`), HTML attribute `data-fx-*`, JS option camelCase.
5. **Language:** Hinglish (Hindi + English). Retrieval ke liye English keywords frontmatter `tags` mein diye gaye hain.
6. **Unknown values** (jo abhi documented nahi hain) `—` ya "documented nahi" se mark hain — kuch guess nahi kiya gaya.
