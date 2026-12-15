/* Gomulonimbus portfolio — scroll-driven bounding-box build.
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
 * The driver is SCROLL, not the pointer and not a clock (the site
 * owner's standing direction, in the Apple product-page manner): each
 * element's build progress p is a deterministic function of scrollY,
 * recomputed from scratch on every application — identical scroll
 * offset, identical state — so scrolling down builds the page and
 * scrolling back up un-builds it through the same states. The
 * per-element phase split follows the original's clock proportions:
 * drag [0, .50] easeInOut, hold [.50, .68], content materialize
 * [.68, .88] easeOut, outline fade [.85, 1]. At p = 1 the element's
 * inline styles are removed and its box is hidden: the built page is
 * the plain page.
 *
 * First frame: an inline script in each page's <head> adds the "bx"
 * class to <html> before first paint (only when this effect will
 * run); style.css hides the managed elements under that class, and
 * this script removes the class in the same synchronous block that
 * applies the true scroll state — so no frame ever shows the finished
 * page before the build state. If this script fails to load, the head
 * script's fallback timer removes the class and the plain page shows.
 *
 * Standing rails: the box layer is pointer-events:none and
 * aria-hidden; with JS off nothing here runs and the page is simply
 * present; prefers-reduced-motion or a coarse/touch pointer disables
 * the whole effect (no pin, no boxes) via the gate below, and a
 * mid-session switch to reduced motion tears everything down. */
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

  // Phase boundaries inside one element's build window, from the
  // original's clock (see header).
  var DRAG_END = 0.50;
  var HOLD_END = 0.68;
  var MAT_END = 0.88;
  var FADE_START = 0.85;

  var BLUE = "13,153,255"; // #0D99FF, the original's selection color

  var vp = { sx: 0, sy: 0, vw: window.innerWidth || 0, vh: window.innerHeight || 0 };
  function refreshVp() {
    vp.sx = window.scrollX || 0;
    vp.sy = window.scrollY || 0;
    vp.vw = window.innerWidth || vp.vw;
    vp.vh = window.innerHeight || vp.vh;
  }

  // The v5 flock's canvas element, if a stale page still carries one:
  // this effect draws DOM boxes, not canvas. Remove it and move on.
  var legacy = document.getElementById("swarm");
  if (legacy && legacy.remove) legacy.remove();

  var header = document.querySelector(".site-header");
  var pinWrap = document.getElementById("hero-pin");
  var heroEl = pinWrap ? pinWrap.querySelector(".hero") : null;

  /* ================= managed elements ==============================
   * Same selection and scroll windows as the verified v5 mapping.
   * One refinement: an element nested inside another managed element
   * (a card's paragraphs, a card's tag list) is not managed
   * separately — the block builds as one box, as a component does in
   * the original's blueprint groups. */

  var PIN_VH = 0.6;
  var managed = [];
  var pinDist = 0;

  function addManaged(el, kind, opts) {
    if (!el) return null;
    var m = {
      el: el, kind: kind, p: -1,
      win: opts.win || null,
      stagger: opts.stagger || 0,
      docTop: 0, w: 0, h: 0,
      box: null, fill: null, handles: null, badge: null, badgeText: "",
    };
    managed.push(m);
    return m;
  }

  var heroSet = [];
  if (heroEl) {
    heroSet.push(addManaged(heroEl.querySelector("h1"), "hero", { win: [0.30, 0.68] }));
    heroSet.push(addManaged(heroEl.querySelector(".hero-rule"), "rule", { win: [0.48, 0.80] }));
    heroSet.push(addManaged(heroEl.querySelector(".tagline"), "hero", { win: [0.58, 0.90] }));
    heroSet.push(addManaged(heroEl.querySelector(".hero-sub"), "hero", { win: [0.70, 1.00] }));
    heroSet = heroSet.filter(Boolean);
  }

  var generic = document.querySelectorAll("main h2, main .card, main p, main li, main .hero-rule, .site-footer");
  var cardCount = 0;
  for (var gi = 0; gi < generic.length; gi++) {
    var gel = generic[gi];
    if (heroSet.some(function (m) { return m.el === gel; })) continue;
    var nested = managed.some(function (m) { return m.el.contains && m.el.contains(gel); });
    if (nested) continue;
    if (gel.classList && gel.classList.contains("card")) {
      var col = cardCount % 3;
      addManaged(gel, "card", { stagger: col * 26 });
      cardCount++;
    } else if (gel.classList && gel.classList.contains("hero-rule")) {
      addManaged(gel, "rule", {});
    } else {
      addManaged(gel, "block", {});
    }
  }

  function measure() {
    refreshVp();
    var sy = vp.sy;
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      var r = m.el.getBoundingClientRect();
      m.docTop = r.top + sy;
      m.w = r.width;
      m.h = r.height;
    }
    if (pinWrap && heroEl) {
      pinDist = Math.round(PIN_VH * vp.vh);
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

  function applyState(m) {
    var p = m.p;
    if (p >= 1) {
      if (m.el.style.opacity) m.el.style.opacity = "";
      if (m.box) m.box.style.display = "none";
      return;
    }
    if (p <= 0) {
      m.el.style.opacity = "0";
      if (m.box) m.box.style.display = "none";
      return;
    }
    // Fresh rect, not the measured one: the pinned hero is sticky, so
    // its on-screen position moves while it sticks; the box must sit
    // where the element visibly is.
    var r = m.el.getBoundingClientRect();
    var box = ensureBox(m);
    box.style.display = "block";
    box.style.transform = "translate(" + r.left.toFixed(1) + "px," + r.top.toFixed(1) + "px)";

    // Drag: the far corner travels the diagonal under easeInOut;
    // width and height grow together from the top-left anchor.
    var e = easeInOut(clamp(p / DRAG_END, 0, 1));
    var bw = r.width * e;
    var bh = r.height * e;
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
    for (var i = 0; i < m.handles.length; i++) m.handles[i].style.opacity = ca.toFixed(3);
    m.badge.style.opacity = ca.toFixed(3);
    m.badge.style.display = bw > 0.5 ? "block" : "none";
    var bt = Math.round(bw) + " × " + Math.round(bh);
    if (bt !== m.badgeText) {
      m.badgeText = bt;
      m.badge.textContent = bt;
    }
  }

  /* ================= driver ======================================= */

  var ticking = false;
  function applyAll() {
    ticking = false;
    refreshVp();
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      m.p = progressOf(m, vp.sy, vp.vh);
      applyState(m);
    }
  }
  function requestApply() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(applyAll);
    }
  }

  function teardown() {
    for (var i = 0; i < managed.length; i++) {
      managed[i].el.style.opacity = "";
      if (managed[i].box) managed[i].box.style.display = "none";
      managed[i].p = -1;
    }
    if (pinWrap) pinWrap.style.height = "";
    document.documentElement.classList.remove("bx");
  }

  window.addEventListener("scroll", requestApply, { passive: true });
  window.addEventListener("resize", function () {
    refreshVp();
    measure();
    requestApply();
  });
  window.addEventListener("load", function () {
    measure();
    requestApply();
  });
  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener("change", function (ev) { if (ev.matches) teardown(); });
  }

  refreshVp();
  measure();
  applyAll();
  // The true scroll state is now applied inline; the pre-paint hide
  // has done its job. Same synchronous block — no frame intervenes.
  document.documentElement.classList.remove("bx");

  // Verification handle (used by the stubbed-DOM harness; harmless live).
  window.__buildPort = {
    state: function () {
      return {
        scrollY: vp.sy,
        pinDist: pinDist,
        boxesInLayer: layer.childNodes ? layer.childNodes.length : layer.children.length,
        items: managed.map(function (m) {
          return {
            kind: m.kind,
            p: m.p,
            opacity: m.el.style.opacity || "",
            box: m.box && m.box.style.display !== "none" ? {
              w: parseFloat(m.box.style.width) || 0,
              h: parseFloat(m.box.style.height) || 0,
              transform: m.box.style.transform || "",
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
