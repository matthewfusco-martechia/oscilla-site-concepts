/* Oscilla — Direction F, "Waveform"
   0. Theme: dark by default, light on request.
   1. Mobile menu.
   2. One continuous line, built from the layout and revealed by scroll.
   3. The line is narrated: captions in the markup are pinned to it as it is drawn. */
(function () {
  'use strict';
  var root = document.documentElement;

  /* ---------- 0. Theme ---------- */
  var THEME_KEY = 'oscilla-theme';
  function setTheme(t, save) {
    t = t === 'light' ? 'light' : 'dark';
    root.setAttribute('data-theme', t);
    if (save) { try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* private mode */ } }
    [].forEach.call(document.querySelectorAll('[data-theme-set]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-set') === t));
    });
    var label = 'Switch to ' + (t === 'dark' ? 'light' : 'dark') + ' theme';
    [].forEach.call(document.querySelectorAll('[data-theme-toggle]'), function (b) {
      b.setAttribute('aria-label', label); b.title = label;
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-theme-set], [data-theme-toggle]');
    if (!b) return;
    setTheme(b.hasAttribute('data-theme-set') ? b.getAttribute('data-theme-set')
      : (root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'), true);
  });
  setTheme(root.getAttribute('data-theme'), false);

  /* ---------- 1. Menu ---------- */
  var sheet = document.getElementById('menu');
  var openBtn = document.querySelector('[data-menu-open]');
  var closeBtn = document.querySelector('[data-menu-close]');
  function setMenu(open) {
    if (!sheet) return;
    sheet.hidden = !open;
    openBtn.setAttribute('aria-expanded', String(open));
    document.documentElement.style.overflow = open ? 'hidden' : '';
    (open ? closeBtn : openBtn).focus();
  }
  if (sheet && openBtn && closeBtn) {
    openBtn.addEventListener('click', function () { setMenu(true); });
    closeBtn.addEventListener('click', function () { setMenu(false); });
    sheet.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) setMenu(false); });
    window.matchMedia('(min-width: 861px)').addEventListener('change', function (e) { if (e.matches && !sheet.hidden) setMenu(false); });
  }

  /* ---------- 2. Waveform ---------- */
  var NS = 'http://www.w3.org/2000/svg';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var K = 0.3642;                     // cubic handle length that best fits a sine half-period
  var BITS = '0110100111010010110100111001011010';
  var GAP = 34, LH = 18;              // dot-to-caption distance; caption line height

  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'wave');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  function lg(id, stops) {
    return '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1">' + stops + '</linearGradient>';
  }
  svg.innerHTML = '<defs>' +
    lg('wave-ink', '<stop class="s-line" offset="1"/><stop class="s-band" offset="1"/>') +
    lg('wave-glow-ink', '<stop class="s-line" offset="1"/><stop class="s-line" offset="1" stop-opacity="0"/>') +
    lg('wave-ghost-ink', '<stop class="s-line" offset="0" stop-opacity=".8"/><stop class="s-line" offset="1" stop-opacity="0"/>') +
    lg('wave-limit-ink', '<stop class="s-muted" offset="0" stop-opacity="0"/><stop class="s-muted" offset=".1"/><stop class="s-muted" offset=".8"/><stop class="s-muted" offset="1" stop-opacity="0"/>') +
    lg('wave-heavy-ink', '<stop class="s-line" offset="0"/><stop class="s-line" offset="1" stop-opacity="0"/>') +
    lg('wave-fade-ink', '<stop class="s-band-bg" offset="0" stop-opacity="0"/><stop class="s-band-bg" offset="1"/>') +
    '<clipPath id="wave-reach"><rect x="0" y="0" width="0" height="0"/></clipPath></defs>' +
    '<g clip-path="url(#wave-reach)"></g><g class="wave-glow"></g><g></g><g></g><g></g>';
  document.body.insertBefore(svg, document.body.firstChild);
  var G = svg.querySelectorAll('g');
  var gExtras = G[0], gGlow = G[1], gLines = G[2], gCovers = G[3], gMarks = G[4];
  var reachRect = svg.querySelector('clipPath rect');
  function grad(id) { return svg.querySelector('#' + id); }
  function setGrad(id, x1, y1, x2, y2) {
    var g = grad(id);
    g.setAttribute('x1', r(x1)); g.setAttribute('y1', r(y1)); g.setAttribute('x2', r(x2)); g.setAttribute('y2', r(y2));
    return g.querySelectorAll('stop');
  }
  function mk(tag, cls, parent) {
    var e = document.createElementNS(NS, tag);
    e.setAttribute('class', cls);
    parent.appendChild(e);
    return e;
  }
  function clear(g) { while (g.firstChild) g.removeChild(g.firstChild); }

  var probe = document.createElement('div');
  probe.className = 'wrap grid wave-probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.appendChild(document.createElement('div'));
  document.body.insertBefore(probe, svg.nextSibling);

  var notes = [].map.call(document.querySelectorAll('.note'), function (el) {
    return { el: el, on: false, ry: 0, marks: [] };
  });
  root.classList.add('wave-on');

  var lines = [];      // { el, glow, len, n, ys, cur }
  var built = false;
  var docH = 0;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function r(n) { return Math.round(n * 100) / 100; }

  function build() {
    var W = root.clientWidth;
    var sy = window.scrollY;
    var gutter = getComputedStyle(root).getPropertyValue('--wave-mode').trim() === 'gutter';
    notes.forEach(function (nt) { nt.el.style.cssText = ''; });

    var H = Math.ceil(document.body.getBoundingClientRect().height);
    docH = H;
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    reachRect.setAttribute('width', W);

    var pr = probe.firstChild.getBoundingClientRect();
    var LW = pr.width, CX = pr.left + LW / 2;

    var P = gutter ? {
      calmA: LW * 0.30, calmH: 120, sweepA: LW * 0.46, sweepH: 150, sweepOff: 0,
      burstA: LW * 0.5, burstH0: 16, burstH1: 4.5, cap: 220, inset: 12,
      pulseA: LW * 0.5, unit: 13, pad: 22,
      splitD: LW * 0.6, splitA: LW * 0.11, splitH: 34,
      lim: LW * 0.36, narrowA: LW * 0.2, narrowH: 24,
      blur: 36, turn: 22, top: 20
    } : {
      calmA: LW * 0.30, calmH: 250, sweepA: LW * 0.56, sweepH: 300, sweepOff: LW * 0.04,
      burstA: LW * 0.40, burstH0: 30, burstH1: 7, cap: 320, inset: 20,
      pulseA: Math.min(76, LW * 0.16), unit: 19, pad: 30,
      splitD: LW * 0.30, splitA: LW * 0.075, splitH: 46,
      lim: LW * 0.115, narrowA: LW * 0.09, narrowH: 52,
      blur: 70, turn: 96, top: 36
    };

    /* Sections declare the character of the line beside them. */
    var segs = [].map.call(document.querySelectorAll('[data-wave]'), function (el) {
      var b = el.getBoundingClientRect();
      var s = { el: el, type: el.dataset.wave, style: el.dataset.waveStyle || '', y0: b.top + sy, y1: b.bottom + sy };
      if (s.type === 'burst') { s.a = s.y0 + P.inset; s.b = Math.min(s.y1 - P.inset, s.a + P.cap); }
      if (s.type === 'pulse') {
        var span = s.y1 - s.y0 - 2 * P.pad;
        if (el.dataset.waveCap) span = Math.min(span, +el.dataset.waveCap * (gutter ? 0.7 : 1));
        var n = Math.max(4, Math.round(span / P.unit));
        s.a = s.y0 + P.pad; s.n = n; s.u = span / n; s.b = s.a + n * s.u;
      }
      if (s.type === 'flat') {
        var e = el.querySelector('[data-wave-end]');
        var eb = e.getBoundingClientRect();
        s.end = eb.top + sy + 0.5; s.endX = eb.left;
      }
      return s;
    }).sort(function (a, b) { return a.y0 - b.y0; });
    var pulses = segs.filter(function (s) { return s.type === 'pulse'; });
    var hero = segs.filter(function (s) { return s.type === 'sweep'; })[0];
    var flat = segs.filter(function (s) { return s.type === 'flat'; })[0];
    var narrow = segs.filter(function (s) { return s.type === 'narrow'; })[0];
    /* Anything inside the narrow region has to stay between its limit lines. */
    segs.forEach(function (s) { if (narrow && s !== narrow && s.y0 >= narrow.y0 && s.y1 <= narrow.y1) s.lim = true; });

    function raw(y) {
      var i, s = null, t, env;
      for (i = 0; i < pulses.length; i++) {
        if (y > pulses[i].a - P.blur - 2 && y < pulses[i].b + P.blur + 2) return [0, P.calmH * 0.4, -P.pulseA / 2];
      }
      for (i = 0; i < segs.length; i++) if (y >= segs[i].y0 && y < segs[i].y1) s = segs[i];   // innermost wins
      if (s) {
        if (s.type === 'sweep') return [P.sweepA, P.sweepH, P.sweepOff];
        if (s.type === 'narrow') return [P.narrowA, P.narrowH, 0];
        if (s.type === 'burst' && y >= s.a && y <= s.b) {
          t = (y - s.a) / (s.b - s.a);
          env = Math.pow(Math.sin(Math.PI * t), 2);
          return [P.calmA * 0.03 + (s.lim ? P.narrowA * 0.97 : P.burstA) * env, lerp(P.burstH0, P.burstH1, Math.sqrt(env)), 0];
        }
        if (s.type === 'burst') return [P.calmA * 0.03, P.burstH0, 0];
        if (s.type === 'split') return [P.splitA, P.splitH, -P.splitD / 2];
        if (s.type === 'flat') {
          t = Math.min(1, (y - s.y0) / Math.max(1, s.end - P.turn - s.y0));
          return [P.calmA * Math.exp(-3 * t) * (1 - t), lerp(P.calmH * 0.46, P.calmH * 0.3, t), 0];
        }
      }
      return [P.calmA * (0.84 + 0.16 * Math.sin(y / 410)), P.calmH, 0];
    }
    /* Triangular blur so every change of character is a transition, not a cut. */
    function blurred(fn, y) {
      var a = 0, h = 0, o = 0, wsum = 0, i, w, v;
      for (i = -4; i <= 4; i++) {
        w = 5 - Math.abs(i);
        v = fn(y + i * P.blur / 4);
        a += v[0] * w; h += v[1] * w; o += v[2] * w; wsum += w;
      }
      return [a / wsum, h / wsum, o / wsum];
    }
    function at(y) { return blurred(raw, y); }

    /* March down the page integrating phase; drop a node at every peak. */
    var yS = (hero ? hero.y0 : 96) + P.top;
    var yStop = flat ? flat.end - P.turn : H - 24;
    var items = [];
    var covers = [];     // { d, cls }
    var dashed = [];     // unfinished stretches, drawn as their own dashed paths
    var y = yS, phase = 0, next = Math.PI / 2, side = -1, v, dphi, f, yp, pz, i;
    var lowX = CX - P.pulseA / 2, highX = CX + P.pulseA / 2;

    while (y < yStop) {
      pz = null;
      for (i = 0; i < pulses.length; i++) if (!pulses[i].done && y >= pulses[i].a) { pz = pulses[i]; break; }
      if (pz) {
        items.push({ x: lowX, y: pz.a });
        var d = '', level = 0, bit;
        for (i = 0; i < pz.n; i++) {
          bit = (i === 0 || i === pz.n - 1) ? 0 : +BITS[i % BITS.length];
          if (bit !== level) { d += 'H' + r(bit ? highX : lowX); level = bit; }
          d += 'V' + r(pz.a + (i + 1) * pz.u);
        }
        if (pz.style === 'dashed') {
          /* The solid line lifts off here and lands at the far end; the stretch between is dashed. */
          dashed.push('M' + r(lowX) + ',' + r(pz.a) + d);
          d = 'M' + r(lowX) + ',' + r(pz.b);
        }
        items.push({ raw: d, x: lowX, y: pz.b });
        pz.done = true; y = pz.b; phase = 0; next = Math.PI / 2; side = -1;
        continue;
      }
      v = at(y);
      dphi = Math.PI / Math.max(3, v[1]);
      if (phase + dphi >= next) {
        f = (next - phase) / dphi;
        yp = y + f;
        v = at(yp);
        if (yp < yStop - 2) items.push({ x: CX + v[2] + side * v[0], y: yp });
        side = -side; next += Math.PI;
      }
      phase += dphi; y += 1;
    }
    pulses.forEach(function (p) { p.done = false; });

    /* Assemble: sine-fit cubics between peaks, so the curve is smooth by construction. */
    function curve(p, q) {
      var dy = (q.y - p.y) * K;
      return 'C' + r(p.x) + ',' + r(p.y + dy) + ' ' + r(q.x) + ',' + r(q.y - dy) + ' ' + r(q.x) + ',' + r(q.y);
    }
    var nodes = items.filter(function (it) { return !it.raw; });
    var first = items[0];
    var sx = W + 24;
    var dMain = 'M' + sx + ',' + r(yS) +
      'C' + r(lerp(sx, first.x, 0.5)) + ',' + r(yS) + ' ' + r(first.x) + ',' + r(lerp(first.y, yS, 0.58)) + ' ' + r(first.x) + ',' + r(first.y);
    var prev = first;
    var dHeavy = null, heavyEnd = 0;
    for (i = 1; i < items.length; i++) {
      /* A heavy hero: the same stroke again, thicker, tapering out as the section ends. */
      if (hero && hero.el.dataset.waveWeight === 'heavy' && dHeavy === null && items[i].y > hero.y1) { dHeavy = dMain; heavyEnd = prev.y; }
      dMain += items[i].raw ? items[i].raw : curve(prev, items[i]);
      prev = items[i];
    }
    if (flat) {
      var end = { x: CX, y: yStop };
      dMain += curve(prev, end);
      var T = P.turn;
      var dTurn = 'C' + r(CX) + ',' + r(yStop + T * 0.56) + ' ' + r(CX - T * 0.44) + ',' + r(flat.end) + ' ' + r(CX - T) + ',' + r(flat.end);
      dMain += dTurn + 'H' + r(flat.endX);
      /* An unfinished ending: the last stretch breaks into dots and fades. */
      if (flat.style === 'dotted') {
        covers.push({ d: 'M' + r(CX) + ',' + r(yStop) + dTurn + 'H' + r(flat.endX), cls: 'wave-cover' });
        covers.push({ d: 'M' + r(CX - T) + ',' + r(flat.end) + 'H' + r(flat.endX - 2), cls: 'wave-fade' });
        setGrad('wave-fade-ink', CX - T, 0, lerp(CX - T, flat.endX, 0.92), 0);
      }
    }

    /* Split: a second line leaves the first, runs phase-locked beside it, and returns. */
    var defs = [{ d: dMain, cls: 'wave-line', glow: true, pin: true }];
    segs.forEach(function (s) {
      if (s.type !== 'split') return;
      var inside = [], i0 = -1, i1 = -1;
      nodes.forEach(function (nd, idx) {
        if (nd.y >= s.y0 && nd.y <= s.y1) { if (i0 < 0) i0 = idx; i1 = idx; inside.push(nd); }
      });
      if (inside.length < 4 || i0 < 1 || i1 > nodes.length - 2) return;
      var a = nodes[i0 - 1], z = nodes[i1 + 1];
      var ramp = Math.min(P.splitH * 3, (s.y1 - s.y0) * 0.3);
      var d = 'M' + r(a.x) + ',' + r(a.y), p = a;
      inside.forEach(function (nd) {
        var e = Math.min(1, Math.max(0, Math.min(nd.y - a.y, z.y - nd.y) / ramp));
        e = e * e * (3 - 2 * e);
        var q = { x: nd.x + P.splitD * e, y: nd.y };
        d += curve(p, q); p = q;
      });
      d += curve(p, z);
      defs.push({ d: d, cls: 'wave-line', glow: true, pin: true });
    });
    dashed.forEach(function (d) { defs.push({ d: d, cls: 'wave-line wave-line--dashed', glow: true, pin: true, clip: true }); });
    if (dHeavy) {
      defs.push({ d: dHeavy, cls: 'wave-line wave-line--heavy' });
      setGrad('wave-heavy-ink', 0, heavyEnd - (gutter ? 150 : 300), 0, heavyEnd - 10);
    }

    /* Signal colour on the page, band colour in the closing band: one hard stop. */
    var stopAt = flat ? flat.y0 / H : 1;
    ['wave-ink', 'wave-glow-ink'].forEach(function (id) {
      var st = setGrad(id, 0, 0, 0, H);
      st[0].setAttribute('offset', stopAt);
      st[1].setAttribute('offset', stopAt);
    });

    clear(gExtras); clear(gGlow); clear(gLines); clear(gCovers); clear(gMarks);
    lines = defs.map(function (def, idx) {
      /* Dashed lines cannot be revealed by dash offset, so they sit in the group clipped to the reach. */
      var ln = { cur: lines[idx] ? lines[idx].cur : 0, pin: !!def.pin, clip: !!def.clip, glow: null };
      if (def.glow) {
        ln.glow = mk('path', def.clip ? 'wave-glow-dashed' : 'wave-glow-outer', def.clip ? gExtras : gGlow);
        ln.glow2 = mk('path', def.clip ? 'wave-glow-dashed wave-glow-dashed--inner' : 'wave-glow-inner', def.clip ? gExtras : gGlow);
      }
      ln.el = mk('path', def.cls, def.clip ? gExtras : gLines);
      ln.el.setAttribute('d', def.d);
      if (ln.glow) { ln.glow.setAttribute('d', def.d); ln.glow2.setAttribute('d', def.d); }
      var len = ln.el.getTotalLength();
      var n = Math.max(2, Math.ceil(len / 6));
      var ys = new Float32Array(n + 1), xs = new Float32Array(n + 1), py = new Float32Array(n + 1), m = -1e9, j, pt;
      for (j = 0; j <= n; j++) { pt = ln.el.getPointAtLength(len * j / n); m = Math.max(m, pt.y); ys[j] = m; xs[j] = pt.x; py[j] = pt.y; }
      ln.len = len; ln.n = n; ln.ys = ys; ln.xs = xs; ln.py = py;
      if (built && !reduce.matches) paint(ln);
      return ln;
    });
    var main = lines[0];

    covers.forEach(function (c) { mk('path', c.cls, gCovers).setAttribute('d', c.d); });

    /* ---------- 3. The story ---------- */

    /* Everything drawn so far, bucketed by y, so captions can be kept clear of it. */
    var buckets = {};
    function addPt(x, y, owner) { var k = (y / 48) | 0; (buckets[k] || (buckets[k] = [])).push(x, y, owner); }
    function hits(x0, y0, x1, y1, skip, skipLimits) {
      var k, b, j;
      for (k = (y0 / 48) | 0; k <= ((y1 / 48) | 0); k++) {
        b = buckets[k];
        if (!b) continue;
        for (j = 0; j < b.length; j += 3) {
          if (b[j + 2] === skip || (skipLimits && b[j + 2] === -2)) continue;
          if (b[j] >= x0 && b[j] <= x1 && b[j + 1] >= y0 && b[j + 1] <= y1) return true;
        }
      }
      return false;
    }
    var pins = [];
    lines.forEach(function (ln, idx) {
      if (!ln.pin) return;
      pins.push(idx);
      for (var j = 0; j <= ln.n; j++) addPt(ln.xs[j], ln.py[j], idx);
    });

    /* The exact point where a line crosses a given y. */
    function pointAtY(ln, y) {
      if (ln.ys[0] > y || ln.ys[ln.n] < y) return null;
      var lo = 0, hi = ln.n, mid, a, b, k, p;
      while (hi - lo > 1) { mid = (lo + hi) >> 1; if (ln.ys[mid] < y) lo = mid; else hi = mid; }
      a = ln.len * lo / ln.n; b = ln.len * hi / ln.n;
      for (k = 0; k < 9; k++) { mid = (a + b) / 2; if (ln.el.getPointAtLength(mid).y < y) a = mid; else b = mid; }
      p = ln.el.getPointAtLength(b);
      if (Math.abs(p.y - y) > 3) return null;     // a gap in the line
      return { x: p.x, y: p.y, l: b };
    }

    /* Limit lines: two faint dashed rails that funnel in and hold the wave between them. */
    if (narrow) {
      var pre = raw(narrow.y0 - 1), room = P.lim - P.narrowA, shift = 0, tries;
      var limTop = narrow.y0 - P.blur * 1.25, limBot = narrow.y1 - P.blur;
      var limAt = function (yy) {
        var t = Math.min(1, Math.max(0, (yy - limTop - shift) / (P.blur * 2.6)));
        t = t * t * (3 - 2 * t);
        return [lerp(pre[0] + room, P.lim, t), 0, lerp(pre[2], 0, t)];
      };
      var inside = function (nd) {
        if (nd.y < limTop || nd.y > narrow.y0 + P.blur * 4) return true;
        var q = limAt(nd.y);
        return Math.abs(nd.x - CX - q[2]) + room * 0.6 <= q[0];
      };
      /* One smooth funnel; slide it down until every peak of the wave is inside it. */
      for (tries = 0; tries < 16 && !nodes.every(inside); tries++) shift += P.blur * 0.12;
      var dl = '', dr = '', lv, ly;
      for (ly = limTop; ly <= limBot; ly += 6) {
        lv = limAt(ly);
        dl += (dl ? 'L' : 'M') + r(CX + lv[2] - lv[0]) + ',' + r(ly);
        dr += (dr ? 'L' : 'M') + r(CX + lv[2] + lv[0]) + ',' + r(ly);
        addPt(CX + lv[2] - lv[0], ly, -2); addPt(CX + lv[2] + lv[0], ly, -2);
      }
      mk('path', 'wave-limit', gExtras).setAttribute('d', dl);
      mk('path', 'wave-limit', gExtras).setAttribute('d', dr);
      var lst = setGrad('wave-limit-ink', 0, limTop, 0, limBot), span = limBot - limTop;
      lst[1].setAttribute('offset', r(Math.min(0.4, P.blur * 1.1 / span)));
      lst[2].setAttribute('offset', r(Math.max(0.6, 1 - P.blur * 2.4 / span)));
    }

    /* Ghost branch: the route the request does not take. It leaves on the line's own
       tangent, levels out, and fades before it reaches the edge of the page. */
    var ghostNote = notes.filter(function (nt) { return nt.el.dataset.note === 'ghost'; })[0];
    var ghost = null;
    if (ghostNote && nodes.length > 2) {
      var gy = (nodes[0].y + nodes[1].y) / 2;
      if (gutter) { var gb = ghostNote.el.getBoundingClientRect(); gy = gb.top + sy + LH / 2; }
      var B = pointAtY(main, gy);
      if (B) {
        var t0 = main.el.getPointAtLength(B.l - 1.5), t1 = main.el.getPointAtLength(B.l + 1.5);
        var tx = t1.x - t0.x, ty = t1.y - t0.y, tl = Math.sqrt(tx * tx + ty * ty) || 1;
        tx /= tl; ty /= tl;
        if (tx < 0.12) { tx = 0.12; ty = 0.993; }
        var ex = W + 18, d1 = (ex - B.x) * 0.3;
        var c1x = B.x + tx * d1, c1y = B.y + ty * d1, ey = c1y;
        var gEl = mk('path', 'wave-ghost', gExtras);
        gEl.setAttribute('d', 'M' + r(B.x) + ',' + r(B.y) + 'C' + r(c1x) + ',' + r(c1y) + ' ' + r(ex - d1) + ',' + r(ey) + ' ' + r(ex) + ',' + r(ey));
        setGrad('wave-ghost-ink', lerp(B.x, W, gutter ? 0 : 0.2), 0, W - 4, 0);
        var gl = gEl.getTotalLength(), gp;
        for (i = 0; i <= gl; i += 6) { gp = gEl.getPointAtLength(i); addPt(gp.x, gp.y, -1); }
        ghost = { el: gEl, len: gl, B: B };
      }
    }

    /* Headline lines are the only text that reaches into the wave column. */
    var blocks = [];
    function blocked(x0, y0, x1, y1) {
      for (var j = 0; j < blocks.length; j++) {
        if (x0 < blocks[j].x1 && x1 > blocks[j].x0 && y0 < blocks[j].y1 && y1 > blocks[j].y0) return true;
      }
      return false;
    }
    if (!gutter) [].forEach.call(document.querySelectorAll('.display'), function (el) {
      var rg = document.createRange();
      rg.selectNodeContents(el);
      [].forEach.call(rg.getClientRects(), function (b) {
        blocks.push({ x0: b.left - 20, y0: b.top + sy - 8, x1: b.right + 20, y1: b.bottom + sy + 8 });
      });
    });

    function mark(nt, dot, lead, band, hollow) {
      var on = nt.on ? ' is-on' : '', l, c;
      nt.marks = [];
      nt.ry = dot.y;
      if (lead && (Math.abs(lead[2] - lead[0]) + Math.abs(lead[3] - lead[1])) > 3) {
        l = mk('line', 'wave-leader' + (band ? ' wave-leader--band' : '') + on, gMarks);
        l.setAttribute('x1', r(lead[0])); l.setAttribute('y1', r(lead[1])); l.setAttribute('x2', r(lead[2])); l.setAttribute('y2', r(lead[3]));
        nt.marks.push(l);
      }
      c = mk('circle', 'wave-dot' + (band ? ' wave-dot--band' : '') + (hollow ? ' wave-dot--ghost' : '') + on, gMarks);
      c.setAttribute('cx', r(dot.x)); c.setAttribute('cy', r(dot.y)); c.setAttribute('r', gutter ? 2.25 : 2.5);
      nt.marks.push(c);
    }

    /* Find the nearest place along the line where a caption sits beside it and touches nothing. */
    function solve(w, h, r0, r1, pref, order, strict) {
      var minX = pr.left, maxX = W - 14, step, k, yy, li, p, d, dir, bx, top, span;
      if (r1 < r0) r1 = r0;
      pref = Math.min(r1, Math.max(r0, pref));
      span = Math.max(pref - r0, r1 - pref);
      for (step = 0; step <= span; step += 3) {
        for (k = 0; k < (step ? 2 : 1); k++) {
          yy = pref + (k ? -step : step);
          if (yy < r0 || yy > r1) continue;
          for (li = 0; li < order.length; li++) {
            p = pointAtY(lines[order[li]], yy);
            if (!p) continue;
            top = p.y - LH / 2;
            for (d = 0; d < 2; d++) {
              dir = (p.x > CX ? -1 : 1) * (d ? -1 : 1);
              bx = dir > 0 ? p.x + GAP : p.x - GAP - w;
              if (bx < minX || bx + w > maxX) continue;
              if (hits(bx - 8, top - 6, bx + w + 8, top + h + 6, null, false)) continue;
              if (hits(Math.min(p.x + dir * 7, p.x + dir * GAP), p.y - 5, Math.max(p.x + dir * 7, p.x + dir * GAP), p.y + 5, order[li], true)) continue;
              if (blocked(bx - 8, top - 6, bx + w + 8, top + h + 6)) continue;
              return { p: p, dir: dir, x: bx, y: top };
            }
          }
        }
      }
      if (strict) return null;
      p = pointAtY(main, pref) || { x: CX, y: pref };
      dir = p.x + GAP + w <= maxX ? 1 : -1;
      return { p: p, dir: dir, x: dir > 0 ? p.x + GAP : Math.max(minX, p.x - GAP - w), y: p.y - LH / 2 };
    }

    notes.forEach(function (nt) {
      var el = nt.el, kind = el.dataset.note || '';
      var host = el.closest('[data-wave]');
      var s = segs.filter(function (sg) { return sg.el === host; })[0];
      var band = !!(s && s.type === 'flat');
      var b, p, w, h, box, lead, dot, hollow = false, align = 'left';

      if (gutter) {
        /* Narrow screens: the caption is an ordinary right-aligned line in the flow.
           Only the dot and the leader are placed, where the line passes it. */
        b = el.getBoundingClientRect();
        p = pointAtY(main, b.top + sy + LH / 2);
        if (!p) { nt.ry = b.top + sy; nt.marks = []; return; }
        mark(nt, p, [b.right + 6, p.y, p.x - 6, p.y], band, false);
        return;
      }
      if (!s) return;

      /* Wide screens: the caption is lifted out of the flow and pinned in the wave column. */
      var rg = document.createRange();
      rg.selectNodeContents(el);
      w = Math.ceil(rg.getBoundingClientRect().width) + 1;
      el.style.width = w + 'px';
      h = el.offsetHeight;

      if (kind === 'entry') {
        /* Where the line comes onto the page: caption hangs under it, flush with the margin. */
        var target = Math.min(pr.left + LW - 3, W - 24), la = 0, lb = lengthAbove(main, first.y), lm;
        for (i = 0; i < 14; i++) { lm = (la + lb) / 2; if (main.el.getPointAtLength(lm).x > target) la = lm; else lb = lm; }
        dot = main.el.getPointAtLength(lb);
        box = { x: dot.x + 3 - w, y: dot.y + 24 };
        lead = [dot.x, dot.y + 6, dot.x, dot.y + 19];
        if (blocked(box.x, box.y, box.x + w, box.y + h)) {
          box.y = dot.y - 24 - h;
          lead = [dot.x, dot.y - 6, dot.x, dot.y - 19];
        }
        align = 'right';
      } else if (kind === 'ghost' && ghost) {
        dot = ghost.el.getPointAtLength(ghost.len * 0.38);
        box = { x: Math.min(dot.x - 1, W - 14 - w), y: dot.y - 24 - h };
        lead = [dot.x, dot.y - 6, dot.x, dot.y - 19];
        hollow = true;
      } else {
        var r0 = s.y0 + 8, r1 = Math.min(s.y1 - h - 8, s.y0 + 420), pref = Math.min(s.y0 + 64, (r0 + r1) / 2), inner;
        if (s.type === 'sweep' && nodes.length > 2) { pref = nodes[1].y; r0 = pref - 70; r1 = pref + 70; }
        if (s.type === 'pulse') { r0 = s.a + s.u * 0.5; r1 = s.b - h; pref = s.a + s.u * 2.5; }
        if (s.type === 'burst') { r0 = s.y0 - 16; r1 = s.b + 24; pref = s.lim ? (s.a + s.b) / 2 - h / 2 : s.a - 8; }
        if (s.type === 'split') pref = s.y0 + Math.min(120, (s.y1 - s.y0) * 0.3);
        if (s.type === 'narrow') {
          inner = segs.filter(function (sg) { return sg.lim; })[0];
          r0 = s.y0 + 4; r1 = (inner ? inner.y0 : s.y0 + 300) - h - 4; pref = s.y0 + P.blur + 16;
        }
        if (s.type === 'flat') { r0 = s.y0 + 24; r1 = s.end - P.turn - h - 4; pref = s.end - P.turn - 56; }
        /* Beside a split, annotate the line that left, not the one that stayed. */
        var sol = (s.type === 'split' && pins.length > 1 && solve(w, h, r0, r1, pref, pins.slice(1), true)) || solve(w, h, r0, r1, pref, pins, false);
        dot = sol.p;
        box = { x: sol.x, y: sol.y };
        lead = [dot.x + sol.dir * 6, dot.y, dot.x + sol.dir * (GAP - 8), dot.y];
        align = sol.dir > 0 ? 'left' : 'right';
      }

      var op = el.offsetParent ? el.offsetParent.getBoundingClientRect() : { left: 0, top: -sy };
      el.style.left = r(box.x - op.left) + 'px';
      el.style.top = r(box.y - (op.top + sy)) + 'px';
      el.style.textAlign = align;
      blocks.push({ x0: box.x - 10, y0: box.y - 8, x1: box.x + w + 10, y1: box.y + h + 8 });
      mark(nt, dot, lead, band, hollow);
    });

    var again = built;
    built = true;
    apply(again);
  }

  /* How much of a line lies above a given y. */
  function lengthAbove(ln, y) {
    if (ln.ys[0] > y) return 0;
    if (ln.ys[ln.n] <= y) return ln.len;
    var lo = 0, hi = ln.n, mid;
    while (hi - lo > 1) { mid = (lo + hi) >> 1; if (ln.ys[mid] <= y) lo = mid; else hi = mid; }
    return ln.len * lo / ln.n;
  }

  /* Captions, dots and the secondary drawing all appear as the line reaches them. */
  function sync(reached) {
    reachRect.setAttribute('height', reached === Infinity ? docH : Math.max(0, r(reached)));
    notes.forEach(function (nt) {
      var on = reached >= nt.ry - 1;
      if (on === nt.on) return;
      nt.on = on;
      nt.el.classList.toggle('is-on', on);
      nt.marks.forEach(function (m) { m.classList.toggle('is-on', on); });
    });
  }

  var raf = 0, dog = 0, lastFrame = 0, lastT = 0, reachY = 0;
  function targetY() {
    var vh = window.innerHeight;
    var max = Math.max(1, docH - vh);
    var p = Math.min(1, Math.max(0, window.scrollY / max));
    return window.scrollY + vh * (0.8 + 0.26 * p * p * p);
  }
  function apply(snap) {
    if (!built) return;
    if (reduce.matches) {
      lines.forEach(function (ln) {
        ln.el.style.strokeDasharray = ''; ln.el.style.strokeDashoffset = ''; ln.cur = ln.len;
        if (ln.glow) [ln.glow, ln.glow2].forEach(function (g) { g.style.strokeDasharray = ''; g.style.strokeDashoffset = ''; });
      });
      sync(Infinity);
      return;
    }
    if (snap) {
      var y = targetY();
      lines.forEach(function (ln) { ln.cur = lengthAbove(ln, y); paint(ln); });
      reachY = y;
      sync(lines[0].cur >= lines[0].len - 0.5 ? Infinity : y);
    }
    if (!raf) raf = requestAnimationFrame(tick);
    /* If frames are not being delivered (hidden or throttled view), show the settled state. */
    clearTimeout(dog);
    if (!snap) dog = setTimeout(function () {
      if (raf && Date.now() - lastFrame > 260) { cancelAnimationFrame(raf); raf = 0; lastT = 0; apply(true); }
    }, 320);
  }
  function paint(ln) {
    if (ln.clip) return;
    var a = r(ln.len + 2) + ' ' + r(ln.len + 2), o = r(ln.len + 2 - ln.cur);
    ln.el.style.strokeDasharray = a;
    ln.el.style.strokeDashoffset = o;
    if (ln.glow) [ln.glow, ln.glow2].forEach(function (g) { g.style.strokeDasharray = a; g.style.strokeDashoffset = o; });
  }
  function tick(now) {
    raf = 0;
    lastFrame = Date.now();
    /* Time-based easing, so a slow frame rate catches up instead of lagging. */
    var dt = lastT ? Math.min(1000, now - lastT) : 16;
    lastT = now;
    var k = 1 - Math.exp(-dt / 110);
    if (reduce.matches) return;
    var y = targetY(), moving = false;
    var main = lines[0];
    var t = lengthAbove(main, y), dlt = t - main.cur;
    if (Math.abs(dlt) > 0.5) { main.cur += dlt * k; moving = true; } else main.cur = t;
    paint(main);
    /* Second lines never run ahead of the first: they follow the y it has reached. */
    var reached;
    if (main.cur >= main.len - 0.5) reached = Infinity;
    else if (moving) reached = reachY = main.ys[Math.max(0, Math.min(main.n, Math.floor(main.cur / main.len * main.n)))];
    else {
      /* Caught up. If the line is waiting at a gap (a dashed stretch), the reach runs on to the target. */
      if (Math.abs(y - reachY) > 0.5) { reachY += (y - reachY) * k; moving = true; } else reachY = y;
      reached = reachY;
    }
    for (var i = 1; i < lines.length; i++) { lines[i].cur = lengthAbove(lines[i], reached); paint(lines[i]); }
    sync(reached);
    if (moving) raf = requestAnimationFrame(tick); else lastT = 0;
  }

  /* Build only once the layout is final (web fonts in), and rebuild only when the layout really
     changed. Rebuilding mid-draw is what made the line jump on page changes. */
  var started = false, lastSig = '';
  function sig() {
    var s = root.clientWidth + ':' + Math.ceil(document.body.getBoundingClientRect().height);
    [].forEach.call(document.querySelectorAll('[data-wave]'), function (el) {
      var b = el.getBoundingClientRect();
      s += ':' + Math.round(b.top + window.scrollY) + ',' + Math.round(b.height);
    });
    return s;
  }
  function buildIfChanged(force) {
    if (!started) return;
    if (!force && sig() === lastSig) return;
    build();
    lastSig = sig();
  }
  function start() {
    if (started) return;
    started = true;
    buildIfChanged(true);
    requestAnimationFrame(function () { svg.classList.remove('is-waiting'); });
  }
  var timer = 0, timer2 = 0;
  function rebuild() {
    clearTimeout(timer); clearTimeout(timer2);
    timer = setTimeout(buildIfChanged, 80);
    timer2 = setTimeout(buildIfChanged, 450);   // once more after layout has settled
  }

  svg.classList.add('is-waiting');
  if (document.fonts && document.fonts.status !== 'loaded') {
    document.fonts.ready.then(start);
    setTimeout(start, 1500);                   // never wait longer than this
  } else start();
  window.addEventListener('load', function () { buildIfChanged(); });
  window.addEventListener('resize', rebuild);
  if ('ResizeObserver' in window) new ResizeObserver(rebuild).observe(document.body);
  window.addEventListener('scroll', function () { apply(false); }, { passive: true });
  reduce.addEventListener('change', function () { apply(true); });
})();

/* Prototype review control: typeface switcher (?font=key or the picker, saved in localStorage) */
(function () {
  var KEY = 'oscilla-font';
  var root = document.documentElement;
  var SANS_FALLBACK = '"Helvetica Neue", Arial, sans-serif';
  var SERIF_FALLBACK = '"Iowan Old Style", Georgia, serif';
  var FONTS = [
    { key: 'newsreader', label: 'Newsreader (serif)', css: null,
      head: '"Newsreader", ' + SERIF_FALLBACK, body: '"Hanken Grotesk", ' + SANS_FALLBACK },
    { key: 'fraunces', label: 'Fraunces (soft serif)', css: 'Fraunces:ital,opsz,wght@0,9..144,300..500;1,9..144,300..500',
      head: '"Fraunces", ' + SERIF_FALLBACK, body: '"Hanken Grotesk", ' + SANS_FALLBACK },
    { key: 'instrument', label: 'Instrument Serif (display serif)', css: 'Instrument+Serif:ital@0;1',
      head: '"Instrument Serif", ' + SERIF_FALLBACK, body: '"Hanken Grotesk", ' + SANS_FALLBACK },
    { key: 'source', label: 'Source Serif 4 (crisp serif)', css: 'Source+Serif+4:ital,opsz,wght@0,8..60,300..500;1,8..60,300..500',
      head: '"Source Serif 4", ' + SERIF_FALLBACK, body: '"Hanken Grotesk", ' + SANS_FALLBACK },
    { key: 'hanken', label: 'Hanken Grotesk (sans, OpenAI-like)', css: 'Hanken+Grotesk:ital,wght@0,300..500;1,300..500',
      head: '"Hanken Grotesk", ' + SANS_FALLBACK, body: '"Hanken Grotesk", ' + SANS_FALLBACK },
    { key: 'geist', label: 'Geist (sans, your current brand)', css: 'Geist:wght@300..500',
      head: '"Geist", ' + SANS_FALLBACK, body: '"Geist", ' + SANS_FALLBACK },
    { key: 'schibsted', label: 'Schibsted Grotesk (sans)', css: 'Schibsted+Grotesk:ital,wght@0,400..500;1,400..500',
      head: '"Schibsted Grotesk", ' + SANS_FALLBACK, body: '"Schibsted Grotesk", ' + SANS_FALLBACK }
  ];
  function find(k) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i].key === k) return FONTS[i]; return null; }
  function reflow() {
    var done = function () { window.dispatchEvent(new Event('resize')); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(done, 60); });
    setTimeout(done, 600);
  }
  function apply(f, save) {
    if (f.css && !document.getElementById('gf-' + f.key)) {
      var l = document.createElement('link');
      l.id = 'gf-' + f.key; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=' + f.css + '&display=swap';
      document.head.appendChild(l);
    }
    root.style.setProperty('--serif', f.head);
    root.style.setProperty('--sans', f.body);
    root.setAttribute('data-font', f.key);
    if (save) { try { localStorage.setItem(KEY, f.key); } catch (e) {} }
    if (document.fonts && document.fonts.load) {
      document.fonts.load('300 40px ' + f.head.split(',')[0]).then(reflow, reflow);
    } else { reflow(); }
  }
  var k = null;
  try { k = new URLSearchParams(location.search).get('font'); if (find(k)) localStorage.setItem(KEY, k); else k = localStorage.getItem(KEY); } catch (e) {}
  var current = find(k) || FONTS[0];
  if (current !== FONTS[0]) apply(current, false);

  var wrap = document.createElement('label');
  wrap.className = 'font-pick';
  wrap.appendChild(document.createTextNode('Prototype: typeface'));
  var sel = document.createElement('select');
  FONTS.forEach(function (f) {
    var o = document.createElement('option'); o.value = f.key; o.textContent = f.label;
    if (f === current) o.selected = true; sel.appendChild(o);
  });
  sel.addEventListener('change', function () { apply(find(sel.value), true); });
  wrap.appendChild(sel);
  document.body.appendChild(wrap);
})();

/* Prototype review control: line colour (?line=hex or the picker, saved in localStorage) */
(function () {
  var KEY = 'oscilla-line';
  var root = document.documentElement;
  var SWATCHES = [
    ['Ember', '#ff6a2b'], ['White', '#f2f2f0'], ['Amber', '#ffb020'], ['Red', '#ff3b30'],
    ['Pink', '#ff4fa3'], ['Violet', '#8b7bff'], ['Blue', '#4f8cff'], ['Cyan', '#2fd6d6'], ['Green', '#3ddc84']
  ];
  var valid = function (v) { return /^#[0-9a-f]{6}$/i.test(v || ''); };
  var bar = document.createElement('div');
  bar.className = 'line-pick'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Prototype: line colour');
  var label = document.createElement('span'); label.className = 'line-pick__label'; label.textContent = 'Line colour';
  bar.appendChild(label);
  var buttons = [];
  var custom = document.createElement('input');
  custom.type = 'color'; custom.setAttribute('aria-label', 'Custom line colour');
  function apply(hex, save) {
    if (hex) { root.style.setProperty('--line', hex); root.style.setProperty('--accent', hex); custom.value = hex; }
    else { root.style.removeProperty('--line'); root.style.removeProperty('--accent'); }
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(!!hex && b.dataset.hex === hex.toLowerCase())); });
    if (save) { try { hex ? localStorage.setItem(KEY, hex) : localStorage.removeItem(KEY); } catch (e) {} }
  }
  SWATCHES.forEach(function (s) {
    var b = document.createElement('button');
    b.type = 'button'; b.dataset.hex = s[1]; b.title = s[0]; b.setAttribute('aria-label', s[0]);
    b.style.setProperty('--sw', s[1]);
    b.addEventListener('click', function () { apply(s[1], true); });
    buttons.push(b); bar.appendChild(b);
  });
  custom.addEventListener('input', function () { apply(custom.value, true); });
  bar.appendChild(custom);
  var start = null;
  try {
    var q = new URLSearchParams(location.search).get('line');
    if (q && valid('#' + q.replace('#', ''))) start = '#' + q.replace('#', '');
    else if (valid(localStorage.getItem(KEY))) start = localStorage.getItem(KEY);
  } catch (e) {}
  custom.value = start || '#ff6a2b';
  apply(start, !!start);
  if (!start) buttons[0].setAttribute('aria-pressed', 'true');
  (document.body ? Promise.resolve() : new Promise(function (r) { document.addEventListener('DOMContentLoaded', r); })).then(function () { document.body.appendChild(bar); });
})();
