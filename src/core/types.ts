export type QualityLevel = 'low' | 'medium' | 'high';

export type ThemeMode = 'auto' | 'light' | 'dark';

export type LayerMode = 'background' | 'overlay';

export type UniformValue =
    | number
    | [number, number]
    | [number, number, number]
    | [number, number, number, number]
    | Float32Array;

export interface PerformanceOptions {
    /** Enable adaptive DPR scaling when FPS drops (default: true) */
    dynamicResolution?: boolean;
    /** Minimum DPR floor (default based on quality) */
    minDpr?: number;
    /** Maximum DPR cap (default based on quality) */
    maxDpr?: number;
    /** Run WebGL2 on a background thread via OffscreenCanvas (default: true) */
    offscreen?: boolean;
    /** Automatically pause rendering when scrolled out of view (default: true) */
    pauseWhenHidden?: boolean;
    /** Render a static frame & stop loop when OS Reduce Motion is enabled (default: true) */
    respectReducedMotion?: boolean;
    /** Track container scroll progress (uScroll) and velocity (uScrollVel) (default: false) */
    trackScroll?: boolean;
}


export interface FXInstance {
    readonly isWebGL?: boolean;
    update?: (time: number, delta: number) => void;
    /** Hot-update options/uniforms without destroying & remounting WebGL context */
    setOptions?: (options: FXOptions) => void;
    resize?: () => void;
    pause?: () => void;
    resume?: () => void;
    /** Optional: returns true when the effect is settled/idle and needs no ticks */
    isIdle?: () => boolean;
    /** Optional: Engine registers a wake callback so an idle effect can restart the ticker */
    onWake?: (wake: () => void) => void;
    destroy: () => void;
}
export interface FXPlugin {
    name: string;
    mount: (el: HTMLElement, options: FXOptions) => FXInstance;
}

export type TickCallback = (timeSec: number, deltaSec: number, now: number) => void;



export interface FXOptions extends PerformanceOptions {
    speed?: number;
    quality?: QualityLevel;
    bgColor?: string;
    colors?: string | [string, string, string] | string[];
    theme?: ThemeMode;
    lightColors?: string | [string, string, string] | string[];
    darkColors?: string | [string, string, string] | string[];
    scrollColors?: string[] | Array<[string, string]>;
    layer?: LayerMode;
    preserveBg?: boolean;
    adaptToSurface?: boolean;
    overlayOpacity?: number;
    color1?: string;
    color2?: string;
    color3?: string;
    interactive?: boolean;
    maxTilt?: number;
    scale?: number;
    perspective?: number;
    glare?: boolean;
    strength?: number;
    [key: string]: unknown;
}