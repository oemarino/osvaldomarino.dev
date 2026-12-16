/* Word-by-word spring text reveal with synchronized trailing accent line. */
(function () {
  'use strict';

  var heroH1 = document.querySelector('.hero h1');
  var sectionHeads = Array.prototype.slice.call(
    document.querySelectorAll('.section-head h2, .section-head h1, #server-h, #contact-h')
  );

  var targets = [];
  if (heroH1) {
    targets.push({ el: heroH1, mode: 'fade', immediate: true });
  }
  for (var i = 0; i < sectionHeads.length; i++) {
    if (sectionHeads[i] !== heroH1) {
      targets.push({ el: sectionHeads[i], mode: 'underline', immediate: false });
    }
  }

  if (!targets.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Word rise spring: stiffness 420, damping 28 -> ζ ≈ 0.683, crisp ~280ms settle
  var WORD_STIFFNESS = 420;
  var WORD_DAMPING = 28;
  // Trailing line spring: slightly softer so its leading edge trails just behind the words
  var LINE_STIFFNESS = 300;
  var LINE_DAMPING = 28;
  var SUB_STEP = 1 / 240;

  var RISE_PX = 12;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function setupHeading(item) {
    var el = item.el;
    var text = (el.textContent || '').trim();
    if (!text) return null;

    el.setAttribute('aria-label', text);
    el.classList.add('is-reveal-enhanced');
    el.setAttribute('data-reveal-mode', item.mode);

    if (reducedMotion.matches) {
      el.classList.add('is-reveal-reduced-pending');
      return { el: el, mode: item.mode, reduced: true, triggered: false };
    }

    // Split into word spans while preserving exact whitespace & layout
    var tokens = text.split(/(\s+)/);
    el.textContent = '';

    var wordSpans = [];
    for (var t = 0; t < tokens.length; t++) {
      var tok = tokens[t];
      if (!tok) continue;
      if (/^\s+$/.test(tok)) {
        el.appendChild(document.createTextNode(tok));
      } else {
        var span = document.createElement('span');
        span.className = 'reveal-word';
        span.setAttribute('aria-hidden', 'true');
        span.textContent = tok;
        span.style.opacity = '0';
        span.style.transform = 'translate3d(0, ' + RISE_PX + 'px, 0)';
        el.appendChild(span);
        wordSpans.push(span);
      }
    }

    var line = document.createElement('span');
    line.className = 'reveal-line';
    line.setAttribute('aria-hidden', 'true');
    el.appendChild(line);

    // Compute per-word horizontal progress fractions after layout is reserved
    var totalW = Math.max(1, el.offsetWidth);
    var wordStates = wordSpans.map(function (span) {
      var rightEdge = (span.offsetLeft + span.offsetWidth) / totalW;
      return {
        span: span,
        rightFrac: clamp(rightEdge, 0.12, 1),
        p: 0,
        v: 0,
        unlockAt: 0,
      };
    });

    return {
      el: el,
      mode: item.mode,
      reduced: false,
      triggered: false,
      words: wordStates,
      line: line,
      lineP: 0,
      lineV: 0,
    };
  }

  function runReveal(state) {
    if (!state || state.triggered) return;
    state.triggered = true;

    if (state.reduced) {
      requestAnimationFrame(function () {
        state.el.classList.remove('is-reveal-reduced-pending');
        state.el.classList.add('is-reveal-reduced-shown');
      });
      return;
    }

    var words = state.words;
    var count = words.length;
    // 40ms stagger capped so total reveal stays comfortably under 700ms
    var stagger = count > 1 ? Math.min(40, Math.floor(260 / (count - 1))) : 0;
    var startTime = performance.now();

    state.line.style.willChange = 'transform, opacity';
    for (var i = 0; i < count; i++) {
      words[i].span.style.willChange = 'transform, opacity';
      words[i].unlockAt = startTime + i * stagger;
    }

    var lastTime = startTime;

    function tick(now) {
      var dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;

      var allWordsSettled = true;
      var lineTarget = 0;

      for (var w = 0; w < count; w++) {
        var ws = words[w];
        if (now < ws.unlockAt) {
          allWordsSettled = false;
          continue;
        }

        var rem = dt;
        while (rem > 0) {
          var s = Math.min(rem, SUB_STEP);
          var acc = WORD_STIFFNESS * (1 - ws.p) - WORD_DAMPING * ws.v;
          ws.v += acc * s;
          ws.p += ws.v * s;
          rem -= s;
        }

        var y = RISE_PX * (1 - ws.p);
        var op = clamp(ws.p * 1.25, 0, 1);
        ws.span.style.opacity = op.toFixed(3);
        ws.span.style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';

        // Track leading edge behind revealed words
        var wordReach = ws.rightFrac * clamp(ws.p, 0, 1);
        if (wordReach > lineTarget) lineTarget = wordReach;

        if (Math.abs(1 - ws.p) > 0.002 || Math.abs(ws.v) > 0.015) {
          allWordsSettled = false;
        } else {
          ws.p = 1;
          ws.v = 0;
          ws.span.style.opacity = '1';
          ws.span.style.transform = '';
          ws.span.style.willChange = '';
        }
      }

      // Advance trailing line spring toward current revealed word extent
      var remLine = dt;
      while (remLine > 0) {
        var sl = Math.min(remLine, SUB_STEP);
        var accL = LINE_STIFFNESS * (lineTarget - state.lineP) - LINE_DAMPING * state.lineV;
        state.lineV += accL * sl;
        state.lineP += state.lineV * sl;
        remLine -= sl;
      }

      var lineScale = clamp(state.lineP, 0, 1);
      state.line.style.transform = 'scaleX(' + lineScale.toFixed(4) + ')';

      var lineSettled =
        allWordsSettled &&
        Math.abs(1 - state.lineP) < 0.004 &&
        Math.abs(state.lineV) < 0.02;

      if (lineSettled) {
        state.line.style.transform = 'scaleX(1)';
        state.line.style.willChange = '';
        if (state.mode === 'fade') {
          state.line.classList.add('is-faded');
          state.el.dispatchEvent(new CustomEvent('hero:reveal-done', { bubbles: true }));
        } else {
          state.line.classList.add('is-settled');
        }
        return;
      }

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  var prepared = [];
  for (var t = 0; t < targets.length; t++) {
    var st = setupHeading(targets[t]);
    if (st) {
      prepared.push({ state: st, immediate: targets[t].immediate });
    }
  }

  var observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(
      function (entries) {
        for (var e = 0; e < entries.length; e++) {
          if (!entries[e].isIntersecting) continue;
          var targetNode = entries[e].target;
          observer.unobserve(targetNode);
          for (var p = 0; p < prepared.length; p++) {
            if (prepared[p].state.el === targetNode) {
              runReveal(prepared[p].state);
              break;
            }
          }
        }
      },
      { threshold: 0.35 }
    );
  }

  for (var k = 0; k < prepared.length; k++) {
    var entry = prepared[k];
    var r = entry.state.el.getBoundingClientRect();
    var alreadyVisible = r.top < window.innerHeight && r.bottom > 0;
    if (entry.immediate || alreadyVisible || !observer) {
      (function (s, delay) {
        setTimeout(function () {
          runReveal(s);
        }, delay);
      })(entry.state, entry.immediate ? 60 : 120);
    } else {
      observer.observe(entry.state.el);
    }
  }
})();
