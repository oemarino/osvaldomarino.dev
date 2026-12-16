/* Asymmetric toast notifications: spring enter (~350ms), fast exit (~180ms), max 2 stacked. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Enter spring: stiffness 340, damping 24 -> ζ ≈ 0.651, ~350ms with slight overshoot
  var ENTER_STIFFNESS = 340;
  var ENTER_DAMPING = 24;
  var SUB_STEP = 1 / 240;

  var EXIT_MS = 180;       // Noticeably faster than enter, zero overshoot
  var DEFAULT_STAY_MS = 3500;
  var MAX_TOASTS = 2;

  var stackEl = null;
  var activeToasts = [];

  function ensureStack() {
    if (stackEl) return stackEl;
    stackEl = document.createElement('div');
    stackEl.className = 'toast-stack';
    stackEl.id = 'toast-stack';
    document.body.appendChild(stackEl);
    return stackEl;
  }

  function animateEnter(toast) {
    if (reducedMotion.matches) {
      toast.el.style.transform = 'none';
      toast.el.style.opacity = '0';
      requestAnimationFrame(function () {
        toast.el.style.opacity = '1';
      });
      return;
    }

    toast.el.style.willChange = 'transform, opacity';
    var p = 0;
    var pv = 0;
    var last = performance.now();

    function stepEnter(now) {
      if (toast.exiting) return;
      var dt = Math.min((now - last) / 1000, 0.032);
      last = now;

      var rem = dt;
      while (rem > 0) {
        var s = Math.min(rem, SUB_STEP);
        var acc = ENTER_STIFFNESS * (1 - p) - ENTER_DAMPING * pv;
        pv += acc * s;
        p += pv * s;
        rem -= s;
      }

      var y = 16 * (1 - p);
      var op = Math.max(0, Math.min(1, p * 1.35));
      toast.el.style.opacity = op.toFixed(3);
      toast.el.style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';

      if (Math.abs(1 - p) < 0.002 && Math.abs(pv) < 0.015) {
        toast.el.style.opacity = '1';
        toast.el.style.transform = '';
        toast.el.style.willChange = '';
        return;
      }

      toast.enterRaf = requestAnimationFrame(stepEnter);
    }

    toast.enterRaf = requestAnimationFrame(stepEnter);
  }

  function dismissToast(toast) {
    if (!toast || toast.exiting) return;
    toast.exiting = true;

    if (toast.enterRaf) cancelAnimationFrame(toast.enterRaf);
    if (toast.timerRaf) cancelAnimationFrame(toast.timerRaf);

    var idx = activeToasts.indexOf(toast);
    if (idx !== -1) activeToasts.splice(idx, 1);

    if (reducedMotion.matches) {
      toast.el.style.opacity = '0';
      setTimeout(function () {
        if (toast.el.parentNode) toast.el.parentNode.removeChild(toast.el);
      }, 125);
      return;
    }

    toast.el.style.willChange = 'transform, opacity';
    var start = performance.now();

    function stepExit(now) {
      var t = Math.min(1, (now - start) / EXIT_MS);
      // Fast ease-in exit, zero overshoot
      var eased = t * t;
      var y = 14 * eased;
      var op = 1 - eased;

      toast.el.style.opacity = op.toFixed(3);
      toast.el.style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';

      if (t < 1) {
        requestAnimationFrame(stepExit);
      } else {
        toast.el.style.willChange = '';
        if (toast.el.parentNode) toast.el.parentNode.removeChild(toast.el);
      }
    }

    requestAnimationFrame(stepExit);
  }

  function startCountdown(toast) {
    if (toast.isError) return;
    if (toast.timerRaf) cancelAnimationFrame(toast.timerRaf);

    toast.lastTick = performance.now();
    function tickTimer(now) {
      if (toast.exiting) return;
      var dt = Math.min(now - toast.lastTick, 100);
      toast.lastTick = now;

      if (!toast.paused) {
        toast.remaining = Math.max(0, toast.remaining - dt);
      }

      if (toast.barEl) {
        var frac = toast.duration > 0 ? toast.remaining / toast.duration : 0;
        toast.barEl.style.transform = 'scaleX(' + frac.toFixed(4) + ')';
      }

      if (toast.remaining <= 0) {
        dismissToast(toast);
        return;
      }

      toast.timerRaf = requestAnimationFrame(tickTimer);
    }

    toast.timerRaf = requestAnimationFrame(tickTimer);
  }

  function pulseExisting(toast) {
    toast.remaining = toast.duration;
    if (toast.barEl) toast.barEl.style.transform = 'scaleX(1)';
    if (!reducedMotion.matches && typeof toast.el.animate === 'function') {
      toast.el.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.035)' },
          { transform: 'scale(1)' },
        ],
        { duration: 180, easing: 'ease-out' }
      );
    }
  }

  function show(message, options) {
    var opts = options || {};
    var type = opts.type === 'error' ? 'error' : 'info';
    var isError = type === 'error';
    var duration = typeof opts.duration === 'number' ? opts.duration : DEFAULT_STAY_MS;

    // Deduplicate same-message toast: reset timer + subtle pulse
    for (var i = 0; i < activeToasts.length; i++) {
      if (activeToasts[i].message === message && activeToasts[i].type === type) {
        pulseExisting(activeToasts[i]);
        return activeToasts[i];
      }
    }

    var container = ensureStack();

    // Enforce max 2 toasts
    while (activeToasts.length >= MAX_TOASTS) {
      dismissToast(activeToasts[0]);
    }

    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' toast--error' : '');
    el.setAttribute('role', isError ? 'alert' : 'status');
    el.setAttribute('aria-live', isError ? 'assertive' : 'polite');

    var msgEl = document.createElement('span');
    msgEl.className = 'toast__msg';
    msgEl.textContent = message;
    el.appendChild(msgEl);

    if (opts.action && opts.action.label && typeof opts.action.onClick === 'function') {
      var actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'toast__action';
      actBtn.textContent = opts.action.label;
      actBtn.addEventListener('click', function () {
        opts.action.onClick();
        dismissToast(toast);
      });
      el.appendChild(actBtn);
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast__close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.innerHTML =
      '<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg>';
    el.appendChild(closeBtn);

    var barEl = null;
    if (!isError) {
      barEl = document.createElement('span');
      barEl.className = 'toast__progress';
      barEl.setAttribute('aria-hidden', 'true');
      el.appendChild(barEl);
    }

    var toast = {
      el: el,
      barEl: barEl,
      message: message,
      type: type,
      isError: isError,
      duration: duration,
      remaining: duration,
      paused: false,
      exiting: false,
      enterRaf: null,
      timerRaf: null,
      lastTick: 0,
    };

    closeBtn.addEventListener('click', function () {
      dismissToast(toast);
    });

    // Pause countdown on hover or focus inside toast
    el.addEventListener(
      'pointerenter',
      function () {
        toast.paused = true;
      },
      { passive: true }
    );
    el.addEventListener(
      'pointerleave',
      function () {
        toast.paused = false;
      },
      { passive: true }
    );
    el.addEventListener('focusin', function () {
      toast.paused = true;
    });
    el.addEventListener('focusout', function () {
      toast.paused = false;
    });

    // FLIP smooth upward push for existing toast in the stack
    var prevTops = activeToasts.map(function (t) {
      return t.el.getBoundingClientRect().top;
    });

    container.appendChild(el);
    activeToasts.push(toast);

    if (!reducedMotion.matches && prevTops.length) {
      for (var pIdx = 0; pIdx < prevTops.length; pIdx++) {
        var existing = activeToasts[pIdx];
        var dy = prevTops[pIdx] - existing.el.getBoundingClientRect().top;
        if (Math.abs(dy) > 1 && typeof existing.el.animate === 'function') {
          existing.el.animate(
            [
              { transform: 'translate3d(0, ' + dy.toFixed(1) + 'px, 0)' },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        }
      }
    }

    animateEnter(toast);
    startCountdown(toast);

    return toast;
  }

  window.SiteToast = {
    show: show,
  };
})();
