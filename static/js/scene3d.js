(() => {
  "use strict";
  /* Raw-WebGL particle world (no libraries, works offline). Every point's position is computed in the vertex
     shader from a static random seed and blended between four scenes by the page's scroll stage
     (0 hero, 1 process, 2 analyzer, 3 about, 4 credits), so the CPU only sends a few uniforms per frame. */
  const VS = `
    attribute vec4 a;
    uniform float t, st, asp, px, fly, cp, cu;
    uniform vec2 rot;
    varying vec3 c;
    varying float al;
    const float TAU = 6.2831853;
    float W(float i) { return smoothstep(0.0, 1.0, 1.0 - abs(st - i)); }

    vec3 sceneHero() {                       // tilted rings of dust around the portrait + distant stars
      if (a.w > 0.8) return (a.xyz - 0.5) * vec3(15.0, 9.0, 10.0) + vec3(0.0, 0.0, -2.0);
      float id = floor(a.w * 3.75);
      float ang = a.x * TAU + t * (0.1 + 0.06 * id);
      float r = 2.2 + id * 0.8 + (a.y - 0.5) * 0.22;
      float k = 0.55 + id * 0.4;
      vec3 p = vec3(cos(ang) * r, (a.z - 0.5) * 0.3 + sin(ang * 2.0 + t) * 0.06, sin(ang) * r);
      p = vec3(p.x, p.y * cos(k) - p.z * sin(k), p.y * sin(k) + p.z * cos(k));
      return p + vec3(asp > 1.25 ? 1.9 : 0.0, 0.2, 0.0);
    }
    vec3 sceneProcess() {                    // three depth layers the camera moves through
      float L = floor(a.w * 3.0);
      float x = (a.x - 0.5) * 12.0;
      return vec3(x, (a.y - 0.5) * 6.0 + sin(x * 0.7 + t * 0.6 + L * 2.0) * 0.25, -1.5 - L * 3.4 - a.z * 1.2);
    }
    vec3 sceneFloor() {                      // calm wave field, kept dim behind the workspace
      float x = (a.x - 0.5) * 15.0, z = 1.0 - a.y * 13.0;
      return vec3(x, -2.5 + sin(x * 0.5 + t * 0.45) * 0.28 + cos(z * 0.5 + t * 0.35) * 0.28, z);
    }
    vec3 sceneOrb() {                        // dust gathers into a slowly turning sphere
      float th = a.x * TAU + t * 0.12, ph = acos(2.0 * a.y - 1.0);
      float r = 2.5 + sin(t * 0.6 + a.z * 6.0) * 0.1;
      return vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th)) * r + vec3(0.0, 0.0, -1.0);
    }
    float roleSize = 1.0, roleAlpha = 1.0;      // per-point look inside the credits scene (written by sceneCredits)
    vec3 creditStar(float k) {                  // four stars of a constellation: a loose frame around the names
      float sx = clamp(asp / 1.6, 0.35, 1.0), sy = mix(1.0, 1.9, 1.0 - sx);
      vec3 b = k < 0.5 ? vec3(-3.2, 1.45, 0.0) : (k < 1.5 ? vec3(3.2, 1.6, -0.5) : (k < 2.5 ? vec3(3.0, -1.55, 0.4) : vec3(-3.1, -1.45, -0.3)));
      return vec3(b.x * sx, b.y * sy, b.z) + vec3(sin(t * 0.3 + k * 1.7), cos(t * 0.27 + k * 2.3), 0.0) * 0.12;
    }
    vec3 sceneCredits() {                    // constellation: one star lights up per name, threads of light join them, embers drift
      float g = a.w;
      if (g < 0.14) {                        // star: a small cloud of dust that swells and pulses when its name arrives
        float k = floor(g / 0.035);
        float lit = smoothstep(k, k + 0.9, cu), dd = (cu - k - 0.9) * 2.0, pulse = exp(-dd * dd);
        float th = a.x * TAU, ph = acos(2.0 * a.y - 1.0), core = step(0.96, a.y);
        float rad = (0.12 + 0.5 * a.z * a.z) * (0.6 + 0.6 * lit + 0.5 * pulse) * mix(1.0, 0.25, core);
        roleSize = mix(1.2, 2.6, core) * (0.5 + 0.9 * lit + 0.8 * pulse);
        roleAlpha = 0.16 + 0.84 * lit + 0.6 * pulse;
        return creditStar(k) + vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th)) * rad;
      }
      if (g < 0.62) {                        // thread: a curved line of light drawn from star to star, closing the frame at the end
        float q = (g - 0.14) / 0.12, k = floor(q), s = fract(q);
        float drawn = clamp((cu - k - 0.7) / 0.6, 0.0, 1.0), hd = (s - drawn) * 12.0, head = exp(-hd * hd);
        vec3 p0 = creditStar(k), p1 = creditStar(mod(k + 1.0, 4.0)), m = (p0 + p1) * 0.5;
        vec3 c0 = vec3(m.xy + normalize(m.xy + 0.001) * 0.65, m.z + 0.6);
        roleSize = 0.75 + head * 0.9;
        roleAlpha = step(s, drawn) * 0.55 + head * step(0.001, drawn) * 0.9;
        return (1.0 - s) * (1.0 - s) * p0 + 2.0 * (1.0 - s) * s * c0 + s * s * p1 + (a.xyz - 0.5) * 0.05;
      }
      vec3 dust = (a.xyz - 0.5) * vec3(14.0, 9.0, 8.0);   // embers rising slowly through the depth
      dust.y = mod(dust.y + 4.5 + t * (0.12 + 0.2 * a.z), 9.0) - 4.5;
      dust.x += sin(t * 0.2 + a.y * 6.0) * 0.25;
      roleSize = 0.7 + a.z * 0.9;
      roleAlpha = (0.35 + 0.65 * abs(sin(t * 1.3 + a.x * 50.0))) * 0.7;
      return dust + vec3(0.0, 0.0, -1.0);
    }

    void main() {
      float w2 = W(2.0), w4 = W(4.0);
      vec3 p = sceneHero() * W(0.0) + sceneProcess() * W(1.0) + sceneFloor() * w2 + sceneOrb() * W(3.0) + sceneCredits() * w4;
      float cy = cos(rot.x), sy = sin(rot.x), cx = cos(rot.y), sx = sin(rot.y);
      p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
      p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
      p.z += fly - 7.0 + w4 * cp * 0.9;   // the camera drifts a little closer while the credits run
      float w = -p.z;
      if (w < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; c = vec3(0.0); al = 0.0; return; }
      vec2 ndc = vec2(p.x * 1.7 / (w * asp), p.y * 1.7 / w);
      gl_Position = vec4(ndc, 0.0, 1.0);
      gl_PointSize = clamp(px * (1.6 + 3.6 * a.z) * 7.0 / w * mix(1.0, 1.6 * roleSize, w4), 1.5, 14.0);
      c = mix(mix(vec3(0.655, 0.545, 0.98), vec3(0.77, 0.69, 1.0), a.z), vec3(0.91, 0.475, 0.976), step(0.86, fract(a.x * 7.31 + a.y)));
      c = mix(c, vec3(1.0, 0.7, 0.98), w4 * smoothstep(14.0, 4.0, w) * 0.5);   // nearer dust warms toward pink
      c = mix(c, vec3(1.0, 0.88, 1.0), w4 * smoothstep(1.4, 2.4, roleSize) * 0.8);   // star cores glow white-pink
      float cen = 1.0 - smoothstep(0.25, 0.8, length(ndc * vec2(asp * 0.5, 1.0)));   // keep the area behind the names calm
      al = clamp(6.0 / w - 0.1, 0.0, 1.0) * (0.45 + 0.55 * a.y) * mix(1.0, 0.5, w2) * mix(1.0, 1.7 * roleAlpha, w4) * (1.0 - w4 * 0.5 * cen);
    }`;
  const FS = `
    precision mediump float;
    varying vec3 c;
    varying float al;
    void main() {
      vec2 d = gl_PointCoord - 0.5;
      float r = dot(d, d) * 4.0;
      if (r > 1.0) discard;
      float f = (1.0 - r) * (1.0 - r) * al;
      gl_FragColor = vec4(c * f, f);
    }`;

  function rng(seed) { // mulberry32: fixed seed keeps the dust pattern identical on every load
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function create(canvas, count) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);

    const rand = rng(20261121), seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);

    const U = {};
    ["t", "st", "asp", "px", "fly", "cp", "cu", "rot"].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 0);

    let quality = 1, lost = false;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; });

    return {
      get lost() { return lost; },
      setQuality(q) { quality = q; }, // drawing a prefix of the seeds keeps the density uniform
      resize(dpr) {
        const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        gl.viewport(0, 0, w, h);
      },
      render(s) {
        if (lost) return;
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(U.t, s.t); gl.uniform1f(U.st, s.st); gl.uniform1f(U.fly, s.fly);
        gl.uniform1f(U.cp, s.cp || 0); gl.uniform1f(U.cu, s.cu || 0);
        gl.uniform1f(U.asp, canvas.width / canvas.height); gl.uniform1f(U.px, canvas.height / 900);
        gl.uniform2f(U.rot, s.yaw, s.pitch);
        gl.drawArrays(gl.POINTS, 0, Math.max(200, Math.floor(count * quality)));
      }
    };
  }

  window.AurelScene = { create };
})();
