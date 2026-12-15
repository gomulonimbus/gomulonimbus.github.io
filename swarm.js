/* Gomulonimbus portfolio — swarm, ported from the swarm-cursors repo.
 *
 * The flock engine below (Engine#makeCursor, #flockTarget, #flock,
 * #follow, #scr, and the agent constants) is transcribed from
 * swarm-rebuild/swarm.js in github.com/DhvanilPatel/swarm-cursors —
 * itself a tribute to Joel Califa's "Swarm" site (califa.github.io) —
 * at the site owner's direction. License status, recorded so it travels
 * with the code: the repo carries NO license (its README, section
 * "License": "None yet. The original Swarm site is published without a
 * license and this project adapts parts of it, so please don't reuse
 * this code without checking with Joel Califa as well."). No cursor
 * graphics are drawn anywhere in this port.
 *
 * What the repo's engine is: a crew of agents with per-agent speed /
 * force / spin / curl / orbit parameters flies a "boids-ish orbit"
 * (the repo's own description) around a target — neighbor alignment
 * within 90px blended 0.3 into a tangential + radial orbit velocity,
 * steering clamped by each agent's force, the orbit direction slowly
 * reversing via a tanh swirl. In the repo this flock is the end state
 * after the agents rebuild a blanked page; the rebuild itself (page
 * capture, task system, cursor sprites with name tags, rulers, sound)
 * is not ported.
 *
 * Adaptations for this page (each also listed in the v5 report):
 *  1. The engine starts in flocking mode — the repo enters it only
 *     when its rebuild completes; there is no rebuild here.
 *  2. No cursor sprites, name tags, or shapes: each agent renders as a
 *     2px dot in its repo COLOR on the page's canvas. The agents'
 *     angle/press state (sprite orientation) is still simulated by
 *     follow() exactly as written; it simply has no sprite to rotate.
 *  3. The driver is SCROLL, not the pointer and not a clock. The repo
 *     feeds follow() a target + scale on its intro path; here those
 *     two inputs are a pure function of scroll position (see the
 *     scroll driver below): the flock converges on whichever section
 *     is currently building, tightening as that section's build
 *     completes. The repo's pointer paths (flockTarget's mouse branch,
 *     follow()'s mouse repulsion) are transcribed but never fed —
 *     engine.mouse stays null, the repo's own pointer-absent state.
 *  4. The build itself is scroll-scrubbed, Apple-product-page style:
 *     every managed element's assembly progress p is a deterministic
 *     function of scrollY — scrolling down builds, scrolling back up
 *     un-builds along the same mapping, and the state at any scroll
 *     offset is reproducible. No timers, no one-shot triggers.
 *  5. Coordinates: the engine works in the repo's world (document)
 *     space and renders through scr() with the live scroll offsets,
 *     exactly as the repo's view does.
 *
 * Standing rails: canvas is pointer-events:none and behind the
 * content; the loop pauses when the tab is hidden; DPR is capped at
 * 1.5; with JS off nothing here runs and the page is simply present;
 * prefers-reduced-motion or a coarse/touch pointer disables the whole
 * effect (no pin, no scrub, no swarm) via the gate below. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (reduceMotion.matches || !finePointer.matches) return;

  /* ================= constants (repo, swarm.js lines 25-41) ======== */

  var NAMES = [
    "Ada", "Linus", "Grace", "Alan", "Margaret", "Ken", "Barbara", "Dennis",
    "Radia", "Guido", "Frances", "Bjarne", "Hedy", "Tim", "Katherine", "Edsger",
    "Joan", "Donald", "Sophie", "Niklaus", "Anita", "Brian", "Mary", "Rob",
    "Ida", "Yukihiro", "Shafi", "Leslie", "Jean", "Vint", "Lynn", "Bram",
  ];
  var COLORS = [
    "#F24E1E", "#A259FF", "#1ABCFE", "#0ACF83", "#FF7262", "#FFC700",
    "#9747FF", "#E8467C", "#14AE5C", "#0D99FF", "#FF8A00", "#00B5CE",
  ];
  var MIN_AGENTS = 8;
  var FLOCK_AGENTS = 36;
  var INTRO_AGENTS = 18;

  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ================= view ===========================================
   * The repo's View owns vp = {ox, oy, sx, sy, vw, vh}: the host's
   * on-screen origin (0,0 for a root page) and the live scroll offsets.
   * The driver refreshes sx/sy/vw/vh every frame. */

  var view = {
    vp: {
      ox: 0, oy: 0, sx: 0, sy: 0,
      vw: window.innerWidth || 0, vh: window.innerHeight || 0,
    },
  };

  function refreshVp() {
    view.vp.sx = window.scrollX || 0;
    view.vp.sy = window.scrollY || 0;
    view.vp.vw = window.innerWidth || view.vp.vw;
    view.vp.vh = window.innerHeight || view.vp.vh;
  }

  /* ================= engine (repo, transcribed) =====================
   * Only the flock end-state is ported: the constructor's intro crew,
   * makeCursor, flockTarget, flock, follow, scr. The repo's work phase
   * (tasks, generators, guides, rulers, sfx) is omitted — see header.
   * `flocking` starts true (adaptation 1) and `mouse` is never set
   * (adaptation 3). `scrollTarget` / `scrollScale` are the scroll
   * driver's inputs to flock(). */

  function Engine(view) {
    this.view = view;
    this.vp = view.vp;
    this.cursors = [];
    this.time = 0;
    this.nextId = 0;
    this.spawnCooldown = 0;
    this.flocking = true;
    this.releasing = false;
    this.lastT = null;
    this.tv = { x: 0, y: 0 };
    this.mouse = null;
    this.scrollTarget = null;
    this.scrollScale = null;
    var vp = this.vp;
    for (var n = 0; n < INTRO_AGENTS; n++) {
      var side = n % 2 === 0;
      var p = this.fromViewport(
        side ? vp.ox - 40 - rand(0, 200) : vp.ox + vp.vw + 40 + rand(0, 200),
        vp.oy + rand(0.05, 0.95) * vp.vh
      );
      var c = this.makeCursor(p.x, p.y, n < MIN_AGENTS);
      c.follow = true;
      this.cursors.push(c);
    }
  }

  Engine.prototype.makeCursor = function (x, y, home) {
    if (home === undefined) home = false;
    var id = this.nextId++;
    var fast = Math.random() < 0.25;
    return {
      id: id, x: x, y: y, home: home,
      name: NAMES[id % NAMES.length],
      color: COLORS[id % COLORS.length],
      shape: "arrow", press: 0, task: null, gen: null, ov: null,
      idleFor: 0, leaving: false, worked: false, sticky: false,
      vx: 0, vy: 0, angle: 0,
      speed: fast ? rand(1000, 1500) : rand(300, 750),
      force: fast ? rand(3500, 6000) : rand(700, 1800),
      spin: fast ? rand(2.2, 3.4) : rand(0.8, 1.8),
      curl: rand(-1, 1), orbit: rand(70, 170), follow: false,
    };
  };

  Engine.prototype.fromViewport = function (x, y) {
    var vp = this.vp;
    return { x: x - vp.ox + vp.sx, y: y - vp.oy + vp.sy };
  };

  // screen position of a cursor (repo: for panning and loudness)
  Engine.prototype.scr = function (c) {
    var vp = this.vp;
    return c.sticky
      ? { x: c.x, y: c.y }
      : { x: c.x - vp.sx + vp.ox, y: c.y - vp.sy + vp.oy };
  };

  Engine.prototype.step = function (dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.vp = this.view.vp;
    if (this.flocking) {
      this.flock(dt);
      return;
    }
  };

  Engine.prototype.flockTarget = function () {
    if (this.mouse) return this.fromViewport(this.mouse.x, this.mouse.y);
    var t = this.time;
    var vp = this.vp;
    return this.fromViewport(
      vp.ox + vp.vw * (0.5 + 0.28 * Math.sin(t * 0.37)),
      vp.oy + vp.vh * (0.5 + 0.25 * Math.sin(t * 0.53 + 1))
    );
  };

  Engine.prototype.flock = function (dt) {
    this.spawnCooldown -= dt;
    if (this.cursors.length < FLOCK_AGENTS && this.spawnCooldown <= 0 && !this.releasing) {
      var vp = this.vp;
      var left = Math.random() < 0.5;
      var p = this.fromViewport(
        left ? vp.ox - 30 : vp.ox + vp.vw + 30,
        vp.oy + rand(0.1, 0.9) * vp.vh
      );
      var c = this.makeCursor(p.x, p.y);
      c.follow = true;
      this.cursors.push(c);
      this.spawnCooldown = 0.04;
    }
    // Repo: `this.follow(dt, this.cursors)` — the end-state call, which
    // orbits flockTarget(). The port passes the scroll driver's target
    // and scale instead (follow's own intro-path parameters); a null
    // target falls back to flockTarget() inside follow(), unchanged.
    this.follow(dt, this.cursors, this.scrollTarget,
      this.scrollScale == null ? undefined : this.scrollScale);
  };

  // Boids-ish orbit around a target, ported from the original.
  Engine.prototype.follow = function (dt, list, target, scale) {
    if (scale === undefined) scale = 1;
    var m = this.mouse ? this.fromViewport(this.mouse.x, this.mouse.y) : null;
    var o = target || this.flockTarget();
    var time = this.time;
    if (m && this.lastT && dt > 0) {
      var k = Math.min(1, dt * 18);
      this.tv.x += ((m.x - this.lastT.x) / dt - this.tv.x) * k;
      this.tv.y += ((m.y - this.lastT.y) / dt - this.tv.y) * k;
    }
    this.lastT = m;
    var R = 135 * scale * (1 + 0.18 * Math.sin(time * 0.55));
    var swirl = Math.tanh(Math.cos(time * 0.11) * 3);
    var want = [];
    var i, j, c, q;
    for (i = 0; i < list.length; i++) {
      c = list[i];
      var vx = c.x - o.x;
      var vy = c.y - o.y;
      var d = Math.hypot(vx, vy) || 0.01;
      var nx = vx / d;
      var ny = vy / d;
      var ang = Math.atan2(vy, vx);
      var off = (c.orbit - 120) * 0.55 * scale;
      var rr = R * (1 + 0.3 * Math.sin(3 * ang + time * 0.7)) + off;
      var tang = 300 * (0.7 + c.spin * 0.2) * swirl;
      var rad = clamp((rr - d) * 4, -2600, 1400);
      var far = Math.min(1, Math.max(0, (d - rr) / 600));
      want.push([-ny * tang + nx * rad - ny * c.curl * 400 * far,
                 nx * tang + ny * rad + nx * c.curl * 400 * far]);
    }
    for (i = 0; i < list.length; i++) {
      c = list[i];
      var ax = 0, ay = 0, wsum = 0;
      for (j = 0; j < list.length; j++) {
        if (j === i) continue;
        q = list[j];
        var dd = Math.hypot(q.x - c.x, q.y - c.y);
        if (dd > 90) continue;
        var w = 1 - dd / 90;
        ax += q.vx * w;
        ay += q.vy * w;
        wsum += w;
      }
      var fx = want[i][0], fy = want[i][1];
      if (wsum > 0) {
        fx = fx * 0.7 + (ax / wsum) * 0.3;
        fy = fy * 0.7 + (ay / wsum) * 0.3;
      }
      var dist = Math.max(0, Math.hypot(c.x - o.x, c.y - o.y) - 180 * scale);
      var maxV = c.speed * (1.3 + Math.min(3.2, dist / 90));
      var L = Math.hypot(fx, fy);
      if (L > maxV) { fx *= maxV / L; fy *= maxV / L; }
      var gx = (fx - c.vx) * 6;
      var gy = (fy - c.vy) * 6;
      var maxF = c.force * (1.4 + Math.min(5, dist / 50));
      var G = Math.hypot(gx, gy);
      if (G > maxF) { gx *= maxF / G; gy *= maxF / G; }
      c.vx += gx * dt;
      c.vy += gy * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    }
    var R0 = 48;
    var touched = false;
    if (m) {
      for (i = 0; i < list.length; i++) {
        c = list[i];
        var mvx = c.x - m.x;
        var mvy = c.y - m.y;
        var md = Math.hypot(mvx, mvy) || 0.01;
        if (md >= R0) continue;
        touched = true;
        var mnx = mvx / md;
        var mny = mvy / md;
        c.x = m.x + mnx * R0;
        c.y = m.y + mny * R0;
        var rel = (c.vx - this.tv.x) * mnx + (c.vy - this.tv.y) * mny;
        if (rel < 0) {
          c.vx -= mnx * rel * 1.6;
          c.vy -= mny * rel * 1.6;
        }
        c.vx += mnx * 260;
        c.vy += mny * 260;
      }
    }
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (Math.hypot(c.vx, c.vy) < 30) continue;
      var da = ((((Math.atan2(c.vy, c.vx) * 180) / Math.PI + 128 - c.angle + 540) % 360) + 360) % 360 - 180;
      c.angle += da * Math.min(1, dt * 8);
      c.press = Math.max(0, c.press - dt * 6);
    }
    return touched;
  };

  /* ================= scroll driver (the port's driver) ==============
   * Every managed element's assembly progress p is a pure function of
   * scrollY — recomputed from scratch each frame, never integrated,
   * never latched — so the page's build state at any scroll offset is
   * fixed and reversible.
   *
   * Hero (index only): the hero is pinned for PIN_VH of scroll (the
   * .hero-pin wrapper + sticky CSS + a JS-set wrapper height). Its
   * timeline is pre-rolled: at scroll 0 the timeline reads 0.45, so a
   * visitor who never scrolls sees the hero mid-build — headline
   * largely present, the rest ghosted and offset — and the first
   * 0.6 viewport-heights of scrolling complete it. Each hero child
   * builds inside its own window of that timeline.
   *
   * Everything else: p = clamp((scrollY + vh - top) / (0.7 * vh))
   * over the element's document top — an element starts building as
   * its top enters the viewport's bottom edge and is built after
   * travelling 70% of the viewport height. Cards add a small
   * per-column stagger to their effective top.
   *
   * Visual state at progress p: opacity 0.3 + 0.7p, displaced by
   * (1 - p) of the element's (dx, dy) scatter offset, scaled by
   * 1 - 0.05(1 - p). The hero rule draws by scaleX(p). At p = 1 the
   * inline styles are removed entirely — the finished page is the
   * plain page.
   *
   * The flock's inputs come from the same mapping: the frontier is
   * the in-view element with the lowest p in (0.02, 0.98); the engine
   * orbits that element's document-space centre with scale
   * 1.3 - 0.6p (loose as a build starts, tight — the repo's own intro
   * scale is 0.7 — as it completes). When nothing is building, the
   * target is null and the repo's autonomous flockTarget() runs. */

  var PIN_VH = 0.6;
  var OPACITY_FLOOR = 0.3;

  var canvas = document.getElementById("swarm");
  var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;

  var header = document.querySelector(".site-header");
  var pinWrap = document.getElementById("hero-pin");
  var heroEl = pinWrap ? pinWrap.querySelector(".hero") : null;

  var managed = [];
  var pinDist = 0;

  function addManaged(el, kind, opts) {
    if (!el) return null;
    var m = {
      el: el, kind: kind, p: -1,
      win: opts.win || null,
      dx: opts.dx || 0, dy: opts.dy || 0,
      stagger: opts.stagger || 0,
      docTop: 0, docLeft: 0, w: 0, h: 0,
    };
    managed.push(m);
    return m;
  }

  var heroSet = [];
  if (heroEl) {
    heroSet.push(addManaged(heroEl.querySelector("h1"), "hero", { win: [0.30, 0.68], dy: 30 }));
    heroSet.push(addManaged(heroEl.querySelector(".hero-rule"), "rule", { win: [0.48, 0.80] }));
    heroSet.push(addManaged(heroEl.querySelector(".tagline"), "hero", { win: [0.58, 0.90], dy: 22 }));
    heroSet.push(addManaged(heroEl.querySelector(".hero-sub"), "hero", { win: [0.70, 1.00], dy: 22 }));
    heroSet = heroSet.filter(Boolean);
    var ruleEl = heroEl.querySelector(".hero-rule");
    if (ruleEl) ruleEl.style.transformOrigin = "left center";
  }

  var cardCount = 0;
  var generic = document.querySelectorAll("main h2, main .card, main p, main li, main .hero-rule, .site-footer");
  for (var gi = 0; gi < generic.length; gi++) {
    var gel = generic[gi];
    if (heroSet.some(function (m) { return m.el === gel; })) continue;
    if (gel.classList && gel.classList.contains("card")) {
      var col = cardCount % 3;
      addManaged(gel, "card", {
        dx: col === 0 ? -52 : col === 2 ? 52 : 0,
        dy: 42,
        stagger: col * 26,
      });
      cardCount++;
    } else if (gel.classList && gel.classList.contains("hero-rule")) {
      gel.style.transformOrigin = "left center";
      addManaged(gel, "rule-generic", {});
    } else {
      addManaged(gel, "block", { dy: 16 });
    }
  }

  function measure() {
    refreshVp();
    var sy = view.vp.sy;
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      var r = m.el.getBoundingClientRect();
      m.docTop = r.top + sy;
      m.docLeft = r.left + (window.scrollX || 0);
      m.w = r.width;
      m.h = r.height;
    }
    if (pinWrap && heroEl) {
      pinDist = Math.round(PIN_VH * view.vp.vh);
      heroEl.style.top = (header ? header.offsetHeight || 0 : 0) + "px";
      pinWrap.style.height = (heroEl.offsetHeight + pinDist) + "px";
    }
  }

  function progressOf(m, sy, vh) {
    if (m.win) {
      var s = pinDist > 0 ? clamp(sy / pinDist, 0, 1) : 1;
      var timeline = 0.45 + 0.55 * s;
      return clamp((timeline - m.win[0]) / (m.win[1] - m.win[0]), 0, 1);
    }
    return clamp((sy + vh - (m.docTop + m.stagger)) / (0.7 * vh), 0, 1);
  }

  function applyState(m) {
    var p = m.p;
    if (m.kind === "rule" || m.kind === "rule-generic") {
      m.el.style.transform = p >= 1 ? "" : "scaleX(" + p.toFixed(3) + ")";
      return;
    }
    if (p >= 1) {
      m.el.style.opacity = "";
      m.el.style.transform = "";
      return;
    }
    m.el.style.opacity = (OPACITY_FLOOR + (1 - OPACITY_FLOOR) * p).toFixed(3);
    m.el.style.transform =
      "translate(" + (m.dx * (1 - p)).toFixed(1) + "px," + (m.dy * (1 - p)).toFixed(1) + "px)" +
      " scale(" + (1 - 0.05 * (1 - p)).toFixed(3) + ")";
  }

  var engine = new Engine(view);

  function updateScroll() {
    var sy = view.vp.sy;
    var vh = view.vp.vh;
    var frontier = null;
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      var p = progressOf(m, sy, vh);
      if (Math.abs(p - m.p) > 0.0005) {
        m.p = p;
        applyState(m);
      }
      if (p > 0.02 && p < 0.98) {
        // Fresh rect, not the measured docTop: a sticky element (the
        // pinned hero) moves through world space as it sticks, and the
        // flock must orbit where the element actually is.
        var r = m.el.getBoundingClientRect();
        if (r.top < vh && r.bottom > 0 && (!frontier || p < frontier.p)) {
          frontier = m;
          frontier.cx = r.left + view.vp.sx + r.width / 2;
          frontier.cy = r.top + view.vp.sy + r.height / 2;
        }
      }
    }
    if (frontier) {
      engine.scrollTarget = { x: frontier.cx, y: frontier.cy };
      engine.scrollScale = 1.3 - 0.6 * frontier.p;
    } else {
      engine.scrollTarget = null;
      engine.scrollScale = null;
    }
  }

  /* ================= rendering (dots, not cursors) ================= */

  var DPR_CAP = 1.5;

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    var dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    canvas.width = Math.floor(view.vp.vw * dpr);
    canvas.height = Math.floor(view.vp.vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function render() {
    if (!ctx) return;
    var vp = view.vp;
    ctx.clearRect(0, 0, vp.vw, vp.vh);
    ctx.globalAlpha = 0.85;
    for (var i = 0; i < engine.cursors.length; i++) {
      var c = engine.cursors[i];
      var s = engine.scr(c);
      if (s.x < -8 || s.y < -8 || s.x > vp.vw + 8 || s.y > vp.vh + 8) continue;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ================= frame loop (repo frame() shape) =============== */

  var running = false;
  var rafId = null;
  var last = 0;

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    refreshVp();
    updateScroll();
    engine.step(dt);
    render();
  }

  function start() {
    if (running) return;
    running = true;
    last = (window.performance && performance.now) ? performance.now() : Date.now();
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (ctx) ctx.clearRect(0, 0, view.vp.vw, view.vp.vh);
  }

  function teardown() {
    stop();
    for (var i = 0; i < managed.length; i++) {
      managed[i].el.style.opacity = "";
      managed[i].el.style.transform = "";
      managed[i].p = -1;
    }
    if (pinWrap) pinWrap.style.height = "";
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
    else start();
  });
  window.addEventListener("resize", function () {
    refreshVp();
    resizeCanvas();
    measure();
  });
  window.addEventListener("load", function () { measure(); });
  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener("change", function (e) { if (e.matches) teardown(); });
  }

  refreshVp();
  resizeCanvas();
  measure();
  updateScroll();
  start();

  // Verification handle (used by the stubbed-DOM harness; harmless live).
  window.__swarmPort = {
    engine: engine,
    state: function () {
      return {
        scrollY: view.vp.sy,
        pinDist: pinDist,
        target: engine.scrollTarget,
        scale: engine.scrollScale,
        agents: engine.cursors.length,
        items: managed.map(function (m) {
          return { kind: m.kind, p: m.p, transform: m.el.style.transform || "", opacity: m.el.style.opacity || "" };
        }),
      };
    },
  };
})();
