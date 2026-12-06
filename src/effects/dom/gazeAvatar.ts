import type { FXOptions, FXPlugin } from '../../core/types';
import { motionScrubEffect } from './motionScrub';

function normalizeOptions(options: FXOptions): FXOptions {
    const sources = options.sources;
    const frames = options.frames ?? sources;
    const damping = options.damping ?? options.smoothing ?? 12;

    return {
        ...options,
        frames,
        trigger: options.trigger ?? 'cursor',
        axis: options.axis ?? 'x',
        trackTarget: options.trackTarget ?? 'window',
        damping,
        deadzone: options.deadzone ?? 0.035,
        idlePosition: options.idlePosition ?? 0.5,
        returnToIdle: options.returnToIdle ?? true,
        touchFallback: options.touchFallback ?? 'idle',
    };
}

/** Cursor-following avatar frames, rendered by Motion Scrub's cached canvas pipeline. */
export const gazeAvatarEffect: FXPlugin = {
    name: 'gaze-avatar',
    mount(el, options) {
        const instance = motionScrubEffect.mount(el, normalizeOptions(options));
        return {
            update: instance.update,
            resize: instance.resize,
            pause: instance.pause,
            resume: instance.resume,
            isIdle: instance.isIdle,
            onWake: instance.onWake,
            setOptions(nextOptions) {
                instance.setOptions?.(normalizeOptions(nextOptions));
            },
            destroy: instance.destroy,
        };
    },
};
