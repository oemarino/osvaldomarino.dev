/* Mobile gooey expanding FAB (SVG goo filter + staggered spring droplet separation). */
(function () {
  'use strict';

  var fab = document.getElementById('goo-fab');
  var toggleBtn = document.getElementById('goo-fab-toggle');
  var listEl = document.getElementById('goo-fab-list');
  var plusIcon = fab ? fab.querySelector('.goo-fab__plus') : null;
  var mainBlob = fab ? fab.querySelector('.goo-fab__blob--main') : null;
  var gooLayer = fab ? fab.querySelector('.goo-fab__goo') : null;
  if (!fab || !toggleBtn || !listEl) return;

  var actions = Array.prototype.slice.call(listEl.querySelectorAll('.goo-fab__action'));
  var blobs = Array.prototype.slice.call(fab.querySelectorAll('.goo-fab__blob--item'));
  if (!actions.length || actions.length !== blobs.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var supportsGoo =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('filter', 'url(#fab-goo-filter)');

  if (!supportsGoo || reducedMotion.matches) {
    fab.classList.add('goo-fab--no-goo');
  }

  // Open spring: stiffness 340, damping 22 -> slight droplet overshoot (~450ms total with 60ms stagger)
  var OPEN_STIFFNESS = 340;
  var OPEN_DAMPING = 22;
  // Close spring: faster reabsorption (~300ms total, ζ ≈ 0.87, no exit bounce)
  var CLOSE_STIFFNESS = 580;
  var CLOSE_DAMPING = 42;
  var SUB_STEP = 1 / 240;

  var OPEN_STAGGER_MS = 60;
  var CLOSE_STAGGER_MS = 28;
  var BASE_OFFSET_PX = 62;
  var STEP_OFFSET_PX = 54;

  var isOpen = false;
  var rafId = null;
  var lastTime = 0;

  var iconP = 0;
  var iconV = 0;

  var items = actions.map(function (el, idx) {
    return {
      el: el,
      blob: blobs[idx],
      yTarget: -(BASE_OFFSET_PX + idx * STEP_OFFSET_PX),
      p: 0,
      v: 0,
      target: 0,
      unlockAt: 0,
    };
  });

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function setWillChange(active) {
    var val = active ? 'transform, opacity' : '';
    if (plusIcon) plusIcon.style.willChange = active ? 'transform' : '';
    if (mainBlob) mainBlob.style.willChange = active ? 'transform' : '';
    for (var i = 0; i < items.length; i++) {
      items[i].el.style.willChange = val;
      items[i].blob.style.willChange = active ? 'transform' : '';
    }
  }

  function renderFrame() {
    var iconDeg = clamp(iconP, 0, 1.1) * 45;
    if (plusIcon) {
      plusIcon.style.transform = 'rotate(' + iconDeg.toFixed(2) + 'deg)';
    }

    // Subtle liquid vertical pull on the main blob while droplets separate/reabsorb
    var pull = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var y = it.yTarget * it.p;
      var blobScale = 0.72 + 0.28 * clamp(it.p, 0, 1.08);
      var itemScale = 0.78 + 0.22 * clamp(it.p, 0, 1.06);
      var op = clamp((it.p - 0.12) / 0.65, 0, 1);

      it.blob.style.transform =
        'translate3d(0, ' + y.toFixed(2) + 'px, 0) scale(' + blobScale.toFixed(3) + ')';
      it.el.style.transform =
        'translate3d(0, ' + y.toFixed(2) + 'px, 0) scale(' + itemScale.toFixed(3) + ')';
      it.el.style.opacity = op.toFixed(3);

      // Peak pull when droplet is mid-separation (p around 0.25..0.55)
      if (it.p > 0.05 && it.p < 0.7) {
        pull = Math.max(pull, Math.sin((it.p / 0.7) * Math.PI));
      }
    }

    if (mainBlob) {
      var sx = 1 - pull * 0.08;
      var sy = 1 + pull * 0.12;
      mainBlob.style.transform = 'scale(' + sx.toFixed(3) + ', ' + sy.toFixed(3) + ')';
    }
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

    var k = isOpen ? OPEN_STIFFNESS : CLOSE_STIFFNESS;
    var c = isOpen ? OPEN_DAMPING : CLOSE_DAMPING;
    var targetIcon = isOpen ? 1 : 0;

    var allSettled = true;

    // Update + -> x rotation spring
    var remIcon = dt;
    while (remIcon > 0) {
      var stepI = Math.min(remIcon, SUB_STEP);
      var accI = 420 * (targetIcon - iconP) - 26 * iconV;
      iconV += accI * stepI;
      iconP += iconV * stepI;
      remIcon -= stepI;
    }
    if (Math.abs(targetIcon - iconP) > 0.002 || Math.abs(iconV) > 0.015) {
      allSettled = false;
    } else {
      iconP = targetIcon;
      iconV = 0;
    }

    // Update each droplet spring
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (now < it.unlockAt) {
        allSettled = false;
        continue;
      }

      var rem = dt;
      while (rem > 0) {
        var step = Math.min(rem, SUB_STEP);
        var acc = k * (it.target - it.p) - c * it.v;
        it.v += acc * step;
        it.p += it.v * step;
        if (!isOpen && it.p < 0) {
          it.p = 0;
          it.v = 0;
        }
        rem -= step;
      }

      if (Math.abs(it.target - it.p) > 0.002 || Math.abs(it.v) > 0.015) {
        allSettled = false;
      } else {
        it.p = it.target;
        it.v = 0;
      }
    }

    renderFrame();

    if (allSettled) {
      if (!isOpen) {
        listEl.hidden = true;
        if (gooLayer) gooLayer.classList.remove('is-active');
      }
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

  function setActionTabbable(enabled) {
    for (var i = 0; i < items.length; i++) {
      items[i].el.setAttribute('tabindex', enabled ? '0' : '-1');
    }
  }

  function openFab() {
    if (isOpen) return;
    isOpen = true;
    fab.setAttribute('data-open', 'true');
    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.setAttribute('aria-label', 'Close quick actions');
    listEl.hidden = false;
    setActionTabbable(true);

    if (reducedMotion.matches) {
      stopLoop();
      iconP = 1;
      iconV = 0;
      for (var r = 0; r < items.length; r++) {
        items[r].p = 1;
        items[r].v = 0;
        items[r].target = 1;
      }
      renderFrame();
      actions[0].focus();
      return;
    }

    if (gooLayer) gooLayer.classList.add('is-active');
    var now = performance.now();
    for (var i = 0; i < items.length; i++) {
      items[i].target = 1;
      items[i].unlockAt = now + i * OPEN_STAGGER_MS;
    }

    startLoop();
    actions[0].focus();
  }

  function closeFab(returnFocus) {
    if (!isOpen) return;
    isOpen = false;
    fab.setAttribute('data-open', 'false');
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-label', 'Quick actions');
    setActionTabbable(false);

    if (returnFocus) {
      toggleBtn.focus();
    }

    if (reducedMotion.matches) {
      stopLoop();
      iconP = 0;
      iconV = 0;
      for (var r = 0; r < items.length; r++) {
        items[r].p = 0;
        items[r].v = 0;
        items[r].target = 0;
      }
      renderFrame();
      listEl.hidden = true;
      return;
    }

    var now = performance.now();
    var count = items.length;
    for (var i = 0; i < count; i++) {
      items[i].target = 0;
      // Top droplet retracts first into the main button
      items[i].unlockAt = now + (count - 1 - i) * CLOSE_STAGGER_MS;
    }

    startLoop();
  }

  toggleBtn.addEventListener('click', function () {
    if (isOpen) {
      closeFab(false);
    } else {
      openFab();
    }
  });

  // Keyboard support inside FAB (Escape closes & returns focus, arrows navigate)
  fab.addEventListener('keydown', function (e) {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeFab(true);
      return;
    }
    var idx = actions.indexOf(document.activeElement);
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      var nextUp = idx === -1 ? 0 : (idx + 1) % actions.length;
      actions[nextUp].focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      var nextDown = idx === -1 ? actions.length - 1 : (idx - 1 + actions.length) % actions.length;
      actions[nextDown].focus();
    }
  });

  // Close when an action link is tapped
  listEl.addEventListener('click', function (e) {
    if (e.target.closest('.goo-fab__action')) {
      closeFab(false);
    }
  });

  // Tap outside closes
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!isOpen) return;
      if (fab.contains(e.target)) return;
      closeFab(false);
    },
    { passive: true }
  );

  // Initial resting state
  setActionTabbable(false);
  renderFrame();
})();
