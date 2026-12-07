import { FluxFX } from '../index';
import type { FXOptions } from '../core/types';

const BaseHTMLElement: typeof HTMLElement =
    typeof HTMLElement !== 'undefined'
        ? HTMLElement
        : (class {} as unknown as typeof HTMLElement);

export class FluxPendulumElement extends BaseHTMLElement {
    static observedAttributes = [
        'badge',
        'badge-image',
        'badge-alt',
        'badge-size',
        'rope-color',
        'rope-width',
        'rope-length',
        'pivot-x',
        'pivot-y',
        'gravity',
        'damping',
        'speed',
        'auto-swing',
        'draggable',
        'cycle-on-swing',
        'clip-both',
        'allow-html',
    ];

    private cleanup: (() => void) | null = null;

    private readOptions(): FXOptions {
        const opts: FXOptions = {};

        const badge = this.getAttribute('badge');
        if (badge !== null) opts.badge = badge;

        const badgeImage = this.getAttribute('badge-image');
        if (badgeImage !== null) opts.badgeImage = badgeImage;

        const badgeAlt = this.getAttribute('badge-alt');
        if (badgeAlt !== null) opts.badgeAlt = badgeAlt;

        const ropeColor = this.getAttribute('rope-color');
        if (ropeColor !== null) opts.ropeColor = ropeColor;

        const numAttrs: Array<[string, keyof FXOptions]> = [
            ['badge-size', 'badgeSize'],
            ['rope-width', 'ropeWidth'],
            ['rope-length', 'ropeLength'],
            ['pivot-x', 'pivotX'],
            ['pivot-y', 'pivotY'],
            ['gravity', 'gravity'],
            ['damping', 'damping'],
            ['speed', 'speed'],
        ];
        for (const [attr, key] of numAttrs) {
            const raw = this.getAttribute(attr);
            if (raw !== null && raw.trim() !== '' && !Number.isNaN(Number(raw))) {
                opts[key] = Number(raw);
            }
        }

        const boolAttrs: Array<[string, keyof FXOptions]> = [
            ['auto-swing', 'autoSwing'],
            ['draggable', 'draggable'],
            ['cycle-on-swing', 'cycleOnSwing'],
            ['clip-both', 'clipBoth'],
            ['allow-html', 'allowHtml'],
        ];
        for (const [attr, key] of boolAttrs) {
            if (this.hasAttribute(attr)) {
                const raw = (this.getAttribute(attr) ?? '').trim().toLowerCase();
                opts[key] = raw === '' || raw === 'true';
            }
        }

        return opts;
    }

    connectedCallback(): void {
        if (typeof window === 'undefined') return;
        if (!this.style.display) {
            this.style.display = 'block';
        }
        this.cleanup?.();
        this.cleanup = FluxFX.apply(this, 'pendulum', this.readOptions());
    }

    attributeChangedCallback(): void {
        if (!this.cleanup) return;
        FluxFX.update(this, 'pendulum', this.readOptions());
    }

    disconnectedCallback(): void {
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
