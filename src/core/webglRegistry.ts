export interface WebGLBridge {
    getActiveContexts(): number;
    getMaxActiveContexts(): number;
    getSuspendedContexts(): number;
    setMaxActiveContexts(limit: number): void;
    getRenderStats(): { activeRendering: number; fps: number; frameTimeMs: number };
    purgeRecycledContexts(): void;
}

interface GlobalWebGLBridgeHost {
    __FLUXFX_WEBGL_BRIDGE__?: WebGLBridge;
    __FLUXFX_PENDING_MAX_WEBGL__?: number;
}

const host = globalThis as unknown as GlobalWebGLBridgeHost;

export function registerWebGLBridge(bridge: WebGLBridge): void {
    host.__FLUXFX_WEBGL_BRIDGE__ = bridge;
    if (typeof host.__FLUXFX_PENDING_MAX_WEBGL__ === 'number') {
        bridge.setMaxActiveContexts(host.__FLUXFX_PENDING_MAX_WEBGL__);
    }
}

export function getWebGLBridge(): WebGLBridge | null {
    return host.__FLUXFX_WEBGL_BRIDGE__ ?? null;
}

export function setMaxWebGLContextsBridge(limit: number): void {
    const next = Math.max(1, Math.floor(limit));
    host.__FLUXFX_PENDING_MAX_WEBGL__ = next;
    host.__FLUXFX_WEBGL_BRIDGE__?.setMaxActiveContexts(next);
}

export function getDefaultPendingMaxWebGL(): number {
    return host.__FLUXFX_PENDING_MAX_WEBGL__ ?? 4;
}
