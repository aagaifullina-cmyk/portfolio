/* Plata case page: the zoomable user flow and the animated phone stories.
 *
 * The page (Plata.dc.html) renders empty containers; this file fills them and returns cleanup
 * functions. Screens are WebP exports of the Figma "Flow" section (402 x 874 pt, 2x), layered and
 * animated here with the Web Animations API; the particle effects are drawn on a <canvas>.
 *
 *   PlataCase.mountFlow(el)          -> cleanup()
 *   PlataCase.mountStory(el, 'entry' | 'amount' | 'qr' | 'share' | 'dead' | 'atm' | 'cancel' | 'cash' | 'post') -> cleanup()
 */
(function () {
  'use strict';
  var A = 'assets/plata-';
  var W = 402, H = 874;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------- helpers */
  function mk(tag, cls, css, parent) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (css) el.style.cssText = css;
    if (parent) parent.appendChild(el);
    return el;
  }
  function img(name, css, parent) {
    var el = mk('img', 'pl-img', css, parent);
    el.src = A + name + '.webp';
    el.alt = '';
    el.decoding = 'async';
    el.draggable = false;
    return el;
  }
  function loadImage(name) {
    return new Promise(function (res) {
      var i = new Image();
      i.onload = function () { res(i); };
      i.onerror = function () { res(null); };
      i.src = A + name + '.webp';
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function prog(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
  // easing functions
  function bez(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var t = x, i, cx, dx;
      for (i = 0; i < 6; i++) {
        cx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t - x;
        dx = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
        if (Math.abs(dx) < 1e-6) break;
        t = clamp(t - cx / dx, 0, 1);
      }
      return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
    };
  }
  var easeOut = bez(0, 0, 0.58, 1), easeIn = bez(0.42, 0, 1, 1), easeInOut = bez(0.42, 0, 0.58, 1);
  var easeQR = bez(0.45, 0, 0.15, 1);
  function rng(seed) {
    var s = (seed * 2654435761) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* A run is one pass of a story; stop() cancels every wait and animation that belongs to it. */
  function Run() { this.alive = true; this.anims = []; this.timers = []; }
  Run.prototype.wait = function (ms) {
    var self = this;
    return new Promise(function (res, rej) {
      if (!self.alive) return rej('stop');
      var id = setTimeout(function () { self.alive ? res() : rej('stop'); }, ms);
      self.timers.push(id);
    });
  };
  Run.prototype.anim = function (el, frames, ms, easing, delay) {
    if (!this.alive) return Promise.reject('stop');
    var a = el.animate(frames, { duration: ms, easing: easing || 'ease', delay: delay || 0, fill: 'forwards' });
    this.anims.push(a);
    var self = this;
    return a.finished.then(function () { if (!self.alive) throw 'stop'; }, function () { throw 'stop'; });
  };
  Run.prototype.stop = function () {
    this.alive = false;
    this.timers.forEach(clearTimeout);
    this.anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
  };

  /* --------------------------------------------------------------- phone */
  function buildPhone(box) {
    box.innerHTML = '';
    var phone = mk('div', 'pl-phone', '', box);
    mk('div', 'pl-phone-ring', '', phone);
    mk('div', 'pl-phone-bezel', '', phone);
    var screen = mk('div', 'pl-screen', '', phone);
    mk('div', 'pl-screen-edge', '', phone);
    mk('div', 'pl-island', '', phone);
    var stage = mk('div', 'pl-stage', '', screen);
    var ro = new ResizeObserver(function () { phone.style.setProperty('--ps', (box.offsetHeight / 978).toFixed(5)); });
    ro.observe(box);
    phone.style.setProperty('--ps', (box.offsetHeight / 978).toFixed(5));
    return { phone: phone, stage: stage, disconnect: function () { ro.disconnect(); } };
  }
  // the ATM touch screen: 540 x 960, scaled to the box height
  function buildAtm(box) {
    box.innerHTML = '';
    var atm = mk('div', 'pl-atm', '', box);
    var stage = mk('div', 'pl-atm-stage', '', atm);
    function fit() { atm.style.setProperty('--ps', (box.offsetHeight / 960).toFixed(5)); }
    var ro = new ResizeObserver(fit); ro.observe(box); fit();
    return { phone: atm, stage: stage, disconnect: function () { ro.disconnect(); } };
  }
  function layer(stage, css) { return mk('div', 'pl-layer', css || '', stage); }
  function set(el, props) { for (var k in props) el.style[k] = props[k]; }
  // the tap indicator: grows and fades like a finger press
  function tap(run, el, x, y) {
    set(el, { left: x + 'px', top: y + 'px' });
    return run.anim(el, [{ opacity: 0, transform: 'scale(.58)' }, { opacity: 1, transform: 'scale(1)' }], 120, 'ease-out')
      .then(function () { run.anim(el, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.25)' }], 320, 'ease-in').catch(function () {}); });
  }
  // a canvas the size of the screen, sharp at the current zoom
  function stageCanvas(parent) {
    var c = mk('canvas', 'pl-canvas', '', parent);
    var ctx = c.getContext('2d');
    function fit() {
      var r = c.getBoundingClientRect();
      var k = r.width ? r.width / W : 1;
      var dpr = Math.min(3, (window.devicePixelRatio || 1) * k);
      var w = Math.round(W * dpr), h = Math.round(H * dpr);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { el: c, ctx: ctx, fit: fit, clear: function () { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); fit(); } };
  }
  // sample dark/opaque pixels of an image -> points in its own pixel space
  function samplePixels(image, test, count, seed) {
    var cv = document.createElement('canvas');
    cv.width = image.naturalWidth; cv.height = image.naturalHeight;
    var cx = cv.getContext('2d');
    cx.drawImage(image, 0, 0);
    var d = cx.getImageData(0, 0, cv.width, cv.height).data;
    var pts = [], r = rng(seed), tries = 0;
    while (pts.length < count && tries < count * 60) {
      tries++;
      var x = Math.floor(r() * cv.width), y = Math.floor(r() * cv.height), i = (y * cv.width + x) * 4;
      if (test(d[i], d[i + 1], d[i + 2], d[i + 3])) pts.push([x, y, d[i], d[i + 1], d[i + 2]]);
    }
    return pts;
  }

  /* ---------------------------------------------------- story: entry point */
  function entryStory(stage, ctl) {
    var pay = layer(stage, 'background:#F5F6F9');
    var payContent = img('e-pay-content', 'left:0;top:62px;width:402px;height:812px', pay);
    mk('div', '', 'position:absolute;left:0;top:0;width:402px;height:62px;background:#F5F6F9', pay);
    img('e-pay-status', 'left:0;top:0;width:402px;height:62px', pay);
    img('e-pay-tabbar', 'left:0;top:761px;width:402px;height:114px', pay);
    var home = layer(stage); img('e-home', '', home).classList.add('pl-full');
    // onboarding: only the illustration pages; the top bar, dots and Continue stay in place
    var onb = layer(stage, 'overflow:hidden');
    var onb1 = layer(onb); img('e-onb1c', '', onb1).classList.add('pl-full');
    var onb2 = layer(onb); img('e-onb2c', '', onb2).classList.add('pl-full');
    var top1 = img('e-onbtop1', 'left:0;top:0;width:402px;height:140px', onb);
    var top2 = img('e-onbtop2', 'left:0;top:0;width:402px;height:140px;opacity:0', onb);
    img('e-onbbtn', 'left:20px;top:764px;width:362px;height:56px', onb);
    var dots = [189, 204.5].map(function (x) { return mk('div', '', 'position:absolute;left:' + x + 'px;top:726px;width:8px;height:8px;border-radius:4px', onb); });
    var DOT1 = ['#131517', '#70737B'], DOT2 = ['#666666', '#FFFFFF'];
    function dotColors(c) { dots[0].style.background = c[0]; dots[1].style.background = c[1]; }
    var t = mk('div', 'pl-tap', '', stage);

    function reset() {
      [pay, home, onb, onb1, onb2, top2, dots[0], dots[1], payContent, t].forEach(function (el) { el.getAnimations().forEach(function (a) { a.cancel(); }); });
      set(home, { opacity: 1, transform: '' }); set(payContent, { transform: '' });
      set(onb, { transform: 'translateY(874px)' }); set(onb1, { transform: 'none' }); set(onb2, { transform: 'translateX(402px)' });
      set(top2, { opacity: 0 }); dotColors(DOT1);
      set(t, { opacity: 0 });
    }
    function still() { reset(); set(home, { opacity: 0 }); set(onb, { transform: 'none' }); ctl.cap(1); }

    async function play(run) {
      reset(); ctl.cap(-1);
      await run.wait(1600);
      await tap(run, t, 131, 822);
      await run.anim(home, [{ opacity: 1 }, { opacity: 0 }], 400, 'ease');
      ctl.cap(0);
      await run.wait(350);
      await run.anim(payContent, [{ transform: 'none' }, { transform: 'translateY(-110px)' }], 650, 'cubic-bezier(.45,0,.2,1)');
      await run.wait(1500);
      await tap(run, t, 284, 652);
      await run.anim(onb, [{ transform: 'translateY(874px)' }, { transform: 'none' }], 450, 'cubic-bezier(.2,.8,.2,1)');
      ctl.cap(1);
      await run.wait(1900);
      await tap(run, t, 201, 792);
      // the pictures page, the active dot switches, the button stays put
      var PAGE = 'cubic-bezier(.33,0,.15,1)';
      bg(run, run.anim(top2, [{ opacity: 0 }, { opacity: 1 }], 520, 'ease-in-out'));
      bg(run, run.anim(dots[0], [{ background: DOT1[0] }, { background: DOT2[0] }], 300, 'ease-in-out', 120));
      bg(run, run.anim(dots[1], [{ background: DOT1[1] }, { background: DOT2[1] }], 300, 'ease-in-out', 120));
      bg(run, run.anim(onb1, [{ transform: 'none' }, { transform: 'translateX(-402px)' }], 560, PAGE));
      await run.anim(onb2, [{ transform: 'translateX(402px)' }, { transform: 'none' }], 560, PAGE);
      off(top2); set(top2, { opacity: 1 }); [0, 1].forEach(function (i) { off(dots[i]); }); dotColors(DOT2);
      off(onb1); set(onb1, { transform: 'translateX(-402px)' }); off(onb2); set(onb2, { transform: 'none' });
      await run.wait(3600);
      // back to the start: Home fades in over everything
      stage.appendChild(home); stage.appendChild(t);
      await run.anim(home, [{ opacity: 0 }, { opacity: 1 }], 700, 'ease');
      stage.insertBefore(home, onb);
    }
    return { play: play, reset: reset, still: still, steps: 3 };
  }

  /* ------------------------------------------------ story: protecting the QR */
  function qrStory(stage, ctl) {
    var VEIL = '#EEF0F3';
    var ready = layer(stage); img('q-amount-ready', '', ready).classList.add('pl-full');
    var gen = layer(stage); img('q-generating', '', gen).classList.add('pl-full');
    img('q-spinner', 'left:189px;top:780px;width:24px;height:24px', gen).classList.add('pl-spin');
    var sheet = layer(stage); img('q-sheet-base', '', sheet).classList.add('pl-full');
    var amountImg = img('q-amount', 'left:101px;top:415px;width:191px;height:64px', sheet);
    var share = img('q-share', 'left:298px;top:30px;width:104px;height:124px', sheet);
    var card = img('q-card', 'left:81px;top:153px;width:240px;height:240px', sheet);
    var info = img('q-info', 'left:20px;top:413px;width:362px;height:234px;opacity:0', sheet);
    function piece(name, x, y, w, h, clip) { return img(name, 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;clip-path:inset(' + clip + ')', sheet); }
    var parts = [
      piece('q-info', 20, 413, 362, 234, '0 186px 148px 0'),
      piece('q-info', 20, 413, 362, 234, '0 0 148px 186px'),
      piece('q-info', 20, 413, 362, 234, '96px 0 74px 0'),
      piece('q-info', 20, 413, 362, 234, '170px 0 0 0')];
    var btns = img('q-btns', 'left:20px;top:698px;width:362px;height:122px;opacity:0', sheet);
    parts.push(piece('q-btns', 20, 698, 362, 122, '0 0 66px 0'), piece('q-btns', 20, 698, 362, 122, '80px 0 0 0'));
    var cv = stageCanvas(sheet);
    // Show QR pill built from parts so it can collapse: text slides left, eye slides to the centre
    var pill = mk('div', '', 'position:absolute;left:0;top:0;width:402px;height:874px;pointer-events:none', sheet);
    var pbg = mk('div', '', 'position:absolute;left:135.5px;top:251px;width:132px;height:44px;border-radius:22px;background:#fff;box-shadow:0 2px 16px rgba(18,20,22,.06),0 1px 3px rgba(18,20,22,.035);transform-origin:50% 50%', pill);
    var peye = img('q-pilleye', 'left:141.5px;top:261px;width:32px;height:24px', pill);
    var ptxt = img('q-pilltext', 'left:175.5px;top:261px;width:78px;height:24px', pill);
    var t = mk('div', 'pl-tap', '', stage);

    /* particle data (built once the images have loaded) */
    var BIG = { x: 27.5, y: 322, s: 347, r: 49.93 }, END = { x: 81, y: 153, s: 240, r: 38.4 };
    var gp = null, sp = null, qrImage = null;
    var ready$ = Promise.all([loadImage('q-amount'), loadImage('q-card')]).then(function (ims) {
      var amt = ims[0], qr = ims[1]; qrImage = qr;
      if (!amt || !qr) return;
      var starts = samplePixels(amt, function (r, g, b, a) { return a > 140; }, 1500, 7);
      var targets = samplePixels(qr, function (r, g, b, a) { return a > 200 && r < 90 && g < 90 && b < 90; }, 1500, 11);
      var n = Math.min(starts.length, targets.length);
      gp = [];
      for (var i = 0; i < n; i++) {
        var r = rng(i + 1);
        var sx = 101 + starts[i][0] / amt.naturalWidth * 191, sy = 415 + starts[i][1] / amt.naturalHeight * 64;
        var u = targets[i][0] / qr.naturalWidth, v = targets[i][1] / qr.naturalHeight;
        var t0 = 0.5 + ((sx - 101) / 191) * 0.4 + r() * 0.03;
        var ang = r() * Math.PI * 2, dist = 4 + r() * 14;
        var tsc = t0 + 0.4 + r() * 0.1, g0 = Math.max(tsc + 0.05, 1.0 + r() * 0.3);
        gp.push({ sx: sx, sy: sy, u: u, v: v, t0: t0, tsc: tsc, g0: g0, g1: g0 + 0.5 + r() * 0.15,
          dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist - 6, size: 2.2 + r() * 1.6,
          o: 0.85 + r() * 0.15, c: 'rgb(' + starts[i][2] + ',' + starts[i][3] + ',' + starts[i][4] + ')' });
      }
      // spoiler dots inside the card
      sp = [];
      var rs = rng(2025);
      for (var j = 0; j < 900; j++) {
        var x = 87 + rs() * 228, y = 159 + rs() * 228, d = Math.hypot(x - 201, y - 273) || 1;
        sp.push({ x: x, y: y, s: 1.2 + rs() * 0.9, o: 0.15 + rs() * 0.6, ph: rs() * 6.28, ph2: rs() * 6.28, w: 1.4 + rs() * 1.6,
          ux: (x - 201) / d, uy: (y - 273) / d, push: 10 + rs() * 18, jx: (rs() - 0.5) * 5, jy: (rs() - 0.5) * 5,
          t0: 0.06 + (d / 170) * 0.2 + rs() * 0.05, dur: 0.35 + rs() * 0.2 });
      }
    });

    // where each spoiler dot starts when the QR breaks apart
    var dp = null;
    ready$.then(function () {
      if (!qrImage || !sp) return;
      var pts = samplePixels(qrImage, function (r, g, b, a) { return a > 200 && r < 90 && g < 90 && b < 90; }, sp.length, 33);
      dp = sp.map(function (q, k) {
        var pt = pts[k % pts.length], r = rng(k + 7);
        return { x0: END.x + pt[0] / qrImage.naturalWidth * END.s, y0: END.y + pt[1] / qrImage.naturalHeight * END.s,
          t0: r() * 0.25, dur: 0.55 + r() * 0.35, cx: (r() - 0.5) * 18, cy: (r() - 0.5) * 18 };
      });
    });

    /* canvas renderers */
    var raf = 0, mode = null, t0ms = 0, revealAt = 0;
    function loop(now) {
      raf = 0;
      if (!mode) return;
      var ctx = cv.ctx; cv.clear();
      var s = (now - t0ms) / 1000;
      if (mode === 'gen') drawGen(ctx, s); else if (mode === 'dissolve') drawDissolve(ctx, s); else drawSpoiler(ctx, s, now);
      raf = requestAnimationFrame(loop);
    }
    function startLoop(m) { mode = m; t0ms = performance.now(); if (!raf) raf = requestAnimationFrame(loop); }
    function stopLoop() { mode = null; if (raf) cancelAnimationFrame(raf); raf = 0; cv.clear(); }

    function drawGen(ctx, s) {
      if (!gp) return;
      // white card under the gathering particles, then the sharp QR, then it shrinks into place
      var k = easeQR(prog(s, 2.3, 3.1));
      var bx = lerp(BIG.x, END.x, k), by = lerp(BIG.y, END.y, k), bs = lerp(BIG.s, END.s, k);
      var cardA = easeInOut(prog(s, 1.45, 2.05));
      if (cardA > 0) { ctx.globalAlpha = cardA; ctx.fillStyle = '#fff'; roundRect(ctx, bx, by, bs, bs, lerp(BIG.r, END.r, k)); ctx.fill(); }
      var qrA = easeInOut(prog(s, 2.02, 2.16));
      if (qrA > 0 && qrImage) { ctx.globalAlpha = qrA; ctx.drawImage(qrImage, bx, by, bs, bs); }
      for (var i = 0; i < gp.length; i++) {
        var p = gp[i];
        if (s < p.t0) continue;
        var a = s < p.t0 + 0.06 ? easeOut(prog(s, p.t0, p.t0 + 0.06)) * p.o : s < 2.04 ? p.o : p.o * (1 - easeIn(prog(s, 2.04, 2.2)));
        if (a <= 0.01) continue;
        var tx = BIG.x + p.u * BIG.s, ty = BIG.y + p.v * BIG.s;
        var sc = easeOut(prog(s, p.t0, p.tsc)), g = easeInOut(prog(s, p.g0, p.g1));
        var x = lerp(p.sx + p.dx * sc, tx, g), y = lerp(p.sy + p.dy * sc, ty, g);
        ctx.globalAlpha = a; ctx.fillStyle = g > 0.5 ? '#121416' : p.c;
        ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }
    // the QR breaks into drifting dots that settle into the spoiler
    function drawDissolve(ctx, s) {
      if (!sp || !dp) return;
      ctx.save(); roundRect(ctx, 81, 153, 240, 240, 38.4); ctx.clip();
      ctx.globalAlpha = easeInOut(prog(s, 0.05, 0.55)); ctx.fillStyle = VEIL; ctx.fillRect(81, 153, 240, 240);
      ctx.fillStyle = '#1C1C1E';
      for (var i = 0; i < sp.length; i++) {
        var p = sp[i], d = dp[i];
        var sx = p.x + Math.sin(s * p.w + p.ph) * 2, sy = p.y + Math.cos(s * p.w * 0.8 + p.ph2) * 2;
        var q = easeInOut(prog(s, d.t0, d.t0 + d.dur));
        var mx = (d.x0 + sx) / 2 + d.cx, my = (d.y0 + sy) / 2 + d.cy;
        var x = (1 - q) * (1 - q) * d.x0 + 2 * (1 - q) * q * mx + q * q * sx;
        var y = (1 - q) * (1 - q) * d.y0 + 2 * (1 - q) * q * my + q * q * sy;
        ctx.globalAlpha = lerp(1, clamp(p.o + Math.sin(s * p.w * 1.7 + p.ph2) * 0.3, 0.05, 1), q);
        ctx.beginPath(); ctx.arc(x, y, lerp(1.6, p.s / 2, q), 0, 6.2832); ctx.fill();
      }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    function drawSpoiler(ctx, s, now) {
      if (!sp) return;
      var rv = revealAt ? (now - revealAt) / 1000 : -1;
      var veilA = rv < 0 ? 1 : 1 - easeInOut(prog(rv, 0.06, 0.55));
      var fadeIn = mode === 'spoiler-in' ? easeOut(prog(s, 0, 0.4)) : 1;
      ctx.save(); roundRect(ctx, 81, 153, 240, 240, 38.4); ctx.clip();
      if (veilA > 0) { ctx.globalAlpha = veilA * fadeIn; ctx.fillStyle = VEIL; ctx.fillRect(81, 153, 240, 240); }
      ctx.fillStyle = '#1C1C1E';
      for (var i = 0; i < sp.length; i++) {
        var p = sp[i], x = p.x + Math.sin(s * p.w + p.ph) * 2, y = p.y + Math.cos(s * p.w * 0.8 + p.ph2) * 2;
        var a = clamp(p.o + Math.sin(s * p.w * 1.7 + p.ph2) * 0.3, 0.05, 1) * fadeIn;
        if (rv >= 0) {
          var q = prog(rv, p.t0, p.t0 + p.dur);
          if (q >= 1) continue;
          var e = easeOut(q);
          x += p.ux * p.push * e + p.jx * e; y += p.uy * p.push * e + p.jy * e;
          a = (q > 0 ? Math.min(1, a + 0.25) : a) * (1 - easeIn(q));
        }
        ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(x, y, p.s / 2, 0, 6.2832); ctx.fill();
      }
      ctx.restore(); ctx.globalAlpha = 1;
      if (rv > 1) stopLoop();
    }

    function reset() {
      stopLoop(); revealAt = 0;
      [pbg, peye, ptxt].forEach(function (el) { off(el); set(el, { opacity: 1, transform: '' }); }); set(pbg, { left: '135.5px', width: '132px' });
      parts.forEach(function (el) { off(el); set(el, { opacity: 0, transform: '' }); });
      [ready, gen, sheet, amountImg, share, card, info, btns, pill, t].forEach(function (el) { el.getAnimations().forEach(function (a) { a.cancel(); }); });
      set(gen, { opacity: 0 }); set(sheet, { transform: 'translateY(874px)', opacity: 1 });
      [share, card, info, btns, pill].forEach(function (el) { set(el, { opacity: 0, transform: '' }); });
      set(amountImg, { opacity: 1 }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(sheet, { transform: 'none' }); set(amountImg, { opacity: 0 }); [share, card, info, btns].forEach(function (el) { set(el, { opacity: 1 }); }); ctl.cap(1); }

    async function play(run) {
      reset(); ctl.cap(-1);
      await ready$;
      await run.wait(1400);
      await tap(run, t, 201, 792);
      await run.anim(gen, [{ opacity: 0 }, { opacity: 1 }], 350, 'ease');
      ctl.cap(0);
      await run.wait(900);
      await run.anim(sheet, [{ transform: 'translateY(874px)' }, { transform: 'none' }], 450, 'cubic-bezier(.2,.8,.2,1)');
      // the amount breaks into particles that gather into the QR
      startLoop('gen');
      run.anim(amountImg, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], 1100, 'linear').catch(function () {});
      await run.wait(3100);
      set(card, { opacity: 1 }); stopLoop();
      run.anim(share, [{ opacity: 0 }, { opacity: 1 }], 450, 'ease-in-out').catch(function () {});
      // the details appear one after another
      for (var k = 0; k < parts.length; k++) {
        run.anim(parts[k], [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 520, 'cubic-bezier(.25,.1,.25,1)', 80 + k * 60).catch(function () {});
      }
      await run.wait(80 + parts.length * 60 + 520);
      ctl.cap(1);
      await run.wait(1900);
      // after a while the QR dissolves into the spoiler
      ctl.cap(2);
      run.anim(share, [{ opacity: 1 }, { opacity: 0 }], 300, 'ease').catch(function () {});
      startLoop('dissolve');
      await run.wait(450);
      run.anim(pill, [{ opacity: 0 }, { opacity: 1 }], 500, 'cubic-bezier(.25,.1,.25,1)').catch(function () {});
      await run.wait(700);
      mode = 'spoiler'; t0ms = performance.now() - 1150;
      await run.wait(2200);
      await tap(run, t, 201, 275);
      // tap Show QR: the pill collapses (text slides left, the eye moves to the centre)
      off(pill); set(pill, { opacity: 1, transform: 'none' });
      run.anim(ptxt, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-18px)' }], 340, 'cubic-bezier(.4,0,.2,1)').catch(function () {});
      run.anim(peye, [{ transform: 'none' }, { transform: 'translateX(43.5px)' }], 360, 'cubic-bezier(.4,0,.2,1)').catch(function () {});
      await run.anim(pbg, [{ left: '135.5px', width: '132px' }, { left: '179.5px', width: '44px' }], 360, 'cubic-bezier(.4,0,.2,1)');
      await run.wait(220);
      // then the circle shrinks away, the dots scatter and the QR comes back
      revealAt = performance.now();
      run.anim(peye, [{ opacity: 1, transform: 'translateX(43.5px)' }, { opacity: 0, transform: 'translateX(43.5px) scale(.6)' }], 260, 'cubic-bezier(.4,0,.2,1)').catch(function () {});
      await run.anim(pbg, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.5)' }], 300, 'cubic-bezier(.4,0,.2,1)');
      run.anim(share, [{ opacity: 0 }, { opacity: 1 }], 500, 'ease').catch(function () {});
      await run.wait(1050);
      await run.wait(3200);
      // fade back to the amount screen and start again
      run.anim(gen, [{ opacity: 1 }, { opacity: 0 }], 500, 'ease').catch(function () {});
      await run.anim(sheet, [{ opacity: 1 }, { opacity: 0 }], 500, 'ease');
    }
    return { play: play, reset: reset, still: still, steps: 3, destroy: stopLoop };
  }

  // a layer that is a single full-screen image
  function full(stage, name, css) { var l = layer(stage, css); img(name, '', l).classList.add('pl-full'); return l; }
  function off(el) { el.getAnimations().forEach(function (a) { a.cancel(); }); }
  function bg(run, p) { p.catch(function () {}); }
  var SHEET = 'cubic-bezier(.2,.8,.2,1)', PUSH = 'cubic-bezier(.3,.7,.2,1)';

  // in-app Face ID: the island grows into the Face ID badge, then a check mark
  function faceId(stage) {
    var el = img('ec-fid', '', stage); el.classList.add('pl-fid');
    var ok = img('ec-fidok', '', stage); ok.classList.add('pl-fid');
    return {
      reset: function () { off(el); off(ok); set(el, { opacity: 0, transform: '' }); set(ok, { opacity: 0, transform: '' }); },
      front: function () { stage.appendChild(el); stage.appendChild(ok); },
      play: async function (run) {
        await run.anim(el, [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'none' }], 420, SHEET);
        off(el); set(el, { opacity: 1, transform: 'none' });
        await run.wait(1000);
        set(ok, { opacity: 1 });
        await run.wait(650);
        set(el, { opacity: 0 });
        await run.anim(ok, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.35)' }], 320, 'cubic-bezier(.4,0,.8,.4)');
      }
    };
  }
  function shake(run, el) {
    return run.anim(el, [{ transform: 'none' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], 460, 'ease-out');
  }

  /* --------------------------------------- story: amount, then the account */
  function amountStory(stage) {
    var kb = full(stage, 'e-amount-kb');
    var AMT = [[166, 70], [171, 60], [151.5, 99], [131.5, 139], [105.5, 191]];
    var amts = AMT.map(function (a, i) { return img('e-amt' + i, 'left:' + a[0] + 'px;top:212.5px;width:' + a[1] + 'px;height:64px;opacity:0;transform-origin:50% 60%', kb); });
    function showAmt(i) { amts.forEach(function (el, j) { el.style.opacity = j === i ? 1 : 0; }); }
    var credito = full(stage, 'm-ready-credito');
    var cuenta = full(stage, 'q-amount-ready');
    // the keyboard part of the first screen, so it can slide away on its own
    var keys = layer(stage, 'overflow:hidden;top:566px;height:308px');
    img('e-amount-kb', 'left:0;top:-566px;width:402px;height:874px', keys);
    var dim = layer(stage, 'background:rgba(18,20,22,.5)');
    var sheet = img('m-sheet', 'left:0;top:552px;width:402px;height:322px', stage);
    var gen = full(stage, 'q-generating');
    img('q-spinner', 'left:189px;top:780px;width:24px;height:24px', gen).classList.add('pl-spin');
    var fid = faceId(stage);
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      fid.reset(); off(gen); set(gen, { opacity: 0 });
      [kb, credito, cuenta, keys, dim, sheet, t].concat(amts).forEach(off);
      set(kb, { opacity: 1 }); showAmt(0); set(credito, { opacity: 0 }); set(cuenta, { opacity: 0 });
      set(keys, { opacity: 0, transform: '' }); set(dim, { opacity: 0 }); set(sheet, { transform: 'translateY(330px)' }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(kb, { opacity: 0 }); set(cuenta, { opacity: 1 }); }
    async function play(run) {
      reset();
      await run.wait(1100);
      // typing 1 0 0 0 on the keypad
      var pads = [[70, 614], [201, 776], [201, 776], [201, 776]];
      for (var k = 0; k < pads.length; k++) {
        await tap(run, t, pads[k][0], pads[k][1]);
        showAmt(k + 1);
        bg(run, run.anim(amts[k + 1], [{ transform: 'scale(1.06)' }, { transform: 'none' }], 220, 'ease-out'));
        await run.wait(k < pads.length - 1 ? 330 : 0);
      }
      await run.wait(1100);
      // Continue: the keyboard goes down, the account card comes back
      await tap(run, t, 201, 517);
      set(keys, { opacity: 1 });
      bg(run, run.anim(keys, [{ transform: 'none' }, { transform: 'translateY(308px)' }], 380, 'cubic-bezier(.4,0,.6,1)'));
      await run.anim(credito, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease');
      set(kb, { opacity: 0 });
      await run.wait(1400);
      // the default account can be changed
      await tap(run, t, 201, 176);
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease'));
      await run.anim(sheet, [{ transform: 'translateY(330px)' }, { transform: 'none' }], 450, SHEET);
      await run.wait(1500);
      await tap(run, t, 201, 720);
      set(cuenta, { opacity: 1 }); set(credito, { opacity: 0 });
      bg(run, run.anim(dim, [{ opacity: 1 }, { opacity: 0 }], 350, 'ease'));
      await run.anim(sheet, [{ transform: 'none' }, { transform: 'translateY(330px)' }], 380, 'cubic-bezier(.4,0,.8,.4)');
      await run.wait(1300);
      // Generate QR asks for Face ID first
      await tap(run, t, 201, 792);
      await fid.play(run);
      await run.anim(gen, [{ opacity: 0 }, { opacity: 1 }], 300, 'ease');
      await run.wait(2200);
      stage.appendChild(kb); stage.appendChild(t);
      showAmt(0);
      await run.anim(kb, [{ opacity: 0 }, { opacity: 1 }], 600, 'ease');
      stage.insertBefore(kb, credito);
    }
    return { play: play, reset: reset, still: still };
  }

  /* ---------------------------- edge case: over the limit, then low balance */
  function limitStory(stage) {
    var kb = full(stage, 'e-amount-kb');
    var AMT = [[166, 70], [171, 60], [151.5, 99], [131.5, 139], [105.5, 191]];
    var amts = AMT.map(function (a, i) { return img('e-amt' + i, 'left:' + a[0] + 'px;top:212.5px;width:' + a[1] + 'px;height:64px;opacity:0;transform-origin:50% 60%', kb); });
    amts.push(img('ec-amt10k', 'left:86px;top:212.5px;width:230px;height:64.06px;opacity:0;transform-origin:50% 60%', kb));
    function showAmt(i) { amts.forEach(function (el, j) { el.style.opacity = j === i ? 1 : 0; }); }
    var err = img('ec-err', 'left:84px;top:290px;width:234px;height:38px;opacity:0', kb);
    var ready = full(stage, 'q-amount-ready');
    var keys = layer(stage, 'overflow:hidden;top:566px;height:308px');
    img('e-amount-kb', 'left:0;top:-566px;width:402px;height:874px', keys);
    var fid = faceId(stage);
    var dim = layer(stage, 'background:rgba(18,20,22,.5)');
    var warn = img('ec-warn', 'left:6px;top:428px;width:390px;height:406px', stage);
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      fid.reset();
      [kb, err, ready, keys, dim, warn, t].concat(amts).forEach(off);
      set(kb, { opacity: 1 }); showAmt(0); set(err, { opacity: 0, transform: '' });
      set(ready, { opacity: 0 }); set(keys, { opacity: 0, transform: '' });
      set(dim, { opacity: 0 }); set(warn, { transform: 'translateY(460px)' }); set(t, { opacity: 0 });
    }
    function still() { reset(); showAmt(5); set(err, { opacity: 1 }); }
    async function play(run) {
      reset(); fid.front(); stage.appendChild(dim); stage.appendChild(warn); stage.appendChild(t);
      await run.wait(900);
      var pads = [[70, 614], [201, 776], [201, 776], [201, 776], [201, 776]];
      for (var k = 0; k < pads.length; k++) {
        await tap(run, t, pads[k][0], pads[k][1]);
        showAmt(k + 1);
        await run.wait(250);
      }
      await run.wait(400);
      // one more zero is over the limit: the amount shakes and the hint turns red
      await tap(run, t, 201, 776);
      bg(run, run.anim(err, [{ opacity: 0 }, { opacity: 1 }], 200, 'ease'));
      bg(run, shake(run, err));
      await shake(run, amts[5]);
      await run.wait(1500);
      // remove one zero
      await tap(run, t, 331, 776);
      showAmt(4);
      await run.anim(err, [{ opacity: 1 }, { opacity: 0 }], 220, 'ease');
      await run.wait(900);
      await tap(run, t, 201, 517);
      set(keys, { opacity: 1 });
      bg(run, run.anim(keys, [{ transform: 'none' }, { transform: 'translateY(308px)' }], 380, 'cubic-bezier(.4,0,.6,1)'));
      await run.anim(ready, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease');
      set(kb, { opacity: 0 }); set(keys, { opacity: 0 });
      await run.wait(1000);
      await tap(run, t, 201, 792);
      await fid.play(run);
      // the balance changed meanwhile
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease'));
      await run.anim(warn, [{ transform: 'translateY(460px)' }, { transform: 'none' }], 480, SHEET);
      await run.wait(4200);
      stage.appendChild(kb); stage.appendChild(t);
      showAmt(0);
      await run.anim(kb, [{ opacity: 0 }, { opacity: 1 }], 600, 'ease');
      stage.insertBefore(kb, ready);
    }
    return { play: play, reset: reset, still: still };
  }

  /* ------------------------------------------ edge case: QR generation failed */
  function failStory(stage) {
    var ready = full(stage, 'q-amount-ready');
    var gen = full(stage, 'q-generating');
    img('q-spinner', 'left:189px;top:780px;width:24px;height:24px', gen).classList.add('pl-spin');
    var failed = full(stage, 'ec-failed');
    var fid = faceId(stage);
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      fid.reset(); [ready, gen, failed, t].forEach(off);
      set(ready, { opacity: 1 }); set(gen, { opacity: 0 }); set(failed, { opacity: 0, transform: '' }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(failed, { opacity: 1 }); }
    async function play(run) {
      reset(); fid.front(); stage.appendChild(t);
      await run.wait(2600);
      await tap(run, t, 201, 792);
      await fid.play(run);
      await run.anim(gen, [{ opacity: 0 }, { opacity: 1 }], 300, 'ease');
      await run.wait(2000);
      await run.anim(failed, [{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }], 420, 'ease');
      set(gen, { opacity: 0 });
      await run.wait(2600);
      // Try again
      await tap(run, t, 201, 792);
      set(gen, { opacity: 1 });
      await run.anim(failed, [{ opacity: 1 }, { opacity: 0 }], 300, 'ease');
      await run.wait(1600);
      stage.appendChild(ready); stage.appendChild(t);
      await run.anim(ready, [{ opacity: 0 }, { opacity: 1 }], 600, 'ease');
      stage.insertBefore(ready, gen);
      set(gen, { opacity: 0 });
    }
    return { play: play, reset: reset, still: still };
  }

  /* ------------------------------------- story: sharing and screenshots */
  function shareStory(stage) {
    var qr = full(stage, 'c-qr');
    var dim = layer(stage); dim.classList.add('pl-dim');
    var warn = full(stage, 'q-warnsheet');
    var flash = layer(stage); flash.classList.add('pl-flash');
    function reset() {
      [qr, dim, warn, flash].forEach(off);
      set(dim, { opacity: 0 }); set(warn, { transform: 'translateY(874px)', opacity: 1 }); set(flash, { opacity: 0 });
    }
    function still() { reset(); set(dim, { opacity: 1 }); set(warn, { transform: 'none' }); }
    async function play(run) {
      reset();
      await run.wait(2000);
      // a screenshot triggers a short flash and the warning sheet
      await run.anim(flash, [{ opacity: 0 }, { opacity: 1 }], 80, 'linear');
      bg(run, run.anim(flash, [{ opacity: 1 }, { opacity: 0 }], 380, 'ease-out'));
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease'));
      await run.anim(warn, [{ transform: 'translateY(874px)' }, { transform: 'none' }], 450, SHEET);
      await run.wait(6000);
      bg(run, run.anim(dim, [{ opacity: 1 }, { opacity: 0 }], 450, 'ease'));
      await run.anim(warn, [{ transform: 'none' }, { transform: 'translateY(874px)' }], 450, 'cubic-bezier(.4,0,.8,.4)');
    }
    return { play: play, reset: reset, still: still };
  }

  /* ------------------------------- story: completion as a security signal */
  function postStory(stage) {
    var lock = full(stage, 'd-lock');
    var notif = img('p-notif', 'left:0;top:272.16px;width:402px;height:336px', stage);
    var auth = full(stage, 'd-auth', 'transform-origin:201px 437px');
    var authOk = img('d-auth-ok', 'opacity:0', auth); authOk.classList.add('pl-full');
    var app = full(stage, 'p-home');
    var dim = mk('div', 'pl-layer pl-dim', '', app);
    var sheet = img('p-sheet', 'left:0;top:62px;width:402px;height:812px', app);
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      [lock, notif, auth, authOk, app, dim, sheet, t].forEach(off);
      set(lock, { opacity: 1 }); set(notif, { opacity: 0, transform: '' });
      set(auth, { opacity: 0, transform: '' }); set(authOk, { opacity: 0 });
      set(app, { opacity: 0 }); set(dim, { opacity: 0 }); set(sheet, { transform: 'translateY(820px)' }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(app, { opacity: 1 }); set(dim, { opacity: 1 }); set(sheet, { transform: 'none' }); }
    async function play(run) {
      reset();
      await run.wait(1200);
      // one push right after the cash is out
      await run.anim(notif, [{ opacity: 0, transform: 'translateY(-26px) scale(.94)' }, { opacity: 1, transform: 'none' }], 520, 'cubic-bezier(.2,.9,.25,1.08)');
      await run.wait(2200);
      await tap(run, t, 201, 437);
      bg(run, run.anim(notif, [{ opacity: 1 }, { opacity: 0 }], 220, 'ease'));
      await run.anim(auth, [{ opacity: 0, transform: 'scale(.25)' }, { opacity: 1, transform: 'none' }], 480, SHEET);
      await run.wait(1100);
      await run.anim(authOk, [{ opacity: 0 }, { opacity: 1 }], 180, 'ease');
      await run.wait(700);
      // the app opens straight on the withdrawal details
      await run.anim(app, [{ opacity: 0 }, { opacity: 1 }], 300, 'ease');
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 400, 'ease'));
      await run.anim(sheet, [{ transform: 'translateY(820px)' }, { transform: 'none' }], 520, SHEET);
      await run.wait(5600);
      stage.appendChild(lock); stage.appendChild(t);
      await run.anim(lock, [{ opacity: 0 }, { opacity: 1 }], 700, 'ease');
      stage.insertBefore(lock, notif);
    }
    return { play: play, reset: reset, still: still };
  }

  /* --------------------------------------------- story: cash at the ATM */
  function cashStory(stage) {
    function scr(name) { var l = mk('div', 'pl-layer', 'width:540px;height:960px', stage); img(name, 'left:0;top:0;width:540px;height:960px', l); return l; }
    var menu = scr('x-menu'), method = scr('x-method'), scan = scr('x-scan'), conf = scr('x-confirm'), proc = scr('x-proc'), cash = scr('x-cash');
    var beam = mk('div', 'pl-atm-beam', '', scan);
    var spin = img('x-spin', 'left:254px;top:754px;width:32px;height:32px', proc); spin.classList.add('pl-spin');
    var notes = img('x-notes', 'left:166.4px;top:709px;width:207px;height:113px', cash);
    var t = mk('div', 'pl-tap', '', stage);
    var screens = [menu, method, scan, conf, proc, cash];
    function reset() {
      screens.concat([beam, notes, t]).forEach(off);
      screens.forEach(function (el, i) { set(el, { opacity: i === 0 ? 1 : 0 }); });
      set(beam, { opacity: 0 }); set(notes, { opacity: 0, transform: '' }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(menu, { opacity: 0 }); set(cash, { opacity: 1 }); set(notes, { opacity: 1 }); }
    function go(run, from, to, ms) {
      stage.appendChild(to); stage.appendChild(t);
      return run.anim(to, [{ opacity: 0 }, { opacity: 1 }], ms || 380, 'ease').then(function () { set(from, { opacity: 0 }); });
    }
    async function play(run) {
      reset();
      await run.wait(1500);
      await tap(run, t, 393, 755);                 // Withdraw
      await go(run, menu, method);
      await run.wait(1500);
      await tap(run, t, 393, 773);                 // QR
      await go(run, method, scan);
      // the scanner reads the QR held up to it
      await run.wait(500);
      set(beam, { opacity: 1 });
      await run.anim(beam, [{ transform: 'translateY(0)' }, { transform: 'translateY(84px)' }, { transform: 'translateY(0)' }, { transform: 'translateY(84px)' }], 1900, 'ease-in-out');
      await run.anim(beam, [{ opacity: 1 }, { opacity: 0 }], 200, 'ease');
      await go(run, scan, conf);
      await run.wait(2400);
      await tap(run, t, 346, 909);                 // Withdraw
      await go(run, conf, proc);
      await run.wait(2300);
      await go(run, proc, cash);
      // the notes come out of the slot
      await run.anim(notes, [{ opacity: 0, transform: 'translateY(-26px) scale(.96)' }, { opacity: 1, transform: 'none' }], 650, 'cubic-bezier(.2,.8,.2,1)');
      bg(run, run.anim(notes, [{ transform: 'none' }, { transform: 'translateY(-4px)' }, { transform: 'none' }], 2400, 'ease-in-out'));
      await run.wait(3800);
      await go(run, cash, menu, 650);
    }
    return { play: play, reset: reset, still: still };
  }

  /* ------------------------------------------------- story: preventing dead ends */
  function deadStory(stage) {
    var lock = full(stage, 'd-lock');
    var notif = img('d-notif', 'left:0;top:272.16px;width:402px;height:336px;transform-origin:201px 160px', stage);
    var auth = full(stage, 'd-auth', 'transform-origin:201px 437px');
    var authOk = img('d-auth-ok', 'opacity:0', auth); authOk.classList.add('pl-full');
    var expired = full(stage, 'd-expired');
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      [lock, notif, auth, expired, t].forEach(off);
      set(lock, { opacity: 1 }); set(notif, { opacity: 0, transform: '' });
      set(auth, { opacity: 0, transform: '' }); off(authOk); set(authOk, { opacity: 0 }); set(expired, { opacity: 0 }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(notif, { opacity: 1 }); }
    async function play(run) {
      reset();
      await run.wait(1300);
      // the notification drops in
      await run.anim(notif, [{ opacity: 0, transform: 'translateY(-26px) scale(.94)' }, { opacity: 1, transform: 'none' }], 520, 'cubic-bezier(.2,.9,.25,1.08)');
      await run.wait(2400);
      await tap(run, t, 201, 437);
      // the app opens from the notification and asks for Face ID
      bg(run, run.anim(notif, [{ opacity: 1 }, { opacity: 0 }], 220, 'ease'));
      await run.anim(auth, [{ opacity: 0, transform: 'scale(.25)' }, { opacity: 1, transform: 'none' }], 480, 'cubic-bezier(.2,.8,.2,1)');
      await run.wait(1100);
      // face recognised: the glyph turns into a check mark
      await run.anim(authOk, [{ opacity: 0 }, { opacity: 1 }], 180, 'ease');
      await run.wait(750);
      await run.anim(expired, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease');
      await run.wait(5200);
      stage.appendChild(lock); stage.appendChild(t);
      await run.anim(lock, [{ opacity: 0 }, { opacity: 1 }], 700, 'ease');
      stage.insertBefore(lock, notif);
    }
    return { play: play, reset: reset, still: still };
  }

  /* ---------------------------------------------- story: finding the right ATM */
  function atmStory(stage) {
    var map0 = full(stage, 'a-map0');
    var map1 = full(stage, 'a-map1');
    var dim = layer(stage, 'background:rgba(18,20,22,.5)');
    var alert = img('a-alert', 'left:2px;top:269px;width:396px;height:414px', stage);
    var search = full(stage, 'a-search');
    var inp = [0, 1, 2, 3, 4].map(function (i) { return img('a-inp' + i, 'left:20px;top:146px;width:362px;height:60px;opacity:0', search); });
    var typed = full(stage, 'a-typed');
    var detail = full(stage, 'a-detail');
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      [map0, map1, dim, alert, search, typed, detail, t].forEach(off);
      set(map0, { opacity: 1 }); set(map1, { opacity: 0 }); set(dim, { opacity: 0 }); set(alert, { opacity: 0, transform: '' });
      set(search, { transform: 'translateY(874px)', opacity: 1 }); set(typed, { opacity: 0, transform: '' });
      set(detail, { transform: 'translateX(402px)' }); set(t, { opacity: 0 });
      inp.forEach(function (el) { el.style.opacity = 0; });
    }
    function still() { reset(); set(map0, { opacity: 0 }); set(map1, { opacity: 1 }); set(dim, { opacity: 1 }); set(detail, { transform: 'none' }); }
    async function play(run) {
      reset();
      await run.wait(1700);
      // tap the location button: the system permission alert
      await tap(run, t, 352, 455);
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 260, 'ease'));
      await run.anim(alert, [{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'none' }], 300, 'cubic-bezier(.2,.8,.2,1)');
      await run.wait(1700);
      await tap(run, t, 200, 533);
      bg(run, run.anim(alert, [{ opacity: 1 }, { opacity: 0 }], 220, 'ease'));
      await run.anim(dim, [{ opacity: 1 }, { opacity: 0 }], 260, 'ease');
      // the map moves to the user's location
      await run.anim(map1, [{ opacity: 0 }, { opacity: 1 }], 550, 'ease');
      set(map0, { opacity: 0 });
      await run.wait(1800);
      // search: the sheet opens with the keyboard, the query narrows the list
      await tap(run, t, 201, 790);
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 400, 'ease'));
      await run.anim(search, [{ transform: 'translateY(874px)' }, { transform: 'none' }], 500, SHEET);
      await run.wait(800);
      // "Paseo", one letter at a time; the list narrows once the word is complete
      for (var i = 0; i < inp.length; i++) {
        inp.forEach(function (el, j) { el.style.opacity = j === i ? 1 : 0; });
        await run.wait(i === 0 ? 260 : 170 + (i % 2) * 60);
      }
      await run.anim(typed, [{ opacity: 0 }, { opacity: 1 }], 220, 'ease');
      await run.wait(1500);
      await tap(run, t, 201, 254);
      bg(run, run.anim(typed, [{ transform: 'none' }, { transform: 'translateX(-120px)', opacity: 0 }], 500, PUSH));
      bg(run, run.anim(search, [{ opacity: 1 }, { opacity: 0 }], 500, 'ease'));
      await run.anim(detail, [{ transform: 'translateX(402px)' }, { transform: 'none' }], 500, PUSH);
      await run.wait(5200);
      stage.appendChild(map0); stage.appendChild(t);
      await run.anim(map0, [{ opacity: 0 }, { opacity: 1 }], 700, 'ease');
      stage.insertBefore(map0, map1);
    }
    return { play: play, reset: reset, still: still };
  }

  /* -------------------------------------------- story: canceling an active QR */
  function cancelStory(stage) {
    var qr = full(stage, 'c-qr');
    var done = full(stage, 'c-cancelled');
    var dim = layer(stage); dim.classList.add('pl-dim');
    var sheet = img('c-sheet', 'left:12px;top:400px;width:390px;height:432px', stage);
    var t = mk('div', 'pl-tap', '', stage);
    function reset() {
      [qr, done, dim, sheet, t].forEach(off);
      set(qr, { opacity: 1 }); set(done, { opacity: 0 }); set(dim, { opacity: 0 }); set(sheet, { transform: 'translateY(480px)', opacity: 1 }); set(t, { opacity: 0 });
    }
    function still() { reset(); set(dim, { opacity: 1 }); set(sheet, { transform: 'none' }); }
    async function play(run) {
      reset();
      await run.wait(1800);
      await tap(run, t, 201, 792);
      bg(run, run.anim(dim, [{ opacity: 0 }, { opacity: 1 }], 380, 'ease'));
      await run.anim(sheet, [{ transform: 'translateY(480px)' }, { transform: 'none' }], 480, SHEET);
      await run.wait(2600);
      await tap(run, t, 201, 764);
      bg(run, run.anim(sheet, [{ transform: 'none' }, { transform: 'translateY(480px)' }], 380, 'cubic-bezier(.4,0,.8,.4)'));
      bg(run, run.anim(dim, [{ opacity: 1 }, { opacity: 0 }], 380, 'ease'));
      await run.anim(done, [{ opacity: 0 }, { opacity: 1 }], 420, 'ease', 120);
      await run.wait(4800);
      stage.appendChild(qr); stage.appendChild(t);
      await run.anim(qr, [{ opacity: 0 }, { opacity: 1 }], 700, 'ease');
      stage.insertBefore(qr, done);
    }
    return { play: play, reset: reset, still: still };
  }

  /* ------------------------------------------------------------- mounting */
  function mountStory(root, kind) {
    var box = root.querySelector('[data-phone]');
    var caps = Array.prototype.slice.call(root.querySelectorAll('[data-cap]'));
    var dotsBox = root.querySelector('[data-dots]');
    var ph = kind === 'cash' ? buildAtm(box) : buildPhone(box);
    var dots = [];
    function cap(i) {
      caps.forEach(function (c) { c.classList.toggle('is-on', +c.getAttribute('data-cap') === i); });
      dots.forEach(function (d, j) { d.classList.toggle('is-on', j === i); });
    }
    var make = { entry: entryStory, amount: amountStory, qr: qrStory, share: shareStory, dead: deadStory, cash: cashStory, post: postStory, limit: limitStory, fail: failStory, atm: atmStory, cancel: cancelStory }[kind] || entryStory;
    var story = make(ph.stage, { cap: cap });
    if (dotsBox) { dotsBox.innerHTML = ''; for (var i = 0; i < (story.steps || 0); i++) dots.push(mk('span', 'pl-dot', '', dotsBox)); }

    if (reduced) { story.still(); return function () { ph.disconnect(); box.innerHTML = ''; }; }

    story.reset(); cap(0);
    var run = null, visible = false;
    async function loopPlay() {
      var my = run;
      try { while (my.alive) { await story.play(my); } } catch (e) { if (e !== 'stop') console.error(e); }
    }
    function start() { if (run && run.alive) return; run = new Run(); loopPlay(); }
    function stop() { if (run) run.stop(); run = null; story.reset(); cap(0); }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { visible = e.isIntersecting; if (visible && !document.hidden) start(); else stop(); });
    }, { threshold: 0.4 });
    io.observe(root);
    function onVis() { if (document.hidden) stop(); else if (visible) start(); }
    document.addEventListener('visibilitychange', onVis);
    return function () {
      io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      stop(); if (story.destroy) story.destroy(); ph.disconnect(); box.innerHTML = '';
    };
  }

  /* --------------------------------------------------- zoomable user flow */
  function mountFlow(root) {
    var IW = 1887, IH = 2902.5;
    var canvas = root.querySelector('[data-flow-canvas]');
    var hint = root.querySelector('[data-flow-hint]');
    canvas.innerHTML = '';
    var im = mk('img', '', '', canvas);
    im.src = A + 'flow.webp'; im.alt = root.getAttribute('data-alt') || ''; im.decoding = 'async'; im.loading = 'lazy'; im.draggable = false;
    var s = 1, x = 0, y = 0, MAX = 2.5;
    function minS() { return Math.min(root.clientWidth / IW, root.clientHeight / IH) * 0.92; }
    function clampPos() {
      var w = root.clientWidth, h = root.clientHeight, iw = IW * s, ih = IH * s, m = 80;
      x = iw <= w ? (w - iw) / 2 : clamp(x, w - iw - m, m);
      y = ih <= h ? (h - ih) / 2 : clamp(y, h - ih - m, m);
    }
    function apply(smooth) {
      clampPos();
      canvas.style.transition = smooth ? 'transform .35s cubic-bezier(.2,.8,.2,1)' : 'none';
      canvas.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
    }
    function zoomAt(f, cx, cy, smooth) {
      var ns = clamp(s * f, minS(), MAX); f = ns / s;
      x = cx - (cx - x) * f; y = cy - (cy - y) * f; s = ns; apply(smooth);
    }
    // start at a readable size, centred on the main path (x ~ 540 in the flow)
    function reset(smooth) { s = clamp(root.clientWidth / 1150, 0.55, 1); x = root.clientWidth / 2 - 540 * s; y = 24; apply(smooth); }
    function used() { if (hint) hint.classList.add('is-hidden'); }
    reset(false);

    var pts = new Map(), last = null, pinch = null;
    function onDown(e) {
      if (e.target.closest('button')) return;
      if (e.pointerType === 'touch' && pts.size === 0 && !e.isPrimary) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      if (e.pointerType !== 'touch' || pts.size === 2) { try { root.setPointerCapture(e.pointerId); } catch (er) {} }
      if (pts.size === 1 && e.pointerType !== 'touch') { last = { x: e.clientX, y: e.clientY }; root.classList.add('is-dragging'); }
      if (pts.size === 2) { var a = Array.from(pts.values()); pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 }; last = null; }
    }
    function onMove(e) {
      if (!pts.has(e.pointerId)) return;
      var p = pts.get(e.pointerId); p.x = e.clientX; p.y = e.clientY;
      var r = root.getBoundingClientRect();
      if (pinch && pts.size === 2) {
        var a = Array.from(pts.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), cx = (a[0].x + a[1].x) / 2, cy = (a[0].y + a[1].y) / 2;
        x += cx - pinch.cx; y += cy - pinch.cy;
        zoomAt(d / pinch.d, cx - r.left, cy - r.top, false);
        pinch = { d: d, cx: cx, cy: cy }; used(); e.preventDefault(); return;
      }
      if (last) { x += e.clientX - last.x; y += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; apply(false); used(); }
      else if (p.type === 'touch' && pts.size === 1) {
        // one finger: horizontal drags pan the flow, vertical ones scroll the page (touch-action: pan-y)
      }
    }
    function onUp(e) { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pts.size === 0) { last = null; root.classList.remove('is-dragging'); } }
    function onWheel(e) {
      if (!(e.ctrlKey || e.metaKey)) return; // plain scrolling keeps scrolling the page
      e.preventDefault();
      var r = root.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, false); used();
    }
    function onKey(e) {
      var k = e.key, step = 60;
      if (k === '+' || k === '=') zoomAt(1.25, root.clientWidth / 2, root.clientHeight / 2, true);
      else if (k === '-' || k === '_') zoomAt(0.8, root.clientWidth / 2, root.clientHeight / 2, true);
      else if (k === '0') reset(true);
      else if (k === 'ArrowLeft') { x += step; apply(true); } else if (k === 'ArrowRight') { x -= step; apply(true); }
      else if (k === 'ArrowUp') { y += step; apply(true); } else if (k === 'ArrowDown') { y -= step; apply(true); }
      else return;
      e.preventDefault(); used();
    }
    function onClick(e) {
      var b = e.target.closest('[data-flow-act]'); if (!b) return;
      var act = b.getAttribute('data-flow-act'), cx = root.clientWidth / 2, cy = root.clientHeight / 2;
      if (act === 'in') zoomAt(1.4, cx, cy, true); else if (act === 'out') zoomAt(1 / 1.4, cx, cy, true); else reset(true);
      used();
    }
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove, { passive: false });
    root.addEventListener('pointerup', onUp); root.addEventListener('pointercancel', onUp);
    root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('keydown', onKey);
    root.addEventListener('click', onClick);
    var ro = new ResizeObserver(function () { apply(false); }); ro.observe(root);
    return function () {
      ro.disconnect();
      root.removeEventListener('pointerdown', onDown); root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', onUp);
      root.removeEventListener('wheel', onWheel); root.removeEventListener('keydown', onKey); root.removeEventListener('click', onClick);
      canvas.innerHTML = '';
    };
  }

  /* ------------------------------------------- static showcase of key screens */
  function mountShowcase(root) {
    var boxes = Array.prototype.slice.call(root.querySelectorAll('[data-phone]'));
    var phones = boxes.map(function (box) {
      var ph = buildPhone(box);
      box.getAttribute('data-shots').split(',').forEach(function (n) { img(n.trim(), '', ph.stage).classList.add('pl-full'); });
      return ph;
    });
    return function () { phones.forEach(function (ph) { ph.disconnect(); }); boxes.forEach(function (b) { b.innerHTML = ''; }); };
  }

  window.PlataCase = { mountFlow: mountFlow, mountStory: mountStory, mountShowcase: mountShowcase };
})();
