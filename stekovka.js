/* T-Bank promo case (Stekovka): scroll-driven browser windows.
 *
 * The page (TBankPromo.dc.html) renders empty scroll scenes; this file fills them and returns
 * cleanup functions. Layers are WebP exports of the Figma "главная" frames (1582 x 1000),
 * positioned in layout coordinates and scaled to the window width.
 *
 *   StekovkaCase.mountConnect(el)    -> cleanup()   two plugs connect, the hero text changes
 *   StekovkaCase.mountBuildings(el)  -> cleanup()   the three city buildings move around in a loop
 */
(function () {
  'use strict';
  var A = 'assets/stekovka-';
  var W = 1582, H = 1000;
  var reducedMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ---------------------------------------------------------------- helpers */
  function mk(tag, cls, css, parent) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (css) el.style.cssText = css;
    if (parent) parent.appendChild(el);
    return el;
  }
  function layer(name, x, y, w, parent, alt) {
    var el = mk('img', 'stk-layer', 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px', parent);
    el.src = A + name + '.webp';
    el.alt = alt || '';
    el.decoding = 'async';
    el.draggable = false;
    return el;
  }
  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function range(p, a, b) { return clamp((p - a) / (b - a)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  /* Window + stage scaled to the window width; scroll progress 0..1 while the panel is pinned */
  function scene(root, build, render) {
    var panel = root.querySelector('.stk-panel');
    if (!panel) return function () {};
    var win = mk('div', 'stk-window', '', panel);
    win.setAttribute('aria-hidden', 'true');
    var stage = mk('div', 'stk-stage', '', win);
    build(stage);

    // The window fits the panel (88% of its width, or less if the panel is short), and the pinned
    // panel sits exactly in the middle of the screen.
    var ro = null;
    var fit = function () {
      var pw = panel.clientWidth, ph = panel.clientHeight;
      var ww = Math.min(pw * 0.88, ph * 0.86 * W / H);
      win.style.width = ww + 'px';
      win.style.setProperty('--stk-scale', ww / W);
      if (!(reducedMq && reducedMq.matches)) panel.style.top = Math.max(16, (window.innerHeight - ph) / 2) + 'px';
      else panel.style.top = '';
    };
    if ('ResizeObserver' in window) { ro = new ResizeObserver(fit); ro.observe(panel); }
    window.addEventListener('resize', fit);
    fit();

    var raf = 0;
    var update = function () {
      raf = 0;
      if (reducedMq && reducedMq.matches) { render(null); return; }
      var r = root.getBoundingClientRect();
      var top = parseFloat(getComputedStyle(panel).top) || 0;
      var total = r.height - panel.offsetHeight;
      render(total > 0 ? clamp((top - r.top) / total) : 0);
    };
    var onScroll = function () { if (!raf) raf = requestAnimationFrame(update); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    if (reducedMq && reducedMq.addEventListener) reducedMq.addEventListener('change', onScroll);
    update();

    return function () {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('resize', fit);
      if (reducedMq && reducedMq.removeEventListener) reducedMq.removeEventListener('change', onScroll);
      if (ro) ro.disconnect();
      if (win.parentNode) win.parentNode.removeChild(win);
      panel.style.top = '';
    };
  }

  /* ------------------------------------------------- 1. plugs connect */
  // Offsets measured between the two Figma states (601:92027 -> 601:92176)
  var TOP = { x: 66.01, y: 48.26 };   // the upper plug moves down-right
  var BOT = { x: 54.10, y: 50.57 };   // the lower plug starts offset and arrives in place

  function mountConnect(root) {
    var el = {};
    return scene(root, function (s) {
      layer('ribbon', 484, 0, 1098, s);
      el.top = layer('plug-top', 721, 0, 533, s);
      el.bot = layer('plug-bottom', 1084, 290, 499, s);
      layer('dots', 1196, 659, 83, s);
      el.textStart = layer('text-start', 161, 463, 780, s);
      el.textEnd = layer('text-end', 164, 454, 413, s);
      mk('div', 'stk-glass', 'left:452px;width:680px', s);
      layer('menu-start', 452, 63, 680, s);
      layer('titlebar', 0, 0, 1582, s);
    }, function (p) {
      if (p === null) p = 1;   // reduced motion: show the connected state
      var c = ease(range(p, 0.12, 0.72));
      el.top.style.transform = 'translate(' + TOP.x * c + 'px,' + TOP.y * c + 'px)';
      el.bot.style.transform = 'translate(' + BOT.x * (1 - c) + 'px,' + BOT.y * (1 - c) + 'px)';
      var out = ease(range(p, 0.15, 0.42));
      el.textStart.style.opacity = 1 - out;
      el.textStart.style.transform = 'translateY(' + (-24 * out) + 'px)';
      var inn = ease(range(p, 0.5, 0.78));
      el.textEnd.style.opacity = inn;
      el.textEnd.style.transform = 'translateY(' + 24 * (1 - inn) + 'px)';
    });
  }

  /* ------------------------------------------------- 2. buildings loop */
  // dx/top/w: image position relative to the slot centre (layout coordinates)
  var BUILDINGS = [
    { name: 'b-kremlin', dx: -207.5, top: 215.0, w: 460.5 },
    { name: 'b-nn',      dx: -214.0, top: 241.0, w: 483.5 },
    { name: 'b-theater', dx: -251.0, top: 252.0, w: 523.5 }
  ];
  var CENTER = 791.5, STEP = 705.75;   // slot centre and spacing from the layout

  function mountBuildings(root) {
    var n = BUILDINGS.length, ring = n * 2;   // two copies, so the wrap-around happens far off screen
    var items = [];
    return scene(root, function (s) {
      for (var i = 0; i < ring; i++) {
        var b = BUILDINGS[i % n];
        items.push({ img: layer(b.name, CENTER + b.dx, b.top, b.w, s), base: i - 1 });   // 0 left, 1 centre, 2 right
      }
      layer('easter-caption', 581, 699.5, 473, s);
      layer('titlebar', 0, 0, 1582, s);
    }, function (p) {
      if (p === null) p = 0;   // reduced motion: the layout as designed
      // n steps per pass; each step holds briefly at both ends so a building settles in the centre
      var raw = p * n;
      var step = Math.min(Math.floor(raw), n - 1);
      var t = step + ease(clamp((raw - step - 0.12) / 0.76));
      items.forEach(function (it) {
        var slot = (((it.base - t + ring / 2) % ring) + ring) % ring - ring / 2;
        it.img.style.transform = 'translateX(' + slot * STEP + 'px)';
        it.img.style.visibility = Math.abs(slot) > 2 ? 'hidden' : 'visible';
      });
    });
  }

  window.StekovkaCase = { mountConnect: mountConnect, mountBuildings: mountBuildings };
})();
