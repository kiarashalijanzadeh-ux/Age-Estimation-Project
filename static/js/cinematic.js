(() => {
  "use strict";
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lite = new URLSearchParams(location.search).get("3d") === "off"; // ?3d=off -> previous plain 2D look
  const fine = matchMedia("(pointer:fine)").matches;
  const progress = $("#cinematicProgress"), header = $(".site-header"), modal = $("#cameraModal");
  const hero = $("#home"), heroVisual = $(".hero-visual"), heroCopy = $(".hero-copy"), portrait = $(".portrait-card");
  const sections = ["#home", ".process-section", "#analyzer", "#about"].map($);
  const links = $$(".main-nav a");
  const credits = $(".credits-section"), creditNames = $$(".credit-name");
  const fx = !reduce && !lite && !!heroVisual && sections.every(Boolean);

  // [selector, depth amplitude, recedes when it leaves through the top]
  const profile = [[".process-heading-copy", .6, 0], [".process-card", 1, 1], [".mode-tabs", 0, 0], [".mode-pane", 0, 0], [".about-shell", .7, 0]];
  const targets = [];
  profile.forEach(([sel, amp, exit]) => $$(sel).forEach((el, i) => {
    el.setAttribute("data-cinematic-reveal", "");
    targets.push({ el, amp, exit, off: sel === ".process-card" ? (i % 3) * .07 : 0, key: "" });
  }));

  function chrome(sy, vh) {
    if (progress) progress.style.transform = `scaleX(${clamp(sy / Math.max(1, root.scrollHeight - vh), 0, 1).toFixed(4)})`;
    if (header) header.classList.toggle("is-scrolled", sy > 24);
  }

  // Plain mode (reduced motion or ?3d=off): simple reveal, progress bar and the previous 2D particle field.
  if (!fx) {
    if (!reduce && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("is-visible", e.isIntersecting)), { threshold: .14, rootMargin: "0px 0px -5% 0px" });
      targets.forEach((t) => io.observe(t.el));
    } else targets.forEach((t) => t.el.classList.add("is-visible"));
    const tick = () => chrome(scrollY, innerHeight);
    addEventListener("scroll", tick, { passive: true });
    addEventListener("resize", tick, { passive: true });
    tick();
    if (!reduce) ambient2D();
    return;
  }

  root.classList.add("fx3d");

  // Pointer depth: eased tilt + moving light on the hero portrait group and the process cards (mouse only).
  const tilts = [];
  function tiltable(host, el, ax, ay, apply) {
    const o = { tx: 0, ty: 0, cx: 0, cy: 0, w: "", apply };
    el.insertAdjacentHTML("beforeend", '<i class="fx-sheen" aria-hidden="true"></i>');
    host.addEventListener("pointermove", (e) => {
      const r = host.getBoundingClientRect(), q = el === host ? r : el.getBoundingClientRect();
      o.tx = -((e.clientY - r.top) / r.height - .5) * ax;
      o.ty = ((e.clientX - r.left) / r.width - .5) * ay;
      el.style.setProperty("--gx", `${clamp((e.clientX - q.left) / q.width * 100, 0, 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${clamp((e.clientY - q.top) / q.height * 100, 0, 100).toFixed(1)}%`);
      el.classList.add("is-hot");
    });
    host.addEventListener("pointerleave", () => { o.tx = o.ty = 0; el.classList.remove("is-hot"); });
    tilts.push(o);
  }
  if (fine) {
    $$(".process-card").forEach((el) => tiltable(el, el, 9, 11, (x, y) => { el.style.setProperty("--trx", `${x}deg`); el.style.setProperty("--try", `${y}deg`); }));
    if (portrait) tiltable(heroVisual, portrait, 8, 10, (x, y) => { heroVisual.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`; });
  }

  // WebGL world behind the page. Without WebGL the DOM depth effects still run, with the 2D particle field behind.
  const sceneCanvas = $("#sceneCanvas");
  let scene = null, quality = 1, px = 0, py = 0, tpx = 0, tpy = 0;
  const dpr = () => Math.min(devicePixelRatio || 1, innerWidth <= 700 ? 1.25 : 1.5) * (quality < .6 ? .8 : 1);
  if (sceneCanvas && window.AurelScene) {
    scene = AurelScene.create(sceneCanvas, innerWidth <= 700 ? 1400 : 3400);
    if (scene) { root.classList.add("gl3d"); scene.resize(dpr()); }
  }
  if (!scene) ambient2D();
  addEventListener("resize", () => scene && scene.resize(dpr()), { passive: true });
  if (fine) addEventListener("pointermove", (e) => { tpx = e.clientX / innerWidth - .5; tpy = e.clientY / innerHeight - .5; }, { passive: true });

  const docY = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; }; // layout position, ignores transforms
  let ds = scrollY, active = -1, frames = 0, acc = 0;

  function step(dt, time) {
    const sy = scrollY, vh = innerHeight, small = innerWidth <= 700;
    // Damped scroll: native scrolling is untouched, only the extra 3D motion follows it with an ease.
    ds += (sy - ds) * (1 - Math.exp(-dt * 6.5));
    if (Math.abs(sy - ds) < .1) ds = sy;
    const lag = sy - ds;

    // All layout reads first, then all writes.
    const sr = sections.map((s) => s.getBoundingClientRect());
    const tm = targets.map((t) => (t.el.offsetParent ? [docY(t.el) - sy + lag, t.el.offsetHeight] : null));
    const hb = hero.getBoundingClientRect();
    const ct = credits ? [docY(credits) - sy + lag, credits.offsetHeight] : null;

    // Scene stage 0..3 (hero, process, analyzer, about) from where each section's middle sits against the viewport centre.
    const mids = sr.map((r) => r.top + r.height / 2 + lag);
    let st = 0;
    for (let i = 0; i < 3; i++) if (vh / 2 >= mids[i]) st = i + clamp((vh / 2 - mids[i]) / Math.max(1, mids[i + 1] - mids[i]), 0, 1);

    // Scroll-scrubbed entrance/exit: fully reversible, driven by position instead of one-shot animations.
    targets.forEach((t, i) => {
      const m = tm[i];
      if (!m || !m[1]) return;
      const a = t.amp * (small ? .55 : 1);
      const e = sstep(0, 1, (m[0] - vh * .62) / (vh * .38) - t.off);
      const x = t.exit ? sstep(0, 1, (vh * .3 - (m[0] + m[1])) / (vh * .3)) : 0;
      const v = [clamp(1 - e * (.55 + .4 * Math.min(a, 1)) - x * .5, .06, 1).toFixed(3), (e * 80 * a - x * 20).toFixed(1), small ? "0" : (-e * 260 * a - x * 140).toFixed(1), (e * 14 * a - x * 5).toFixed(2)];
      const key = v.join("|");
      if (key === t.key) return;
      t.key = key;
      const s = t.el.style;
      s.setProperty("--o", v[0]); s.setProperty("--ty", `${v[1]}px`); s.setProperty("--tz", `${v[2]}px`); s.setProperty("--rx", `${v[3]}deg`);
    });

    let cp = 0, cu = 0;
    if (ct) { // credits: the pinned stage reveals the names one by one as you scroll through it
      const p = clamp(-ct[0] / Math.max(1, ct[1] - vh), 0, 1), u = p * (creditNames.length + .6);
      cp = p;
      st += (4 - st) * clamp((vh * .9 - ct[0]) / (vh * .9), 0, 1); // the scene morphs into the credits tunnel as the stage arrives
      cu = u; // the constellation lights one star per name
      creditNames.forEach((el, i) => { const a = sstep(i, i + .9, u).toFixed(3); if (el.dataset.a !== a) { el.dataset.a = a; el.style.setProperty("--a", a); } });
      credits.style.setProperty("--hint", (1 - sstep(0, .05, p)).toFixed(2));
    }

    if (innerWidth > 980) { // layered hero parallax: portrait group and copy drift at different speeds
      const off = hb.top + lag, shift = clamp(-off * .06, -48, 48);
      heroVisual.style.translate = `0 ${shift.toFixed(1)}px`;
      heroVisual.style.opacity = clamp(1 - Math.max(0, -off) / (vh * 1.4), .35, 1).toFixed(3);
      if (heroCopy) heroCopy.style.translate = `0 ${(-shift * .4).toFixed(1)}px`;
    }

    const ai = st < 1.6 ? 0 : st < 2.6 ? 1 : 2; // nav links: Home / Analyzer / About
    if (ai !== active) { active = ai; links.forEach((l, k) => l.classList.toggle("is-active", k === ai)); }
    chrome(sy, vh);

    const k = 1 - Math.exp(-dt * 9);
    tilts.forEach((o) => {
      o.cx += (o.tx - o.cx) * k; o.cy += (o.ty - o.cy) * k;
      const x = o.cx.toFixed(2), y = o.cy.toFixed(2), w = `${x}|${y}`;
      if (w !== o.w) { o.w = w; o.apply(x, y); }
    });
    px += (tpx - px) * (1 - Math.exp(-dt * 3)); py += (tpy - py) * (1 - Math.exp(-dt * 3));

    if (scene) {
      if (scene.lost) { scene = null; root.classList.remove("gl3d"); ambient2D(); return; }
      scene.render({ t: time, st, fly: 3 * sstep(.4, 1.6, st) - 1.4 * sstep(2, 3, st), cp, cu, yaw: px * .22 + Math.sin(time * .12) * .06, pitch: py * .14 });
      if (++frames > 40) { // adaptive quality: thin the dust when frames take too long on this machine
        acc += dt;
        if (frames % 45 === 0) {
          if (acc / 45 > .028 && quality > .4) { quality = Math.max(.4, quality * .78); scene.setQuality(quality); scene.resize(dpr()); }
          acc = 0;
        }
      }
    }
  }

  const t0 = performance.now();
  let last = t0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (document.hidden || (modal && modal.classList.contains("active"))) return; // nothing to see: save the GPU
    step(dt, (now - t0) / 1000);
  }
  step(0, 0); // settle the first frame before paint so nothing flashes in
  requestAnimationFrame(loop);

  // Previous 2D particle field: fallback when WebGL is missing/lost or with ?3d=off.
  function ambient2D() {
    const canvas = $("#ambientCanvas");
    if (!canvas || reduce || !canvas.getContext) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    let width = 0, height = 0, dpr2 = 1, particles = [], frame = 0;
    const count = Math.min(58, Math.max(28, Math.floor(innerWidth / 24)));
    function resize() {
      dpr2 = Math.min(devicePixelRatio || 1, 1.5);
      width = innerWidth; height = innerHeight;
      canvas.width = Math.round(width * dpr2); canvas.height = Math.round(height * dpr2);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      ctx.setTransform(dpr2, 0, 0, dpr2, 0, 0);
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        vx: (Math.random() - .5) * .14, vy: (Math.random() - .5) * .14,
        r: .6 + Math.random() * 1.4, a: .16 + Math.random() * .38
      }));
    }
    function draw() {
      requestAnimationFrame(draw);
      if (++frame % 2) return; // ~30fps is plenty for slow drifting dust
      ctx.clearRect(0, 0, width, height);
      const link = Math.min(145, width * .14);
      particles.forEach((p, i) => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < -8) p.x = width + 8; if (p.x > width + 8) p.x = -8;
        if (p.y < -8) p.y = height + 8; if (p.y > height + 8) p.y = -8;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(195,176,255,${p.a})`; ctx.fill();
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j], d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < link) {
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(160,125,235,${.045 * (1 - d / link)})`; ctx.lineWidth = .65; ctx.stroke();
          }
        }
      });
    }
    resize(); requestAnimationFrame(draw);
    addEventListener("resize", resize, { passive: true });
  }
})();
