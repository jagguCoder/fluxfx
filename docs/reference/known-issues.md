---
id: known-issues
title: Known Issues — Docs Mein Inconsistencies (Review Ke Liye)
type: meta
tags: [known-issues, inconsistencies, todo, review]
related: [usage-react, usage-nextjs, effect-fluid, effect-ink, effect-aetheria]
---

# Known Issues / Docs Inconsistencies

Ye file original source docs ko merge karte waqt mili inconsistencies list karti hai. RAG ko galat jawab dene se bachane ke liye inhe resolve karna chahiye.

## 1. useFX mein colors: `colors` array vs `color1..3`

- Kuch docs mein `useFX(..., { colors: ['#0f172a', ...] })` (array) hai.
- Kuch docs mein `useFX(..., { color1, color2, color3 })` hai.
- **Is docs set mein:** `usage/react.md` `colors` array use karta hai. Effect files dono forms mention karti hain.
- **TODO:** confirm karein ki actual code kaunsa accept karta hai (ya dono).

## 2. Next.js: 'use client' kab zaroori hai

- Early architecture note mein likha tha ki components pre-configured `'use client'` ke saath aate hain aur Server Components mein seedha import ho sakte hain.
- Baad ke Next.js guide mein kaha gaya hai ki jis component mein FX use ho uske top par `'use client'` likhna padega.
- **Is docs set mein:** guide wala rule follow kiya gaya hai (`'use client'` likhein).
- **TODO:** confirm karein ki package ke components mein directive pehle se hai ya nahi.

## 3. Import paths alag-alag

- `'../src/react'`, `'./src/react'`, `'fluxfx/react'`, `'/src/index.ts'` — sab alag examples mein aaye hain.
- **TODO:** final package name / public import path decide karke ek hi use karein.

## 4. fluid / ink / aetheria ke defaults aur types missing

- In effects ke options sirf names + description tak documented hain; defaults aur ranges nahi hain.
- `aetheria` ke `lightMode` aur `absorptionGain` ka type/range documented nahi.
- **TODO:** in effects ke liye `aurora.md` jaisi full options table (default values ke saath) bharein.

## 5. DOM effects ka `speed` option

- Effects catalog mein `tilt-3d` aur `magnetic` ke props mein `speed` listed hai, lekin dono effect docs ki options tables mein `speed` nahi hai.
- **TODO:** `speed` ka meaning aur default document karein.

## 6. Effect count purana tha

- Pehli architecture note mein "four foundational effects" likha tha. Ab 7 effects hain; is docs set mein 7 hi consistently use hue hain.
