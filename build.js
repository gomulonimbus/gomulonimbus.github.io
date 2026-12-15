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
 * V7 changes (the site owner's live review of v6, 2026-12-14):
 * 1. The TOP OF THE PAGE IS FINISHED. There is no hero pin and no
 *    pre-rolled timeline: any element whose top sits above the fold
 *    line (one viewport height) at load is never build-managed — it
 *    renders built from the first frame, with no build window, no
 *    box, and no hidden/ghost state. The pre-paint "bx" class in
 *    style.css no longer covers hero content either.
 * 2. BUILDS START LATER, EACH AT ITS OWN PLACE. Every below-fold
 *    element's progress is anchored to its own document position:
 *    p = clamp((scrollY + vh - (docTop + stagger)) / travel) — the
 *    element builds as its top travels up through the viewport, and
 *    an element far down the page has no build state at all until
 *    scrolling reaches it. There is no global page timeline.
 * 3. ENTRY DIRECTIONS VARY. The original never varies direction (its
 *    dragEnd, repo line 2678, only clamps the bottom-right target to
 *    the viewport); per the owner's correction, each element's spawn
 *    corner is picked by a seeded PRNG keyed on the element's index
 *    (hash of the index — stable across runs and element counts), one
 *    of the four diagonal variants: the box spawns 0x0 at that corner
 *    and the far corner drags diagonally to the opposite corner.
 *
 * V8 changes (the director's live scroll verification of v7):
 * 4. BOTTOM ELEMENTS FINISH. V7's window needed a full 0.7 viewport
 *    of scroll travel after an element's start, but the document
 *    runs out of scroll before that for anything within ~0.7
 *    viewport of the bottom — at maximum scroll the Contact heading
 *    and the footer sat stuck mid-build (grey boxes, badges up) and
 *    the page bottom was never pristine. Each window is now clamped
 *    to the scroll range that exists for it: the window's end is
 *    capped at maxScrollY, its travel compressed to what remains,
 *    with a floor of 0.25 viewport heights — when less than the
 *    floor remains (or the natural start sits at/past maxScrollY),
 *    the window is pulled back so the full phase sequence still
 *    runs and completes exactly AT maxScrollY. At maxScrollY every
 *    managed element is p = 1, no exceptions. Mid-page windows are
 *    untouched, and the clamp is a pure function of scrollY +
 *    geometry, so reversibility is exact through the clamped
 *    windows too.
 *
 * V9 changes (the director's live verification of v8 at 2-3x zoom):
 * 5. FINISHED MEANS ABSENT. V8's clamp assumed the browser can
 *    scroll to the computed maxScrollY, but at some zoom levels the
 *    reachable max scrollY sits a pixel or two BELOW it (sub-pixel
 *    document heights, zoom rounding), so a bottom-clamped window
 *    stranded at p ~ 0.998: its chrome had faded to ~1% opacity but
 *    was still painted — very faint badge pills visible at zoom.
 *    Progress now SNAPS to exactly 1 in the last 2px of the scroll
 *    range (or whenever raw progress exceeds 0.995), and at p = 1
 *    the box, its handles, and its badge are display:none — removed
 *    from rendering, not faded to near-zero. The snap zone is the
 *    last ~2px of travel, sub-perceptual at any normal scroll
 *    speed, and the snap is a pure function of scrollY + geometry,
 *    so scrolling back out of the zone restores the pre-snap state
 *    exactly.
 *
 * V10 changes (the site owner's live review of v9 on a detail page,
 * 2026-12-14):
 * 6. BUILDS RUN FASTER — BOTTOM-QUARTER BAND ONLY. At the v7-v9
 *    travel of 0.7 viewport heights, several elements were mid-
 *    build at once and their grey placeholder boxes covered over
 *    half the screen mid-scroll. The travel is now 0.28 viewport
 *    heights: an element completes its whole drag/hold/materialize
 *    sequence within roughly the bottom quarter of the viewport,
 *    so at any scroll position the in-build band is about that
 *    quarter and at most one row of elements is mid-build at once.
 *    The band binds the TRAVEL, not the element height — a block
 *    taller than the band still shows its full-height box while it
 *    builds; it just finishes within the same short scroll run.
 *    The v8 clamp and the v9 snap are unchanged: the 0.25vh floor
 *    still guarantees bottom windows their phase sequence, and at
 *    maxScrollY every element is still p = 1 with chrome absent.
 *
 * The driver is SCROLL, not the pointer and not a clock (the site
 * owner's standing direction, in the Apple product-page manner): each
 * element's build progress p is a deterministic function of scrollY
 * (and its seeded direction), recomputed from scratch on every
 * application — identical scroll offset, identical state — so
 * scrolling down builds the page and scrolling back up un-builds it
 * through the same states. The per-element phase split follows the
 * original's clock proportions: drag [0, .50] easeInOut, hold
 * [.50, .68], content materialize [.68, .88] easeOut, outline fade
 * [.85, 1]. At p = 1 the element's inline styles are removed and its
 * box is hidden: the built page is the plain page.
 *
 * First frame: an inline script in each page's <head> adds the "bx"
 * class to <html> before first paint (only when this effect will
 * run); style.css hides the below-fold managed elements under that
 * class, and this script removes the class in the same synchronous
 * block that applies the true scroll state — so no frame ever shows
 * a below-fold element before its build state. Hero and above-fold
 * content is never hidden by the class at all. If this script fails
 * to load, the head script's fallback timer removes the class and
 * the plain page shows.
 *
 * Standing rails: the box layer is pointer-events:none and
 * aria-hidden; with JS off nothing here runs and the page is simply
 * present; prefers-reduced-motion or a coarse/touch pointer disables
 * the whole effect (no boxes) via the gate below, and a mid-session
 * switch to reduced motion tears everything down. */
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

  /* Entry direction, seeded per element index: a Knuth multiplicative
   * hash of (index + 1), xorshifted, taken mod 4. Deterministic —
   * the same index always draws the same corner, in any run, so
   * scroll-up reverses scroll-down exactly. Corners:
   *   0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left
   * (sx, sy) is the spawn corner as fractions of the element rect;
   * the far corner drags to (1 - sx, 1 - sy). */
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

  /* ================= managed elements ==============================
   * Every element the generic selector finds, minus any element
   * nested inside another managed element (a card's paragraphs, a
   * card's tag list) — the block builds as one box, as a component
   * does in the original's blueprint groups. Whether an element is
   * above the fold is decided in measure(): its document top above
   * the fold line means it is never build-managed at all. */

  var managed = [];
  // The document's total scrollable range, recomputed in measure().
  var maxScrollY = 0;

  function addManaged(el, kind, opts) {
    if (!el) return null;
    var d = dirFor(managed.length);
    var m = {
      el: el, kind: kind, p: -1,
      stagger: opts.stagger || 0,
      dir: d.dir, sx: d.sx, sy: d.sy,
      aboveFold: false,
      docTop: 0, w: 0, h: 0,
      startY: 0, travel: 0,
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
      addManaged(gel, "card", { stagger: col * 26 });
      cardCount++;
    } else if (gel.classList && gel.classList.contains("hero-rule")) {
      addManaged(gel, "rule", {});
    } else {
      addManaged(gel, "block", {});
    }
  }

  // One element's build window, clamped to the scroll range that
  // exists (the v8 fix — see the header). The natural window starts
  // when the element's top reaches the viewport's bottom edge and
  // runs a full 0.28 viewport heights (the v10 pacing — see the
  // header). If that end would fall past
  // maxScrollY, the end is capped AT maxScrollY and the travel is
  // compressed to what remains — but never below a floor of 0.25
  // viewport heights: when less than the floor remains (including a
  // natural start at or past maxScrollY), the window is pulled back
  // so the full phase sequence still runs inside the scroll range
  // and completes exactly at maxScrollY.
  var FULL_TRAVEL_VH = 0.28;
  var MIN_TRAVEL_VH = 0.25;

  function measure() {
    refreshVp();
    var sy = vp.sy;
    var i, m, r;
    for (i = 0; i < managed.length; i++) {
      m = managed[i];
      r = m.el.getBoundingClientRect();
      m.docTop = r.top + sy;
      m.w = r.width;
      m.h = r.height;
      // Above the fold = the element's top is inside the first
      // viewport. Such elements render built, always: no window.
      m.aboveFold = m.docTop < vp.vh;
    }
    // Total scrollable range: the document's own height where the
    // browser reports it, floored by the lowest managed element's
    // bottom (the footer is the last thing on the page).
    var docH = 0;
    var de = document.documentElement, bd = document.body;
    if (de) docH = Math.max(docH, de.scrollHeight || 0, de.offsetHeight || 0);
    if (bd) docH = Math.max(docH, bd.scrollHeight || 0, bd.offsetHeight || 0);
    for (i = 0; i < managed.length; i++) docH = Math.max(docH, managed[i].docTop + managed[i].h);
    maxScrollY = Math.max(0, docH - vp.vh);
    var full = FULL_TRAVEL_VH * vp.vh;
    var floor = Math.min(full, MIN_TRAVEL_VH * vp.vh);
    for (i = 0; i < managed.length; i++) {
      m = managed[i];
      var start = m.docTop + m.stagger - vp.vh;
      var travel = full;
      if (start + travel > maxScrollY) {
        travel = Math.min(full, Math.max(floor, maxScrollY - start));
        if (travel > maxScrollY) travel = maxScrollY;
        start = maxScrollY - travel;
      }
      m.startY = start;
      m.travel = travel;
    }
  }

  // V9 snap thresholds (header item 5).
  var SNAP_P = 0.995;
  var SNAP_PX = 2;

  function progressOf(m, sy) {
    if (m.aboveFold) return 1;
    // Position-anchored window (clamped in measure()): p runs 0 -> 1
    // over [startY, startY + travel]; at maxScrollY every element
    // whose window was clamped reads exactly 1.
    if (!(m.travel > 0)) return sy >= m.startY ? 1 : 0;
    var p = clamp((sy - m.startY) / m.travel, 0, 1);
    // V9 snap (header item 5): the browser's reachable max scrollY
    // can sit a pixel or two below the computed maxScrollY, which
    // would strand a bottom-clamped window at p ~ 0.998 with its
    // chrome faded to ~1% but still painted. Within the last 2px of
    // the scroll range — or past raw p = 0.995 in any window —
    // progress IS 1. The zone is the last ~2px of travel, so the
    // snap is sub-perceptual at normal scroll speeds; and it stays
    // a pure function of scrollY + geometry, so scrolling back out
    // of the zone restores the pre-snap state exactly.
    if (p < 1 && (p > SNAP_P || sy >= maxScrollY - SNAP_PX)) p = 1;
    return p;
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

  // V9 (header item 5): a finished (or not-yet-started) element's
  // chrome is ABSENT — the box, every corner handle, and the badge
  // are each display:none, not opacity 0, so nothing of the overlay
  // remains painted at any zoom.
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
    // Fresh rect, not the measured one: the box must sit where the
    // element visibly is on screen right now.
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
      // Clear the display:none hideChrome() set at p = 1 / p = 0, so
      // scrolling back into the build restores the handle exactly.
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

  /* ================= driver ======================================= */

  var ticking = false;
  function applyAll() {
    ticking = false;
    refreshVp();
    for (var i = 0; i < managed.length; i++) {
      var m = managed[i];
      m.p = progressOf(m, vp.sy);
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
        vh: vp.vh,
        maxScrollY: Math.round(maxScrollY),
        boxesInLayer: layer.childNodes ? layer.childNodes.length : layer.children.length,
        // Raw display of each managed element's chrome nodes,
        // parallel to items ("" = stylesheet default; null when no
        // box was ever created). Kept OUT of items so the item
        // snapshots the harness has compared since v7 keep their
        // exact shape. The v9 harness reads this to prove finished
        // chrome is display:none, not merely faded.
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
            aboveFold: m.aboveFold,
            docTop: Math.round(m.docTop),
            startY: Math.round(m.startY),
            travel: Math.round(m.travel),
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
