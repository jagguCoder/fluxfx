import { FluxFX } from '../index';
import { defineFluxElements } from '../elements/pendulumElement';

let astroBound = false;
let domReadyBound = false;

/**
 * SSR-safe Astro bootstrapper.
 * - Registers <flux-pendulum> custom element (zero React required)
 * - Scans [data-fx] elements on initial load & Astro <ClientRouter /> page-load
 * - Destroys only non-persisted effects on astro:before-swap (protects transition:persist)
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
            FluxFX.destroyTransient();
        });
        document.addEventListener('astro:page-load', mount);
    }

    if (document.readyState === 'loading') {
        if (!domReadyBound) {
            domReadyBound = true;
            document.addEventListener(
                'DOMContentLoaded',
                () => {
                    domReadyBound = false;
                    mount();
                },
                { once: true }
            );
        }
    } else {
        mount();
    }
}

export { FluxFX, defineFluxElements };
