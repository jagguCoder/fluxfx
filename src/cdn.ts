import { FluxFX } from './index';

function autoBoot(): void {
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