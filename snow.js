/* Winter snow overlay — fixed white snow @ density 3.0 (dark mode only) */
(function (global) {
  'use strict';

  const SNOW_COLOR = [0.96, 0.98, 1.00];
  const FIXED_DENSITY = 3.0;

  const VS = `#version 300 es
  in vec2 a_position;
  void main() { gl_Position = vec4(a_position, 0.0, 1.0); }`;

  const FS = `#version 300 es
  precision highp float;
  uniform vec3 iResolution;
  uniform float iTime;
  uniform vec3 u_snowColor;
  uniform float u_wind;
  uniform float u_fallSpeed;
  uniform float u_density;
  uniform float u_swirl;
  out vec4 fragColor;

  #define LAYERS 18
  #define LAYER_GAIN (66.0 / 18.0)
  #define DEPTH1 .3
  #define WIDTH1 .4
  #define SPEED1 .6
  #define DEPTH2 .1
  #define WIDTH2 .3
  #define SPEED2 .1

  float snowing(in vec2 uv) {
    const mat3 p = mat3(13.323122,23.5112,21.71123,21.1212,28.7312,11.9312,21.8112,14.7212,61.3934);
    vec2 mp = vec2(0.372, 0.5);
    uv.x += mp.x*4.0;
    mp.y *= 0.25;
    float depth = smoothstep(DEPTH1, DEPTH2, mp.y);
    float width = smoothstep(WIDTH1, WIDTH2, mp.y);
    float speed = smoothstep(SPEED1, SPEED2, mp.y);
    float acc = 0.0;
    float windWave = width * 0.055;
    float windPhase = iTime * 0.85;
    float fallTime = speed * iTime * u_fallSpeed;
    float baseWindShift = -u_wind * iTime * 0.55;
    float clampedDensity = clamp(u_density, 0.15, 16.0);
    float presenceThreshold = clamp(1.0 - clampedDensity * 0.06, 0.02, 0.96);
    float densityBoost = mix(0.65, 3.2, clamp((clampedDensity - 0.2) / 15.8, 0.0, 1.0));
    for (int i=0; i < LAYERS; i++) {
      float fi = float(i);
      float layerDepth = fi * depth;
      vec2 q = uv * (1.0 + layerDepth);
      float w = width * mod(fi*7.238917,1.0) - windWave * sin(windPhase + fi*0.35) + 0.018;
      float swirlAmp = 0.14 * u_swirl;
      vec2 swirlOffset = swirlAmp * vec2(
        sin(q.y * 2.2 + iTime * 1.45 + fi * 0.45) + 0.45 * cos(q.x * 1.7 - iTime * 1.1 + fi * 0.25),
        cos(q.x * 2.1 - iTime * 1.35 + fi * 0.40) + 0.45 * sin(q.y * 1.8 + iTime * 1.05 + fi * 0.30)
      );
      q += vec2(w * 0.35 + baseWindShift, fallTime / (1.0 + layerDepth * 0.006)) + swirlOffset;
      vec3 n = vec3(floor(q), 31.189 + fi);
      vec3 m = floor(n) * 0.00001 + fract(n);
      vec3 r = fract((31415.9 + m) / fract(p * m));
      vec2 s = abs(mod(q, 1.0) - 0.5 + 0.9 * r.xy - 0.45);
      float d = 0.6 * max(s.x - s.y, s.x + s.y) + max(s.x, s.y) - 0.01;
      float edge = 0.055;
      float presence = smoothstep(presenceThreshold, 1.0, r.z);
      acc += smoothstep(edge, -edge, d) * (r.x / (1.0 + 0.012 * layerDepth)) * presence * densityBoost;
    }
    return acc * LAYER_GAIN;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / iResolution.y;
    float snowOut = snowing(uv);
    float a = clamp(snowOut, 0.0, 1.0);
    fragColor = vec4(u_snowColor, a);
  }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || 'shader compile failed');
    }
    return sh;
  }

  function createSnow(canvas, options = {}) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
    });
    if (!gl) return { start() {}, stop() {}, setEnabled() {} };

    let program, uniforms, vao;
    let enabled = options.enabled !== false;
    let raf = 0;
    let running = false;
    let startTime = performance.now();

    try {
      const vs = compile(gl, gl.VERTEX_SHADER, VS);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'link failed');
      }
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      uniforms = {
        iResolution: gl.getUniformLocation(program, 'iResolution'),
        iTime: gl.getUniformLocation(program, 'iTime'),
        u_snowColor: gl.getUniformLocation(program, 'u_snowColor'),
        u_wind: gl.getUniformLocation(program, 'u_wind'),
        u_fallSpeed: gl.getUniformLocation(program, 'u_fallSpeed'),
        u_density: gl.getUniformLocation(program, 'u_density'),
        u_swirl: gl.getUniformLocation(program, 'u_swirl'),
      };
    } catch (err) {
      console.warn('Snow shader unavailable:', err);
      return { start() {}, stop() {}, setEnabled() {} };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    }

    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (!enabled) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      resize();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform3f(uniforms.iResolution, canvas.width, canvas.height, 1);
      gl.uniform1f(uniforms.iTime, (now - startTime) / 1000);
      gl.uniform3f(uniforms.u_snowColor, SNOW_COLOR[0], SNOW_COLOR[1], SNOW_COLOR[2]);
      gl.uniform1f(uniforms.u_wind, 0.65);
      gl.uniform1f(uniforms.u_fallSpeed, 1.0);
      gl.uniform1f(uniforms.u_density, FIXED_DENSITY);
      gl.uniform1f(uniforms.u_swirl, 0.35);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function start() {
      if (running) return;
      running = true;
      startTime = performance.now();
      window.addEventListener('resize', resize);
      resize();
      raf = requestAnimationFrame(frame);
      canvas.classList.toggle('is-off', !enabled);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    function setEnabled(v) {
      enabled = !!v;
      canvas.classList.toggle('is-off', !enabled);
      if (enabled) {
        canvas.style.opacity = '';
        canvas.style.visibility = '';
      }
    }

    return { start, stop, setEnabled };
  }

  global.BookVaultSnow = { createSnow, FIXED_DENSITY };
})(window);
