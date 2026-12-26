export type ProtectionTier = 0 | 1 | 2 | 3;

export type ProtectionLabel = 'normal' | 'reduced-res' | 'low-fps' | 'survival';

export interface PerformanceGuardSnapshot {
    tier: ProtectionTier;
    label: ProtectionLabel;
    avgFrameMs: number;
    slowFrameRatio: number;
}

export type ProtectionTierListener = (
    tier: ProtectionTier,
    prevTier: ProtectionTier
) => void;

const TIER_LABELS: readonly ProtectionLabel[] = [
    'normal',
    'reduced-res',
    'low-fps',
    'survival',
];

const SLOW_FRAME_MS = 26;
const ESCALATE_AVG_MS = 22.5;
const ESCALATE_SLOW_RATIO = 0.35;
const RECOVER_AVG_MS = 18.2;
const RECOVER_SLOW_RATIO = 0.1;

const EVAL_INTERVAL_MS = 400;
const ESCALATE_COOLDOWN_MS = 2000;
const RECOVER_COOLDOWN_MS = 5000;
const SURVIVAL_PROBE_MS = 6000;
const MAIN_STALE_MS = 1500;
const GPU_STALE_MS = 2500;

class SampleChannel {
    private readonly samples: Float32Array;
    private idx = 0;
    private count = 0;
    private lastSampleAt = 0;

    constructor(size: number) {
        this.samples = new Float32Array(size);
    }

    public push(normalizedMs: number, now: number): void {
        this.samples[this.idx] = normalizedMs;
        this.idx = (this.idx + 1) % this.samples.length;
        if (this.count < this.samples.length) this.count++;
        this.lastSampleAt = now;
    }

    public reset(): void {
        this.idx = 0;
        this.count = 0;
        this.lastSampleAt = 0;
    }

    public isReady(now: number, staleMs: number): boolean {
        return this.count >= this.samples.length && now - this.lastSampleAt <= staleMs;
    }

    public compute(): { avgMs: number; slowRatio: number } {
        if (this.count === 0) return { avgMs: 0, slowRatio: 0 };
        let sum = 0;
        let slow = 0;
        for (let i = 0; i < this.count; i++) {
            const v = this.samples[i];
            sum += v;
            if (v > SLOW_FRAME_MS) slow++;
        }
        return {
            avgMs: sum / this.count,
            slowRatio: slow / this.count,
        };
    }
}

export class PerformanceGuard {
    private mainChannel = new SampleChannel(30);
    private gpuChannel = new SampleChannel(12);
    private listeners = new Set<ProtectionTierListener>();

    private currentTier: ProtectionTier = 0;
    private lastEvalAt = 0;
    private lastTransitionAt = 0;
    private badChecks = 0;
    private goodChecks = 0;
    private lastAvgFrameMs = 0;
    private lastSlowRatio = 0;
    private survivalTimer: ReturnType<typeof setTimeout> | null = null;

    public recordMainThread(rawDeltaMs: number, now: number): void {
        if (rawDeltaMs <= 0 || rawDeltaMs > 250) return;
        this.mainChannel.push(rawDeltaMs, now);
        this.maybeEvaluate(now);
    }

    public recordGpuFrame(frameTimeMs: number, targetFps: number, now: number): void {
        if (frameTimeMs <= 0 || frameTimeMs > 250 || targetFps <= 0) return;
        const normalizedMs = frameTimeMs * (targetFps / 60);
        this.gpuChannel.push(normalizedMs, now);
        this.maybeEvaluate(now);
    }

    public resetMainThread(): void {
        this.mainChannel.reset();
    }

    public resetAll(resetTier = false): void {
        this.mainChannel.reset();
        this.gpuChannel.reset();
        this.badChecks = 0;
        this.goodChecks = 0;
        this.lastAvgFrameMs = 0;
        this.lastSlowRatio = 0;
        this.lastEvalAt = 0;
        if (resetTier) {
            this.clearSurvivalProbe();
            if (this.currentTier !== 0) {
                const prev = this.currentTier;
                this.currentTier = 0;
                this.lastTransitionAt = 0;
                this.listeners.forEach((cb) => cb(0, prev));
            }
        }
    }

    public onTierChange(listener: ProtectionTierListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public get tier(): ProtectionTier {
        return this.currentTier;
    }

    public get label(): ProtectionLabel {
        return TIER_LABELS[this.currentTier];
    }

    public getSnapshot(): PerformanceGuardSnapshot {
        return {
            tier: this.currentTier,
            label: TIER_LABELS[this.currentTier],
            avgFrameMs: Math.round(this.lastAvgFrameMs * 100) / 100,
            slowFrameRatio: Math.round(this.lastSlowRatio * 1000) / 1000,
        };
    }

    private clearSurvivalProbe(): void {
        if (this.survivalTimer !== null) {
            clearTimeout(this.survivalTimer);
            this.survivalTimer = null;
        }
    }

    private scheduleSurvivalProbe(): void {
        this.clearSurvivalProbe();
        if (typeof setTimeout !== 'function') return;
        this.survivalTimer = setTimeout(() => {
            this.survivalTimer = null;
            if (this.currentTier !== 3) return;
            if (typeof document !== 'undefined' && document.hidden) {
                this.scheduleSurvivalProbe();
                return;
            }
            this.mainChannel.reset();
            this.gpuChannel.reset();
            this.badChecks = 0;
            this.goodChecks = 0;
            this.setTier(2, performance.now());
        }, SURVIVAL_PROBE_MS);
    }

    private maybeEvaluate(now: number): void {
        if (now - this.lastEvalAt < EVAL_INTERVAL_MS) return;
        this.lastEvalAt = now;

        const mainReady = this.mainChannel.isReady(now, MAIN_STALE_MS);
        const gpuReady = this.gpuChannel.isReady(now, GPU_STALE_MS);
        if (!mainReady && !gpuReady) return;

        let avgMs = 0;
        let slowRatio = 0;

        if (mainReady) {
            const m = this.mainChannel.compute();
            // Steady 30Hz native RAF (iOS/macOS Low Power Mode: ~33.3ms/frame) is an OS display cadence,
            // not main-thread jank; avoid infinite Tier-3 survival kill loops when frames stay under 38ms.
            const isSteadyLowPower30Hz = m.avgMs >= 30.5 && m.avgMs <= 36.5 && m.slowRatio >= 0.85;
            if (!isSteadyLowPower30Hz) {
                avgMs = Math.max(avgMs, m.avgMs);
                slowRatio = Math.max(slowRatio, m.slowRatio);
            } else {
                avgMs = Math.max(avgMs, m.avgMs * 0.5);
            }
        }

        if (gpuReady) {
            const g = this.gpuChannel.compute();
            avgMs = Math.max(avgMs, g.avgMs);
            slowRatio = Math.max(slowRatio, g.slowRatio);
        }

        this.lastAvgFrameMs = avgMs;
        this.lastSlowRatio = slowRatio;

        if (avgMs > ESCALATE_AVG_MS || slowRatio >= ESCALATE_SLOW_RATIO) {
            this.badChecks++;
            this.goodChecks = 0;
            if (
                this.badChecks >= 2 &&
                this.currentTier < 3 &&
                now - this.lastTransitionAt >= ESCALATE_COOLDOWN_MS
            ) {
                this.setTier((this.currentTier + 1) as ProtectionTier, now);
                this.badChecks = 0;
            }
            return;
        }

        if (avgMs < RECOVER_AVG_MS && slowRatio < RECOVER_SLOW_RATIO) {
            this.goodChecks++;
            this.badChecks = 0;
            if (
                this.currentTier > 0 &&
                this.goodChecks >= 3 &&
                now - this.lastTransitionAt >= RECOVER_COOLDOWN_MS
            ) {
                this.setTier((this.currentTier - 1) as ProtectionTier, now);
                this.goodChecks = 0;
            }
            return;
        }

        this.badChecks = 0;
        this.goodChecks = 0;
    }

    private setTier(next: ProtectionTier, now: number): void {
        if (next === this.currentTier) return;
        const prev = this.currentTier;
        this.currentTier = next;
        this.lastTransitionAt = now;
        if (next === 3) {
            this.scheduleSurvivalProbe();
        } else {
            this.clearSurvivalProbe();
        }
        this.listeners.forEach((cb) => cb(next, prev));
    }
}

const globalPerfHost = globalThis as unknown as { __FLUXFX_PERF_GUARD__?: PerformanceGuard };
export const performanceGuard: PerformanceGuard =
    globalPerfHost.__FLUXFX_PERF_GUARD__ ??
    (globalPerfHost.__FLUXFX_PERF_GUARD__ = new PerformanceGuard());
