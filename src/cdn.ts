import { FluxFX } from './index';
import { defineFluxElements } from './elements/pendulumElement';

function autoBoot(): void {
    defineFluxElements();
    FluxFX.init();
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
    } else {
        autoBoot();
    }
}

export default FluxFX;
