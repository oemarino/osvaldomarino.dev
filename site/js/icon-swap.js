/* Reusable spring-driven icon-swap utility: scale 0.6 + 4px blur + ±30° rotate with midpoint overlap. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Spring: stiffness 560, damping 28, mass 1 -> ζ ≈ 0.592, subtle overshoot, settles ~260ms
  var STIFFNESS = 560;
  var DAMPING = 28;
  var SUB_STEP = 1 / 240;

  var states = new WeakMap();

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function getOrCreate(button) {
    var st = states.get(button);
    if (st) return st;

    var iconA = button.querySelector('[data-icon-state="a"]');
    var iconB = button.querySelector('[data-icon-state="b"]');
    if (!iconA || !iconB) return null;

    var initial = button.getAttribute('data-icon-current') === 'b' ? 1 : 0;
    st = {
      button: button,
      iconA: iconA,
      iconB: iconB,
      p: initial,
      v: 0,
      target: initial,
      rafId: null,
      lastTime: 0,
    };
    states.set(button, st);
    return st;
  }

  function setWillChange(st, active) {
    var val = active ? 'transform, opacity, filter' : '';
    st.iconA.style.willChange = val;
    st.iconB.style.willChange = val;
  }

  function renderRest(st) {
    var isB = st.target === 1;
    st.iconA.style.opacity = isB ? '0' : '1';
    st.iconA.style.transform = isB ? 'scale(0.6) rotate(30deg)' : 'scale(1) rotate(0deg)';
    st.iconA.style.filter = isB ? 'blur(4px)' : '';

    st.iconB.style.opacity = isB ? '1' : '0';
    st.iconB.style.transform = isB ? 'scale(1) rotate(0deg)' : 'scale(0.6) rotate(-30deg)';
    st.iconB.style.filter = isB ? '' : 'blur(4px)';

    st.button.setAttribute('data-icon-current', isB ? 'b' : 'a');
  }

  function renderFrame(st) {
    var p = st.p;

    // Overlapping windows [0..0.65] for A and [0.35..1.0] for B keep the button never empty
    var outRaw = p / 0.65;
    var outClamped = clamp(outRaw, 0, 1);
    var scaleA = 1 - 0.4 * Math.min(1, outRaw); // allows natural overshoot when p < 0
    var rotA = 30 * Math.min(1, outRaw);
    var blurA = 4 * outClamped;
    var opA = 1 - outClamped;

    var inRaw = (p - 0.35) / 0.65;
    var inClamped = clamp(inRaw, 0, 1);
    var inSpring = Math.max(0, inRaw); // allows natural overshoot when p > 1
    var scaleB = 0.6 + 0.4 * inSpring;
    var rotB = -30 * (1 - inSpring);
    var blurB = 4 * (1 - inClamped);
    var opB = inClamped;

    st.iconA.style.opacity = opA.toFixed(3);
    st.iconA.style.transform =
      'scale(' + scaleA.toFixed(4) + ') rotate(' + rotA.toFixed(2) + 'deg)';
    st.iconA.style.filter = blurA > 0.05 ? 'blur(' + blurA.toFixed(2) + 'px)' : '';

    st.iconB.style.opacity = opB.toFixed(3);
    st.iconB.style.transform =
      'scale(' + scaleB.toFixed(4) + ') rotate(' + rotB.toFixed(2) + 'deg)';
    st.iconB.style.filter = blurB > 0.05 ? 'blur(' + blurB.toFixed(2) + 'px)' : '';
  }

  function tick(st, now) {
    var dt = Math.min((now - st.lastTime) / 1000, 0.032);
    st.lastTime = now;

    var rem = dt;
    while (rem > 0) {
      var step = Math.min(rem, SUB_STEP);
      var accel = STIFFNESS * (st.target - st.p) - DAMPING * st.v;
      st.v += accel * step;
      st.p += st.v * step;
      rem -= step;
    }

    renderFrame(st);

    var settled = Math.abs(st.target - st.p) < 0.002 && Math.abs(st.v) < 0.015;
    if (settled) {
      st.p = st.target;
      st.v = 0;
      renderRest(st);
      setWillChange(st, false);
      st.rafId = null;
      return;
    }

    st.rafId = requestAnimationFrame(function (nextNow) {
      tick(st, nextNow);
    });
  }

  function normalizeTarget(toState) {
    if (toState === true || toState === 'b' || toState === 1) return 1;
    return 0;
  }

  function swap(button, toState) {
    if (!button) return;
    var st = getOrCreate(button);
    if (!st) return;

    var nextTarget = normalizeTarget(toState);
    st.target = nextTarget;
    button.setAttribute('data-icon-current', nextTarget === 1 ? 'b' : 'a');

    if (reducedMotion.matches) {
      if (st.rafId !== null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      st.p = nextTarget;
      st.v = 0;
      st.iconA.style.transform = 'none';
      st.iconA.style.filter = '';
      st.iconA.style.opacity = nextTarget === 1 ? '0' : '1';
      st.iconB.style.transform = 'none';
      st.iconB.style.filter = '';
      st.iconB.style.opacity = nextTarget === 1 ? '1' : '0';
      setWillChange(st, false);
      return;
    }

    setWillChange(st, true);
    if (st.rafId === null) {
      st.lastTime = performance.now();
      st.rafId = requestAnimationFrame(function (now) {
        tick(st, now);
      });
    }
  }

  function setImmediate(button, toState) {
    if (!button) return;
    var st = getOrCreate(button);
    if (!st) return;

    if (st.rafId !== null) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
    var nextTarget = normalizeTarget(toState);
    st.p = nextTarget;
    st.v = 0;
    st.target = nextTarget;
    renderRest(st);
    setWillChange(st, false);
  }

  window.IconSwap = {
    swap: swap,
    setImmediate: setImmediate,
  };
})();
