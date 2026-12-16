/* Hold-to-copy email button with 1200ms ease-in fill, spring drain-back, and click-to-reveal fallback. */
(function () {
  'use strict';

  var HOLD_MS = 1200;
  var SUCCESS_HOLD_MS = 1600;
  var TAP_THRESHOLD_MS = 260;
  var LABEL_SWITCH_PROGRESS = 0.08;

  // Drain-back spring: fast, decisive (~240ms to drain from 1 -> 0, ζ ≈ 0.93, no undershoot)
  var DRAIN_STIFFNESS = 420;
  var DRAIN_DAMPING = 38;

  // Tactile press/release button scale spring (ζ ≈ 0.66)
  var PRESS_STIFFNESS = 520;
  var PRESS_DAMPING = 30;
  var SUB_STEP = 1 / 240;

  // Email assembled only at copy/reveal time (not present as plain text in HTML).
  var EMAIL_LOCAL = [99, 111, 110, 116, 97, 99, 116]; // "contact"
  var EMAIL_DOMAIN = [111, 115, 118, 97, 108, 100, 111, 109, 97, 114, 105, 110, 111]; // "osvaldomarino"
  var EMAIL_TLD = [100, 101, 118]; // "dev"

  function assembleEmail() {
    function fromCodes(arr) {
      return String.fromCharCode.apply(null, arr);
    }
    return fromCodes(EMAIL_LOCAL) + String.fromCharCode(64) + fromCodes(EMAIL_DOMAIN) + '.' + fromCodes(EMAIL_TLD);
  }

  var btn = document.getElementById('hold-copy-email');
  var revealEl = document.getElementById('hold-copy-reveal');
  var liveEl = document.getElementById('hold-copy-live');
  if (!btn || !revealEl || !liveEl) return;

  var fillEl = btn.querySelector('.hold-copy__fill');
  var fillDoneEl = btn.querySelector('.hold-copy__fill-done');
  if (!fillEl || !fillDoneEl) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // State machine: 'idle' | 'holding' | 'draining' | 'done'
  var state = 'idle';
  var progress = 0;        // visual fill [0..1]
  var rawProgress = 0;     // linear hold time progress [0..1]
  var drainV = 0;          // drain spring velocity
  var pressScale = 1;      // button tactile scale
  var pressV = 0;
  var pressTarget = 1;

  var rafId = null;
  var lastTime = 0;
  var pressStartTime = 0;
  var resetTimer = null;
  var activePointerId = null;
  var activeKey = null;
  var suppressNextClick = false;

  function setStateAttr(next) {
    btn.setAttribute('data-state', next);
  }

  function setWillChange(active) {
    fillEl.style.willChange = active ? 'transform' : '';
    btn.style.willChange = active ? 'transform' : '';
  }

  function renderVisuals() {
    var displayProgress = progress;
    if (reducedMotion.matches) {
      // Stepped 10% increments, no easing flourishes
      displayProgress = progress >= 1 ? 1 : Math.floor(progress * 10) / 10;
    }

    fillEl.style.transform = 'scaleX(' + displayProgress.toFixed(4) + ')';

    if (reducedMotion.matches) {
      btn.style.transform = '';
    } else if (Math.abs(pressScale - 1) > 0.0005) {
      btn.style.transform = 'scale(' + pressScale.toFixed(4) + ')';
    } else {
      btn.style.transform = '';
    }
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {
      /* Ignore copy failure */
    }
    document.body.removeChild(ta);
  }

  function revealAddress() {
    var addr = assembleEmail();
    revealEl.textContent = addr;
    if (revealEl.hidden) {
      revealEl.hidden = false;
      requestAnimationFrame(function () {
        revealEl.classList.add('is-visible');
      });
    } else {
      revealEl.classList.add('is-visible');
    }
  }

  function announceCopied() {
    // Clear then set so repeated copies re-announce reliably
    liveEl.textContent = '';
    requestAnimationFrame(function () {
      liveEl.textContent = 'Email copied';
    });
  }

  function completeHold() {
    state = 'done';
    progress = 1;
    rawProgress = 1;
    drainV = 0;
    activePointerId = null;
    activeKey = null;

    // Tiny celebratory spring pop on completion
    pressTarget = 1;
    if (!reducedMotion.matches) {
      pressV = 0.65;
    }

    setStateAttr('done');
    fillDoneEl.style.opacity = '1';
    renderVisuals();

    copyToClipboard(assembleEmail());
    announceCopied();
    if (window.SiteToast) {
      window.SiteToast.show('Email copied');
    }

    clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      state = 'draining';
      drainV = 0;
      fillDoneEl.style.opacity = '0';
      setStateAttr('idle');
      startLoop();
    }, SUCCESS_HOLD_MS);
  }

  function startHold() {
    if (state === 'done') return;

    clearTimeout(resetTimer);
    state = 'holding';
    pressStartTime = performance.now();
    drainV = 0;

    // Resume smoothly from current progress if re-pressed mid-drain
    rawProgress = reducedMotion.matches
      ? progress
      : Math.pow(Math.max(0, Math.min(1, progress)), 1 / 1.45);

    pressTarget = reducedMotion.matches ? 1 : 0.982;
    startLoop();
  }

  function cancelHold(allowTapReveal) {
    if (state !== 'holding') return;

    var heldMs = performance.now() - pressStartTime;
    state = 'draining';
    drainV = 0;
    pressTarget = 1;
    setStateAttr('idle');

    if (allowTapReveal && heldMs < TAP_THRESHOLD_MS) {
      revealAddress();
    }

    startLoop();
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

    // 1. Update fill progress
    if (state === 'holding') {
      rawProgress = Math.min(1, rawProgress + (dt * 1000) / HOLD_MS);
      // Slight ease-in (t^1.45) makes the commitment point unmistakable
      progress = reducedMotion.matches ? rawProgress : Math.pow(rawProgress, 1.45);

      if (rawProgress >= LABEL_SWITCH_PROGRESS) {
        setStateAttr('holding');
      }

      if (rawProgress >= 1) {
        completeHold();
      }
    } else if (state === 'draining') {
      if (reducedMotion.matches) {
        // Stepped drain over 250ms
        progress = Math.max(0, progress - (dt * 1000) / 250);
      } else {
        var remDrain = dt;
        while (remDrain > 0) {
          var stepD = Math.min(remDrain, SUB_STEP);
          var accelD = DRAIN_STIFFNESS * (0 - progress) - DRAIN_DAMPING * drainV;
          drainV += accelD * stepD;
          progress += drainV * stepD;
          remDrain -= stepD;
        }
        if (progress <= 0.002) {
          progress = 0;
          drainV = 0;
        }
      }

      if (progress <= 0) {
        progress = 0;
        rawProgress = 0;
        state = 'idle';
      }
    }

    // 2. Update button tactile press spring
    var pressSettled = true;
    if (!reducedMotion.matches) {
      var remPress = dt;
      while (remPress > 0) {
        var stepP = Math.min(remPress, SUB_STEP);
        var accelP = PRESS_STIFFNESS * (pressTarget - pressScale) - PRESS_DAMPING * pressV;
        pressV += accelP * stepP;
        pressScale += pressV * stepP;
        remPress -= stepP;
      }
      pressSettled = Math.abs(pressTarget - pressScale) < 0.0008 && Math.abs(pressV) < 0.005;
      if (pressSettled) {
        pressScale = pressTarget;
        pressV = 0;
      }
    } else {
      pressScale = 1;
      pressV = 0;
    }

    renderVisuals();

    var fillIdle = state === 'idle' || state === 'done';
    if (fillIdle && pressSettled) {
      stopLoop();
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    setWillChange(true);
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  // Pointer events (mouse + touch)
  btn.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (state === 'done') return;
    activePointerId = e.pointerId;
    suppressNextClick = true;
    startHold();
  });

  btn.addEventListener('pointerup', function (e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    cancelHold(true);
  });

  btn.addEventListener('pointerleave', function (e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    cancelHold(false);
  });

  btn.addEventListener('pointercancel', function (e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    cancelHold(false);
  });

  // Prevent mobile long-press context menu from interrupting the hold
  btn.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  // Keyboard events (Space / Enter hold-to-copy, quick press reveals address)
  btn.addEventListener('keydown', function (e) {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat || state === 'done') return;
    activeKey = e.key;
    suppressNextClick = true;
    startHold();
  });

  btn.addEventListener('keyup', function (e) {
    if (e.key !== activeKey) return;
    e.preventDefault();
    activeKey = null;
    cancelHold(true);
  });

  btn.addEventListener('blur', function () {
    if (state === 'holding') {
      activePointerId = null;
      activeKey = null;
      cancelHold(false);
    }
  });

  // Synthetic click fallback (e.g., screen reader virtual cursor activation)
  btn.addEventListener('click', function () {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    if (state === 'done') return;
    revealAddress();
  });

  setStateAttr('idle');
  renderVisuals();
})();
