import type { FluxEngine } from './Engine';
import type { FXOptions } from './types';

export type SceneEffectName =
    | 'aurora'
    | 'liquid-metal'
    | 'fluid'
    | 'ink'
    | 'aetheria'
    | 'prism-3d'
    | 'brush-reveal'
    | 'spotlight'
    | 'starfield-warp'
    | 'smoke'
    | 'fire-embers'
    | 'warp-trails'
    | 'tilt-3d'
    | 'pendulum'
    | 'magnetic'
    | 'depth-carousel'
    | 'motion-scrub'
    | 'gaze-avatar'
    | 'scroll-path'
    | 'card-stack'
    | 'card-reveal'
    | 'typewriter'
    | 'count-up'
    | 'cursor-trail'
    | 'flip-card';

const SUPPORTED_SCENE_EFFECTS: ReadonlySet<string> = new Set<SceneEffectName>([
    'aurora',
    'liquid-metal',
    'fluid',
    'ink',
    'aetheria',
    'prism-3d',
    'brush-reveal',
    'spotlight',
    'starfield-warp',
    'smoke',
    'fire-embers',
    'warp-trails',
    'tilt-3d',
    'pendulum',
    'magnetic',
    'depth-carousel',
    'motion-scrub',
    'gaze-avatar',
    'scroll-path',
    'card-stack',
    'card-reveal',
    'typewriter',
    'count-up',
    'cursor-trail',
    'flip-card',
]);

export interface SceneEffect {
    id: string;
    effect: SceneEffectName;
    target: string;
    when?: 'load' | 'visible';
    options?: FXOptions;
}

export interface FluxScene {
    version: 1;
    effects: SceneEffect[];
}

export interface SceneOperation extends SceneEffect {}

/** Validate the JSON-friendly scene and turn it into a stable execution plan. */
export function compileScene(scene: FluxScene): SceneOperation[] {
    if (!scene || scene.version !== 1 || !Array.isArray(scene.effects)) {
        throw new TypeError('[FluxFX] Scene must use version 1 and include an effects array.');
    }

    const ids = new Set<string>();
    return scene.effects.map((entry, index) => {
        if (!entry || typeof entry !== 'object') {
            throw new TypeError(`[FluxFX] Scene effect at index ${index} must be an object.`);
        }
        if (!entry.id?.trim() || ids.has(entry.id)) {
            throw new TypeError(`[FluxFX] Scene effect at index ${index} needs a unique, non-empty id.`);
        }
        if (!SUPPORTED_SCENE_EFFECTS.has(entry.effect)) {
            throw new TypeError(`[FluxFX] Unsupported scene effect "${String(entry.effect)}".`);
        }
        if (typeof entry.target !== 'string' || !entry.target.trim()) {
            throw new TypeError(`[FluxFX] Scene effect "${entry.id}" needs a CSS target selector.`);
        }
        if (entry.when !== undefined && entry.when !== 'load' && entry.when !== 'visible') {
            throw new TypeError(`[FluxFX] Scene effect "${entry.id}" has an unsupported trigger.`);
        }
        // Fail early on malformed CSS selectors, before mounting any effects.
        if (typeof document !== 'undefined') {
            try {
                document.createDocumentFragment().querySelector(entry.target);
            } catch {
                throw new TypeError(`[FluxFX] Scene effect "${entry.id}" has an invalid selector: ${entry.target}`);
            }
        }
        ids.add(entry.id);
        return { ...entry, when: entry.when ?? 'load' };
    });
}

/** Mount a compiled scene under root. The returned function tears down all work. */
export function mountScene(
    root: ParentNode,
    plan: SceneOperation[],
    engine: Pick<FluxEngine, 'apply'>,
): () => void {
    const cleanups: Array<() => void> = [];
    const observers: IntersectionObserver[] = [];
    let destroyed = false;

    for (const operation of plan) {
        let targets: HTMLElement[];
        try {
            targets = Array.from(root.querySelectorAll<HTMLElement>(operation.target));
        } catch {
            // A compiled plan can be passed in directly, so keep runtime validation too.
            throw new TypeError(`[FluxFX] Scene effect "${operation.id}" has an invalid selector: ${operation.target}`);
        }
        if (typeof HTMLElement !== 'undefined' && root instanceof HTMLElement && root.matches(operation.target)) {
            targets.unshift(root);
        }

        for (const target of targets) {
            const mount = () => {
                if (destroyed) return;
                cleanups.push(engine.apply(target, operation.effect, operation.options ?? {}));
            };
            if (operation.when !== 'visible' || typeof IntersectionObserver === 'undefined') {
                mount();
                continue;
            }
            const observer = new IntersectionObserver((entries) => {
                if (!entries.some((entry) => entry.isIntersecting)) return;
                observer.disconnect();
                mount();
            }, { rootMargin: '50px' });
            observer.observe(target);
            observers.push(observer);
        }
    }

    return () => {
        if (destroyed) return;
        destroyed = true;
        observers.forEach((observer) => observer.disconnect());
        cleanups.splice(0).forEach((cleanup) => cleanup());
    };
}
