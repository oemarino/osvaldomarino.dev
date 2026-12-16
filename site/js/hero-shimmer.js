/* One-shot soft-edged shimmer sweep across the hero headline after reveal, plus optional hover replay. */
(function () {
  'use strict';

  var h1 = document.querySelector('.hero h1');
  if (!h1) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  // Verify background-clip: text support before enabling shimmer
  var supportsClip =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    (CSS.supports('-webkit-background-clip', 'text') || CSS.supports('background-clip', 'text'));
  if (!supportsClip) return;

  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var isSweeping = false;
  var initialDone = false;
  var fallbackTimer = null;

  function runSweep() {
    if (isSweeping || reducedMotion.matches) return;
    isSweeping = true;
    h1.classList.remove('is-shimmering');
    // Force a frame boundary so re-trigger on hover restarts cleanly
    requestAnimationFrame(function () {
      h1.classList.add('is-shimmering');
    });
  }

  h1.addEventListener('animationend', function (e) {
    if (e.animationName !== 'hero-shimmer-sweep') return;
    h1.classList.remove('is-shimmering');
    isSweeping = false;
  });

  // Trigger once right after the hero text reveal completes
  h1.addEventListener('hero:reveal-done', function () {
    if (initialDone) return;
    initialDone = true;
    clearTimeout(fallbackTimer);
    setTimeout(runSweep, 80);
  });

  // Fallback in case text-reveal.js didn't fire (e.g. if script order changes)
  fallbackTimer = setTimeout(function () {
    if (!initialDone) {
      initialDone = true;
      runSweep();
    }
  }, 850);

  // Optional single sweep on mouse hover
  if (canHover.matches) {
    h1.addEventListener(
      'pointerenter',
      function (e) {
        if (e.pointerType !== 'mouse' || !initialDone) return;
        runSweep();
      },
      { passive: true }
    );
  }
})();
