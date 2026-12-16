/* Staggered spring digit pop-in & tabular count-up for the homepage stats strip. */
(function () {
  'use strict';

  var strip = document.getElementById('stats-strip');
  if (!strip) return;

  var items = Array.prototype.slice.call(strip.querySelectorAll('.stat-item'));
  if (!items.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Per-digit spring: scale 0.8 -> ~1.05 -> 1.0 + 2px upward settle in ~250ms (ζ ≈ 0.54)
  var DIGIT_STIFFNESS = 520;
  var DIGIT_DAMPING = 24.5;
  var SUB_STEP = 1 / 240;

  var DIGIT_STAGGER_MS = 40;
  var COUNT_DURATION_MS = 900;
  var COUNTDOWN_DURATION_MS = 620;
  var LABEL_STAGGER_MS = 60;

  var hasRun = false;

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function formatNumber(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  function buildCharSpans(text, targetEl) {
    targetEl.textContent = '';
    var spans = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      var span = document.createElement('span');
      span.className = 'stat-digit';
      span.textContent = ch;
      span.style.opacity = '0';
      span.style.transform = 'translate3d(0, 2px, 0) scale(0.8)';
      targetEl.appendChild(span);
      spans.push(span);
    }
    return spans;
  }

  function animateDigitSpring(span, delayMs, onDone) {
    setTimeout(function () {
      span.style.willChange = 'transform, opacity';
      var p = 0;
      var pv = 0;
      var last = performance.now();

      function stepFrame(now) {
        var dt = Math.min((now - last) / 1000, 0.032);
        last = now;

        var rem = dt;
        while (rem > 0) {
          var s = Math.min(rem, SUB_STEP);
          var acc = DIGIT_STIFFNESS * (1 - p) - DIGIT_DAMPING * pv;
          pv += acc * s;
          p += pv * s;
          rem -= s;
        }

        var scale = 0.8 + 0.2 * p;
        var y = 2 * (1 - Math.min(1, p));
        var op = Math.max(0, Math.min(1, p * 1.35));

        span.style.opacity = op.toFixed(3);
        span.style.transform =
          'translate3d(0, ' + y.toFixed(2) + 'px, 0) scale(' + scale.toFixed(4) + ')';

        if (Math.abs(1 - p) < 0.002 && Math.abs(pv) < 0.015) {
          span.style.opacity = '1';
          span.style.transform = '';
          span.style.willChange = '';
          if (onDone) onDone();
          return;
        }

        requestAnimationFrame(stepFrame);
      }

      requestAnimationFrame(stepFrame);
    }, delayMs);
  }

  function revealLabel(item, delayMs) {
    var label = item.querySelector('.stat-item__label');
    if (!label) return;
    setTimeout(function () {
      label.classList.add('is-shown');
    }, delayMs);
  }

  function runCountdownStat(item, itemIdx) {
    var numEl = item.querySelector('.stat-item__num');
    var fromVal = parseInt(item.getAttribute('data-from') || '9', 10);
    var toVal = parseInt(item.getAttribute('data-to') || '0', 10);
    if (!numEl) return;

    numEl.textContent = '';

    var startSpan = document.createElement('span');
    startSpan.className = 'stat-digit';
    startSpan.textContent = String(fromVal);
    startSpan.style.opacity = '0';
    startSpan.style.transform = 'translate3d(0, 2px, 0) scale(0.8)';

    var arrowSpan = document.createElement('span');
    arrowSpan.className = 'stat-arrow';
    arrowSpan.textContent = '→';

    var endSpan = document.createElement('span');
    endSpan.className = 'stat-digit';
    endSpan.textContent = String(fromVal);
    endSpan.style.opacity = '0';
    endSpan.style.transform = 'translate3d(0, 2px, 0) scale(0.8)';

    numEl.appendChild(startSpan);
    numEl.appendChild(arrowSpan);
    numEl.appendChild(endSpan);

    // Pop in starting "9" and target digit, then count down 9 -> 0
    animateDigitSpring(startSpan, 0);
    animateDigitSpring(endSpan, DIGIT_STAGGER_MS * 2);

    var startTime = performance.now() + DIGIT_STAGGER_MS * 2;
    function tickDown(now) {
      var elapsed = now - startTime;
      if (elapsed < 0) {
        requestAnimationFrame(tickDown);
        return;
      }
      var t = Math.min(1, elapsed / COUNTDOWN_DURATION_MS);
      var eased = easeOutCubic(t);
      var current = Math.round(fromVal + (toVal - fromVal) * eased);
      endSpan.textContent = String(current);

      if (t >= 0.85) {
        arrowSpan.classList.add('is-shown');
      }

      if (t < 1) {
        requestAnimationFrame(tickDown);
      } else {
        endSpan.textContent = String(toVal);
        arrowSpan.classList.add('is-shown');
        revealLabel(item, itemIdx * LABEL_STAGGER_MS);
      }
    }

    requestAnimationFrame(tickDown);
  }

  function runCountUpStat(item, itemIdx) {
    var numEl = item.querySelector('.stat-item__num');
    var prefix = item.getAttribute('data-prefix') || '';
    var targetVal = parseInt(item.getAttribute('data-count-to') || '0', 10);
    if (!numEl) return;

    var finalStr = formatNumber(targetVal);

    // Measure exact final width before clearing so the card never shifts width
    numEl.textContent = prefix + finalStr;
    var lockedWidth = numEl.getBoundingClientRect().width;
    if (lockedWidth > 0) {
      numEl.style.minWidth = Math.ceil(lockedWidth) + 'px';
    }

    var fullPrefixSpans = prefix ? buildCharSpans(prefix, numEl) : [];
    if (!prefix) numEl.textContent = '';

    var countWrap = document.createElement('span');
    countWrap.className = 'stat-count-wrap';
    numEl.appendChild(countWrap);

    var digitSpans = buildCharSpans(finalStr, countWrap);
    var allSpans = fullPrefixSpans.concat(digitSpans);

    for (var i = 0; i < allSpans.length; i++) {
      animateDigitSpring(allSpans[i], i * DIGIT_STAGGER_MS);
    }

    var startTime = performance.now();
    function tickUp(now) {
      var t = Math.min(1, (now - startTime) / COUNT_DURATION_MS);
      var eased = easeOutCubic(t);
      var val = Math.round(targetVal * eased);
      var str = formatNumber(val);

      // Fill left-to-right with only real digits (no fake leading zeros)
      for (var d = 0; d < digitSpans.length; d++) {
        digitSpans[d].textContent = d < str.length ? str.charAt(d) : '';
      }

      if (t < 1) {
        requestAnimationFrame(tickUp);
      } else {
        for (var k = 0; k < digitSpans.length; k++) {
          digitSpans[k].textContent = finalStr.charAt(k);
        }
        revealLabel(item, itemIdx * LABEL_STAGGER_MS);
      }
    }

    requestAnimationFrame(tickUp);
  }

  function runPopStat(item, itemIdx) {
    var numEl = item.querySelector('.stat-item__num');
    if (!numEl) return;
    var text = (numEl.textContent || '').trim();
    var spans = buildCharSpans(text, numEl);
    var lastIdx = spans.length - 1;

    for (var i = 0; i < spans.length; i++) {
      (function (idx) {
        animateDigitSpring(spans[idx], idx * DIGIT_STAGGER_MS, function () {
          if (idx === lastIdx) {
            revealLabel(item, itemIdx * LABEL_STAGGER_MS);
          }
        });
      })(i);
    }
  }

  function triggerStrip() {
    if (hasRun) return;
    hasRun = true;

    if (reducedMotion.matches) {
      strip.classList.add('is-revealed');
      for (var r = 0; r < items.length; r++) {
        var lbl = items[r].querySelector('.stat-item__label');
        if (lbl) lbl.classList.add('is-shown');
      }
      return;
    }

    strip.classList.add('is-revealed');

    for (var i = 0; i < items.length; i++) {
      var type = items[i].getAttribute('data-stat-type') || 'pop';
      if (type === 'countdown') {
        runCountdownStat(items[i], i);
      } else if (type === 'countup') {
        runCountUpStat(items[i], i);
      } else {
        runPopStat(items[i], i);
      }
    }
  }

  // Prepare hidden initial state (JS-only progressive enhancement)
  strip.classList.add('is-pending');

  // If already in view on load, run after 150ms delay
  var rect = strip.getBoundingClientRect();
  var inViewOnLoad = rect.top < window.innerHeight && rect.bottom > 0;
  if (inViewOnLoad) {
    setTimeout(triggerStrip, 150);
    return;
  }

  if (typeof IntersectionObserver === 'function') {
    var io = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            io.disconnect();
            triggerStrip();
            return;
          }
        }
      },
      { threshold: 0.25 }
    );
    io.observe(strip);
  } else {
    triggerStrip();
  }
})();
