/* Filter tabs (All / Projects / Labs / Incident reports) for the merged Projects & Write-ups section. */
(function () {
  'use strict';

  var tablist = document.getElementById('work-tabs');
  var panel = document.getElementById('work-panel');
  if (!tablist || !panel) return;

  var pill = tablist.querySelector('.work-tabs__pill');
  var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
  var items = Array.prototype.slice.call(panel.querySelectorAll('[data-categories]'));
  var gridWrap = document.getElementById('work-grid');
  var listWrap = document.getElementById('write-ups');
  if (!pill || !tabs.length || !items.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Two-spring leading/trailing edge glide (~340ms total)
  var LEAD_STIFFNESS = 400;
  var LEAD_DAMPING = 35;
  var TRAIL_STIFFNESS = 260;
  var TRAIL_DAMPING = 26;
  var TRAIL_DELAY_MS = 50;
  var SUB_STEP = 1 / 240;
  var STAGGER_MS = 30;

  var activeIndex = 0;
  var leftEdge = 0;
  var rightEdge = 0;
  var vLeft = 0;
  var vRight = 0;
  var targetLeft = 0;
  var targetRight = 0;
  var trailingEdge = null;
  var trailUnlockTime = 0;

  var rafId = null;
  var lastTime = 0;
  var pendingFilter = 'all';
  var filterApplied = true;
  var tabMetrics = [];
  var staggerTimers = [];

  function measureTabs() {
    var listRect = tablist.getBoundingClientRect();
    tabMetrics = tabs.map(function (tab) {
      var r = tab.getBoundingClientRect();
      return {
        left: r.left - listRect.left,
        right: r.right - listRect.left,
        width: r.width,
      };
    });
  }

  function renderPill(l, r) {
    pill.style.transform = 'translate3d(' + l.toFixed(2) + 'px, 0, 0)';
    pill.style.width = Math.max(0, r - l).toFixed(2) + 'px';
  }

  function updateTabHighlights(l, r) {
    for (var i = 0; i < tabs.length; i++) {
      var m = tabMetrics[i];
      if (!m || m.width <= 0) continue;
      var overlap = Math.max(0, Math.min(r, m.right) - Math.max(l, m.left)) / m.width;
      tabs[i].classList.toggle('is-pill-under', i === activeIndex && overlap >= 0.45);
    }
  }

  function clearStaggerTimers() {
    for (var i = 0; i < staggerTimers.length; i++) {
      clearTimeout(staggerTimers[i]);
    }
    staggerTimers = [];
  }

  function applyFilter(filter, instant) {
    clearStaggerTimers();
    var visibleIdx = 0;
    var gridVisible = 0;
    var listVisible = 0;
    var emptyEl = document.getElementById('blog-search-empty');

    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var cats = (el.getAttribute('data-categories') || '').split(/\s+/);
      var catMatch = filter === 'all' || cats.indexOf(filter) !== -1;
      el.setAttribute('data-cat-hidden', catMatch ? 'false' : 'true');

      var searchHidden = el.getAttribute('data-search-hidden') === 'true';
      var match = catMatch && !searchHidden;

      if (!match) {
        el.hidden = true;
        el.classList.remove('is-work-enter', 'is-work-in');
        el.style.willChange = '';
        continue;
      }

      el.hidden = false;
      if (gridWrap && gridWrap.contains(el)) gridVisible++;
      if (listWrap && listWrap.contains(el)) listVisible++;

      if (instant) {
        el.classList.remove('is-work-enter', 'is-work-in');
        el.style.willChange = '';
        continue;
      }

      (function (node, delay) {
        node.classList.remove('is-work-in');
        node.classList.add('is-work-enter');
        node.style.willChange = 'transform, opacity';

        var t1 = setTimeout(function () {
          requestAnimationFrame(function () {
            node.classList.add('is-work-in');
          });
        }, delay);

        var t2 = setTimeout(function () {
          node.classList.remove('is-work-enter', 'is-work-in');
          node.style.willChange = '';
        }, delay + 240);

        staggerTimers.push(t1, t2);
      })(el, visibleIdx * STAGGER_MS);

      visibleIdx++;
    }

    if (gridWrap) gridWrap.hidden = gridVisible === 0;
    if (listWrap) listWrap.hidden = listVisible === 0;
    if (emptyEl) emptyEl.hidden = (gridVisible + listVisible) > 0;
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    pill.style.willChange = '';
  }

  function tick(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    var leftActive = trailingEdge !== 'left' || now >= trailUnlockTime;
    var rightActive = trailingEdge !== 'right' || now >= trailUnlockTime;

    var kL = trailingEdge === 'left' ? TRAIL_STIFFNESS : LEAD_STIFFNESS;
    var cL = trailingEdge === 'left' ? TRAIL_DAMPING : LEAD_DAMPING;
    var kR = trailingEdge === 'right' ? TRAIL_STIFFNESS : LEAD_STIFFNESS;
    var cR = trailingEdge === 'right' ? TRAIL_DAMPING : LEAD_DAMPING;

    var remaining = dt;
    while (remaining > 0) {
      var step = Math.min(remaining, SUB_STEP);
      if (leftActive) {
        var aL = kL * (targetLeft - leftEdge) - cL * vLeft;
        vLeft += aL * step;
        leftEdge += vLeft * step;
      }
      if (rightActive) {
        var aR = kR * (targetRight - rightEdge) - cR * vRight;
        vRight += aR * step;
        rightEdge += vRight * step;
      }
      if (rightEdge < leftEdge + 8) {
        var mid = (leftEdge + rightEdge) * 0.5;
        leftEdge = mid - 4;
        rightEdge = mid + 4;
      }
      remaining -= step;
    }

    renderPill(leftEdge, rightEdge);
    updateTabHighlights(leftEdge, rightEdge);

    var closeToLand =
      leftActive &&
      rightActive &&
      Math.abs(targetLeft - leftEdge) < 2.5 &&
      Math.abs(targetRight - rightEdge) < 2.5;

    if (!filterApplied && closeToLand) {
      filterApplied = true;
      applyFilter(pendingFilter, false);
    }

    var settled =
      leftActive &&
      rightActive &&
      Math.abs(targetLeft - leftEdge) < 0.2 &&
      Math.abs(targetRight - rightEdge) < 0.2 &&
      Math.abs(vLeft) < 0.5 &&
      Math.abs(vRight) < 0.5;

    if (settled) {
      leftEdge = targetLeft;
      rightEdge = targetRight;
      vLeft = 0;
      vRight = 0;
      renderPill(leftEdge, rightEdge);
      updateTabHighlights(leftEdge, rightEdge);
      if (!filterApplied) {
        filterApplied = true;
        applyFilter(pendingFilter, false);
      }
      stopLoop();
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function selectTab(nextIndex, focusTab) {
    if (nextIndex < 0 || nextIndex >= tabs.length) return;
    var prevIndex = activeIndex;
    activeIndex = nextIndex;

    for (var i = 0; i < tabs.length; i++) {
      var sel = i === activeIndex;
      tabs[i].setAttribute('aria-selected', String(sel));
      tabs[i].setAttribute('tabindex', sel ? '0' : '-1');
    }

    if (focusTab) tabs[activeIndex].focus();
    if (nextIndex === prevIndex) return;

    measureTabs();
    var m = tabMetrics[activeIndex];
    var filter = tabs[activeIndex].getAttribute('data-filter') || 'all';

    if (reducedMotion.matches) {
      stopLoop();
      leftEdge = m.left;
      rightEdge = m.right;
      targetLeft = m.left;
      targetRight = m.right;
      vLeft = 0;
      vRight = 0;
      renderPill(leftEdge, rightEdge);
      updateTabHighlights(leftEdge, rightEdge);
      if (typeof pill.animate === 'function') {
        pill.animate([{ opacity: 0.25 }, { opacity: 1 }], {
          duration: 120,
          easing: 'ease-out',
        });
      }
      applyFilter(filter, true);
      return;
    }

    var oldCenter = (leftEdge + rightEdge) * 0.5;
    var newCenter = (m.left + m.right) * 0.5;

    targetLeft = m.left;
    targetRight = m.right;
    trailingEdge = newCenter >= oldCenter ? 'left' : 'right';
    trailUnlockTime = performance.now() + TRAIL_DELAY_MS;
    pendingFilter = filter;
    filterApplied = false;

    pill.style.willChange = 'transform, width';
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  tablist.addEventListener('click', function (e) {
    var tab = e.target.closest('[role="tab"]');
    if (!tab) return;
    var idx = tabs.indexOf(tab);
    if (idx !== -1) selectTab(idx, false);
  });

  tablist.addEventListener('keydown', function (e) {
    var next = -1;
    if (e.key === 'ArrowRight') next = (activeIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (activeIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next !== -1) {
      e.preventDefault();
      selectTab(next, true);
    }
  });

  function syncPill() {
    measureTabs();
    var m = tabMetrics[activeIndex];
    if (!m) return;
    leftEdge = m.left;
    rightEdge = m.right;
    targetLeft = m.left;
    targetRight = m.right;
    vLeft = 0;
    vRight = 0;
    renderPill(leftEdge, rightEdge);
    updateTabHighlights(leftEdge, rightEdge);
  }

  window.addEventListener('resize', syncPill, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncPill);
  }
  syncPill();
})();
