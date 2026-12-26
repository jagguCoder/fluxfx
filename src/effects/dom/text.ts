import type { FXOptions, FXPlugin } from '../../core/types';
import { clamp, domBool, domNum, domStr, reducedMotionQuery, shouldReduceMotion } from './helpers';


/* ───────────────────────── typewriter ───────────────────────── */
interface TypeConfig {
    text: string;
    speed: number;
    startDelay: number;
    hold: number;
    loop: boolean;
    scramble: boolean;
    scrambleChars: string;
    cursor: boolean;
    cursorChar: string;
    trigger: 'load' | 'visible';
    respectReducedMotion: boolean;
}

function readTypeConfig(options: FXOptions, fallbackText: string): TypeConfig {
    const trigger = domStr(options, 'trigger', 'load');
    return {
        text: domStr(options, 'text', fallbackText),
        speed: Math.max(4, domNum(options, 'speed', 45)),
        startDelay: Math.max(0, domNum(options, 'startDelay', 200)),
        hold: Math.max(0, domNum(options, 'hold', 1600)),
        loop: domBool(options, 'loop', false),
        scramble: domBool(options, 'scramble', false),
        scrambleChars: domStr(options, 'scrambleChars', '!<>-_\\/[]{}—=+*^?#'),
        cursor: domBool(options, 'cursor', true),
        cursorChar: domStr(options, 'cursorChar', '▌'),
        trigger: trigger === 'visible' ? 'visible' : 'load',
        respectReducedMotion: domBool(options, 'respectReducedMotion', true),
    };
}

export const typewriterEffect: FXPlugin = {
    name: 'typewriter',
    mount(el, initialOptions) {
        const originalText = el.textContent ?? '';
        let cfg = readTypeConfig(initialOptions, originalText);
        let textNode: Text | null = null;
        let timer: number | null = null;
        let observer: IntersectionObserver | null = null;
        let index = 0;
        let running = false;
        let paused = false;
        let destroyed = false;
        const rmq = reducedMotionQuery();
        let reduced = shouldReduceMotion(initialOptions);

        const clearTimer = () => {
            if (timer !== null) {
                window.clearTimeout(timer);
                timer = null;
            }
        };

        const render = (value: string) => {
            if (textNode) textNode.data = value;
        };

        const scrambleValue = (revealed: string) => {
            if (!cfg.scramble) return revealed;
            let out = revealed;
            const chars = cfg.scrambleChars;
            for (let i = revealed.length; i < cfg.text.length; i++) {
                out += chars[Math.floor(Math.random() * chars.length)] ?? '';
            }
            return out;
        };

        const origMinHeight = el.style.minHeight;

        const setupDom = () => {
            // Lock intrinsic height before replacing SSR text so typewriter never causes CLS
            const rect = el.getBoundingClientRect();
            if (rect.height > 0 && !origMinHeight) {
                el.style.minHeight = `${Math.ceil(rect.height)}px`;
            }
            el.setAttribute('aria-label', cfg.text);
            el.textContent = '';
            textNode = document.createTextNode('');
            el.appendChild(textNode);
            if (cfg.cursor && !reduced) {
                const caret = document.createElement('span');
                caret.textContent = cfg.cursorChar;
                caret.setAttribute('aria-hidden', 'true');
                caret.style.display = 'inline-block';
                caret.style.animation = 'fx-caret 1s steps(1) infinite';
                el.appendChild(caret);
            }
        };

        const ensureCaretKeyframes = () => {
            if (document.getElementById('fx-caret-keyframes')) return;
            const style = document.createElement('style');
            style.id = 'fx-caret-keyframes';
            style.textContent = '@keyframes fx-caret { 0%, 49% { opacity: 1 } 50%, 100% { opacity: 0 } }';
            document.head.appendChild(style);
        };

        const finish = () => {
            running = false;
            render(cfg.text);
        };

        let pausedMidStep = false;

        const step = () => {
            if (destroyed) return;
            if (paused) {
                pausedMidStep = true;
                return;
            }
            pausedMidStep = false;
            if (index >= cfg.text.length) {
                finish();
                if (cfg.loop && !reduced) {
                    timer = window.setTimeout(() => {
                        index = 0;
                        render('');
                        running = true;
                        step();
                    }, cfg.hold);
                }
                return;
            }
            index++;
            render(scrambleValue(cfg.text.slice(0, index)));
            timer = window.setTimeout(step, cfg.speed);
        };

        const start = () => {
            if (running || destroyed) return;
            running = true;
            if (reduced) {
                finish();
                return;
            }
            // Wait for startDelay BEFORE clearing SSR text so headings NEVER blank out at clock 0
            timer = window.setTimeout(() => {
                if (destroyed) return;
                setupDom();
                ensureCaretKeyframes();
                render('');
                step();
            }, cfg.startDelay);
        };

        const build = () => {
            clearTimer();
            observer?.disconnect();
            observer = null;
            index = 0;
            running = false;
            textNode = null;
            el.setAttribute('aria-label', cfg.text);
            if (reduced) {
                el.textContent = cfg.text;
                return;
            }
            // Instant Native Markup Render: keep SSR text visible until actually triggered (never act as a hiding gate)
            if (cfg.trigger === 'visible' && typeof IntersectionObserver !== 'undefined') {
                observer = new IntersectionObserver(
                    (entries) => {
                        if (entries[0]?.isIntersecting) {
                            start();
                            observer?.disconnect();
                        }
                    },
                    { threshold: 0.15 }
                );
                observer.observe(el);
            } else {
                start();
            }
        };

        build();

        const onReducedChange = (e: MediaQueryListEvent) => {
            reduced = cfg.respectReducedMotion && e.matches;
            if (reduced) {
                clearTimer();
                finish();
            }
        };
        rmq?.addEventListener('change', onReducedChange);

        return {
            setOptions(next) {
                cfg = readTypeConfig(next, originalText);
                reduced = shouldReduceMotion(next);
                build();
            },
            isIdle() {
                return true;
            },
            pause() {
                paused = true;
            },
            resume() {
                paused = false;
                if (pausedMidStep && !destroyed && !reduced) {
                    pausedMidStep = false;
                    timer = window.setTimeout(step, cfg.speed);
                }
            },
            destroy() {
                destroyed = true;
                clearTimer();
                observer?.disconnect();
                rmq?.removeEventListener('change', onReducedChange);
                el.style.minHeight = origMinHeight;
                el.textContent = originalText;
            },
        };
    },
};

/* ───────────────────────── count-up ───────────────────────── */
interface CountConfig {
    selector: string;
    from: number;
    to: number;
    duration: number;
    decimals: number;
    prefix: string;
    suffix: string;
    separator: string;
    locale: string;
    trigger: 'load' | 'visible';
    once: boolean;
    respectReducedMotion: boolean;
}

function readCountConfig(options: FXOptions, el: HTMLElement, fallbackText?: string): CountConfig {
    const selector = domStr(options, 'selector', '');
    const target = selector ? (el.querySelector<HTMLElement>(selector) ?? el) : el;
    const rawNum = String(fallbackText ?? target.textContent ?? '').replace(/[^0-9.-]/g, '');
    const parsed = rawNum.trim() !== '' ? Number(rawNum) : NaN;
    const trigger = domStr(options, 'trigger', 'visible');
    return {
        selector,
        from: domNum(options, 'from', 0),
        to: domNum(options, 'to', Number.isFinite(parsed) ? parsed : 100),
        duration: Math.max(50, domNum(options, 'duration', 1400)),
        decimals: Math.max(0, Math.min(6, Math.round(domNum(options, 'decimals', 0)))),
        prefix: domStr(options, 'prefix', ''),
        suffix: domStr(options, 'suffix', ''),
        separator: domStr(options, 'separator', ','),
        locale: domStr(options, 'locale', ''),
        trigger: trigger === 'load' ? 'load' : 'visible',
        once: domBool(options, 'once', true),
        respectReducedMotion: domBool(options, 'respectReducedMotion', true),
    };
}

export const countUpEffect: FXPlugin = {
    name: 'count-up',
    mount(el, initialOptions) {
        let cfg = readCountConfig(initialOptions, el);
        let target: HTMLElement = cfg.selector ? (el.querySelector<HTMLElement>(cfg.selector) ?? el) : el;
        const originalText = target.textContent ?? '';
        let elapsed = 0;
        let running = false;
        let done = false;
        let paused = false;
        let wake: (() => void) | null = null;
        let observer: IntersectionObserver | null = null;
        const rmq = reducedMotionQuery();
        let reduced = shouldReduceMotion(initialOptions);

        const format = (value: number): string => {
            const fixed = value.toFixed(cfg.decimals);
            let numberPart = fixed;
            if (cfg.locale) {
                try {
                    numberPart = Number(fixed).toLocaleString(cfg.locale, {
                        minimumFractionDigits: cfg.decimals,
                        maximumFractionDigits: cfg.decimals,
                    });
                } catch {
                    numberPart = fixed;
                }
            } else if (cfg.separator) {
                const [intPart, decPart] = fixed.split('.');
                const withSep = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, cfg.separator);
                numberPart = decPart !== undefined ? `${withSep}.${decPart}` : withSep;
            }
            return cfg.prefix + numberPart + cfg.suffix;
        };

        const setValue = (v: number) => {
            target.textContent = format(v);
        };

        const origFontVar = target.style.fontVariantNumeric;

        const begin = () => {
            if (running || done) return;
            running = true;
            elapsed = 0;
            if (!origFontVar) target.style.fontVariantNumeric = 'tabular-nums';
            setValue(cfg.from);
            wake?.();
        };

        const finish = () => {
            done = true;
            running = false;
            setValue(cfg.to);
        };

        const setup = () => {
            observer?.disconnect();
            observer = null;
            elapsed = 0;
            running = false;
            done = false;
            target = cfg.selector ? (el.querySelector<HTMLElement>(cfg.selector) ?? el) : el;

            if (reduced) {
                finish();
                return;
            }
            // Never reset SSR metric to 0 before visible/active trigger (preserves instant native markup)
            if (cfg.trigger === 'load') {
                begin();
            } else if (typeof IntersectionObserver !== 'undefined') {
                observer = new IntersectionObserver(
                    (entries) => {
                        if (entries[0]?.isIntersecting) {
                            begin();
                            if (cfg.once) observer?.disconnect();
                        } else if (!cfg.once) {
                            elapsed = 0;
                            running = false;
                            done = false;
                            setValue(cfg.from);
                        }
                    },
                    { threshold: 0.25 }
                );
                observer.observe(el);
            } else {
                begin();
            }
        };

        setup();

        const onReducedChange = (e: MediaQueryListEvent) => {
            reduced = cfg.respectReducedMotion && e.matches;
            if (reduced) finish();
        };
        rmq?.addEventListener('change', onReducedChange);

        return {
            update(_time, delta) {
                if (!running || paused) return;
                elapsed += clamp(delta, 0.001, 0.05);
                const t = clamp(elapsed / (cfg.duration / 1000), 0, 1);
                const eased = 1 - Math.pow(1 - t, 3);
                setValue(cfg.from + (cfg.to - cfg.from) * eased);
                if (t >= 1) finish();
            },
            setOptions(next) {
                cfg = readCountConfig(next, el, originalText);
                reduced = shouldReduceMotion(next);
                setup();
            },
            isIdle() {
                return !running || done || paused;
            },
            onWake(cb) {
                wake = cb;
            },
            pause() {
                paused = true;
            },
            resume() {
                paused = false;
                if (running) wake?.();
            },
            destroy() {
                wake = null;
                observer?.disconnect();
                rmq?.removeEventListener('change', onReducedChange);
                target.style.fontVariantNumeric = origFontVar;
                target.textContent = originalText;
            },
        };
    },
};

export const textEffects = [typewriterEffect, countUpEffect];