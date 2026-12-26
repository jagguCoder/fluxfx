import { performanceGuard } from './PerformanceGuard';
import type { TickCallback } from './types';

export type VisibilityChangeCallback = (hidden: boolean) => void;

export class CentralizedTicker {
    private listeners = new Set<TickCallback>();
    private visibilityListeners = new Set<VisibilityChangeCallback>();
    private rafId: number | null = null;
    private startTime = 0;
    private lastTime = 0;
    private hiddenAt = 0;
    private avgFrameTimeMs = 0;
    private isDocumentHidden = false;

    constructor() {
        if (typeof document !== 'undefined') {
            this.isDocumentHidden = document.hidden;
            document.addEventListener('visibilitychange', this.handleVisibilityChange);
        }
    }

    private handleVisibilityChange = (): void => {
        this.isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (this.isDocumentHidden) {
            this.hiddenAt = now;
            this.stopLoop();
            performanceGuard.resetAll();
        } else if (this.listeners.size > 0) {
            if (this.hiddenAt > 0 && this.startTime > 0) {
                this.startTime += Math.max(0, now - this.hiddenAt);
            }
            this.hiddenAt = 0;
            this.lastTime = 0;
            this.startLoop();
        }
        this.visibilityListeners.forEach((cb) => {
            try {
                cb(this.isDocumentHidden);
            } catch {
                // Isolate visibility listener errors
            }
        });
    };

    private tick = (now: number): void => {
        if (this.listeners.size === 0 || this.isDocumentHidden) {
            this.stopLoop();
            return;
        }

        if (this.startTime === 0) this.startTime = now;
        const rawDeltaMs = this.lastTime === 0 ? 16.67 : now - this.lastTime;
        const deltaMs = Math.min(rawDeltaMs, 100);
        this.lastTime = now;

        // Exponential moving average (zero GC allocation per frame)
        if (rawDeltaMs > 0 && rawDeltaMs < 500) {
            this.avgFrameTimeMs =
                this.avgFrameTimeMs === 0
                    ? rawDeltaMs
                    : this.avgFrameTimeMs * 0.9 + rawDeltaMs * 0.1;
        }
        performanceGuard.recordMainThread(rawDeltaMs, now);

        const timeSec = (now - this.startTime) * 0.001;
        const deltaSec = deltaMs * 0.001;

        this.listeners.forEach((cb) => {
            try {
                cb(timeSec, deltaSec, now);
            } catch (err) {
                console.error('[FluxFX:Ticker] Uncaught tick listener error:', err);
            }
        });

        if (this.listeners.size > 0 && !this.isDocumentHidden) {
            this.rafId = window.requestAnimationFrame(this.tick);
        } else {
            this.rafId = null;
        }
    };

    private startLoop(): void {
        if (this.rafId !== null || typeof window === 'undefined' || this.isDocumentHidden) {
            return;
        }
        this.lastTime = 0;
        this.rafId = window.requestAnimationFrame(this.tick);
    }

    private stopLoop(): void {
        if (this.rafId !== null && typeof window !== 'undefined') {
            window.cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.lastTime = 0;
        this.avgFrameTimeMs = 0;
        performanceGuard.resetMainThread();
    }

    public onVisibilityChange(callback: VisibilityChangeCallback): () => void {
        this.visibilityListeners.add(callback);
        return () => {
            this.visibilityListeners.delete(callback);
        };
    }

    public add(callback: TickCallback): () => void {
        this.listeners.add(callback);
        if (this.listeners.size === 1) {
            this.startLoop();
        }
        return () => this.remove(callback);
    }

    public remove(callback: TickCallback): void {
        this.listeners.delete(callback);
        if (this.listeners.size === 0) {
            this.stopLoop();
        }
    }

    public get isHidden(): boolean {
        return this.isDocumentHidden;
    }

    public get activeCount(): number {
        return this.listeners.size;
    }

    public get isRunning(): boolean {
        return this.rafId !== null;
    }

    public get frameTimeMs(): number {
        if (!this.isRunning || this.avgFrameTimeMs <= 0) return 0;
        return Math.round(this.avgFrameTimeMs * 100) / 100;
    }

    public get fps(): number {
        if (!this.isRunning || this.avgFrameTimeMs <= 0) return 0;
        return Math.round(1000 / this.avgFrameTimeMs);
    }
}

const globalTickerHost = globalThis as unknown as { __FLUXFX_TICKER__?: CentralizedTicker };
export const Ticker: CentralizedTicker =
    globalTickerHost.__FLUXFX_TICKER__ ??
    (globalTickerHost.__FLUXFX_TICKER__ = new CentralizedTicker());
export const ticker = Ticker;