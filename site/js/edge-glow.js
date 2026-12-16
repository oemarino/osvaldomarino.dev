/* Organic border edge-glow shimmer on featured cards + directional data-flow pulse on architecture block. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  var featuredCards = Array.prototype.slice.call(
    document.querySelectorAll(
      '.card:not(.article-card):not(.blog-search-empty), #hero-terminal, .stat-item, .writeup-row, .post-pager__card'
    )
  );

  // Detect architecture diagram code block on hosting post
  var archBlocks = [];
  var codeLangs = document.querySelectorAll('.code-block__lang');
  for (var i = 0; i < codeLangs.length; i++) {
    if ((codeLangs[i].textContent || '').trim().toLowerCase() === 'architecture') {
      var block = codeLangs[i].closest('.code-block');
      if (block) archBlocks.push(block);
    }
  }

  if (!featuredCards.length && !archBlocks.length) return;

  var observed = [];

  for (var c = 0; c < featuredCards.length; c++) {
    var card = featuredCards[c];
    var ring = document.createElement('span');
    ring.className = 'edge-glow-ring';
    ring.setAttribute('aria-hidden', 'true');
    card.appendChild(ring);
    card.classList.add('has-edge-glow');
    observed.push(card);
  }

  for (var a = 0; a < archBlocks.length; a++) {
    var ab = archBlocks[a];
    var flow = document.createElement('span');
    flow.className = 'arch-flow-pulse';
    flow.setAttribute('aria-hidden', 'true');
    ab.classList.add('has-arch-flow');
    ab.appendChild(flow);
    observed.push(ab);
  }

  // Pause animations whenever a card/diagram is off-screen
  if (typeof IntersectionObserver === 'function') {
    var io = new IntersectionObserver(
      function (entries) {
        for (var e = 0; e < entries.length; e++) {
          entries[e].target.classList.toggle('is-glow-paused', !entries[e].isIntersecting);
        }
      },
      { rootMargin: '60px 0px' }
    );

    for (var o = 0; o < observed.length; o++) {
      io.observe(observed[o]);
    }
  }
})();
