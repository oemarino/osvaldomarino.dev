/* Liquid-fill "Found this useful" heart for blog posts (SVG clip-path + damped wave slosh). */
(function () {
  'use strict';

  var btn = document.getElementById('useful-heart');
  if (!btn) return;

  var iconEl = btn.querySelector('.useful-heart__icon');
  var liquidFront = btn.querySelector('.useful-heart__liquid');
  var liquidBack = btn.querySelector('.useful-heart__liquid-back');
  var labelEl = btn.querySelector('.useful-heart__label');
  var noteEl = document.getElementById('useful-note');
  if (!iconEl || !liquidFront || !liquidBack) return;

  var slug = btn.getAttribute('data-slug') || window.location.pathname;
  var STORAGE_KEY = 'useful:' + slug;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ViewBox vertical bounds inside 32x32 heart (bottom tip 27.6, top lobes 4.8)
  var Y_EMPTY = 30.0;
  var Y_FULL = 2.6;

  // Physics constants
  var FILL_STIFFNESS = 190;  // rises in ~340ms with slight overshoot
  var FILL_DAMPING = 16.5;
  var DRAIN_STIFFNESS = 360; // drains cleanly in ~240ms
  var DRAIN_DAMPING = 32;

  // Slosh oscillator: 1-2 decaying sloshes over ~350ms after crest
  var SLOSH_STIFFNESS = 310;
  var SLOSH_DAMPING = 10.5;

  // Landing scale pop spring (1.0 -> ~1.15 -> 1.0)
  var POP_STIFFNESS = 460;
  var POP_DAMPING = 20;

  var SUB_STEP = 1 / 240;

  function readStored() {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function writeStored(active) {
    try {
      if (active) {
        localStorage.setItem(STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      /* Storage unavailable; keep session state only */
    }
  }

  var pressed = readStored();
  var level = pressed ? 1 : 0;
  var levelV = 0;
  var targetLevel = level;

  var slosh = 0;
  var sloshV = 0;
  var wavePhase = 0;

  var popScale = 1;
  var popV = 0;
  var popFired = pressed;
  var isDraining = false;

  var rafId = null;
  var lastTime = 0;

  function buildWavePath(baseY, amp, tilt, phaseShift) {
    var yL = baseY - tilt;
    var yM = baseY + Math.sin(phaseShift) * amp * 0.35;
    var yR = baseY + tilt;
    var c1 = yL + amp * Math.cos(phaseShift);
    var c2 = yM - amp * Math.cos(phaseShift);
    var c3 = yM + amp * Math.cos(phaseShift);
    var c4 = yR - amp * Math.cos(phaseShift);

    return (
      'M-4 ' + yL.toFixed(2) +
      ' C5 ' + c1.toFixed(2) + ', 11 ' + c2.toFixed(2) + ', 16 ' + yM.toFixed(2) +
      ' C21 ' + c3.toFixed(2) + ', 27 ' + c4.toFixed(2) + ', 36 ' + yR.toFixed(2) +
      ' L36 34 L-4 34 Z'
    );
  }

  function setFlatState(full) {
    var y = full ? Y_FULL : Y_EMPTY;
    var flat = 'M-4 ' + y.toFixed(2) + ' L36 ' + y.toFixed(2) + ' L36 34 L-4 34 Z';
    liquidFront.setAttribute('d', flat);
    liquidBack.setAttribute('d', flat);
  }

  function updateCopy() {
    btn.setAttribute('aria-pressed', String(pressed));
    btn.classList.toggle('is-pressed', pressed);
    if (labelEl) {
      labelEl.textContent = pressed ? 'Marked useful' : 'Found this useful';
    }
    if (noteEl) {
      noteEl.textContent = pressed
        ? '1 · saved locally in this browser'
        : 'Saved locally in this browser';
    }
  }

  function renderLiquid() {
    // Clamp visual level slightly above 1 so overshoot crests cleanly into top lobes
    var clampedLevel = Math.max(-0.04, Math.min(1.06, level));
    var baseY = Y_EMPTY + (Y_FULL - Y_EMPTY) * clampedLevel;

    // Combine slosh oscillation + drain tilt
    var drainTilt = isDraining ? 4.4 * Math.max(0, Math.min(1, level)) : 0;
    var tilt = slosh * 2.4 + drainTilt;
    var amp = Math.abs(slosh) * 2.2 + (isDraining ? 1.1 * Math.max(0, Math.min(1, level)) : 0);

    liquidFront.setAttribute('d', buildWavePath(baseY, amp, tilt, wavePhase));
    liquidBack.setAttribute(
      'd',
      buildWavePath(baseY - 0.8, amp * 0.85, -tilt * 0.65, wavePhase + 1.8)
    );

    if (Math.abs(popScale - 1) > 0.001) {
      iconEl.style.transform = 'scale(' + popScale.toFixed(4) + ')';
    } else {
      iconEl.style.transform = '';
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    iconEl.style.willChange = '';
    iconEl.style.transform = '';
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var k = isDraining ? DRAIN_STIFFNESS : FILL_STIFFNESS;
    var c = isDraining ? DRAIN_DAMPING : FILL_DAMPING;

    var remaining = dt;
    while (remaining > 0) {
      var step = Math.min(remaining, SUB_STEP);

      // 1. Liquid level spring
      var aLevel = k * (targetLevel - level) - c * levelV;
      levelV += aLevel * step;
      level += levelV * step;

      if (isDraining && level < 0) {
        level = 0;
        levelV = 0;
      }

      // 2. Fire scale pop (1.0 -> ~1.15 -> 1.0) & crest splash as liquid lands near full
      if (!isDraining && !popFired && level >= 0.90) {
        popFired = true;
        popV = 4.4;   // produces ~1.15 peak with k=460, c=20
        sloshV += 14; // secondary slosh ripple on landing
      }

      // 3. Wave slosh damped oscillator
      var aSlosh = -SLOSH_STIFFNESS * slosh - SLOSH_DAMPING * sloshV;
      sloshV += aSlosh * step;
      slosh += sloshV * step;
      wavePhase += step * 11;

      // 4. Icon landing scale pop spring
      var aPop = POP_STIFFNESS * (1 - popScale) - POP_DAMPING * popV;
      popV += aPop * step;
      popScale += popV * step;

      remaining -= step;
    }

    renderLiquid();

    var levelSettled = Math.abs(targetLevel - level) < 0.004 && Math.abs(levelV) < 0.02;
    var sloshSettled = Math.abs(slosh) < 0.015 && Math.abs(sloshV) < 0.08;
    var popSettled = Math.abs(1 - popScale) < 0.002 && Math.abs(popV) < 0.02;

    if (levelSettled && sloshSettled && popSettled) {
      level = targetLevel;
      levelV = 0;
      slosh = 0;
      sloshV = 0;
      popScale = 1;
      popV = 0;
      setFlatState(targetLevel === 1);
      stopLoop();
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    iconEl.style.willChange = 'transform';
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function toggleUseful() {
    pressed = !pressed;
    targetLevel = pressed ? 1 : 0;
    isDraining = !pressed;

    // Immediate aria-pressed and localStorage update
    writeStored(pressed);
    updateCopy();

    if (pressed && window.SiteToast) {
      window.SiteToast.show('Marked useful', {
        action: {
          label: 'Undo',
          onClick: function () {
            if (pressed) toggleUseful();
          },
        },
      });
    }

    if (reducedMotion.matches) {
      stopLoop();
      level = targetLevel;
      levelV = 0;
      slosh = 0;
      sloshV = 0;
      setFlatState(true); // Keep full path; CSS cross-fades opacity in 120ms
      return;
    }

    if (pressed) {
      popFired = false;
      sloshV = 18; // Initial pour turbulence
    } else {
      sloshV = -6;
    }

    startLoop();
  }

  // Initial resting render
  updateCopy();
  if (reducedMotion.matches) {
    setFlatState(true);
  } else {
    setFlatState(pressed);
  }

  btn.addEventListener('click', toggleUseful);
})();
