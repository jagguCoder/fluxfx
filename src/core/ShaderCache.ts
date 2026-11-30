export const DEFAULT_VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

interface CachedProgram {
    program: WebGLProgram;
    uniforms: Map<string, WebGLUniformLocation | null>;
}

export class ShaderCache {
    private static contextCache = new WeakMap<
        WebGL2RenderingContext,
        Map<string, CachedProgram>
    >();

    private static hashSource(vert: string, frag: string): string {
        const str = vert + '|' + frag;
        let hash = 2166136261;
        for (let i = 0; i < str.length; i++) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0).toString(36);
    }

    private static compileShader(
        gl: WebGL2RenderingContext,
        type: number,
        source: string
    ): WebGLShader {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('[FluxFX] Failed to create WebGLShader');

        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const info = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(`[FluxFX] Shader compile error:\n${info}`);
        }
        return shader;
    }

    public static getOrCreateProgram(
        gl: WebGL2RenderingContext,
        fragmentSource: string,
        vertexSource: string = DEFAULT_VERTEX_SHADER
    ): CachedProgram {
        let map = this.contextCache.get(gl);
        if (!map) {
            map = new Map();
            this.contextCache.set(gl, map);
        }

        const key = this.hashSource(vertexSource, fragmentSource);
        const existing = map.get(key);
        if (existing) return existing;

        gl.getExtension('KHR_parallel_shader_compile');

        const vert = this.compileShader(gl, gl.VERTEX_SHADER, vertexSource);
        const frag = this.compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);

        const program = gl.createProgram();
        if (!program) {
            gl.deleteShader(vert);
            gl.deleteShader(frag);
            throw new Error('[FluxFX] Failed to create WebGLProgram');
        }

        gl.attachShader(program, vert);
        gl.attachShader(program, frag);
        gl.linkProgram(program);

        gl.deleteShader(vert);
        gl.deleteShader(frag);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const info = gl.getProgramInfoLog(program);
            gl.deleteProgram(program);
            throw new Error(`[FluxFX] Program link error:\n${info}`);
        }

        const entry: CachedProgram = {
            program,
            uniforms: new Map(),
        };
        map.set(key, entry);
        return entry;
    }

    public static getUniformLocation(
        gl: WebGL2RenderingContext,
        entry: CachedProgram,
        name: string
    ): WebGLUniformLocation | null {
        if (entry.uniforms.has(name)) {
            return entry.uniforms.get(name) ?? null;
        }
        const loc = gl.getUniformLocation(entry.program, name);
        entry.uniforms.set(name, loc);
        return loc;
    }

    public static precompile(
        gl: WebGL2RenderingContext,
        fragmentShaders: string[]
    ): void {
        for (let i = 0; i < fragmentShaders.length; i++) {
            this.getOrCreateProgram(gl, fragmentShaders[i]);
        }
    }

    public static disposeContext(gl: WebGL2RenderingContext): void {
        const map = this.contextCache.get(gl);
        if (!map) return;
        map.forEach((entry) => gl.deleteProgram(entry.program));
        map.clear();
        this.contextCache.delete(gl);
    }
}