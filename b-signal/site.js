/* Oscilla — Signal. Shared by index.html, research.html, products.html. */
(function () {
  'use strict';
  var GLYPHS = '.·:-=+x#S8@0';
  var STRAY = '+=x·';
  var TAU = Math.PI * 2;
  var MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  var TONES = ['mono', 'ember', 'paper'];
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return [].slice.call((el || document).querySelectorAll(s)); }

  function hash(i, j) { var s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
  function sstep(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fit(canvas) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* ---------- artwork colour: each canvas reads its ramp from CSS, so tone and .dark scoping both apply ---------- */
  var lutCache = {};
  function hex(c) { c = c.trim(); if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function lutFor(el) {
    var cs = getComputedStyle(el), raw = [], pos = [0, 0.14, 0.4, 0.62, 0.86];
    for (var i = 0; i < 5; i++) raw.push((cs.getPropertyValue('--art-' + i) || '#fff').trim());
    var key = raw.join('|');
    if (lutCache[key]) return lutCache[key];
    var stops = raw.map(hex), lut = [];
    for (var n = 0; n < 48; n++) {
      var v = Math.min(n / 47, 0.86), k = 0;
      while (k < 3 && v > pos[k + 1]) k++;
      var f = (v - pos[k]) / (pos[k + 1] - pos[k]), a = stops[k], b = stops[k + 1];
      lut.push('rgb(' + Math.round(a[0] + (b[0] - a[0]) * f) + ',' + Math.round(a[1] + (b[1] - a[1]) * f) + ',' + Math.round(a[2] + (b[2] - a[2]) * f) + ')');
    }
    return (lutCache[key] = lut);
  }

  /* ---------- the form ----------
     A standing-wave ribbon treated as a relief: a broad band whose centre line and thickness are
     themselves slow sine curves, so it swells into two or three lobes across the width and bleeds
     away at both sides. It is brightest at one lobe and falls off through the others. Value noise
     bends the edges so nothing is straight. The interference waves are added to the relief as ribs
     and the surface is lit from the upper left, so they read as banding across a ridge. The relief
     is cached; only the ribs move. Every instance on the site is this function with another seed and crop. */
  function buildField(W, H, g) {
    var cols = Math.ceil(W / g.cw), rows = Math.ceil(Math.min(H, g.maxY || H) / g.ch), n = cols * rows;
    var hb = new Float32Array(n), mask = new Float32Array(n), far = new Float32Array(n);
    var cr = Math.cos(g.rot), sr = Math.sin(g.rot), S = g.S, sd = g.seed || 0, u0 = g.u0 == null ? -0.3 : g.u0;
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var x = i * g.cw + g.cw / 2, y = j * g.ch + g.ch / 2;
        var X = (x - g.cx) / S, Y = (y - g.cy) / S;
        var u = (X * cr + Y * sr) / g.stretch, v = -X * sr + Y * cr;   // u: -1..1 across the width, v: in units of S
        var n1 = vnoise(u * 2.2 + 11.3 + sd, v * 0.9 + 4.7 - sd), n2 = vnoise(u * 5.5 + 2.1 - sd, v * 2.2 + 9.4 + sd), n3 = vnoise(u * 13 + 5.5 + sd, v * 5 + 1.2);
        var yc = 0.36 * Math.sin(2.7 * u + 0.6 + sd) + 0.13 * Math.sin(5.6 * u + 1.7 + sd * 2);
        var th = 0.82 * (0.42 + 0.58 * (0.5 + 0.5 * Math.cos(TAU * 1.2 * (u - u0))));
        var dv = v - yc;
        // the lower side trails further than the upper side
        var dn = Math.abs(dv) / (dv > 0 ? th * 1.55 : th) + (0.6 * n1 + 0.4 * n2 - 0.5) * 0.34 + (n3 - 0.5) * 0.08;
        if (dn < 0) dn = 0;
        var h = dn >= 1 ? 0 : Math.pow(1 - dn * dn, 1.3);
        var ends = 1 - sstep(0.62, 1.02, Math.abs(u) + (n1 - 0.5) * 0.2);
        var lit = Math.exp(-((u - u0) * (u - u0)) / 0.34);
        var id = j * cols + i;
        h *= ends;
        hb[id] = h;
        mask[id] = Math.pow(h, 0.62) * (0.2 + 0.8 * lit) * (dv > 0 ? 1 - 0.55 * sstep(0, 1, dn) : 1) * (0.88 + 0.24 * n1);
        far[id] = Math.exp(-(u * u) / 1.1 - (v * v) / 4.5);
      }
    }
    // one wave source sits below the ribbon, so its rings cross the band as ribs
    var ox = u0 * g.stretch, oy = 2.4;
    var hx = g.cx + (ox * cr - oy * sr) * S, hy = g.cy + (ox * sr + oy * cr) * S;
    return { cols: cols, rows: rows, hb: hb, mask: mask, far: far, ht: new Float32Array(n), g: g, W: W, H: H, hx: hx, hy: hy };
  }

  var LX = -0.60, LY = -0.56, LZ = 0.57;   // light from the upper left
  function drawField(ctx, F, t, ptr, lut) {
    var g = F.g, cw = g.cw, ch = g.ch, cols = F.cols, rows = F.rows, S = g.S, ht = F.ht, hb = F.hb;
    ctx.clearRect(0, 0, F.W, F.H);
    ctx.font = g.fs + 'px ' + MONO;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var ph = TAU * t / 20, k = TAU / (S * (g.wave || 0.5));
    var s2x = g.cx - S * g.stretch * 1.3, s2y = g.cy - S * 1.6, s3x = g.cx + S * g.stretch * 0.9, s3y = g.cy + S * 3.4;
    var pA = ptr ? ptr.a * 0.7 : 0, i, j, id, x, y;
    // pass 1: relief = crescent + ribs
    for (j = 0; j < rows; j++) {
      y = j * ch + ch / 2;
      for (i = 0; i < cols; i++) {
        id = j * cols + i;
        var b = hb[id];
        if (b < 0.002) { ht[id] = 0; continue; }
        x = i * cw + cw / 2;
        var sum = Math.sin(k * Math.hypot(x - F.hx, y - F.hy) - ph)
                + 0.75 * Math.sin(k * 0.62 * Math.hypot(x - s2x, y - s2y) - ph + 1.3)
                + 0.35 * Math.sin(k * 0.4 * Math.hypot(x - s3x, y - s3y) + ph);
        if (pA > 0.002) {
          var dp = Math.hypot(x - ptr.x, y - ptr.y);
          sum += pA * Math.sin(k * 1.1 * dp - 2 * ph) * Math.exp(-dp / (S * 1.1));
        }
        ht[id] = 0.26 * b + 0.085 * (sum / 2.1) * Math.min(1, b * 2.5);
      }
    }
    // pass 2: light it, map to glyphs
    var ex = 2 * cw / S, ey = 2 * ch / S, lastC = -1;
    for (j = 0; j < rows; j++) {
      y = j * ch + ch / 2;
      for (i = 0; i < cols; i++) {
        id = j * cols + i; x = i * cw + cw / 2;
        var m = F.mask[id], h1 = hash(i, j);
        if (m > 0.012) {
          var gx = (ht[i < cols - 1 ? id + 1 : id] - ht[i > 0 ? id - 1 : id]) / ex;
          var gy = (ht[j < rows - 1 ? id + cols : id] - ht[j > 0 ? id - cols : id]) / ey;
          var ndl = (-gx * LX - gy * LY + LZ) / Math.sqrt(gx * gx + gy * gy + 1);
          if (ndl < 0) ndl = 0;
          var val = m * (0.1 + 2.0 * Math.pow(ndl, 2.1));
          if (val > 1) val = 1;
          // dissolve: below the threshold a cell survives with falling probability,
          // so the rim breaks into single glyphs instead of a flat field
          var keep = val >= 0.12 ? 1 : Math.pow(val / 0.12, 1.25);
          if (h1 < keep) {
            var h2 = hash(j + 31, i + 7);
            var vj = val + (h2 - 0.5) * 0.04;
            if (val < 0.12) vj = Math.max(vj, h2 * 0.24);
            var gi = Math.floor(Math.pow(Math.max(0, vj), 0.8) * GLYPHS.length);
            if (gi > GLYPHS.length - 1) gi = GLYPHS.length - 1;
            var c = Math.round(val * 47); if (c !== lastC) { ctx.fillStyle = lut[c]; lastC = c; }
            ctx.globalAlpha = Math.min(1, 0.24 + 1.05 * Math.pow(val, 0.7));
            ctx.fillText(GLYPHS[gi], x, y);
            continue;
          }
        }
        var fr = F.far[id];
        if (h1 > 1 - 0.03 * fr * fr - 0.0015) {
          var h3 = hash(j + 17, i + 3);
          if (lastC !== 0) { ctx.fillStyle = lut[0]; lastC = 0; }
          ctx.globalAlpha = (0.16 + 0.26 * h3) * (0.35 + 0.65 * fr) * (0.7 + 0.3 * Math.sin(ph + h3 * 40));
          ctx.fillText(STRAY[(h3 * STRAY.length) | 0], x, y);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  function placeGlow(el, g) {
    if (!el) return;
    el.style.setProperty('--gx', g.cx + 'px'); el.style.setProperty('--gy', g.cy + 'px');
    el.style.setProperty('--grx', (g.S * g.stretch * 0.95) + 'px'); el.style.setProperty('--gry', (g.S * 1.5) + 'px');
  }
  function cell(g, small) { g.cw = small ? 7 : 9; g.ch = small ? 9 : 11; g.fs = small ? 9 : 11; return g; }

  /* geometry per instance. w, h = canvas size; z = free height above the hero copy; sm = narrow screen */
  var GEOM = {
    'hero-home': function (w, h, z, sm) {
      var S = z * (sm ? 0.25 : 0.29);
      return { cx: w * 0.5, cy: z * (sm ? 0.52 : 0.54), S: S, stretch: (w * (sm ? 0.62 : 0.4)) / S, rot: -0.07, u0: -0.3, maxY: z + (sm ? 40 : 70) };
    },
    'hero-research': function (w, h, z, sm) {
      var S = z * (sm ? 0.24 : 0.28);
      return { cx: w * 0.5, cy: z * 0.55, S: S, stretch: (w * (sm ? 0.6 : 0.37)) / S, rot: 0.08, seed: 2.3, u0: 0.28, wave: 0.42, maxY: z + (sm ? 40 : 60) };
    },
    'hero-products': function (w, h, z, sm) {
      var S = z * (sm ? 0.22 : 0.25);
      return { cx: w * 0.5, cy: z * 0.56, S: S, stretch: (w * (sm ? 0.64 : 0.42)) / S, rot: 0, seed: 4.1, u0: 0.02, wave: 0.6, maxY: z + (sm ? 40 : 60) };
    },
    a: function (w, h) { var S = h * 0.25; return { cx: w * 0.52, cy: h * 0.36, S: S, stretch: (w * 0.56) / S, rot: 0.2, seed: 1.2, u0: -0.35, t: 3.2 }; },
    b: function (w, h) { var S = h * 0.2; return { cx: w * 0.5, cy: h * 0.34, S: S, stretch: (w * 0.66) / S, rot: -0.32, seed: 3.4, u0: 0.2, wave: 0.42, t: 14.5 }; },
    oslo: function (w, h) { var S = h * 0.24; return { cx: w * 0.5, cy: h * 0.48, S: S, stretch: (w * 0.6) / S, rot: -0.5, seed: 1.2, u0: -0.1, t: 8.1 }; },
    band: function (w, h) { var S = h * 0.27; return { cx: w * 0.5, cy: h * 0.48, S: S, stretch: (w * 0.44) / S, rot: 0.03, seed: 5.6, u0: 0.3, wave: 0.55, t: 11.5 }; }
  };

  /* ---------- hero: the only thing on the page that moves ---------- */
  var heroCanvas = $('#field'), hero = heroCanvas && heroCanvas.closest('.hero'), heroCopy = hero && $('.hero-copy', hero);
  var ptr = { x: 0, y: 0, tx: 0, ty: 0, a: 0, ta: 0 };
  var time = 6.5, last = 0, raf = 0, inView = true, heroCtx = null, heroField = null, heroLut = null;
  function layoutHero() {
    if (!heroCanvas) return;
    var s = fit(heroCanvas), small = s.w < 700;
    var zone = Math.max(240, heroCopy.offsetTop);
    var g = cell(GEOM[heroCanvas.getAttribute('data-art')](s.w, s.h, zone, small), small);
    heroCtx = s.ctx; heroField = buildField(s.w, s.h, g); heroLut = lutFor(heroCanvas);
    placeGlow($('.glow', hero), g);
  }
  function paintHero() { if (!heroCanvas) return; if (!heroField) layoutHero(); drawField(heroCtx, heroField, time, ptr, heroLut); }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return;            // 30fps cap
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    time += dt;
    ptr.a += (ptr.ta - ptr.a) * 0.05;
    ptr.x += (ptr.tx - ptr.x) * 0.07; ptr.y += (ptr.ty - ptr.y) * 0.07;
    paintHero();
  }
  function sync() {
    var run = heroCanvas && inView && !document.hidden && !reduced.matches;
    if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    else if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  if (heroCanvas) {
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { inView = es[0].isIntersecting; sync(); }, { threshold: 0 }).observe(hero);
    }
    document.addEventListener('visibilitychange', sync);
    if (reduced.addEventListener) reduced.addEventListener('change', function () { sync(); paintHero(); });
    hero.addEventListener('pointermove', function (e) {
      if (!finePointer.matches || e.pointerType === 'touch') return;
      var r = heroCanvas.getBoundingClientRect();
      ptr.tx = e.clientX - r.left; ptr.ty = e.clientY - r.top; ptr.ta = 1;
      if (ptr.a < 0.01) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
    });
    hero.addEventListener('pointerleave', function () { ptr.ta = 0; });
  }

  /* ---------- stills: cards, panels and the closing band. Rendered once, never animated. ---------- */
  var stills = $$('canvas[data-art]').filter(function (c) { return c !== heroCanvas; });
  function paintStill(c) {
    var s = fit(c); if (!s.w || !s.h) return;
    var g = cell(GEOM[c.getAttribute('data-art')](s.w, s.h), s.w < 520 || window.innerWidth < 700);
    placeGlow($('.glow', c.parentNode), g);
    drawField(s.ctx, buildField(s.w, s.h, g), g.t, null, lutFor(c));
  }

  /* ---------- OS Inference set piece: a model's weights funnelled through a phone and leaving in order ----------
     One character grid. Left: a disordered cloud of weight glyphs. Centre: an iPhone outline with a chip
     lattice inside it. Right: evenly spaced dashes. Lit from the chip outward. The only motion is a slow
     left-to-right drift along the streams. Abstract artwork, not a measurement. */
  var engCanvas = $('#engine'), eng = null, engRaf = 0, engLast = 0, engTime = 4, engSeen = true;
  var WEIGHTS = '.:-=+x#S8@';
  function layoutEngine() {
    eng = null;
    if (!engCanvas) return;
    var s = fit(engCanvas), W = s.w, H = s.h; if (!W || !H) return;
    var full = Math.min(H / 74, W / 126) >= 6.5, N = 6;
    // tw x th: one lattice tile. gy: rows between tiles. ep: row pitch of the streams outside the chip.
    var P = full ? { tw: 3, th: 3, gy: 1, ep: 8, pad: 2, mar: 5, PH: 70, R: 6, per: 3 }
                 : { tw: 2, th: 1, gy: 2, ep: 7, pad: 2, mar: 4, PH: 50, R: 5, per: 2 };
    var EL = full ? [3, 2, 1, 1, 2, 3] : [2, 1, 1, 1, 1, 2];   // elbow columns: outer streams turn nearer the chip, so no two traces cross
    var chipW = 2 * P.pad + N * P.tw + (N - 1), chipH = 2 * P.pad + N * P.th + (N - 1) * P.gy, PW = chipW + 2 * P.mar;
    var c = full ? Math.min(H / 74, W / 126) : Math.min(H / (P.PH + 4), W / (PW + 24));
    var cols = Math.floor(W / c), rows = Math.floor(H / c), ox = (W - cols * c) / 2, oy = (H - rows * c) / 2;
    var px0 = Math.floor((cols - PW) / 2), px1 = px0 + PW - 1, py0 = Math.floor((rows - P.PH) / 2), py1 = py0 + P.PH - 1;
    var bx0 = px0 + P.mar, bx1 = bx0 + chipW - 1, by0 = py0 + Math.floor((P.PH - chipH) / 2), by1 = by0 + chipH - 1;
    var X = function (i) { return ox + (i + 0.5) * c; }, Y = function (j) { return oy + (j + 0.5) * c; };
    var ccx = (X(bx0) + X(bx1)) / 2, ccy = (Y(by0) + Y(by1)) / 2;
    function light(x, y) { var dx = (x - ccx) / (W * (full ? 0.3 : 0.42)), dy = (y - ccy) / (H * 0.6); return Math.exp(-(dx * dx + dy * dy)); }
    function edge(x, y) { return sstep(0, W * 0.07, x) * sstep(0, W * 0.07, W - x) * sstep(0, H * 0.09, y) * sstep(0, H * 0.09, H - y); }
    var fixed = [], k, i, j, m;
    function put(ch, ci, cj, base, floor) { var x = X(ci), y = Y(cj); fixed.push({ ch: ch, x: x, y: y, v: base * (floor + (1 - floor) * light(x, y)) }); }

    // phone: rounded outline, speaker pill, home bar
    var pcx = (px0 + px1 + 1) / 2, pcy = (py0 + py1 + 1) / 2, hw = PW / 2 - 0.5, hh = P.PH / 2 - 0.5;
    for (j = py0; j <= py1; j++) for (i = px0; i <= px1; i++) {
      var qx = Math.abs(i + 0.5 - pcx) - (hw - P.R), qy = Math.abs(j + 0.5 - pcy) - (hh - P.R);
      var d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - P.R;
      if (Math.abs(d) < 0.5) put('#', i, j, 0.78, 0.72);
    }
    var isl = full ? 4 : 3, bar = full ? 5 : 3, mid = Math.floor(pcx);
    for (i = -isl; i < isl + (PW % 2); i++) put('@', mid + i, py0 + (full ? 3 : 2), 0.7, 0.7);
    for (i = -bar; i < bar + (PW % 2); i++) put('-', mid + i, py1 - 2, 0.5, 0.7);

    // chip: border, pins, and the rows each stream runs along
    var tx = [], sy = [], E = [], tiles = [], used = {};
    for (k = 0; k < N; k++) { tx.push(bx0 + P.pad + (P.tw + 1) * k); sy.push(by0 + P.pad + (P.th + P.gy) * k + (P.th >> 1)); }
    for (k = 0; k < N; k++) E.push(Math.round((sy[0] + sy[N - 1]) / 2 + (k - (N - 1) / 2) * P.ep));
    for (i = bx0; i <= bx1; i++) {
      var corner = i === bx0 || i === bx1;
      put(corner ? '+' : '-', i, by0, 0.95, 0.6); put(corner ? '+' : '-', i, by1, 0.95, 0.6);
    }
    for (j = by0 + 1; j < by1; j++) if (sy.indexOf(j) < 0) { put('|', bx0, j, 0.95, 0.6); put('|', bx1, j, 0.95, 0.6); }
    for (k = 0; k < N; k++) for (m = 0; m < P.tw; m += P.tw - 1) { put(':', tx[k] + m, by0 - 1, 0.5, 0.5); put(':', tx[k] + m, by1 + 1, 0.5, 0.5); }
    // tiles: the rows above and below each stream row (full size only). Noisy on the left, ruled on the right.
    for (k = 0; k < N; k++) for (var c2 = 0; c2 < N; c2++) for (j = 0; j < P.th; j++) {
      var tj = sy[k] - (P.th >> 1) + j; if (tj === sy[k]) continue;
      for (i = 0; i < P.tw; i++) tiles.push({ x: X(tx[c2] + i), y: Y(tj), k: k * 7 + j, n: c2 * P.tw + i, ord: sstep(0.5, 3.6, c2 + i / P.tw), l: light(X(tx[c2] + i), Y(tj)) });
    }

    // streams: orthogonal trace in, lattice row, orthogonal trace out. Cells are in travel order.
    var paths = [];
    function run(list, i0, j0, i1, j1) {
      var di = Math.sign(i1 - i0), dj = Math.sign(j1 - j0), ci = i0, cj = j0;
      while (ci !== i1 || cj !== j1) { list.push({ i: ci, j: cj, ch: dj ? '|' : '-' }); ci += di; cj += dj; }
    }
    for (k = 0; k < N; k++) {
      var L = [], a = px0 + EL[k], b = px1 - EL[k], nyk = sy[k];
      run(L, px0 + 1, E[k], a, E[k]);
      if (E[k] !== nyk) { L.push({ i: a, j: E[k], ch: '+' }); run(L, a, E[k] + Math.sign(nyk - E[k]), a, nyk); L.push({ i: a, j: nyk, ch: '+' }); run(L, a + 1, nyk, bx0, nyk); }
      else run(L, a, nyk, bx0, nyk);
      for (i = bx0; i <= bx1; i++) {
        var rel = (i - bx0 - P.pad) / (P.tw + 1), gap = i === bx0 || i === bx1 ? 2 : (i < tx[0] || i >= tx[N - 1] + P.tw || (i - tx[0]) % (P.tw + 1) === P.tw) ? 1 : 0;
        L.push({ i: i, j: nyk, ch: gap === 2 ? '+' : gap ? '-' : '=', chip: 1, gap: gap, ord: sstep(0.5, 3.6, rel) });
      }
      run(L, bx1 + 1, nyk, b, nyk);
      if (E[k] !== nyk) { L.push({ i: b, j: nyk, ch: '+' }); run(L, b, nyk + Math.sign(E[k] - nyk), b, E[k]); L.push({ i: b, j: E[k], ch: '+' }); run(L, b + 1, E[k], px1, E[k]); }
      else run(L, b, E[k], px1, E[k]);
      for (m = 0; m < L.length; m++) used[L[m].i + ',' + L[m].j] = 1;
      for (m = 0; m < L.length; m++) { L[m].x = X(L[m].i); L[m].y = Y(L[m].j); L[m].l = light(L[m].x, L[m].y); }
      paths.push(L);
    }

    // the screen: a faint dot field that only shows near the chip, so the light has something to fall on
    for (j = py0 + 2; j <= py1 - 2; j++) for (i = px0 + 2; i <= px1 - 2; i++) {
      if ((i + j) % 2 || used[i + ',' + j] || (i >= bx0 && i <= bx1 && j >= by0 - 1 && j <= by1 + 1)) continue;
      var ld = Math.hypot(X(i) - ccx, (Y(j) - ccy) * 0.8) / (c * chipW);
      if (ld < 1.15) fixed.push({ ch: '·', x: X(i), y: Y(j), v: 0.4 * Math.pow(1 - ld / 1.15, 1.3) });
    }

    // cloud: a soft-edged mass of weight glyphs, densest and brightest on the side facing the phone
    var leftW = X(px0) - c, cx0 = leftW * 0.5, rx = leftW * 0.52, ry = H * 0.43, cloud = [], kd = full ? 0.84 : 0.96;   // the narrow layout has little room, so its cloud is packed tighter
    for (j = 0; j < rows; j++) for (i = 0; i < px0 - 1; i++) {
      var x = X(i), y = Y(j), u = (x - cx0) / rx, v = (y - ccy) / ry;
      var n1 = vnoise(i * 0.07 + 3.1, j * 0.07 + 7.7), n2 = vnoise(i * 0.19 + 9.2, j * 0.19 + 1.4), n3 = vnoise(i * 0.55 + 2.2, j * 0.55 + 5.1);
      var dn = Math.sqrt(u * u + v * v) + (0.6 * n1 + 0.4 * n2 - 0.5) * 0.7;
      if (dn >= 1) continue;
      // clumps: the mass is uneven, with denser knots and thin passages between them
      var clump = sstep(0.28, 0.72, 0.55 * n2 + 0.45 * n3);
      var h = Math.pow(1 - dn * dn, 0.8) * (0.25 + 0.95 * clump) * (0.6 + 0.4 * sstep(-1, 0.9, u));
      var h1 = hash(i + 5, j + 11), h2 = hash(j + 31, i + 7);
      if (h1 > (h >= 0.3 ? kd : kd * Math.pow(h / 0.3, 1.25))) continue;
      var val = Math.min(1, h) * (0.34 + 0.66 * light(x, y)) * (0.5 + 0.8 * h2) * edge(x, y);
      if (val < 0.02) continue;
      cloud.push({ ch: WEIGHTS[Math.min(WEIGHTS.length - 1, (Math.pow(Math.min(1, h * (0.3 + 1.2 * h2)), 0.8) * WEIGHTS.length) | 0)], x: x, y: y, v: Math.min(full ? 0.42 : 0.58, val * (full ? 0.72 : 1.15)) });
    }

    // strands: three tributaries per stream leave the cloud and merge at the phone's edge
    var strands = [], per = P.per, total = N * per, xe = X(px0) - c * 0.9;
    for (k = 0; k < N; k++) for (m = 0; m < per; m++) {
      var id = k * per + m, r = hash(id + 3, 91);
      strands.push({
        k: k, id: id, main: m === (per >> 1), xs: cx0 + (r - 0.62) * rx * 0.7, xe: xe,
        ys: ccy + ((id + 0.5) / total - 0.5) * 2 * ry * 0.84, ye: Y(E[k]), ph: hash(id, 17)
      });
    }
    var glow = $('.glow', engCanvas.parentNode);
    if (glow) { glow.style.setProperty('--gx', ccx + 'px'); glow.style.setProperty('--gy', ccy + 'px'); glow.style.setProperty('--grx', (W * (full ? 0.3 : 0.5)) + 'px'); glow.style.setProperty('--gry', (H * 0.52) + 'px'); }
    eng = { tiles: tiles, ctx: s.ctx, W: W, H: H, c: c, fs: Math.max(7.5, c * 1.2), fixed: fixed, cloud: cloud, paths: paths, strands: strands, E: E, Y: Y, outX: X(px1) + c, light: light, edge: edge, lut: lutFor(engCanvas), full: full };
  }
  function paintEngine() {
    if (!engCanvas) return;
    if (!eng) layoutEngine();
    if (!eng) return;
    var ctx = eng.ctx, lut = eng.lut, c = eng.c, t = engTime, lastC = -1, n, m, k, o;
    function g(ch, x, y, v) {
      if (v <= 0.015) return; if (v > 1) v = 1;
      var ci = Math.round(v * 47); if (ci !== lastC) { ctx.fillStyle = lut[ci]; lastC = ci; }
      ctx.globalAlpha = Math.min(1, 0.2 + 1.05 * Math.pow(v, 0.7)); ctx.fillText(ch, x, y);
    }
    ctx.clearRect(0, 0, eng.W, eng.H);
    ctx.font = eng.fs + 'px ' + MONO; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (n = 0; n < eng.cloud.length; n++) { o = eng.cloud[n]; g(o.ch, o.x, o.y, o.v); }
    // strands drift toward the phone; they start ragged and tighten as they are funnelled
    var step = c * 1.3, sh = t * 0.75;
    for (m = 0; m < eng.strands.length; m++) {
      var s = eng.strands[m], len = s.xe - s.xs, cnt = Math.ceil(len / step) + 1, off = sh + s.ph, fr = off - Math.floor(off), base = Math.floor(off);
      for (n = -1; n < cnt; n++) {
        var x = s.xs + (n + fr) * step, p = (x - s.xs) / len;
        if (p < 0 || p > 1) continue;
        var idn = n - base, r1 = hash(idn + 40, s.id + 7), r2 = hash(s.id + 13, idn + 3);
        var y = s.ys + (s.ye - s.ys) * sstep(0, 0.94, p) + (r2 - 0.5) * c * 1.5 * Math.pow(1 - p, 1.6);
        var a = sstep(0, 0.14, p) * (s.main ? 1 : 1 - sstep(0.6, 0.86, p)) * (1 - sstep(0.985, 1, p));
        g(WEIGHTS[2 + ((r1 * 8) | 0)], x, y, a * (0.2 + 0.62 * p * p) * (0.65 + 0.35 * r2) * (0.4 + 0.6 * eng.light(x, y)) * 1.7);
      }
    }
    ctx.font = '500 ' + (eng.fs * 1.06) + 'px ' + MONO;   // the device and everything after it is drawn a weight heavier
    for (n = 0; n < eng.fixed.length; n++) { o = eng.fixed[n]; g(o.ch, o.x, o.y, o.v); }
    // traces and lattice rows: fixed geometry, brightness and glyph identity travel left to right
    var tv = t * 1.5, tb = Math.floor(tv);
    for (k = 0; k < eng.paths.length; k++) {
      var L = eng.paths[k];
      for (n = 0; n < L.length; n++) {
        o = L[n];
        var q = n - tb, hb = hash(q + 500, k + 50), ch = o.ch, v;
        if (o.chip) {
          if (!o.gap && hash(k + 90, q + 500) > o.ord) ch = 'x#S8@'[(hb * 5) | 0];
          v = (o.gap === 1 ? 0.6 : 0.82 + 0.18 * hb) * (0.72 + 0.28 * o.l);
        } else v = (0.52 + 0.3 * hb) * (0.62 + 0.38 * o.l);
        g(ch, o.x, o.y, v);
      }
    }
    for (n = 0; n < eng.tiles.length; n++) {
      o = eng.tiles[n];
      var tq = o.n - tb, th1 = hash(tq + 700, o.k + 20), th2 = hash(o.k + 60, tq + 700), od = th1 <= o.ord;
      g(od ? '=' : WEIGHTS[1 + ((th2 * 9) | 0)], o.x, o.y, (od ? 0.6 : 0.34 + 0.4 * th2) * (0.7 + 0.3 * o.l));
    }
    // output: evenly spaced dashes, every row in phase
    var per = c * 5, dsh = t * 0.32, df = dsh - Math.floor(dsh);
    for (k = 0; k < eng.E.length; k++) {
      var yy = eng.Y(eng.E[k]);
      for (var xd = eng.outX + df * per; xd < eng.W; xd += per) {
        var vv = sstep(eng.outX - c * 0.5, eng.outX + c * 2, xd) * (1 - sstep(eng.W * 0.76, eng.W * 0.97, xd)) * (0.7 + 0.3 * eng.light(xd, yy));
        g('-', xd, yy, vv); g('-', xd + eng.fs * 0.63, yy, vv); g('-', xd + eng.fs * 1.26, yy, vv);
      }
    }
    ctx.globalAlpha = 1;
  }
  function engFrame(now) {
    engRaf = requestAnimationFrame(engFrame);
    if (now - engLast < 33) return;           // 30fps cap
    engTime += Math.min(0.1, (now - engLast) / 1000); engLast = now;
    paintEngine();
  }
  function engSync() {
    var run = engCanvas && engSeen && !document.hidden && !reduced.matches;
    if (run && !engRaf) { engLast = performance.now(); engRaf = requestAnimationFrame(engFrame); }
    else if (!run && engRaf) { cancelAnimationFrame(engRaf); engRaf = 0; }
  }
  if (engCanvas) {
    if ('IntersectionObserver' in window) {
      engSeen = false;
      new IntersectionObserver(function (es) { engSeen = es[0].isIntersecting; engSync(); }, { threshold: 0 }).observe(engCanvas);
    }
    document.addEventListener('visibilitychange', engSync);
    if (reduced.addEventListener) reduced.addEventListener('change', function () { engSync(); paintEngine(); });
  }

  /* ---------- sizing ---------- */
  var pending = 0;
  function repaintAll() { pending = 0; layoutHero(); paintHero(); stills.forEach(paintStill); layoutEngine(); paintEngine(); }
  function queue() { if (!pending) pending = requestAnimationFrame(repaintAll); }
  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(queue);
    [heroCanvas, engCanvas, heroCopy].concat(stills).forEach(function (el) { if (el) ro.observe(el); });
  } else { window.addEventListener('resize', queue); }
  repaintAll();
  if (document.fonts && document.fonts.load) {
    document.fonts.load('13px "Geist Mono"').then(queue, function () {});
    document.fonts.load('500 13px "Geist Mono"').then(queue, function () {});
    if (document.fonts.ready) document.fonts.ready.then(queue);
  }
  sync(); engSync();

  /* ---------- header: takes the dark palette while it sits over the black closing band ---------- */
  var header = $('#header'), closing = $('.closing'), btn = $('#menuBtn'), menu = $('#menu');
  function headerTone() {
    var over = false;
    if (closing && menu.hidden) { var r = closing.getBoundingClientRect(); over = r.top < 72 && r.bottom > 34; }
    header.classList.toggle('dark', over);
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () { ticking = false; headerTone(); });
  }, { passive: true });

  /* ---------- tone switch (review tool). Persists across pages. ---------- */
  var toneBtns = $$('[data-set-tone]');
  function setTone(t, save) {
    if (TONES.indexOf(t) < 0) t = 'mono';
    root.setAttribute('data-tone', t);
    toneBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-set-tone') === t)); });
    if (save) {
      try { localStorage.setItem('oscilla-tone', t); } catch (e) {}
      if (history.replaceState) { var u = new URL(location.href); u.searchParams.set('tone', t); history.replaceState(null, '', u); }
    }
    heroLut = heroCanvas ? lutFor(heroCanvas) : null;
    paintHero(); stills.forEach(paintStill); layoutEngine(); paintEngine(); headerTone();
  }
  toneBtns.forEach(function (b) { b.addEventListener('click', function () { setTone(b.getAttribute('data-set-tone'), true); }); });
  setTone(root.getAttribute('data-tone') || 'mono', false);

  /* ---------- mobile menu sheet ---------- */
  function setMenu(open) {
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? 'Close' : 'Menu';
    root.classList.toggle('locked', open); headerTone();
  }
  btn.addEventListener('click', function () { setMenu(menu.hidden); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); btn.focus(); } });
  window.matchMedia('(min-width: 901px)').addEventListener('change', function (e) { if (e.matches && !menu.hidden) setMenu(false); });

  /* ---------- inside the apps: index follows scroll position ---------- */
  var idx = $$('.apps-index a');
  if (idx.length && 'IntersectionObserver' in window) {
    var seen = {};
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
      var cur = null;
      idx.forEach(function (a) { var id = a.getAttribute('href').slice(1); if (!cur && seen[id]) cur = id; });
      if (!cur) return;
      idx.forEach(function (a) {
        var on = a.getAttribute('href').slice(1) === cur;
        if (on) { a.setAttribute('aria-current', 'true'); if (a.parentNode.scrollWidth > a.parentNode.clientWidth) a.parentNode.scrollTo({ left: a.offsetLeft - 20, behavior: reduced.matches ? 'auto' : 'smooth' }); }
        else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-35% 0px -45% 0px' });
    idx.forEach(function (a) { var t = document.getElementById(a.getAttribute('href').slice(1)); if (t) io.observe(t); });
  }

  /* ---------- drawn demos: they respond to clicks only, nothing types or plays by itself ---------- */
  function group(sel, fn) {
    $$(sel).forEach(function (box) {
      var bs = $$('button[data-v]', box);
      bs.forEach(function (b) {
        b.addEventListener('click', function () {
          bs.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
          fn(box, b);
        });
      });
    });
  }
  // chat: a canned question and a canned answer
  $$('[data-chat]').forEach(function (chat) {
    var body = $('.chat-body', chat), home = body.innerHTML;
    chat.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-reset')) { body.innerHTML = home; return; }
      if (!b.hasAttribute('data-a')) return;
      body.innerHTML = '';
      var me = document.createElement('div'); me.className = 'bub me'; me.textContent = b.textContent;
      var ai = document.createElement('div'); ai.className = 'bub ai'; ai.textContent = b.getAttribute('data-a');
      var again = document.createElement('button'); again.type = 'button'; again.setAttribute('data-reset', ''); again.textContent = 'New chat'; again.style.alignSelf = 'flex-start';
      body.appendChild(me); body.appendChild(ai); body.appendChild(again);
    });
  });
  // workspace: Assistants / Projects / Memory
  $$('[data-work]').forEach(function (w) {
    var tabs = $$('[data-tab]', w), lists = $$('[data-list]', w), title = $('[data-title]', w);
    function show(name) {
      tabs.forEach(function (t) { t.setAttribute('aria-pressed', String(t.getAttribute('data-tab') === name)); });
      lists.forEach(function (l) { l.hidden = l.getAttribute('data-list') !== name; });
      var first = $('[data-list="' + name + '"] button', w); if (first) pick(first);
    }
    function pick(b) {
      $$('[data-list] button', w).forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      title.textContent = b.textContent;
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-tab')); }); });
    $$('[data-list] button', w).forEach(function (b) { b.addEventListener('click', function () { pick(b); }); });
  });
  // bridge: the model picked on the Mac is the one the phone shows
  group('[data-bridge]', function (box, b) { $('[data-out]', box).textContent = b.getAttribute('data-v'); });
  // library: selectable rows
  group('[data-lib]', function (box, b) { $('[data-out]', box).textContent = 'Selected: ' + b.getAttribute('data-v'); });
})();
