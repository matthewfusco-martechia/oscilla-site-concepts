/* Oscilla — Direction J, "Scope". Shared by all three pages.
   1. Mobile menu.
   2. The scope: an ember trace swept across a faint graticule, with phosphor afterglow.
      Pointer position (or a drag on touch) sets how many cycles cross the screen and how tall
      they are. Left alone, it settles into a calm standing wave. It is artwork, not a measurement. */
(function () {
  "use strict";

  /* ---------- 1. menu ---------- */
  var btn = document.querySelector("[data-menu]");
  var menu = document.getElementById("menu");
  if (btn && menu) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      btn.textContent = open ? "Menu" : "Close";
      menu.hidden = open;
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { btn.click(); btn.focus(); }
    });
    menu.addEventListener("click", function (e) {
      if (e.target.closest("a") && !menu.hidden) btn.click();
    });
  }

  /* ---------- 2. the scope ---------- */
  var EMBER = "255,106,43";
  var TAU = Math.PI * 2;
  var reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  var touchOnly = window.matchMedia("(hover: none)").matches;

  // waveform shapes, phase in radians -> value in [-1, 1]
  var SHAPES = {
    sine: function (p) { return Math.sin(p); },
    square: function (p) { return Math.tanh(5 * Math.sin(p)); },
    saw: function (p) {
      var f = ((p / TAU) % 1 + 1) % 1;
      return f < 0.92 ? (f / 0.92) * 2 - 1 : 1 - ((f - 0.92) / 0.08) * 2;
    },
    damped: function (p) {
      var f = ((p / TAU) % 1 + 1) % 1;
      return Math.exp(-4.2 * f) * Math.sin(f * TAU * 4.5);
    }
  };

  function Scope(root) {
    this.root = root;
    this.canvas = root.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.grid = document.createElement("canvas");
    this.gctx = this.grid.getContext("2d");
    this.shape = SHAPES[root.getAttribute("data-shape")] || SHAPES.sine;
    this.isHero = root.classList.contains("hero");
    this.avoid = root.querySelector("[data-scope-avoid]");
    this.hint = root.querySelector("[data-scope-hint]");

    // calm, idle settings (cycles across the width, amplitude as a share of the room available)
    this.idle = {
      cycles: parseFloat(root.getAttribute("data-cycles")) || 2.5,
      amp: parseFloat(root.getAttribute("data-amp")) || 0.55
    };
    this.cur = { cycles: this.idle.cycles, amp: this.idle.amp, travel: 0 };
    this.tgt = { cycles: this.idle.cycles, amp: this.idle.amp, travel: 0 };
    this.lastInput = -1e9;
    this.phase = 0;      // travelling phase
    this.tStand = 0;     // standing-wave clock
    this.beam = 0;       // sweep position, 0..1
    this.visible = true;
    this.running = false;
    this.raf = 0;
    this.prev = 0;

    this.resize();
    this.bind();
  }

  Scope.prototype.resize = function () {
    var r = this.root.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.dpr = dpr;
    [this.canvas, this.grid].forEach(function (c) {
      c.width = Math.round(this.w * dpr);
      c.height = Math.round(this.h * dpr);
    }, this);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.gctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // keep the trace clear of the hero text: centre it in the room below the copy
    var top = 0;
    if (this.avoid) {
      var a = this.avoid.getBoundingClientRect();
      top = a.bottom - r.top + 24;
    }
    var bottomPad = this.isHero ? 64 : 28;
    var room = this.h - top - bottomPad;
    if (room < 120) { top = this.h * 0.55; room = this.h - top - bottomPad; }
    this.base = top + room / 2;
    this.maxAmp = Math.max(20, room / 2 - 8);

    // columns sampled every few pixels
    this.step = this.w < 600 ? 3 : 4;
    this.cols = Math.ceil(this.w / this.step) + 1;
    this.ys = new Float32Array(this.cols);
    this.ts = new Float32Array(this.cols).fill(-1e6);
    for (var i = 0; i < this.cols; i++) this.ys[i] = this.base;

    this.drawGrid();
    if (!this.running) this.still();
  };

  Scope.prototype.drawGrid = function () {
    var g = this.gctx, w = this.w, h = this.h;
    g.clearRect(0, 0, w, h);
    var div = w < 600 ? w / 6 : w / 12;
    // centre the graticule on the trace baseline
    var cx = w / 2, cy = this.base;
    g.lineWidth = 1;
    g.strokeStyle = "rgba(255,255,255,0.055)";
    g.beginPath();
    for (var x = cx % div; x <= w; x += div) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); }
    for (var y = cy % div; y <= h; y += div) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(w, Math.round(y) + 0.5); }
    g.stroke();
    // centre axes with minor ticks
    g.strokeStyle = "rgba(255,255,255,0.10)";
    g.beginPath();
    g.moveTo(0, Math.round(cy) + 0.5); g.lineTo(w, Math.round(cy) + 0.5);
    g.moveTo(Math.round(cx) + 0.5, 0); g.lineTo(Math.round(cx) + 0.5, h);
    var minor = div / 5;
    for (x = cx % minor; x <= w; x += minor) { g.moveTo(Math.round(x) + 0.5, cy - 3); g.lineTo(Math.round(x) + 0.5, cy + 4); }
    for (y = cy % minor; y <= h; y += minor) { g.moveTo(cx - 3, Math.round(y) + 0.5); g.lineTo(cx + 4, Math.round(y) + 0.5); }
    g.stroke();
  };

  Scope.prototype.value = function (x) {
    var k = (this.cur.cycles * TAU) / this.w;
    var standing = this.shape(k * x) * Math.cos(this.tStand);
    var travelling = this.shape(k * x - this.phase);
    var m = this.cur.travel;
    return this.base - this.cur.amp * this.maxAmp * (standing * (1 - m) + travelling * m);
  };

  Scope.prototype.render = function (now, tau) {
    var c = this.ctx, w = this.w, h = this.h, step = this.step;
    c.clearRect(0, 0, w, h);
    c.drawImage(this.grid, 0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round";
    c.lineJoin = "round";
    var passes = [[7, 0.07], [3, 0.18], [1.5, 0.95]];
    var beamCol = Math.floor(this.beam * (this.cols - 1));
    for (var p = 0; p < passes.length; p++) {
      c.lineWidth = passes[p][0];
      // bucket segments by brightness so we stroke a handful of paths, not hundreds
      var buckets = 8, paths = [];
      for (var b = 0; b < buckets; b++) paths.push(new Path2D());
      for (var i = 0; i < this.cols - 1; i++) {
        if (i === beamCol) continue;             // no segment across the beam head
        var age = now - this.ts[i + 1];
        var a = Math.exp(-age / tau);
        if (a < 0.02) continue;
        var bi = Math.min(buckets - 1, Math.floor(a * buckets));
        paths[bi].moveTo(i * step, this.ys[i]);
        paths[bi].lineTo((i + 1) * step, this.ys[i + 1]);
      }
      for (b = 0; b < buckets; b++) {
        c.strokeStyle = "rgba(" + EMBER + "," + (passes[p][1] * (b + 0.5) / buckets).toFixed(3) + ")";
        c.stroke(paths[b]);
      }
    }
    // the beam head
    if (this.headOn) {
      var hx = beamCol * step, hy = this.ys[beamCol];
      var grad = c.createRadialGradient(hx, hy, 0, hx, hy, 18);
      grad.addColorStop(0, "rgba(255,214,190,0.9)");
      grad.addColorStop(0.25, "rgba(" + EMBER + ",0.35)");
      grad.addColorStop(1, "rgba(" + EMBER + ",0)");
      c.fillStyle = grad;
      c.fillRect(hx - 18, hy - 18, 36, 36);
    }
    c.globalCompositeOperation = "source-over";
  };

  // a finished still: one standing wave plus a faint afterglow of its neighbour
  Scope.prototype.still = function () {
    this.cur.cycles = this.idle.cycles; this.cur.amp = this.idle.amp; this.cur.travel = 0;
    var now = 0, i;
    this.tStand = 0.55;
    for (i = 0; i < this.cols; i++) { this.ys[i] = this.value(i * this.step); this.ts[i] = now; }
    this.headOn = false;
    this.beam = 0;
    // previous sweep, drawn first and dim
    var keep = this.ys.slice();
    this.tStand = 0.95;
    for (i = 0; i < this.cols; i++) this.ys[i] = this.value(i * this.step);
    this.renderStatic(keep);
  };

  Scope.prototype.renderStatic = function (main) {
    var c = this.ctx, step = this.step, self = this;
    c.clearRect(0, 0, this.w, this.h);
    c.drawImage(this.grid, 0, 0, this.w, this.h);
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round"; c.lineJoin = "round";
    function trace(ys, scale) {
      [[7, 0.07], [3, 0.18], [1.5, 0.95]].forEach(function (pass) {
        c.lineWidth = pass[0];
        c.strokeStyle = "rgba(" + EMBER + "," + (pass[1] * scale).toFixed(3) + ")";
        c.beginPath();
        for (var i = 0; i < self.cols; i++) { if (i) c.lineTo(i * step, ys[i]); else c.moveTo(0, ys[0]); }
        c.stroke();
      });
    }
    trace(this.ys, 0.22);
    trace(main, 1);
    c.globalCompositeOperation = "source-over";
    this.ys = main;
  };

  Scope.prototype.frame = function (now) {
    var self = this;
    this.raf = requestAnimationFrame(function (t) { self.frame(t); });
    var dt = Math.min(0.05, (now - (this.prev || now)) / 1000);
    this.prev = now;
    var secs = now / 1000;

    // idle after a while without input: drift back to the calm standing wave
    if (secs - this.lastInput > 2.6) {
      this.tgt.cycles = this.idle.cycles; this.tgt.amp = this.idle.amp; this.tgt.travel = 0;
    }
    var ease = 1 - Math.exp(-dt * 3.2);
    this.cur.cycles += (this.tgt.cycles - this.cur.cycles) * ease;
    this.cur.amp += (this.tgt.amp - this.cur.amp) * ease;
    this.cur.travel += (this.tgt.travel - this.cur.travel) * (1 - Math.exp(-dt * 2));

    this.tStand += dt * (TAU / 8);                         // slow breathing of the standing wave
    this.phase += dt * (1.2 + this.cur.cycles * 0.35);      // travelling drift when played with

    // sweep the beam and write fresh samples behind it
    var sweep = this.w < 600 ? 1.1 : 1.4;                   // seconds per sweep
    var from = this.beam;
    var to = from + dt / sweep;
    var c0 = Math.floor(from * (this.cols - 1));
    var c1 = Math.floor(Math.min(to, 1) * (this.cols - 1));
    for (var i = c0; i <= c1; i++) { this.ys[i] = this.value(i * this.step); this.ts[i] = secs; }
    if (to >= 1) {
      to -= 1;
      var c2 = Math.floor(to * (this.cols - 1));
      for (i = 0; i <= c2; i++) { this.ys[i] = this.value(i * this.step); this.ts[i] = secs; }
    }
    this.beam = to;
    this.headOn = true;
    this.render(secs, sweep * 0.9);
  };

  Scope.prototype.input = function (clientX, clientY) {
    var r = this.root.getBoundingClientRect();
    var x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    var y = clientY - r.top;
    this.tgt.cycles = 1 + x * 7.5;
    this.tgt.amp = Math.min(1, Math.max(0.12, Math.abs(y - this.base) / this.maxAmp));
    this.tgt.travel = 1;
    this.lastInput = performance.now() / 1000;
  };

  Scope.prototype.bind = function () {
    var self = this, dragging = false;
    this.root.addEventListener("pointermove", function (e) {
      if (e.pointerType === "mouse" || dragging) self.input(e.clientX, e.clientY);
    });
    this.root.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse") { dragging = true; self.input(e.clientX, e.clientY); }
    });
    ["pointerup", "pointercancel"].forEach(function (t) {
      self.root.addEventListener(t, function () { dragging = false; });
    });
    this.root.addEventListener("pointerleave", function () { self.lastInput = -1e9; dragging = false; });
  };

  Scope.prototype.update = function () {
    var should = this.visible && !document.hidden && !reduceMQ.matches;
    if (should && !this.running) {
      this.running = true; this.prev = 0;
      var self = this, t0 = performance.now() / 1000 - 0.35;
      // start from a fading previous sweep so the screen is never blank
      for (var i = 0; i < this.cols; i++) { this.ys[i] = this.value(i * this.step); this.ts[i] = t0; }
      this.raf = requestAnimationFrame(function (t) { self.frame(t); });
    } else if (!should && this.running) {
      this.running = false;
      cancelAnimationFrame(this.raf);
      if (reduceMQ.matches) this.still();
    }
    if (this.hint) {
      this.hint.textContent = reduceMQ.matches ? "Still frame" : (touchOnly ? "Drag across to play" : "Move across to play");
    }
  };

  var scopes = [].map.call(document.querySelectorAll("[data-scope]"), function (el) { return new Scope(el); });
  if (!scopes.length) return;

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        scopes.forEach(function (s) { if (s.root === en.target) { s.visible = en.isIntersecting; s.update(); } });
      });
    });
    scopes.forEach(function (s) { io.observe(s.root); });
  }
  document.addEventListener("visibilitychange", function () { scopes.forEach(function (s) { s.update(); }); });
  var onReduce = function () { scopes.forEach(function (s) { s.update(); if (reduceMQ.matches) s.still(); }); };
  if (reduceMQ.addEventListener) reduceMQ.addEventListener("change", onReduce); else reduceMQ.addListener(onReduce);

  var rt = 0, lastW = window.innerWidth;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      // ignore mobile toolbar height jitter unless the width changed
      if (window.innerWidth === lastW && touchOnly) return;
      lastW = window.innerWidth;
      scopes.forEach(function (s) { s.resize(); });
    }, 120);
  });
  // fonts change the hero copy height, which moves the baseline
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { scopes.forEach(function (s) { s.resize(); }); });

  scopes.forEach(function (s) { s.update(); });
})();
