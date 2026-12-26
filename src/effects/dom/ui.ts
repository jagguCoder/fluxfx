import type { FXOptions, FXPlugin } from '../../core/types';
import {
    domBool,
    domNum,
    domStr,
    reducedMotionQuery,
    shouldReduceMotion,
    snapshotStyles,
} from './helpers';

/* ───────────────────────── flip-card ───────────────────────── */
interface FlipConfig {
    axis: 'x' | 'y';
    duration: number;
    trigger: 'hover' | 'click' | 'both';
    perspective: number;
    scaleOnHover: number;
    respectReducedMotion: boolean;
}

function readFlipConfig(options: FXOptions): FlipConfig {
    const trigger = domStr(options, 'trigger', 'hover');
    return {
        axis: domStr(options, 'axis', 'y') === 'x' ? 'x' : 'y',
        duration: Math.max(0, domNum(options, 'duration', 600)),
        trigger: trigger === 'click' || trigger === 'both' ? trigger : 'hover',
        perspective: Math.max(100, domNum(options, 'perspective', 900)),
        scaleOnHover: domNum(options, 'scaleOnHover', 1),
        respectReducedMotion: domBool(options, 'respectReducedMotion', true),
    };
}

export const flipCardEffect: FXPlugin = {
    name: 'flip-card',
    mount(el, initialOptions) {
        let cfg = readFlipConfig(initialOptions);
        const rmq = reducedMotionQuery();
        let reduced = shouldReduceMotion(initialOptions);
        const front =
            el.querySelector<HTMLElement>('[data-fx-front]') ??
            (el.children[0] as HTMLElement | undefined) ??
            null;
        const back =
            el.querySelector<HTMLElement>('[data-fx-back]') ??
            (el.children[1] as HTMLElement | undefined) ??
            null;
        const restoreEl = snapshotStyles(el, [
            'position',
            'perspective',
            'transform-style',
            'cursor',
        ]);
        const faceProps = [
            'position',
            'transform',
            'transition',
            'will-change',
            'backface-visibility',
            '-webkit-backface-visibility',
            'inset',
            'pointer-events',
        ];
        const restoreFront = front ? snapshotStyles(front, faceProps) : null;
        const restoreBack = back ? snapshotStyles(back, faceProps) : null;
        let flipped = false;
        let hovering = false;

        if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        el.style.transformStyle = 'preserve-3d';

        const applyTransition = () => {
            const tr = reduced
                ? 'none'
                : `transform ${cfg.duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
            if (front) front.style.transition = tr;
            if (back) back.style.transition = tr;
        };

        const syncStatic = () => {
            el.style.perspective = cfg.perspective + 'px';
            el.style.cursor = cfg.trigger === 'hover' ? '' : 'pointer';
            for (const face of [front, back]) {
                if (!face) continue;
                face.style.position = 'absolute';
                face.style.inset = '0';
                face.style.backfaceVisibility = 'hidden';
                face.style.setProperty('-webkit-backface-visibility', 'hidden');
                face.style.willChange = 'transform';
            }
        };

        const apply = () => {
            const ax = cfg.axis.toUpperCase();
            const scale = hovering && cfg.scaleOnHover !== 1 ? `scale(${cfg.scaleOnHover}) ` : '';
            if (front) {
                front.style.transform = `${scale}rotate${ax}(${flipped ? 180 : 0}deg)`;
                front.style.pointerEvents = flipped ? 'none' : '';
                front.setAttribute('aria-hidden', flipped ? 'true' : 'false');
            }
            if (back) {
                back.style.transform = `${scale}rotate${ax}(${flipped ? 0 : -180}deg)`;
                back.style.pointerEvents = flipped ? '' : 'none';
                back.setAttribute('aria-hidden', flipped ? 'false' : 'true');
            }
        };

        const hadTabIndex = el.hasAttribute('tabindex');
        if (!hadTabIndex) el.setAttribute('tabindex', '0');

        syncStatic();
        if (front) front.style.transition = 'none';
        if (back) back.style.transition = 'none';
        apply();
        void el.offsetWidth;
        applyTransition();

        const setFlipped = (next: boolean) => {
            if (flipped === next) return;
            flipped = next;
            apply();
        };
        let lastPointerType = 'mouse';
        const onPointerDown = (e: PointerEvent) => {
            lastPointerType = e.pointerType || 'mouse';
        };
        const onEnter = (e: PointerEvent) => {
            lastPointerType = e.pointerType || 'mouse';
            if (e.pointerType === 'touch') return;
            hovering = true;
            if (cfg.trigger !== 'click') setFlipped(true);
            else apply();
        };
        const onLeave = (e: PointerEvent) => {
            if (e.pointerType === 'touch') return;
            hovering = false;
            if (cfg.trigger !== 'click') setFlipped(false);
            else apply();
        };
        const onClick = () => {
            // Allow touch tap even when trigger is 'hover' so mobile users aren't locked out
            if (cfg.trigger === 'hover' && lastPointerType !== 'touch') return;
            setFlipped(!flipped);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setFlipped(!flipped);
            }
        };
        const onReducedChange = (e: MediaQueryListEvent) => {
            reduced = cfg.respectReducedMotion && e.matches;
            applyTransition();
        };

        el.addEventListener('pointerdown', onPointerDown, { passive: true });
        el.addEventListener('pointerenter', onEnter, { passive: true });
        el.addEventListener('pointerleave', onLeave, { passive: true });
        el.addEventListener('click', onClick);
        el.addEventListener('keydown', onKeyDown);
        rmq?.addEventListener('change', onReducedChange);

        return {
            setOptions(next) {
                cfg = readFlipConfig(next);
                reduced = shouldReduceMotion(next);
                syncStatic();
                applyTransition();
                apply();
            },
            isIdle() {
                return true;
            },
            destroy() {
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('pointerenter', onEnter);
                el.removeEventListener('pointerleave', onLeave);
                el.removeEventListener('click', onClick);
                el.removeEventListener('keydown', onKeyDown);
                rmq?.removeEventListener('change', onReducedChange);
                if (!hadTabIndex) el.removeAttribute('tabindex');
                front?.removeAttribute('aria-hidden');
                back?.removeAttribute('aria-hidden');
                restoreEl();
                restoreFront?.();
                restoreBack?.();
            },
        };
    },
};

export const uiEffects = [flipCardEffect];