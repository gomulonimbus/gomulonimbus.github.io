/* Swarm cursor flair — lightweight boid flock that swirls around the pointer.
   Inspired by the swarm/flocking motion of califa.github.io/swarm-site and the
   swarm-cursors tribute (orbiting, alignment, mouse-aware flocking).
   Decorative only: the canvas is pointer-events:none and the page is fully
   readable with this script absent. Disabled on touch devices and when the
   user prefers reduced motion. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (reduceMotion.matches || !finePointer.matches) return;

  var canvas = document.getElementById("swarm");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  var MAX_PARTICLES = 56;
  var DPR_CAP = 1.5;
  var W = 0, H = 0, dpr = 1;

  var mouse = { x: -9999, y: -9999, active: false };
  var particles = [];
  var running = true;
  var rafId = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawn(n) {
    particles.length = 0;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var r = 60 + Math.random() * 160;
      particles.push({
        x: W / 2 + Math.cos(a) * r,
        y: H / 2 + Math.sin(a) * r,
        vx: Math.cos(a) * 0.6,
        vy: Math.sin(a) * 0.6
      });
    }
  }

  function step() {
    ctx.clearRect(0, 0, W, H);
    var i, j, p, q;
    var PERCEPTION = 90;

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

      if (mouse.active) {
        // Orbit the cursor: tangential swirl + gentle pull toward a ring,
        // plus soft repulsion when too close — flocking around the pointer
        // rather than collapsing onto it.
        var mdx = mouse.x - p.x;
        var mdy = mouse.y - p.y;
        var md = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
        var ux = mdx / md, uy = mdy / md;
        var RING = 90;
        var radial = (md - RING) * 0.0016;
        p.vx += ux * radial + (-uy) * 0.055;
        p.vy += uy * radial + ( ux) * 0.055;
        if (md < 34) { p.vx -= ux * 0.35; p.vy -= uy * 0.35; }
      } else {
        // Idle drift: keep the flock loosely around the viewport centre.
        p.vx += (W / 2 - p.x) * 0.0004;
        p.vy += (H / 2 - p.y) * 0.0004;
      }

      // Speed clamp keeps motion calm and cheap.
      var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      var MAXV = 2.4, MINV = 0.7;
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
    ctx.clearRect(0, 0, W, H);
  }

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
