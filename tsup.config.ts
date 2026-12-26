import { defineConfig } from 'tsup';

export default defineConfig([
    {
        entry: { index: 'src/index.ts' },
        format: ['esm', 'cjs'],
        dts: true,
        minify: true,
    },
    {
        entry: { 'fluxfx.min': 'src/cdn.ts' },
        format: ['iife'],
        globalName: 'FluxFXCDN',
        outExtension: () => ({ js: '.js' }),
        minify: true,
    },
    {
        entry: { react: 'src/react/index.tsx' },
        format: ['esm', 'cjs'],
        dts: true,
        external: ['react', 'react-dom'],
        minify: true,
        banner: {
            js: "'use client';",
        },
    },
    {
        entry: { elements: 'src/elements/index.ts' },
        format: ['esm', 'cjs'],
        dts: true,
        minify: true,
    },
    {
        entry: { astro: 'src/astro/index.ts' },
        format: ['esm', 'cjs'],
        dts: true,
        minify: true,
    },
    {
        entry: { 'fluxfx-runtime': 'src/wpModular.ts' },
        outDir: 'dist/wp-modular',
        format: ['esm'],
        splitting: true,
        clean: true,
        dts: false,
        minify: true,
    },
]);
