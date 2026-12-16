/* Spring-driven opening/extending arrow + synced underline for project and write-up CTAs. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var ctas = Array.prototype.slice.call(document.querySelectorAll('[data-read-more]'));
  if (!ctas.length) return;

  // Spring: stiffness 560, damping 28 -> ζ ≈ 0.592, ~250ms with subtle overshoot
  var STIFFNESS = 560;
  var DAMPING = 28;
  var SUB_STEP = 1 / 240;

  var items = ctas.map(function (cta) {
    var card = cta.closest('.project, .blog-card, .glance, .writeup-row') || cta;
    return {
      cta: cta,
      card: card,
      textLine: cta.querySelector('.rm-text__line'),
      arrowWrap: cta.querySelector('.rm-arrow'),
      shaft: cta.querySelector('.rm-arrow__shaft'),
      headTop: cta.querySelector('.rm-arrow__top'),
      headBot: cta.querySelector('.rm-arrow__bot'),
      headGroup: cta.querySelector('.rm-arrow__head'),
      p: 0,
      v: 0,
      target: 0,
      hovered: false,
      focused: false,
      willChangeOn: false,
    };
  });

  var rafId = null;
  var lastTime = 0;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function setWillChange(it, on) {
    if (it.willChangeOn === on) return;
    it.willChangeOn = on;
    if (it.arrowWrap) it.arrowWrap.style.willChange = on ? 'transform' : '';
    if (it.textLine) it.textLine.style.willChange = on ? 'transform' : '';
  }

  function renderItem(it) {
    var p = it.p;
    var pClamped = clamp(p, 0, 1);

    // Gap opens from 4px -> 10px (+6px shift on arrow container)
    if (it.arrowWrap) {
      var shiftX = 6 * p;
      it.arrowWrap.style.transform = 'translate3d(' + shiftX.toFixed(2) + 'px, 0, 0)';
    }

    // Shaft extends (scaleX 0.72 -> 1.24)
    if (it.shaft) {
      var sx = 0.72 + 0.52 * Math.max(0, p);
      it.shaft.style.transform = 'scaleX(' + sx.toFixed(3) + ')';
    }

    // Arrowhead tracks shaft tip and widens its chevron angle (±9°)
    if (it.headGroup) {
      var tipShift = 3.2 * Math.max(0, p);
      it.headGroup.style.transform = 'translateX(' + tipShift.toFixed(2) + 'px)';
    }
    if (it.headTop) {
      it.headTop.style.transform = 'rotate(' + (-9 * p).toFixed(2) + 'deg)';
    }
    if (it.headBot) {
      it.headBot.style.transform = 'rotate(' + (9 * p).toFixed(2) + 'deg)';
    }

    // Synced left -> right underline under text
    if (it.textLine) {
      it.textLine.style.transform = 'scaleX(' + pClamped.toFixed(4) + ')';
    }
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var anyRunning = false;

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.willChangeOn && Math.abs(it.target - it.p) < 0.002 && Math.abs(it.v) < 0.01) {
        continue;
      }

      var rem = dt;
      while (rem > 0) {
        var step = Math.min(rem, SUB_STEP);
        var acc = STIFFNESS * (it.target - it.p) - DAMPING * it.v;
        it.v += acc * step;
        it.p += it.v * step;
        rem -= step;
      }

      var settled = Math.abs(it.target - it.p) < 0.002 && Math.abs(it.v) < 0.015;
      if (settled) {
        it.p = it.target;
        it.v = 0;
        renderItem(it);
        setWillChange(it, false);
      } else {
        setWillChange(it, true);
        renderItem(it);
        anyRunning = true;
      }
    }

    if (anyRunning) {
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

  function syncTarget(it) {
    var next = it.hovered || it.focused ? 1 : 0;
    if (next === it.target) return;
    it.target = next;
    setWillChange(it, true);
    startLoop();
  }

  for (var k = 0; k < items.length; k++) {
    (function (it) {
      renderItem(it);

      if (canHover.matches) {
        it.card.addEventListener(
          'pointerenter',
          function (e) {
            if (e.pointerType !== 'mouse') return;
            it.hovered = true;
            syncTarget(it);
          },
          { passive: true }
        );

        it.card.addEventListener(
          'pointerleave',
          function (e) {
            if (e.pointerType !== 'mouse') return;
            it.hovered = false;
            syncTarget(it);
          },
          { passive: true }
        );
      }

      // Keyboard focus on the card's link triggers the identical opening state
      it.card.addEventListener('focusin', function (e) {
        if (e.target && e.target.matches('a:focus-visible')) {
          it.focused = true;
          syncTarget(it);
        }
      });

      it.card.addEventListener('focusout', function () {
        it.focused = false;
        syncTarget(it);
      });
    })(items[k]);
  }
})();
