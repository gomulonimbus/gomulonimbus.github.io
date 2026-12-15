/* Gomulonimbus portfolio — entrance choreography + swarm signature.
 *
 * Two acts, in the spirit of Joel Califa's Swarm (a website that builds
 * itself) as documented by the swarm-cursors tribute: the page ASSEMBLES,
 * then the flock settles into ambience.
 *
 * Act 1 — the page builds itself. The swarm particles scatter in from
 * across the viewport and converge into an orbit over the hero while the
 * DOM constructs itself in sequence: the header drops in, the hero rule
 * draws itself left to right, the headline and copy rise into place, the
 * project cards fly in from offset positions into the grid, and each
 * section below assembles as it first enters the viewport. Total hero
 * choreography ≈ 2.1s; a scroll or click fast-forwards it to finished.
 *
 * Arming (v4 fix): the unbuilt state must exist BEFORE first paint, so it
 * is armed by an inline script in <head> that adds `building` to <html>
 * synchronously during parse — the previous version let this deferred
 * script add the class, which lost the race with the browser's first
 * paint and showed the finished page throughout. This script only runs
 * the choreography when the inline script armed it (`__buildArmed`);
 * the CSS pre-states hang on the real selectors under `html.building`,
 * and this script adds `.in` to trigger each assembly.
 *
 * Act 2 — the swarm. A lightweight boid flock (separation / alignment /
 * cohesion) that swirls around the pointer on a soft orbit ring, with
 * faint neighbour links — atmosphere, never content.
 *
 * Hard constraints, by construction:
 * - With JS off, `building` is never added and the finished page renders
 *   immediately. The inline script also carries a failsafe that removes
 *   the class if this script never takes over.
 * - prefers-reduced-motion, or a touch/coarse pointer: the inline script
 *   never arms the entrance and this script does nothing at all — no
 *   entrance, no swarm, the finished page still.
 * - The canvas is pointer-events:none, aria-hidden, behind the content;
 *   particles are capped, DPR is capped, and the loop pauses when the
 *   tab is hidden. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (reduceMotion.matches || !finePointer.matches) return;

  /* ================= Act 1 — the page builds itself =================
   * Runs only when the inline <head> script armed the entrance
   * (`building` on <html> + `__buildArmed`). The elements are already in
   * their unbuilt states from the first painted frame; this act only
   * adds `.in` (with a per-element `--d` delay) to run each assembly,
   * watches the off-screen remainder, and cleans up. */

  var root = document.documentElement;
  var armed = !!window.__buildArmed && root.classList.contains("building");
  if (armed) window.__buildTaken = true;

  var managed = [];
  var io = null;
  var finished = false;
  var finishing = false;

  function tag(el, delay) {
    if (!el) return null;
    el.style.setProperty("--d", delay + "ms");
    managed.push(el);
    return el;
  }

  function build(el) {
    if (!el || el.classList.contains("in")) return;
    el.classList.add("in");
    if (el.classList.contains("ub")) {
      // Observer-built: shed the entrance classes once its assembly has
      // run, so hover/focus behaviour is the plain finished page.
      window.setTimeout(function () {
        el.classList.remove("ub", "in");
        el.style.removeProperty("--d");
      }, 1100);
    }
  }

  function finishEntrance() {
    // Timed end of the hero choreography: elements not yet built keep
    // their unbuilt state via `.ub` (same pre-state, unscoped) BEFORE
    // `building` is removed — both happen in this one task, so no frame
    // ever paints them finished. Built elements shed `.in`.
    if (finished) return;
    finished = true;
    managed.forEach(function (el) {
      if (!el.classList.contains("in")) el.classList.add("ub");
    });
    root.classList.remove("building");
    managed.forEach(function (el) {
      if (!el.classList.contains("ub")) {
        el.classList.remove("in");
        el.style.removeProperty("--d");
      }
    });
  }

  function fastForward() {
    // Any scroll/click during the entrance finishes it at once.
    if (finished || finishing) return;
    finishing = true;
    root.classList.add("fin");
    managed.forEach(build);
    if (io) io.disconnect();
    window.setTimeout(function () {
      finished = true;
      root.classList.remove("building", "fin");
      managed.forEach(function (el) {
        el.classList.remove("in", "ub");
        el.style.removeProperty("--d");
      });
    }, 220);
  }

  function runEntrance() {
    // Hero sequence — real movement, staggered by position. Delays are
    // from the deferred script's execution, a beat after first paint;
    // the elements sit unbuilt until their delay runs.
    var hero = [];
    hero.push(tag(document.querySelector(".site-header"), 120));
    hero.push(tag(document.querySelector(".hero h1"), 320));
    hero.push(tag(document.querySelector(".hero-rule"), 780));
    hero.push(tag(document.querySelector(".hero .tagline"), 900));
    hero.push(tag(document.querySelector(".hero .hero-sub"), 1080));
    hero.forEach(build);

    var vh = window.innerHeight || 0;
    function inView(el) {
      var r = el.getBoundingClientRect();
      return r.top < vh && r.bottom > 0;
    }

    // Everything else: elements already in view join the timed sequence;
    // the off-screen remainder stays unbuilt until the observer sees it.
    var rest = [];
    document.querySelectorAll(".projects h2, .about h2, .contact h2")
      .forEach(function (el) { rest.push(tag(el, 0)); });
    document.querySelectorAll(".grid .card")
      .forEach(function (el) { rest.push(tag(el, 0)); });
    document.querySelectorAll(".about p, .contact p, .site-footer")
      .forEach(function (el) { rest.push(tag(el, 60)); });

    var cardIdx = 0;
    var observed = [];
    rest.forEach(function (el) {
      if (!el) return;
      if (inView(el)) {
        var d = 1250;
        if (el.classList.contains("card")) d = 1350 + (cardIdx++) * 80;
        el.style.setProperty("--d", d + "ms");
        build(el);
      } else {
        observed.push(el);
      }
    });

    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            build(entry.target);
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1, rootMargin: "0px 0px -5% 0px" });
      observed.forEach(function (el) { io.observe(el); });
    } else {
      observed.forEach(build);
    }

    window.setTimeout(finishEntrance, 2500);

    ["pointerdown", "wheel", "touchstart", "keydown"].forEach(function (ev) {
      window.addEventListener(ev, fastForward, { passive: true });
    });
    window.addEventListener("scroll", fastForward, { passive: true });
  }

  /* ================= Act 2 — the swarm ================= */

  var canvas = document.getElementById("swarm");
  var ctx = canvas ? canvas.getContext("2d") : null;

  var MAX_PARTICLES = 56;
  var DPR_CAP = 1.5;
  var W = 0, H = 0, dpr = 1;

  var mouse = { x: -9999, y: -9999, active: false };
  var particles = [];
  var running = true;
  var rafId = null;

  var INTRO_MS = 1700;
  var introStart = (window.performance && performance.now) ? performance.now() : Date.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawn(n) {
    // Intro formation: particles begin scattered across the whole
    // viewport, already drifting inward — the raw material the page is
    // built from. They converge on the hero, then fan out into ambience.
    particles.length = 0;
    for (var i = 0; i < n; i++) {
      var x = Math.random() * W;
      var y = Math.random() * H;
      var dx = W / 2 - x, dy = H * 0.34 - y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      particles.push({
        x: x, y: y,
        vx: dx / d * 1.4 + (Math.random() - 0.5) * 0.6,
        vy: dy / d * 1.4 + (Math.random() - 0.5) * 0.6
      });
    }
  }

  function step() {
    ctx.clearRect(0, 0, W, H);
    var i, j, p, q;
    var PERCEPTION = 90;

    // Intro weight: 1 at load, easing to 0 over INTRO_MS.
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var t = Math.min((now - introStart) / INTRO_MS, 1);
    var k = 1 - t;
    k = k * k * (3 - 2 * k); // smoothstep on the remaining weight

    var anchorX = W / 2, anchorY = Math.min(H * 0.34, 320);
    var RING_I = 150;

    for (i = 0; i < particles.length; i++) {
      p = particles[i];
      var ax = 0, ay = 0;          // alignment
      var cx = 0, cy = 0;          // cohesion
      var sx = 0, sy = 0;          // separation
      var count = 0;

      for (j = 0; j < particles.length; j++) {
        if (j === i) continue;
        q = particles[j];
        var dx = q.x - p.x;
        var dy = q.y - p.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < PERCEPTION * PERCEPTION) {
          ax += q.vx; ay += q.vy;
          cx += q.x;  cy += q.y;
          if (d2 < 900 && d2 > 0.01) { sx -= dx / d2 * 24; sy -= dy / d2 * 24; }
          count++;
        }
      }

      if (count > 0) {
        p.vx += ((ax / count) - p.vx) * 0.04;
        p.vy += ((ay / count) - p.vy) * 0.04;
        p.vx += ((cx / count) - p.x) * 0.0012;
        p.vy += ((cy / count) - p.y) * 0.0012;
        p.vx += sx * 0.05;
        p.vy += sy * 0.05;
      }

      if (k > 0.001) {
        // Converge: pull toward an orbit ring over the hero and swirl —
        // the flock forms up before it settles.
        var idx = anchorX - p.x;
        var idy = anchorY - p.y;
        var id = Math.sqrt(idx * idx + idy * idy) || 1;
        var iux = idx / id, iuy = idy / id;
        var iradial = (id - RING_I) * 0.004 * k;
        p.vx += iux * iradial + (-iuy) * 0.085 * k;
        p.vy += iuy * iradial + ( iux) * 0.085 * k;
      }

      if (mouse.active) {
        // Orbit the cursor: tangential swirl + gentle pull toward a ring,
        // plus soft repulsion when too close — flocking around the pointer
        // rather than collapsing onto it. Muted during the intro.
        var mScale = 1 - k * 0.8;
        var mdx = mouse.x - p.x;
        var mdy = mouse.y - p.y;
        var md = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
        var ux = mdx / md, uy = mdy / md;
        var RING = 90;
        var radial = (md - RING) * 0.0016 * mScale;
        p.vx += ux * radial + (-uy) * 0.055 * mScale;
        p.vy += uy * radial + ( ux) * 0.055 * mScale;
        if (md < 34) { p.vx -= ux * 0.35 * mScale; p.vy -= uy * 0.35 * mScale; }
      } else if (k <= 0.001) {
        // Idle drift: keep the flock loosely around the viewport centre.
        p.vx += (W / 2 - p.x) * 0.0004;
        p.vy += (H / 2 - p.y) * 0.0004;
      }

      // Speed clamp: fast while forming, calm once ambient.
      var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      var MAXV = 2.4 + 2.8 * k, MINV = 0.7;
      if (sp > MAXV) { p.vx = p.vx / sp * MAXV; p.vy = p.vy / sp * MAXV; }
      else if (sp < MINV && sp > 0.001) { p.vx = p.vx / sp * MINV; p.vy = p.vy / sp * MINV; }

      p.x += p.vx;
      p.y += p.vy;

      // Soft wrap at the edges.
      if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;

      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(108, 182, 255, 0.55)";
      ctx.fill();
    }

    // Faint links between near neighbours — the "swarm" read.
    ctx.lineWidth = 1;
    for (i = 0; i < particles.length; i++) {
      for (j = i + 1; j < particles.length; j++) {
        var a = particles[i], b = particles[j];
        var lx = a.x - b.x, ly = a.y - b.y;
        var ld2 = lx * lx + ly * ly;
        if (ld2 < 3600) {
          ctx.strokeStyle = "rgba(108, 182, 255," + (0.13 * (1 - ld2 / 3600)).toFixed(3) + ")";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    if (running) rafId = requestAnimationFrame(step);
  }

  function start() {
    if (!running) { running = true; rafId = requestAnimationFrame(step); }
  }
  function stop() {
    running = false;
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (ctx) ctx.clearRect(0, 0, W, H);
  }

  if (armed) runEntrance();

  if (!canvas || !ctx) return;

  window.addEventListener("pointermove", function (e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  }, { passive: true });
  document.addEventListener("pointerleave", function () { mouse.active = false; });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop(); else start();
  });
  window.addEventListener("resize", function () { resize(); });
  reduceMotion.addEventListener("change", function (e) { if (e.matches) stop(); });

  resize();
  spawn(MAX_PARTICLES);
  rafId = requestAnimationFrame(step);
})();
