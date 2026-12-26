import { engine } from '../core/Engine';
import { pendulumEffect } from '../effects/dom/pendulum';
import type { FXOptions } from '../core/types';

// Register only pendulum on the shared global FluxEngine (keeps /elements ~20 KB instead of 271 KB)
engine.register(pendulumEffect);

const BaseHTMLElement: typeof HTMLElement =
    typeof HTMLElement !== 'undefined'
        ? HTMLElement
        : (class {} as unknown as typeof HTMLElement);

const NUM_ATTRS: ReadonlyArray<[string, keyof FXOptions]> = [
    ['badge-size', 'badgeSize'],
    ['rope-width', 'ropeWidth'],
    ['rope-length', 'ropeLength'],
    ['rope-flex', 'ropeFlex'],
    ['badge-inertia', 'badgeInertia'],
    ['max-angle', 'maxAngle'],
    ['pivot-x', 'pivotX'],
    ['pivot-y', 'pivotY'],
    ['gravity', 'gravity'],
    ['damping', 'damping'],
    ['speed', 'speed'],
];

const BOOL_ATTRS: ReadonlyArray<[string, keyof FXOptions]> = [
    ['auto-swing', 'autoSwing'],
    ['draggable', 'draggable'],
    ['cycle-on-swing', 'cycleOnSwing'],
    ['clip-both', 'clipBoth'],
    ['allow-html', 'allowHtml'],
    ['rope-halo', 'ropeHalo'],
    ['dynamic-shadow', 'dynamicShadow'],
    ['badge-glint', 'badgeGlint'],
    ['interactive', 'interactive'],
    ['respect-reduced-motion', 'respectReducedMotion'],
];

const STR_ATTRS: ReadonlyArray<[string, keyof FXOptions]> = [
    ['badge', 'badge'],
    ['badge-image', 'badgeImage'],
    ['badge-alt', 'badgeAlt'],
    ['badge-bg', 'badgeBg'],
    ['badge-color', 'badgeColor'],
    ['badge-radius', 'badgeRadius'],
    ['rope-color', 'ropeColor'],
];

export class FluxPendulumElement extends BaseHTMLElement {
    static observedAttributes = [
        ...STR_ATTRS.map(([a]) => a),
        ...NUM_ATTRS.map(([a]) => a),
        ...BOOL_ATTRS.map(([a]) => a),
    ];

    private cleanup: (() => void) | null = null;
    private pendingMount = false;

    private readOptions(): FXOptions {
        const opts: FXOptions = {};

        for (const [attr, key] of STR_ATTRS) {
            const val = this.getAttribute(attr);
            opts[key] = val !== null ? val : undefined;
        }

        for (const [attr, key] of NUM_ATTRS) {
            const raw = this.getAttribute(attr);
            opts[key] =
                raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw))
                    ? Number(raw)
                    : undefined;
        }

        for (const [attr, key] of BOOL_ATTRS) {
            if (this.hasAttribute(attr)) {
                const raw = (this.getAttribute(attr) ?? '').trim().toLowerCase();
                opts[key] = raw === '' || raw === 'true';
            } else {
                opts[key] = undefined;
            }
        }

        return opts;
    }

    private mountEffect(): void {
        if (!this.isConnected) return;
        this.cleanup?.();
        this.cleanup = engine.apply(this, 'pendulum', this.readOptions());
    }

    connectedCallback(): void {
        if (typeof window === 'undefined') return;
        if (!this.style.display) {
            this.style.display = 'block';
        }
        // Defer by one microtask if children are still streaming in during HTML parse
        if (this.childNodes.length === 0 && document.readyState === 'loading') {
            if (!this.pendingMount) {
                this.pendingMount = true;
                queueMicrotask(() => {
                    this.pendingMount = false;
                    this.mountEffect();
                });
            }
            return;
        }
        this.mountEffect();
    }

    attributeChangedCallback(): void {
        if (!this.cleanup) return;
        engine.update(this, 'pendulum', this.readOptions());
    }

    disconnectedCallback(): void {
        this.pendingMount = false;
        this.cleanup?.();
        this.cleanup = null;
    }
}

export function defineFluxElements(): void {
    if (typeof window === 'undefined' || typeof customElements === 'undefined') {
        return;
    }
    if (!customElements.get('flux-pendulum')) {
        customElements.define('flux-pendulum', FluxPendulumElement);
    }
}
