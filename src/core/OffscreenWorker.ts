import { DEFAULT_VERTEX_SHADER } from './ShaderCache';

const WORKER_SCRIPT = `
let gl = null;
let canvas = null;
let displayProgram = null;
let feedbackProgram = null;
let vao = null;
let vbo = null;
let rafId = 0;

let running = false;
let pausedByHost = false;
let survivalPaused = false;
let reducedMotion = false;
let contextLost = false;
let needsResize = false;
let readyTextureName = null;
let notifiedReady = false;

const AMBIENT_FPS = 30;
const ACTIVE_FPS = 60;
const INTERACTION_BOOST_MS = 1800;
let ambientFps = AMBIENT_FPS;
let activeFps = ACTIVE_FPS;
const STATS_REPORT_INTERVAL_MS = 350;

let boostUntil = 0;
let lastRafTime = 0;
let lastDrawTime = 0;
let lastTargetFps = 0;
let prevFrameDrew = false;
let avgDrawDeltaMs = 0;
let lastStatsReport = 0;

let elapsedSec = 0;
let lastDeltaSec = 0.01667;
let currentSpeed = 1.0;
let targetSpeed = 1.0;

let width = 1;
let height = 1;
let baseDpr = 1;
let dprScale = 1;
let minScale = 0.75;
let dynamicRes = true;

let savedVertexSrc = '';
let savedFragmentSrc = '';
let savedFeedbackSrc = null;
let feedbackScale = 0.5;
let feedbackMaxDim = 896;
let feedbackFloat = true;

let pingPong = null;
let fboW = 1;
let fboH = 1;
let fboFormat = 0;
let fboType = 0;
let readIdx = 0;
let writeIdx = 1;

const frameSamples = new Float32Array(30);
let sampleIdx = 0;
let sampleCount = 0;
let stableWindows = 0;
let lastAdjust = 0;

const displayLocs = new Map();
const feedbackLocs = new Map();
const customUniforms = new Map();
const customTextures = new Map();

const mouse = new Float32Array([0.5, 0.5]);
const targetMouse = new Float32Array([0.5, 0.5]);
const mouseVel = new Float32Array([0.0, 0.0]);
let mouseDown = 0;
let mouseActive = 0;
let targetMouseActive = 0;

let scrollProgress = 0;
let targetScroll = 0;
let scrollVel = 0;

const hasRAF = typeof self.requestAnimationFrame === 'function';
function scheduleFrame(fn) {
  return hasRAF ? self.requestAnimationFrame(fn) : setTimeout(() => fn(performance.now()), 16);
}
function cancelFrame(id) {
  if (!id) return;
  if (hasRAF) self.cancelAnimationFrame(id);
  else clearTimeout(id);
}

function boostInteraction(durationMs) {
  const until = performance.now() + (durationMs || INTERACTION_BOOST_MS);
  if (until > boostUntil) boostUntil = until;
}

// Frame-rate independent exponential smoothing (identical feel at 30Hz, 60Hz, 120Hz ProMotion)
function damp(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
}

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s));
  }
  return s;
}

function linkProgram(vertSrc, fragSrc) {
  const v = compile(gl.VERTEX_SHADER, vertSrc);
  const f = compile(gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

function getLoc(prog, cache, name) {
  if (cache.has(name)) return cache.get(name);
  const loc = gl.getUniformLocation(prog, name);
  cache.set(name, loc);
  return loc;
}

function applyUniform(prog, cache, name, val) {
  const loc = getLoc(prog, cache, name);
  if (!loc) return;
  if (typeof val === 'number') {
    gl.uniform1f(loc, val);
  } else if (val.length === 2) {
    gl.uniform2f(loc, val[0], val[1]);
  } else if (val.length === 3) {
    gl.uniform3f(loc, val[0], val[1], val[2]);
  } else if (val.length === 4) {
    gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
  }
}

function computeFboDims(canvasW, canvasH) {
  let w = Math.max(1, Math.floor(canvasW * feedbackScale));
  let h = Math.max(1, Math.floor(canvasH * feedbackScale));
  // Cap longest edge so 4K/5K Retina screens stay locked at target FPS
  const longest = Math.max(w, h);
  if (longest > feedbackMaxDim) {
    const ratio = feedbackMaxDim / longest;
    w = Math.max(1, Math.floor(w * ratio));
    h = Math.max(1, Math.floor(h * ratio));
  }
  return [w, h];
}

function destroyPingPong() {
  if (!pingPong || !gl) {
    pingPong = null;
    return;
  }
  for (let i = 0; i < pingPong.length; i++) {
    gl.deleteFramebuffer(pingPong[i].fbo);
    gl.deleteTexture(pingPong[i].tex);
  }
  pingPong = null;
}

function createPingPong(canvasW, canvasH) {
  destroyPingPong();
  if (!savedFeedbackSrc || !gl || contextLost) return;

  const dims = computeFboDims(canvasW, canvasH);
  fboW = dims[0];
  fboH = dims[1];

  let internalFormat = gl.RGBA8;
  let texType = gl.UNSIGNED_BYTE;
  const canFloat =
    feedbackFloat &&
    (gl.getExtension('EXT_color_buffer_float') ||
      gl.getExtension('EXT_color_buffer_half_float'));

  if (canFloat) {
    internalFormat = gl.RGBA16F;
    texType = gl.HALF_FLOAT;
  }

  function buildPair(intFmt, type) {
    const pair = [];
    for (let i = 0; i < 2; i++) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, fboW, fboH, 0, gl.RGBA, type, null);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        for (let j = 0; j < pair.length; j++) {
          gl.deleteFramebuffer(pair[j].fbo);
          gl.deleteTexture(pair[j].tex);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return null;
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      pair.push({ fbo, tex });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return pair;
  }

  let pair = buildPair(internalFormat, texType);
  if (!pair && internalFormat !== gl.RGBA8) {
    internalFormat = gl.RGBA8;
    texType = gl.UNSIGNED_BYTE;
    pair = buildPair(internalFormat, texType);
  }

  fboFormat = internalFormat;
  fboType = texType;
  pingPong = pair;
  readIdx = 0;
  writeIdx = 1;
}

function resizePingPong(canvasW, canvasH) {
  if (!pingPong || !gl || contextLost) return;
  const dims = computeFboDims(canvasW, canvasH);
  const nw = dims[0];
  const nh = dims[1];
  if (nw === fboW && nh === fboH) return;

  const oldW = fboW;
  const oldH = fboH;
  const prevRead = pingPong[readIdx];

  const newTargets = [];
  for (let i = 0; i < 2; i++) {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fboFormat, nw, nh, 0, gl.RGBA, fboType, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    newTargets.push({ fbo: fbo, tex: tex });
  }

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, newTargets[0].fbo);
  gl.blitFramebuffer(0, 0, oldW, oldH, 0, 0, nw, nh, gl.COLOR_BUFFER_BIT, gl.LINEAR);

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  for (let i = 0; i < 2; i++) {
    gl.deleteFramebuffer(pingPong[i].fbo);
    gl.deleteTexture(pingPong[i].tex);
  }

  pingPong = [newTargets[0], newTargets[1]];
  fboW = nw;
  fboH = nh;
  readIdx = 0;
  writeIdx = 1;
}

function applySize() {
  if (!canvas || !gl || contextLost) return;
  const w = Math.max(1, Math.round(width * dprScale));
  const h = Math.max(1, Math.round(height * dprScale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
  }
  if (pingPong) {
    resizePingPong(canvas.width, canvas.height);
  }
}

function buildGLPipeline() {
  displayLocs.clear();
  feedbackLocs.clear();
  gl.getExtension('KHR_parallel_shader_compile');

  displayProgram = linkProgram(savedVertexSrc, savedFragmentSrc);
  if (savedFeedbackSrc) {
    feedbackProgram = linkProgram(savedVertexSrc, savedFeedbackSrc);
  }

  vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  needsResize = false;
  applySize();
  if (savedFeedbackSrc) {
    createPingPong(canvas.width, canvas.height);
  }
}

function bindCommonUniforms(prog, cache, resW, resH) {
  const tLoc = getLoc(prog, cache, 'uTime');
  if (tLoc) gl.uniform1f(tLoc, elapsedSec);

  const dLoc = getLoc(prog, cache, 'uDelta');
  if (dLoc) gl.uniform1f(dLoc, lastDeltaSec);

  const rLoc = getLoc(prog, cache, 'uResolution');
  if (rLoc) gl.uniform2f(rLoc, resW, resH);

  const crLoc = getLoc(prog, cache, 'uCanvasResolution');
  if (crLoc) gl.uniform2f(crLoc, canvas.width, canvas.height);

  const dprLoc = getLoc(prog, cache, 'uDpr');
  if (dprLoc) gl.uniform1f(dprLoc, dprScale);

  const mLoc = getLoc(prog, cache, 'uMouse');
  if (mLoc) gl.uniform2f(mLoc, mouse[0], mouse[1]);

  const mvLoc = getLoc(prog, cache, 'uMouseVel');
  if (mvLoc) gl.uniform2f(mvLoc, mouseVel[0], mouseVel[1]);

  const mdLoc = getLoc(prog, cache, 'uMouseDown');
  if (mdLoc) gl.uniform1f(mdLoc, mouseDown);

  const maLoc = getLoc(prog, cache, 'uMouseActive');
  if (maLoc) gl.uniform1f(maLoc, mouseActive);

  const sLoc = getLoc(prog, cache, 'uScroll');
  if (sLoc) gl.uniform1f(sLoc, scrollProgress);

  const svLoc = getLoc(prog, cache, 'uScrollVel');
  if (svLoc) gl.uniform1f(svLoc, scrollVel);

  customUniforms.forEach((val, key) => {
    if (key === 'uSpeed') {
      applyUniform(prog, cache, 'uSpeed', currentSpeed);
    } else {
      applyUniform(prog, cache, key, val);
    }
  });
}

function destroyCustomTextures() {
  if (!gl) {
    customTextures.clear();
    return;
  }
  customTextures.forEach((entry) => {
    if (entry.tex) gl.deleteTexture(entry.tex);
  });
  customTextures.clear();
}

function uploadCustomTexture(name, unit, bitmap, w, h) {
  if (!gl || contextLost) {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    return;
  }
  let entry = customTextures.get(name);
  let tex = entry ? entry.tex : null;
  if (!tex) {
    tex = gl.createTexture();
  }
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  // WebGL2 trilinear mipmaps + anisotropic filtering keeps downscaled WP photos native-<img> crisp!
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  if (aniso) {
    const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (bitmap && typeof bitmap.close === 'function') bitmap.close();

  customTextures.set(name, { unit: unit, tex: tex, width: w, height: h });
  customUniforms.set(name + 'Size', [w, h]);
  customUniforms.set(name + 'Ready', 1.0);
}

function bindCustomTextures(prog, cache) {
  if (customTextures.size === 0) return;
  customTextures.forEach((entry, name) => {
    const loc = getLoc(prog, cache, name);
    if (!loc) return;
    gl.activeTexture(gl.TEXTURE0 + entry.unit);
    gl.bindTexture(gl.TEXTURE_2D, entry.tex);
    gl.uniform1i(loc, entry.unit);
  });
}

function drawFrame() {
  if (!gl || !displayProgram || contextLost) return;

  gl.bindVertexArray(vao);

  if (feedbackProgram && pingPong) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, pingPong[writeIdx].fbo);
    gl.viewport(0, 0, fboW, fboH);
    gl.useProgram(feedbackProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pingPong[readIdx].tex);
    const prevLoc = getLoc(feedbackProgram, feedbackLocs, 'uPrevFrame');
    if (prevLoc) gl.uniform1i(prevLoc, 0);

    bindCustomTextures(feedbackProgram, feedbackLocs);
    bindCommonUniforms(feedbackProgram, feedbackLocs, fboW, fboH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const tmp = readIdx;
    readIdx = writeIdx;
    writeIdx = tmp;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  gl.useProgram(displayProgram);
  if (pingPong) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pingPong[readIdx].tex);
    const fbLoc = getLoc(displayProgram, displayLocs, 'uFeedback');
    if (fbLoc) gl.uniform1i(fbLoc, 0);
    const pfLoc = getLoc(displayProgram, displayLocs, 'uPrevFrame');
    if (pfLoc) gl.uniform1i(pfLoc, 0);
  }

  bindCustomTextures(displayProgram, displayLocs);
  bindCommonUniforms(displayProgram, displayLocs, canvas.width, canvas.height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  if (!notifiedReady) {
    const texReady =
      !readyTextureName ||
      (customTextures.has(readyTextureName) && (customUniforms.get(readyTextureName + 'Ready') || 0) >= 0.5);
    if (texReady) {
      notifiedReady = true;
      self.postMessage({ type: 'ready', uBaseTexReady: true });
    }
  }
}

function updateDynamicRes(delta, now) {
  if (!dynamicRes || minScale >= baseDpr || delta <= 0 || delta > 60) return false;
  frameSamples[sampleIdx] = delta;
  sampleIdx = (sampleIdx + 1) % frameSamples.length;
  if (sampleCount < frameSamples.length) {
    sampleCount++;
    return false;
  }
  if (now - lastAdjust < 750) return false;

  let sum = 0;
  for (let i = 0; i < frameSamples.length; i++) sum += frameSamples[i];
  const avg = sum / frameSamples.length;

  if (avg > 20.5 && dprScale > minScale) {
    dprScale = Math.max(minScale, Number((dprScale - 0.15).toFixed(2)));
    stableWindows = 0;
    lastAdjust = now;
    return true;
  } else if (avg < 17.2 && dprScale < baseDpr) {
    stableWindows++;
    if (stableWindows >= 2) {
      dprScale = Math.min(baseDpr, Number((dprScale + 0.1).toFixed(2)));
      stableWindows = 0;
      lastAdjust = now;
      return true;
    }
  } else {
    stableWindows = 0;
  }
  return false;
}

function stopLoop() {
  running = false;
  cancelFrame(rafId);
  rafId = 0;
  lastRafTime = 0;
  lastDrawTime = 0;
  lastTargetFps = 0;
  prevFrameDrew = false;
  avgDrawDeltaMs = 0;
  lastStatsReport = 0;
  self.postMessage({ type: 'stats', fps: 0, frameTimeMs: 0, targetFps: 0 });
}

function startLoopIfAllowed() {
  if (running || pausedByHost || survivalPaused || reducedMotion || contextLost || !gl) return;
  running = true;
  lastRafTime = 0;
  lastDrawTime = 0;
  prevFrameDrew = false;
  rafId = scheduleFrame(render);
}

function render(now) {
  if (!running || !gl || contextLost) return;

  const rafDelta = lastRafTime ? Math.min(now - lastRafTime, 100) : 16.67;
  lastRafTime = now;

  // Measure dynamic resolution only on frames immediately following a GPU draw
  if (prevFrameDrew) {
    if (updateDynamicRes(rafDelta, now)) {
      needsResize = true;
    }
    prevFrameDrew = false;
  }

  const isBoosted = now < boostUntil || mouseDown > 0.5;
  const targetFps = isBoosted ? activeFps : ambientFps;
  const minIntervalMs = (1000 / targetFps) - 2.0;

  if (lastDrawTime > 0 && (now - lastDrawTime) < minIntervalMs) {
    rafId = scheduleFrame(render);
    return;
  }

  const rawDrawDelta = lastDrawTime ? (now - lastDrawTime) : (1000 / targetFps);
  const drawDelta = Math.min(rawDrawDelta, 100);
  lastDrawTime = now;

  if (targetFps !== lastTargetFps) {
    lastTargetFps = targetFps;
    avgDrawDeltaMs = 0;
  } else if (rawDrawDelta > 0 && rawDrawDelta < 500) {
    avgDrawDeltaMs =
      avgDrawDeltaMs === 0
        ? rawDrawDelta
        : avgDrawDeltaMs * 0.85 + rawDrawDelta * 0.15;
  }

  const dt = Math.max(0.001, Math.min(drawDelta * 0.001, 0.05));
  lastDeltaSec = dt;

  // Smoothly ramp speed and integrate phase time (zero jump when speed changes)
  currentSpeed += (targetSpeed - currentSpeed) * damp(7.5, dt);
  elapsedSec += dt * currentSpeed;

  if (needsResize) {
    needsResize = false;
    applySize();
  }

  // Frame-rate independent hover fade & pointer tracking
  mouseActive += (targetMouseActive - mouseActive) * damp(7.0, dt);
  if (mouseActive < 0.001 && targetMouseActive === 0) mouseActive = 0;

  if (targetMouseActive > 0.5) {
    const prevMx = mouse[0];
    const prevMy = mouse[1];
    const mAlpha = damp(13.0, dt);
    mouse[0] += (targetMouse[0] - mouse[0]) * mAlpha;
    mouse[1] += (targetMouse[1] - mouse[1]) * mAlpha;
    mouseVel[0] = Math.max(-8, Math.min(8, (mouse[0] - prevMx) / dt));
    mouseVel[1] = Math.max(-8, Math.min(8, (mouse[1] - prevMy) / dt));
  } else {
    mouseVel[0] = 0;
    mouseVel[1] = 0;
  }

  const prevS = scrollProgress;
  scrollProgress += (targetScroll - scrollProgress) * damp(9.5, dt);
  scrollVel = Math.max(-6, Math.min(6, (scrollProgress - prevS) / dt));

  drawFrame();
  prevFrameDrew = true;

  if (avgDrawDeltaMs > 0 && now - lastStatsReport >= STATS_REPORT_INTERVAL_MS) {
    lastStatsReport = now;
    self.postMessage({
      type: 'stats',
      fps: Math.round(1000 / avgDrawDeltaMs),
      frameTimeMs: Math.round(avgDrawDeltaMs * 100) / 100,
      targetFps: targetFps,
    });
  }

  rafId = scheduleFrame(render);
}

function onContextLost(e) {
  e.preventDefault();
  contextLost = true;
  stopLoop();
  pingPong = null;
  customTextures.clear();
  displayProgram = null;
  feedbackProgram = null;
}

function onContextRestored() {
  if (!gl) return;
  try {
    contextLost = false;
    buildGLPipeline();
    self.postMessage({ type: 'needTextures' });
    drawFrame();
    if (!reducedMotion) {
      startLoopIfAllowed();
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: 'Context restore failed: ' + String(err) });
  }
}

self.onmessage = function(e) {
  const msg = e.data;
  switch (msg.type) {
    case 'init': {
      try {
        canvas = msg.canvas;
        width = msg.width;
        height = msg.height;
        baseDpr = msg.maxDpr;
        dprScale = baseDpr;
        minScale = msg.minDpr;
        dynamicRes = msg.dynamicRes;
        reducedMotion = !!msg.reducedMotion;
        ambientFps = msg.ambientFps || AMBIENT_FPS;
        activeFps = msg.activeFps || ACTIVE_FPS;
        survivalPaused = !!msg.survivalPaused;
        readyTextureName = msg.readyTextureName || null;
        notifiedReady = false;
        savedVertexSrc = msg.vertexShader;
        savedFragmentSrc = msg.fragmentShader;
        savedFeedbackSrc = msg.feedbackShader || null;
        feedbackScale = msg.feedbackScale ?? 0.5;
        feedbackMaxDim = msg.feedbackMaxDim ?? 896;
        feedbackFloat = msg.feedbackFloat !== false;
        scrollProgress = msg.initialScroll ?? 0;
        targetScroll = scrollProgress;

        canvas.addEventListener('webglcontextlost', onContextLost, false);
        canvas.addEventListener('webglcontextrestored', onContextRestored, false);

        gl = canvas.getContext('webgl2', {
          alpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false
        });

        if (!gl) {
          self.postMessage({ type: 'error', message: 'WebGL2 unavailable in worker' });
          return;
        }

        if (msg.uniforms) {
          for (const k in msg.uniforms) {
            customUniforms.set(k, msg.uniforms[k]);
            if (k === 'uSpeed' && typeof msg.uniforms[k] === 'number') {
              currentSpeed = msg.uniforms[k];
              targetSpeed = msg.uniforms[k];
            }
          }
        }

        buildGLPipeline();

        drawFrame();
        if (!reducedMotion) {
          startLoopIfAllowed();
        }
      } catch (err) {
        self.postMessage({ type: 'error', message: String(err) });
      }
      break;
    }
    case 'resize':
      width = msg.width;
      height = msg.height;
      boostInteraction(600);
      if (reducedMotion && !pausedByHost && !contextLost) {
        needsResize = false;
        applySize();
        drawFrame();
      } else {
        needsResize = true;
      }
      break;
    case 'protection':
      ambientFps = msg.ambientFps || AMBIENT_FPS;
      activeFps = msg.activeFps || ACTIVE_FPS;
      minScale = msg.minDpr;
      baseDpr = msg.maxDpr;
      dynamicRes = minScale < baseDpr;
      dprScale = Math.min(baseDpr, Math.max(minScale, dprScale));
      if (typeof msg.feedbackMaxDim === 'number') {
        feedbackMaxDim = msg.feedbackMaxDim;
      }
      sampleCount = 0;
      sampleIdx = 0;
      stableWindows = 0;
      if (msg.suspended) {
        survivalPaused = true;
        stopLoop();
      } else {
        const wasSuspended = survivalPaused;
        survivalPaused = false;
        if (reducedMotion && !pausedByHost && !contextLost) {
          needsResize = false;
          applySize();
          drawFrame();
        } else {
          needsResize = true;
          if (wasSuspended) startLoopIfAllowed();
        }
      }
      break;
    case 'dprBounds':
      minScale = msg.minDpr;
      baseDpr = msg.maxDpr;
      dprScale = baseDpr;
      sampleCount = 0;
      sampleIdx = 0;
      stableWindows = 0;
      if (reducedMotion && !pausedByHost && !contextLost) {
        needsResize = false;
        applySize();
        drawFrame();
      } else {
        needsResize = true;
      }
      break;
    case 'mouseEnter':
      mouse[0] = msg.x;
      mouse[1] = msg.y;
      targetMouse[0] = msg.x;
      targetMouse[1] = msg.y;
      mouseVel[0] = 0;
      mouseVel[1] = 0;
      targetMouseActive = 1;
      boostInteraction(INTERACTION_BOOST_MS);
      break;
    case 'mouse':
      targetMouse[0] = msg.x;
      targetMouse[1] = msg.y;
      targetMouseActive = 1;
      boostInteraction(INTERACTION_BOOST_MS);
      break;
    case 'mouseLeave':
      targetMouseActive = 0;
      mouseDown = 0;
      mouseVel[0] = 0;
      mouseVel[1] = 0;
      break;
    case 'mouseDown':
      mouseDown = msg.down ? 1 : 0;
      boostInteraction(INTERACTION_BOOST_MS);
      break;
    case 'scroll':
      targetScroll = msg.progress;
      boostInteraction(1200);
      if (reducedMotion && !pausedByHost && !contextLost) {
        scrollProgress = targetScroll;
        scrollVel = 0;
        drawFrame();
      }
      break;
    case 'uniform':
      customUniforms.set(msg.name, msg.value);
      if (msg.name === 'uSpeed' && typeof msg.value === 'number') {
        targetSpeed = msg.value;
      }
      boostInteraction(1200);
      if (reducedMotion && !contextLost) drawFrame();
      break;
    case 'uniformsBatch':
      if (msg.uniforms) {
        for (const k in msg.uniforms) {
          customUniforms.set(k, msg.uniforms[k]);
          if (k === 'uSpeed' && typeof msg.uniforms[k] === 'number') {
            targetSpeed = msg.uniforms[k];
          }
        }
      }
      boostInteraction(1200);
      if (reducedMotion && !contextLost) drawFrame();
      break;
    case 'texture':
      uploadCustomTexture(msg.name, msg.unit, msg.bitmap, msg.width, msg.height);
      boostInteraction(600);
      if (!contextLost && (reducedMotion || pausedByHost || !notifiedReady || msg.name === readyTextureName)) {
        drawFrame();
      }
      break;
    case 'clearTexture': {
      const existingTex = customTextures.get(msg.name);
      if (existingTex) {
        if (gl && existingTex.tex) gl.deleteTexture(existingTex.tex);
        customTextures.delete(msg.name);
      }
      customUniforms.set(msg.name + 'Ready', 0.0);
      if (reducedMotion && !contextLost) drawFrame();
      break;
    }
    case 'reducedMotion':
      reducedMotion = !!msg.value;
      if (reducedMotion) {
        stopLoop();
        if (needsResize) {
          needsResize = false;
          applySize();
        }
        drawFrame();
      } else {
        startLoopIfAllowed();
      }
      break;
    case 'renderOnce':
      if (needsResize) {
        needsResize = false;
        applySize();
      }
      drawFrame();
      break;
    case 'pause':
      pausedByHost = true;
      stopLoop();
      break;
    case 'resume':
      pausedByHost = false;
      if (reducedMotion) {
        if (needsResize) {
          needsResize = false;
          applySize();
        }
        drawFrame();
      } else {
        startLoopIfAllowed();
      }
      break;
    case 'destroy':
      stopLoop();
      if (canvas) {
        canvas.removeEventListener('webglcontextlost', onContextLost, false);
        canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      }
      if (gl) {
        destroyPingPong();
        destroyCustomTextures();
        if (displayProgram) gl.deleteProgram(displayProgram);
        if (feedbackProgram) gl.deleteProgram(feedbackProgram);
        if (vbo) gl.deleteBuffer(vbo);
        if (vao) gl.deleteVertexArray(vao);
        if (!gl.isContextLost()) {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      }
      gl = null;
      canvas = null;
      self.close();
      break;
  }
};
`;

let sharedBlobUrl: string | null = null;

export function supportsOffscreenCanvas(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined' ||
    !('transferControlToOffscreen' in HTMLCanvasElement.prototype)
  ) {
    return false;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isWebKitSafari =
    /iP(ad|hone|od)/i.test(ua) || /^((?!chrome|android).)*safari/i.test(ua);

  return !isWebKitSafari;
}

export function createWebGLWorker(): Worker {
  if (!sharedBlobUrl) {
    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    sharedBlobUrl = URL.createObjectURL(blob);
  }
  return new Worker(sharedBlobUrl);
}

export const WORKER_VERTEX_SHADER = DEFAULT_VERTEX_SHADER;