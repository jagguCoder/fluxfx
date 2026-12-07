import { FluxFX } from '../index';
import { defineFluxElements } from '../elements/pendulumElement';

let astroBound = false;

/**
 * SSR-safe Astro bootstrapper.
 * - Registers <flux-pendulum> custom element (zero React required)
 * - Scans [data-fx] elements on initial load & Astro <ClientRouter /> page-load
 * - Cleanly destroys active effects on astro:before-swap to prevent RAF/WebGL leaks
 */
export function initFluxAstro(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    defineFluxElements();

    const mount = () => {
        FluxFX.scan(document);
    };

    if (!astroBound) {
        astroBound = true;
        document.addEventListener('astro:before-swap', () => {
            FluxFX.destroyAll();
        });
        document.addEventListener('astro:page-load', mount);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mount, { once: true });
    } else {
        mount();
    }
}

export { FluxFX, defineFluxElements };
