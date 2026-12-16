/* Staggered hero load-in ("stall on the headline", < 900ms total) + one-shot below-fold scroll stagger. */
(function () {
  'use strict';

  var hero = document.querySelector('.hero');
  if (!hero) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Spring: stiffness 380, damping 28, mass 1 -> ζ ≈ 0.718, subtle settle ~280ms
  var STIFFNESS = 380;
  var DAMPING = 28;
  var SUB_STEP = 1 / 240;
  var RISE_PX = 12;

  var HERO_STAGGER_MS = 75;
  var SECTION_STAGGER_MS = 70;

  // Reduced motion: single 150ms opacity fade for the whole hero, below-fold stays visible
  if (reducedMotion.matches) {
    hero.classList.add('is-stagger-reduced-pending');
    requestAnimationFrame(function () {
      hero.classList.remove('is-stagger-reduced-pending');
      hero.classList.add('is-stagger-reduced-shown');
    });
    return;
  }

  function animateSpringIn(el, delayMs) {
    setTimeout(function () {
      el.style.willChange = 'transform, opacity';
      var p = 0;
      var pv = 0;
      var last = performance.now();

      function stepFrame(now) {
        var dt = Math.min((now - last) / 1000, 0.032);
        last = now;

        var rem = dt;
        while (rem > 0) {
          var s = Math.min(rem, SUB_STEP);
          var acc = STIFFNESS * (1 - p) - DAMPING * pv;
          pv += acc * s;
          p += pv * s;
          rem -= s;
        }

        var y = RISE_PX * (1 - p);
        var op = Math.max(0, Math.min(1, p * 1.3));
        el.style.opacity = op.toFixed(3);
        el.style.transform = 'translate3d(0, ' + y.toFixed(2) + 'px, 0)';

        if (Math.abs(1 - p) < 0.002 && Math.abs(pv) < 0.015) {
          el.classList.remove('is-stagger-pending');
          el.style.opacity = '';
          el.style.transform = '';
          el.style.willChange = '';
          return;
        }

        requestAnimationFrame(stepFrame);
      }

      requestAnimationFrame(stepFrame);
    }, delayMs);
  }

  function preparePending(el) {
    el.classList.add('is-stagger-pending');
    el.style.opacity = '0';
    el.style.transform = 'translate3d(0, ' + RISE_PX + 'px, 0)';
  }

  /* 1. Hero sequence: headline starts first (text-reveal.js); lead, CTAs, terminal stall for it */
  var heroH1 = hero.querySelector('h1');
  var heroFollowers = [
    hero.querySelector('.hero__lead'),
    hero.querySelector('.hero__actions'),
    document.getElementById('hero-terminal'),
  ].filter(Boolean);

  for (var i = 0; i < heroFollowers.length; i++) {
    preparePending(heroFollowers[i]);
  }

  var heroReleased = false;
  function releaseHeroFollowers() {
    if (heroReleased) return;
    heroReleased = true;
    for (var j = 0; j < heroFollowers.length; j++) {
      animateSpringIn(heroFollowers[j], j * HERO_STAGGER_MS);
    }
  }

  if (heroH1) {
    heroH1.addEventListener('hero:reveal-done', function () {
      releaseHeroFollowers();
    });
  }
  // Guarantee total hero sequence stays strictly under 900ms (340ms stall + 150ms stagger + ~280ms settle ≈ 770ms)
  setTimeout(releaseHeroFollowers, 340);

  /* 2. Below-fold sections: one-shot scroll reveal with the same 70ms stagger */
  var groups = [
    Array.prototype.slice.call(document.querySelectorAll('.glance-grid > .card')),
    Array.prototype.slice.call(document.querySelectorAll('.meta-row > .card')),
    Array.prototype.slice.call(document.querySelectorAll('#work-grid > .card, #write-ups .writeup-row')),
    Array.prototype.slice.call(document.querySelectorAll('#experience + .panel')),
    Array.prototype.slice.call(document.querySelectorAll('#server.panel')),
    Array.prototype.slice.call(document.querySelectorAll('#contact.panel')),
  ].filter(function (g) {
    return g.length > 0;
  });

  var groupAnchors = [];
  for (var g = 0; g < groups.length; g++) {
    var nodes = groups[g];
    var anchor = nodes[0].parentElement || nodes[0];
    var rect = anchor.getBoundingClientRect();
    var alreadyInView = rect.top < window.innerHeight * 0.92;

    if (alreadyInView) {
      // Already visible on load: reveal right after hero settles, no scroll gate
      for (var v = 0; v < nodes.length; v++) {
        preparePending(nodes[v]);
        animateSpringIn(nodes[v], 480 + v * SECTION_STAGGER_MS);
      }
      continue;
    }

    for (var n = 0; n < nodes.length; n++) {
      preparePending(nodes[n]);
    }
    groupAnchors.push({ anchor: anchor, nodes: nodes, done: false });
  }

  if (groupAnchors.length && typeof IntersectionObserver === 'function') {
    var io = new IntersectionObserver(
      function (entries) {
        for (var e = 0; e < entries.length; e++) {
          if (!entries[e].isIntersecting) continue;
          var target = entries[e].target;
          io.unobserve(target);

          for (var a = 0; a < groupAnchors.length; a++) {
            if (groupAnchors[a].anchor === target && !groupAnchors[a].done) {
              groupAnchors[a].done = true;
              var list = groupAnchors[a].nodes;
              for (var k = 0; k < list.length; k++) {
                animateSpringIn(list[k], k * SECTION_STAGGER_MS);
              }
              break;
            }
          }
        }
      },
      { threshold: 0.12 }
    );

    for (var m = 0; m < groupAnchors.length; m++) {
      io.observe(groupAnchors[m].anchor);
    }
  } else {
    // Fallback if IntersectionObserver unavailable
    for (var f = 0; f < groupAnchors.length; f++) {
      var fallbackNodes = groupAnchors[f].nodes;
      for (var fn = 0; fn < fallbackNodes.length; fn++) {
        fallbackNodes[fn].classList.remove('is-stagger-pending');
        fallbackNodes[fn].style.opacity = '';
        fallbackNodes[fn].style.transform = '';
      }
    }
  }
})();
