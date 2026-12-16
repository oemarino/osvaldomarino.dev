/* Origin-aware mobile navigation menu growing from the hamburger button. */
(function () {
  'use strict';

  var toggleBtn = document.getElementById('nav-toggle');
  var menu = document.getElementById('mobile-menu');
  if (!toggleBtn || !menu) return;

  var links = Array.prototype.slice.call(menu.querySelectorAll('.mobile-menu__link'));
  if (!links.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Open spring: scale 0.85 -> 1.0 in ~220ms with slight overshoot (ζ ≈ 0.64)
  var OPEN_STIFFNESS = 620;
  var OPEN_DAMPING = 32;

  // Close spring: faster reverse (~150ms, ζ ≈ 0.89, no exit bounce)
  var CLOSE_STIFFNESS = 920;
  var CLOSE_DAMPING = 54;

  var SUB_STEP = 1 / 240;
  var START_SCALE = 0.85;
  var LINK_STAGGER_MS = 15;
  var VIEWPORT_PAD = 12;

  var isOpen = false;
  var p = 0;       // normalized open progress [0..1] (slight overshoot > 1 on open)
  var pv = 0;      // velocity
  var targetP = 0; // 0 or 1
  var opensUp = false;

  var rafId = null;
  var lastTime = 0;
  var linkTimers = [];
  var reducedCloseTimer = null;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function clearLinkTimers() {
    for (var i = 0; i < linkTimers.length; i++) {
      clearTimeout(linkTimers[i]);
    }
    linkTimers = [];
  }

  function setWillChange(active) {
    menu.style.willChange = active ? 'transform, opacity' : '';
  }

  function positionMenu() {
    var btnRect = toggleBtn.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;

    // Measure natural menu dimensions without transform distortion
    var prevTransform = menu.style.transform;
    menu.style.transform = 'none';
    var menuW = menu.offsetWidth || 210;
    var menuH = menu.offsetHeight || 220;
    menu.style.transform = prevTransform;

    // Horizontal: prefer aligning right edge to button right; flip to left if cramped
    var left = btnRect.right - menuW;
    if (left < VIEWPORT_PAD) {
      left = btnRect.left;
    }
    left = clamp(left, VIEWPORT_PAD, Math.max(VIEWPORT_PAD, vw - menuW - VIEWPORT_PAD));

    // Vertical: prefer below button; flip above if insufficient room below
    var spaceBelow = vh - btnRect.bottom - VIEWPORT_PAD;
    var spaceAbove = btnRect.top - VIEWPORT_PAD;
    opensUp = spaceBelow < menuH + 8 && spaceAbove > spaceBelow;

    var top = opensUp
      ? Math.max(VIEWPORT_PAD, btnRect.top - menuH - 8)
      : Math.min(vh - menuH - VIEWPORT_PAD, btnRect.bottom + 8);

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';

    // Anchor transform-origin at the menu corner nearest the hamburger button
    var btnCx = btnRect.left + btnRect.width * 0.5;
    var originX = clamp(btnCx - left, 0, menuW);
    var originY = opensUp ? menuH : 0;
    menu.style.transformOrigin = originX.toFixed(1) + 'px ' + originY.toFixed(1) + 'px';
    menu.setAttribute('data-growth', opensUp ? 'up' : 'down');
  }

  function animateLinksIn() {
    clearLinkTimers();
    var count = links.length;
    for (var i = 0; i < count; i++) {
      var orderIndex = opensUp ? count - 1 - i : i;
      var link = links[i];
      link.classList.remove('is-shown');
      (function (el, delay) {
        var id = setTimeout(function () {
          el.classList.add('is-shown');
        }, delay);
        linkTimers.push(id);
      })(link, 25 + orderIndex * LINK_STAGGER_MS);
    }
  }

  function resetLinksHidden() {
    clearLinkTimers();
    for (var i = 0; i < links.length; i++) {
      links[i].classList.remove('is-shown');
    }
  }

  function showLinksImmediate() {
    clearLinkTimers();
    for (var i = 0; i < links.length; i++) {
      links[i].classList.add('is-shown');
    }
  }

  function renderMenu(progress) {
    var scale = START_SCALE + (1 - START_SCALE) * progress;
    var opacity = clamp(progress * 1.15, 0, 1);
    menu.style.transform = 'scale(' + scale.toFixed(4) + ')';
    menu.style.opacity = opacity.toFixed(4);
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

    var remaining = dt;
    while (remaining > 0) {
      var step = Math.min(remaining, SUB_STEP);
      var accel = k * (targetP - p) - c * pv;
      pv += accel * step;
      p += pv * step;
      if (targetP === 0 && p < 0) {
        p = 0;
        pv = 0;
      }
      remaining -= step;
    }

    renderMenu(p);

    var settled = Math.abs(targetP - p) < 0.002 && Math.abs(pv) < 0.015;
    if (settled) {
      p = targetP;
      pv = 0;
      renderMenu(p);
      if (targetP === 0) {
        menu.hidden = true;
        menu.style.transform = '';
      } else {
        menu.style.transform = 'scale(1)';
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
    if (isOpen) return;
    isOpen = true;
    targetP = 1;

    clearTimeout(reducedCloseTimer);
    menu.hidden = false;
    positionMenu();

    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.setAttribute('aria-label', 'Close navigation menu');
    if (window.IconSwap) {
      window.IconSwap.swap(toggleBtn, 'b');
    }

    if (reducedMotion.matches) {
      stopLoop();
      p = 1;
      pv = 0;
      menu.style.transform = 'none';
      menu.style.opacity = '0';
      showLinksImmediate();
      requestAnimationFrame(function () {
        menu.style.opacity = '1';
      });
    } else {
      renderMenu(p);
      animateLinksIn();
      startLoop();
    }

    if (typeof focusIndex === 'number' && links[focusIndex]) {
      links[focusIndex].focus();
    }
  }

  function closeMenu(returnFocus) {
    if (!isOpen) return;
    isOpen = false;
    targetP = 0;

    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-label', 'Open navigation menu');
    if (window.IconSwap) {
      window.IconSwap.swap(toggleBtn, 'a');
    }

    if (returnFocus) {
      toggleBtn.focus();
    }

    if (reducedMotion.matches) {
      stopLoop();
      p = 0;
      pv = 0;
      menu.style.opacity = '0';
      clearTimeout(reducedCloseTimer);
      reducedCloseTimer = setTimeout(function () {
        if (!isOpen) {
          menu.hidden = true;
        }
      }, 125);
      return;
    }

    resetLinksHidden();
    startLoop();
  }

  // Toggle on click
  toggleBtn.addEventListener('click', function () {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu(null);
    }
  });

  // Keyboard on hamburger button (Enter / Space / ArrowDown / ArrowUp)
  toggleBtn.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openMenu(0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu(links.length - 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && !isOpen) {
      e.preventDefault();
      openMenu(0);
    }
  });

  // Keyboard navigation + focus trap inside open menu
  menu.addEventListener('keydown', function (e) {
    if (!isOpen) return;

    var currentIdx = links.indexOf(document.activeElement);

    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      var next = currentIdx === -1 ? 0 : (currentIdx + 1) % links.length;
      links[next].focus();
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      var prev = currentIdx === -1 ? links.length - 1 : (currentIdx - 1 + links.length) % links.length;
      links[prev].focus();
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      links[0].focus();
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      links[links.length - 1].focus();
      return;
    }

    // Focus trap on Tab / Shift+Tab
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        var prevTab = currentIdx <= 0 ? links.length - 1 : currentIdx - 1;
        links[prevTab].focus();
      } else {
        var nextTab = currentIdx === -1 || currentIdx >= links.length - 1 ? 0 : currentIdx + 1;
        links[nextTab].focus();
      }
    }
  });

  // Close when clicking a nav link
  menu.addEventListener('click', function (e) {
    if (e.target.closest('.mobile-menu__link')) {
      closeMenu(false);
    }
  });

  // Tap/click outside closes
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!isOpen) return;
      if (menu.contains(e.target) || toggleBtn.contains(e.target)) return;
      closeMenu(false);
    },
    { passive: true }
  );

  // Keep menu anchored & within viewport on resize/orientation change
  window.addEventListener(
    'resize',
    function () {
      if (!isOpen) return;
      if (window.innerWidth > 680) {
        closeMenu(false);
      } else {
        positionMenu();
      }
    },
    { passive: true }
  );

  // Initialize icon resting state
  if (window.IconSwap) {
    window.IconSwap.setImmediate(toggleBtn, 'a');
  }
})();
