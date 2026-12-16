/* Magnetic hover parallax for hero primary CTA(s). */
(function () {
  'use strict';

  // Disable entirely on touch / coarse-pointer devices and under reduced motion
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  if (!canHover.matches || reducedMotion.matches) return;

  var targets = document.querySelectorAll('[data-magnetic]');
  if (!targets.length) return;

  // Spring: stiffness 150, damping 15, mass 1
  // ζ = 15 / (2 * √150) ≈ 0.612 -> attracted feel, soft ~8.8% overshoot settle (~410ms)
  var STIFFNESS = 150;
  var DAMPING = 15;
  var MASS = 1;
  var SUB_STEP = 1 / 240;

  var FIELD_RADIUS = 80;    // px outside button edges
  var MAX_SHELL_SHIFT = 6;  // px max shell translation
  var LABEL_EXTRA = 0.40;   // label travels 40% further than shell (total 1.40x)
  var ARROW_EXTRA = 0.75;   // arrow travels furthest (total 1.75x)

  var items = [];

  for (var i = 0; i < targets.length; i++) {
    var el = targets[i];
    var label = el.querySelector('.cta-primary__label');
    var arrow = el.querySelector('.cta-primary__arrow');
    if (!label || !arrow) continue;

    items.push({
      el: el,
      label: label,
      arrow: arrow,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      tx: 0,
      ty: 0,
      engaged: false,
      willChangeOn: false,
    });
  }

  if (!items.length) return;

  var rafId = null;
  var lastTime = 0;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function setItemWillChange(item, active) {
    if (item.willChangeOn === active) return;
    item.willChangeOn = active;
    var val = active ? 'transform' : '';
    item.el.style.willChange = val;
    item.label.style.willChange = val;
    item.arrow.style.willChange = val;
  }

  function applyTransforms(item) {
    if (
      Math.abs(item.x) < 0.01 &&
      Math.abs(item.y) < 0.01 &&
      item.tx === 0 &&
      item.ty === 0
    ) {
      item.el.style.transform = '';
      item.label.style.transform = '';
      item.arrow.style.transform = '';
      return;
    }

    var lx = item.x * LABEL_EXTRA;
    var ly = item.y * LABEL_EXTRA;
    var ax = item.x * ARROW_EXTRA;
    var ay = item.y * ARROW_EXTRA;

    item.el.style.transform =
      'translate3d(' + item.x.toFixed(3) + 'px, ' + item.y.toFixed(3) + 'px, 0)';
    item.label.style.transform =
      'translate3d(' + lx.toFixed(3) + 'px, ' + ly.toFixed(3) + 'px, 0)';
    item.arrow.style.transform =
      'translate3d(' + ax.toFixed(3) + 'px, ' + ay.toFixed(3) + 'px, 0)';
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var anyActive = false;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];

      var remaining = dt;
      while (remaining > 0) {
        var step = Math.min(remaining, SUB_STEP);
        var ax = (STIFFNESS * (item.tx - item.x) - DAMPING * item.vx) / MASS;
        var ay = (STIFFNESS * (item.ty - item.y) - DAMPING * item.vy) / MASS;
        item.vx += ax * step;
        item.vy += ay * step;
        item.x += item.vx * step;
        item.y += item.vy * step;
        remaining -= step;
      }

      var settled =
        Math.abs(item.tx - item.x) < 0.015 &&
        Math.abs(item.ty - item.y) < 0.015 &&
        Math.abs(item.vx) < 0.05 &&
        Math.abs(item.vy) < 0.05;

      if (settled) {
        item.x = item.tx;
        item.y = item.ty;
        item.vx = 0;
        item.vy = 0;
        applyTransforms(item);
        if (item.tx === 0 && item.ty === 0) {
          setItemWillChange(item, false);
        }
      } else {
        setItemWillChange(item, true);
        applyTransforms(item);
        anyActive = true;
      }
    }

    if (anyActive) {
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

  function onPointerMove(e) {
    if (e.pointerType !== 'mouse' || reducedMotion.matches) return;

    var mx = e.clientX;
    var my = e.clientY;
    var needsLoop = false;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var rect = item.el.getBoundingClientRect();

      // Subtract current translation so the resting hit zone never drifts
      var left = rect.left - item.x;
      var right = rect.right - item.x;
      var top = rect.top - item.y;
      var bottom = rect.bottom - item.y;

      var nearX = clamp(mx, left, right);
      var nearY = clamp(my, top, bottom);
      var edgeDist = Math.hypot(mx - nearX, my - nearY);

      if (edgeDist < FIELD_RADIUS) {
        var strength = Math.pow(1 - edgeDist / FIELD_RADIUS, 1.15);
        var cx = (left + right) * 0.5;
        var cy = (top + bottom) * 0.5;
        var halfW = (right - left) * 0.5;
        var halfH = (bottom - top) * 0.5;

        var nx = clamp((mx - cx) / (halfW + FIELD_RADIUS * 0.5), -1, 1);
        var ny = clamp((my - cy) / (halfH + FIELD_RADIUS * 0.5), -1, 1);
        var mag = Math.hypot(nx, ny);
        if (mag > 1) {
          nx /= mag;
          ny /= mag;
        }

        item.tx = nx * MAX_SHELL_SHIFT * strength;
        item.ty = ny * MAX_SHELL_SHIFT * strength;
        item.engaged = true;
        needsLoop = true;
      } else if (item.engaged || item.tx !== 0 || item.ty !== 0) {
        item.tx = 0;
        item.ty = 0;
        item.engaged = false;
        needsLoop = true;
      }
    }

    if (needsLoop) {
      startLoop();
    }
  }

  function resetAll() {
    var needsLoop = false;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.engaged || item.tx !== 0 || item.ty !== 0 || item.x !== 0 || item.y !== 0) {
        item.tx = 0;
        item.ty = 0;
        item.engaged = false;
        needsLoop = true;
      }
    }
    if (needsLoop) {
      startLoop();
    }
  }

  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', resetAll, { passive: true });
  window.addEventListener('blur', resetAll, { passive: true });
})();
