/* Skeleton-to-content shimmer handoff for /blog/ post index. */
(function () {
  'use strict';

  var list = document.getElementById('blog-posts');
  var liveEl = document.getElementById('blog-live');
  if (!list) return;

  var cards = Array.prototype.slice.call(list.querySelectorAll('[data-handoff-card]'));
  if (!cards.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var IDLE_SWEEP_MS = 680;   // Duration of one shimmer pass while waiting for data
  var REVEAL_TOTAL_MS = 720; // Total handoff window across all cards once sweep finishes
  var CARD_SWEEP_MS = 320;   // Per-card shimmer reveal beam pass
  var EXCERPT_LAG = 0.28;    // Fraction of card sweep after which excerpt reveals behind title

  // Prepare per-card element refs
  var items = cards.map(function (card) {
    return {
      card: card,
      shimmer: card.querySelector('.post__shimmer'),
      skelHead: card.querySelector('.post__skel-head'),
      skelLines: card.querySelector('.post__skel-lines'),
      headEls: Array.prototype.slice.call(card.querySelectorAll('.blog-card__top, .post__title, .when')),
      bodyEls: Array.prototype.slice.call(card.querySelectorAll('.post__blurb, .blog-card__result, .tags')),
    };
  });

  function setWillChange(active) {
    var v = active ? 'transform, opacity' : '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.shimmer) it.shimmer.style.willChange = active ? 'transform, opacity' : '';
      for (var h = 0; h < it.headEls.length; h++) it.headEls[h].style.willChange = v;
      for (var b = 0; b < it.bodyEls.length; b++) it.bodyEls[b].style.willChange = v;
    }
  }

  function finishHandoff() {
    setWillChange(false);
    list.classList.remove('is-handoff-loading', 'is-handoff-revealing');
    list.classList.add('is-handoff-done');
    list.setAttribute('aria-busy', 'false');

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.shimmer) {
        it.shimmer.style.opacity = '0';
        it.shimmer.style.transform = '';
      }
      if (it.skelHead) it.skelHead.style.opacity = '0';
      if (it.skelLines) it.skelLines.style.opacity = '0';
      for (var h = 0; h < it.headEls.length; h++) {
        it.headEls[h].style.opacity = '1';
        it.headEls[h].style.transform = '';
      }
      for (var b = 0; b < it.bodyEls.length; b++) {
        it.bodyEls[b].style.opacity = '1';
        it.bodyEls[b].style.transform = '';
      }
    }

    if (liveEl) {
      liveEl.textContent = cards.length + ' write-ups loaded';
    }
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  // Enter loading state immediately
  list.setAttribute('aria-busy', 'true');
  list.classList.add('is-handoff-loading');

  var dataReady = false;
  var revealStarted = false;
  var sweepStart = performance.now();
  var revealStart = 0;
  var rafId = null;

  // Fetch post metadata JSON (falls back gracefully if offline / local file)
  function loadPosts() {
    if (typeof fetch !== 'function') {
      return Promise.resolve();
    }
    return fetch('/blog/posts.json', { cache: 'no-cache' })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .catch(function () {
        return null;
      });
  }

  // Reduced motion: static skeleton while loading, then 150ms opacity cross-fade
  if (reducedMotion.matches) {
    loadPosts().then(function () {
      list.classList.remove('is-handoff-loading');
      list.classList.add('is-handoff-revealing');
      setTimeout(finishHandoff, 150);
    });
    return;
  }

  setWillChange(true);

  function tick(now) {
    if (!revealStarted) {
      var elapsed = now - sweepStart;
      var phase = elapsed / IDLE_SWEEP_MS;

      if (phase >= 1) {
        if (dataReady) {
          // Current sweep finished — now paint real content in during the reveal sweep
          revealStarted = true;
          revealStart = now;
          list.classList.remove('is-handoff-loading');
          list.classList.add('is-handoff-revealing');
        } else {
          // Start next idle shimmer sweep
          sweepStart = now;
          phase = 0;
        }
      }

      if (!revealStarted) {
        var sweepX = -100 + phase * 220; // -100% -> +120%
        for (var i = 0; i < items.length; i++) {
          var sh = items[i].shimmer;
          if (sh) {
            sh.style.opacity = '1';
            sh.style.transform = 'translate3d(' + sweepX.toFixed(2) + '%, 0, 0)';
          }
        }
        rafId = requestAnimationFrame(tick);
        return;
      }
    }

    // Reveal sweep: card by card across REVEAL_TOTAL_MS, title/date before excerpt
    var revealElapsed = now - revealStart;
    var stagger =
      items.length > 1 ? (REVEAL_TOTAL_MS - CARD_SWEEP_MS) / (items.length - 1) : 0;

    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var cardStart = j * stagger;
      var localT = clamp01((revealElapsed - cardStart) / CARD_SWEEP_MS);

      // Shimmer beam passes across the card and paints content in its wake
      if (it.shimmer) {
        if (localT <= 0 || localT >= 1) {
          it.shimmer.style.opacity = '0';
        } else {
          var beamX = -100 + localT * 220;
          var beamOp = localT < 0.15 ? localT / 0.15 : localT > 0.8 ? (1 - localT) / 0.2 : 1;
          it.shimmer.style.opacity = beamOp.toFixed(3);
          it.shimmer.style.transform = 'translate3d(' + beamX.toFixed(2) + '%, 0, 0)';
        }
      }

      // 1. Eyebrow + title + date reveal first (whole elements, never mid-word)
      var headT = easeOutCubic(clamp01((localT - 0.12) / 0.42));
      if (it.skelHead) it.skelHead.style.opacity = (1 - headT).toFixed(3);
      for (var h = 0; h < it.headEls.length; h++) {
        it.headEls[h].style.opacity = headT.toFixed(3);
        it.headEls[h].style.transform = 'translate3d(0, ' + ((1 - headT) * 5).toFixed(2) + 'px, 0)';
      }

      // 2. Excerpt + metric + tags reveal in the wake behind title
      var bodyT = easeOutCubic(clamp01((localT - (0.12 + EXCERPT_LAG)) / 0.46));
      if (it.skelLines) it.skelLines.style.opacity = (1 - bodyT).toFixed(3);
      for (var b = 0; b < it.bodyEls.length; b++) {
        it.bodyEls[b].style.opacity = bodyT.toFixed(3);
        it.bodyEls[b].style.transform = 'translate3d(0, ' + ((1 - bodyT) * 5).toFixed(2) + 'px, 0)';
      }
    }

    if (revealElapsed >= REVEAL_TOTAL_MS) {
      finishHandoff();
      rafId = null;
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  loadPosts().then(function () {
    dataReady = true;
  });
})();
