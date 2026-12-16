/* Layered cursor-driven 3D parallax depth inside the homepage hero. */
(function () {
  'use strict';

  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!canHover.matches || reducedMotion.matches) return;

  var hero = document.querySelector('.hero');
  if (!hero) return;

  var h1 = hero.querySelector('h1');
  var lead = hero.querySelector('.hero__lead');
  var term = document.getElementById('hero-terminal');
  var grain = hero.querySelector('.hero__grain');
  if (!h1 || !term) return;

  // Inject localized cursor-tracking glare inside the terminal panel
  var glareWrap = document.createElement('span');
  glareWrap.className = 'tilt-glare';
  glareWrap.setAttribute('aria-hidden', 'true');
  var glareSpot = document.createElement('span');
  glareSpot.className = 'tilt-glare__spot';
  glareWrap.appendChild(glareSpot);
  term.appendChild(glareWrap);

  // Spring: stiffness 150, damping 18, mass 1 -> ζ ≈ 0.735, settles smoothly over ~500ms
  var STIFFNESS = 150;
  var DAMPING = 18;
  var SUB_STEP = 1 / 240;

  var PANEL_MAX_DEG = 5;
  var H1_SHIFT_X = 5.5;
  var H1_SHIFT_Y = 4;
  var LEAD_SHIFT_X = 2.5;
  var LEAD_SHIFT_Y = 2;
  var GRAIN_SHIFT = 2.5;

  var nx = 0;
  var ny = 0;
  var vnx = 0;
  var vny = 0;
  var op = 0;
  var vop = 0;

  var tnx = 0;
  var tny = 0;
  var topVal = 0;

  var inViewport = true;
  var keyboardFocused = false;
  var rafId = null;
  var lastTime = 0;
  var willChangeOn = false;
  var termW = 360;
  var termH = 220;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function setWillChange(on) {
    if (willChangeOn === on) return;
    willChangeOn = on;
    var tVal = on ? 'transform' : '';
    term.style.willChange = tVal;
    glareSpot.style.willChange = on ? 'transform, opacity' : '';
    h1.style.willChange = tVal;
    if (lead) lead.style.willChange = tVal;
    if (grain) grain.style.willChange = tVal;
  }

  function clearTransforms() {
    if (!term.classList.contains('is-stagger-pending')) term.style.transform = '';
    glareSpot.style.opacity = '0';
    glareSpot.style.transform = '';
    h1.style.transform = '';
    if (lead && !lead.classList.contains('is-stagger-pending')) lead.style.transform = '';
    if (grain) grain.style.transform = '';
  }

  function render() {
    var intensity = clamp(op, 0, 1);
    if (intensity < 0.002 && Math.abs(nx) < 0.002 && Math.abs(ny) < 0.002) {
      clearTransforms();
      return;
    }

    // 1. Terminal panel tilts ±5° with cursor-tracking glare (skip while load-in stagger owns transform)
    if (!term.classList.contains('is-stagger-pending')) {
      var rotY = clamp(nx * PANEL_MAX_DEG, -PANEL_MAX_DEG, PANEL_MAX_DEG);
      var rotX = clamp(-ny * PANEL_MAX_DEG, -PANEL_MAX_DEG, PANEL_MAX_DEG);
      term.style.transform =
        'perspective(900px) rotateX(' + rotX.toFixed(3) + 'deg) rotateY(' + rotY.toFixed(3) + 'deg)';
    }

    var gx = nx * (termW * 0.46);
    var gy = ny * (termH * 0.46);
    glareSpot.style.opacity = intensity.toFixed(4);
    glareSpot.style.transform = 'translate3d(' + gx.toFixed(2) + 'px, ' + gy.toFixed(2) + 'px, 0)';

    // 2. Headline shifts 4-6px opposite cursor for layered depth (CTAs stay 0px stable)
    var hx = (-nx * H1_SHIFT_X).toFixed(2);
    var hy = (-ny * H1_SHIFT_Y).toFixed(2);
    h1.style.transform = 'translate3d(' + hx + 'px, ' + hy + 'px, 0)';

    if (lead && !lead.classList.contains('is-stagger-pending')) {
      var lx = (-nx * LEAD_SHIFT_X).toFixed(2);
      var ly = (-ny * LEAD_SHIFT_Y).toFixed(2);
      lead.style.transform = 'translate3d(' + lx + 'px, ' + ly + 'px, 0)';
    }

    // 3. Background grain shifts 2-3px
    if (grain) {
      var bgx = (nx * GRAIN_SHIFT).toFixed(2);
      var bgy = (ny * GRAIN_SHIFT).toFixed(2);
      grain.style.transform = 'translate3d(' + bgx + 'px, ' + bgy + 'px, 0)';
    }
  }

  function tick(now) {
    if (!inViewport) {
      rafId = null;
      return;
    }

    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var rem = dt;
    while (rem > 0) {
      var step = Math.min(rem, SUB_STEP);
      var anx = STIFFNESS * (tnx - nx) - DAMPING * vnx;
      var any = STIFFNESS * (tny - ny) - DAMPING * vny;
      var aop = STIFFNESS * (topVal - op) - DAMPING * vop;

      vnx += anx * step;
      vny += any * step;
      vop += aop * step;

      nx += vnx * step;
      ny += vny * step;
      op += vop * step;

      rem -= step;
    }

    var settled =
      Math.abs(tnx - nx) < 0.002 &&
      Math.abs(tny - ny) < 0.002 &&
      Math.abs(topVal - op) < 0.002 &&
      Math.abs(vnx) < 0.01 &&
      Math.abs(vny) < 0.01 &&
      Math.abs(vop) < 0.01;

    if (settled) {
      nx = tnx;
      ny = tny;
      op = topVal;
      vnx = 0;
      vny = 0;
      vop = 0;
      render();
      if (topVal === 0) {
        setWillChange(false);
      }
      rafId = null;
      return;
    }

    setWillChange(true);
    render();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!inViewport) return;
    setWillChange(true);
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function resetToRest() {
    tnx = 0;
    tny = 0;
    topVal = 0;
    startLoop();
  }

  hero.addEventListener(
    'pointermove',
    function (e) {
      if (e.pointerType !== 'mouse' || !inViewport || keyboardFocused) return;
      var r = hero.getBoundingClientRect();
      var tr = term.getBoundingClientRect();
      termW = tr.width || 360;
      termH = tr.height || 220;

      var cx = r.left + r.width * 0.5;
      var cy = r.top + r.height * 0.5;
      tnx = clamp((e.clientX - cx) / (r.width * 0.5), -1, 1);
      tny = clamp((e.clientY - cy) / (r.height * 0.5), -1, 1);
      topVal = 1;
      startLoop();
    },
    { passive: true }
  );

  hero.addEventListener(
    'pointerleave',
    function (e) {
      if (e.pointerType !== 'mouse') return;
      resetToRest();
    },
    { passive: true }
  );

  // Keyboard focus inside hero settles to a flat, rock-steady state
  hero.addEventListener('focusin', function (e) {
    if (e.target && e.target.matches(':focus-visible')) {
      keyboardFocused = true;
      resetToRest();
    }
  });

  hero.addEventListener('focusout', function () {
    keyboardFocused = false;
  });

  // Pause & reset when hero scrolls off-screen
  if (typeof IntersectionObserver === 'function') {
    var io = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          inViewport = entries[i].isIntersecting;
          if (!inViewport) {
            if (rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
            nx = 0;
            ny = 0;
            vnx = 0;
            vny = 0;
            op = 0;
            vop = 0;
            tnx = 0;
            tny = 0;
            topVal = 0;
            clearTransforms();
            setWillChange(false);
          }
        }
      },
      { threshold: 0 }
    );
    io.observe(hero);
  }
})();
