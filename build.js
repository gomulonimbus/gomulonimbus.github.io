/* Gomulonimbus portfolio — viewport-triggered bounding-box build.
 *
 * License / provenance (carried forward from the v5 port, recorded so
 * it travels with the code): the choreography below is re-derived
 * from swarm-rebuild/swarm.js in github.com/DhvanilPatel/swarm-cursors
 * — itself a tribute to Joel Califa's "Swarm" site (califa.github.io)
 * — at the site owner's direction. The repo carries NO license (its
 * README, section "License": "None yet. The original Swarm site is
 * published without a license and this project adapts parts of it, so
 * please don't reuse this code without checking with Joel Califa as
 * well.").
 *
 * What the original does (its Engine#drawBox, repo lines 2688-2731):
 * for each page element, in document order, a selection box spawns at
 * the element's top-left corner at zero size — placeholder fill
 * (#3B3D42 on dark pages, repo line 1687), 1px #0D99FF outline, 7x7
 * white corner handles, and a "W x H" badge (Engine#selection, repo
 * line 2253; View#renderOverlay, repo lines 1999-2024). The box's
 * bottom-right corner is then dragged diagonally into the element's
 * true bottom-right corner — position and size interpolating together
 * under moveTo's drag easing, easeInOut (repo lines 2568-2598). After
 * a short hold the element's real content fades in over the
 * placeholder (the repo's .22s/.35s "styled" transitions) while the
 * selection stays up; then the selection is removed and the element
 * is plain.
 *
 * This file reproduces that geometry and timing character with NO
 * swarm: no agents, no flock, no cursor graphics, no dots. The only
 * moving things are the boxes and the content they build.
 *
 * V11 changes (the site owner's direction, 2026-12-16): THE TRIGGER
 * IS THE VIEWPORT, NOT THE SCROLLBAR. Through v10 each element's
 * build progress was a deterministic function of scrollY — scrolling
 * down built the page, scrolling back up un-built it through the
 * same states, and an element froze mid-build wherever the scroll
 * stopped. The owner replaced that model: "the animation time was
 * set but fires when elements load into the screen." So now:
 *
 * 1. FIXED DURATION, VIEWPORT TRIGGER. Every managed element has one
 *    fixed build duration (DURATION_MS, the same for all elements).
 *    An IntersectionObserver watches every managed element; the
 *    moment an element enters the viewport its build clock starts
 *    and the full drag / hold / materialize / fade sequence runs to
 *    completion over that fixed duration, eased exactly as before.
 *    Scroll position no longer maps to progress: stopping mid-scroll
 *    does not freeze a build, and fast scrolling does not compress
 *    one — a build that has fired runs its full time and finishes.
 * 2. ONCE ONLY. A fired element is unobserved and never builds
 *    again. Scrolling back up does not un-build anything; scrolling
 *    down again does not replay anything. When a build completes,
 *    the element's inline styles are removed and its box chrome is
 *    display:none — the built page is the plain page, permanently.
 * 3. PRE-ANIMATION STATE BELOW THE FOLD. An element that has not yet
 *    entered the viewport sits at opacity 0 with no box — its
 *    pre-animation state — however far down the page it is. Elements
 *    already on screen when the page loads are seen by the observer
 *    immediately and build on load. (This supersedes the v7 rule
 *    that above-fold content renders finished from the first frame:
 *    under the owner's v11 direction, on-screen-at-load elements
 *    animate on load like any other element entering the screen.)
 * 4. ENTRY DIRECTIONS still vary per element (the v7 correction):
 *    each element's spawn corner is picked by a seeded PRNG keyed on
 *    the element's index — one of the four diagonal variants; the
 *    box spawns 0x0 at that corner and the far corner drags
 *    diagonally to the opposite corner. Cards in a row keep a small
 *    fixed stagger (0 / 90 / 180 ms by column) so a row builds as a
 *    quick cascade rather than in lockstep; the stagger is a start
 *    delay only — every build still runs the same fixed duration.
 *
 * The trigger is plain intersection (threshold 0, no margin): the
 * build fires the moment any part of the element enters the
 * viewport — an element whose top sits in the viewport's bottom
 * sliver at load still counts as on screen and builds on load. One
 * safeguard rides on top (the v11 form of the v8 guarantee):
 * whenever the scroll reaches the bottom of the document's range,
 * every not-yet-fired element inside the viewport fires, so no
 * rounding or sub-pixel case can strand the last element unbuilt.
 * At max scroll, everything on screen has fired.
 *
 * First frame: an inline script in each page's <head> adds the "bx"
 * class to <html> before first paint (only when this effect will
 * run); style.css hides the managed elements under that class, and
 * this script removes the class in the same synchronous block that
 * sets the initial (pre-animation) inline state — so no frame ever
 * shows an element before its build state. If this script fails to
 * load, the head script's fallback timer removes the class and the
 * plain page shows. If IntersectionObserver is unavailable, every
 * element is simply marked built and the plain page shows.
 *
 * Standing rails: the box layer is pointer-events:none and
 * aria-hidden; with JS off nothing here runs and the page is simply
 * present; prefers-reduced-motion or a coarse/touch pointer disables
 * the whole effect (no boxes) via the gate below, and a mid-session
 * switch to reduced motion tears everything down (every element is
 * left in its plain, built state). */
(function () {
  "use strict";

  // Disarm the head script's fallback timer: this script is alive.
  window.__bxLive = true;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (reduceMotion.matches || !finePointer.matches) {
    document.documentElement.classList.remove("bx");
    return;
  }

  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  // The original's easings (repo lines 50-51), verbatim formulas.
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  // Phase boundaries inside one element's build, from the original's
  // clock (see header). These now split the fixed DURATION_MS clock
  // instead of a scroll window; the proportions are unchanged.
  var DRAG_END = 0.50;
  var HOLD_END = 0.68;
  var MAT_END = 0.88;
  var FADE_START = 0.85;

  // The fixed build duration: every element's animation, from the
  // moment it fires, runs exactly this long (plus its start stagger,
  // for cards). Set once, here — the animation time is a property of
  // the element, never of the scroll position.
  var DURATION_MS = 1200;

  var BLUE = "13,153,255"; // #0D99FF, the original's selection color

  /* Entry direction, seeded per element index: a Knuth multiplicative
   * hash of (index + 1), xorshifted, taken mod 4. Deterministic —
   * the same index always draws the same corner, in any run.
   * Corners: 0 = top-left, 1 = top-right, 2 = bottom-right,
   * 3 = bottom-left. (sx, sy) is the spawn corner as fractions of
   * the element rect; the far corner drags to (1 - sx, 1 - sy). */
  function dirFor(index) {
    var h = Math.imul(index + 1, 2654435761);
    h ^= h >>> 13;
    h = Math.imul(h, 2246822519);
    h ^= h >>> 15;
    var d = (h >>> 0) % 4;
    return {
      dir: d,
      sx: (d === 1 || d === 2) ? 1 : 0,
      sy: d >= 2 ? 1 : 0,
    };
  }

  // The v5 flock's canvas element, if a stale page still carries one:
  // this effect draws DOM boxes, not canvas. Remove it and move on.
  var legacy = document.getElementById("swarm");
  if (legacy && legacy.remove) legacy.remove();

  /* ================= managed elements ==============================
   * Every element the generic selector finds, minus any element
   * nested inside another managed element (a card's paragraphs, a
   * card's tag list) — the block builds as one box, as a component
   * does in the original's blueprint groups. */

  var managed = [];

  function addManaged(el, kind, opts) {
    if (!el) return null;
    var d = dirFor(managed.length);
    var m = {
      el: el, kind: kind, p: 0,
      delay: opts.delay || 0,
      dir: d.dir, sx: d.sx, sy: d.sy,
      docTop: 0, w: 0, h: 0,
      started: false, done: false, t0: 0,
      box: null, fill: null, handles: null, badge: null, badgeText: "",
    };
    managed.push(m);
    return m;
  }

  var generic = document.querySelectorAll("main h2, main .card, main p, main li, main .hero-rule, .site-footer");
  var cardCount = 0;
  for (var gi = 0; gi < generic.length; gi++) {
    var gel = generic[gi];
    var nested = managed.some(function (m) { return m.el.contains && m.el.contains(gel); });
    if (nested) continue;
    if (gel.classList && gel.classList.contains("card")) {
      var col = cardCount % 3;
      addManaged(gel, "card", { delay: col * 90 });
      cardCount++;
    } else if (gel.classList && gel.classList.contains("hero-rule")) {
      addManaged(gel, "rule", {});
    } else {
      addManaged(gel, "block", {});
    }
  }

  // Geometry snapshot for the verification handle only. The trigger
  // is the observer, which reads live geometry itself — nothing in
  // the build path depends on these numbers, so a late layout shift
  // can never mis-anchor a build the way it could a scroll window.
  function measure() {
    var sy = window.scrollY || 0;
    for (var i = 0; i < managed.length; i++) {
      var r = managed[i].el.getBoundingClientRect();
      managed[i].docTop = r.top + sy;
      managed[i].w = r.width;
      managed[i].h = r.height;
    }
  }

  /* ================= the box layer =================================
   * One fixed, pointer-events:none layer above the content (below
   * the sticky header). Each building element gets one box: a fill
   * (the original's dark-page placeholder #3B3D42), a 1px blue
   * outline, four 7x7 white corner handles, and the "W x H" badge
   * under the box's bottom edge — the original's selection chrome. */

  var layer = document.createElement("div");
  layer.id = "bx-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);

  function ensureBox(m) {
    if (m.box) return m.box;
    var box = document.createElement("div");
    box.className = "bx-box";
    var fill = document.createElement("i");
    fill.className = "bx-fill";
    box.appendChild(fill);
    var handles = [];
    var positions = ["tl", "tr", "bl", "br"];
    for (var i = 0; i < positions.length; i++) {
      var h = document.createElement("i");
      h.className = "bx-h " + positions[i];
      box.appendChild(h);
      handles.push(h);
    }
    var badge = document.createElement("span");
    badge.className = "bx-badge";
    box.appendChild(badge);
    layer.appendChild(box);
    m.box = box;
    m.fill = fill;
    m.handles = handles;
    m.badge = badge;
    return box;
  }

  // A finished (or not-yet-started) element's chrome is ABSENT — the
  // box, every corner handle, and the badge are each display:none,
  // not opacity 0, so nothing of the overlay remains painted at any
  // zoom (the v9 rule, carried forward).
  function hideChrome(m) {
    if (!m.box) return;
    m.box.style.display = "none";
    m.badge.style.display = "none";
    for (var i = 0; i < m.handles.length; i++) m.handles[i].style.display = "none";
  }

  function applyState(m) {
    var p = m.p;
    if (p >= 1) {
      if (m.el.style.opacity) m.el.style.opacity = "";
      hideChrome(m);
      return;
    }
    if (p <= 0) {
      m.el.style.opacity = "0";
      hideChrome(m);
      return;
    }
    // Fresh rect, not a measured one: the box must sit where the
    // element visibly is on screen right now, every frame of the
    // build (the element may still be moving with the scroll while
    // its clock runs — the box tracks it, the progress does not).
    var r = m.el.getBoundingClientRect();
    var box = ensureBox(m);
    box.style.display = "block";

    // Drag: the box spawns 0x0 at the element's seeded corner and its
    // far corner travels the diagonal to the opposite corner under
    // easeInOut; width and height grow together from the spawn
    // corner, so the box's on-screen origin depends on the corner:
    // anchored at left/top for a left/top spawn, pulled back from
    // the element's right/bottom edge for a right/bottom spawn.
    var e = easeInOut(clamp(p / DRAG_END, 0, 1));
    var bw = r.width * e;
    var bh = r.height * e;
    var bx = m.sx === 0 ? r.left : r.left + r.width - bw;
    var by = m.sy === 0 ? r.top : r.top + r.height - bh;
    box.style.transform = "translate(" + bx.toFixed(1) + "px," + by.toFixed(1) + "px)";
    box.style.width = bw.toFixed(1) + "px";
    box.style.height = bh.toFixed(1) + "px";

    // Materialize: content fades in over the placeholder (the
    // original's "styled" transition), placeholder fades out.
    var cr = easeOut(clamp((p - HOLD_END) / (MAT_END - HOLD_END), 0, 1));
    m.el.style.opacity = cr.toFixed(3);
    m.fill.style.opacity = (1 - cr).toFixed(3);

    // Chrome (outline, handles, badge) holds through the build, then
    // fades over the last stretch.
    var ca = 1 - clamp((p - FADE_START) / (1 - FADE_START), 0, 1);
    box.style.borderColor = "rgba(" + BLUE + "," + ca.toFixed(3) + ")";
    for (var i = 0; i < m.handles.length; i++) {
      m.handles[i].style.display = "";
      m.handles[i].style.opacity = ca.toFixed(3);
    }
    m.badge.style.opacity = ca.toFixed(3);
    m.badge.style.display = bw > 0.5 ? "block" : "none";
    var bt = Math.round(bw) + " × " + Math.round(bh);
    if (bt !== m.badgeText) {
      m.badgeText = bt;
      m.badge.textContent = bt;
    }
  }

  /* ================= driver =======================================
   * One shared rAF loop advances every in-flight build by wall
   * clock; the loop sleeps whenever nothing is building. Progress is
   * a function of (now - the element's fire time) only. */

  var active = [];
  var loopRunning = false;

  function tick(now) {
    var still = [];
    for (var i = 0; i < active.length; i++) {
      var m = active[i];
      m.p = clamp((now - m.t0) / DURATION_MS, 0, 1);
      applyState(m);
      if (m.p >= 1) {
        m.done = true;
      } else {
        still.push(m);
      }
    }
    active = still;
    if (active.length) {
      requestAnimationFrame(tick);
    } else {
      loopRunning = false;
    }
  }

  function startLoop() {
    if (!loopRunning) {
      loopRunning = true;
      requestAnimationFrame(tick);
    }
  }

  // Fire one element's build: exactly once, at viewport entry. The
  // clock starts after the element's start delay (the card-row
  // stagger); until then the element holds its pre-animation state.
  function fire(m) {
    if (m.started || m.done) return;
    m.started = true;
    m.t0 = performance.now() + m.delay;
    active.push(m);
    startLoop();
  }

  function teardown() {
    // Reduced motion switched on mid-session: every element is left
    // in its plain, built state and nothing can fire again.
    if (observer) observer.disconnect();
    active = [];
    for (var i = 0; i < managed.length; i++) {
      managed[i].el.style.opacity = "";
      if (managed[i].box) managed[i].box.style.display = "none";
      managed[i].done = true;
      managed[i].p = 1;
    }
    document.documentElement.classList.remove("bx");
  }

  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener("change", function (ev) { if (ev.matches) teardown(); });
  }

  /* ================= initial state + observer ===================== */

  // Pre-animation state for every managed element, set in the same
  // synchronous block that removes the pre-paint hide — no frame
  // ever shows an element before its build state.
  for (var ii = 0; ii < managed.length; ii++) {
    managed[ii].el.style.opacity = "0";
  }
  measure();
  document.documentElement.classList.remove("bx");

  var observer = null;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        var m = byElement.get(entries[i].target);
        if (m) {
          observer.unobserve(m.el);
          fire(m);
        }
      }
    }, { root: null, rootMargin: "0px", threshold: 0 });
    var byElement = new Map();
    for (var oi = 0; oi < managed.length; oi++) {
      byElement.set(managed[oi].el, managed[oi]);
      observer.observe(managed[oi].el);
    }
  } else {
    // No observer: no effect — the plain page, everything built.
    for (var fi = 0; fi < managed.length; fi++) {
      managed[fi].el.style.opacity = "";
      managed[fi].done = true;
      managed[fi].p = 1;
    }
  }

  // Bottom safeguard (see the header): at the end of the scroll
  // range, fire any not-yet-fired element inside the viewport, so
  // no rounding case can strand the document's last element(s)
  // unbuilt at the bottom of the page.
  function fireVisibleAtBottom() {
    if (!observer) return;
    var sy = window.scrollY || 0;
    var de = document.documentElement, bd = document.body;
    var docH = Math.max(de ? de.scrollHeight || 0 : 0, bd ? bd.scrollHeight || 0 : 0);
    var maxS = Math.max(0, docH - (window.innerHeight || 0));
    if (sy < maxS - 2) return;
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      if (m.started || m.done) continue;
      var r = m.el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) {
        observer.unobserve(m.el);
        fire(m);
      }
    }
  }

  window.addEventListener("load", function () { measure(); fireVisibleAtBottom(); });
  window.addEventListener("resize", function () { measure(); fireVisibleAtBottom(); });
  window.addEventListener("scroll", fireVisibleAtBottom, { passive: true });

  // Verification handle (used by the local screenshot harness;
  // harmless live).
  window.__buildPort = {
    state: function () {
      return {
        scrollY: window.scrollY || 0,
        vh: window.innerHeight || 0,
        durationMs: DURATION_MS,
        boxesInLayer: layer.childNodes ? layer.childNodes.length : layer.children.length,
        // Raw display of each managed element's chrome nodes,
        // parallel to items ("" = stylesheet default; null when no
        // box was ever created). The harness reads this to prove
        // finished chrome is display:none, not merely faded.
        chrome: managed.map(function (m) {
          if (!m.box) return null;
          return {
            box: m.box.style.display || "",
            badge: m.badge.style.display || "",
            handles: m.handles.map(function (h) { return h.style.display || ""; }),
          };
        }),
        items: managed.map(function (m) {
          var t = m.box ? /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(m.box.style.transform || "") : null;
          return {
            kind: m.kind,
            dir: m.dir,
            phase: m.done ? "done" : (m.started ? "building" : "idle"),
            docTop: Math.round(m.docTop),
            p: m.p,
            opacity: m.el.style.opacity || "",
            box: m.box && m.box.style.display !== "none" ? {
              x: t ? parseFloat(t[1]) : 0,
              y: t ? parseFloat(t[2]) : 0,
              w: parseFloat(m.box.style.width) || 0,
              h: parseFloat(m.box.style.height) || 0,
              badge: m.badgeText,
              fillOpacity: m.fill.style.opacity || "",
              borderColor: m.box.style.borderColor || "",
            } : null,
          };
        }),
      };
    },
  };
})();
