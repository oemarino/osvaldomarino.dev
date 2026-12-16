/* 3D spring tilt + cursor-tracking glare + parallax depth for cards across the site. */
(function () {
  'use strict';

  // Disable entirely on touch / coarse-pointer devices and under reduced motion
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!canHover.matches || reducedMotion.matches) return;

  var cards = Array.prototype.slice.call(
    document.querySelectorAll(
      '.card:not(.article-card):not(.blog-search-empty), .stat-item, .writeup-row, .post-pager__card'
    )
  );
  if (!cards.length) return;

  // Spring: stiffness 180, damping 18, mass 1 -> ζ ≈ 0.671, subtle lag & ~400ms settle on exit
  var STIFFNESS = 180;
  var DAMPING = 18;
  var SUB_STEP = 1 / 240;

  var MAX_DEG = 7;        // Up to ±7° on standard cards; scaled gently on wide full-width panels
  var PARALLAX_PX = 3.5;

  var items = cards.map(function (card) {
    // Inject clipped glare layer (GPU transform + opacity only)
    var glareWrap = document.createElement('span');
    glareWrap.className = 'tilt-glare';
    glareWrap.setAttribute('aria-hidden', 'true');

    var glareSpot = document.createElement('span');
    glareSpot.className = 'tilt-glare__spot';
    glareWrap.appendChild(glareSpot);
    card.appendChild(glareWrap);

    // Select parallax elements that do NOT wrap .card-stretch-link
    // (transforming an ancestor of .card-stretch-link would trap its position:absolute ::after)
    var parallaxEls = Array.prototype.slice.call(
      card.querySelectorAll(
        '.project__metric, .project__cta, .blog-card__result, .stat-item__num, .glance h3, .certs h2, .tools-card h2, .post-pager__title'
      )
    );

    return {
      card: card,
      glareSpot: glareSpot,
      parallaxEls: parallaxEls,
      nx: 0,
      ny: 0,
      vnx: 0,
      vny: 0,
      op: 0,
      vop: 0,
      tnx: 0,
      tny: 0,
      top: 0,
      w: 0,
      h: 0,
      maxDeg: MAX_DEG,
      active: false,
      willChangeOn: false,
    };
  });

  var rafId = null;
  var lastTime = 0;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function updateDimensions(it) {
    var r = it.card.getBoundingClientRect();
    it.w = r.width || 300;
    it.h = r.height || 260;
    // Keep full ±7° on compact/grid cards, temper slightly on wide full-width panels
    var maxSpan = Math.max(it.w, it.h);
    it.maxDeg = maxSpan > 520 ? clamp(2600 / maxSpan, 2.5, MAX_DEG) : MAX_DEG;
    return r;
  }

  function setWillChange(it, on) {
    if (it.willChangeOn === on) return;
    it.willChangeOn = on;
    it.card.style.willChange = on ? 'transform' : '';
    it.glareSpot.style.willChange = on ? 'transform, opacity' : '';
    for (var i = 0; i < it.parallaxEls.length; i++) {
      it.parallaxEls[i].style.willChange = on ? 'transform' : '';
    }
  }

  function renderItem(it) {
    var deg = it.maxDeg;
    var rotY = clamp(it.nx * deg, -deg, deg);
    var rotX = clamp(-it.ny * deg, -deg, deg);
    var intensity = clamp(it.op, 0, 1);

    if (intensity < 0.002 && Math.abs(rotX) < 0.02 && Math.abs(rotY) < 0.02) {
      it.card.style.transform = '';
      it.card.style.boxShadow = '';
      it.glareSpot.style.opacity = '0';
      it.glareSpot.style.transform = '';
      for (var i = 0; i < it.parallaxEls.length; i++) {
        it.parallaxEls[i].style.transform = '';
      }
      return;
    }

    var liftY = -2 * intensity;
    it.card.style.transform =
      'perspective(900px) ' +
      'translate3d(0, ' + liftY.toFixed(2) + 'px, 0) ' +
      'rotateX(' + rotX.toFixed(3) + 'deg) ' +
      'rotateY(' + rotY.toFixed(3) + 'deg)';

    // Dynamic shadow shifts opposite tilt direction and deepens subtly
    var sx = (-rotY * 1.4).toFixed(2);
    var sy = (8 + rotX * 1.1).toFixed(2);
    var alpha = (0.34 * intensity).toFixed(3);
    it.card.style.boxShadow = sx + 'px ' + sy + 'px 24px rgba(0, 0, 0, ' + alpha + ')';

    // Cursor-centered radial glare (transform + opacity only)
    var gx = it.nx * (it.w * 0.48);
    var gy = it.ny * (it.h * 0.48);
    it.glareSpot.style.opacity = intensity.toFixed(4);
    it.glareSpot.style.transform =
      'translate3d(' + gx.toFixed(2) + 'px, ' + gy.toFixed(2) + 'px, 0)';

    // Content parallax shift opposite the tilt
    var px = (-it.nx * PARALLAX_PX).toFixed(2);
    var py = (-it.ny * PARALLAX_PX).toFixed(2);
    for (var j = 0; j < it.parallaxEls.length; j++) {
      it.parallaxEls[j].style.transform = 'translate3d(' + px + 'px, ' + py + 'px, 0)';
    }
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var anyRunning = false;

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.active && !it.willChangeOn) continue;

      var remaining = dt;
      while (remaining > 0) {
        var step = Math.min(remaining, SUB_STEP);
        var anx = STIFFNESS * (it.tnx - it.nx) - DAMPING * it.vnx;
        var any = STIFFNESS * (it.tny - it.ny) - DAMPING * it.vny;
        var aop = STIFFNESS * (it.top - it.op) - DAMPING * it.vop;

        it.vnx += anx * step;
        it.vny += any * step;
        it.vop += aop * step;

        it.nx += it.vnx * step;
        it.ny += it.vny * step;
        it.op += it.vop * step;

        remaining -= step;
      }

      var settled =
        Math.abs(it.tnx - it.nx) < 0.002 &&
        Math.abs(it.tny - it.ny) < 0.002 &&
        Math.abs(it.top - it.op) < 0.002 &&
        Math.abs(it.vnx) < 0.01 &&
        Math.abs(it.vny) < 0.01 &&
        Math.abs(it.vop) < 0.01;

      if (settled) {
        it.nx = it.tnx;
        it.ny = it.tny;
        it.op = it.top;
        it.vnx = 0;
        it.vny = 0;
        it.vop = 0;
        renderItem(it);
        if (!it.active) {
          setWillChange(it, false);
        }
      } else {
        setWillChange(it, true);
        renderItem(it);
        anyRunning = true;
      }
    }

    if (anyRunning) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  for (var k = 0; k < items.length; k++) {
    (function (it) {
      it.card.classList.add('is-tilt-ready');

      it.card.addEventListener(
        'pointerenter',
        function (e) {
          if (e.pointerType !== 'mouse' || reducedMotion.matches) return;
          updateDimensions(it);
          it.active = true;
          it.top = 1;
          setWillChange(it, true);
          startLoop();
        },
        { passive: true }
      );

      it.card.addEventListener(
        'pointermove',
        function (e) {
          if (e.pointerType !== 'mouse' || reducedMotion.matches) return;
          var r = updateDimensions(it);
          var cx = r.left + r.width * 0.5;
          var cy = r.top + r.height * 0.5;
          it.tnx = clamp((e.clientX - cx) / (r.width * 0.5), -1, 1);
          it.tny = clamp((e.clientY - cy) / (r.height * 0.5), -1, 1);
          it.active = true;
          it.top = 1;
          setWillChange(it, true);
          startLoop();
        },
        { passive: true }
      );

      it.card.addEventListener(
        'pointerleave',
        function (e) {
          if (e.pointerType !== 'mouse') return;
          it.active = false;
          it.tnx = 0;
          it.tny = 0;
          it.top = 0;
          startLoop();
        },
        { passive: true }
      );
    })(items[k]);
  }
})();
