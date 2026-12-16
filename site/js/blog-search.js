/* Expanding blog search field that unrolls from a single magnifying-glass icon. */
(function () {
  'use strict';

  var root = document.getElementById('blog-search');
  var shell = document.getElementById('blog-search-shell');
  var trigger = document.getElementById('blog-search-trigger');
  var input = document.getElementById('blog-search-input');
  var clearBtn = document.getElementById('blog-search-clear');
  var list = document.getElementById('blog-posts') || document.getElementById('work-panel');
  var emptyEl = document.getElementById('blog-search-empty');
  var liveEl = document.getElementById('blog-live');

  if (!root || !shell || !trigger || !input || !clearBtn || !list) return;

  var cards = Array.prototype.slice.call(list.querySelectorAll('.blog-card, .post, .project, .writeup-row'));
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Spring: stiffness 360, damping 28, mass 1 -> ζ ≈ 0.738, subtle ~3% overshoot, settles ~340ms
  var STIFFNESS = 360;
  var DAMPING = 28;
  var SUB_STEP = 1 / 240;

  var CLOSED_W = 36;
  var MAX_OPEN_W = 272;

  var isOpen = false;
  var p = 0;       // normalized expansion [0..1]
  var pv = 0;      // velocity
  var targetP = 0; // 0 or 1
  var openWidth = MAX_OPEN_W;
  var autofocusPending = false;

  var rafId = null;
  var lastTime = 0;
  var hideTimers = new WeakMap();
  var dissolveRaf = null;
  var dissolveOverlay = null;
  var restoreTimers = [];

  // Pre-index searchable text per card (title + excerpt + tags)
  var entries = cards.map(function (card) {
    var titleEl = card.querySelector('.post__title, h2, h3');
    var blurbEl = card.querySelector('.post__blurb, .blog-card__blurb, p:not(.when):not(.meta)');
    var tagsEl = card.querySelector('.tags');
    var linkEl = card.querySelector('.post__title a, h2 a, h3 a');
    var hay = (
      (titleEl ? titleEl.textContent : '') +
      ' ' +
      (blurbEl ? blurbEl.textContent : '') +
      ' ' +
      (tagsEl ? tagsEl.textContent : '')
    )
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

    return {
      card: card,
      link: linkEl,
      hay: hay,
      visible: true,
    };
  });

  function computeOpenWidth() {
    var rect = root.getBoundingClientRect();
    // Available room to the left of the right-anchored 36px anchor, staying inside viewport
    var maxAvail = Math.max(180, Math.floor(rect.right - 16));
    openWidth = Math.min(MAX_OPEN_W, maxAvail);
  }

  function clearRestoreTimers() {
    for (var i = 0; i < restoreTimers.length; i++) {
      clearTimeout(restoreTimers[i]);
    }
    restoreTimers = [];
  }

  function cancelDissolve() {
    if (dissolveRaf !== null) {
      cancelAnimationFrame(dissolveRaf);
      dissolveRaf = null;
    }
    if (dissolveOverlay && dissolveOverlay.parentNode) {
      dissolveOverlay.parentNode.removeChild(dissolveOverlay);
    }
    dissolveOverlay = null;
    input.classList.remove('is-dissolving');
  }

  function restoreCardsStaggered() {
    clearRestoreTimers();
    var staggerIdx = 0;
    var matchCount = 0;

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      entry.card.setAttribute('data-search-hidden', 'false');
      var catHidden = entry.card.getAttribute('data-cat-hidden') === 'true';
      if (catHidden) continue;
      matchCount++;

      if (entry.visible) continue;
      entry.visible = true;

      var prevTimer = hideTimers.get(entry.card);
      if (prevTimer) {
        clearTimeout(prevTimer);
        hideTimers.delete(entry.card);
      }

      if (reducedMotion.matches) {
        entry.card.hidden = false;
        entry.card.classList.remove('is-search-out');
        entry.card.classList.add('is-search-in');
        (function (el) {
          requestAnimationFrame(function () {
            el.classList.remove('is-search-in');
          });
        })(entry.card);
        continue;
      }

      (function (el, delay) {
        var tid = setTimeout(function () {
          el.hidden = false;
          el.classList.remove('is-search-out');
          el.classList.add('is-search-in');
          requestAnimationFrame(function () {
            el.classList.remove('is-search-in');
          });
        }, delay);
        restoreTimers.push(tid);
      })(entry.card, staggerIdx * 30);

      staggerIdx++;
    }

    if (emptyEl) {
      emptyEl.hidden = matchCount > 0;
    }
    syncWorkGroups();
  }

  function syncWorkGroups() {
    var gridWrap = document.getElementById('work-grid');
    var listWrap = document.getElementById('write-ups');
    if (gridWrap) {
      var anyGrid = false;
      for (var g = 0; g < entries.length; g++) {
        if (entries[g].visible && gridWrap.contains(entries[g].card)) {
          anyGrid = true;
          break;
        }
      }
      gridWrap.hidden = !anyGrid;
    }
    if (listWrap) {
      var anyList = false;
      for (var l = 0; l < entries.length; l++) {
        if (entries[l].visible && listWrap.contains(entries[l].card)) {
          anyList = true;
          break;
        }
      }
      listWrap.hidden = !anyList;
    }
  }

  function dissolveClear() {
    var text = input.value;
    if (!text) return;

    cancelDissolve();

    if (reducedMotion.matches) {
      input.value = '';
      updateClearVisibility();
      restoreCardsStaggered();
      input.focus();
      return;
    }

    // Match input typography and exact position for zero misalignment
    var cs = window.getComputedStyle(input);
    var overlay = document.createElement('span');
    overlay.className = 'blog-search__dissolve';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.left = input.offsetLeft + 'px';
    overlay.style.top = input.offsetTop + 'px';
    overlay.style.width = input.offsetWidth + 'px';
    overlay.style.height = input.offsetHeight + 'px';
    overlay.style.fontFamily = cs.fontFamily;
    overlay.style.fontSize = cs.fontSize;
    overlay.style.fontWeight = cs.fontWeight;
    overlay.style.letterSpacing = cs.letterSpacing;
    overlay.style.lineHeight = cs.lineHeight;
    overlay.style.paddingLeft = cs.paddingLeft;
    overlay.style.paddingRight = cs.paddingRight;
    overlay.style.color = cs.color;

    var inner = document.createElement('span');
    inner.className = 'blog-search__dissolve-inner';
    if (input.scrollLeft) {
      inner.style.transform = 'translate3d(' + -input.scrollLeft + 'px, 0, 0)';
    }

    var chars = [];
    for (var i = 0; i < text.length; i++) {
      var span = document.createElement('span');
      span.className = 'dissolve-char';
      span.textContent = text.charAt(i) === ' ' ? '\u00A0' : text.charAt(i);
      span.style.willChange = 'transform, opacity, filter';
      inner.appendChild(span);
      chars.push(span);
    }

    overlay.appendChild(inner);
    shell.appendChild(overlay);
    dissolveOverlay = overlay;

    // Hide real text & clear input so typing mid-dissolve works immediately
    input.classList.add('is-dissolving');
    input.value = '';
    input.focus();

    // Fade out × button as field empties
    clearBtn.classList.remove('is-visible');
    clearBtn.setAttribute('tabindex', '-1');

    var TOTAL_MS = 300;
    var CHAR_DUR = 170;
    var maxStagger = TOTAL_MS - CHAR_DUR;
    var stepMs = chars.length > 1 ? Math.min(18, maxStagger / (chars.length - 1)) : 0;
    var startTime = performance.now();

    function stepDissolve(now) {
      var elapsed = now - startTime;
      var done = true;

      for (var c = 0; c < chars.length; c++) {
        var local = (elapsed - c * stepMs) / CHAR_DUR;
        if (local < 0) {
          done = false;
          continue;
        }
        if (local < 1) {
          done = false;
        }
        var t = local < 0 ? 0 : local > 1 ? 1 : local;
        var eased = 1 - Math.pow(1 - t, 2);
        var op = 1 - eased;
        var blur = 6 * eased;
        var y = -5 * eased;

        chars[c].style.opacity = op.toFixed(3);
        chars[c].style.filter = 'blur(' + blur.toFixed(2) + 'px)';
        chars[c].style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';
      }

      if (done) {
        cancelDissolve();
        updateClearVisibility();
        restoreCardsStaggered();
        input.focus();
        return;
      }

      dissolveRaf = requestAnimationFrame(stepDissolve);
    }

    dissolveRaf = requestAnimationFrame(stepDissolve);
  }

  function updateClearVisibility() {
    var show = isOpen && input.value.length > 0;
    clearBtn.classList.toggle('is-visible', show);
    clearBtn.setAttribute('tabindex', show ? '0' : '-1');
    clearBtn.setAttribute('aria-label', 'Clear search');
  }

  function filterPosts(query) {
    var q = query.trim().toLowerCase();
    var matchCount = 0;

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var searchMatch = !q || entry.hay.indexOf(q) !== -1;
      entry.card.setAttribute('data-search-hidden', searchMatch ? 'false' : 'true');

      var catHidden = entry.card.getAttribute('data-cat-hidden') === 'true';
      var match = searchMatch && !catHidden;
      if (match) matchCount++;

      if (match === entry.visible) continue;
      entry.visible = match;

      var prevTimer = hideTimers.get(entry.card);
      if (prevTimer) {
        clearTimeout(prevTimer);
        hideTimers.delete(entry.card);
      }

      if (match) {
        entry.card.hidden = false;
        entry.card.classList.remove('is-search-out');
        if (!reducedMotion.matches) {
          entry.card.classList.add('is-search-in');
          (function (el) {
            requestAnimationFrame(function () {
              el.classList.remove('is-search-in');
            });
          })(entry.card);
        }
      } else {
        if (reducedMotion.matches) {
          entry.card.hidden = true;
        } else {
          entry.card.classList.add('is-search-out');
          (function (el) {
            var tid = setTimeout(function () {
              el.hidden = true;
              el.classList.remove('is-search-out');
              hideTimers.delete(el);
            }, 150);
            hideTimers.set(el, tid);
          })(entry.card);
        }
      }
    }

    if (emptyEl) {
      emptyEl.hidden = matchCount > 0;
    }
    syncWorkGroups();

    if (liveEl && q.length > 0) {
      liveEl.textContent =
        matchCount === 0
          ? 'No matching write-ups'
          : matchCount + (matchCount === 1 ? ' write-up matches' : ' write-ups match');
    }
  }

  function setWillChange(active) {
    shell.style.willChange = active ? 'width' : '';
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    setWillChange(false);
  }

  function renderExpansion(progress) {
    var clampedW = Math.max(CLOSED_W, CLOSED_W + (openWidth - CLOSED_W) * progress);
    shell.style.width = clampedW.toFixed(2) + 'px';

    // Reveal placeholder only after ~70% expansion
    var showPlaceholder = isOpen && progress >= 0.7;
    root.setAttribute('data-placeholder', showPlaceholder ? 'show' : 'hide');
    updateClearVisibility();
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var remaining = dt;
    while (remaining > 0) {
      var step = Math.min(remaining, SUB_STEP);
      var accel = STIFFNESS * (targetP - p) - DAMPING * pv;
      pv += accel * step;
      p += pv * step;
      if (targetP === 0 && p < 0) {
        p = 0;
        pv = 0;
      }
      remaining -= step;
    }

    renderExpansion(p);

    if (autofocusPending && targetP === 1 && p >= 0.94) {
      autofocusPending = false;
      input.focus();
    }

    var settled = Math.abs(targetP - p) < 0.002 && Math.abs(pv) < 0.015;
    if (settled) {
      p = targetP;
      pv = 0;
      renderExpansion(p);
      if (autofocusPending && targetP === 1) {
        autofocusPending = false;
        input.focus();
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

  function expand() {
    if (isOpen) return;
    isOpen = true;
    targetP = 1;
    computeOpenWidth();

    root.setAttribute('data-open', 'true');
    trigger.setAttribute('aria-expanded', 'true');
    input.setAttribute('tabindex', '0');

    if (reducedMotion.matches) {
      stopLoop();
      p = 1;
      pv = 0;
      shell.style.width = openWidth + 'px';
      root.setAttribute('data-placeholder', 'show');
      updateClearVisibility();
      if (typeof shell.animate === 'function') {
        shell.animate([{ opacity: 0.35 }, { opacity: 1 }], {
          duration: 120,
          easing: 'ease-out',
        });
      }
      input.focus();
      return;
    }

    autofocusPending = true;
    startLoop();
  }

  function collapse(returnFocus) {
    if (!isOpen) return;
    isOpen = false;
    targetP = 0;
    autofocusPending = false;

    if (input.value !== '') {
      input.value = '';
      filterPosts('');
    }

    root.setAttribute('data-open', 'false');
    root.setAttribute('data-placeholder', 'hide');
    trigger.setAttribute('aria-expanded', 'false');
    input.setAttribute('tabindex', '-1');
    updateClearVisibility();

    if (returnFocus) {
      trigger.focus();
    }

    if (reducedMotion.matches) {
      stopLoop();
      p = 0;
      pv = 0;
      shell.style.width = CLOSED_W + 'px';
      if (typeof shell.animate === 'function') {
        shell.animate([{ opacity: 0.35 }, { opacity: 1 }], {
          duration: 120,
          easing: 'ease-out',
        });
      }
      return;
    }

    startLoop();
  }

  trigger.addEventListener('click', function () {
    if (!isOpen) {
      expand();
    } else {
      input.focus();
    }
  });

  clearBtn.addEventListener('click', function () {
    if (input.value.length > 0) {
      dissolveClear();
    } else {
      collapse(true);
    }
  });

  input.addEventListener('input', function () {
    // If user starts typing mid-dissolve, cancel overlay instantly and show real text
    if (dissolveOverlay) {
      cancelDissolve();
    }
    clearRestoreTimers();
    filterPosts(input.value);
    updateClearVisibility();
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value.length > 0) {
        dissolveClear();
      } else {
        cancelDissolve();
        collapse(true);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].visible && entries[i].link) {
          window.location.href = entries[i].link.href;
          return;
        }
      }
    }
  });

  // Collapse when clicking outside if empty
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!isOpen) return;
      if (root.contains(e.target)) return;
      if (input.value.trim() === '') {
        collapse(false);
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'resize',
    function () {
      if (!isOpen) return;
      computeOpenWidth();
      if (rafId === null) {
        shell.style.width = openWidth + 'px';
      }
    },
    { passive: true }
  );

  shell.style.width = CLOSED_W + 'px';
})();
