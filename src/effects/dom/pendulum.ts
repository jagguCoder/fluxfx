import type { FXOptions, FXPlugin } from '../../core/types';
import { pendulumWipeEffect } from './pendulumWipe';

type PendulumAnchor = NonNullable<FXOptions['anchor']>;

interface PendulumConfig {
    anchor: PendulumAnchor;
    length: number | null;
    gravity: number;
    damping: number;
    maxAngle: number;
    initialAngle: number;
    sensitivity: number;
    speed: number;
    interactive: boolean;
    respectReducedMotion: boolean;
    autoSwing?: boolean;
}

const ANCHOR_ORIGIN: Record<PendulumAnchor, string> = {
    'top-left': '0% 0%',
    'top-center': '50% 0%',
    'top-right': '100% 0%',
    'center-left': '0% 50%',
    center: '50% 50%',
    'center-right': '100% 50%',
    'bottom-left': '0% 100%',
    'bottom-center': '50% 100%',
    'bottom-right': '100% 100%',
};

const ANCHORS = Object.keys(ANCHOR_ORIGIN) as PendulumAnchor[];
const FIXED_STEP = 1 / 120;
const SETTLE_ANGLE = 0.0007;
const SETTLE_VELOCITY = 0.004;

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function numberOption(options: FXOptions, key: keyof FXOptions, fallback: number): number {
    const value = options[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function booleanOption(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
        if (value.toLowerCase() === 'true') return true;
        if (value.toLowerCase() === 'false') return false;
    }
    return fallback;
}

/**
 * Arithmetic-geometric mean (AGM). Quadratic convergence to machine precision.
 */
function agm(a: number, b: number): number {
    for (let i = 0; i < 16; i++) {
        const an = (a + b) * 0.5;
        const bn = Math.sqrt(a * b);
        if (Math.abs(an - bn) < 1e-15) return an;
        a = an;
        b = bn;
    }
    return (a + b) * 0.5;
}

/**
 * Complete elliptic integral of the first kind K(k), modulus k in [0,1).
 * K(k) = pi / (2 * agm(1, sqrt(1 - k^2)))
 */
function completeEllipticIntegralK(k: number): number {
    const k2 = clamp(k * k, 0, 0.9999999999);
    const complementary = Math.sqrt(1 - k2);
    return Math.PI / (2 * agm(1, complementary));
}

/**
 * Exact natural angular frequency of the nonlinear pendulum:
 *   theta'' + (g/L) * sin(theta) = 0
 *   T(theta0) = 4 * sqrt(L/g) * K(sin(theta0/2))
 *   omega0 = pi / (2 * sqrt(L/g) * K(sin(theta0/2)))
 *
 * Small-angle limit: omega0 -> sqrt(g/L).
 */
function exactPendulumOmega0(L: number, g: number, theta0: number): number {
    if (L <= 0 || g <= 0) return 2.1;
    const k = Math.sin(Math.abs(theta0) * 0.5);
    const K = completeEllipticIntegralK(k);
    const denom = 2 * Math.sqrt(L / Math.max(0.01, g)) * K;
    return denom <= 0 ? 2.1 : Math.PI / denom;
}

function parseConfig(options: FXOptions): PendulumConfig {
    const anchor = options.anchor;
    const rawLength = numberOption(options, 'length', 0);
    const maxAngle = clamp(numberOption(options, 'maxAngle', 35), 1, 85);

    return {
        anchor: typeof anchor === 'string' && ANCHORS.includes(anchor) ? anchor : 'top-center',
        length: rawLength > 0 ? clamp(rawLength, 8, 4000) : null,
        gravity: clamp(numberOption(options, 'gravity', 980), 0, 5000),
        damping: clamp(numberOption(options, 'damping', 1.1), 0, 30),
        maxAngle,
        initialAngle: clamp(numberOption(options, 'initialAngle', 12), -maxAngle, maxAngle),
        sensitivity: clamp(numberOption(options, 'sensitivity', 4), 0, 20),
        speed: clamp(numberOption(options, 'speed', 1), 0.1, 4),
        interactive: booleanOption(options.interactive, true),
        respectReducedMotion: booleanOption(options.respectReducedMotion, true),
        autoSwing: booleanOption(options.autoSwing, true),
    };
}

/** A damped, event-driven physical pendulum for any DOM element (or Q&A wipe when slides/badge are configured). */
export const pendulumEffect: FXPlugin = {
    name: 'pendulum',
    mount(el, initialOptions) {
        if (
            initialOptions.slides !== undefined ||
            initialOptions.badge !== undefined ||
            initialOptions.badgeImage !== undefined ||
            initialOptions.ropeLength !== undefined ||
            initialOptions.cycleOnSwing !== undefined ||
            initialOptions.clipBoth !== undefined ||
            initialOptions.onSlideChange !== undefined ||
            el.querySelector(
                'template[data-pair], template[data-flux-pair], [data-flux-pair], :scope > [data-flux-base], :scope > [data-flux-reveal]'
            ) !== null
        ) {
            return pendulumWipeEffect.mount(el, initialOptions);
        }
        let config = parseConfig(initialOptions);
        const reducedMotionQuery =
            typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : null;
        let isReducedMotion = config.respectReducedMotion && (reducedMotionQuery?.matches ?? false);
        let isPaused = false;
        let isActive = false;
        let wake: (() => void) | null = null;
        let angularVelocity = 0;
        let pointerX: number | null = null;
        let angle = isReducedMotion ? 0 : (config.initialAngle * Math.PI) / 180;
        let resolvedLength = config.length ?? Math.max(40, el.getBoundingClientRect().height * 0.5);

        // Exact nonlinear pendulum frequency based on amplitude & length.
        let maxAngleRad = (config.maxAngle * Math.PI) / 180;
        const initialRad = Math.abs(angle);
        let amplitudeRad = Math.max(initialRad, maxAngleRad * 0.5);
        let omega0 = exactPendulumOmega0(resolvedLength, config.gravity, amplitudeRad) * config.speed;
        let omega0Sq = omega0 * omega0;

        const style = el.style as CSSStyleDeclaration & { rotate: string };
        const usesIndividualRotate = 'rotate' in el.style;
        const originalRotate = style.rotate;
        const originalTransform = el.style.transform;
        const originalTransformOrigin = el.style.transformOrigin;
        const computedTransform = getComputedStyle(el).transform;
        const fallbackBaseTransform =
            computedTransform && computedTransform !== 'none' ? computedTransform : '';

        const writeAngle = () => {
            const degrees = ((angle * 180) / Math.PI).toFixed(3);
            if (usesIndividualRotate) {
                style.rotate = `${degrees}deg`;
            } else {
                el.style.transform = `${fallbackBaseTransform ? `${fallbackBaseTransform} ` : ''}rotate(${degrees}deg)`;
            }
        };

        const updateOrigin = () => {
            el.style.transformOrigin = ANCHOR_ORIGIN[config.anchor];
        };

        const syncActivity = () => {
            const acceleration =
                -omega0Sq * Math.sin(angle) -
                (config.damping * 0.2) * omega0 * angularVelocity;
            isActive =
                !isPaused &&
                !isReducedMotion &&
                config.autoSwing !== false &&
                (Math.abs(angularVelocity) > SETTLE_VELOCITY ||
                    Math.abs(acceleration) > SETTLE_VELOCITY);
            if (isActive) wake?.();
        };

        const onPointerMove = (event: PointerEvent) => {
            if (!config.interactive || isPaused || isReducedMotion) return;
            if (pointerX === null) {
                pointerX = event.clientX;
                return;
            }
            const deltaX = event.clientX - pointerX;
            pointerX = event.clientX;
            if (Math.abs(deltaX) < 0.2 || config.sensitivity === 0) return;

            const impulse = (-deltaX / Math.max(20, resolvedLength)) * config.sensitivity;
            angularVelocity = clamp(angularVelocity + impulse, -12, 12);
            syncActivity();
        };

        const onPointerLeave = () => {
            pointerX = null;
        };

        const handleReducedMotionChange = (matches: boolean) => {
            const next = config.respectReducedMotion && matches;
            if (next === isReducedMotion) return;
            isReducedMotion = next;
            if (next) {
                angle = 0;
                angularVelocity = 0;
                isActive = false;
                writeAngle();
            }
        };

        const onReducedMotionChange = (event: MediaQueryListEvent) => {
            handleReducedMotionChange(event.matches);
        };

        const onResize = () => {
            if (config.length === null) {
                const nextLen = Math.max(40, el.getBoundingClientRect().height * 0.5);
                if (nextLen !== resolvedLength) {
                    resolvedLength = nextLen;
                    omega0 = exactPendulumOmega0(resolvedLength, config.gravity, amplitudeRad) * config.speed;
                    omega0Sq = omega0 * omega0;
                }
            }
        };

        const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
        resizeObserver?.observe(el);

        if (reducedMotionQuery?.addEventListener) {
            reducedMotionQuery.addEventListener('change', onReducedMotionChange);
        } else {
            reducedMotionQuery?.addListener?.(onReducedMotionChange);
        }

        el.addEventListener('pointermove', onPointerMove, { passive: true });
        el.addEventListener('pointerleave', onPointerLeave, { passive: true });
        el.addEventListener('pointercancel', onPointerLeave, { passive: true });

        updateOrigin();
        writeAngle();
        syncActivity();

        return {
            update(_time, delta) {
                if (!isActive || isPaused || isReducedMotion) return;

                // Symplectic Euler integration; speed is already baked into omega0.
                let remaining = clamp(delta, 0, 0.05);
                while (remaining > 0) {
                    const step = Math.min(FIXED_STEP, remaining);
                    const acceleration =
                        -omega0Sq * Math.sin(angle) -
                        (config.damping * 0.2) * omega0 * angularVelocity;
                    angularVelocity += acceleration * step;
                    angle += angularVelocity * step;

                    if (angle > maxAngleRad) {
                        angle = maxAngleRad;
                        if (angularVelocity > 0) angularVelocity = 0;
                    } else if (angle < -maxAngleRad) {
                        angle = -maxAngleRad;
                        if (angularVelocity < 0) angularVelocity = 0;
                    }
                    remaining -= step;
                }

                const acceleration =
                    -omega0Sq * Math.sin(angle) -
                    (config.damping * 0.2) * omega0 * angularVelocity;
                if (
                    Math.abs(angle) < SETTLE_ANGLE &&
                    Math.abs(angularVelocity) < SETTLE_VELOCITY &&
                    Math.abs(acceleration) < SETTLE_VELOCITY
                ) {
                    if (config.gravity > 0) angle = 0;
                    angularVelocity = 0;
                    isActive = false;
                }
                writeAngle();
            },
            setOptions(nextOptions) {
                config = parseConfig(nextOptions);
                maxAngleRad = (config.maxAngle * Math.PI) / 180;
                resolvedLength = config.length ?? Math.max(40, el.getBoundingClientRect().height * 0.5);
                amplitudeRad = Math.max(Math.abs(angle), maxAngleRad * 0.5);
                omega0 = exactPendulumOmega0(resolvedLength, config.gravity, amplitudeRad) * config.speed;
                omega0Sq = omega0 * omega0;
                angle = clamp(angle, -maxAngleRad, maxAngleRad);
                updateOrigin();
                writeAngle();
                if (reducedMotionQuery) handleReducedMotionChange(reducedMotionQuery.matches);
                syncActivity();
            },
            resize: onResize,
            isIdle() {
                return !isActive || isPaused || isReducedMotion;
            },
            onWake(callback) {
                wake = callback;
            },
            pause() {
                isPaused = true;
                pointerX = null;
            },
            resume() {
                isPaused = false;
                syncActivity();
            },
            destroy() {
                wake = null;
                isActive = false;
                resizeObserver?.disconnect();
                if (reducedMotionQuery?.removeEventListener) {
                    reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
                } else {
                    reducedMotionQuery?.removeListener?.(onReducedMotionChange);
                }
                el.removeEventListener('pointermove', onPointerMove);
                el.removeEventListener('pointerleave', onPointerLeave);
                el.removeEventListener('pointercancel', onPointerLeave);
                style.rotate = originalRotate;
                el.style.transform = originalTransform;
                el.style.transformOrigin = originalTransformOrigin;
            },
        };
    },
};
