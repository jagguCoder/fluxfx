import type { FXOptions, FXPlugin } from '../../core/types';
import {
    clamp,
    domBool,
    domNum,
    domStr,
    reducedMotionQuery,
    shouldReduceMotion,
    snapshotStyles,
} from './helpers';

/* ───────────────────────── cursor-trail ───────────────────────── */
interface TrailConfig {
    mode: 'dots' | 'blob';
    count: number;
    size: number;
    color: string;
    opacity: number;
    damping: number;
    mixBlendMode: string;
    zIndex: number;
    hideOnLeave: boolean;
    respectReducedMotion: boolean;
}

function readTrailConfig(options: FXOptions): TrailConfig {
    const mode = domStr(options, 'mode', 'dots');
    return {
        mode: mode === 'blob' ? 'blob' : 'dots',
        count: Math.max(1, Math.min(24, Math.round(domNum(options, 'count', 6)))),
        size: Math.max(2, domNum(options, 'size', 14)),
        color: domStr(options, 'color', Array.isArray(options.colors) && options.colors[0] ? String(options.colors[0]) : 'currentColor'),
        opacity: clamp(domNum(options, 'opacity', 0.6), 0, 1),
        damping: clamp(domNum(options, 'damping', 14), 1, 60),
        mixBlendMode: domStr(options, 'mixBlendMode', 'screen'),
        zIndex: Math.round(domNum(options, 'zIndex', 9995)),
        hideOnLeave: domBool(options, 'hideOnLeave', true),
        respectReducedMotion: domBool(options, 'respectReducedMotion', true),
    };
}

export const cursorTrailEffect: FXPlugin = {
    name: 'cursor-trail',
    mount(el, initialOptions) {
        let cfg = readTrailConfig(initialOptions);
        const rmq = reducedMotionQuery();
        let reduced = shouldReduceMotion(initialOptions);
        let container: HTMLElement | null = null;
        let dots: HTMLElement[] = [];
        let points: Array<{ x: number; y: number; tx: number; ty: number }> = [];
        let pointerInside = false;
        let visible = false;
        let isPaused = false;
        let isDirty = false;
        let wake: (() => void) | null = null;

        const build = () => {
            teardownDom();
            container = document.createElement('div');
            container.setAttribute('data-fx-trail', cfg.mode);
            Object.assign(container.style, {
                position: 'fixed',
                inset: '0',
                pointerEvents: 'none',
                zIndex: String(cfg.zIndex),
                mixBlendMode: cfg.mixBlendMode,
                opacity: '0',
                transition: 'opacity 180ms ease',
                overflow: 'hidden',
            });
            const root = document.body;

            const total = cfg.mode === 'blob' ? 1 : cfg.count;
            for (let i = 0; i < total; i++) {
                const dot = document.createElement('div');
                const t = total <= 1 ? 1 : 1 - (i / (total - 1)) * 0.62;
                const size = cfg.size * (cfg.mode === 'blob' ? 3.2 : t);
                Object.assign(dot.style, {
                    position: 'absolute',
                    left: '0',
                    top: '0',
                    width: size + 'px',
                    height: size + 'px',
                    borderRadius: '999px',
                    background: cfg.color,
                    opacity: String(cfg.opacity * (cfg.mode === 'blob' ? 0.5 : t)),
                    transform: 'translate3d(-100px, -100px, 0)',
                    willChange: 'transform',
                });
                container.appendChild(dot);
                dots.push(dot);
                points.push({ x: 0, y: 0, tx: 0, ty: 0 });
            }
            root.appendChild(container);
        };

        const teardownDom = () => {
            container?.remove();
            container = null;
            dots = [];
            points = [];
            visible = false;
        };

        const setVisible = (on: boolean) => {
            if (!container) return;
            visible = on;
            container.style.opacity = on ? '1' : '0';
        };

        const onMove = (e: PointerEvent) => {
            if (reduced || isPaused) return;
            pointerInside = true;
            if (!visible) setVisible(true);
            if (points.length) {
                points[0].tx = e.clientX;
                points[0].ty = e.clientY;
            }
            isDirty = true;
            wake?.();
        };
        const onLeave = () => {
            pointerInside = false;
            if (cfg.hideOnLeave) setVisible(false);
        };
        const onEnter = () => {
            pointerInside = true;
            setVisible(true);
        };
        const onReducedChange = (e: MediaQueryListEvent) => {
            reduced = cfg.respectReducedMotion && e.matches;
            if (reduced) setVisible(false);
        };

        build();
        window.addEventListener('pointermove', onMove, { passive: true });
        document.addEventListener('pointerleave', onLeave, { passive: true });
        document.addEventListener('pointerenter', onEnter, { passive: true });
        rmq?.addEventListener('change', onReducedChange);

        return {
            update(_time, delta) {
                if (reduced || isPaused || !isDirty || !points.length) return;
                const dt = clamp(delta, 0.001, 0.05);
                const ease = 1 - Math.exp(-cfg.damping * dt);
                let moving = false;
                for (let i = 0; i < points.length; i++) {
                    const p = points[i];
                    if (i > 0) {
                        const prev = points[i - 1];
                        p.tx = prev.x;
                        p.ty = prev.y;
                    }
                    const dx = p.tx - p.x;
                    const dy = p.ty - p.y;
                    p.x += dx * ease;
                    p.y += dy * ease;
                    if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) moving = true;
                    else {
                        p.x = p.tx;
                        p.y = p.ty;
                    }
                    const dot = dots[i];
                    if (dot) {
                        const offset = dot.offsetWidth * 0.5;
                        dot.style.transform = `translate3d(${(p.x - offset).toFixed(2)}px, ${(p.y - offset).toFixed(2)}px, 0)`;
                    }
                }
                if (!moving) isDirty = false;
            },
            setOptions(next) {
                cfg = readTrailConfig(next);
                reduced = shouldReduceMotion(next);
                build();
            },
            isIdle() {
                return !isDirty || isPaused || reduced;
            },
            onWake(cb) {
                wake = cb;
            },
            pause() {
                isPaused = true;
            },
            resume() {
                isPaused = false;
            },
            destroy() {
                wake = null;
                window.removeEventListener('pointermove', onMove);
                document.removeEventListener('pointerleave', onLeave);
                document.removeEventListener('pointerenter', onEnter);
                rmq?.removeEventListener('change', onReducedChange);
                teardownDom();
            },
        };
    },
};

export const pointerEffects = [cursorTrailEffect];