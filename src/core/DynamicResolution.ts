export interface DynamicResolutionOptions {
    minScale: number;
    maxScale: number;
    /** Frame-time ceiling in ms before stepping resolution down (default: 20.5ms ≈ 49 FPS) */
    downThresholdMs?: number;
    /** Frame-time floor in ms before stepping resolution back up (default: 17.2ms ≈ 58 FPS) */
    upThresholdMs?: number;
    /** Cooldown between scale adjustments in ms (default: 750ms) */
    cooldownMs?: number;
}

export class DynamicResolution {
    private minScale: number;
    private maxScale: number;
    private currentScale: number;
    private downThresholdMs: number;
    private upThresholdMs: number;
    private cooldownMs: number;

    // Zero-allocation ring buffer for frame times
    private samples = new Float32Array(30);
    private sampleIdx = 0;
    private sampleCount = 0;
    private stableUpWindows = 0;
    private lastAdjustAt = 0;

    constructor(options: DynamicResolutionOptions) {
        this.minScale = Math.max(0.5, options.minScale);
        this.maxScale = Math.max(this.minScale, options.maxScale);
        this.currentScale = this.maxScale;
        this.downThresholdMs = options.downThresholdMs ?? 20.5;
        this.upThresholdMs = options.upThresholdMs ?? 17.2;
        this.cooldownMs = options.cooldownMs ?? 750;
    }

    public get scale(): number {
        return this.currentScale;
    }

    /**
     * Updates DPR bounds live (e.g., when dragging window between 1x monitor and 2x Retina).
     */
    public setBounds(minScale: number, maxScale: number): boolean {
        const nextMin = Math.max(0.5, minScale);
        const nextMax = Math.max(nextMin, maxScale);
        const prev = this.currentScale;
        const prevMax = this.maxScale;

        this.minScale = nextMin;
        this.maxScale = nextMax;
        this.currentScale = Math.min(nextMax, Math.max(nextMin, this.currentScale));

        // Only jump up when the display's max DPR itself increased (e.g. dragged onto Retina)
        if (nextMax > prevMax + 0.01) {
            this.currentScale = nextMax;
        }

        this.sampleCount = 0;
        this.sampleIdx = 0;
        this.stableUpWindows = 0;

        return Math.abs(this.currentScale - prev) > 0.01;
    }

    public recordFrame(deltaMs: number, now: number): boolean {
        // Ignore tab-switch, resize, or OS wake spikes so DPR does not falsely drop
        if (this.minScale >= this.maxScale || deltaMs <= 0 || deltaMs > 60) {
            return false;
        }

        this.samples[this.sampleIdx] = deltaMs;
        this.sampleIdx = (this.sampleIdx + 1) % this.samples.length;
        if (this.sampleCount < this.samples.length) {
            this.sampleCount++;
            return false;
        }

        if (now - this.lastAdjustAt < this.cooldownMs) {
            return false;
        }

        let sum = 0;
        for (let i = 0; i < this.samples.length; i++) {
            sum += this.samples[i];
        }
        const avg = sum / this.samples.length;

        if (avg > this.downThresholdMs && this.currentScale > this.minScale) {
            this.currentScale = Math.max(
                this.minScale,
                Number((this.currentScale - 0.15).toFixed(2))
            );
            this.stableUpWindows = 0;
            this.lastAdjustAt = now;
            return true;
        }

        if (avg < this.upThresholdMs && this.currentScale < this.maxScale) {
            this.stableUpWindows++;
            this.lastAdjustAt = now;
            this.sampleCount = 0;
            this.sampleIdx = 0;
            if (this.stableUpWindows >= 2) {
                this.currentScale = Math.min(
                    this.maxScale,
                    Number((this.currentScale + 0.1).toFixed(2))
                );
                this.stableUpWindows = 0;
                return true;
            }
        } else {
            this.stableUpWindows = 0;
        }

        return false;
    }
}