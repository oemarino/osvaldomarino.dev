/* Desktop "Work" nav dropdown that morphs continuously out of its trigger button. */
(function () {
  'use strict';

  var wrapper = document.getElementById('nav-work-dropdown');
  var trigger = document.getElementById('nav-work-trigger');
  var menu = document.getElementById('nav-work-menu');
  if (!wrapper || !trigger || !menu) return;

  var chev = trigger.querySelector('.nav-dropdown__chev');
  var items = Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]'));
  if (!items.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');

  // Open spring (~280ms with slight overshoot, ζ ≈ 0.676)
  var OPEN_STIFFNESS = 460;
  var OPEN_DAMPING = 29;
  // Close spring (~180ms, tighter & no exit bounce, ζ ≈ 0.86)
  var CLOSE_STIFFNESS = 780;
  var CLOSE_DAMPING = 48;
  var SUB_STEP = 1 / 240;

  var ITEM_STAGGER_MS = 20;
  var HOVER_INTENT_MS = 100;
  var HOVER_LEAVE_MS = 140;
  var VIEWPORT_PAD = 12;

  var isOpen = false;
  var p = 0;
  var pv = 0;
  var targetP = 0;
  var itemsShown = false;

  // Measured start (button) and end (menu) geometry
  var btnRect = null;
  var menuW = 228;
  var menuH = 160;
  var startX = 0;
  var startY = 0;
  var endX = 0;
  var endY = 0;

  var rafId = null;
  var lastTime = 0;
  var hoverOpenTimer = null;
  var hoverCloseTimer = null;
  var itemTimers = [];
  var reducedCloseTimer = null;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clearItemTimers() {
    for (var i = 0; i < itemTimers.length; i++) {
      clearTimeout(itemTimers[i]);
    }
    itemTimers = [];
  }

  function setWillChange(active) {
    menu.style.willChange = active ? 'transform, width, height, opacity' : '';
    if (chev) chev.style.willChange = active ? 'transform' : '';
  }

  function measureGeometry() {
    btnRect = trigger.getBoundingClientRect();
    var vw = window.innerWidth;

    // Measure natural menu size without morph constraints
    var prevW = menu.style.width;
    var prevH = menu.style.height;
    var prevT = menu.style.transform;
    menu.style.width = '';
    menu.style.height = '';
    menu.style.transform = 'none';
    menuW = menu.offsetWidth || 228;
    menuH = menu.offsetHeight || 160;
    menu.style.width = prevW;
    menu.style.height = prevH;
    menu.style.transform = prevT;

    // Flip alignment if menu would overflow the right edge of the viewport
    var flipRight = btnRect.left + menuW > vw - VIEWPORT_PAD;
    startX = btnRect.left;
    startY = btnRect.top;

    if (flipRight) {
      endX = clamp(btnRect.right - menuW, VIEWPORT_PAD, vw - menuW - VIEWPORT_PAD);
      menu.style.transformOrigin = '100% 0%';
    } else {
      endX = clamp(btnRect.left, VIEWPORT_PAD, vw - menuW - VIEWPORT_PAD);
      menu.style.transformOrigin = '0% 0%';
    }
    endY = btnRect.bottom + 8;
  }

  function revealItems() {
    if (itemsShown) return;
    itemsShown = true;
    clearItemTimers();
    for (var i = 0; i < items.length; i++) {
      (function (el, delay) {
        var tid = setTimeout(function () {
          el.classList.add('is-shown');
        }, delay);
        itemTimers.push(tid);
      })(items[i], i * ITEM_STAGGER_MS);
    }
  }

  function hideItems() {
    itemsShown = false;
    clearItemTimers();
    for (var i = 0; i < items.length; i++) {
      items[i].classList.remove('is-shown');
    }
  }

  function renderMorph(progress) {
    var clamped = clamp(progress, 0, 1.06);
    var curW = Math.max(btnRect.width, lerp(btnRect.width, menuW, clamped));
    var curH = Math.max(btnRect.height, lerp(btnRect.height, menuH, clamped));
    var curX = lerp(startX, endX, clamp(progress, 0, 1));
    var curY = lerp(startY, endY, clamp(progress, 0, 1));
    var curR = lerp(7, 12, clamp(progress, 0, 1));
    var op = clamp(progress * 1.4, 0, 1);

    menu.style.width = curW.toFixed(2) + 'px';
    menu.style.height = curH.toFixed(2) + 'px';
    menu.style.borderRadius = curR.toFixed(2) + 'px';
    menu.style.opacity = op.toFixed(3);
    menu.style.transform =
      'translate3d(' + curX.toFixed(2) + 'px, ' + curY.toFixed(2) + 'px, 0)';

    if (chev) {
      chev.style.transform = 'rotate(' + (clamp(progress, 0, 1.05) * 180).toFixed(2) + 'deg)';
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

    var k = targetP === 1 ? OPEN_STIFFNESS : CLOSE_STIFFNESS;
    var c = targetP === 1 ? OPEN_DAMPING : CLOSE_DAMPING;

    var rem = dt;
    while (rem > 0) {
      var step = Math.min(rem, SUB_STEP);
      var accel = k * (targetP - p) - c * pv;
      pv += accel * step;
      p += pv * step;
      if (targetP === 0 && p < 0) {
        p = 0;
        pv = 0;
      }
      rem -= step;
    }

    renderMorph(p);

    // Trigger 20ms item stagger once container is ~60% expanded
    if (targetP === 1 && p >= 0.6 && !itemsShown) {
      revealItems();
    }

    var settled = Math.abs(targetP - p) < 0.002 && Math.abs(pv) < 0.015;
    if (settled) {
      p = targetP;
      pv = 0;
      renderMorph(p);
      if (targetP === 0) {
        menu.hidden = true;
        menu.style.width = '';
        menu.style.height = '';
        menu.style.borderRadius = '';
      } else {
        menu.style.width = menuW + 'px';
        menu.style.height = '';
        menu.style.opacity = '1';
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

  function openMenu(focusIndex) {
    clearTimeout(hoverOpenTimer);
    clearTimeout(hoverCloseTimer);
    clearTimeout(reducedCloseTimer);

    if (!isOpen) {
      isOpen = true;
      targetP = 1;
      menu.hidden = false;
      measureGeometry();

      trigger.setAttribute('aria-expanded', 'true');

      if (reducedMotion.matches) {
        stopLoop();
        p = 1;
        pv = 0;
        menu.style.width = menuW + 'px';
        menu.style.height = '';
        menu.style.borderRadius = '12px';
        menu.style.transform = 'translate3d(' + endX + 'px, ' + endY + 'px, 0)';
        menu.style.opacity = '0';
        if (chev) chev.style.transform = 'rotate(180deg)';
        for (var i = 0; i < items.length; i++) items[i].classList.add('is-shown');
        itemsShown = true;
        requestAnimationFrame(function () {
          menu.style.opacity = '1';
        });
      } else {
        hideItems();
        renderMorph(p);
        startLoop();
      }
    }

    if (typeof focusIndex === 'number' && items[focusIndex]) {
      items[focusIndex].focus();
    }
  }

  function closeMenu(returnFocus) {
    clearTimeout(hoverOpenTimer);
    clearTimeout(hoverCloseTimer);
    if (!isOpen) return;

    isOpen = false;
    targetP = 0;
    trigger.setAttribute('aria-expanded', 'false');

    if (returnFocus) {
      trigger.focus();
    }

    if (reducedMotion.matches) {
      stopLoop();
      p = 0;
      pv = 0;
      if (chev) chev.style.transform = '';
      menu.style.opacity = '0';
      clearTimeout(reducedCloseTimer);
      reducedCloseTimer = setTimeout(function () {
        if (!isOpen) menu.hidden = true;
      }, 125);
      return;
    }

    measureGeometry();
    hideItems();
    startLoop();
  }

  // Click toggle
  trigger.addEventListener('click', function () {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu(null);
    }
  });

  // Desktop hover with 100ms intent delay
  if (canHover.matches) {
    wrapper.addEventListener(
      'pointerenter',
      function (e) {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(hoverCloseTimer);
        if (!isOpen) {
          hoverOpenTimer = setTimeout(function () {
            openMenu(null);
          }, HOVER_INTENT_MS);
        }
      },
      { passive: true }
    );

    wrapper.addEventListener(
      'pointerleave',
      function (e) {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(hoverOpenTimer);
        if (isOpen) {
          hoverCloseTimer = setTimeout(function () {
            closeMenu(false);
          }, HOVER_LEAVE_MS);
        }
      },
      { passive: true }
    );
  }

  // Keyboard on trigger button
  trigger.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openMenu(0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu(items.length - 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && !isOpen) {
      e.preventDefault();
      openMenu(0);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      closeMenu(true);
    }
  });

  // Keyboard navigation inside menu
  menu.addEventListener('keydown', function (e) {
    if (!isOpen) return;
    var idx = items.indexOf(document.activeElement);

    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[idx === -1 ? 0 : (idx + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[idx === -1 ? items.length - 1 : (idx - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    }
  });

  // Clicking a menu item closes the dropdown (and activates Labs/Projects filter tab on homepage)
  menu.addEventListener('click', function (e) {
    var link = e.target.closest('[role="menuitem"]');
    if (!link) return;
    var filterTarget = link.getAttribute('data-work-jump');
    if (filterTarget) {
      var tab = document.querySelector('#work-tabs [data-filter="' + filterTarget + '"]');
      if (tab) tab.click();
    }
    closeMenu(false);
  });

  // Click/tap outside closes
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!isOpen) return;
      if (wrapper.contains(e.target)) return;
      closeMenu(false);
    },
    { passive: true }
  );

  // Track button position if header layout shifts while open
  function syncOpenPosition() {
    if (!isOpen) return;
    if (window.innerWidth <= 680) {
      closeMenu(false);
      return;
    }
    measureGeometry();
    if (rafId === null) {
      menu.style.transform = 'translate3d(' + endX.toFixed(2) + 'px, ' + endY.toFixed(2) + 'px, 0)';
    }
  }

  window.addEventListener('resize', syncOpenPosition, { passive: true });
  window.addEventListener('scroll', syncOpenPosition, { passive: true });
})();
