/* Dark/light header theme toggle with spring-driven squash-and-stretch physics. */
(function () {
  'use strict';

  var STORAGE_KEY = 'theme';

  // Spring parameters: stiffness 500, damping 30, mass 1
  // Damping ratio ζ = 30 / (2 * √500) ≈ 0.671 -> ~5.8% overshoot, settles ~290ms
  var STIFFNESS = 500;
  var DAMPING = 30;
  var MASS = 1;

  // Geometry: 50×28px pill, 1px border + 2px padding (3px inset), 22px knob -> 22px travel
  var TRAVEL_PX = 22;
  // Analytical peak velocity of (k=500, c=30, m=1) unit step is ~10.50 units/s
  var V_PEAK = 10.5;
  var MAX_STRETCH_X = 0.30; // peaks at scaleX ~1.30
  var MAX_SQUASH_Y = 0.15;  // peaks at scaleY ~0.85

  var SUB_STEP = 1 / 240;
  var THEME_FADE_MS = 280;

  var btn = document.getElementById('theme-toggle');
  if (!btn) return;

  var trackFill = btn.querySelector('.theme-toggle__track-fill');
  var knob = btn.querySelector('.theme-toggle__knob');
  var moonIcon = btn.querySelector('.theme-toggle__icon--moon');
  var sunIcon = btn.querySelector('.theme-toggle__icon--sun');
  if (!trackFill || !knob || !moonIcon || !sunIcon) return;

  var root = document.documentElement;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var isLight = root.getAttribute('data-theme') === 'light';
  var appliedTheme = isLight ? 'light' : 'dark';

  // Simulation state (x = 0 is dark/left, x = 1 is light/right)
  var x = isLight ? 1 : 0;
  var v = 0;
  var target = x;
  var originX = isLight ? 100 : 0;
  var rafId = null;
  var lastTime = 0;
  var themeTimer = null;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function persistTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (e) {
      /* Ignore storage quota / privacy errors */
    }
  }

  function applyTheme(theme, animateColors) {
    if (appliedTheme === theme) return;
    appliedTheme = theme;

    if (animateColors) {
      root.classList.add('theme-transitioning');
      clearTimeout(themeTimer);
      themeTimer = setTimeout(function () {
        root.classList.remove('theme-transitioning');
      }, THEME_FADE_MS + 40);
    } else {
      clearTimeout(themeTimer);
      root.classList.remove('theme-transitioning');
    }

    root.setAttribute('data-theme', theme);
  }

  function renderRest(pos) {
    var tx = pos * TRAVEL_PX;
    knob.style.transformOrigin = (pos > 0.5 ? 100 : 0) + '% 50%';
    knob.style.transform = 'translate3d(' + tx + 'px, 0, 0) scale(1, 1)';
    knob.style.opacity = '1';
    trackFill.style.opacity = String(pos);
  }

  function setWillChange(active) {
    knob.style.willChange = active ? 'transform' : '';
    trackFill.style.willChange = active ? 'opacity' : '';
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    setWillChange(false);
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    // 240Hz sub-stepping keeps spring identical across 60Hz/120Hz/144Hz displays
    var remaining = dt;
    while (remaining > 0) {
      var step = Math.min(remaining, SUB_STEP);
      var accel = (STIFFNESS * (target - x) - DAMPING * v) / MASS;
      v += accel * step;
      x += v * step;
      remaining -= step;
    }

    // Flip page theme in sync as the knob crosses the midpoint
    var desiredTheme = target === 1 ? 'light' : 'dark';
    if (appliedTheme !== desiredTheme) {
      if ((target === 1 && x >= 0.5) || (target === 0 && x <= 0.5)) {
        applyTheme(desiredTheme, true);
      }
    }

    // Settle cleanly to exact rest state
    if (Math.abs(target - x) < 0.001 && Math.abs(v) < 0.008) {
      x = target;
      v = 0;
      applyTheme(desiredTheme, true);
      renderRest(x);
      stopLoop();
      return;
    }

    // Anchor transform-origin to the trailing edge.
    // Because scale returns to (1, 1) whenever v crosses 0, mid-flight reversals
    // flip origin at scale(1, 1) with zero visual jump.
    if (v > 0.05) {
      originX = 0;
    } else if (v < -0.05) {
      originX = 100;
    }

    var speedRatio = Math.min(1, Math.abs(v) / V_PEAK);
    var scaleX = 1 + MAX_STRETCH_X * speedRatio;
    var scaleY = 1 - MAX_SQUASH_Y * speedRatio;
    var tx = x * TRAVEL_PX;

    knob.style.transformOrigin = originX + '% 50%';
    knob.style.transform =
      'translate3d(' + tx.toFixed(3) + 'px, 0, 0) scale(' + scaleX.toFixed(4) + ', ' + scaleY.toFixed(4) + ')';

    trackFill.style.opacity = clamp(x, 0, 1).toFixed(4);

    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    setWillChange(true);
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function applyReducedMotion(nextPos, nextTheme) {
    stopLoop();
    x = nextPos;
    v = 0;

    // Theme swaps instantly under reduced motion
    applyTheme(nextTheme, false);

    // Knob slides with a 120ms opacity fade and zero stretch
    knob.style.transformOrigin = '50% 50%';
    knob.style.transform = 'translate3d(' + (nextPos * TRAVEL_PX) + 'px, 0, 0) scale(1, 1)';
    trackFill.style.opacity = String(nextPos);

    if (typeof knob.animate === 'function') {
      knob.animate([{ opacity: 0.35 }, { opacity: 1 }], {
        duration: 120,
        easing: 'ease-out',
      });
    }
  }

  function toggleTheme() {
    isLight = !isLight;
    target = isLight ? 1 : 0;
    var nextTheme = isLight ? 'light' : 'dark';

    // Update aria-checked, aria-label, and storage immediately on toggle, not after animation
    btn.setAttribute('aria-checked', String(isLight));
    btn.setAttribute('aria-label', isLight ? 'Switch to dark theme' : 'Switch to light theme');
    persistTheme(nextTheme);

    if (window.IconSwap) {
      window.IconSwap.swap(btn, isLight ? 'b' : 'a');
    }

    if (reducedMotion.matches) {
      applyReducedMotion(target, nextTheme);
      return;
    }

    startLoop();
  }

  // Initialize resting UI state to match theme-init.js
  btn.setAttribute('aria-checked', String(isLight));
  btn.setAttribute('aria-label', isLight ? 'Switch to dark theme' : 'Switch to light theme');
  renderRest(x);
  if (window.IconSwap) {
    window.IconSwap.setImmediate(btn, isLight ? 'b' : 'a');
  }

  // Native <button> click handles mouse, touch, Space, and Enter
  btn.addEventListener('click', toggleTheme);
})();
