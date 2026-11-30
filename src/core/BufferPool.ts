export class BufferPool {
    private static vec2Pool: Float32Array[] = [];
    private static vec3Pool: Float32Array[] = [];
    private static vec4Pool: Float32Array[] = [];

    // Reusable scratch buffers for hot-loop calculations (zero GC)
    public static readonly scratchVec2 = new Float32Array(2);
    public static readonly scratchVec3 = new Float32Array(3);
    public static readonly scratchVec4 = new Float32Array(4);

    static acquireVec2(x = 0, y = 0): Float32Array {
        const buf = this.vec2Pool.pop() ?? new Float32Array(2);
        buf[0] = x;
        buf[1] = y;
        return buf;
    }

    static releaseVec2(buf: Float32Array): void {
        if (this.vec2Pool.length < 128) this.vec2Pool.push(buf);
    }

    static acquireVec3(x = 0, y = 0, z = 0): Float32Array {
        const buf = this.vec3Pool.pop() ?? new Float32Array(3);
        buf[0] = x;
        buf[1] = y;
        buf[2] = z;
        return buf;
    }

    static releaseVec3(buf: Float32Array): void {
        if (this.vec3Pool.length < 128) this.vec3Pool.push(buf);
    }

    static acquireVec4(x = 0, y = 0, z = 0, w = 1): Float32Array {
        const buf = this.vec4Pool.pop() ?? new Float32Array(4);
        buf[0] = x;
        buf[1] = y;
        buf[2] = z;
        buf[3] = w;
        return buf;
    }

    static releaseVec4(buf: Float32Array): void {
        if (this.vec4Pool.length < 128) this.vec4Pool.push(buf);
    }

    /**
     * Parses hex color (#rgb or #rrggbb) directly into an existing Float32Array(3)
     * without allocating strings or temporary arrays inside the render loop.
     */
    static hexToVec3Into(hex: string, out: Float32Array): Float32Array {
        let clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
        if (clean.length === 3) {
            const r = parseInt(clean[0], 16);
            const g = parseInt(clean[1], 16);
            const b = parseInt(clean[2], 16);
            out[0] = ((r << 4) | r) / 255;
            out[1] = ((g << 4) | g) / 255;
            out[2] = ((b << 4) | b) / 255;
            return out;
        }
        const num = parseInt(clean, 16);
        if (Number.isNaN(num)) {
            out[0] = 1;
            out[1] = 1;
            out[2] = 1;
            return out;
        }
        out[0] = ((num >> 16) & 255) / 255;
        out[1] = ((num >> 8) & 255) / 255;
        out[2] = (num & 255) / 255;
        return out;
    }
}